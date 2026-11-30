import { useMemo } from 'react';
import { useStore } from '../store/hooks.js';
import { sortTransactions } from '../domain/ledger.js';
import { todayISO } from '../domain/dates.js';
import { formatMoney } from '../domain/money.js';
import { groupByDay } from '../domain/report.js';
import { dayTitle, txView } from './txView.js';
import { useT } from './hooks.js';

export function TxRow({ tx, onOpen }) {
  const state = useStore((s) => s);
  const v = txView(state, tx, state.settings.lang);
  return (
    <button type="button" className="tx-row" onClick={() => onOpen(tx)}>
      <span className="tx-icon">{v.icon}</span>
      <span className="tx-main">
        <span className="tx-title">{v.title}</span>
        <span className="tx-sub">{v.subtitle}</span>
      </span>
      <span className={`tx-amount ${v.tone}`}>{v.amountText}</span>
    </button>
  );
}

/** Операции по дням; totals — показать итог расходов за день. */
export function TxGroups({ txs, onOpen, totals = false, empty }) {
  const { lang, currency } = useStore((s) => s.settings);
  const today = todayISO();
  const groups = useMemo(() => groupByDay(txs), [txs]);
  if (!groups.length) return empty || null;
  return (
    <div className="tx-list">
      {groups.map((g) => (
        <section key={g.date}>
          <div className="tx-day">
            <span>{dayTitle(g.date, today, lang)}</span>
            {totals && g.expense > 0 && <span>−{formatMoney(g.expense, currency, lang)}</span>}
          </div>
          <div className="card list">
            {g.items.map((tx) => (
              <TxRow key={tx.id} tx={tx} onOpen={onOpen} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Последние операции (главная). */
export function TxList({ limit = 5, onOpen }) {
  const transactions = useStore((s) => s.transactions);
  const t = useT();
  const txs = useMemo(() => sortTransactions(transactions).slice(0, limit), [transactions, limit]);
  return <TxGroups txs={txs} onOpen={onOpen} empty={<Empty icon="🧾" text={t('home.empty')} />} />;
}

/** Пустое состояние с подсказкой (5.8). */
export function Empty({ icon, text, action }) {
  return (
    <div className="empty">
      <div className="empty-icon" aria-hidden="true">{icon}</div>
      <p>{text}</p>
      {action}
    </div>
  );
}
