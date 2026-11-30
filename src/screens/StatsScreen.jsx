import { useMemo, useState } from 'react';
import { useStore } from '../store/hooks.js';
import { comparePeriods, spendingByCategory, totals } from '../domain/stats.js';
import { periodAt } from '../domain/report.js';
import { findCategory } from '../domain/categories.js';
import { todayISO } from '../domain/dates.js';
import { formatMoney, formatShort } from '../domain/money.js';
import { categoryName } from '../i18n/index.js';
import { Empty } from '../ui/TxList.jsx';
import { useT } from '../ui/hooks.js';
import { SubHeader } from './MoreScreen.jsx';
import { Glyph, categoryIcon } from '../ui/glyphs.jsx';
import { PeriodSwitch } from './OperationsScreen.jsx';

/** Цвета категорий: приглушённые, природные — различимы в обеих темах, без неона. */
const PALETTE = ['#3f7a63', '#4f6d8f', '#c48a22', '#b4553f', '#8a6a8f', '#7a8450', '#a8775a', '#6b7a86', '#b07a85', '#5f8a8b'];

/** Кольцевая диаграмма на SVG без библиотек. */
function Donut({ rows, total, center }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg viewBox="0 0 140 140" className="donut" role="img" aria-label={center}>
      <circle cx="70" cy="70" r={r} fill="none" stroke="var(--surface2)" strokeWidth="18" />
      {rows.map((row) => {
        const len = (row.amount / total) * c;
        const seg = (
          <circle
            key={row.categoryId}
            cx="70"
            cy="70"
            r={r}
            fill="none"
            stroke={row.color}
            strokeWidth="18"
            strokeDasharray={`${Math.max(0, len - 1.5)} ${c}`}
            strokeDashoffset={-offset}
            transform="rotate(-90 70 70)"
          />
        );
        offset += len;
        return seg;
      })}
      <text x="70" y="74" textAnchor="middle" className="donut-text">{center}</text>
    </svg>
  );
}

/** 5.6 Статистика: траты по категориям за период + сравнение с прошлым периодом «день в день». */
export function StatsScreen({ onBack }) {
  const state = useStore((s) => s);
  const t = useT();
  const { lang, currency } = state.settings;
  const today = todayISO();
  const money = (v) => formatMoney(v, currency, lang);
  const [offset, setOffset] = useState(0);
  const period = useMemo(() => periodAt(state, today, offset), [state, today, offset]);

  const rows = useMemo(() => {
    const raw = spendingByCategory(state, period.start, period.end);
    const top = raw.slice(0, 7);
    const rest = raw.slice(7).reduce((s, r) => s + r.amount, 0);
    const list = rest > 0 ? [...top, { categoryId: '__rest', amount: rest, count: 0 }] : top;
    return list.map((r, i) => ({ ...r, color: PALETTE[i % PALETTE.length] }));
  }, [state, period]);
  const sum = totals(state, period.start, period.end);
  const compare = offset === 0 ? comparePeriods(state, today) : null;
  const name = (id) => (id === '__rest' ? t('stats.rest') : categoryName(findCategory(state, id), lang));
  const icon = (id) => (id === '__rest' ? 'dots' : categoryIcon(findCategory(state, id)));

  return (
    <>
      <SubHeader title={t('more.stats')} onBack={onBack} />
      <PeriodSwitch offset={offset} setOffset={setOffset} period={period} />

      <div className="totals">
        <div><span className="tx-sub">{t('ops.spent')}</span><b>−{money(sum.expense)}</b></div>
        <div><span className="tx-sub">{t('ops.earned')}</span><b className="pos">+{money(sum.income)}</b></div>
      </div>

      {compare?.diffPct != null && (
        <div className={`onb-note${compare.diffPct > 0 ? ' warn' : ''}`}>
          <Glyph name={compare.diffPct > 0 ? 'trendUp' : 'trendDown'} />
          {t(compare.diffPct > 0 ? 'stats.more' : 'stats.less', { pct: Math.abs(compare.diffPct), n: period.daysElapsed })}
          <div className="tx-sub">{t('stats.compareHint', { now: money(compare.current), before: money(compare.previous) })}</div>
        </div>
      )}

      {rows.length === 0 ? (
        <Empty icon="chart" text={t('stats.empty')} />
      ) : (
        <div className="card stats">
          <Donut rows={rows} total={sum.expense || 1} center={formatShort(sum.expense, '', lang)} />
          <div className="legend">
            {rows.map((r) => (
              <div key={r.categoryId} className="legend-row">
                <span className="dot" style={{ background: r.color }} />
                <span className="legend-name"><Glyph name={icon(r.categoryId)} />{name(r.categoryId)}</span>
                <span className="legend-pct">{Math.round((r.amount / (sum.expense || 1)) * 100)}%</span>
                <span className="legend-val">{money(r.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <p className="hint">{t('stats.hint')}</p>
    </>
  );
}
