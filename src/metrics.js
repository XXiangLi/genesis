import { GOOD_IDS, OCCUPATIONS } from './config.js';

export function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

/** Gini coefficient of a non-negative distribution. */
export function gini(values) {
  const xs = values.map((v) => Math.max(0, Number(v) || 0)).sort((a, b) => a - b);
  const n = xs.length;
  if (n === 0) return 0;
  const sum = xs.reduce((a, b) => a + b, 0);
  if (sum <= 1e-9) return 0;
  let cumulative = 0;
  for (let i = 0; i < n; i += 1) cumulative += (i + 1) * xs[i];
  return clamp01((2 * cumulative) / (n * sum) - (n + 1) / n);
}

export function quantile(values, q) {
  const xs = values.slice().sort((a, b) => a - b);
  if (xs.length === 0) return 0;
  const pos = (xs.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = base + 1 < xs.length ? xs[base + 1] : xs[base];
  return xs[base] + rest * (next - xs[base]);
}

export function mean(values) {
  if (!values.length) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function normalizedEntropy(counts) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (total <= 0) return 0;
  let h = 0;
  for (const value of Object.values(counts)) {
    if (value <= 0) continue;
    const p = value / total;
    h -= p * Math.log(p);
  }
  return h;
}

const WEALTH_BINS = [
  { min: 0, max: 5, label: '0–5' },
  { min: 5, max: 10, label: '5–10' },
  { min: 10, max: 20, label: '10–20' },
  { min: 20, max: 40, label: '20–40' },
  { min: 40, max: 80, label: '40–80' },
  { min: 80, max: 160, label: '80–160' },
  { min: 160, max: Infinity, label: '160+' },
];

export function wealthHistogram(values) {
  return WEALTH_BINS.map((bin) => ({
    label: bin.label,
    count: values.filter((v) => v >= bin.min && v < bin.max).length,
  }));
}

export function computeMetrics({
  day,
  agents,
  market,
  world,
  orgs,
  birthsToday,
  deathsToday,
  productionToday,
  eventCount,
}) {
  const living = agents.filter((a) => a.alive);
  const prices = market.prices;
  const wealthValues = living.map((a) => a.wealth(prices));
  const cashValues = living.map((a) => a.money);
  const totalWealth = wealthValues.reduce((a, b) => a + b, 0);
  const sortedWealth = wealthValues.slice().sort((a, b) => b - a);
  const topCount = Math.max(1, Math.round(living.length * 0.1));
  const topWealth = sortedWealth.slice(0, topCount).reduce((a, b) => a + b, 0);
  const bottomHalfCount = Math.max(1, Math.round(living.length * 0.5));
  const bottomWealth = sortedWealth.slice(-bottomHalfCount).reduce((a, b) => a + b, 0);

  const occupations = {};
  for (const agent of living) {
    const key = agent.isChild ? 'child' : agent.occupation;
    occupations[key] = (occupations[key] || 0) + 1;
  }
  const occupationRows = Object.entries(occupations)
    .map(([id, count]) => ({
      id,
      label: OCCUPATIONS[id]?.label ?? id,
      color: OCCUPATIONS[id]?.color ?? '#7e8d96',
      count,
      share: count / Math.max(1, living.length),
    }))
    .sort((a, b) => b.count - a.count);

  const workCategories = ['forager', 'lumberjack', 'miner', 'artisan', 'raider', 'mixed', 'wanderer'];
  const workCounts = Object.fromEntries(workCategories.map((id) => [id, occupations[id] || 0]));
  const productiveWorks = workCategories
    .filter((id) => id !== 'wanderer')
    .reduce((sum, id) => sum + (occupations[id] || 0), 0);
  const entropy = normalizedEntropy(workCounts);
  const maxEntropy = Math.log(workCategories.length);
  const specialization = productiveWorks > 0 && maxEntropy > 0
    ? 1 - entropy / maxEntropy
    : 0;

  const resources = world.resourceTotals();
  let stock = 0;
  let capacity = 0;
  for (const id of ['food', 'wood', 'stone', 'ore']) {
    stock += resources.totals[id];
    capacity += resources.caps[id];
  }

  const dailyTrades = market.daily.trades;
  const dailyVolume = market.daily.volume;
  const avgTradePrice = market.history.length
    ? mean(market.history.slice(-7).map((row) => row.prices.food))
    : market.prices.food;

  const drivers = { rule: 0, learning: 0, stochastic: 0, llm: 0 };
  let driverCount = 0;
  const actionCounts = {};
  for (const agent of living) {
    if (agent.lastDecision && agent.lastDecision.day === day) {
      const p = agent.provenance();
      drivers.rule += p.rule;
      drivers.learning += p.learning;
      drivers.stochastic += p.stochastic;
      drivers.llm += p.llm;
      driverCount += 1;
      const action = agent.lastDecision.action;
      actionCounts[action] = (actionCounts[action] || 0) + 1;
    }
  }
  if (driverCount > 0) {
    drivers.rule /= driverCount;
    drivers.learning /= driverCount;
    drivers.stochastic /= driverCount;
    drivers.llm /= driverCount;
  }

  const orgSnapshots = orgs;
  const orgMembers = new Set();
  for (const org of orgSnapshots) for (const member of org.members) orgMembers.add(member.id);
  const moneySupply = living.reduce((sum, a) => sum + a.money, 0)
    + orgSnapshots.reduce((sum, org) => sum + org.treasury, 0);

  const production = productionToday.total;
  const newBorn = birthsToday;
  const deaths = deathsToday;

  return {
    day,
    population: living.length,
    adults: living.filter((a) => !a.isChild).length,
    children: living.filter((a) => a.isChild).length,
    births: newBorn,
    deaths,
    gdp: Number(production.toFixed(2)),
    gdpPerCapita: Number((production / Math.max(1, living.length)).toFixed(2)),
    trades: dailyTrades,
    tradeVolume: Number(dailyVolume.toFixed(2)),
    gini: Number(gini(wealthValues).toFixed(4)),
    meanWealth: Number(mean(wealthValues).toFixed(2)),
    medianWealth: Number(quantile(wealthValues, 0.5).toFixed(2)),
    p90Wealth: Number(quantile(wealthValues, 0.9).toFixed(2)),
    maxWealth: Number((sortedWealth[0] ?? 0).toFixed(2)),
    top10Share: Number((topWealth / Math.max(1, totalWealth)).toFixed(3)),
    bottom50Share: Number((bottomWealth / Math.max(1, totalWealth)).toFixed(3)),
    totalWealth: Number(totalWealth.toFixed(2)),
    moneySupply: Number(moneySupply.toFixed(2)),
    wealthHistogram: wealthHistogram(wealthValues),
    occupations: occupationRows,
    specialization: Number(specialization.toFixed(3)),
    organizations: orgSnapshots.length,
    organizationMembers: orgMembers.size,
    orgCoverage: Number((orgMembers.size / Math.max(1, living.length)).toFixed(3)),
    avgHealth: Number(mean(living.map((a) => a.health)).toFixed(1)),
    avgSatiety: Number(mean(living.map((a) => a.satiety)).toFixed(1)),
    avgMorale: Number(mean(living.map((a) => a.morale)).toFixed(1)),
    foodPrice: Number(prices.food.toFixed(3)),
    toolPrice: Number(prices.tools.toFixed(3)),
    woodPrice: Number(prices.wood.toFixed(3)),
    prices: Object.fromEntries(GOOD_IDS.map((id) => [id, Number(prices[id].toFixed(3))])),
    foodStock: Number(resources.totals.food.toFixed(1)),
    resourceDepletion: Number(clamp01(1 - stock / Math.max(1, capacity)).toFixed(3)),
    resourceStock: Object.fromEntries(
      Object.entries(resources.totals).map(([id, value]) => [id, Number(value.toFixed(1))]),
    ),
    priceIndex: Number((
      GOOD_IDS.reduce((sum, id) => sum + prices[id], 0) / GOOD_IDS.length
    ).toFixed(3)),
    behaviorDrivers: {
      rule: Number(drivers.rule.toFixed(3)),
      learning: Number(drivers.learning.toFixed(3)),
      stochastic: Number(drivers.stochastic.toFixed(3)),
      llm: 0,
    },
    actionCounts,
    eventCount,
    llmEnabled: false,
    moneyVelocity: Number((dailyVolume / Math.max(1, moneySupply)).toFixed(3)),
    avgTradePrice: Number(avgTradePrice.toFixed(3)),
    cashWealthGini: Number(gini(cashValues).toFixed(4)),
  };
}

export function emptyProduction() {
  return {
    total: 0,
    byCategory: { food: 0, wood: 0, stone: 0, ore: 0, crafts: 0, raid: 0 },
    byAgent: new Map(),
  };
}

export { WEALTH_BINS };
