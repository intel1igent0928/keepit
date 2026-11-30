import { useMemo, useState } from 'react';
import { useStore } from '../store/hooks.js';
import { addDays, todayISO } from '../domain/dates.js';
import { formatMoney, toMajor } from '../domain/money.js';
import { filterTransactions, periodAt, toCSV } from '../domain/report.js';
import { findCategory } from '../domain/categories.js';
import { accountName, categoryName } from '../i18n/index.js';
import { Choice } from '../ui/fields.jsx';
import { Empty, TxGroups } from '../ui/TxList.jsx';
import { useT } from '../ui/hooks.js';
import { useNav } from '../ui/nav.js';
import { useToast } from '../ui/Toast.jsx';
import { dateLocale, txView } from '../ui/txView.js';
import { saveFile } from '../ui/download.js';
import { Money } from '../ui/anim.jsx';
import { Band } from '../ui/Band.jsx';
import { Glyph, categoryIcon } from '../ui/glyphs.jsx';

/** «25 ноя – 24 дек» */
export function periodLabel(period, lang) {
  const f = new Intl.DateTimeFormat(dateLocale(lang), { day: 'numeric', month: 'short' });
  const d = (iso) => {
    const [y, m, day] = iso.split('-').map(Number);
    return f.format(new Date(y, m - 1, day));
  };
  return `${d(period.start)} – ${d(addDays(period.end, -1))}`;
}

/** Переключатель периода ‹ 25 ноя – 24 дек › (операции, статистика). */
export function PeriodSwitch({ offset, setOffset, period }) {
  const t = useT();
  const lang = useStore((s) => s.settings.lang);
  return (
    <div className="period-switch">
      <button type="button" aria-label={t('ops.prev')} onClick={() => setOffset(offset - 1)}>‹</button>
      <span>
        {periodLabel(period, lang)}
        {offset === 0 && <small> · {t('ops.current')}</small>}
      </span>
      <button type="button" aria-label={t('ops.next')} disabled={offset >= 0} onClick={() => setOffset(offset + 1)}>›</button>
    </div>
  );
}

/** 5.3 Операции: список по дням, поиск, фильтры, листание периодов, итоги, экспорт CSV. */
export function OperationsScreen() {
  const state = useStore((s) => s);
  const t = useT();
  const nav = useNav();
  const toast = useToast();
  const { lang, currency } = state.settings;
  const today = todayISO();
  const [offset, setOffset] = useState(0);
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const period = useMemo(() => periodAt(state, today, offset), [state, today, offset]);
  const label = (tx) => {
    const v = txView(state, tx, lang);
    return `${v.title} ${v.subtitle} ${tx.note}`;
  };
  const txs = useMemo(
    () => filterTransactions(state, { from: period.start, to: period.end, type, accountId, categoryId, query }, label),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, period, type, accountId, categoryId, query, lang],
  );
  const totals = txs.reduce(
    (acc, tx) => {
      if (tx.type === 'expense' && !tx.debtId) acc.expense += tx.amount;
      if (tx.type === 'income' && !tx.debtId && tx.categoryId !== 'opening') acc.income += tx.amount;
      return acc;
    },
    { expense: 0, income: 0 },
  );
  const usedCategories = [...new Set(state.transactions.map((x) => x.categoryId).filter(Boolean))]
    .map((id) => findCategory(state, id))
    .filter(Boolean);
  const filtersOn = [type, accountId, categoryId].filter(Boolean).length;

  const exportCsv = async () => {
    const rows = [[t('csv.date'), t('csv.type'), t('csv.amount'), currency, t('csv.category'), t('csv.account'), t('csv.note')]];
    for (const tx of [...txs].reverse()) {
      const sign = tx.type === 'expense' ? -1 : 1;
      rows.push([
        tx.date,
        t(`tx.${tx.type}`),
        String(sign * toMajor(tx.amount)),
        currency,
        tx.categoryId ? categoryName(findCategory(state, tx.categoryId), lang) : '',
        accountName(state.accounts.find((a) => a.id === tx.accountId), lang)
          + (tx.toAccountId ? ` → ${accountName(state.accounts.find((a) => a.id === tx.toAccountId), lang)}` : ''),
        tx.note,
      ]);
    }
    // BOM — чтобы Excel открыл кириллицу правильно.
    const res = await saveFile(`keepit-${period.start}.csv`, `﻿${toCSV(rows)}`, 'text/csv');
    if (res !== 'cancelled') toast.show({ text: t('ops.exported', { n: txs.length }) });
  };

  return (
    <>
      <Band variant="ops">
        <div className="band-top">
          <span className="band-title">{t('tab.operations')}</span>
          <button type="button" className="glass glass-pill" onClick={exportCsv} disabled={!txs.length}>
            <Glyph name="download" /> CSV
          </button>
        </div>
        <PeriodSwitch offset={offset} setOffset={setOffset} period={period} />
        <div className="band-totals">
          <div><span>{t('ops.spent')}</span><b>−<Money value={totals.expense} bare /></b></div>
          <div><span>{t('ops.earned')}</span><b className="in">+<Money value={totals.income} bare /></b></div>
        </div>
      </Band>

      <div className="search-card overlap">
        <span className="search-wrap">
          <Glyph name="search" />
          <input className="note-input search" type="search" value={query} placeholder={t('ops.search')} onChange={(e) => setQuery(e.target.value)} />
        </span>
        <button type="button" className={`chip${filtersOn ? ' active' : ''}`} onClick={() => setShowFilters(!showFilters)}>
          <Glyph name="filter" /> {t('ops.filters')}{filtersOn ? ` · ${filtersOn}` : ''}
        </button>
      </div>

      {showFilters && (
        <div className="card filters">
          <Choice
            value={type}
            onChange={setType}
            options={[
              { value: '', label: t('ops.all') },
              { value: 'expense', label: t('tx.expense') },
              { value: 'income', label: t('tx.income') },
              { value: 'transfer', label: t('tx.transfer') },
            ]}
          />
          <Choice
            value={accountId}
            onChange={setAccountId}
            options={[{ value: '', label: t('ops.allAccounts') }, ...state.accounts.map((a) => ({ value: a.id, label: <><Glyph name={a.type === 'savings' ? 'piggy' : 'wallet'} /> {accountName(a, lang)}</> }))]}
          />
          {usedCategories.length > 0 && (
            <Choice
              value={categoryId}
              onChange={setCategoryId}
              options={[{ value: '', label: t('ops.allCategories') }, ...usedCategories.map((c) => ({ value: c.id, label: <><Glyph name={categoryIcon(c)} /> {categoryName(c, lang)}</> }))]}
            />
          )}
          {filtersOn > 0 && (
            <button type="button" className="link" onClick={() => { setType(''); setAccountId(''); setCategoryId(''); }}>
              {t('ops.reset')}
            </button>
          )}
        </div>
      )}

      <TxGroups
        txs={txs}
        totals
        onOpen={(tx) => nav.openTx(tx)}
        empty={
          <Empty
            icon={query || filtersOn ? 'search' : 'receipt'}
            text={query || filtersOn ? t('ops.nothingFound') : t('home.empty')}
          />
        }
      />
    </>
  );
}
