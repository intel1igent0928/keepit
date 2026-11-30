import { useStore } from '../store/hooks.js';
import { debtsSummary } from '../domain/debts.js';
import { formatShort } from '../domain/money.js';
import { getPeriod } from '../domain/period.js';
import { totals } from '../domain/stats.js';
import { todayISO } from '../domain/dates.js';
import { LANGS } from '../i18n/index.js';
import { useBack, useT } from '../ui/hooks.js';
import { IconBack } from '../ui/icons.jsx';
import { IconTile } from '../ui/glyphs.jsx';
import { Band } from '../ui/Band.jsx';

/** «Ещё»: список разделов — у каждого подпись и главная цифра, чтобы было видно, что внутри, ещё до входа. */
export function MoreScreen({ onOpen }) {
  const state = useStore((s) => s);
  const t = useT();
  const { lang, currency } = state.settings;
  const debts = debtsSummary(state);
  const period = getPeriod(state, todayISO());
  const spent = totals(state, period.start, period.end).expense;
  const short = (v) => formatShort(v, '', lang);
  const planCount = state.incomePlans.length + state.recurring.length + state.dailyBudgets.length + state.plannedPayments.length + state.events.length;
  const debtValue = debts.totalOwedToMe > 0
    ? `${t('more.debtsOwed')} ${short(debts.totalOwedToMe)}`
    : debts.totalIOwe > 0
      ? `${t('more.debtsOwe')} ${short(debts.totalIOwe)}`
      : t('more.debtsNone');
  const lang3 = LANGS.find((l) => l.code === lang);
  const rows = [
    { id: 'plans', icon: 'calendar', tone: 'apricot', title: t('more.plans'), sub: t('more.plansValue'), value: String(planCount) },
    { id: 'debts', icon: 'swap', tone: 'rose', title: t('more.debts'), sub: debtValue, value: '' },
    { id: 'stats', icon: 'chart', tone: 'lilac', title: t('more.stats'), sub: t('more.statsValue'), value: short(spent) },
    { id: 'settings', icon: 'sliders', tone: 'sky', title: t('more.settings'), sub: t('more.settingsValue'), value: `${lang3?.code.toUpperCase() || ''} · ${currency}` },
  ];
  return (
    <>
      <Band variant="more">
        <div className="band-title">{t('tab.more')}</div>
        <div className="band-sub">{t('more.bandSub')}</div>
      </Band>
      {/* Список: иконка, название, что внутри и главная цифра справа */}
      <div className="card list more-list overlap">
        {rows.map((i) => (
          <button key={i.id} type="button" className="tx-row" onClick={() => onOpen(i.id)}>
            <IconTile icon={i.icon} tone={i.tone} />
            <span className="tx-main">
              <span className="tx-title">{i.title}</span>
              <span className="tx-sub">{i.sub}</span>
            </span>
            {i.value && <span className="more-value">{i.value}</span>}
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
      <button type="button" className="back-btn" onClick={onBack} aria-label={t('common.back')}><IconBack /></button>
      <h1 className="h1">{title}</h1>
      <span className="head-right">{right}</span>
    </header>
  );
}
