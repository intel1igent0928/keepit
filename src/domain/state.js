import { todayISO } from './dates.js';

export const SCHEMA_VERSION = 3;

export const WALLET_ID = 'wallet';
export const SAVINGS_ID = 'savings';

/** Встроенные категории. Название берётся из переводов: `cat.<id>`. */
export const DEFAULT_CATEGORIES = [
  { id: 'food', icon: '🍔', kind: 'expense' },
  { id: 'lunch', icon: '🍽️', kind: 'expense' },
  { id: 'transport', icon: '🚕', kind: 'expense' },
  { id: 'groceries', icon: '🛒', kind: 'expense' },
  { id: 'home', icon: '🏠', kind: 'expense' },
  { id: 'phone', icon: '📱', kind: 'expense' },
  { id: 'internet', icon: '🌐', kind: 'expense' },
  { id: 'subscriptions', icon: '🎵', kind: 'expense' },
  { id: 'health', icon: '💊', kind: 'expense' },
  { id: 'education', icon: '📚', kind: 'expense' },
  { id: 'fun', icon: '🎮', kind: 'expense' },
  { id: 'clothes', icon: '👔', kind: 'expense' },
  { id: 'gifts', icon: '🎁', kind: 'expense' },
  { id: 'travel', icon: '✈️', kind: 'expense' },
  { id: 'other', icon: '📦', kind: 'expense' },
  { id: 'salary', icon: '💰', kind: 'income' },
  { id: 'allowance', icon: '💵', kind: 'income' },
  { id: 'extra', icon: '➕', kind: 'income' },
  { id: 'debt', icon: '🤝', kind: 'system' },
  { id: 'opening', icon: '🏁', kind: 'system' }, // стартовый остаток из онбординга
];

/**
 * Пустое состояние приложения.
 * Всё, что связано с деньгами, — в `transactions`; остальные списки — это план и настройки.
 */
export function createInitialState({ lang = 'ru', currency = 'UZS', now = new Date() } = {}) {
  const iso = now.toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: iso,
    updatedAt: iso,
    settings: {
      lang,
      theme: 'light',
      /** Отметка: светлая тема по умолчанию уже применена (см. withLightDefault). */
      lightDefault: true,
      currency,
      onboarded: false,
      /** Дата начала пользования: плановые пункты до неё не показываем. */
      startDate: todayISO(now),
      /** Для студента: { start: 'YYYY-MM-DD', days: 7 } — «дали деньги на N дней». */
      allowance: null,
      /** Платёж без ответа в день оплаты списывается сам на следующий день (зарплату — только спрашиваем). */
      autoPay: true,
      /** С какого дня работает автосписание: раньше этой даты задним числом ничего не списываем. */
      autoPaySince: todayISO(now),
    },
    accounts: [
      { id: WALLET_ID, type: 'wallet', icon: '👛', allowNegative: true },
      { id: SAVINGS_ID, type: 'savings', icon: '🏦', allowNegative: false },
    ],
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    transactions: [],
    incomePlans: [],
    recurring: [],
    dailyBudgets: [],
    templates: [],
    goals: [],
    debts: [],
    plannedPayments: [],
    events: [],
    /** planKey пунктов, пропущенных в этом периоде. */
    skips: [],
    /** planKey → дата, до которой не напоминать («напомнить завтра»). */
    snoozes: {},
    /** planKey, у которых отменили автосписание: их только спрашиваем. */
    noAuto: [],
  };
}

/** Отмечает время изменения — по нему выбираем более свежую копию при синхронизации. */
export const touch = (state, now = new Date()) => ({ ...state, updatedAt: now.toISOString() });

export const accountsOfType = (state, type) => state.accounts.filter((a) => a.type === type);

/**
 * Раньше по умолчанию стояло «Как в Telegram» — у кого Telegram тёмный, тот видел тёмное приложение.
 * Теперь по умолчанию светлая тема: один раз переводим и старые данные. Выбранную вручную «Тёмную»
 * не трогаем, а «Как в Telegram», выбранное после этого, остаётся.
 */
export function withLightDefault(state) {
  const { settings } = state;
  if (settings.lightDefault) return state;
  return { ...state, settings: { ...settings, theme: settings.theme === 'dark' ? 'dark' : 'light', lightDefault: true } };
}
