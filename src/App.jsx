import { useMemo } from 'react';
import { useStore } from './store/hooks.js';
import { makeT } from './i18n/index.js';
import { addTransaction, formatMoney, getSummary, toMinor, todayISO, createInitialState } from './domain/index.js';

/**
 * Временный экран, пока идут Фазы 3–5 (ввод, онбординг, интерфейс).
 * Показывает, что новая логика работает: расчёт главной на примере.
 */
function demoState(lang) {
  const now = new Date();
  const s = createInitialState({ lang, now });
  const day = Math.min(28, now.getDate());
  let state = {
    ...s,
    incomePlans: [{ id: 'job', name: 'Зарплата', amount: toMinor(4_000_000), days: [25], active: true, accountId: 'wallet', categoryId: 'salary', autoSave: { type: 'fixed', value: toMinor(2_000_000) } }],
    recurring: [{ id: 'phone', name: 'Телефон', icon: '📱', amount: toMinor(50_000), day: day + 1 > 28 ? 1 : day + 1, active: true, accountId: 'wallet', categoryId: 'phone' }],
    dailyBudgets: [{ id: 'lunch', name: 'Обед', amount: toMinor(50_000), days: 'workdays', categoryId: 'lunch' }],
  };
  state = addTransaction(state, { type: 'income', amount: toMinor(2_000_000), accountId: 'wallet' }, now).state;
  return state;
}

export default function App() {
  const lang = useStore((s) => s.settings.lang);
  const t = makeT(lang);
  const today = todayISO();
  const demo = useMemo(() => getSummary(demoState(lang), today), [lang, today]);
  const money = (v) => formatMoney(v, demo.currency, lang);

  return (
    <main>
      <h1 className="h1">{t('dev.title')}</h1>
      <p className="muted" style={{ marginBottom: 16 }}>{t('dev.text')}</p>

      <div className="h2">{t('dev.demo')}</div>
      <div className="card hero">
        <div className="label">{t('home.canSpendToday')}</div>
        <div className="big">{money(demo.perDay)}</div>
        <div className="sub">{t('home.daysUntilPay', { n: demo.period.daysLeft })}</div>
      </div>
      <div className="card">
        <div className="row"><span>{t('home.wallet')}</span><span className="val">{money(demo.wallet)}</span></div>
        <div className="row"><span>{t('home.obligations')}</span><span className="val neg">{money(-demo.obligations)}</span></div>
        <div className="row"><span>{t('home.dailyReserve')}</span><span className="val neg">{money(-demo.dailyReserve)}</span></div>
        <div className="row total"><span>{t('home.free')}</span><span className={`val ${demo.free >= 0 ? 'pos' : 'neg'}`}>{money(demo.free)}</span></div>
      </div>
      <p className="muted">{t('dev.demoNote')}</p>
    </main>
  );
}
