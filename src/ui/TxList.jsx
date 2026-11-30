import { useMemo } from 'react';
import { useStore } from '../store/hooks.js';
import { sortTransactions } from '../domain/ledger.js';
import { todayISO } from '../domain/dates.js';
import { dayTitle, txView } from './txView.js';
import { useT } from './hooks.js';

/** Список операций по дням. Тап по строке — правка (3.4). Полный экран «Операции» — в Фазе 5. */
export function TxList({ limit = 30, onOpen }) {
  const state = useStore((s) => s);
  const t = useT();
  const { lang } = state.settings;
  const today = todayISO();

  const groups = useMemo(() => {
    const list = sortTransactions(state.transactions).slice(0, limit);
    const out = [];
    for (const tx of list) {
      if (out.at(-1)?.date !== tx.date) out.push({ date: tx.date, items: [] });
      out.at(-1).items.push(tx);
    }
    return out;
  }, [state.transactions, limit]);

  if (!groups.length) return <p className="hint">{t('home.empty')}</p>;

  return (
    <div className="tx-list">
      {groups.map((g) => (
        <section key={g.date}>
          <div className="tx-day">{dayTitle(g.date, today, lang)}</div>
          <div className="card list">
            {g.items.map((tx) => {
              const v = txView(state, tx, lang);
              return (
                <button key={tx.id} type="button" className="tx-row" onClick={() => onOpen(tx)}>
                  <span className="tx-icon">{v.icon}</span>
                  <span className="tx-main">
                    <span className="tx-title">{v.title}</span>
                    <span className="tx-sub">{v.subtitle}</span>
                  </span>
                  <span className={`tx-amount ${v.tone}`}>{v.amountText}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
