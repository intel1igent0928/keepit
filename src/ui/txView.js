import { accountName, categoryName, translate } from '../i18n/index.js';
import { findCategory } from '../domain/categories.js';
import { diffDays } from '../domain/dates.js';
import { formatMoney } from '../domain/money.js';
import { categoryIcon } from './glyphs.jsx';

const DATE_LOCALES = { ru: 'ru-RU', en: 'en-US', uz: 'uz-Latn-UZ' };
export const dateLocale = (lang) => DATE_LOCALES[lang] || 'ru-RU';

/** Как показать операцию в списке и в тосте. */
export function txView(state, tx, lang) {
  const t = (key, params) => translate(lang, key, params);
  const acc = (id) => accountName(state.accounts.find((a) => a.id === id), lang);
  const category = findCategory(state, tx.categoryId);
  const currency = state.settings.currency;

  let icon = category ? categoryIcon(category) : 'box';
  let title = tx.note || (category ? categoryName(category, lang) : '');
  let subtitle = tx.note && category ? categoryName(category, lang) : acc(tx.accountId);
  let sign = '';
  let tone = 'neutral';

  if (tx.type === 'expense') {
    sign = '−';
    tone = 'expense';
  } else if (tx.type === 'income') {
    sign = '+';
    tone = 'income';
  } else if (tx.type === 'transfer') {
    // Понятнее, чем «Кошелёк → Копилка»: «В копилку · Ноутбук» / «Из копилки».
    const type = (id) => state.accounts.find((a) => a.id === id)?.type;
    const goal = state.goals.find((g) => g.id === tx.goalId);
    const toSavings = type(tx.toAccountId) === 'savings';
    const fromSavings = type(tx.accountId) === 'savings';
    icon = toSavings ? 'piggy' : fromSavings ? 'wallet' : 'swap';
    tone = 'neutral';
    title = toSavings ? t('tx.toSavings') : fromSavings ? t('tx.fromSavings') : `${acc(tx.accountId)} → ${acc(tx.toAccountId)}`;
    subtitle = [goal && goal.name, tx.note].filter(Boolean).join(' · ') || t('tx.transfer');
  } else if (tx.type === 'allocate') {
    icon = 'piggy';
    title = tx.note || t('tx.allocate');
    subtitle = acc(tx.accountId);
  }
  if (tx.debtId) {
    icon = 'swap';
    const debt = state.debts.find((d) => d.id === tx.debtId);
    const role = tx.debtRole === 'principal' ? (debt?.direction === 'iOwe' ? 'tx.debtTook' : 'tx.debtGave') : 'tx.debtRepaid';
    title = debt?.person || title;
    subtitle = tx.note ? `${t(role)} · ${tx.note}` : t(role);
  }
  if (!title) title = t(`tx.${tx.type}`);
  if (tx.auto) subtitle = `${subtitle} · ${t('tx.autoPaid')}`;
  if (tx.source === 'bot') subtitle = `${subtitle} · ${t('tx.fromChat')}`;

  const amount = formatMoney(tx.amount, currency, lang);
  return { icon, title, subtitle, sign, tone, amountText: `${sign}${amount}` };
}

/** Заголовок дня в списке: Сегодня / Вчера / 28 ноября. */
export function dayTitle(dateIso, todayIso, lang, { short = false } = {}) {
  const n = diffDays(dateIso, todayIso);
  if (n === 0) return translate(lang, 'rel.today');
  if (n === -1) return translate(lang, 'rel.yesterday');
  const [y, m, d] = dateIso.split('-').map(Number);
  const sameYear = dateIso.slice(0, 4) === todayIso.slice(0, 4);
  return new Intl.DateTimeFormat(dateLocale(lang), { day: 'numeric', month: short ? 'short' : 'long', ...(sameYear ? {} : { year: 'numeric' }) })
    .format(new Date(y, m - 1, d));
}
