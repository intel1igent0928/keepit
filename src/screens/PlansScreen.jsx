import { useState } from 'react';
import { useActions, useStore } from '../store/hooks.js';
import { addDays, todayISO } from '../domain/dates.js';
import { formatMoney } from '../domain/money.js';
import { getPeriod } from '../domain/period.js';
import { nextOccurrence } from '../domain/events.js';
import { findCategory } from '../domain/categories.js';
import { categoryName } from '../i18n/index.js';
import { FormSheet } from '../ui/FormSheet.jsx';
import { useT } from '../ui/hooks.js';
import { useCrud, useNav } from '../ui/nav.js';
import { dayTitle } from '../ui/txView.js';
import { SubHeader } from './MoreScreen.jsx';
import { EVENT_ICONS, Glyph, IconTile, categoryIcon, resolveIcon } from '../ui/glyphs.jsx';

const PERCENTS = [5, 10, 15, 20, 25, 30, 50];

/**
 * 5.5 Планы: доход, регулярные платежи, дневной бюджет, контракты, события, быстрые траты — всё редактируется.
 * Студенту («деньги на N дней») настройки зарплаты не показываем — вместо них блок карманных.
 */
export function PlansScreen({ onBack }) {
  const state = useStore((s) => s);
  const t = useT();
  const { lang, currency } = state.settings;
  const money = (v) => formatMoney(v, currency, lang);
  const today = todayISO();
  const [form, setForm] = useState(null); // { kind, item }
  const open = (kind, item = null) => setForm({ kind, item });
  const close = () => setForm(null);
  const student = Boolean(state.settings.allowance) && state.incomePlans.length === 0;

  const autoText = (p) => (p.autoSave?.value > 0
    ? ` · ${t('tx.toSavings')} ${p.autoSave.type === 'percent' ? `${p.autoSave.value}%` : money(p.autoSave.value)}`
    : '');

  return (
    <>
      <SubHeader title={t('more.plans')} onBack={onBack} />

      {student ? (
        <AllowanceBlock />
      ) : (
        <Section
          title={t('plans.income')}
          addText={t('plans.addIncome')}
          onAdd={() => open('incomePlans')}
          empty={t('plans.incomeEmpty')}
          items={state.incomePlans.map((p) => ({
            id: p.id,
            icon: p.icon || 'salary',
            title: p.name,
            sub: `${money(p.amount)} · ${p.days.map((d) => t('onb.dayN', { n: d })).join(', ')}${autoText(p)}`,
            off: p.active === false,
            onClick: () => open('incomePlans', p),
          }))}
        />
      )}

      <Section
        title={t('plans.recurring')}
        addText={t('plans.add')}
        onAdd={() => open('recurring')}
        empty={t('plans.recurringEmpty')}
        items={state.recurring.map((r) => ({
          id: r.id,
          icon: r.icon || 'repeat',
          title: r.name,
          sub: `${money(r.amount)} · ${t('onb.dayN', { n: r.day })}`,
          off: r.active === false,
          onClick: () => open('recurring', r),
        }))}
      />

      <Section
        title={t('plans.daily')}
        addText={t('plans.add')}
        onAdd={() => open('dailyBudgets')}
        empty={t('plans.dailyEmpty')}
        items={state.dailyBudgets.map((b) => ({
          id: b.id,
          icon: categoryIcon(findCategory(state, b.categoryId)),
          title: b.name || categoryName(findCategory(state, b.categoryId), lang),
          sub: `${money(b.amount)} · ${b.days === 'all' ? t('onb.daily.everyday') : t('onb.daily.workdays')}`,
          onClick: () => open('dailyBudgets', b),
        }))}
      />

      <Section
        title={t('plans.contracts')}
        addText={t('plans.add')}
        onAdd={() => open('plannedPayments')}
        empty={t('plans.contractsEmpty')}
        items={state.plannedPayments.map((pp) => {
          const paid = pp.installments.filter((i) => state.transactions.some((x) => x.planKey === `installment:${pp.id}:${i.id}`)).length;
          return {
            id: pp.id,
            icon: pp.icon || 'education',
            title: pp.name,
            sub: t('plans.paidOf', { paid, count: pp.installments.length }),
            onClick: () => open('plannedPayments', pp),
          };
        })}
      />

      <Section
        title={t('plans.events')}
        addText={t('plans.add')}
        onAdd={() => open('events')}
        empty={t('plans.eventsEmpty')}
        items={state.events.map((e) => ({
          id: e.id,
          icon: e.icon || 'sparkle',
          title: e.name,
          sub: `${dayTitle(e.yearly ? nextOccurrence(e, today) : e.date, today, lang)}${e.yearly ? ` · ${t('plans.yearly')}` : ''}${e.budget ? ` · ${money(e.budget)}` : ''}`,
          onClick: () => open('events', e),
        }))}
      />

      <Section
        title={t('quick.title')}
        addText={t('plans.add')}
        onAdd={() => open('templates')}
        empty={t('quick.empty')}
        items={state.templates.map((tpl) => ({
          id: tpl.id,
          icon: categoryIcon(findCategory(state, tpl.categoryId)),
          title: tpl.name || categoryName(findCategory(state, tpl.categoryId), lang),
          sub: money(tpl.amount),
          onClick: () => open('templates', tpl),
        }))}
      />

      {form && <PlanForm kind={form.kind} item={form.item} onClose={close} />}
    </>
  );
}

function Section({ title, items, onAdd, addText, empty }) {
  return (
    <>
      <div className="h2 h2-row">
        <span>{title}</span>
        <button type="button" className="link" onClick={onAdd}>＋ {addText}</button>
      </div>
      {items.length ? (
        <div className="card list">
          {items.map((i) => (
            <button key={i.id} type="button" className={`tx-row${i.off ? ' off' : ''}`} onClick={i.onClick}>
              <IconTile icon={i.icon} />
              <span className="tx-main">
                <span className="tx-title">{i.title}</span>
                <span className="tx-sub">{i.sub}</span>
              </span>
              <span className="chevron">›</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="hint">{empty}</p>
      )}
    </>
  );
}

/** Студент: «деньги на N дней» + «пришли новые деньги». */
function AllowanceBlock() {
  const t = useT();
  const actions = useActions();
  const nav = useNav();
  const state = useStore((s) => s);
  const allowance = state.settings.allowance;
  const today = todayISO();
  const period = getPeriod(state, today);
  const [edit, setEdit] = useState(false);
  return (
    <>
      <div className="h2">{t('plans.allowance')}</div>
      <div className="card">
        <div className="row"><span>{t('plans.allowanceDays')}</span><b>{t('onb.income.nDays', { n: allowance.days })}</b></div>
        <div className="row"><span>{t('plans.allowanceUntil')}</span><b>{dayTitle(addDays(allowance.start, allowance.days - 1), today, lang(state))}</b></div>
        <div className="confirm-actions">
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              actions.updateSettings({ allowance: { ...allowance, start: today } });
              nav.openTx(null, 'income', { categoryId: 'allowance' });
            }}
          >
            <Glyph name="coins" /> {t('home.allowanceNew')}
          </button>
          <button type="button" className="btn ghost" onClick={() => setEdit(true)}>{t('common.edit')}</button>
        </div>
        {period.expired && <p className="hint">{t('home.allowanceOverHint')}</p>}
      </div>
      {edit && (
        <FormSheet
          title={t('plans.allowance')}
          initial={{ days: allowance.days, start: allowance.start }}
          fields={[
            { key: 'days', type: 'choice', label: t('onb.income.howManyDays'), options: [7, 10, 14, 30].map((n) => ({ value: n, label: t('onb.income.nDays', { n }) })) },
            { key: 'start', type: 'date', label: t('plans.allowanceStart'), max: today },
          ]}
          onSubmit={(v) => {
            actions.updateSettings({ allowance: { days: v.days, start: v.start || today } });
            setEdit(false);
          }}
          onClose={() => setEdit(false)}
        />
      )}
    </>
  );
}
const lang = (state) => state.settings.lang;

/** Формы элементов плана: из сущности в поля формы и обратно. */
function PlanForm({ kind, item, onClose }) {
  const t = useT();
  const crud = useCrud();
  const state = useStore((s) => s);
  const goals = state.goals;
  const isNew = !item;
  const title = t(isNew ? 'plans.new' : 'plans.edit', { what: t(`plans.kind.${kind}`) });
  const remove = isNew ? null : () => { onClose(); crud.remove(kind, item.id); };
  const submit = (entity) => {
    if ('name' in entity && kind !== 'dailyBudgets' && kind !== 'templates' && !entity.name?.trim()) {
      return crud.run({ ok: false, error: { code: 'name_required' } });
    }
    if (crud.save(kind, entity)) onClose();
    return undefined;
  };
  const common = { onClose, onDelete: remove, title };

  if (kind === 'incomePlans') {
    const a = item?.autoSave;
    return (
      <FormSheet
        {...common}
        initial={{
          name: item?.name ?? t('onb.name.salary'),
          amount: item?.amount ?? null,
          day: item?.days?.[0] ?? null,
          categoryId: item?.categoryId ?? 'salary',
          autoType: a?.value > 0 ? a.type : null,
          autoAmount: a?.type === 'fixed' ? a.value : null,
          autoPercent: a?.type === 'percent' ? a.value : null,
          autoGoal: a?.goalId ?? null,
          active: item?.active !== false,
        }}
        fields={[
          { key: 'name', type: 'text', label: t('plans.name') },
          { key: 'amount', type: 'amount', label: t('plans.amountPerPay') },
          { key: 'day', type: 'day', label: t('onb.income.day') },
          { key: 'categoryId', type: 'category', kind: 'income', label: t('tx.category') },
          { key: 'autoType', type: 'choice', label: t('onb.sav.auto'), options: [{ value: null, label: t('onb.sav.no') }, { value: 'fixed', label: t('onb.sav.fixed') }, { value: 'percent', label: t('onb.sav.percent') }] },
          { key: 'autoAmount', type: 'amount', label: t('onb.sav.fixedAmount'), show: (v) => v.autoType === 'fixed' },
          { key: 'autoPercent', type: 'choice', label: t('onb.sav.percent'), options: PERCENTS.map((p) => ({ value: p, label: `${p}%` })), show: (v) => v.autoType === 'percent' },
          { key: 'autoGoal', type: 'choice', label: t('plans.autoGoal'), options: [{ value: null, label: t('tx.noGoal') }, ...goals.map((g) => ({ value: g.id, label: <><Glyph name={g.icon} /> {g.name}</> }))], show: (v) => v.autoType && goals.length > 0 },
          { key: 'active', type: 'toggle', label: t('plans.active'), hint: t('plans.activeHint') },
        ]}
        onSubmit={(v) => {
          if (!v.day) return crud.run({ ok: false, error: { code: 'day_invalid' } });
          const value = v.autoType === 'fixed' ? v.autoAmount : v.autoType === 'percent' ? v.autoPercent : null;
          if (v.autoType && !value) return crud.run({ ok: false, error: { code: v.autoType === 'fixed' ? 'amount_invalid' : 'percent_invalid' } });
          return submit({
            ...(item || {}),
            name: v.name?.trim(),
            amount: v.amount,
            days: [v.day, ...(item?.days?.slice(1) || [])],
            categoryId: v.categoryId,
            autoSave: v.autoType ? { type: v.autoType, value, goalId: v.autoGoal || null } : null,
            active: v.active,
          });
        }}
      />
    );
  }

  if (kind === 'recurring') {
    return (
      <FormSheet
        {...common}
        initial={{ name: '', icon: 'repeat', amount: null, day: null, categoryId: 'other', active: true, ...(item || {}) }}
        fields={[
          { key: 'name', type: 'text', label: t('plans.name'), placeholder: t('onb.rec.namePlaceholder') },
          { key: 'amount', type: 'amount', label: t('onb.rec.amount'), tone: 'expense' },
          { key: 'day', type: 'day', label: t('onb.rec.day') },
          { key: 'categoryId', type: 'category', kind: 'expense', label: t('tx.category') },
          { key: 'active', type: 'toggle', label: t('plans.active'), hint: t('plans.activeHint') },
        ]}
        onSubmit={(v) => {
          if (!v.day) return crud.run({ ok: false, error: { code: 'day_invalid' } });
          const icon = categoryIcon(findCategory(state, v.categoryId));
          return submit({ ...v, name: v.name?.trim(), icon });
        }}
      />
    );
  }

  if (kind === 'dailyBudgets') {
    return (
      <FormSheet
        {...common}
        initial={{ name: '', amount: null, days: 'workdays', categoryId: 'lunch', ...(item || {}) }}
        fields={[
          { key: 'categoryId', type: 'category', kind: 'expense', label: t('tx.category'), hint: t('plans.dailyHint') },
          { key: 'name', type: 'text', label: t('plans.name'), optional: true },
          { key: 'amount', type: 'amount', label: t('plans.perDay'), tone: 'expense' },
          { key: 'days', type: 'choice', label: t('onb.daily.when'), options: [{ value: 'workdays', label: t('onb.daily.workdays') }, { value: 'all', label: t('onb.daily.everyday') }] },
        ]}
        onSubmit={(v) => submit({ ...v, name: v.name?.trim() || '', icon: categoryIcon(findCategory(state, v.categoryId)) })}
      />
    );
  }

  if (kind === 'plannedPayments') {
    return (
      <FormSheet
        {...common}
        initial={{ name: '', icon: 'education', installments: [], ...(item || {}) }}
        fields={[
          { key: 'name', type: 'text', label: t('plans.name'), placeholder: t('plans.contractPlaceholder') },
          { key: 'installments', type: 'installments', label: t('plans.installments') },
        ]}
        onSubmit={(v) => {
          if (v.installments.some((i) => !i.dueDate)) return crud.run({ ok: false, error: { code: 'date_invalid' } });
          return submit({ ...v, name: v.name?.trim() });
        }}
      />
    );
  }

  if (kind === 'events') {
    return (
      <FormSheet
        {...common}
        initial={{ name: '', icon: 'sparkle', date: null, yearly: true, budget: null, reserve: false, ...(item || {}), icon: resolveIcon(item?.icon || 'sparkle'), budget: item?.budget || null }}
        fields={[
          { key: 'icon', type: 'choice', label: t('plans.icon'), options: EVENT_ICONS.map((i) => ({ value: i, label: <Glyph name={i} /> })) },
          { key: 'name', type: 'text', label: t('plans.name'), placeholder: t('plans.eventPlaceholder') },
          { key: 'date', type: 'date', label: t('plans.date') },
          { key: 'yearly', type: 'toggle', label: t('plans.yearly') },
          { key: 'budget', type: 'amount', label: t('plans.giftBudget'), optional: true, tone: 'expense' },
          { key: 'reserve', type: 'toggle', label: t('plans.reserve'), hint: t('plans.reserveHint'), show: (v) => v.budget > 0 },
        ]}
        onSubmit={(v) => {
          if (!v.date) return crud.run({ ok: false, error: { code: 'date_invalid' } });
          return submit({ ...v, name: v.name?.trim(), budget: v.budget || 0, reserve: Boolean(v.budget && v.reserve) });
        }}
      />
    );
  }

  // templates
  return (
    <FormSheet
      {...common}
      initial={{ name: '', amount: null, categoryId: 'food', accountId: 'wallet', ...(item || {}) }}
      fields={[
        { key: 'name', type: 'text', label: t('plans.name'), optional: true },
        { key: 'amount', type: 'amount', label: t('onb.rec.amount'), tone: 'expense' },
        { key: 'categoryId', type: 'category', kind: 'expense', label: t('tx.category') },
      ]}
      onSubmit={(v) => submit({ ...v, name: v.name?.trim() || '', icon: categoryIcon(findCategory(state, v.categoryId)) })}
    />
  );
}
