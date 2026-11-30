import { describe, expect, it } from 'vitest';
import { addTransaction, allocate, transfer } from './ledger.js';
import { removeEntity, upsertEntity } from './entities.js';
import { freeSavings, goalSaved, monthlyNeeded, savingsSummary } from './savings.js';
import { at, M, makeState } from './testkit.js';

const now = at('2026-11-30');

function withGoal() {
  let s = makeState();
  s = addTransaction(s, { type: 'income', amount: M(5_000_000), accountId: 'wallet' }, now).state;
  const r = upsertEntity(s, 'goals', { name: 'iPhone', target: M(10_000_000), deadline: '2027-05-30' }, now);
  return { s: r.state, goal: r.item };
}

describe('копилка и цели', () => {
  it('перевод в цель и свободные деньги', () => {
    let { s, goal } = withGoal();
    s = transfer(s, { from: 'wallet', to: 'savings', amount: M(1_000_000), goalId: goal.id }, now).state;
    s = transfer(s, { from: 'wallet', to: 'savings', amount: M(400_000) }, now).state;
    expect(goalSaved(s, goal.id)).toBe(M(1_000_000));
    expect(freeSavings(s)).toBe(M(400_000));
    const sum = savingsSummary(s, '2026-11-30');
    expect(sum.balance).toBe(M(1_400_000));
    expect(sum.goals[0]).toMatchObject({ saved: M(1_000_000), remaining: M(9_000_000), pct: 10, monthlyNeeded: M(1_500_000) });
  });

  it('перераспределение: нельзя отложить в цель больше свободных денег', () => {
    let { s, goal } = withGoal();
    s = transfer(s, { from: 'wallet', to: 'savings', amount: M(300_000) }, now).state;
    expect(() => allocate(s, { toGoalId: goal.id, amount: M(500_000) }, now)).toThrow('exceeds_free_savings');
    s = allocate(s, { toGoalId: goal.id, amount: M(300_000) }, now).state;
    expect(goalSaved(s, goal.id)).toBe(M(300_000));
    expect(freeSavings(s)).toBe(0);
  });

  it('нельзя снять из цели больше, чем в ней лежит', () => {
    let { s, goal } = withGoal();
    s = transfer(s, { from: 'wallet', to: 'savings', amount: M(300_000), goalId: goal.id }, now).state;
    s = transfer(s, { from: 'wallet', to: 'savings', amount: M(300_000) }, now).state;
    expect(() => transfer(s, { from: 'savings', to: 'wallet', amount: M(400_000), goalId: goal.id }, now)).toThrow('exceeds_goal');
  });

  it('удаление цели не сжигает деньги — они становятся свободными', () => {
    let { s, goal } = withGoal();
    s = transfer(s, { from: 'wallet', to: 'savings', amount: M(700_000), goalId: goal.id }, now).state;
    s = removeEntity(s, 'goals', goal.id, now).state;
    expect(freeSavings(s)).toBe(M(700_000));
    expect(savingsSummary(s, '2026-11-30').balance).toBe(M(700_000));
  });

  it('сколько откладывать в месяц', () => {
    expect(monthlyNeeded(M(900), '2027-02-28', '2026-11-30')).toBe(M(300));
    expect(monthlyNeeded(M(900), null, '2026-11-30')).toBe(0);
    expect(monthlyNeeded(M(900), '2026-11-01', '2026-11-30')).toBe(M(900));
  });
});
