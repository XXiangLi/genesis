import test from 'node:test';
import assert from 'node:assert/strict';
import { matchOrders } from '../src/market.js';

test('order book only matches crossed limit orders at the midpoint', () => {
  const result = matchOrders(
    [{ id: 'buyer', limit: 10, quantity: 2 }],
    [{ id: 'seller', limit: 6, quantity: 1 }],
  );
  assert.equal(result.fills.length, 1);
  assert.equal(result.fills[0].quantity, 1);
  assert.equal(result.fills[0].price, 8);
  assert.equal(result.unfilledBuy, 1);
  assert.equal(result.unfilledSell, 0);
});

test('order book leaves non-crossing orders unfilled', () => {
  const result = matchOrders(
    [{ id: 'buyer', limit: 4, quantity: 3 }],
    [{ id: 'seller', limit: 5, quantity: 3 }],
  );
  assert.equal(result.fills.length, 0);
  assert.equal(result.unfilledBuy, 3);
  assert.equal(result.unfilledSell, 3);
});

test('price priority and quantity conservation hold', () => {
  const buys = [
    { id: 'b1', limit: 9, quantity: 2 },
    { id: 'b2', limit: 7, quantity: 3 },
  ];
  const sells = [
    { id: 's1', limit: 4, quantity: 2 },
    { id: 's2', limit: 6, quantity: 1.5 },
    { id: 's3', limit: 8, quantity: 1 },
  ];
  const { fills, unfilledBuy, unfilledSell } = matchOrders(buys, sells);
  const traded = fills.reduce((sum, f) => sum + f.quantity, 0);
  assert.equal(traded, 3.5);
  assert.equal(fills[0].buy.id, 'b1');
  assert.equal(fills[0].sell.id, 's1');
  assert.equal(fills[0].price, 6.5);
  assert.equal(unfilledBuy, 1.5);
  assert.equal(unfilledSell, 1);
  for (const fill of fills) assert.ok(fill.price >= fill.sell.limit && fill.price <= fill.buy.limit);
});

test('scarce supply produces a higher marginal transaction than abundant supply', () => {
  const demand = [{ id: 'b', limit: 12, quantity: 2 }];
  const abundant = matchOrders(demand, [
    { id: 's1', limit: 2, quantity: 2 },
    { id: 's2', limit: 4, quantity: 2 },
  ]);
  const scarce = matchOrders(demand, [{ id: 's3', limit: 9, quantity: 2 }]);
  const abundantPrice = abundant.fills[0].price;
  const scarcePrice = scarce.fills[0].price;
  assert.ok(scarcePrice > abundantPrice);
  assert.equal(abundantTrade(abundant), 2);
});

function abundantTrade(result) {
  return result.fills.reduce((sum, f) => sum + f.quantity, 0);
}
