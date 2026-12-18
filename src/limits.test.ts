import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLANOS,
  PLAN_PRICING,
  PLAN_FILE_LIMITS,
  PLAN_MSG_LIMITS,
  getRenewalMs,
  messageCostPercent,
  remainingPct,
  canSendWithKind,
  applyModelUsage,
  type UsageState,
} from './limits';

function emptyUsage(): UsageState {
  return {
    getPct: 0,
    brainPct: 0,
    getExhaustedAt: null,
    brainExhaustedAt: null,
    getWarned: false,
    brainWarned: false,
  };
}

test('plan prices, quotas, prefs, pins, files, and renewal intervals match specification', () => {
  assert.equal(PLANOS.baby.preco, 0);
  assert.equal(PLANOS.vip.preco, 39.99);
  assert.equal(PLANOS.vip.precoLabel, 'R$ 39,99');
  assert.equal(PLANOS.super.preco, 69.99);
  assert.equal(PLANOS.super.precoLabel, 'R$ 69,99');

  assert.deepEqual(PLAN_PRICING.baby, { monthly: 'R$ 0,00', annual: 'R$ 0,00', originalAnnual: null });
  assert.deepEqual(PLAN_PRICING.vip, { monthly: 'R$ 39,99', annual: 'R$ 441,49', originalAnnual: 'R$ 479,88' });
  assert.deepEqual(PLAN_PRICING.super, { monthly: 'R$ 69,99', annual: 'R$ 755,89', originalAnnual: 'R$ 839,88' });

  assert.deepEqual(PLAN_MSG_LIMITS.baby, { get: 230, brain: 230 });
  assert.deepEqual(PLAN_MSG_LIMITS.vip, { get: 650, brain: 650 });
  assert.deepEqual(PLAN_MSG_LIMITS.super, { get: null, brain: null });

  assert.equal(PLANOS.baby.prefs, 25);
  assert.equal(PLANOS.vip.prefs, 35);
  assert.equal(PLANOS.super.prefs, 85);

  assert.equal(PLANOS.baby.pins, 5);
  assert.equal(PLANOS.vip.pins, 10);
  assert.equal(PLANOS.super.pins, 25);

  assert.deepEqual(PLAN_FILE_LIMITS, { baby: 4, vip: 6, super: 10 });

  assert.equal(getRenewalMs('baby'), 3 * 60 * 60 * 1000);
  assert.equal(getRenewalMs('vip'), 95 * 60 * 1000);
});

test('usage costs match exact Get and Brain percentages across reasoning levels', () => {
  assert.equal(messageCostPercent('baby', 'get', 'low'), 1);
  assert.equal(messageCostPercent('baby', 'get', 'medium'), 1.5);
  assert.equal(messageCostPercent('baby', 'get', 'high'), 2);

  assert.equal(messageCostPercent('baby', 'brain', 'low'), 1.9);
  assert.equal(messageCostPercent('baby', 'brain', 'medium'), 2.1);
  assert.equal(messageCostPercent('baby', 'brain', 'high'), 2.6);

  assert.equal(messageCostPercent('super', 'get', 'high'), 0);
  assert.equal(messageCostPercent('super', 'brain', 'high'), 0);
});

test('small residual percentages (e.g. 1.5%, 2%, 1%, 0.8%) are spent regardless of model/reasoning cost, then further messages are blocked', () => {
  for (const rem of [1.5, 2, 1, 0.8]) {
    const state: UsageState = {
      ...emptyUsage(),
      brainPct: Number((100 - rem).toFixed(3)),
    };
    assert.equal(remainingPct('baby', 'brain', state), rem);
    assert.equal(canSendWithKind('baby', 'brain', state), true);

    const first = applyModelUsage('baby', 'brain', 'high', state, 123456);
    assert.equal(first.allowed, true);
    assert.equal(first.justExhausted, true);
    assert.equal(first.nextState.brainPct, 100);
    assert.equal(first.nextState.brainExhaustedAt, 123456);
    assert.equal(remainingPct('baby', 'brain', first.nextState), 0);

    // Subsequent message after hitting 0% must be blocked (not answered)
    assert.equal(canSendWithKind('baby', 'brain', first.nextState), false);
    const second = applyModelUsage('baby', 'brain', 'low', first.nextState, 123999);
    assert.equal(second.allowed, false);
    assert.equal(second.nextState.brainPct, 100);
  }
});
