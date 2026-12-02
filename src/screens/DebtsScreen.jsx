import { useState } from 'react';
import { useStore } from '../store/hooks.js';
import { debtsSummary } from '../domain/debts.js';
import { todayISO } from '../domain/dates.js';
import { formatMoney } from '../domain/money.js';
import { Empty } from '../ui/TxList.jsx';
import { Choice } from '../ui/fields.jsx';
import { useT } from '../ui/hooks.js';
import { dayTitle } from '../ui/txView.js';
import { SubHeader } from './MoreScreen.jsx';
import { Glyph, IconTile } from '../ui/glyphs.jsx';
import { DebtSheets } from '../ui/DebtSheets.jsx';

/** 5.5 Долги: итог «мне должны / я должен», возвраты частями, правка, «простить», удаление с «Отменить». */
export function DebtsScreen({ onBack }) {
  const state = useStore((s) => s);
  const t = useT();
  const { lang, currency } = state.settings;
  const money = (v) => formatMoney(v, currency, lang);
  const today = todayISO();
  const summary = debtsSummary(state);
  const [tab, setTab] = useState('owedToMe');
  const [sheet, setSheet] = useState(null); // { kind: 'new'|'menu'|'repay'|'edit', debt }
  const list = tab === 'closed' ? summary.closed : summary[tab];

  return (
    <>
      <SubHeader
        title={t('more.debts')}
        onBack={onBack}
        right={<button type="button" className="link" onClick={() => setSheet({ kind: 'new' })}>＋ {t('debts.add')}</button>}
      />

      <div className="totals">
        <div><span className="tx-sub">{t('debts.owedToMe')}</span><b className="pos">{money(summary.totalOwedToMe)}</b></div>
        <div><span className="tx-sub">{t('debts.iOwe')}</span><b className="neg">{money(summary.totalIOwe)}</b></div>
      </div>

      <Choice
        value={tab}
        onChange={setTab}
        options={[
          { value: 'owedToMe', label: `${t('debts.owedToMe')} · ${summary.owedToMe.length}` },
          { value: 'iOwe', label: `${t('debts.iOwe')} · ${summary.iOwe.length}` },
          { value: 'closed', label: `${t('debts.closed')} · ${summary.closed.length}` },
        ]}
      />

      <div className="debt-list">
        {list.length === 0 && (
          <Empty icon="swap" text={t(tab === 'closed' ? 'debts.emptyClosed' : 'debts.empty')} />
        )}
        {list.map((d) => {
          const overdue = d.dueDate && d.dueDate < today && !d.closed;
          const pct = d.amount > 0 ? Math.round((d.repaid / d.amount) * 100) : 0;
          return (
            <button key={d.id} type="button" className={`card goal${overdue ? ' overdue' : ''}`} onClick={() => setSheet({ kind: 'menu', debt: d })}>
              <div className="goal-head">
                <IconTile icon={d.direction === 'iOwe' ? 'arrowOut' : 'arrowIn'} />
                <span className="goal-name">{d.person}</span>
                <span className={`goal-pct ${d.direction === 'iOwe' ? 'neg' : 'pos'}`}>{money(d.remaining)}</span>
              </div>
              {d.repaid > 0 && (
                <div className="progress"><span style={{ width: `${pct}%` }} /></div>
              )}
              <div className="goal-foot">
                <span>{d.writtenOff ? t('debts.writtenOff') : t('debts.repaidOf', { repaid: money(d.repaid), amount: money(d.amount) })}</span>
                {d.dueDate && <span className={overdue ? 'neg' : ''}>{overdue && <Glyph name="alert" />}{dayTitle(d.dueDate, today, lang)}</span>}
              </div>
              {d.note && <div className="goal-hint">{d.note}</div>}
            </button>
          );
        })}
      </div>

      <DebtSheets sheet={sheet} setSheet={setSheet} />
    </>
  );
}
