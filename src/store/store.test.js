import { describe, expect, it, vi } from 'vitest';
import { createStore } from './store.js';
import { createActions } from './actions.js';
import { accountBalance } from '../domain/ledger.js';
import { at, M, makeState } from '../domain/testkit.js';

function setup(state = makeState()) {
  const onChange = vi.fn();
  const onError = vi.fn();
  const store = createStore(state, { onChange });
  const actions = createActions(store, { onError, clock: () => at('2026-11-30') });
  return { store, actions, onChange, onError };
}

describe('store и действия', () => {
  it('изменение → подписчики → сохранение, по одному разу', () => {
    const { store, actions, onChange } = setup();
    const listener = vi.fn();
    store.subscribe(listener);
    actions.addTransaction({ type: 'income', amount: M(100), accountId: 'wallet' });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('ошибка возвращается, а не роняет приложение; состояние не меняется', () => {
    const { store, actions, onError } = setup();
    const before = store.get();
    const res = actions.transfer({ from: 'savings', to: 'wallet', amount: M(100) });
    expect(res.ok).toBe(false);
    expect(res.error.code).toBe('insufficient_funds');
    expect(onError).toHaveBeenCalledOnce();
    expect(store.get()).toBe(before);
  });

  it('Баг #3: двойной тап по «Оплатил» — одно списание и одно событие для уведомления', () => {
    const { store, actions } = setup(makeState({
      recurring: [{ id: 'phone', name: 'Телефон', amount: M(50_000), day: 30, active: true, accountId: 'wallet', categoryId: 'phone' }],
    }));
    const events = [];
    actions.onEvent((e) => events.push(e));
    actions.confirmPlanItem('recurring:phone:2026-11');
    actions.confirmPlanItem('recurring:phone:2026-11');
    expect(store.get().transactions).toHaveLength(1);
    expect(accountBalance(store.get(), 'wallet')).toBe(-M(50_000));
    expect(events.filter((e) => e.type === 'plan_confirmed')).toHaveLength(1);
  });

  it('удаление долга и «Отменить»', () => {
    const { store, actions } = setup();
    actions.addTransaction({ type: 'income', amount: M(1_000), accountId: 'wallet' });
    const { debt } = actions.createDebt({ direction: 'owedToMe', person: 'A', amount: M(100) });
    const { removed } = actions.deleteDebt(debt.id);
    expect(accountBalance(store.get(), 'wallet')).toBe(M(1_000));
    actions.restoreDebt(removed);
    expect(accountBalance(store.get(), 'wallet')).toBe(M(900));
    expect(store.get().debts).toHaveLength(1);
  });
});
