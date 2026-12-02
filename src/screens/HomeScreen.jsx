import { useMemo, useState } from 'react';
import { useActions, useStore } from '../store/hooks.js';
import { getSummary } from '../domain/budget.js';
import { upcomingEvents } from '../domain/events.js';
import { addDays, diffDays, todayISO } from '../domain/dates.js';
import { formatMoney, formatShort } from '../domain/money.js';
import { haptic } from '../telegram/tg.js';
import { AmountSheet } from '../ui/AmountSheet.jsx';
import { ActionSheet } from '../ui/ActionSheet.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { useToast } from '../ui/Toast.jsx';
import { QuickTemplates } from '../ui/QuickTemplates.jsx';
import { TxList } from '../ui/TxList.jsx';
import { useGuard, useT } from '../ui/hooks.js';
import { useNav } from '../ui/nav.js';
import { dateLocale, dayTitle } from '../ui/txView.js';
import { Money } from '../ui/anim.jsx';
import { Band, PageDecor } from '../ui/Band.jsx';
import { IconInfo } from '../ui/icons.jsx';
import { Glyph, IconTile, categoryIcon } from '../ui/glyphs.jsx';
import { limitStreak, nearestGoal, topCategories, weekSpending } from '../domain/insights.js';
import { findCategory } from '../domain/categories.js';
import { categoryName } from '../i18n/index.js';
import { debtsSummary } from '../domain/debts.js';
import { DebtSheets, debtOrder } from '../ui/DebtSheets.jsx';
import { PlanForm } from './PlansScreen.jsx';

/**
 * 5.2 Главная, сверху вниз: «Можно потратить сегодня» → «Нужно подтвердить» → неделя и серия →
 * быстрые траты → долги → ближайшая цель → куда ушли деньги → последние операции → ближайшие платежи и события. Разбивка расчёта — по тапу «Как посчитано?».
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
  const [newTpl, setNewTpl] = useState(false);

  const dateText = new Intl.DateTimeFormat(dateLocale(lang), { weekday: 'short', day: 'numeric', month: 'long' }).format(new Date());

  return (
    <div className="home-page">
      <PageDecor />
      <TodayBand sum={sum} dateText={dateText} onExplain={() => setBreakdown(true)} />

      <div className="balance-card overlap">
        <div className="stat">
          <span className="stat-label"><i />{t('home.wallet')}</span>
          <span className="stat-value"><Money value={sum.wallet} /></span>
        </div>
        <button type="button" className="stat savings" onClick={() => nav.go('savings')}>
          <span className="stat-label"><i />{t('home.savings')}</span>
          <span className="stat-value"><Money value={sum.savings} /></span>
        </button>
      </div>

      <TodayPlan sum={sum} />
      <AllowanceExpired period={sum.period} />
      <ToConfirm items={sum.pending} leftover={sum.leftover} />

      <WeekCard today={today} />

      <div className="h2 h2-row">
        <span>{t('quick.title')}</span>
        {state.templates.length > 0 && <button type="button" className="link" onClick={() => nav.go('more', 'quick')}>{t('home.all')} ›</button>}
      </div>
      <QuickTemplates onEdit={nav.openTemplate} onCreate={() => setNewTpl(true)} />

      <DebtsCard today={today} />
      <GoalCard today={today} />
      <TopCard today={today} />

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

      {newTpl && <PlanForm kind="templates" item={null} onClose={() => setNewTpl(false)} />}
      {breakdown && <Breakdown sum={sum} onClose={() => setBreakdown(false)} />}
    </div>
  );
}

/**
 * Витрина дня: дата и срок до выплаты, крупно — сколько ещё можно сегодня,
 * золотая полоса «осталось от лимита». Перерасход — кирпичным. Цифры плавно перетекают.
 */
function TodayBand({ sum, dateText, onExplain }) {
  const t = useT();
  const { currency } = useStore((s) => s.settings);
  const over = sum.leftToday < 0;
  const share = sum.perDay <= 0 ? 0 : over ? 1 : Math.max(0, Math.min(1, sum.leftToday / sum.perDay));
  return (
    <Band className={over ? 'over' : ''}>
      <div className="band-top">
        <span className="band-date">{dateText}</span>
        <span className="glass glass-pill">
          {sum.period.mode === 'month' ? t('home.pillMonth') : t('home.pillPay')} <b>{t('home.daysLeft', { n: sum.period.daysLeft })}</b>
        </span>
      </div>
      <div className="band-label">
        <span>{over ? t('home.overToday') : t('home.canSpendToday')}</span>
        <button type="button" className="glass glass-btn" onClick={onExplain} aria-label={t('home.howCalculated')}>
          <IconInfo />
        </button>
      </div>
      <div className="band-amount">
        <span className="band-value"><Money value={sum.leftToday} abs bare /></span>
        <span className="band-cur">{currency}</span>
      </div>
      <div className="band-track">
        <div className="band-fill" style={{ width: `${share * 100}%` }} />
      </div>
      <div className="band-caption">
        <span>{t('home.limitShort')} <b><Money value={sum.perDay} bare /></b></span>
        <span>{t('home.spentShort')} <b><Money value={Math.max(0, sum.spentToday)} bare /></b></span>
      </div>
    </Band>
  );
}

/**
 * «План на сегодня»: обед, транспорт и другие ежедневные траты — сколько заложено, сколько уже ушло,
 * «Записать» в одно касание (тап по строке — другая сумма). Внизу — сколько остаётся на всё остальное:
 * это та же сумма, что крупно в баннере, — так видно, что обед и транспорт в неё не входят.
 */
function TodayPlan({ sum }) {
  const state = useStore((s) => s);
  const actions = useActions();
  const toast = useToast();
  const t = useT();
  const guard = useGuard(800);
  const { lang, currency } = state.settings;
  const [edit, setEdit] = useState(null);
  const rows = sum.dailyRows.filter((r) => r.today);
  if (!rows.length) return null;
  const money = (v) => formatMoney(v, currency, lang);
  const num = (v) => money(v).slice(0, -(currency.length + 1)); // «60 000» — пара чисел без валюты, чтобы строка влезала
  const nameOf = (r) => r.name || categoryName(findCategory(state, r.categoryId), lang);
  const record = (row, amount) => {
    const res = actions.addTransaction({ type: 'expense', amount, accountId: 'wallet', categoryId: row.categoryId, note: row.name || '' });
    if (!res.ok) return toast.error(res.error);
    haptic('success');
    return toast.show({
      text: `${nameOf(row)} −${money(amount)}`,
      action: { label: t('common.undo'), onClick: () => actions.deleteTransaction(res.tx.id) },
    });
  };
  return (
    <section className="card today-plan">
      <div className="card-head">
        <span className="card-title">{t('home.todayPlan')}</span>
      </div>
      {rows.map((r) => {
        const over = r.spentToday > r.amount;
        const done = r.todayLeft === 0;
        const share = r.amount > 0 ? Math.min(1, r.spentToday / r.amount) : 0;
        let sub = t('home.planFull', { amount: money(r.amount) });
        if (over) sub = t('home.planOver', { spent: num(r.spentToday), total: num(r.amount) });
        else if (done) sub = t('home.planDone', { spent: money(r.spentToday) });
        else if (r.spentToday > 0) sub = t('home.planLeft', { left: num(r.todayLeft), total: num(r.amount) });
        return (
          <div key={r.id} className={`plan-row${done ? ' done' : ''}${over ? ' over' : ''}`}>
            <button type="button" className="plan-main" onClick={() => setEdit(r)}>
              <IconTile icon={categoryIcon(findCategory(state, r.categoryId)) || r.icon} />
              <span className="tx-main">
                <span className="tx-title">{nameOf(r)}</span>
                <span className="tx-sub">{sub}</span>
              </span>
            </button>
            {done ? (
              <span className="plan-check" aria-label={t('home.planDoneShort')}><Glyph name="check" /></span>
            ) : (
              <button type="button" className="plan-btn" onClick={guard(() => record(r, r.todayLeft))}>
                {r.spentToday > 0 ? money(r.todayLeft) : t('home.planRecord')}
              </button>
            )}
            <span className="plan-track"><i style={{ width: `${share * 100}%` }} /></span>
          </div>
        );
      })}
      <div className={`plan-rest${sum.leftToday < 0 ? ' neg' : ''}`}>
        <span>{t('home.planRest')}</span>
        <b>{sum.leftToday < 0 ? '−' : ''}{money(Math.abs(sum.leftToday))}</b>
      </div>
      {edit && (
        <AmountSheet
          title={nameOf(edit)}
          initial={edit.todayLeft || edit.amount}
          confirmText={t('common.save')}
          onConfirm={(amount) => { record(edit, amount); setEdit(null); }}
          onClose={() => setEdit(null)}
        />
      )}
    </section>
  );
}

/**
 * «Неделя» — компактно: 7 колечек, каждое заполняется тратами дня из лимита (перерасход — кирпичным).
 * В шапке — серия «N дней в лимите». Пока трат за неделю нет — одна строка-подсказка, а не пустой график.
 */
function WeekCard({ today }) {
  const state = useStore((s) => s);
  const t = useT();
  const { lang, currency } = state.settings;
  const week = useMemo(() => weekSpending(state, today), [state, today]);
  const streak = useMemo(() => limitStreak(state, today), [state, today]);
  if (!week.some((d) => d.active)) return null;
  const weekday = new Intl.DateTimeFormat(dateLocale(lang), { weekday: 'short' });
  const label = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return weekday.format(new Date(y, m - 1, d)).replace('.', '').slice(0, 2);
  };
  const total = week.reduce((s, d) => s + d.spent, 0);
  const activeDays = week.filter((d) => d.active && d.date <= today);
  const avg = activeDays.length ? Math.round(total / activeDays.length) : 0;
  const R = 15;
  const C = 2 * Math.PI * R;
  return (
    <section className="card week-card">
      <div className="card-head">
        <span className="card-title">{t('home.week')}</span>
        <span className={`streak-chip${streak.current > 0 ? ' on' : ''}`}>
          <Glyph name="flame" />
          {streak.current > 0 ? t('home.streak', { n: streak.current }) : t('home.streakStart')}
        </span>
      </div>
      <div className="week-rings" role="img" aria-label={t('home.weekTotal', { amount: formatMoney(total, currency, lang) })}>
        {week.map((d) => {
          const share = !d.active ? 0 : d.limit > 0 ? Math.min(1, d.spent / d.limit) : d.spent > 0 ? 1 : 0;
          const cls = `week-ring${d.date === today ? ' today' : ''}${!d.active || d.date > today ? ' off' : ''}${d.over ? ' over' : ''}`;
          return (
            <div key={d.date} className={cls}>
              <svg viewBox="0 0 36 36" aria-hidden="true">
                <circle className="ring-bg" cx="18" cy="18" r={R} />
                {share > 0 && <circle className="ring-fg" cx="18" cy="18" r={R} strokeDasharray={`${share * C} ${C}`} />}
              </svg>
              {d.over && <i className="ring-dot" />}
              <span className="week-day">{label(d.date)}</span>
            </div>
          );
        })}
      </div>
      <div className="card-foot">
        {total > 0 ? (
          <>
            <span>{t('home.weekTotal', { amount: formatMoney(total, currency, lang) })}</span>
            <span>{t('home.weekAvg', { amount: formatShort(avg, currency, lang) })}</span>
          </>
        ) : (
          <span>{t('home.weekEmpty')}</span>
        )}
      </div>
    </section>
  );
}

/**
 * «Долги»: сверху — сколько должны мне и сколько должен я; ниже — люди (сначала просроченные),
 * у каждого остаток, срок и кнопка «Вернули / Вернул» — частичный возврат в два касания.
 * Тап по человеку — меню (вернуть, изменить, простить, удалить).
 */
function DebtsCard({ today }) {
  const state = useStore((s) => s);
  const t = useT();
  const nav = useNav();
  const { lang, currency } = state.settings;
  const [sheet, setSheet] = useState(null);
  const summary = useMemo(() => debtsSummary(state), [state]);
  const money = (v) => formatMoney(v, currency, lang);
  const open = [...summary.owedToMe, ...summary.iOwe].sort(debtOrder(today));
  const shown = open.slice(0, 4);

  if (!open.length) {
    return (
      <>
        <button type="button" className="card goal-cta" onClick={() => setSheet({ kind: 'new' })}>
          <IconTile icon="swap" tone="rose" />
          <span className="tx-main">
            <span className="tx-title">{t('home.debtsNoneTitle')}</span>
            <span className="tx-sub wrap">{t('home.debtsNone')}</span>
          </span>
          <span className="chevron">›</span>
        </button>
        <DebtSheets sheet={sheet} setSheet={setSheet} />
      </>
    );
  }

  const sub = (d) => {
    const parts = [];
    if (d.dueDate && d.dueDate < today) parts.push(t('plan.overdue', { n: diffDays(today, d.dueDate) }));
    else if (d.dueDate) parts.push(t('debts.until', { date: dayTitle(d.dueDate, today, lang).toLowerCase() }));
    if (d.repaid > 0) parts.push(t('debts.repaidPct', { pct: Math.round((d.repaid / d.amount) * 100) }));
    if (!parts.length) parts.push(t(d.direction === 'iOwe' ? 'debts.iOweShort' : 'debts.owesMeShort'));
    return parts.join(' · ');
  };

  return (
    <>
      <div className="h2 h2-row">
        <span>{t('home.debts')}</span>
        <button type="button" className="link" onClick={() => nav.go('more', 'debts')}>{t('home.all')} ›</button>
      </div>
      <section className="card debts-home">
        <div className="debt-totals">
          <div className="debt-total in">
            <span className="debt-total-label"><Glyph name="arrowIn" />{t('debts.owedToMe')}</span>
            <b>{money(summary.totalOwedToMe)}</b>
            <span className="debt-total-sub">{t('home.debtsPeople', { n: summary.owedToMe.length })}</span>
          </div>
          <div className="debt-total out">
            <span className="debt-total-label"><Glyph name="arrowOut" />{t('debts.iOwe')}</span>
            <b>{money(summary.totalIOwe)}</b>
            <span className="debt-total-sub">{t('home.debtsPeople', { n: summary.iOwe.length })}</span>
          </div>
        </div>
        <div className="debt-rows">
          {shown.map((d) => {
            const overdue = d.dueDate && d.dueDate < today;
            const mine = d.direction === 'iOwe';
            const pct = d.amount > 0 ? Math.round((d.repaid / d.amount) * 100) : 0;
            return (
              <div key={d.id} className={`debt-row${overdue ? ' overdue' : ''}`}>
                <button type="button" className="debt-row-main" onClick={() => setSheet({ kind: 'menu', debt: d })}>
                  <span className={`debt-avatar ${mine ? 'out' : 'in'}`} aria-hidden="true">{d.person.trim().charAt(0).toUpperCase()}</span>
                  <span className="tx-main">
                    <span className="tx-title">{d.person}</span>
                    <span className={`tx-sub wrap${overdue ? ' warn-text' : ''}`}>{sub(d)}</span>
                    {d.repaid > 0 && <span className="debt-progress"><span style={{ width: `${pct}%` }} /></span>}
                  </span>
                </button>
                <span className="debt-side">
                  <span className={`debt-amount ${mine ? 'neg' : 'pos'}`}>{mine ? '−' : '+'}{money(d.remaining)}</span>
                  <button type="button" className="debt-quick" onClick={() => setSheet({ kind: 'repay', debt: d })}>
                    <Glyph name="check" />{t(mine ? 'debts.btnRepaidMine' : 'debts.repaid')}
                  </button>
                </span>
              </div>
            );
          })}
        </div>
        <div className="debt-foot">
          <button type="button" className="btn ghost" onClick={() => setSheet({ kind: 'new' })}>
            <Glyph name="plus" /> {t('debts.add')}
          </button>
          {open.length > shown.length && (
            <button type="button" className="link" onClick={() => nav.go('more', 'debts')}>{t('home.debtsMore', { n: open.length - shown.length })} ›</button>
          )}
        </div>
      </section>
      <DebtSheets sheet={sheet} setSheet={setSheet} />
    </>
  );
}

/** «Ближайшая цель»: прогресс, сколько откладывать в месяц и кнопка «Пополнить». */
function GoalCard({ today }) {
  const state = useStore((s) => s);
  const t = useT();
  const nav = useNav();
  const { lang, currency } = state.settings;
  const goal = useMemo(() => nearestGoal(state, today), [state, today]);
  const money = (v) => formatMoney(v, currency, lang);
  const sav = state.accounts.find((a) => a.type === 'savings')?.id;
  const wal = state.accounts.find((a) => a.type === 'wallet')?.id;
  if (!goal) {
    return (
      <button type="button" className="card goal-cta" onClick={() => nav.go('savings')}>
        <IconTile icon="target" />
        <span className="tx-main">
          <span className="tx-title">{t('home.goalNoneTitle')}</span>
          <span className="tx-sub wrap">{t('home.goalNone')}</span>
        </span>
        <span className="chevron">›</span>
      </button>
    );
  }
  return (
    <>
      <div className="h2">{t('home.goal')}</div>
      <section className="card goal-home">
        <div className="goal-head">
          <IconTile icon={goal.icon} />
          <span className="goal-name">{goal.name}</span>
          <span className="goal-pct">{goal.pct}%</span>
        </div>
        <div className="progress"><span style={{ width: `${goal.pct}%` }} /></div>
        <div className="goal-foot">
          <span>{t('home.goalLeft', { amount: money(goal.remaining) })}</span>
          {goal.deadline && <span>{dayTitle(goal.deadline, today, lang)}</span>}
        </div>
        {goal.monthlyNeeded > 0 && <div className="goal-hint"><Glyph name="bulb" />{t('goal.monthly', { amount: money(goal.monthlyNeeded) })}</div>}
        <button type="button" className="btn primary block" onClick={() => nav.openTx(null, 'transfer', { accountId: wal, toAccountId: sav, goalId: goal.id })}>
          <Glyph name="plus" /> {t('home.goalDeposit')}
        </button>
      </section>
    </>
  );
}

/** «Куда ушли деньги»: топ-3 категорий за период с долями; тап — вся статистика. */
function TopCard({ today }) {
  const state = useStore((s) => s);
  const t = useT();
  const nav = useNav();
  const { lang, currency } = state.settings;
  const top = useMemo(() => topCategories(state, today), [state, today]);
  if (!top.total) return null;
  return (
    <>
      <div className="h2 h2-row">
        <span>{t('home.top')}</span>
        <button type="button" className="link" onClick={() => nav.go('more', 'stats')}>{t('home.topAll')} ›</button>
      </div>
      <button type="button" className="card top-card" onClick={() => nav.go('more', 'stats')}>
        {top.rows.map((r) => {
          const category = findCategory(state, r.categoryId);
          return (
            <div key={r.categoryId} className="top-row">
              <IconTile icon={categoryIcon(category)} className="ic-sm" />
              <span className="top-main">
                <span className="top-line">
                  <span className="top-name">{categoryName(category, lang)}</span>
                  <span className="top-amount">{formatMoney(r.amount, currency, lang)}</span>
                </span>
                <span className="top-bar"><span style={{ width: `${Math.max(3, Math.round(r.share * 100))}%` }} /></span>
              </span>
              <span className="top-pct">{Math.round(r.share * 100)}%</span>
            </div>
          );
        })}
        <div className="card-foot">
          <span>{t('home.topTotal', { amount: formatMoney(top.total, currency, lang) })}</span>
        </div>
      </button>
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
        <IconTile icon="education" />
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
          <Glyph name="coins" /> {t('home.allowanceNew')}
        </button>
      </div>
    </div>
  );
}

const KIND_ICON = { income: 'salary', autosave: 'piggy', recurring: 'repeat', installment: 'education' };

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
    const sign = item.kind === 'income' ? '+' : item.kind === 'autosave' ? '→ ' : '−';
    return toast.show({
      text: `${itemTitle(t, item)} ${sign}${formatMoney(res.tx.amount, currency, lang)}`,
      action: { label: t('common.undo'), onClick: () => actions.deleteTransaction(res.tx.id) },
    });
  };
  const canRemember = item.kind === 'income' || item.kind === 'recurring';

  return (
    <div className={`card confirm-card${item.status === 'overdue' ? ' overdue' : ''}`}>
      <div className="confirm-head">
        <IconTile icon={item.kind === 'autosave' ? 'piggy' : item.icon || KIND_ICON[item.kind]} />
        <span className="confirm-main">
          <b>{itemTitle(t, item)}</b>
          <span className={`tx-sub${item.status === 'overdue' ? ' warn-text' : ''}`}>{dueText(t, item, today)}</span>
        </span>
        <span className={`confirm-amount ${item.kind === 'income' ? 'income' : ''}`}>{formatMoney(item.amount, currency, lang)}</span>
      </div>
      <div className="confirm-actions">
        <button type="button" className="btn primary" onClick={guard(() => confirm())}>
          <Glyph name="check" /> {t(`plan.btn.${verb}`)}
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
              icon: 'clock',
              label: t('plan.remindTomorrow'),
              onClick: () => {
                const res = actions.snoozePlanItem(item.key, addDays(today, 1));
                if (res.ok) toast.show({ text: t('plan.snoozed') });
              },
            },
            item.kind !== 'income' && {
              icon: 'skip',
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
              icon: 'close',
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
      text: `${t('tx.toSavings')} +${formatMoney(res.tx.amount, currency, lang)}`,
      action: { label: t('common.undo'), onClick: () => actions.deleteTransaction(res.tx.id) },
    });
  };
  return (
    <div className="card confirm-card">
      <div className="confirm-head">
        <IconTile icon="sparkle" />
        <span className="confirm-main">
          <b>{t('home.leftover', { amount: formatMoney(leftover.amount, currency, lang) })}</b>
          <span className="tx-sub">{t('home.leftoverHint')}</span>
        </span>
      </div>
      <div className="confirm-actions">
        <button type="button" className="btn primary" onClick={guard(() => save(leftover.amount))}>
          <Glyph name="piggy" /> {t('home.leftoverSave')}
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
            <IconTile icon={i.icon || KIND_ICON[i.kind]} />
            <span className="tx-main">
              <span className="tx-title">{itemTitle(t, i)}</span>
              <span className="tx-sub">{dayTitle(i.dueDate, today, lang)}</span>
            </span>
            <span className={`tx-amount ${i.kind === 'income' ? 'income' : ''}`}>
              {i.kind === 'income' ? '+' : '−'}{formatMoney(i.amount, currency, lang)}
            </span>
          </div>
        ))}
        {events.map((e) => (
          <div key={e.id} className="tx-row static">
            <IconTile icon={e.icon || 'sparkle'} />
            <span className="tx-main">
              <span className="tx-title">{e.name}</span>
              <span className="tx-sub">{dayTitle(e.nextDate, today, lang)}</span>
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
            <span><Glyph name={i.icon || KIND_ICON[i.kind]} />{itemTitle(t, i)} · {dayTitle(i.dueDate, today, lang)}</span>
            <span className="val neg">−{money(i.amount)}</span>
          </div>
        ))}
        {sum.debtsDueList.map((d) => (
          <div key={d.id} className="row sub-row">
            <span><Glyph name="swap" />{d.person}</span>
            <span className="val neg">−{money(d.remaining)}</span>
          </div>
        ))}
        {sum.eventsReserveList.map((e) => (
          <div key={e.id} className="row sub-row">
            <span><Glyph name={e.icon || 'sparkle'} />{e.name}</span>
            <span className="val neg">−{money(e.budget)}</span>
          </div>
        ))}
        {sum.dailyRows.filter((r) => r.reserve > 0).map((r) => (
          <div key={r.id} className="row sub-row">
            <span><Glyph name={r.icon || 'lunch'} />{r.name} · {money(r.amount)} × {r.futureDays}{r.todayLeft ? ' + ' + t('rel.today').toLowerCase() : ''}</span>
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
          <Glyph name={sum.forecast < 0 ? 'trendDown' : 'trendUp'} />{t(sum.forecast < 0 ? 'home.forecastBad' : 'home.forecast', { amount: money(Math.abs(sum.forecast)), avg: money(sum.avgPerDay) })}
        </div>
      )}
    </Sheet>
  );
}
