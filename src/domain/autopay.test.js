import { describe, expect, it } from 'vitest';
import { autoConfirmDue, confirmPlanItem, declineAutoPay, getPlanItems, skipPlanItem, snoozePlanItem } from './plan.js';
import { balances } from './ledger.js';
import { at, M, makeState } from './testkit.js';

/** Пользуется с 1 ноября, автосписание включено с 1 ноября. Связь — 28-го, зарплата — 25-го. */
const base = (settings = {}) => makeState({
  startDate: '2026-11-01',
  settings: { autoPay: true, autoPaySince: '2026-11-01', ...settings },
  incomePlans: [{ id: 'job', name: 'Зарплата', amount: M(4_000_000), days: [25], active: true, accountId: 'wallet', categoryId: 'salary' }],
  recurring: [{ id: 'phone', name: 'Телефон', icon: 'phone', amount: M(50_000), day: 28, active: true, accountId: 'wallet', categoryId: 'phone' }],
});
const status = (s, key, today) => getPlanItems(s, today).find((i) => i.key === key)?.status;

describe('автосписание на следующий день', () => {
  it('в день оплаты только спрашиваем; на следующий день — списано само, датой «день + 1»', () => {
    const s = base();
    expect(autoConfirmDue(s, '2026-11-28', at('2026-11-28')).confirmed).toEqual([]);
    const { state, confirmed } = autoConfirmDue(s, '2026-11-29', at('2026-11-29'));
    expect(confirmed).toHaveLength(1);
    expect(confirmed[0]).toMatchObject({ planKey: 'recurring:phone:2026-11', date: '2026-11-29', amount: M(50_000), auto: true, title: 'Телефон' });
    expect(state.transactions.find((t) => t.planKey === 'recurring:phone:2026-11').auto).toBe(true);
    expect(status(state, 'recurring:phone:2026-11', '2026-11-29')).toBe('done');
    expect(balances(state).wallet).toBe(-M(50_000));
  });

  it('зарплату сам не подтверждает никогда', () => {
    const { confirmed } = autoConfirmDue(base(), '2026-11-27', at('2026-11-27'));
    expect(confirmed.map((t) => t.planKey)).not.toContain('income:job:2026-11-25');
  });

  it('повторный запуск ничего не дублирует', () => {
    const first = autoConfirmDue(base(), '2026-11-29', at('2026-11-29'));
    const again = autoConfirmDue(first.state, '2026-11-30', at('2026-11-30'));
    expect(again.confirmed).toEqual([]);
    expect(again.state.transactions).toHaveLength(1);
  });

  it('не трогает подтверждённые, пропущенные и отложенные', () => {
    const confirmed = confirmPlanItem(base(), 'recurring:phone:2026-11', { amount: M(55_000) }, at('2026-11-28')).state;
    expect(autoConfirmDue(confirmed, '2026-11-29', at('2026-11-29')).confirmed).toEqual([]);
    const skipped = skipPlanItem(base(), 'recurring:phone:2026-11', at('2026-11-28')).state;
    expect(autoConfirmDue(skipped, '2026-11-29', at('2026-11-29')).confirmed).toEqual([]);
    const snoozed = snoozePlanItem(base(), 'recurring:phone:2026-11', '2026-12-01', at('2026-11-29')).state;
    expect(autoConfirmDue(snoozed, '2026-11-30', at('2026-11-30')).confirmed).toEqual([]);
  });

  it('выключено или включено позже срока — задним числом не списывает', () => {
    expect(autoConfirmDue(base({ autoPay: false }), '2026-11-29', at('2026-11-29')).confirmed).toEqual([]);
    expect(autoConfirmDue(base({ autoPaySince: '2026-11-29' }), '2026-11-30', at('2026-11-30')).confirmed).toEqual([]);
    expect(autoConfirmDue(base({ autoPaySince: undefined }), '2026-11-29', at('2026-11-29')).confirmed).toEqual([]);
  });

  it('«Отменить»: операция удалена, пункт снова ждёт ответа и сам больше не списывается', () => {
    const { state } = autoConfirmDue(base(), '2026-11-29', at('2026-11-29'));
    const undone = declineAutoPay(state, 'recurring:phone:2026-11', at('2026-11-29'));
    expect(undone.removed.planKey).toBe('recurring:phone:2026-11');
    expect(undone.state.transactions).toHaveLength(0);
    expect(status(undone.state, 'recurring:phone:2026-11', '2026-11-29')).toBe('overdue');
    expect(autoConfirmDue(undone.state, '2026-11-30', at('2026-11-30')).confirmed).toEqual([]);
  });
});
