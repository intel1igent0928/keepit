import { BACKEND_URL, apiPost } from '../api.js';
import { inTelegram } from './tg.js';

/**
 * Пускаем только из Telegram.
 *   1. Telegram при открытии Mini App передаёт подписанные данные запуска (initData).
 *      В обычном браузере их нет → заглушка «Откройте в Telegram».
 *   2. Если подключён бэкенд, он проверяет подпись токеном бота (POST /api/session).
 *      Подделать её без токена нельзя: «ненастоящий Telegram» тоже получит заглушку.
 * В разработке (npm run dev) не мешаем; проверить заглушку локально — ?gate=1.
 */
export function decideAccess({ dev, forceGate, telegram, server }) {
  if (dev && !forceGate) return 'ok';
  if (!telegram) return 'outside';
  if (server === 'invalid') return 'invalid';
  return 'ok';
}

export async function checkAccess() {
  const params = new URLSearchParams(globalThis.location?.search || '');
  const dev = Boolean(import.meta.env?.DEV);
  const forceGate = params.has('gate');
  const telegram = inTelegram();
  let server = 'skip';
  if ((!dev || forceGate) && telegram && BACKEND_URL) {
    const res = await apiPost('/api/session', {});
    // 401 — подпись не наша. Сеть недоступна — не запираем человека из-за сбоя сервера.
    if (!res.ok && res.status === 401) server = 'invalid';
  }
  return decideAccess({ dev, forceGate, telegram, server });
}

/** Ссылка, по которой приложение откроется в Telegram (VITE_BOT_USERNAME — имя бота без @). */
export const botLink = () => {
  const name = (import.meta.env?.VITE_BOT_USERNAME || '').replace(/^@/, '');
  return name ? `https://t.me/${name}` : '';
};
