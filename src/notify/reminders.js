import { addDays, todayISO } from '../domain/dates.js';
import { findByPlanKey } from '../domain/ledger.js';
import { rawPlanItems } from '../domain/plan.js';
import { debtsSummary } from '../domain/debts.js';
import { upcomingEvents } from '../domain/events.js';
import { formatMoney } from '../domain/money.js';
import { translate } from '../i18n/index.js';

/**
 * Расписание напоминаний бота на 2 недели вперёд (TODO 6.7).
 * Тексты собираем здесь, на языке пользователя, — серверу не нужно знать ни переводов, ни денег:
 * он просто в нужный день отправляет готовые строки.
 *
 * Поводы:
 *   salary   — в день выплаты: «Сегодня Зарплата: 5 000 000 UZS. Когда придёт — подтверди»;
 *   payments — накануне платежа или взноса: «Завтра платёж: Телефон — 50 000 UZS»;
 *   debts    — накануне срока «я должен» и в день срока «мне должны»;
 *   events   — за 3 дня до события.
 */
export const NOTIFY_KINDS = ['salary', 'payments', 'debts', 'events'];
export const DEFAULT_NOTIFY = { enabled: true, kinds: { salary: true, payments: true, debts: true, events: true } };
const HORIZON_DAYS = 14;
const EVENT_LEAD_DAYS = 3;

export const notifySettings = (state) => {
  const n = state.settings.notify || {};
  return { enabled: n.enabled !== false, kinds: { ...DEFAULT_NOTIFY.kinds, ...(n.kinds || {}) } };
};

export function buildReminders(state, todayIso = todayISO()) {
  const { lang, currency } = state.settings;
  const t = (key, params) => translate(lang, key, params);
  const money = (v) => formatMoney(v, currency, lang);
  const { kinds } = notifySettings(state);
  const end = addDays(todayIso, HORIZON_DAYS);
  const inWindow = (date) => date >= todayIso && date < end;
  const items = [];

  const open = (item) => !findByPlanKey(state, item.key) && !state.skips.includes(item.key);
  for (const item of rawPlanItems(state, todayIso, addDays(end, 1)).filter(open)) {
    if (item.kind === 'income' && kinds.salary && inWindow(item.dueDate)) {
      items.push({ key: item.key, date: item.dueDate, text: t('notify.salary', { name: item.title, amount: money(item.amount) }) });
    }
    if ((item.kind === 'recurring' || item.kind === 'installment') && kinds.payments) {
      const date = addDays(item.dueDate, -1);
      if (inWindow(date)) items.push({ key: item.key, date, text: t('notify.payment', { name: item.title, amount: money(item.amount) }) });
    }
  }

  if (kinds.debts) {
    const debts = debtsSummary(state);
    for (const d of debts.iOwe.filter((x) => x.dueDate)) {
      const date = addDays(d.dueDate, -1);
      if (inWindow(date)) items.push({ key: `debt:${d.id}:${d.dueDate}`, date, text: t('notify.debtOwe', { name: d.person, amount: money(d.remaining) }) });
    }
    for (const d of debts.owedToMe.filter((x) => x.dueDate)) {
      if (inWindow(d.dueDate)) items.push({ key: `debt:${d.id}:${d.dueDate}`, date: d.dueDate, text: t('notify.debtOwed', { name: d.person, amount: money(d.remaining) }) });
    }
  }

  if (kinds.events) {
    for (const e of upcomingEvents(state, todayIso, HORIZON_DAYS + EVENT_LEAD_DAYS)) {
      const date = addDays(e.nextDate, -EVENT_LEAD_DAYS);
      if (!inWindow(date)) continue;
      const text = e.budget > 0
        ? t('notify.eventBudget', { name: e.name, amount: money(e.budget) })
        : t('notify.event', { name: e.name });
      items.push({ key: `event:${e.id}:${e.nextDate}`, date, text });
    }
  }

  return items.sort((a, b) => (a.date === b.date ? a.key.localeCompare(b.key) : a.date < b.date ? -1 : 1)).slice(0, 60);
}

/** Что уходит на сервер (POST /api/reminders). */
export function reminderPayload(state, todayIso = todayISO()) {
  const { enabled } = notifySettings(state);
  const t = (key) => translate(state.settings.lang, key);
  return {
    enabled,
    title: t('notify.title'),
    button: t('notify.button'),
    items: enabled ? buildReminders(state, todayIso) : [],
  };
}
