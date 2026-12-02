import { initData } from './telegram/tg.js';

/** Адрес бэкенда — из переменной сборки (TODO 6.2), а не localhost в коде. Пусто — приложение работает без сервера. */
export const BACKEND_URL = (import.meta.env?.VITE_BACKEND_URL || '').replace(/\/$/, '');

/**
 * POST на бэкенд с подписью Telegram (initData). Кто пишет, сервер узнаёт из подписи,
 * а не из тела запроса. Возвращает { ok, data } или { ok: false, error } — ошибку показываем честно.
 */
export async function apiPost(path, body, { keepalive = false } = {}) {
  if (!BACKEND_URL) return { ok: false, error: 'no_backend' };
  try {
    const res = await fetch(`${BACKEND_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Init-Data': initData() },
      body: JSON.stringify(body),
      // keepalive — запрос доходит, даже если приложение в этот момент закрывают
      keepalive,
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok !== false) return { ok: true, status: res.status, data };
    const detail = typeof data.detail === 'string' ? data.detail : data.error;
    return { ok: false, status: res.status, error: detail || `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, error: e?.message || 'network' };
  }
}

/** Отзыв / идея (баг #6: при ошибке — честное сообщение, а не «Спасибо!»). */
export const sendFeedback = (text) => apiPost('/api/feedback', { text });

/** Расписание напоминаний бота (TODO 6.7). */
export const syncReminders = (payload, opts) => apiPost('/api/reminders', payload, opts);
