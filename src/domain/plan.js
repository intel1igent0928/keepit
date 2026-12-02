import { fail } from './errors.js';
import { addDays, makeDate, monthKey, parseISO, todayISO } from './dates.js';
import { addTransaction, findByPlanKey } from './ledger.js';
import { activeIncomePlans, getPeriod, payDatesInMonth } from './period.js';
import { roundForCurrency } from './money.js';
import { touch } from './state.js';

/**
 * План на период: что должно случиться — зарплата, автонакопление, регулярные платежи, взносы.
 * Каждый пункт имеет постоянный ключ (planKey). Подтверждение создаёт РОВНО ОДНУ операцию
 * с этим ключом — повторное нажатие ничего не спишет второй раз.
 *
 * Статусы: upcoming | due (сегодня/завтра) | overdue | snoozed | waiting (ждёт зарплату) | done | skipped
 */

const OVERDUE_LOOKBACK_DAYS = 31;
const KIND_ORDER = { income: 0, autosave: 1, recurring: 2, installment: 3 };

const savingsAccountId = (state) => state.accounts.find((a) => a.type === 'savings')?.id;

function monthsBetween(from, toExclusive) {
  const out = [];
  let { y, m } = parseISO(from);
  const last = parseISO(addDays(toExclusive, -1));
  while (y < last.y || (y === last.y && m <= last.m)) {
    out.push({ y, m });
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return out;
}

/** Все «сырые» пункты плана с датой в [from, toExclusive). */
export function rawPlanItems(state, from, toExclusive) {
  const items = [];
  const inRange = (d) => d >= from && d < toExclusive;
  const months = monthsBetween(from, toExclusive);

  for (const plan of activeIncomePlans(state)) {
    for (const { y, m } of months) {
      for (const date of payDatesInMonth(y, m, plan.days)) {
        if (!inRange(date)) continue;
        const incomeKey = `income:${plan.id}:${date}`;
        items.push({
          key: incomeKey, kind: 'income', refId: plan.id, title: plan.name, icon: plan.icon,
          amount: plan.amount, dueDate: date, accountId: plan.accountId || 'wallet', categoryId: plan.categoryId || 'salary',
        });
        if (plan.autoSave?.value > 0) {
          items.push({
            key: `autosave:${plan.id}:${date}`, kind: 'autosave', refId: plan.id, dependsOn: incomeKey,
            title: plan.name, icon: '🏦', amount: null /* считается от фактической зарплаты */, dueDate: date,
            accountId: plan.accountId || 'wallet', toAccountId: savingsAccountId(state), goalId: plan.autoSave.goalId || null,
          });
        }
      }
    }
  }

  for (const r of state.recurring) {
    if (r.active === false) continue;
    for (const { y, m } of months) {
      const date = makeDate(y, m, r.day);
      if (!inRange(date)) continue;
      items.push({
        key: `recurring:${r.id}:${monthKey(date)}`, kind: 'recurring', refId: r.id, title: r.name, icon: r.icon,
        amount: r.amount, dueDate: date, accountId: r.accountId || 'wallet', categoryId: r.categoryId,
      });
    }
  }

  for (const pp of state.plannedPayments) {
    pp.installments.forEach((inst, index) => {
      if (!inst.dueDate || !inRange(inst.dueDate)) return;
      items.push({
        key: `installment:${pp.id}:${inst.id}`, kind: 'installment', refId: pp.id, title: pp.name, icon: pp.icon,
        amount: inst.amount, dueDate: inst.dueDate, accountId: pp.accountId || 'wallet', categoryId: pp.categoryId,
        index, count: pp.installments.length,
      });
    });
  }

  const start = state.settings?.startDate;
  return start ? items.filter((i) => i.dueDate >= start) : items;
}

function autosaveAmount(state, plan, incomeTx) {
  const { type, value } = plan.autoSave;
  if (type === 'percent') {
    return roundForCurrency(Math.round((incomeTx.amount * value) / 100), state.settings.currency);
  }
  return value;
}

function withStatus(state, item, todayIso) {
  const tx = findByPlanKey(state, item.key);
  let amount = item.amount;
  if (item.kind === 'autosave') {
    const plan = state.incomePlans.find((p) => p.id === item.refId);
    const incomeTx = findByPlanKey(state, item.dependsOn);
    if (!tx && !incomeTx) return { ...item, amount: plan?.autoSave?.type === 'fixed' ? plan.autoSave.value : null, status: 'waiting' };
    amount = tx ? tx.amount : autosaveAmount(state, plan, incomeTx);
  }
  if (tx) return { ...item, amount, status: 'done', txId: tx.id, actualAmount: tx.amount };
  if (state.skips.includes(item.key)) return { ...item, amount, status: 'skipped' };
  const snoozedUntil = state.snoozes?.[item.key];
  let status = 'upcoming';
  if (item.dueDate < todayIso) status = 'overdue';
  else if (item.dueDate <= addDays(todayIso, 1)) status = 'due';
  // Автонакопление «созревает», когда подтвердили зарплату: оно на сегодня, а не «просрочено с 25-го».
  if (item.kind === 'autosave') status = 'due';
  if (status !== 'upcoming' && snoozedUntil && snoozedUntil > todayIso) status = 'snoozed';
  return { ...item, amount, status };
}

/**
 * Пункты плана текущего периода + неподтверждённые просроченные за последний месяц.
 */
export function getPlanItems(state, todayIso, period = getPeriod(state, todayIso)) {
  const from = addDays(todayIso, -OVERDUE_LOOKBACK_DAYS);
  const windowStart = from < period.start ? from : period.start;
  // +«завтра»: зарплата в день окончания периода должна появиться накануне.
  const tomorrowEnd = addDays(todayIso, 2);
  const windowEnd = tomorrowEnd > period.end ? tomorrowEnd : period.end;
  return rawPlanItems(state, windowStart, windowEnd)
    .map((i) => withStatus(state, i, todayIso))
    .filter((i) => i.dueDate >= period.start || ['overdue', 'snoozed'].includes(i.status))
    .sort((a, b) => (a.dueDate === b.dueDate ? KIND_ORDER[a.kind] - KIND_ORDER[b.kind] : a.dueDate < b.dueDate ? -1 : 1));
}

/** Что нужно подтвердить прямо сейчас (карточки «Нужно подтвердить»). */
export const pendingItems = (items) => items.filter((i) => i.status === 'due' || i.status === 'overdue');

export function findPlanItem(state, key, todayIso) {
  return getPlanItems(state, todayIso).find((i) => i.key === key);
}

/**
 * Подтвердить пункт плана. Сумму, дату, счёт можно поправить:
 * «за телефон списалось 55 000, а не 50 000». rememberAmount — сохранить новую сумму на будущее.
 * Повторный вызов с тем же ключом не создаёт вторую операцию.
 */
export function confirmPlanItem(state, key, overrides = {}, now = new Date()) {
  const todayIso = todayISO(now);
  const existing = findByPlanKey(state, key);
  if (existing) return { state, tx: existing, duplicate: true };
  const item = findPlanItem(state, key, todayIso);
  if (!item) fail('plan_item_not_found');
  if (item.status === 'waiting') fail('income_not_confirmed');

  const amount = overrides.amount ?? item.amount;
  const date = overrides.date || todayIso; // по умолчанию — день, когда реально заплатил/получил
  const accountId = overrides.accountId || item.accountId;
  // Платёж в истории называется как в плане («Телефон»), а не категорией («Связь»).
  const defaultNote = item.kind === 'recurring' || item.kind === 'installment' ? item.title || '' : '';
  const base = { amount, date, accountId, note: overrides.note ?? defaultNote, planKey: key };
  const input =
    item.kind === 'income' ? { ...base, type: 'income', categoryId: item.categoryId }
    : item.kind === 'autosave' ? { ...base, type: 'transfer', toAccountId: item.toAccountId, goalId: overrides.goalId ?? item.goalId }
    : { ...base, type: 'expense', categoryId: item.categoryId };

  let res = addTransaction(state, input, now);
  let next = res.state;
  next = { ...next, skips: next.skips.filter((k) => k !== key), snoozes: omit(next.snoozes, key) };

  if (overrides.rememberAmount && amount !== item.amount) {
    if (item.kind === 'recurring') {
      next = { ...next, recurring: next.recurring.map((r) => (r.id === item.refId ? { ...r, amount } : r)) };
    } else if (item.kind === 'income') {
      next = { ...next, incomePlans: next.incomePlans.map((p) => (p.id === item.refId ? { ...p, amount } : p)) };
    }
  }
  return { state: touch(next, now), tx: res.tx, duplicate: false };
}

const omit = (obj = {}, key) => Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

/** «Пропустить в этом месяце». */
export function skipPlanItem(state, key, now = new Date()) {
  if (state.skips.includes(key)) return { state };
  return { state: touch({ ...state, skips: [...state.skips, key], snoozes: omit(state.snoozes, key) }, now) };
}

export function unskipPlanItem(state, key, now = new Date()) {
  return { state: touch({ ...state, skips: state.skips.filter((k) => k !== key) }, now) };
}

/** «Напомнить завтра»: скрыть до указанной даты (по умолчанию — до завтра). */
export function snoozePlanItem(state, key, untilIso, now = new Date()) {
  const until = untilIso || addDays(todayISO(now), 1);
  return { state: touch({ ...state, snoozes: { ...state.snoozes, [key]: until } }, now) };
}

/** Какие пункты списываются сами: регулярные платежи (подписки, связь, аренда) и рассрочки. Зарплату — никогда. */
const AUTO_KINDS = new Set(['recurring', 'installment']);

/**
 * Автосписание: на платёж не ответили в день оплаты → на следующий день он записывается сам,
 * датой «день оплаты + 1», с пометкой auto (в истории видно «списано автоматически», сумму можно поправить).
 * Не трогаем: зарплату (её только спрашиваем), пропущенные, отложенные «напомнить завтра»,
 * те, где пользователь отменил автосписание (noAuto), и всё, что было до включения (autoPaySince) —
 * чтобы при обновлении приложения не списать задним числом старые долги по плану.
 */
export function autoConfirmDue(state, todayIso, now = new Date()) {
  const { autoPay, autoPaySince } = state.settings;
  if (autoPay === false || !autoPaySince) return { state, confirmed: [] };
  const declined = new Set(state.noAuto || []);
  const items = getPlanItems(state, todayIso).filter((i) =>
    AUTO_KINDS.has(i.kind) && i.status === 'overdue' && i.dueDate >= autoPaySince && !declined.has(i.key));
  let s = state;
  const confirmed = [];
  for (const item of items) {
    const res = confirmPlanItem(s, item.key, { date: addDays(item.dueDate, 1) }, now);
    if (res.duplicate) continue;
    s = { ...res.state, transactions: res.state.transactions.map((t) => (t.id === res.tx.id ? { ...t, auto: true } : t)) };
    confirmed.push({ ...res.tx, auto: true, title: itemTitleFor(item) });
  }
  return { state: s, confirmed };
}

const itemTitleFor = (item) => (item.kind === 'installment' ? `${item.title} · ${item.index + 1}/${item.count}` : item.title);

/**
 * «Отменить» автосписание: операцию убираем, а пункт больше сам не списываем —
 * он остаётся в «Нужно подтвердить», где можно указать другую сумму или пропустить.
 */
export function declineAutoPay(state, key, now = new Date()) {
  const tx = findByPlanKey(state, key);
  const noAuto = (state.noAuto || []).includes(key) ? state.noAuto : [...(state.noAuto || []), key];
  return {
    state: touch({ ...state, transactions: tx ? state.transactions.filter((t) => t.id !== tx.id) : state.transactions, noAuto }, now),
    removed: tx || null,
  };
}
