import { initData, telegramUser } from './telegram/tg.js';

/** Адрес бэкенда — из переменной сборки (TODO 6.2), а не localhost в коде. */
export const BACKEND_URL = (import.meta.env?.VITE_BACKEND_URL || '').replace(/\/$/, '');

/**
 * Отзыв / идея. Возвращает { ok, error }. Ошибку показываем честно,
 * а не «Спасибо!», как раньше (баг #6).
 */
export async function sendFeedback(text) {
  if (!BACKEND_URL) return { ok: false, error: 'no_backend' };
  const user = telegramUser();
  try {
    const res = await fetch(`${BACKEND_URL}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Init-Data': initData() },
      body: JSON.stringify({ text, user_id: user?.id || 0, user_name: user?.username || 'Аноним' }),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.ok !== false ? { ok: true } : { ok: false, error: data.error || `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, error: e?.message || 'network' };
  }
}
