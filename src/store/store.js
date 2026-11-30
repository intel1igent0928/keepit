/**
 * Простое хранилище состояния. Одно место, где меняются данные:
 * действие → новое состояние → подписчики (экран) → сохранение.
 * Побочные эффекты (сохранение, уведомления) — ПОСЛЕ изменения, а не внутри setState,
 * как было раньше (из-за этого уведомления уходили дважды).
 */
export function createStore(initialState, { onChange } = {}) {
  let state = initialState;
  const listeners = new Set();
  return {
    get: () => state,
    set(next) {
      if (next === state) return;
      state = next;
      listeners.forEach((l) => l());
      onChange?.(state);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
