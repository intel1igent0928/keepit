import { todayISO } from './dates.js';
import { isValidAmount } from './money.js';
import { addTransaction } from './ledger.js';
import { upsertEntity } from './entities.js';
import { touch } from './state.js';

/**
 * Первый запуск (Фаза 4). Ответы собираются в черновик и применяются ОДНИМ действием
 * в конце («Поехали») — можно вернуться на любой шаг, ничего не потеряется и не задвоится.
 *
 * Главное отличие от старого онбординга: стартуем с реального остатка («сколько денег сейчас»),
 * а не «как будто зарплата только что пришла». И никаких «магических» значений:
 * пустое поле — это «не указано», а не 4 000 000.
 */

export const ONBOARDING_STEPS = ['welcome', 'money', 'income', 'recurring', 'daily', 'savings', 'summary'];
export const INCOME_MODES = ['salary', 'advance', 'allowance', 'irregular'];
export const ALLOWANCE_KINDS = ['monthly', 'days'];

/** Подсказки обязательных платежей (4.5). Название — из переводов `onb.rec.<key>`. */
export const RECURRING_PRESETS = [
  { key: 'phone', icon: '📱', categoryId: 'phone' },
  { key: 'internet', icon: '🌐', categoryId: 'internet' },
  { key: 'rent', icon: '🏠', categoryId: 'home' },
  { key: 'transport', icon: '🚇', categoryId: 'transport' },
  { key: 'subscriptions', icon: '🎵', categoryId: 'subscriptions' },
];

/** Валюта по языку (4.2): узбекский и русский — сумы, английский — доллары. */
export const defaultCurrency = (lang) => (lang === 'en' ? 'USD' : 'UZS');

const amountOrNull = () => ({ amount: null, day: null });

export function emptyAnswers({ lang = 'ru', currency = defaultCurrency(lang) } = {}) {
  return {
    lang,
    currency,
    wallet: null,
    savings: null,
    income: {
      mode: null,
      salary: amountOrNull(),
      advance: amountOrNull(),
      allowance: { kind: 'monthly', amount: null, day: null, days: null },
    },
    recurring: [], // { key, name, icon, categoryId, amount, day }
    daily: { lunch: null, transport: null, days: 'workdays' },
    autosave: { type: null, value: null },
    goal: { name: '', target: null, deadline: null },
    /** Названия для плана на языке пользователя: { salary, advance, allowance, lunch, transport }. */
    names: {},
  };
}

const validDay = (d) => Number.isInteger(d) && d >= 1 && d <= 31;
const payIssue = (p) => (!isValidAmount(p.amount) ? 'amount_invalid' : !validDay(p.day) ? 'day_invalid' : null);

/** Есть ли зарплата/стипендия «по дням», с которой можно откладывать. */
export const hasScheduledIncome = (a) =>
  a.income.mode === 'salary' || a.income.mode === 'advance' || (a.income.mode === 'allowance' && a.income.allowance.kind === 'monthly');

/**
 * Что мешает перейти дальше (код ошибки) или null. Пропустить шаг можно всегда —
 * тогда экран сбрасывает его ответы (skipStep).
 */
export function stepIssue(step, a) {
  switch (step) {
    case 'money':
      if (a.wallet == null) return 'amount_invalid';
      return null;
    case 'income': {
      const { mode, salary, advance, allowance } = a.income;
      if (!mode) return 'choose';
      if (mode === 'salary') return payIssue(salary);
      if (mode === 'advance') return payIssue(advance) || payIssue(salary);
      if (mode === 'allowance') {
        if (allowance.kind === 'monthly') return payIssue(allowance);
        return Number.isInteger(allowance.days) && allowance.days >= 1 && allowance.days <= 366 ? null : 'days_invalid';
      }
      return null;
    }
    case 'recurring':
      for (const r of a.recurring) {
        if (!r.name?.trim()) return 'name_required';
        const issue = payIssue(r);
        if (issue) return issue;
      }
      return null;
    case 'daily':
      return null; // оба поля необязательные
    case 'savings': {
      const { type, value } = a.autosave;
      if (type === 'fixed' && !isValidAmount(value)) return 'amount_invalid';
      if (type === 'percent' && !(Number.isInteger(value) && value >= 1 && value <= 100)) return 'percent_invalid';
      const { name, target } = a.goal;
      if (name.trim() && !isValidAmount(target)) return 'amount_invalid';
      if (!name.trim() && target != null) return 'name_required';
      return null;
    }
    default:
      return null;
  }
}

/** «Пропустить»: сбрасываем ответы шага, чтобы ничего недозаполненного не попало в план. */
export function skipStep(step, a) {
  const empty = emptyAnswers(a);
  switch (step) {
    case 'money': return { ...a, wallet: null, savings: null };
    case 'income': return { ...a, income: { ...empty.income, mode: 'irregular' }, autosave: empty.autosave };
    case 'recurring': return { ...a, recurring: [] };
    case 'daily': return { ...a, daily: empty.daily };
    case 'savings': return { ...a, autosave: empty.autosave, goal: empty.goal };
    default: return a;
  }
}

function add(state, collection, item, now) {
  const res = upsertEntity(state, collection, item, now);
  return [res.state, res.item];
}

/**
 * Применить ответы: стартовые остатки, план дохода, платежи, дневные бюджеты, копилка.
 * Стартовый остаток — операция с ключом `opening:<счёт>`: повторное применение её не задвоит,
 * а в статистике доходов она не считается.
 */
export function applyOnboarding(state, a, now = new Date()) {
  const today = todayISO(now);
  const names = a.names || {};
  let s = touch(
    {
      ...state,
      settings: { ...state.settings, lang: a.lang, currency: a.currency, startDate: today, onboarded: true, allowance: null },
    },
    now,
  );
  const savingsId = s.accounts.find((acc) => acc.type === 'savings')?.id;
  const walletId = s.accounts.find((acc) => acc.type === 'wallet')?.id;

  const opening = (accountId, amount) => {
    if (!(amount > 0)) return;
    s = addTransaction(s, { type: 'income', amount, accountId, categoryId: 'opening', planKey: `opening:${accountId}`, date: today }, now).state;
  };
  opening(walletId, a.wallet);
  opening(savingsId, a.savings);

  let goal = null;
  if (a.goal.name.trim() && a.goal.target) {
    [s, goal] = add(s, 'goals', { name: a.goal.name.trim(), target: a.goal.target, deadline: a.goal.deadline || null }, now);
  }

  const { type, value } = a.autosave;
  const autoSave = hasScheduledIncome(a) && type && value > 0 ? { type, value, goalId: goal?.id || null } : null;
  const plan = (name, p, extra = {}) => ({ name, amount: p.amount, days: [p.day], accountId: walletId, ...extra });
  const { mode, salary, advance, allowance } = a.income;
  if (mode === 'salary') {
    [s] = add(s, 'incomePlans', plan(names.salary, salary, { categoryId: 'salary', icon: '💰', autoSave }), now);
  } else if (mode === 'advance') {
    [s] = add(s, 'incomePlans', plan(names.advance, advance, { categoryId: 'salary', icon: '💵' }), now);
    [s] = add(s, 'incomePlans', plan(names.salary, salary, { categoryId: 'salary', icon: '💰', autoSave }), now);
  } else if (mode === 'allowance' && allowance.kind === 'monthly') {
    [s] = add(s, 'incomePlans', plan(names.allowance, allowance, { categoryId: 'allowance', icon: '🎓', autoSave }), now);
  } else if (mode === 'allowance' && allowance.kind === 'days') {
    s = { ...s, settings: { ...s.settings, allowance: { start: today, days: allowance.days } } };
  }

  for (const r of a.recurring) {
    [s] = add(s, 'recurring', { name: r.name.trim(), icon: r.icon, categoryId: r.categoryId, amount: r.amount, day: r.day, accountId: walletId }, now);
  }

  const daily = [
    ['lunch', '🍽️', a.daily.lunch],
    ['transport', '🚕', a.daily.transport],
  ];
  for (const [categoryId, icon, amount] of daily) {
    if (!(amount > 0)) continue;
    const name = names[categoryId] || '';
    [s] = add(s, 'dailyBudgets', { name, amount, days: a.daily.days, categoryId, icon }, now);
    [s] = add(s, 'templates', { name, icon, amount, categoryId, accountId: walletId }, now);
  }
  return s;
}
