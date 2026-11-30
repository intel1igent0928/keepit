import { useState } from 'react';
import { useActions, useStore } from '../store/hooks.js';
import { debtsSummary } from '../domain/debts.js';
import { todayISO } from '../domain/dates.js';
import { formatMoney } from '../domain/money.js';
import { haptic } from '../telegram/tg.js';
import { AmountSheet } from '../ui/AmountSheet.jsx';
import { ActionSheet } from '../ui/ActionSheet.jsx';
import { FormSheet } from '../ui/FormSheet.jsx';
import { Empty } from '../ui/TxList.jsx';
import { Choice } from '../ui/fields.jsx';
import { useToast } from '../ui/Toast.jsx';
import { useT } from '../ui/hooks.js';
import { useCrud } from '../ui/nav.js';
import { dayTitle } from '../ui/txView.js';
import { SubHeader } from './MoreScreen.jsx';
import { Glyph, IconTile } from '../ui/glyphs.jsx';

/** 5.5 Долги: итог «мне должны / я должен», возвраты частями, правка, «простить», удаление с «Отменить». */
export function DebtsScreen({ onBack }) {
  const state = useStore((s) => s);
  const actions = useActions();
  const toast = useToast();
  const crud = useCrud();
  const t = useT();
  const { lang, currency } = state.settings;
  const money = (v) => formatMoney(v, currency, lang);
  const today = todayISO();
  const summary = debtsSummary(state);
  const [tab, setTab] = useState('owedToMe');
  const [sheet, setSheet] = useState(null); // { kind: 'new'|'menu'|'repay'|'edit', debt }
  const list = tab === 'closed' ? summary.closed : summary[tab];

  const remove = (debt) => {
    const res = actions.deleteDebt(debt.id);
    if (!res.ok) return toast.error(res.error);
    haptic('warning');
    return toast.show({ text: t('common.deleted'), action: { label: t('common.undo'), onClick: () => actions.restoreDebt(res.removed) } });
  };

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

      {sheet?.kind === 'new' && (
        <FormSheet
          title={t('debts.add')}
          initial={{ direction: 'owedToMe', person: '', amount: null, dueDate: null, note: '', affectsBalance: true }}
          fields={[
            { key: 'direction', type: 'choice', label: t('debts.direction'), options: [{ value: 'owedToMe', label: <><Glyph name="arrowOut" /> {t('debts.gave')}</> }, { value: 'iOwe', label: <><Glyph name="arrowIn" /> {t('debts.took')}</> }] },
            { key: 'person', type: 'text', label: t('debts.person'), placeholder: t('debts.personPlaceholder') },
            { key: 'amount', type: 'amount', label: t('onb.rec.amount') },
            { key: 'dueDate', type: 'date', label: t('debts.dueDate'), optional: true, min: today },
            { key: 'note', type: 'text', label: t('tx.notePlaceholder'), optional: true },
            { key: 'affectsBalance', type: 'toggle', label: t('debts.affects'), hint: t('debts.affectsHint') },
          ]}
          onSubmit={(v) => {
            if (crud.run(actions.createDebt(v), t('debts.added'))) setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet?.kind === 'menu' && (
        <ActionSheet
          title={`${sheet.debt.person} · ${money(sheet.debt.remaining)}`}
          onClose={() => setSheet(null)}
          actions={[
            !sheet.debt.closed && { icon: 'cash', label: t(sheet.debt.direction === 'iOwe' ? 'debts.repayMine' : 'debts.repayTheirs'), onClick: () => setSheet({ kind: 'repay', debt: sheet.debt }) },
            { icon: 'edit', label: t('common.edit'), onClick: () => setSheet({ kind: 'edit', debt: sheet.debt }) },
            !sheet.debt.closed && { icon: 'feather', label: t('debts.writeOff'), onClick: () => crud.run(actions.writeOffDebt(sheet.debt.id), t('debts.writtenOff')) },
            { icon: 'trash', label: t('common.delete'), danger: true, onClick: () => remove(sheet.debt) },
          ]}
        />
      )}

      {sheet?.kind === 'repay' && (
        <AmountSheet
          title={`${sheet.debt.person}`}
          subtitle={t('debts.remaining', { amount: money(sheet.debt.remaining) })}
          initial={sheet.debt.remaining}
          tone={sheet.debt.direction === 'iOwe' ? 'expense' : 'income'}
          confirmText={t('debts.repaid')}
          onConfirm={(amount) => {
            const debt = sheet.debt;
            setSheet(null);
            const res = actions.repayDebt(debt.id, { amount });
            if (!res.ok) return toast.error(res.error);
            haptic('success');
            return toast.show({
              text: `${debt.person} ${money(amount)}`,
              action: { label: t('common.undo'), onClick: () => actions.deleteTransaction(res.tx.id) },
            });
          }}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet?.kind === 'edit' && (
        <FormSheet
          title={t('common.edit')}
          initial={{ person: sheet.debt.person, amount: sheet.debt.amount, dueDate: sheet.debt.dueDate, note: sheet.debt.note }}
          fields={[
            { key: 'person', type: 'text', label: t('debts.person') },
            { key: 'amount', type: 'amount', label: t('onb.rec.amount'), hint: sheet.debt.affectsBalance ? t('debts.editHint') : null },
            { key: 'dueDate', type: 'date', label: t('debts.dueDate'), optional: true },
            { key: 'note', type: 'text', label: t('tx.notePlaceholder'), optional: true },
          ]}
          onSubmit={(v) => {
            if (crud.run(actions.updateDebt(sheet.debt.id, v), t('tx.updated'))) setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );
}
