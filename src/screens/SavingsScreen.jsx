import { useMemo, useState } from 'react';
import { useActions, useStore } from '../store/hooks.js';
import { savingsSummary } from '../domain/savings.js';
import { sortTransactions } from '../domain/ledger.js';
import { todayISO } from '../domain/dates.js';
import { formatMoney } from '../domain/money.js';
import { AmountSheet } from '../ui/AmountSheet.jsx';
import { ActionSheet } from '../ui/ActionSheet.jsx';
import { FormSheet } from '../ui/FormSheet.jsx';
import { Empty, TxGroups } from '../ui/TxList.jsx';
import { useT } from '../ui/hooks.js';
import { useCrud, useNav } from '../ui/nav.js';
import { dayTitle } from '../ui/txView.js';

const savingsId = (state) => state.accounts.find((a) => a.type === 'savings')?.id;
const walletId = (state) => state.accounts.find((a) => a.type === 'wallet')?.id;

/** Форма цели: название, сколько нужно, к какой дате. */
export function GoalForm({ goal, onClose }) {
  const t = useT();
  const crud = useCrud();
  const today = todayISO();
  return (
    <FormSheet
      title={goal ? t('sav.editGoal') : t('sav.newGoal')}
      initial={goal || { icon: '🎯', name: '', target: null, deadline: null }}
      fields={[
        { key: 'icon', type: 'choice', label: t('plans.icon'), options: ['🎯', '💻', '📱', '🚗', '🏠', '✈️', '🎓', '💍', '🎁', '🛟'].map((i) => ({ value: i, label: i })) },
        { key: 'name', type: 'text', label: t('plans.name'), placeholder: t('onb.sav.goalName') },
        { key: 'target', type: 'amount', label: t('onb.sav.goalTarget') },
        { key: 'deadline', type: 'date', label: t('onb.sav.deadline'), optional: true, min: today },
      ]}
      onSubmit={(v) => {
        if (!v.name?.trim()) return crud.run({ ok: false, error: { code: 'name_required' } });
        if (crud.save('goals', { ...v, name: v.name.trim() })) onClose();
        return undefined;
      }}
      onDelete={goal ? () => { onClose(); crud.remove('goals', goal.id); } : null}
      onClose={onClose}
    />
  );
}

/** 5.4 Копилка: баланс, цели с прогрессом и «сколько откладывать в месяц», переводы, автонакопление, история. */
export function SavingsScreen() {
  const state = useStore((s) => s);
  const actions = useActions();
  const t = useT();
  const nav = useNav();
  const crud = useCrud();
  const { lang, currency } = state.settings;
  const today = todayISO();
  const money = (v) => formatMoney(v, currency, lang);
  const summary = useMemo(() => savingsSummary(state, today), [state, today]);
  const sav = savingsId(state);
  const wal = walletId(state);
  const [sheet, setSheet] = useState(null); // { kind: 'goal'|'menu'|'allocate', goal }

  const history = useMemo(
    () => sortTransactions(state.transactions.filter((x) => x.accountId === sav || x.toAccountId === sav)).slice(0, 30),
    [state.transactions, sav],
  );
  const autosaves = state.incomePlans.filter((p) => p.autoSave?.value > 0);

  return (
    <>
      <header className="screen-head">
        <h1 className="h1">{t('tab.savings')}</h1>
      </header>

      <div className="card hero savings">
        <div className="label">{t('sav.balance')}</div>
        <div className="big">{money(summary.balance)}</div>
        <div className="sub">{t('sav.free', { amount: money(summary.free) })}</div>
        <div className="hero-actions">
          <button type="button" onClick={() => nav.openTx(null, 'transfer', { accountId: wal, toAccountId: sav })}>＋ {t('sav.deposit')}</button>
          <button type="button" onClick={() => nav.openTx(null, 'transfer', { accountId: sav, toAccountId: wal })}>− {t('sav.withdraw')}</button>
        </div>
      </div>

      <div className="h2 h2-row">
        <span>{t('sav.goals')}</span>
        <button type="button" className="link" onClick={() => setSheet({ kind: 'goal' })}>＋ {t('sav.newGoal')}</button>
      </div>
      {summary.goals.length === 0 && (
        <Empty icon="🎯" text={t('sav.noGoals')} action={<button type="button" className="btn primary" onClick={() => setSheet({ kind: 'goal' })}>＋ {t('sav.newGoal')}</button>} />
      )}
      {summary.goals.map((g) => (
        <button key={g.id} type="button" className="card goal" onClick={() => setSheet({ kind: 'menu', goal: g })}>
          <div className="goal-head">
            <span className="goal-icon">{g.icon}</span>
            <span className="goal-name">{g.name}</span>
            <span className="goal-pct">{g.pct}%</span>
          </div>
          <div className="progress" role="progressbar" aria-valuenow={g.pct} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${g.pct}%` }} />
          </div>
          <div className="goal-foot">
            <span>{t('goal.progress', { saved: money(g.saved), target: money(g.target) })}</span>
            {g.deadline && <span>{dayTitle(g.deadline, today, lang)}</span>}
          </div>
          {g.monthlyNeeded > 0 && <div className="goal-hint">💡 {t('goal.monthly', { amount: money(g.monthlyNeeded) })}</div>}
          {g.remaining === 0 && <div className="goal-hint done">🎉 {t('sav.reached')}</div>}
        </button>
      ))}

      <div className="h2">{t('sav.auto')}</div>
      <button type="button" className="card list-btn" onClick={() => nav.go('more', 'plans')}>
        {autosaves.length
          ? autosaves.map((p) => (
              <span key={p.id} className="tx-title">
                🏦 {p.autoSave.type === 'percent' ? `${p.autoSave.value}%` : money(p.autoSave.value)} · {p.name}
              </span>
            ))
          : <span className="tx-sub">{t('sav.autoNone')}</span>}
        <span className="link">{t('common.edit')} ›</span>
      </button>

      <div className="h2">{t('sav.history')}</div>
      <TxGroups txs={history} onOpen={(tx) => nav.openTx(tx)} empty={<Empty icon="🏦" text={t('sav.noHistory')} />} />

      {sheet?.kind === 'goal' && <GoalForm goal={sheet.goal} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'menu' && (
        <ActionSheet
          title={`${sheet.goal.icon} ${sheet.goal.name}`}
          onClose={() => setSheet(null)}
          actions={[
            { icon: '＋', label: t('sav.depositGoal'), onClick: () => nav.openTx(null, 'transfer', { accountId: wal, toAccountId: sav, goalId: sheet.goal.id }) },
            summary.free > 0 && { icon: '↘️', label: t('sav.fromFree', { amount: money(summary.free) }), onClick: () => setSheet({ kind: 'allocate', goal: sheet.goal }) },
            sheet.goal.saved > 0 && { icon: '−', label: t('sav.withdrawGoal'), onClick: () => nav.openTx(null, 'transfer', { accountId: sav, toAccountId: wal, goalId: sheet.goal.id }) },
            { icon: '✏️', label: t('common.edit'), onClick: () => setSheet({ kind: 'goal', goal: state.goals.find((x) => x.id === sheet.goal.id) }) },
          ]}
        />
      )}
      {sheet?.kind === 'allocate' && (
        <AmountSheet
          title={`${sheet.goal.icon} ${sheet.goal.name}`}
          subtitle={t('sav.fromFree', { amount: money(summary.free) })}
          initial={Math.min(summary.free, sheet.goal.remaining || summary.free)}
          tone="transfer"
          confirmText={t('sav.allocate')}
          onConfirm={(amount) => {
            setSheet(null);
            crud.run(actions.allocate({ fromGoalId: null, toGoalId: sheet.goal.id, amount }), t('sav.allocated'));
          }}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );
}
