import { describe, expect, it } from 'vitest';
import { nextOccurrence, relativeDay, upcomingEvents } from './events.js';
import { comparePeriods, spendingByCategory, totals } from './stats.js';
import { applyTemplate } from './quick.js';
import { upsertEntity } from './entities.js';
import { addTransaction, transfer } from './ledger.js';
import { createDebt } from './debts.js';
import { at, M, makeState } from './testkit.js';

describe('события', () => {
  it('ежегодные события и 29 февраля', () => {
    expect(nextOccurrence({ date: '2000-12-05', yearly: true }, '2026-11-30')).toBe('2026-12-05');
    expect(nextOccurrence({ date: '2000-03-01', yearly: true }, '2026-11-30')).toBe('2027-03-01');
    expect(nextOccurrence({ date: '2000-02-29', yearly: true }, '2026-11-30')).toBe('2027-02-28');
    expect(nextOccurrence({ date: '2026-12-05', yearly: false }, '2026-11-30')).toBe('2026-12-05');
  });

  it('подписи дней', () => {
    expect(relativeDay('2026-12-01', '2026-11-30')).toEqual({ key: 'rel.tomorrow', n: 1 });
    expect(relativeDay('2026-11-30', '2026-11-30')).toEqual({ key: 'rel.today', n: 0 });
    expect(relativeDay('2026-11-29', '2026-11-30')).toEqual({ key: 'rel.yesterday', n: -1 });
    expect(relativeDay('2026-12-05', '2026-11-30')).toEqual({ key: 'rel.inDays', n: 5 });
    expect(relativeDay('2026-11-20', '2026-11-30')).toEqual({ key: 'rel.daysAgo', n: 10 });
  });

  it('ближайшие события по порядку, прошедшие разовые — не показываются', () => {
    const s = makeState({ events: [
      { id: 'a', name: 'A', date: '2026-12-20', yearly: false },
      { id: 'b', name: 'B', date: '1990-12-01', yearly: true },
      { id: 'c', name: 'C', date: '2026-11-01', yearly: false },
    ] });
    expect(upcomingEvents(s, '2026-11-30').map((e) => [e.id, e.daysUntil])).toEqual([['b', 1], ['a', 20]]);
  });
});

describe('статистика и шаблоны', () => {
  it('траты по категориям без переводов и долгов', () => {
    const now = at('2026-11-30');
    let s = addTransaction(makeState(), { type: 'income', amount: M(1_000_000), accountId: 'wallet' }, now).state;
    s = addTransaction(s, { type: 'expense', amount: M(30_000), accountId: 'wallet', categoryId: 'food' }, now).state;
    s = addTransaction(s, { type: 'expense', amount: M(20_000), accountId: 'wallet', categoryId: 'food' }, now).state;
    s = addTransaction(s, { type: 'expense', amount: M(70_000), accountId: 'wallet', categoryId: 'transport' }, now).state;
    s = transfer(s, { from: 'wallet', to: 'savings', amount: M(100_000) }, now).state;
    s = createDebt(s, { direction: 'owedToMe', person: 'A', amount: M(50_000) }, now).state;
    expect(spendingByCategory(s, '2026-11-01', '2026-12-01')).toEqual([
      { categoryId: 'transport', amount: M(70_000), count: 1 },
      { categoryId: 'food', amount: M(50_000), count: 2 },
    ]);
    expect(totals(s, '2026-11-01', '2026-12-01')).toEqual({ income: M(1_000_000), expense: M(120_000), net: M(880_000) });
  });

  it('сравнение с прошлым периодом день в день', () => {
    let s = makeState({ incomePlans: [{ id: 'p', amount: M(1), days: [25], active: true }] });
    s = addTransaction(s, { type: 'expense', amount: M(100_000), accountId: 'wallet', categoryId: 'food', date: '2026-10-26' }, at('2026-10-26')).state;
    s = addTransaction(s, { type: 'expense', amount: M(900_000), accountId: 'wallet', categoryId: 'food', date: '2026-11-20' }, at('2026-11-20')).state;
    s = addTransaction(s, { type: 'expense', amount: M(150_000), accountId: 'wallet', categoryId: 'food', date: '2026-11-26' }, at('2026-11-26')).state;
    expect(comparePeriods(s, '2026-11-27')).toEqual({ current: M(150_000), previous: M(100_000), diffPct: 50 });
  });

  it('быстрая трата по шаблону', () => {
    const now = at('2026-11-30');
    let { state: s, item } = upsertEntity(makeState(), 'templates', { name: 'Обед', icon: '🍽️', amount: M(35_000), categoryId: 'lunch' }, now);
    s = applyTemplate(s, item.id, {}, now).state;
    s = applyTemplate(s, item.id, { amount: M(42_000) }, now).state;
    expect(s.transactions.map((t) => [t.amount, t.categoryId, t.note])).toEqual([[M(35_000), 'lunch', 'Обед'], [M(42_000), 'lunch', 'Обед']]);
  });
});
