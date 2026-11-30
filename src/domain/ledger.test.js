import { describe, expect, it } from 'vitest';
import { accountBalance, addTransaction, balances, deleteTransaction, restoreTransactions, transfer, updateTransaction } from './ledger.js';
import { at, M, makeState } from './testkit.js';

const now = at('2026-11-30');
const income = (s, amount, extra = {}) => addTransaction(s, { type: 'income', amount, accountId: 'wallet', ...extra }, now);
const expense = (s, amount, extra = {}) => addTransaction(s, { type: 'expense', amount, accountId: 'wallet', ...extra }, now);

describe('журнал операций', () => {
  it('баланс = сумма операций', () => {
    let s = makeState();
    s = income(s, M(1_000_000)).state;
    s = expense(s, M(150_000)).state;
    s = transfer(s, { from: 'wallet', to: 'savings', amount: M(300_000) }, now).state;
    expect(balances(s)).toEqual({ wallet: M(550_000), savings: M(300_000) });
  });

  it('копилка не уходит в минус, кошелёк — может (с предупреждением в интерфейсе)', () => {
    const s = makeState();
    expect(() => transfer(s, { from: 'savings', to: 'wallet', amount: M(1) }, now)).toThrow('insufficient_funds');
    expect(accountBalance(expense(s, M(5_000)).state, 'wallet')).toBe(-M(5_000));
  });

  it('операция с тем же planKey не создаётся дважды', () => {
    let s = makeState();
    const first = income(s, M(4_000_000), { planKey: 'income:p1:2026-11-25' });
    const second = income(first.state, M(4_000_000), { planKey: 'income:p1:2026-11-25' });
    expect(second.duplicate).toBe(true);
    expect(second.state.transactions).toHaveLength(1);
  });

  it('изменение и удаление с отменой', () => {
    let s = income(makeState(), M(100_000)).state;
    const { state: s2, tx } = expense(s, M(30_000), { categoryId: 'food' });
    const s3 = updateTransaction(s2, tx.id, { amount: M(35_000), planKey: 'hack' }, now).state;
    expect(accountBalance(s3, 'wallet')).toBe(M(65_000));
    expect(s3.transactions.find((t) => t.id === tx.id).planKey).toBeNull(); // planKey менять нельзя
    const del = deleteTransaction(s3, tx.id, now);
    expect(accountBalance(del.state, 'wallet')).toBe(M(100_000));
    const back = restoreTransactions(del.state, [del.removed], now).state;
    expect(accountBalance(back, 'wallet')).toBe(M(65_000));
  });

  it('нельзя удалить пополнение копилки, если эти деньги уже потрачены из неё', () => {
    let s = makeState();
    const dep = transfer(s, { from: 'wallet', to: 'savings', amount: M(100) }, now);
    s = addTransaction(dep.state, { type: 'expense', amount: M(80), accountId: 'savings' }, now).state;
    expect(() => deleteTransaction(s, dep.tx.id, now)).toThrow('insufficient_funds');
  });

  it('проверяет ввод', () => {
    const s = makeState();
    expect(() => income(s, 0)).toThrow('amount_invalid');
    expect(() => income(s, -5)).toThrow('amount_invalid');
    expect(() => income(s, 1.5)).toThrow('amount_invalid');
    expect(() => income(s, M(1), { accountId: 'nope' })).toThrow('account_not_found');
    expect(() => transfer(s, { from: 'wallet', to: 'wallet', amount: M(1) }, now)).toThrow('same_account');
  });
});
