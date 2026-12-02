import { apiPost, BACKEND_URL } from '../api.js';
import { todayISO } from '../domain/dates.js';
import { inTelegram } from '../telegram/tg.js';

/**
 * «Входящие» из чата с ботом: что пользователь сделал там, пока приложение было закрыто.
 *   add     — трата текстом («обед 50 тыс»); id операции придумал бот, поэтому повтор не создаёт дубль
 *             и кнопка «Изменить» под сообщением бота открывает именно её (?tx=<id>);
 *   delete  — «Удалить» под сообщением бота, когда трата уже была в приложении;
 *   confirm — «Пришла / Оплатил» на утренний вопрос; skip — «Не пришла / Пропустить».
 * Каждую команду подтверждаем (ack), даже если она не применилась (план уже удалён и т. п.),
 * иначе она возвращалась бы бесконечно.
 */
export function applyInbox(actions, getState, items, today = todayISO()) {
  const done = [];
  let added = 0;
  let changed = 0;
  const notFuture = (d) => (d && d < today ? d : today); // у сервера «сегодня» по Ташкенту, у телефона может быть иначе
  const hasCategory = (id) => getState().categories.some((c) => c.id === id);
  for (const cmd of items) {
    if (cmd.type === 'add' && cmd.tx) {
      const fallback = cmd.tx.type === 'income' ? 'extra' : 'other';
      const input = {
        id: cmd.tx.id,
        type: cmd.tx.type === 'income' ? 'income' : 'expense',
        amount: cmd.tx.amount,
        // Категории нет (например, своя удалена) — кладём в «Другое» / «Доход», но трату не теряем.
        categoryId: hasCategory(cmd.tx.categoryId) ? cmd.tx.categoryId : fallback,
        note: cmd.tx.note || '',
        date: notFuture(cmd.tx.date),
        accountId: 'wallet',
        source: 'bot',
      };
      const res = actions.addTransaction(input);
      if (res.ok && !res.duplicate) added += 1;
    } else if (cmd.type === 'delete') {
      if (getState().transactions.some((t) => t.id === cmd.txId) && actions.deleteTransaction(cmd.txId).ok) changed += 1;
    } else if (cmd.type === 'confirm') {
      const res = actions.confirmPlanItem(cmd.key, { date: notFuture(cmd.date) });
      if (res.ok && !res.duplicate) changed += 1;
    } else if (cmd.type === 'skip') {
      if (actions.skipPlanItem(cmd.key).ok) changed += 1;
    }
    done.push(cmd.id);
  }
  return { done, added, changed };
}

let running = null;

/** Забрать входящие с сервера, применить и подтвердить. Внутри Telegram и только если есть бэкенд. */
export function syncInbox(store, actions) {
  if (!BACKEND_URL || !inTelegram() || !store.get().settings.onboarded) return Promise.resolve(null);
  if (running) return running; // уже идёт (StrictMode, возврат в приложение) — не применяем дважды
  running = (async () => {
    const res = await apiPost('/api/inbox', {});
    const items = res.ok ? res.data.items || [] : [];
    if (!items.length) return { done: [], added: 0, changed: 0 };
    const out = applyInbox(actions, store.get, items);
    await apiPost('/api/inbox/ack', { ids: out.done });
    return out;
  })().finally(() => {
    running = null;
  });
  return running;
}

/**
 * После «Сбросить всё»: бот забывает расписание (не напомнит об удалённом платеже),
 * а необработанные траты из чата выбрасываем — иначе они вернулись бы после новой настройки.
 */
export async function forgetBotData() {
  if (!BACKEND_URL || !inTelegram()) return;
  await apiPost('/api/reminders', { enabled: false, items: [] });
  const res = await apiPost('/api/inbox', {});
  const ids = res.ok ? (res.data.items || []).map((i) => i.id) : [];
  if (ids.length) await apiPost('/api/inbox/ack', { ids });
}
