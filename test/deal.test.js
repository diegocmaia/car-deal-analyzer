import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDeal, installment, presentValue, annualToMonthly, rateTradeIn, negotiationScript, offerHistory, verdict } from '../src/deal.js';

const close = (a, b, tol = 1) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

test('installment: zero rate divides evenly', () => {
  assert.equal(installment(64500, 0, 18), 64500 / 18);
});

test('installment: Price table with interest', () => {
  // 10k, 1% a.m., 12x → 888.49
  close(installment(10000, 0.01, 12), 888.49, 0.01);
});

test('presentValue discounts future payments', () => {
  close(presentValue(888.49, 0.01, 12), 10000, 0.1);
  assert.equal(presentValue(100, 0, 10), 1000);
});

test('annualToMonthly round-trips', () => {
  close(Math.pow(1 + annualToMonthly(0.12), 12) - 1, 0.12, 1e-12);
});

test('trade-in bands', () => {
  assert.equal(rateTradeIn(0.727).key, 'bad');
  assert.equal(rateTradeIn(0.83).key, 'low');
  assert.equal(rateTradeIn(0.88).key, 'fair');
  assert.equal(rateTradeIn(0.95).key, 'great');
});

test('Renegade → EX5 example', () => {
  const a = analyzeDeal({
    price: 215000, tradeInOffer: 96000, tradeInFipe: 132128,
    downPct: 0.7, installments: 18, monthlyRate: 0, fees: 0,
    opportunityRate: annualToMonthly(0.13),
  });
  close(a.pctOfFipe, 0.7266, 0.001);
  assert.equal(a.band.key, 'bad');
  assert.equal(a.cashAtSigning, 150500 - 96000);
  close(a.financed, 64500);
  close(a.installment, 3583.33, 0.01);
  close(a.nominalDifference, 119000);
  assert.ok(a.realDifference < a.nominalDifference);
  assert.ok(a.financingBenefit > 5000 && a.financingBenefit < 8000, `${a.financingBenefit}`);
  assert.equal(a.targets.opening, 89500);
  assert.equal(a.targets.target, 96000);
  assert.equal(a.targets.walkAway, 102500);
  close(a.targets.moneyLeftOnTable, 132128 * 0.85 - 96000);
});

test('trade-in larger than down payment reduces financed amount', () => {
  const a = analyzeDeal({ price: 100000, tradeInOffer: 60000, tradeInFipe: 0, downPct: 0.3, installments: 10, monthlyRate: 0 });
  assert.equal(a.cashAtSigning, 0);
  assert.equal(a.financed, 40000);
  assert.equal(a.targets, null);
});

test('cash purchase', () => {
  const a = analyzeDeal({ price: 100000, tradeInOffer: 30000, tradeInFipe: 35000, installments: 0 });
  assert.equal(a.cashAtSigning, 70000);
  assert.equal(a.nominalDifference, 70000);
  assert.equal(a.financingBenefit, 0);
});

test('expensive financing has negative benefit', () => {
  const a = analyzeDeal({ price: 100000, downPct: 0.5, installments: 24, monthlyRate: 0.02, fees: 1500, opportunityRate: 0.008 });
  assert.ok(a.financingBenefit < 0);
  assert.ok(a.hiddenInterest > 1500);
});

test('negotiationScript asks for a cash discount only when the buyer can pay cash', () => {
  const a = analyzeDeal({ price: 215000, tradeInOffer: 96000, tradeInFipe: 132128, downPct: 0.7,
    installments: 18, monthlyRate: 0, fees: 0, opportunityRate: annualToMonthly(0.13) });
  const financed = negotiationScript(a).map((l) => l.text).join('\n');
  assert.doesNotMatch(financed, /à vista/);
  assert.match(financed, /CET por escrito/);
  const cash = negotiationScript(a, { canPayCash: true }).map((l) => l.text).join('\n');
  assert.match(cash, /Se eu pagar à vista/);
});

test('offerHistory tracks concessions in difference to pay', () => {
  const h = offerHistory([
    { price: 215000, tradeIn: 96000 },   // 119.000
    { price: 213000, tradeIn: 100000 },  // 113.000 (−6.000)
    { price: 213000, tradeIn: 102000 },  // 111.000 (−2.000)
  ], 96000);
  assert.deepEqual(h.rows.map((r) => r.difference), [119000, 113000, 111000]);
  assert.deepEqual(h.rows.map((r) => r.change), [null, -6000, -2000]);
  assert.equal(h.totalConceded, 8000);
  assert.equal(h.gapToTarget, 15000);
  assert.equal(h.trend, 'slowing');
});

test('offerHistory trend', () => {
  const trend = (...diffs) => offerHistory(diffs.map((d) => ({ price: d, tradeIn: 0 }))).trend;
  assert.equal(trend(100), null);
  assert.equal(trend(100, 90), 'moving');
  assert.equal(trend(100, 95, 85), 'moving');
  assert.equal(trend(100, 90, 90), 'stalled');
  assert.equal(trend(100, 90, 92), 'worse');
  assert.equal(offerHistory([]).gapToTarget, null);
});

test('targets include the trade-in value each one implies at the current price', () => {
  const a = analyzeDeal({ price: 215000, tradeInOffer: 96000, tradeInFipe: 132128, installments: 0 });
  assert.deepEqual(
    [a.targets.opening, a.targets.target, a.targets.walkAway],
    [89500, 96000, 102500]);
  assert.deepEqual(a.targets.tradeInAt, { opening: 125500, target: 119000, walkAway: 112500 });
});

test('negotiationScript tags each line with its moment', () => {
  const a = analyzeDeal({ price: 215000, tradeInOffer: 96000, tradeInFipe: 132128, downPct: 0.7, installments: 18 });
  assert.deepEqual(negotiationScript(a).map((l) => l.moment),
    ['Para abrir', 'Para propor', 'Sobre o financiamento', 'Se travar']);
});

test('verdict compares the difference to pay with target and walk-away', () => {
  // FIPE 132.128 at price 215.000 → target 96.000, walk-away 102.500
  const at = (tradeInOffer) => verdict(analyzeDeal({ price: 215000, tradeInOffer, tradeInFipe: 132128 }));
  assert.deepEqual(at(120000), { key: 'close', toTarget: 0, toWalkAway: 0 });
  assert.deepEqual(at(115000), { key: 'push', toTarget: 4000, toWalkAway: 0 });
  assert.deepEqual(at(96000), { key: 'stop', toTarget: 23000, toWalkAway: 16500 });
  assert.equal(verdict(analyzeDeal({ price: 215000, tradeInOffer: 96000 })), null);
});
