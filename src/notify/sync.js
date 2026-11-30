import { BACKEND_URL, syncReminders } from '../api.js';
import { inTelegram } from '../telegram/tg.js';
import { reminderPayload } from './reminders.js';

const HASH_KEY = 'keepit_reminders_sent';
const readHash = () => {
  try {
    return globalThis.localStorage?.getItem(HASH_KEY) || '';
  } catch {
    return '';
  }
};
const writeHash = (h) => {
  try {
    globalThis.localStorage?.setItem(HASH_KEY, h);
  } catch {
    /* приватный режим */
  }
};

/**
 * Отправлять расписание напоминаний на сервер, когда оно меняется:
 * через несколько секунд после правки и один раз при запуске. Если расписание то же — не отправляем.
 * Работает только внутри Telegram и только если задан адрес бэкенда (VITE_BACKEND_URL).
 */
export function startReminderSync(store, { delayMs = 4000 } = {}) {
  if (!BACKEND_URL || !inTelegram()) return () => {};
  let timer = null;
  const run = async () => {
    const state = store.get();
    if (!state.settings.onboarded) return;
    const payload = reminderPayload(state);
    const hash = JSON.stringify(payload);
    if (hash === readHash()) return;
    const res = await syncReminders(payload);
    if (res.ok) writeHash(hash);
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(run, delayMs);
  };
  schedule();
  const unsubscribe = store.subscribe(schedule);
  return () => {
    clearTimeout(timer);
    unsubscribe();
  };
}
