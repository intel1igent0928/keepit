import { describe, expect, it } from 'vitest';
import { getSummary, saveLeftover } from './budget.js';
import { addTransaction } from './ledger.js';
import { confirmPlanItem } from './plan.js';
import { createDebt } from './debts.js';
import { at, M, makeState } from './testkit.js';

/**
 * Пользователь начал 30 ноября (понедельник): на руках 2 000 000,
 * зарплата 4 000 000 25-го, телефон 50 000 5-го, обед 50 000 в рабочие дни.
 */
function scenario() {
  let s = makeState({
    startDate: '2026-11-30',
    incomePlans: [{ id: 'job', name: 'Зарплата', amount: M(4_000_000), days: [25], active: true, accountId: 'wallet', categoryId: 'salary', autoSave: { type: 'fixed', value: M(2_000_000) } }],
    recurring: [{ id: 'phone', name: 'Телефон', amount: M(50_000), day: 5, active: true, accountId: 'wallet', categoryId: 'phone' }],
    dailyBudgets: [{ id: 'lunch', name: 'Обед', amount: M(50_000), days: 'workdays', categoryId: 'lunch' }],
  });
  s = addTransaction(s, { type: 'income', amount: M(2_000_000), accountId: 'wallet', note: 'Стартовый остаток' }, at('2026-11-30')).state;
  return s;
}

describe('главный экран', () => {
  it('считает свободные деньги и лимит на сегодня', () => {
    const sum = getSummary(scenario(), '2026-11-30');
    expect(sum.period).toMatchObject({ start: '2026-11-25', end: '2026-12-25', daysLeft: 25 });
    expect(sum.wallet).toBe(M(2_000_000));
    expect(sum.obligations).toBe(M(50_000)); // телефон 5 декабря; автонакопление 25.11 — до начала пользования
    expect(sum.dailyReserve).toBe(M(50_000) * 19); // сегодня + 18 рабочих дней 1–24 декабря
    expect(sum.free).toBe(M(1_000_000));
    expect(sum.perDay).toBe(M(40_000));
    expect(sum.leftToday).toBe(M(40_000));
  });

  it('трата сегодня уменьшает «осталось сегодня», а не лимит', () => {
    let s = scenario();
    s = addTransaction(s, { type: 'expense', amount: M(15_000), accountId: 'wallet', categoryId: 'food' }, at('2026-11-30')).state;
    const sum = getSummary(s, '2026-11-30');
    expect(sum.perDay).toBe(M(40_000));
    expect(sum.spentToday).toBe(M(15_000));
    expect(sum.leftToday).toBe(M(25_000));
  });

  it('обед в пределах дневного бюджета не трогает лимит', () => {
    let s = scenario();
    s = addTransaction(s, { type: 'expense', amount: M(35_000), accountId: 'wallet', categoryId: 'lunch' }, at('2026-11-30')).state;
    const sum = getSummary(s, '2026-11-30');
    expect(sum.perDay).toBe(M(40_000));
    expect(sum.leftToday).toBe(M(40_000));
    expect(sum.dailyRows[0]).toMatchObject({ spentToday: M(35_000), todayLeft: M(15_000) });
  });

  it('оплатил телефон раньше и дороже — разница уходит из свободных, без двойного списания', () => {
    let s = scenario();
    s = confirmPlanItem(s, 'recurring:phone:2026-12', { amount: M(55_000) }, at('2026-11-30')).state;
    const sum = getSummary(s, '2026-11-30');
    expect(sum.obligations).toBe(0);
    expect(sum.free).toBe(M(995_000));
    expect(sum.perDay).toBe(M(39_800));
  });

  it('пришла зарплата: автонакопление резервируется, пока не переведено, потом не списывается второй раз', () => {
    let s = scenario();
    const day = '2026-12-25';
    s = confirmPlanItem(s, 'recurring:phone:2026-12', {}, at('2026-12-05')).state;
    s = confirmPlanItem(s, 'income:job:2026-12-25', {}, at(day)).state;
    const before = getSummary(s, day);
    expect(before.obligationItems.map((i) => i.key)).toContain('autosave:job:2026-12-25');
    s = confirmPlanItem(s, 'autosave:job:2026-12-25', {}, at(day)).state;
    const after = getSummary(s, day);
    expect(after.wallet).toBe(before.wallet - M(2_000_000));
    expect(after.free).toBe(before.free); // деньги уже были зарезервированы
    expect(after.savings).toBe(M(2_000_000));
  });

  it('долг со сроком в этом периоде резервируется', () => {
    let s = scenario();
    s = createDebt(s, { direction: 'iOwe', person: 'Алишер', amount: M(300_000), dueDate: '2026-12-10', affectsBalance: false }, at('2026-11-30')).state;
    const sum = getSummary(s, '2026-11-30');
    expect(sum.debtsDue).toBe(M(300_000));
    expect(sum.free).toBe(M(700_000));
  });

  it('бюджет на подарок резервируется, если отмечено', () => {
    let s = scenario();
    s = { ...s, events: [{ id: 'bd', name: 'ДР мамы', date: '2026-12-20', yearly: true, budget: M(250_000), reserve: true }] };
    expect(getSummary(s, '2026-11-30').eventsReserve).toBe(M(250_000));
  });

  it('прогноз к выплате по темпу трат', () => {
    let s = scenario();
    s = addTransaction(s, { type: 'expense', amount: M(60_000), accountId: 'wallet', categoryId: 'food', date: '2026-11-30' }, at('2026-11-30')).state;
    const sum = getSummary(s, '2026-11-30');
    // в этом периоде пока 1 день с тратами (начал 30-го), но период идёт с 25-го → 60 000 / 6 дней = 10 000 в день
    expect(sum.avgPerDay).toBe(M(10_000));
    expect(sum.forecast).toBe(M(1_000_000) - M(10_000) * 25);
  });

  it('остаток прошлого периода: предложение перевести в копилку, один раз', () => {
    let s = scenario(); // 30.11: 2 000 000 на руках
    s = confirmPlanItem(s, 'recurring:phone:2026-12', {}, at('2026-12-05')).state; // 1 950 000
    s = confirmPlanItem(s, 'income:job:2026-12-25', {}, at('2026-12-25')).state;
    const sum = getSummary(s, '2026-12-25');
    expect(sum.leftover).toEqual({ key: 'leftover:2026-12-25', amount: M(1_950_000) });
    s = saveLeftover(s, { amount: M(1_000_000) }, at('2026-12-25')).state;
    expect(getSummary(s, '2026-12-25').leftover).toBeNull();
    expect(getSummary(s, '2026-12-25').savings).toBe(M(1_000_000));
    expect(() => saveLeftover(s, {}, at('2026-12-25'))).toThrow('plan_item_not_found');
    expect(getSummary(scenario(), '2026-12-29').leftover).toBeNull(); // через 3 дня уже не предлагаем
  });

  it('потратил больше, чем свободно — лимит 0, а не минус', () => {
    let s = scenario();
    s = addTransaction(s, { type: 'expense', amount: M(1_500_000), accountId: 'wallet', categoryId: 'fun' }, at('2026-11-30')).state;
    const sum = getSummary(s, '2026-12-01');
    expect(sum.free).toBeLessThan(0);
    expect(sum.perDay).toBe(0);
  });
});
