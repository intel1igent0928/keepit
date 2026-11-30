import { fail } from './errors.js';
import { uid } from './ids.js';
import { isValidAmount } from './money.js';
import { touch } from './state.js';

/**
 * Создание/изменение/удаление «плановых» сущностей:
 * incomePlans, recurring, dailyBudgets, templates, goals, plannedPayments, events, categories.
 * Деньги здесь не двигаются — только план.
 */
export const COLLECTIONS = [
  'incomePlans', 'recurring', 'dailyBudgets', 'templates', 'goals', 'plannedPayments', 'events', 'categories',
];

const validDay = (d) => Number.isInteger(d) && d >= 1 && d <= 31;

const VALIDATORS = {
  incomePlans: (x) => {
    if (!isValidAmount(x.amount)) fail('amount_invalid');
    if (!Array.isArray(x.days) || !x.days.length || !x.days.every(validDay)) fail('day_invalid');
    if (x.autoSave && x.autoSave.value > 0) {
      if (x.autoSave.type === 'percent' && x.autoSave.value > 100) fail('percent_invalid');
      if (x.autoSave.type === 'fixed' && !isValidAmount(x.autoSave.value)) fail('amount_invalid');
    }
  },
  recurring: (x) => {
    if (!isValidAmount(x.amount)) fail('amount_invalid');
    if (!validDay(x.day)) fail('day_invalid');
  },
  dailyBudgets: (x) => {
    if (!isValidAmount(x.amount)) fail('amount_invalid');
    if (!['workdays', 'all'].includes(x.days)) fail('invalid_type');
  },
  templates: (x) => { if (!isValidAmount(x.amount)) fail('amount_invalid'); },
  goals: (x) => { if (!isValidAmount(x.target)) fail('amount_invalid'); },
  plannedPayments: (x) => {
    if (!Array.isArray(x.installments) || !x.installments.length) fail('installments_empty');
    x.installments.forEach((i) => { if (!isValidAmount(i.amount)) fail('amount_invalid'); });
  },
  events: (x) => { if (!x.date) fail('date_invalid'); },
  categories: () => {},
};

const DEFAULTS = {
  incomePlans: { active: true, accountId: 'wallet', categoryId: 'salary', icon: '💰', autoSave: null },
  recurring: { active: true, accountId: 'wallet', categoryId: 'other', icon: '📌' },
  dailyBudgets: { days: 'workdays', categoryId: 'lunch', icon: '🍽️' },
  templates: { accountId: 'wallet', categoryId: 'other', icon: '⚡' },
  goals: { icon: '🎯', deadline: null },
  plannedPayments: { accountId: 'wallet', categoryId: 'education', icon: '🎓' },
  events: { yearly: false, budget: 0, reserve: false, icon: '🎉' },
  categories: { kind: 'expense', icon: '📦' },
};

export function upsertEntity(state, collection, input, now = new Date()) {
  if (!COLLECTIONS.includes(collection)) fail('invalid_type');
  const list = state[collection];
  const existing = input.id ? list.find((x) => x.id === input.id) : null;
  const item = { ...DEFAULTS[collection], ...existing, ...input, id: input.id || uid() };
  if (collection === 'plannedPayments') {
    item.installments = item.installments.map((i) => ({ ...i, id: i.id || uid() }));
  }
  VALIDATORS[collection](item);
  const next = existing ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
  return { state: touch({ ...state, [collection]: next }, now), item };
}

export function removeEntity(state, collection, id, now = new Date()) {
  if (!COLLECTIONS.includes(collection)) fail('invalid_type');
  const removed = state[collection].find((x) => x.id === id);
  if (!removed) fail('not_found');
  return { state: touch({ ...state, [collection]: state[collection].filter((x) => x.id !== id) }, now), removed };
}
