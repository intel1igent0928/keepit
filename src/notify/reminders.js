import { addDays, todayISO } from '../domain/dates.js';
import { findByPlanKey } from '../domain/ledger.js';
import { rawPlanItems } from '../domain/plan.js';
import { debtsSummary } from '../domain/debts.js';
import { upcomingEvents } from '../domain/events.js';
import { formatMoney } from '../domain/money.js';
import { translate } from '../i18n/index.js';
import { getSummary } from '../domain/budget.js';
import { txView } from '../ui/txView.js';
import { buildWeeks } from './weekly.js';

/**
 * Расписание напоминаний бота на 2 недели вперёд (TODO 6.7).
 * Тексты собираем здесь, на языке пользователя, — серверу не нужно знать ни переводов, ни денег:
 * он просто в нужный день отправляет готовые строки.
 *
 * Поводы:
 *   salary   — в день выплаты бот СПРАШИВАЕТ «Пришла?» с кнопками (buildAsks);
 *   payments — накануне: «Завтра платёж: Телефон — 50 000 UZS», в день оплаты — вопрос «Оплатил?» с кнопками;
 *   evening  — вечером «Итоги дня»: на что потрачено сегодня (buildDigest);
 *   debts    — накануне срока «я должен» и в день срока «мне должны»;
 *   events   — за 3 дня до события;
 *   nudge    — каждый день после обеда: «сегодня можно ещё …» или совет записать траты;
 *   weekly   — в понедельник утром: итоги прошлой недели (weekly.js) и платежи этой;
 *   over     — сразу, как только траты вывели за лимит на сегодня (раз в день).
 */
export const NOTIFY_KINDS = ['salary', 'payments', 'nudge', 'evening', 'weekly', 'over', 'debts', 'events'];
export const DEFAULT_NOTIFY = {
  enabled: true,
  kinds: { salary: true, payments: true, evening: true, nudge: true, weekly: true, over: true, debts: true, events: true },
};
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

/**
 * Вопросы бота в день оплаты: «Зарплата пришла?» / «Интернет оплатил?» — с кнопками.
 * Ответ из чата приходит в приложение через «входящие». Не ответил — платёж спишется сам на следующий день.
 */
export function buildAsks(state, todayIso = todayISO()) {
  const { lang, currency } = state.settings;
  const money = (v) => formatMoney(v, currency, lang);
  const { kinds } = notifySettings(state);
  const end = addDays(todayIso, HORIZON_DAYS);
  const open = (item) => !findByPlanKey(state, item.key) && !state.skips.includes(item.key);
  return rawPlanItems(state, todayIso, end)
    .filter(open)
    .filter((i) => (i.kind === 'income' && kinds.salary) || ((i.kind === 'recurring' || i.kind === 'installment') && kinds.payments))
    .map((i) => ({
      key: i.key,
      date: i.dueDate,
      kind: i.kind === 'income' ? 'income' : 'payment',
      title: (i.kind === 'installment' ? `${i.title} · ${i.index + 1}/${i.count}` : i.title || 'KeepIt').slice(0, 80),
      amount: money(i.amount),
    }))
    .sort((a, b) => (a.date === b.date ? a.key.localeCompare(b.key) : a.date < b.date ? -1 : 1))
    .slice(0, 30);
}

const DIGEST_LINES = 8;

/**
 * «Итоги дня» для вечернего сообщения — на языке пользователя, уже готовым текстом.
 * empty: сегодня ничего не записано (бот тогда мягко напомнит записать траты).
 */
export function buildDigest(state, todayIso = todayISO()) {
  const { lang, currency } = state.settings;
  const t = (key, params) => translate(lang, key, params);
  const money = (v) => formatMoney(v, currency, lang);
  const todays = state.transactions.filter((tx) => tx.date === todayIso);
  const spent = todays.filter((tx) => tx.type === 'expense').sort((a, b) => b.amount - a.amount);
  const total = spent.reduce((s, tx) => s + tx.amount, 0);
  const lines = [];
  if (spent.length) {
    lines.push(t('digest.spent', { amount: money(total) }));
    for (const tx of spent.slice(0, DIGEST_LINES)) lines.push(`• ${txView(state, tx, lang).title} — ${money(tx.amount)}`);
    if (spent.length > DIGEST_LINES) lines.push(t('digest.more', { n: spent.length - DIGEST_LINES }));
  } else {
    lines.push(t('digest.none'));
  }
  const sum = getSummary(state, todayIso);
  lines.push('', sum.leftToday >= 0 ? t('digest.left', { amount: money(sum.leftToday) }) : t('digest.over', { amount: money(-sum.leftToday) }));
  return { date: todayIso, text: lines.join('\n').slice(0, 1500), empty: todays.length === 0 };
}

/**
 * Снимок «сколько можно сегодня» для бота: по нему он предупреждает о превышении лимита
 * (и при тратах, записанных в чат) и пишет днём «сегодня можно ещё …». В копейках/тийинах.
 * cats — категории ежедневных трат (обед, транспорт): они отложены отдельно и лимит не уменьшают.
 */
export function buildLimit(state, todayIso = todayISO()) {
  const sum = getSummary(state, todayIso);
  return { date: todayIso, left: sum.leftToday, cats: [...new Set(state.dailyBudgets.map((b) => b.categoryId))].slice(0, 20) };
}

/** Что уходит на сервер (POST /api/reminders). */
export function reminderPayload(state, todayIso = todayISO()) {
  const { enabled, kinds } = notifySettings(state);
  const t = (key) => translate(state.settings.lang, key);
  return {
    enabled,
    title: t('notify.title'),
    button: t('notify.button'),
    lang: state.settings.lang,
    currency: state.settings.currency,
    items: enabled ? buildReminders(state, todayIso) : [],
    asks: enabled ? buildAsks(state, todayIso) : [],
    digest: enabled ? buildDigest(state, todayIso) : null,
    evening: kinds.evening,
    nudge: kinds.nudge,
    weekly: kinds.weekly,
    weeks: enabled && kinds.weekly ? buildWeeks(state, todayIso) : [],
    limit: enabled && kinds.over ? buildLimit(state, todayIso) : null,
  };
}
