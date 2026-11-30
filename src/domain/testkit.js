// Вспомогательные функции только для тестов.
import { createInitialState } from './state.js';
import { toMinor } from './money.js';

/** Местное время указанного дня (полдень), чтобы не зависеть от часового пояса. */
export const at = (iso, time = '12:00:00') => new Date(`${iso}T${time}`);

/** Сумма в минимальных единицах: M(4_000_000) → 400 000 000. */
export const M = (major) => toMinor(major);

export function makeState({ startDate = '2026-11-01', currency = 'UZS', ...rest } = {}) {
  const s = createInitialState({ currency, now: at(startDate) });
  return { ...s, ...rest, settings: { ...s.settings, startDate, ...(rest.settings || {}) } };
}
