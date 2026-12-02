import * as D from '../domain/index.js';

/**
 * Все действия приложения. Каждое вызывает чистую функцию из domain/ и
 * возвращает { ok: true, ... } или { ok: false, error } (ошибку показываем пользователю).
 * listeners — подписка на события («зарплата подтверждена» и т. п.) для уведомлений.
 */
export function createActions(store, { onError, clock = () => new Date() } = {}) {
  const listeners = new Set();
  const emit = (event) => listeners.forEach((l) => l(event));

  const exec = (fn, event) => {
    try {
      const res = fn(store.get(), clock());
      if (res?.state) store.set(res.state);
      const out = { ok: true, ...res };
      if (event && !res?.duplicate) emit({ ...event(out), at: clock() });
      return out;
    } catch (error) {
      if (error instanceof D.DomainError) {
        onError?.(error);
        return { ok: false, error };
      }
      throw error;
    }
  };

  return {
    onEvent(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    // Журнал
    addTransaction: (input) => exec((s, now) => D.addTransaction(s, input, now), (r) => ({ type: 'tx_added', tx: r.tx })),
    updateTransaction: (id, patch) => exec((s, now) => D.updateTransaction(s, id, patch, now)),
    deleteTransaction: (id) => exec((s, now) => D.deleteTransaction(s, id, now)),
    restoreTransactions: (txs) => exec((s, now) => D.restoreTransactions(s, txs, now)),
    transfer: (input) => exec((s, now) => D.transfer(s, input, now)),
    allocate: (input) => exec((s, now) => D.allocate(s, input, now)),
    applyTemplate: (id, overrides) => exec((s, now) => D.applyTemplate(s, id, overrides, now), (r) => ({ type: 'tx_added', tx: r.tx })),

    // План
    confirmPlanItem: (key, overrides) =>
      exec((s, now) => D.confirmPlanItem(s, key, overrides, now), (r) => ({ type: 'plan_confirmed', key, tx: r.tx })),
    skipPlanItem: (key) => exec((s, now) => D.skipPlanItem(s, key, now)),
    unskipPlanItem: (key) => exec((s, now) => D.unskipPlanItem(s, key, now)),
    snoozePlanItem: (key, until) => exec((s, now) => D.snoozePlanItem(s, key, until, now)),
    /** Автосписание платежей, на которые не ответили вчера. Ничего не изменилось — состояние то же. */
    runAutoPay: () => exec((s, now) => {
      const res = D.autoConfirmDue(s, D.todayISO(now), now);
      return res.confirmed.length ? res : { confirmed: [] };
    }),
    declineAutoPay: (key) => exec((s, now) => D.declineAutoPay(s, key, now)),
    saveLeftover: (input) => exec((s, now) => D.saveLeftover(s, input, now)),

    // Сущности плана
    upsert: (collection, item) => exec((s, now) => D.upsertEntity(s, collection, item, now)),
    remove: (collection, id) => exec((s, now) => D.removeEntity(s, collection, id, now)),

    // Долги
    createDebt: (input) => exec((s, now) => D.createDebt(s, input, now), (r) => ({ type: 'debt_created', debt: r.debt })),
    repayDebt: (id, input) => exec((s, now) => D.repayDebt(s, id, input, now), (r) => ({ type: 'debt_repaid', debtId: id, tx: r.tx })),
    updateDebt: (id, patch) => exec((s, now) => D.updateDebt(s, id, patch, now)),
    writeOffDebt: (id) => exec((s, now) => D.writeOffDebt(s, id, now)),
    deleteDebt: (id) => exec((s, now) => D.deleteDebt(s, id, now)),
    restoreDebt: (removed) => exec((s, now) => D.restoreDebt(s, removed, now)),

    // Первый запуск: все ответы онбординга — одним действием
    completeOnboarding: (answers) => exec((s, now) => ({ state: D.applyOnboarding(s, answers, now) })),

    // Настройки
    updateSettings: (patch) => exec((s, now) => ({ state: D.touch({ ...s, settings: { ...s.settings, ...patch } }, now) })),
    replaceState: (next) => exec(() => ({ state: next })),
  };
}
