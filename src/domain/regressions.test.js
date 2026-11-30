/**
 * Приложение А из TODO.md: каждый баг старой версии — проверка, которую новая обязана проходить.
 * Баги #1 (облако) — storage.test.js, #3 (двойной тап) — store.test.js, #12 и #18 (тексты) — i18n.test.js.
 * #5, #6, #15–17, #21–24 — интерфейс и бэкенд, проверим в следующих фазах.
 */
import { describe, expect, it } from 'vitest';
import { getSummary } from './budget.js';
import { addTransaction, transfer } from './ledger.js';
import { confirmPlanItem, getPlanItems, pendingItems } from './plan.js';
import { createDebt, repayDebt } from './debts.js';
import { upsertEntity, removeEntity } from './entities.js';
import { freeSavings } from './savings.js';
import { relativeDay } from './events.js';
import { comparePeriods } from './stats.js';
import { parseAmount } from './money.js';
import { countDays, isWorkday } from './dates.js';
import { at, M, makeState } from './testkit.js';

const salaryPlan = (extra = {}) => ({
  id: 'job', name: 'Зарплата', amount: M(4_000_000), days: [25], active: true,
  accountId: 'wallet', categoryId: 'salary', autoSave: { type: 'fixed', value: M(2_000_000) }, ...extra,
});

describe('Приложение А — старые баги не возвращаются', () => {
  it('#2 зарплата + автонакопление: копилка пополняется ровно один раз', () => {
    let s = makeState({ incomePlans: [salaryPlan()] });
    const now = at('2026-11-25');
    s = confirmPlanItem(s, 'income:job:2026-11-25', {}, now).state;
    s = confirmPlanItem(s, 'autosave:job:2026-11-25', {}, now).state;
    // карточки «Перекинуть на копилку?» больше нет, повторное подтверждение ничего не делает
    expect(pendingItems(getPlanItems(s, '2026-11-25')).map((i) => i.kind)).not.toContain('autosave');
    s = confirmPlanItem(s, 'autosave:job:2026-11-25', {}, now).state;
    expect(getSummary(s, '2026-11-25').savings).toBe(M(2_000_000));
  });

  it('#4 доп. доход студента считается один раз', () => {
    let s = makeState({ settings: { allowance: { start: '2026-11-30', days: 10 } } });
    const now = at('2026-11-30');
    s = addTransaction(s, { type: 'income', amount: M(500_000), accountId: 'wallet', categoryId: 'allowance' }, now).state;
    s = addTransaction(s, { type: 'income', amount: M(100_000), accountId: 'wallet', categoryId: 'allowance' }, now).state;
    expect(getSummary(s, '2026-11-30').wallet).toBe(M(600_000)); // было 700 000
  });

  it('#7 1-го числа баланс не скачет: подписка от 28-го не «возвращается»', () => {
    let s = makeState({
      incomePlans: [salaryPlan({ autoSave: null })],
      recurring: [{ id: 'net', name: 'Интернет', amount: M(150_000), day: 28, active: true, accountId: 'wallet', categoryId: 'internet' }],
    });
    s = addTransaction(s, { type: 'income', amount: M(3_000_000), accountId: 'wallet' }, at('2026-11-25')).state;
    s = confirmPlanItem(s, 'recurring:net:2026-11', {}, at('2026-11-28')).state;
    const nov30 = getSummary(s, '2026-11-30');
    const dec1 = getSummary(s, '2026-12-01');
    expect(dec1.free).toBe(nov30.free);
    expect(dec1.obligations).toBe(0); // следующий платёж 28.12 — уже после зарплаты 25.12
  });

  it('#8 начал пользоваться в конце месяца — обеды за весь месяц не списываются', () => {
    const s = addTransaction(makeState({
      startDate: '2026-11-30',
      incomePlans: [salaryPlan()],
      dailyBudgets: [{ id: 'l', name: 'Обед', amount: M(50_000), days: 'workdays', categoryId: 'lunch' }],
    }), { type: 'income', amount: M(2_000_000), accountId: 'wallet' }, at('2026-11-30')).state;
    const sum = getSummary(s, '2026-11-30');
    expect(sum.wallet).toBe(M(2_000_000)); // ничего не списано «виртуально»
    expect(sum.dailyReserve).toBe(M(50_000) * countDays('2026-11-30', '2026-12-25', isWorkday));
    expect(s.transactions).toHaveLength(1);
  });

  it('#9 долг: дал и вернули — баланс как был, без денег «из воздуха»', () => {
    let s = addTransaction(makeState(), { type: 'income', amount: M(1_000_000), accountId: 'wallet' }, at('2026-11-30')).state;
    const r = createDebt(s, { direction: 'owedToMe', person: 'Алишер', amount: M(100_000) }, at('2026-11-30'));
    s = repayDebt(r.state, r.debt.id, { amount: M(100_000) }, at('2026-12-02')).state;
    expect(getSummary(s, '2026-12-02').wallet).toBe(M(1_000_000));
  });

  it('#10 зарплата 31-го приходит и в 30-дневных месяцах', () => {
    const s = makeState({ incomePlans: [salaryPlan({ days: [31], autoSave: null })] });
    expect(getPlanItems(s, '2026-11-30').find((i) => i.kind === 'income')).toMatchObject({ dueDate: '2026-11-30', status: 'due' });
    const feb = getPlanItems(s, '2027-02-28');
    expect(feb.find((i) => i.key === 'income:job:2027-02-28')).toMatchObject({ dueDate: '2027-02-28', status: 'due' });
    expect(feb.find((i) => i.key === 'income:job:2027-01-31')).toMatchObject({ status: 'overdue' }); // январскую не подтвердили
  });

  it('#11 цель: нельзя отложить больше, чем есть; удаление не сжигает деньги', () => {
    const now = at('2026-11-30');
    let s = addTransaction(makeState(), { type: 'income', amount: M(1_000_000), accountId: 'wallet' }, now).state;
    const g = upsertEntity(s, 'goals', { name: 'iPhone', target: M(10_000_000) }, now);
    s = g.state;
    expect(() => transfer(s, { from: 'savings', to: 'wallet', amount: M(1) }, now)).toThrow();
    s = transfer(s, { from: 'wallet', to: 'savings', amount: M(300_000), goalId: g.item.id }, now).state;
    s = removeEntity(s, 'goals', g.item.id, now).state;
    expect(freeSavings(s)).toBe(M(300_000));
  });

  it('#13 событие на завтра — «Завтра», а не «Вчера»', () => {
    expect(relativeDay('2026-12-01', '2026-11-30').key).toBe('rel.tomorrow');
  });

  it('#14 зарплата на узбекском записывается один раз', () => {
    let s = makeState({ incomePlans: [salaryPlan({ autoSave: null })], settings: { lang: 'uz' } });
    s = confirmPlanItem(s, 'income:job:2026-11-25', {}, at('2026-11-25')).state;
    expect(s.transactions.filter((t) => t.categoryId === 'salary')).toHaveLength(1);
  });

  it('#19 сравнение с прошлым периодом работает', () => {
    let s = makeState({ incomePlans: [salaryPlan({ autoSave: null })] });
    s = addTransaction(s, { type: 'expense', amount: M(100_000), accountId: 'wallet', categoryId: 'food', date: '2026-10-26' }, at('2026-10-26')).state;
    s = addTransaction(s, { type: 'expense', amount: M(80_000), accountId: 'wallet', categoryId: 'food', date: '2026-11-26' }, at('2026-11-26')).state;
    expect(comparePeriods(s, '2026-11-26').diffPct).toBe(-20);
  });

  it('#20 дробная сумма «1,5» понимается одинаково на всех языках', () => {
    expect(parseAmount('1,5', 'USD')).toBe(150);
    expect(parseAmount('1.5', 'USD')).toBe(150);
  });
});
