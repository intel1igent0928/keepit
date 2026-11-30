import { useMemo } from 'react';
import { useStore } from '../store/hooks.js';
import { sortTransactions } from '../domain/ledger.js';
import { todayISO } from '../domain/dates.js';
import { formatMoney } from '../domain/money.js';
import { groupByDay } from '../domain/report.js';
import { dayTitle, txView } from './txView.js';
import { useT } from './hooks.js';
import { IconTile } from './glyphs.jsx';

/** Только что добавленная операция мягко подсвечивается — видно, что запись появилась. */
const isFresh = (tx) => Date.now() - Date.parse(tx.updatedAt || tx.createdAt) < 1500;

export function TxRow({ tx, onOpen, showDate = false }) {
  const state = useStore((s) => s);
  const { lang } = state.settings;
  const v = txView(state, tx, lang);
  const sub = showDate ? `${v.subtitle} · ${dayTitle(tx.date, todayISO(), lang, { short: true })}` : v.subtitle;
  return (
    <button type="button" className={`tx-row${isFresh(tx) ? ' fresh' : ''}`} onClick={() => onOpen(tx)}>
      <IconTile icon={v.icon} />
      <span className="tx-main">
        <span className="tx-title">{v.title}</span>
        <span className="tx-sub">{sub}</span>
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
  if (!txs.length) return <Empty icon="receipt" text={t('home.empty')} />;
  // На главной — один аккуратный блок, дата в подписи (без отдельной карточки на каждый день).
  return (
    <div className="card list">
      {txs.map((tx) => (
        <TxRow key={tx.id} tx={tx} onOpen={onOpen} showDate />
      ))}
    </div>
  );
}

/** Пустое состояние с подсказкой (5.8). */
export function Empty({ icon, text, action }) {
  return (
    <div className="empty-state">
      <IconTile icon={icon} className="ic-xl" />
      <p>{text}</p>
      {action}
    </div>
  );
}
