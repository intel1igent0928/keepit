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
 * Отправлять расписание, сводку дня и снимок лимита на сервер, когда они меняются:
 * через полторы секунды после каждой записи, при запуске и сразу, когда приложение сворачивают или закрывают
 * (запрос с keepalive доходит, даже если Telegram уже закрыл окно). Если ничего не поменялось — не отправляем.
 * Так вечерние итоги и предупреждение о лимите знают о каждой трате, а не только о тех, после которых
 * приложение оставалось открытым несколько секунд.
 * Работает только внутри Telegram и только если задан адрес бэкенда (VITE_BACKEND_URL).
 */
export function startReminderSync(store, { delayMs = 1500 } = {}) {
  if (!BACKEND_URL || !inTelegram()) return () => {};
  let timer = null;
  const run = async ({ keepalive = false } = {}) => {
    clearTimeout(timer);
    const state = store.get();
    if (!state.settings.onboarded) return;
    const payload = reminderPayload(state);
    const hash = JSON.stringify(payload);
    if (hash === readHash()) return;
    const res = await syncReminders(payload, { keepalive });
    if (res.ok) writeHash(hash);
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(run, delayMs);
  };
  const flush = () => run({ keepalive: true });
  const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); };
  schedule();
  const unsubscribe = store.subscribe(schedule);
  document.addEventListener('visibilitychange', onVisibility);
  globalThis.addEventListener?.('pagehide', flush);
  return () => {
    clearTimeout(timer);
    unsubscribe();
    document.removeEventListener('visibilitychange', onVisibility);
    globalThis.removeEventListener?.('pagehide', flush);
  };
}
