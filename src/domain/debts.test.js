import { describe, expect, it } from 'vitest';
import { createDebt, debtsSummary, deleteDebt, repayDebt, updateDebt, writeOffDebt } from './debts.js';
import { addTransaction, balances, deleteTransaction } from './ledger.js';
import { at, M, makeState } from './testkit.js';

const now = at('2026-11-30');
const funded = () => addTransaction(makeState(), { type: 'income', amount: M(1_000_000), accountId: 'wallet' }, now).state;

describe('долги', () => {
  it('дал в долг из кошелька → вернули частями → закрыт', () => {
    let { state: s, debt } = createDebt(funded(), { direction: 'owedToMe', person: 'Алишер', amount: M(100_000) }, now);
    expect(balances(s).wallet).toBe(M(900_000));
    s = repayDebt(s, debt.id, { amount: M(40_000) }, now).state;
    expect(balances(s).wallet).toBe(M(940_000));
    expect(debtsSummary(s).owedToMe[0]).toMatchObject({ repaid: M(40_000), remaining: M(60_000) });
    expect(() => repayDebt(s, debt.id, { amount: M(70_000) }, now)).toThrow('exceeds_remaining');
    s = repayDebt(s, debt.id, { amount: M(60_000) }, now).state;
    expect(balances(s).wallet).toBe(M(1_000_000)); // вернулся ровно к исходному — без денег «из воздуха»
    expect(debtsSummary(s)).toMatchObject({ owedToMe: [], totalOwedToMe: 0 });
    expect(debtsSummary(s).closed).toHaveLength(1);
  });

  it('взял в долг → кошелёк +, отдал → кошелёк −', () => {
    let { state: s, debt } = createDebt(funded(), { direction: 'iOwe', person: 'Ваня', amount: M(200_000), dueDate: '2026-12-10' }, now);
    expect(balances(s).wallet).toBe(M(1_200_000));
    s = repayDebt(s, debt.id, { amount: M(200_000) }, now).state;
    expect(balances(s).wallet).toBe(M(1_000_000));
  });

  it('старый долг не меняет баланс при создании', () => {
    const { state: s } = createDebt(funded(), { direction: 'iOwe', person: 'Банк', amount: M(500_000), affectsBalance: false }, now);
    expect(balances(s).wallet).toBe(M(1_000_000));
    expect(debtsSummary(s).totalIOwe).toBe(M(500_000));
  });

  it('изменение суммы долга меняет и исходную операцию', () => {
    let { state: s, debt } = createDebt(funded(), { direction: 'owedToMe', person: 'Алишер', amount: M(100_000) }, now);
    s = repayDebt(s, debt.id, { amount: M(50_000) }, now).state;
    expect(() => updateDebt(s, debt.id, { amount: M(40_000) }, now)).toThrow('less_than_repaid');
    s = updateDebt(s, debt.id, { amount: M(150_000) }, now).state;
    expect(balances(s).wallet).toBe(M(900_000)); // 1 000 000 − 150 000 + 50 000
  });

  it('возврат можно удалить как обычную операцию', () => {
    let { state: s, debt } = createDebt(funded(), { direction: 'owedToMe', person: 'Алишер', amount: M(100_000) }, now);
    const r = repayDebt(s, debt.id, { amount: M(100_000) }, now);
    s = deleteTransaction(r.state, r.tx.id, now).state;
    expect(debtsSummary(s).owedToMe[0].remaining).toBe(M(100_000));
  });

  it('удалить долг целиком и простить', () => {
    let { state: s, debt } = createDebt(funded(), { direction: 'owedToMe', person: 'Алишер', amount: M(100_000) }, now);
    const del = deleteDebt(s, debt.id, now);
    expect(balances(del.state).wallet).toBe(M(1_000_000));
    expect(del.removed.transactions).toHaveLength(1);
    s = writeOffDebt(s, debt.id, now).state;
    expect(debtsSummary(s).closed[0]).toMatchObject({ writtenOff: true, remaining: 0 });
  });

  it('проверяет ввод', () => {
    expect(() => createDebt(funded(), { direction: 'owedToMe', person: ' ', amount: M(1) }, now)).toThrow('name_required');
    expect(() => createDebt(funded(), { direction: 'x', person: 'A', amount: M(1) }, now)).toThrow('invalid_type');
  });
});
