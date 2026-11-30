import { useStore } from '../store/hooks.js';
import { debtsSummary } from '../domain/debts.js';
import { formatMoney } from '../domain/money.js';
import { useBack, useT } from '../ui/hooks.js';

/** «Ещё»: Планы, Долги, Статистика, Настройки. */
export function MoreScreen({ onOpen }) {
  const state = useStore((s) => s);
  const t = useT();
  const { lang, currency } = state.settings;
  const debts = debtsSummary(state);
  const items = [
    { id: 'plans', icon: '🗓️', title: t('more.plans'), sub: t('more.plansSub', { n: state.incomePlans.length + state.recurring.length + state.dailyBudgets.length }) },
    {
      id: 'debts',
      icon: '🤝',
      title: t('more.debts'),
      sub: debts.totalIOwe || debts.totalOwedToMe
        ? `${t('debts.owedToMe')}: ${formatMoney(debts.totalOwedToMe, currency, lang)} · ${t('debts.iOwe')}: ${formatMoney(debts.totalIOwe, currency, lang)}`
        : t('more.debtsSub'),
    },
    { id: 'stats', icon: '📊', title: t('more.stats'), sub: t('more.statsSub') },
    { id: 'settings', icon: '⚙️', title: t('more.settings'), sub: t('more.settingsSub') },
  ];
  return (
    <>
      <header className="screen-head">
        <h1 className="h1">{t('tab.more')}</h1>
      </header>
      <div className="card list">
        {items.map((i) => (
          <button key={i.id} type="button" className="tx-row" onClick={() => onOpen(i.id)}>
            <span className="tx-icon">{i.icon}</span>
            <span className="tx-main">
              <span className="tx-title">{i.title}</span>
              <span className="tx-sub">{i.sub}</span>
            </span>
            <span className="chevron">›</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** Шапка вложенного экрана с «‹ Назад» (в Telegram — ещё и системная кнопка). */
export function SubHeader({ title, onBack, right }) {
  const t = useT();
  useBack(onBack);
  return (
    <header className="screen-head">
      <button type="button" className="back-btn" onClick={onBack} aria-label={t('common.back')}>‹</button>
      <h1 className="h1">{title}</h1>
      <span className="head-right">{right}</span>
    </header>
  );
}
