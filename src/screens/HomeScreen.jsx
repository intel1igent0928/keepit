import { useMemo, useState } from 'react';
import { useActions, useStore } from '../store/hooks.js';
import { getSummary } from '../domain/budget.js';
import { upcomingEvents } from '../domain/events.js';
import { addDays, diffDays, todayISO } from '../domain/dates.js';
import { formatMoney } from '../domain/money.js';
import { haptic } from '../telegram/tg.js';
import { AmountSheet } from '../ui/AmountSheet.jsx';
import { ActionSheet } from '../ui/ActionSheet.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { useToast } from '../ui/Toast.jsx';
import { QuickTemplates } from '../ui/QuickTemplates.jsx';
import { TxList } from '../ui/TxList.jsx';
import { useGuard, useT } from '../ui/hooks.js';
import { useNav } from '../ui/nav.js';
import { dayTitle } from '../ui/txView.js';

/**
 * 5.2 Главная, сверху вниз: «Можно потратить сегодня» → «Нужно подтвердить» → быстрые траты →
 * последние операции → ближайшие платежи и события. Разбивка расчёта — по тапу «Как посчитано?».
 */
export function HomeScreen() {
  const state = useStore((s) => s);
  const t = useT();
  const nav = useNav();
  const { lang, currency } = state.settings;
  const today = todayISO();
  const sum = useMemo(() => getSummary(state, today), [state, today]);
  const money = (v, opts) => formatMoney(v, currency, lang, opts);
  const [breakdown, setBreakdown] = useState(false);

  const over = sum.leftToday < 0;
  const daysText = sum.period.mode === 'month'
    ? t('onb.sum.untilMonthEnd', { n: sum.period.daysLeft })
    : t('home.daysUntilPay', { n: sum.period.daysLeft });

  return (
    <>
      <div className={`card hero${over ? ' over' : ''}`}>
        <div className="label">{over ? t('home.overToday') : t('home.canSpendToday')}</div>
        <div className="big">{money(Math.abs(sum.leftToday))}</div>
        <div className="sub">
          {t('home.limitToday', { amount: money(sum.perDay) })} · {daysText}
        </div>
        <div className="hero-row">
          <span>{t('home.wallet')}: <b>{money(sum.wallet)}</b></span>
          <span>{t('home.savings')}: <b>{money(sum.savings)}</b></span>
        </div>
        <button type="button" className="hero-link" onClick={() => setBreakdown(true)}>
          {t('home.howCalculated')} ›
        </button>
      </div>

      <AllowanceExpired period={sum.period} />
      <ToConfirm items={sum.pending} leftover={sum.leftover} />

      <div className="h2">{t('quick.title')}</div>
      <QuickTemplates onEdit={nav.openTemplate} />

      <div className="h2 h2-row">
        <span>{t('home.recent')}</span>
        {state.transactions.length > 5 && (
          <button type="button" className="link" onClick={() => nav.go('operations')}>
            {t('home.all')} ›
          </button>
        )}
      </div>
      <TxList limit={5} onOpen={(tx) => nav.openTx(tx)} />

      <Upcoming items={sum.planItems} today={today} />

      {breakdown && <Breakdown sum={sum} onClose={() => setBreakdown(false)} />}
    </>
  );
}

/** Студент: «деньги на N дней» закончились — одна кнопка, чтобы начать новый период. */
function AllowanceExpired({ period }) {
  const t = useT();
  const nav = useNav();
  const actions = useActions();
  const allowance = useStore((s) => s.settings.allowance);
  if (period.mode !== 'allowance' || !period.expired) return null;
  return (
    <div className="card confirm-card">
      <div className="confirm-head">
        <span className="confirm-icon">🎓</span>
        <span className="confirm-main">
          <b>{t('home.allowanceOver', { n: allowance.days })}</b>
          <span className="tx-sub">{t('home.allowanceOverHint')}</span>
        </span>
      </div>
      <div className="confirm-actions">
        <button
          type="button"
          className="btn primary"
          onClick={() => {
            actions.updateSettings({ allowance: { ...allowance, start: todayISO() } });
            nav.openTx(null, 'income', { categoryId: 'allowance' });
          }}
        >
          💵 {t('home.allowanceNew')}
        </button>
      </div>
    </div>
  );
}

const KIND_ICON = { income: '💰', autosave: '🏦', recurring: '📌', installment: '🎓' };

function dueText(t, item, today) {
  if (item.kind === 'autosave') return t('rel.today'); // созревает в день, когда пришла зарплата
  const n = diffDays(item.dueDate, today);
  if (n < 0) return t('plan.overdue', { n: -n });
  if (n === 0) return t('rel.today');
  if (n === 1) return t('rel.tomorrow');
  return t('rel.inDays', { n });
}

function itemTitle(t, item) {
  if (item.kind === 'autosave') return t('plan.autosaveFrom', { name: item.title || t('onb.name.salary') });
  if (item.kind === 'installment') return `${item.title} · ${t('plan.installment', { i: item.index + 1, count: item.count })}`;
  return item.title;
}

/** «Нужно подтвердить»: деньги двигаются только после «да», сумму можно поправить. */
function ToConfirm({ items, leftover }) {
  const t = useT();
  if (!items.length && !leftover) return null;
  return (
    <>
      <div className="h2">{t('home.toConfirm')}</div>
      {items.map((item) => (
        <ConfirmCard key={item.key} item={item} />
      ))}
      {leftover && <LeftoverCard leftover={leftover} />}
    </>
  );
}

function ConfirmCard({ item }) {
  const state = useStore((s) => s);
  const actions = useActions();
  const toast = useToast();
  const t = useT();
  const guard = useGuard();
  const { lang, currency } = state.settings;
  const today = todayISO();
  const [mode, setMode] = useState(null); // 'amount' | 'menu'
  const [remember, setRemember] = useState(false);

  const verb = item.kind === 'income' ? 'income' : item.kind === 'autosave' ? 'save' : 'pay';
  const confirm = (overrides = {}) => {
    const res = actions.confirmPlanItem(item.key, overrides);
    if (!res.ok) return toast.error(res.error);
    haptic('success');
    const sign = item.kind === 'income' ? '+' : item.kind === 'autosave' ? '→ 🏦 ' : '−';
    return toast.show({
      text: `✓ ${itemTitle(t, item)} ${sign}${formatMoney(res.tx.amount, currency, lang)}`,
      action: { label: t('common.undo'), onClick: () => actions.deleteTransaction(res.tx.id) },
    });
  };
  const canRemember = item.kind === 'income' || item.kind === 'recurring';

  return (
    <div className={`card confirm-card${item.status === 'overdue' ? ' overdue' : ''}`}>
      <div className="confirm-head">
        <span className="confirm-icon">{item.icon || KIND_ICON[item.kind]}</span>
        <span className="confirm-main">
          <b>{itemTitle(t, item)}</b>
          <span className="tx-sub">{t(`plan.q.${verb}`)} · {dueText(t, item, today)}</span>
        </span>
        <span className={`confirm-amount ${item.kind === 'income' ? 'income' : ''}`}>{formatMoney(item.amount, currency, lang)}</span>
      </div>
      <div className="confirm-actions">
        <button type="button" className="btn primary" onClick={guard(() => confirm())}>
          ✓ {t(`plan.btn.${verb}`)}
        </button>
        <button type="button" className="btn ghost" onClick={() => setMode('amount')}>
          {t('plan.otherAmount')}
        </button>
        <button type="button" className="btn ghost icon" aria-label={t('plan.more')} onClick={() => setMode('menu')}>
          ⋯
        </button>
      </div>

      {mode === 'amount' && (
        <AmountSheet
          title={itemTitle(t, item)}
          subtitle={t('plan.plannedAmount', { amount: formatMoney(item.amount, currency, lang) })}
          initial={item.amount}
          tone={item.kind === 'income' ? 'income' : 'expense'}
          confirmText={t(`plan.btn.${verb}`)}
          onConfirm={(amount) => {
            setMode(null);
            confirm({ amount, rememberAmount: remember });
          }}
          onClose={() => setMode(null)}
        >
          {canRemember && (
            <label className="toggle-row">
              <span>{t('plan.rememberAmount')}</span>
              <input type="checkbox" className="switch" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            </label>
          )}
        </AmountSheet>
      )}
      {mode === 'menu' && (
        <ActionSheet
          title={itemTitle(t, item)}
          onClose={() => setMode(null)}
          actions={[
            {
              icon: '⏰',
              label: t('plan.remindTomorrow'),
              onClick: () => {
                const res = actions.snoozePlanItem(item.key, addDays(today, 1));
                if (res.ok) toast.show({ text: t('plan.snoozed') });
              },
            },
            item.kind !== 'income' && {
              icon: '⏭️',
              label: t('plan.skipMonth'),
              danger: true,
              onClick: () => {
                const res = actions.skipPlanItem(item.key);
                if (res.ok) {
                  toast.show({
                    text: t('plan.skipped'),
                    action: { label: t('common.undo'), onClick: () => actions.unskipPlanItem(item.key) },
                  });
                }
              },
            },
            item.kind === 'income' && {
              icon: '🙅',
              label: t('plan.notCome'),
              danger: true,
              onClick: () => {
                const res = actions.skipPlanItem(item.key);
                if (res.ok) {
                  toast.show({ text: t('plan.skipped'), action: { label: t('common.undo'), onClick: () => actions.unskipPlanItem(item.key) } });
                }
              },
            },
          ]}
        />
      )}
    </div>
  );
}

/** «С прошлого периода осталось X — отложить?» Один раз за период. */
function LeftoverCard({ leftover }) {
  const { lang, currency } = useStore((s) => s.settings);
  const actions = useActions();
  const toast = useToast();
  const t = useT();
  const guard = useGuard();
  const [editing, setEditing] = useState(false);
  const save = (amount) => {
    const res = actions.saveLeftover({ amount });
    if (!res.ok) return toast.error(res.error);
    haptic('success');
    return toast.show({
      text: `🏦 +${formatMoney(res.tx.amount, currency, lang)}`,
      action: { label: t('common.undo'), onClick: () => actions.deleteTransaction(res.tx.id) },
    });
  };
  return (
    <div className="card confirm-card">
      <div className="confirm-head">
        <span className="confirm-icon">🎉</span>
        <span className="confirm-main">
          <b>{t('home.leftover', { amount: formatMoney(leftover.amount, currency, lang) })}</b>
          <span className="tx-sub">{t('home.leftoverHint')}</span>
        </span>
      </div>
      <div className="confirm-actions">
        <button type="button" className="btn primary" onClick={guard(() => save(leftover.amount))}>
          🏦 {t('home.leftoverSave')}
        </button>
        <button type="button" className="btn ghost" onClick={() => setEditing(true)}>
          {t('plan.otherAmount')}
        </button>
        <button type="button" className="btn ghost" onClick={() => actions.skipPlanItem(leftover.key)}>
          {t('home.notNow')}
        </button>
      </div>
      {editing && (
        <AmountSheet
          title={t('home.leftoverSave')}
          initial={leftover.amount}
          tone="transfer"
          confirmText={t('home.leftoverSave')}
          onConfirm={(amount) => {
            setEditing(false);
            save(amount);
          }}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}

/** Ближайшие платежи (10 дней) и события (30 дней). */
function Upcoming({ items, today }) {
  const state = useStore((s) => s);
  const t = useT();
  const { lang, currency } = state.settings;
  const soon = items.filter((i) => i.status === 'upcoming' && diffDays(i.dueDate, today) <= 10 && i.kind !== 'autosave').slice(0, 5);
  const events = upcomingEvents(state, today, 30).slice(0, 3);
  if (!soon.length && !events.length) return null;
  return (
    <>
      <div className="h2">{t('home.upcoming')}</div>
      <div className="card list">
        {soon.map((i) => (
          <div key={i.key} className="tx-row static">
            <span className="tx-icon">{i.icon || KIND_ICON[i.kind]}</span>
            <span className="tx-main">
              <span className="tx-title">{itemTitle(t, i)}</span>
              <span className="tx-sub">{dayTitle(i.dueDate, today, lang)} · {dueText(t, i, today)}</span>
            </span>
            <span className={`tx-amount ${i.kind === 'income' ? 'income' : ''}`}>
              {i.kind === 'income' ? '+' : '−'}{formatMoney(i.amount, currency, lang)}
            </span>
          </div>
        ))}
        {events.map((e) => (
          <div key={e.id} className="tx-row static">
            <span className="tx-icon">{e.icon || '🎉'}</span>
            <span className="tx-main">
              <span className="tx-title">{e.name}</span>
              <span className="tx-sub">{dayTitle(e.nextDate, today, lang)} · {t(e.daysUntil === 0 ? 'rel.today' : e.daysUntil === 1 ? 'rel.tomorrow' : 'rel.inDays', { n: e.daysUntil })}</span>
            </span>
            {e.budget > 0 && <span className="tx-amount neutral">{formatMoney(e.budget, currency, lang)}</span>}
          </div>
        ))}
      </div>
    </>
  );
}

/** «Как посчитано?» — вся формула главной по строкам. */
function Breakdown({ sum, onClose }) {
  const t = useT();
  const { lang, currency } = useStore((s) => s.settings);
  const today = todayISO();
  const money = (v) => formatMoney(v, currency, lang);
  return (
    <Sheet title={t('home.howCalculated')} onClose={onClose}>
      <div className="card">
        <div className="row"><span>{t('home.wallet')}</span><span className="val">{money(sum.wallet)}</span></div>
        {sum.obligationItems.map((i) => (
          <div key={i.key} className="row sub-row">
            <span>{i.icon || KIND_ICON[i.kind]} {itemTitle(t, i)} · {dayTitle(i.dueDate, today, lang)}</span>
            <span className="val neg">−{money(i.amount)}</span>
          </div>
        ))}
        {sum.debtsDueList.map((d) => (
          <div key={d.id} className="row sub-row">
            <span>🤝 {d.person}</span>
            <span className="val neg">−{money(d.remaining)}</span>
          </div>
        ))}
        {sum.eventsReserveList.map((e) => (
          <div key={e.id} className="row sub-row">
            <span>{e.icon || '🎉'} {e.name}</span>
            <span className="val neg">−{money(e.budget)}</span>
          </div>
        ))}
        {sum.dailyRows.filter((r) => r.reserve > 0).map((r) => (
          <div key={r.id} className="row sub-row">
            <span>{r.icon || '🍽️'} {r.name} · {money(r.amount)} × {r.futureDays}{r.todayLeft ? ' + ' + t('rel.today').toLowerCase() : ''}</span>
            <span className="val neg">−{money(r.reserve)}</span>
          </div>
        ))}
        <div className="row total"><span>{t('home.free')}</span><span className={`val ${sum.free >= 0 ? 'pos' : 'neg'}`}>{money(sum.free)}</span></div>
        <div className="row"><span>÷ {t('home.daysLeft', { n: sum.period.daysLeft })}</span><span className="val">{money(sum.perDay)}</span></div>
        {sum.spentToday > 0 && <div className="row"><span>{t('home.spentToday')}</span><span className="val neg">−{money(sum.spentToday)}</span></div>}
      </div>
      <p className="sheet-sub left">{t('home.breakdownHint')}</p>
      {sum.avgPerDay > 0 && (
        <div className={`onb-note${sum.forecast < 0 ? ' warn' : ''}`}>
          📈 {t(sum.forecast < 0 ? 'home.forecastBad' : 'home.forecast', { amount: money(Math.abs(sum.forecast)), avg: money(sum.avgPerDay) })}
        </div>
      )}
    </Sheet>
  );
}
