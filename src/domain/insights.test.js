import { describe, expect, it } from 'vitest';
import { limitSpending, limitStreak, nearestGoal, topCategories, weekSpending } from './insights.js';
import { addTransaction } from './ledger.js';
import { at, M, makeState } from './testkit.js';

/** Начал 20.11 с 1 000 000 на руках, дохода по расписанию нет → период = месяц. */
function base() {
  let s = makeState({
    startDate: '2026-11-20',
    dailyBudgets: [{ id: 'lunch', name: 'Обед', amount: M(30_000), days: 'all', categoryId: 'lunch' }],
  });
  s = addTransaction(s, { type: 'income', amount: M(1_000_000), accountId: 'wallet', date: '2026-11-20' }, at('2026-11-20')).state;
  return s;
}
const spend = (s, amount, date, categoryId = 'food') =>
  addTransaction(s, { type: 'expense', amount: M(amount), accountId: 'wallet', categoryId, date }, at(date)).state;

describe('карточки главной', () => {
  it('траты «из лимита»: обеды из дневного бюджета не считаются', () => {
    let s = spend(base(), 40_000, '2026-11-25');
    s = spend(s, 30_000, '2026-11-25', 'lunch');
    expect(limitSpending(s, '2026-11-25')).toBe(M(40_000));
  });

  it('неделя: 7 дней, дни до начала пользования пустые, перерасход отмечен', () => {
    let s = spend(base(), 10_000, '2026-11-24');
    s = spend(s, 500_000, '2026-11-26');
    const week = weekSpending(s, '2026-11-26');
    expect(week.map((d) => d.date)).toEqual(['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26']);
    expect(week[4]).toMatchObject({ spent: M(10_000), over: false });
    expect(week[6].over).toBe(true);
    expect(weekSpending(base(), '2026-11-22')[0].active).toBe(false); // 16.11 — ещё не пользовался
  });

  it('серия: подряд в лимите, перерасход обнуляет, рекорд запоминается', () => {
    let s = base();
    s = spend(s, 5_000, '2026-11-21');
    s = spend(s, 600_000, '2026-11-23'); // перерасход
    s = spend(s, 5_000, '2026-11-25');
    const streak = limitStreak(s, '2026-11-27');
    expect(streak.current).toBe(4); // 24, 25, 26, 27
    expect(streak.best).toBe(4); // 20–22 = 3 дня, 24–27 = 4 дня
    expect(streak.todayOk).toBe(true);
    const broken = limitStreak(spend(s, 900_000, '2026-11-27'), '2026-11-27');
    expect(broken).toMatchObject({ current: 0, todayOk: false });
  });

  it('ближайшая цель: со сроком раньше; выполненные не показываем', () => {
    let s = base();
    s = { ...s, goals: [
      { id: 'car', name: 'Машина', icon: 'car', target: M(50_000_000), deadline: '2028-01-01' },
      { id: 'lap', name: 'Ноутбук', icon: 'laptop', target: M(8_000_000), deadline: '2027-06-01' },
      { id: 'done', name: 'Телефон', icon: 'phone', target: M(100_000), deadline: '2026-12-01' },
    ] };
    s = addTransaction(s, { type: 'transfer', accountId: 'wallet', toAccountId: 'savings', goalId: 'done', amount: M(100_000), date: '2026-11-25' }, at('2026-11-25')).state;
    expect(nearestGoal(s, '2026-11-27').id).toBe('lap');
    expect(nearestGoal(base(), '2026-11-27')).toBeNull();
  });

  it('куда ушли деньги: топ-3 и доли', () => {
    let s = base();
    s = spend(s, 60_000, '2026-11-21', 'food');
    s = spend(s, 30_000, '2026-11-22', 'transport');
    s = spend(s, 10_000, '2026-11-23', 'fun');
    s = spend(s, 5_000, '2026-11-24', 'clothes');
    const top = topCategories(s, '2026-11-27');
    expect(top.total).toBe(M(105_000));
    expect(top.rows.map((r) => r.categoryId)).toEqual(['food', 'transport', 'fun']);
    expect(Math.round(top.rows[0].share * 100)).toBe(57);
  });
});
