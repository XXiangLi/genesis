import { GOODS, GOOD_IDS } from './config.js';
import { clamp } from './rng.js';

const BASE_PRICES = Object.fromEntries(GOOD_IDS.map((id) => [id, GOODS[id].basePrice]));

/**
 * Pure order-book matcher. Orders are { limit, quantity } records (plus any
 * caller payload). Buyers are matched from highest limit to lowest, sellers
 * from lowest ask to highest. A fill happens only when bid >= ask and is
 * priced at the midpoint of the two limit orders. This is the only place
 * transaction prices are created.
 */
export function matchOrders(buyOrders, sellOrders) {
  const buys = buyOrders
    .filter((o) => o.quantity > 1e-6)
    .map((o) => ({ ...o, remaining: o.quantity }))
    .sort((a, b) => b.limit - a.limit || (a.priority ?? 0) - (b.priority ?? 0));
  const sells = sellOrders
    .filter((o) => o.quantity > 1e-6)
    .map((o) => ({ ...o, remaining: o.quantity }))
    .sort((a, b) => a.limit - b.limit || (a.priority ?? 0) - (b.priority ?? 0));
  const fills = [];
  let bi = 0;
  let si = 0;
  while (bi < buys.length && si < sells.length) {
    const buy = buys[bi];
    const sell = sells[si];
    if (buy.limit + 1e-9 < sell.limit) break;
    const qty = Math.min(buy.remaining, sell.remaining, buy.maxQty ?? Infinity);
    if (qty > 1e-6) {
      fills.push({
        buy,
        sell,
        quantity: qty,
        price: (buy.limit + sell.limit) / 2,
      });
      buy.remaining -= qty;
      sell.remaining -= qty;
    }
    if (buy.remaining <= 1e-6) bi += 1;
    if (sell.remaining <= 1e-6) si += 1;
    if (qty <= 1e-6) break;
  }
  return {
    fills,
    unfilledBuy: buys.reduce((sum, o) => sum + Math.max(0, o.remaining), 0),
    unfilledSell: sells.reduce((sum, o) => sum + Math.max(0, o.remaining), 0),
  };
}

export class Market {
  constructor(config, rng) {
    this.config = config;
    this.rng = rng;
    this.prices = { ...BASE_PRICES };
    this.lastTradePrices = { ...BASE_PRICES };
    this.lastVolumes = Object.fromEntries(GOOD_IDS.map((id) => [id, 0]));
    this.history = [];
    this.recentTrades = [];
    this.daily = this.emptyDay();
    this.day = 0;
    this.totalTrades = 0;
    this.totalVolume = 0;
    this.priceHistoryLimit = 6000;
    this.tradeLogLimit = 240;
    this.lastAuction = {};
  }

  emptyDay() {
    return {
      trades: 0,
      volume: 0,
      goods: Object.fromEntries(GOOD_IDS.map((id) => [id, { trades: 0, qty: 0, volume: 0, avgPrice: 0 }])),
      unfilled: Object.fromEntries(GOOD_IDS.map((id) => [id, { buy: 0, sell: 0 }])),
      priceChange: Object.fromEntries(GOOD_IDS.map((id) => [id, 0])),
    };
  }

  beginDay(day) {
    this.day = day;
    this.daily = this.emptyDay();
    this._startPrices = { ...this.prices };
  }

  priceOf(good) {
    return this.prices[good] ?? BASE_PRICES[good];
  }

  buildOrders(agents, good) {
    const buyers = [];
    const sellers = [];
    const maxQty = this.config.market.maxOrderQty;
    for (const agent of agents) {
      if (!agent.alive) continue;
      const stock = agent.inventory[good] || 0;
      const target = agent.desiredStock(good);
      const belief = agent.priceBelief[good] ?? this.prices[good];
      const urgency = agent.urgencyFor(good);
      const distance = stock - target;
      if (good === 'tools' && agent.toolDurability > 0) {
        // Equipment is not inventory; sell any spare tools if they exist.
      }

      if (good === 'trinkets' && agent.isChild) continue;

      if (distance < -0.03) {
        let qty = Math.min(-distance, maxQty);
        if (qty < 0.04) continue;
        const limit = clamp(
          belief * (1.0 + urgency * 0.62) * this.rng.float(0.95, 1.07),
          0.03,
          500,
        );
        const foodUrgent = good === 'food' && (agent.satiety < 45 || stock < 1.2);
        const spendCap = agent.money * (foodUrgent ? 0.92 : 0.38);
        qty = Math.min(qty, spendCap / Math.max(0.02, limit));
        qty = Math.floor(qty * 100) / 100;
        if (qty < 0.04 || agent.money < 0.05) continue;
        buyers.push({
          agent,
          quantity: qty,
          limit,
          urgency,
          priority: this.rng.next(),
        });
      } else if (distance > 0.06) {
        let qty = Math.min(distance, maxQty);
        if (qty < 0.04) continue;
        const excess = distance / Math.max(0.5, target + 0.5);
        const ask = clamp(
          belief * (0.94 + urgency * 0.12 - Math.min(0.3, excess * 0.08)) * this.rng.float(0.94, 1.05),
          0.03,
          500,
        );
        sellers.push({
          agent,
          quantity: qty,
          limit: ask,
          urgency,
          priority: this.rng.next(),
        });
      }
    }
    return { buyers, sellers };
  }

  executeFill(good, fill, day) {
    const buyer = fill.buy.agent;
    const seller = fill.sell.agent;
    let qty = Math.min(fill.quantity, seller.inventory[good] || 0, buyer.money / Math.max(0.02, fill.price));
    if (qty <= 1e-6) return null;
    const headroom = Math.max(0, buyer.config.agents.maxInventory - buyer.totalStock);
    qty = Math.min(qty, headroom);
    if (qty <= 1e-6) return null;
    const value = qty * fill.price;
    buyer.money -= value;
    seller.money += value;
    buyer.inventory[good] = (buyer.inventory[good] || 0) + qty;
    seller.inventory[good] = Math.max(0, (seller.inventory[good] || 0) - qty);
    buyer.totalTrades += 1;
    seller.totalTrades += 1;
    buyer.purchaseValue = (buyer.purchaseValue || 0) + value;
    seller.salesValue = (seller.salesValue || 0) + value;
    buyer.lastPurchase = { day, good, qty, price: fill.price };
    seller.lastSale = { day, good, qty, price: fill.price };
    buyer.updatePriceBelief(good, fill.price, 0.16);
    seller.updatePriceBelief(good, fill.price, 0.12);

    const trade = {
      day,
      good,
      qty: Number(qty.toFixed(3)),
      price: Number(fill.price.toFixed(4)),
      value: Number(value.toFixed(3)),
      buyerId: buyer.id,
      buyerName: buyer.name,
      sellerId: seller.id,
      sellerName: seller.name,
      buyerX: buyer.x,
      buyerY: buyer.y,
      sellerX: seller.x,
      sellerY: seller.y,
    };
    this.recentTrades.push(trade);
    if (this.recentTrades.length > this.tradeLogLimit) this.recentTrades.shift();
    this.daily.trades += 1;
    this.daily.volume += value;
    this.totalTrades += 1;
    this.totalVolume += value;
    const g = this.daily.goods[good];
    g.trades += 1;
    g.qty += qty;
    g.volume += value;
    g.avgPrice = g.volume / Math.max(0.0001, g.qty);
    return trade;
  }

  clear(agents, day) {
    this.day = day;
    for (const good of GOOD_IDS) {
      const { buyers, sellers } = this.buildOrders(agents, good);
      const ref = this.priceOf(good);
      const { fills, unfilledBuy, unfilledSell } = matchOrders(buyers, sellers);
      let tradedQty = 0;
      let tradedValue = 0;
      for (const fill of fills) {
        const trade = this.executeFill(good, fill, day);
        if (trade) {
          tradedQty += trade.qty;
          tradedValue += trade.value;
        }
      }
      this.daily.unfilled[good] = {
        buy: Number(unfilledBuy.toFixed(2)),
        sell: Number(unfilledSell.toFixed(2)),
      };
      this.lastAuction[good] = {
        buyers: buyers.length,
        sellers: sellers.length,
        boughtQty: Number(tradedQty.toFixed(2)),
        unfilledBuy: Number(unfilledBuy.toFixed(2)),
        unfilledSell: Number(unfilledSell.toFixed(2)),
      };

      let newPrice;
      if (tradedQty > 1e-6) {
        const vwap = tradedValue / tradedQty;
        this.lastTradePrices[good] = vwap;
        this.lastVolumes[good] = tradedQty;
        newPrice = clamp(
          ref * (1 - this.config.market.priceSmoothing) + vwap * this.config.market.priceSmoothing,
          ref * (1 - this.config.market.maxPriceChange),
          ref * (1 + this.config.market.maxPriceChange),
        );
      } else {
        this.lastVolumes[good] = 0;
        const demand = buyers.reduce((sum, o) => sum + o.quantity, 0);
        const supply = sellers.reduce((sum, o) => sum + o.quantity, 0);
        const imbalance = (demand - supply) / Math.max(1, demand + supply);
        const bestBid = buyers.reduce((max, o) => Math.max(max, o.limit), 0);
        const bestAsk = sellers.reduce((min, o) => Math.min(min, o.limit), Infinity);
        // No transaction occurs here. A one-sided book nonetheless carries a
        // real price signal: absent demand makes sellers revise down, absent
        // supply makes buyers revise up. Without this, a good that nobody can
        // sell would keep an artificially stable quote forever.
        if (buyers.length === 0 && sellers.length > 0) {
          newPrice = ref * (1 - Math.min(0.06, 0.025 + supply * 0.0015));
        } else if (sellers.length === 0 && buyers.length > 0) {
          newPrice = ref * (1 + Math.min(0.06, 0.025 + demand * 0.0015));
        } else {
          let target = ref;
          if (bestBid > 0 && Number.isFinite(bestAsk)) target = (bestBid + bestAsk) / 2;
          newPrice = ref + (target - ref) * 0.06 + ref * imbalance * 0.005;
        }
        newPrice = clamp(newPrice, ref * 0.93, ref * 1.07);
      }
      this.daily.priceChange[good] = ref > 0 ? (newPrice - ref) / ref : 0;
      this.prices[good] = clamp(newPrice, 0.03, 400);
    }

    // Beliefs learn from public prices even if no personal transaction occurs.
    for (const agent of agents) {
      if (!agent.alive) continue;
      for (const good of GOOD_IDS) {
        agent.updatePriceBelief(good, this.prices[good], 0.018);
      }
      if (agent.isChild) continue;
    }

    this.history.push({
      day,
      prices: Object.fromEntries(GOOD_IDS.map((id) => [id, Number(this.prices[id].toFixed(3))])),
      volume: Number(this.daily.volume.toFixed(2)),
      trades: this.daily.trades,
    });
    if (this.history.length > this.priceHistoryLimit) this.history.shift();
    return this.daily;
  }

  snapshot(includeHistory = true) {
    return {
      prices: Object.fromEntries(GOOD_IDS.map((id) => [id, Number(this.prices[id].toFixed(3))])),
      lastTradePrices: Object.fromEntries(GOOD_IDS.map((id) => [id, Number(this.lastTradePrices[id].toFixed(3))])),
      history: includeHistory ? this.history.slice(-260) : undefined,
      recentTrades: this.recentTrades.slice(-30),
      daily: this.daily,
      totalTrades: this.totalTrades,
      totalVolume: Number(this.totalVolume.toFixed(1)),
      lastAuction: this.lastAuction,
    };
  }
}

export { BASE_PRICES };
