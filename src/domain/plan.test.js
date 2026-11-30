import { describe, expect, it } from 'vitest';
import { confirmPlanItem, getPlanItems, skipPlanItem, snoozePlanItem, unskipPlanItem } from './plan.js';
import { balances, deleteTransaction } from './ledger.js';
import { at, M, makeState } from './testkit.js';

const base = () => makeState({
  startDate: '2026-11-01',
  incomePlans: [{ id: 'job', name: 'Зарплата', amount: M(4_000_000), days: [25], active: true, accountId: 'wallet', categoryId: 'salary', autoSave: { type: 'fixed', value: M(2_000_000) } }],
  recurring: [{ id: 'phone', name: 'Телефон', icon: '📱', amount: M(50_000), day: 28, active: true, accountId: 'wallet', categoryId: 'phone' }],
});
const item = (s, key, today) => getPlanItems(s, today).find((i) => i.key === key);

describe('план и подтверждения', () => {
  it('зарплата: статусы по дням', () => {
    const s = base();
    expect(item(s, 'income:job:2026-11-25', '2026-11-23')).toBeUndefined(); // начнёт следующий период
    expect(item(s, 'income:job:2026-11-25', '2026-11-24')).toMatchObject({ status: 'due' }); // накануне
    expect(item(s, 'income:job:2026-11-25', '2026-11-25')).toMatchObject({ status: 'due' });
    expect(item(s, 'income:job:2026-11-25', '2026-11-27').status).toBe('overdue');
  });

  it('подтверждение зарплаты с изменённой суммой; повтор ничего не меняет', () => {
    let s = base();
    const r1 = confirmPlanItem(s, 'income:job:2026-11-25', { amount: M(4_300_000) }, at('2026-11-25'));
    const r2 = confirmPlanItem(r1.state, 'income:job:2026-11-25', {}, at('2026-11-25'));
    expect(r2.duplicate).toBe(true);
    expect(r2.state.transactions).toHaveLength(1);
    expect(balances(r2.state).wallet).toBe(M(4_300_000));
    expect(item(r2.state, 'income:job:2026-11-25', '2026-11-25')).toMatchObject({ status: 'done', actualAmount: M(4_300_000) });
  });

  it('автонакопление ждёт зарплату и идёт в копилку один раз', () => {
    let s = base();
    expect(item(s, 'autosave:job:2026-11-25', '2026-11-25').status).toBe('waiting');
    expect(() => confirmPlanItem(s, 'autosave:job:2026-11-25', {}, at('2026-11-25'))).toThrow('income_not_confirmed');
    s = confirmPlanItem(s, 'income:job:2026-11-25', {}, at('2026-11-25')).state;
    expect(item(s, 'autosave:job:2026-11-25', '2026-11-25')).toMatchObject({ status: 'due', amount: M(2_000_000) });
    s = confirmPlanItem(s, 'autosave:job:2026-11-25', { amount: M(1_500_000) }, at('2026-11-25')).state;
    s = confirmPlanItem(s, 'autosave:job:2026-11-25', {}, at('2026-11-25')).state;
    expect(balances(s)).toEqual({ wallet: M(2_500_000), savings: M(1_500_000) });
  });

  it('автонакопление в процентах считается от фактической зарплаты', () => {
    let s = base();
    s = { ...s, incomePlans: [{ ...s.incomePlans[0], autoSave: { type: 'percent', value: 10 } }] };
    s = confirmPlanItem(s, 'income:job:2026-11-25', { amount: M(5_000_000) }, at('2026-11-25')).state;
    expect(item(s, 'autosave:job:2026-11-25', '2026-11-25').amount).toBe(M(500_000));
  });

  it('платёж за телефон: списалось больше — исправил сумму и запомнил', () => {
    let s = base();
    expect(item(s, 'recurring:phone:2026-11', '2026-11-27')).toMatchObject({ status: 'due', amount: M(50_000) });
    s = confirmPlanItem(s, 'recurring:phone:2026-11', { amount: M(55_000), rememberAmount: true }, at('2026-11-27')).state;
    expect(balances(s).wallet).toBe(-M(55_000));
    expect(s.recurring[0].amount).toBe(M(55_000));
  });

  it('пропустить, вернуть, напомнить завтра', () => {
    let s = base();
    s = skipPlanItem(s, 'recurring:phone:2026-11', at('2026-11-28')).state;
    expect(item(s, 'recurring:phone:2026-11', '2026-11-28').status).toBe('skipped');
    s = unskipPlanItem(s, 'recurring:phone:2026-11', at('2026-11-28')).state;
    s = snoozePlanItem(s, 'recurring:phone:2026-11', undefined, at('2026-11-28')).state;
    expect(item(s, 'recurring:phone:2026-11', '2026-11-28').status).toBe('snoozed');
    expect(item(s, 'recurring:phone:2026-11', '2026-11-29').status).toBe('overdue');
  });

  it('удалил подтверждение — пункт снова ждёт', () => {
    let s = base();
    const r = confirmPlanItem(s, 'recurring:phone:2026-11', {}, at('2026-11-28'));
    s = deleteTransaction(r.state, r.tx.id, at('2026-11-28')).state;
    expect(item(s, 'recurring:phone:2026-11', '2026-11-28').status).toBe('due');
  });

  it('пункты до начала пользования приложением не показываются', () => {
    const s = { ...base(), settings: { ...base().settings, startDate: '2026-11-30' } };
    const items = getPlanItems(s, '2026-11-30');
    expect(items.find((i) => i.key === 'income:job:2026-11-25')).toBeUndefined();
    expect(items.find((i) => i.key === 'recurring:phone:2026-11')).toBeUndefined();
  });

  it('взносы по контракту попадают в свой период', () => {
    const s = { ...base(), plannedPayments: [{ id: 'uni', name: 'Контракт', icon: '🎓', accountId: 'wallet', categoryId: 'education',
      installments: [{ id: 'i1', amount: M(3_000_000), dueDate: '2026-12-01' }, { id: 'i2', amount: M(3_000_000), dueDate: '2027-03-01' }] }] };
    const items = getPlanItems(s, '2026-11-30');
    expect(items.filter((i) => i.kind === 'installment')).toHaveLength(1);
    expect(items.find((i) => i.kind === 'installment')).toMatchObject({ key: 'installment:uni:i1', status: 'due', index: 0, count: 2 });
  });
});
