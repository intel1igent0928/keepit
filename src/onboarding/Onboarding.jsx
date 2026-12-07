import { useEffect, useMemo, useRef, useState } from 'react';
import { useActions, useStore } from '../store/hooks.js';
import {
  ONBOARDING_STEPS, RECURRING_PRESETS, applyOnboarding, emptyAnswers, hasScheduledIncome, skipStep, stepIssue,
} from '../domain/onboarding.js';
import { getSummary } from '../domain/budget.js';
import { getPeriod } from '../domain/period.js';
import { monthlyNeeded } from '../domain/savings.js';
import { formatMoney } from '../domain/money.js';
import { todayISO } from '../domain/dates.js';
import { uid } from '../domain/ids.js';
import { haptic } from '../telegram/tg.js';
import { useToast } from '../ui/Toast.jsx';
import { AmountField, Choice, DateInput, DayField } from '../ui/fields.jsx';
import { useBack, useGuard, useMainButton, useT } from '../ui/hooks.js';
import { dayTitle } from '../ui/txView.js';
import { Band, LogoMark } from '../ui/Band.jsx';
import { IconCalendar, IconChart, IconSavings } from '../ui/icons.jsx';
import { Glyph, IconTile } from '../ui/glyphs.jsx';
import { PickSheet, Row, currencyOptions, langOptions } from '../ui/PickSheet.jsx';

/** Черновик онбординга сохраняется на телефоне: закрыл Telegram на середине — продолжишь с того же шага. */
const DRAFT_KEY = 'keepit_onboarding';
function loadDraft() {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(DRAFT_KEY) || 'null');
  } catch {
    return null;
  }
}
function saveDraft(value) {
  try {
    if (value) globalThis.localStorage?.setItem(DRAFT_KEY, JSON.stringify(value));
    else globalThis.localStorage?.removeItem(DRAFT_KEY);
  } catch {
    /* приватный режим — просто не сохраняем */
  }
}

/**
 * Первый запуск (Фаза 4): 1–2 минуты, любой шаг можно пропустить и вернуться к нему.
 * Ответы живут в черновике и применяются одним действием на последнем экране.
 */
export function Onboarding() {
  const state = useStore((s) => s);
  const { lang, currency, theme } = state.settings;
  const actions = useActions();
  const toast = useToast();
  const t = useT();
  const guard = useGuard();
  const today = todayISO();
  const top = useRef(null);

  const [saved] = useState(loadDraft);
  const [step, setStep] = useState(() => Math.min(saved?.step || 0, ONBOARDING_STEPS.length - 1));
  const [draft, setDraft] = useState(() => (saved?.draft ? { ...emptyAnswers({ lang }), ...saved.draft } : emptyAnswers({ lang })));
  useEffect(() => saveDraft({ step, draft }), [step, draft]);
  const name = ONBOARDING_STEPS[step];

  const answers = useMemo(
    () => ({
      ...draft,
      lang,
      currency,
      names: {
        salary: t('onb.name.salary'),
        advance: t('onb.name.advance'),
        allowance: t('onb.name.allowance'),
        lunch: t('onb.name.lunch'),
        transport: t('onb.name.transport'),
      },
    }),
    [draft, lang, currency, t],
  );
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const setIncome = (patch) => setDraft((d) => ({ ...d, income: { ...d.income, ...patch } }));

  const preview = useMemo(() => {
    try {
      const s = applyOnboarding(state, answers, new Date());
      return { state: s, summary: getSummary(s, today), period: getPeriod(s, today) };
    } catch {
      return null;
    }
  }, [state, answers, today]);

  const go = (n) => {
    setStep(n);
    top.current?.scrollIntoView({ block: 'start' });
  };
  const finish = () => {
    const res = actions.completeOnboarding(answers);
    if (!res.ok) return toast.error(res.error);
    saveDraft(null);
    haptic('success');
    return toast.show({ text: t('onb.ready') });
  };
  const next = guard(() => {
    const issue = stepIssue(name, answers);
    if (issue) return toast.error({ code: issue });
    if (name === 'summary') return finish();
    haptic('light');
    return go(step + 1);
  });
  const skip = () => {
    setDraft((d) => skipStep(name, d));
    go(step + 1);
  };
  useBack(() => go(step - 1), step > 0);

  const nextText = name === 'welcome' ? t('onb.start') : name === 'summary' ? t('onb.go') : t('common.next');
  const native = useMainButton({ text: nextText, onClick: next });
  const skippable = !['welcome', 'summary'].includes(name);

  return (
    <main className="onb" ref={top}>
      {step > 0 && (
        <header className="onb-top">
          <button type="button" className="onb-back" onClick={() => go(step - 1)} aria-label={t('common.back')}>
            ‹
          </button>
          <div className="onb-progress" aria-hidden="true">
            {ONBOARDING_STEPS.slice(1).map((s, i) => (
              <span key={s} className={i < step ? 'on' : ''} />
            ))}
          </div>
          {skippable ? (
            <button type="button" className="onb-skip" onClick={skip}>
              {t('common.skip')}
            </button>
          ) : (
            <span className="onb-skip" />
          )}
        </header>
      )}

      {name === 'welcome' && (
        <Welcome
          t={t}
          lang={lang}
          currency={currency}
          onLang={(code) => actions.updateSettings({ lang: code })}
          onCurrency={(code) => actions.updateSettings({ currency: code })}
          onStart={next}
          showCta={!native}
          ctaText={nextText}
        />
      )}

      {name === 'money' && (
        <section>
          <h1 className="onb-title">{t('onb.money.title')}</h1>
          <p className="onb-text">{t('onb.money.text')}</p>
          <AmountField label={t('onb.money.wallet')} value={draft.wallet} onChange={(wallet) => set({ wallet })} />
          <AmountField label={t('onb.money.savings')} optional value={draft.savings} onChange={(savings) => set({ savings })} />
        </section>
      )}

      {name === 'income' && (
        <IncomeStep t={t} draft={draft} setIncome={setIncome} preview={preview} lang={lang} today={today} />
      )}

      {name === 'recurring' && <RecurringStep t={t} draft={draft} set={set} />}

      {name === 'daily' && (
        <section>
          <h1 className="onb-title">{t('onb.daily.title')}</h1>
          <p className="onb-text">{t('onb.daily.text')}</p>
          <AmountField label={t('onb.daily.lunch')} optional tone="expense" value={draft.daily.lunch} onChange={(lunch) => set({ daily: { ...draft.daily, lunch } })} />
          <AmountField label={t('onb.daily.transport')} optional tone="expense" value={draft.daily.transport} onChange={(transport) => set({ daily: { ...draft.daily, transport } })} />
          <div className="field-label">{t('onb.daily.when')}</div>
          <Choice
            value={draft.daily.days}
            onChange={(days) => set({ daily: { ...draft.daily, days } })}
            options={[
              { value: 'workdays', label: t('onb.daily.workdays') },
              { value: 'all', label: t('onb.daily.everyday') },
            ]}
          />
        </section>
      )}

      {name === 'savings' && <SavingsStep t={t} draft={draft} answers={answers} set={set} today={today} lang={lang} currency={currency} />}

      {name === 'summary' && <SummaryStep t={t} answers={answers} preview={preview} lang={lang} currency={currency} today={today} go={go} />}

      {!native && name !== 'welcome' && (
        <div className="onb-footer">
          <button type="button" className="btn primary block" onClick={next}>
            {nextText}
          </button>
        </div>
      )}
    </main>
  );
}

/**
 * Стартовый экран: на живом фоне — знак KeepIt, снизу всплывает карточка.
 * Язык и валюта — строками, выбор открывается листом снизу, как в настройках.
 */
function Welcome({ t, lang, currency, onLang, onCurrency, onStart, showCta, ctaText }) {
  const [sheet, setSheet] = useState(null); // 'lang' | 'currency'
  const close = () => setSheet(null);
  const points = [
    { Icon: IconChart, text: t('onb.welcome.p1') },
    { Icon: IconCalendar, text: t('onb.welcome.p2') },
    { Icon: IconSavings, text: t('onb.welcome.p3') },
  ];
  return (
    <>
      <Band full className="welcome">
        <div className="welcome-logo"><LogoMark size={84} /></div>
        <div className="welcome-card">
          <h1 className="welcome-title">{t('onb.welcome.headline')}</h1>
          <p className="welcome-text">{t('onb.welcome.text')}</p>
          <ul className="welcome-points">
            {points.map(({ Icon, text }) => (
              <li key={text} className="welcome-point">
                <i><Icon /></i>
                <span>{text}</span>
              </li>
            ))}
          </ul>
          <div className="welcome-settings">
            <Row icon="globe" tone="sky" title={t('onb.welcome.lang')} value={langOptions.find((o) => o.value === lang)?.label} onClick={() => setSheet('lang')} />
            <Row icon="coins" tone="mint" title={t('onb.welcome.currency')} value={currency} onClick={() => setSheet('currency')} />
          </div>
          {showCta && (
            <button type="button" className="welcome-cta" onClick={onStart}>
              {ctaText}
            </button>
          )}
        </div>
      </Band>
      {sheet === 'lang' && <PickSheet title={t('onb.welcome.lang')} value={lang} options={langOptions} onPick={onLang} onClose={close} />}
      {sheet === 'currency' && (
        <PickSheet title={t('onb.welcome.currency')} value={currency} options={currencyOptions(t)} onPick={onCurrency} onClose={close} />
      )}
    </>
  );
}

function PayFields({ t, label, value, onChange }) {
  return (
    <div className="onb-pay">
      <AmountField label={label} value={value.amount} onChange={(amount) => onChange({ ...value, amount })} />
      <DayField label={t('onb.income.day')} value={value.day} onChange={(day) => onChange({ ...value, day })} />
    </div>
  );
}

function IncomeStep({ t, draft, setIncome, preview, lang, today }) {
  const { mode, salary, advance, allowance } = draft.income;
  const period = preview?.period;
  let nextLine = null;
  if (period && period.mode === 'payday') {
    nextLine = t('onb.income.next', { date: dayTitle(period.end, today, lang), n: period.daysLeft });
  } else if (period && period.mode === 'allowance' && !period.expired) {
    nextLine = t('onb.income.until', { date: dayTitle(period.end, today, lang), n: period.daysLeft });
  }
  return (
    <section>
      <h1 className="onb-title">{t('onb.income.title')}</h1>
      <Choice
        value={mode}
        onChange={(m) => setIncome({ mode: m })}
        options={[
          { value: 'salary', label: <><Glyph name="salary" /> {t('onb.income.salary')}</> },
          { value: 'advance', label: <><Glyph name="coins" /> {t('onb.income.advance')}</> },
          { value: 'allowance', label: <><Glyph name="education" /> {t('onb.income.allowance')}</> },
          { value: 'irregular', label: <><Glyph name="dice" /> {t('onb.income.irregular')}</> },
        ]}
      />
      {mode === 'salary' && <PayFields t={t} label={t('onb.income.salaryAmount')} value={salary} onChange={(v) => setIncome({ salary: v })} />}
      {mode === 'advance' && (
        <>
          <PayFields t={t} label={t('onb.income.advanceAmount')} value={advance} onChange={(v) => setIncome({ advance: v })} />
          <PayFields t={t} label={t('onb.income.salaryAmount')} value={salary} onChange={(v) => setIncome({ salary: v })} />
        </>
      )}
      {mode === 'allowance' && (
        <>
          <Choice
            value={allowance.kind}
            onChange={(kind) => setIncome({ allowance: { ...allowance, kind } })}
            options={[
              { value: 'monthly', label: t('onb.income.monthly') },
              { value: 'days', label: t('onb.income.forDays') },
            ]}
          />
          {allowance.kind === 'monthly' ? (
            <PayFields t={t} label={t('onb.income.allowanceAmount')} value={allowance} onChange={(v) => setIncome({ allowance: v })} />
          ) : (
            <div className="field">
              <div className="field-label">{t('onb.income.howManyDays')}</div>
              <Choice
                value={allowance.days}
                onChange={(days) => setIncome({ allowance: { ...allowance, days } })}
                options={[7, 10, 14, 30].map((n) => ({ value: n, label: t('onb.income.nDays', { n }) }))}
              />
              <input
                className="note-input"
                type="number"
                inputMode="numeric"
                min={1}
                max={366}
                placeholder={t('onb.income.otherDays')}
                value={[7, 10, 14, 30].includes(allowance.days) || !allowance.days ? '' : allowance.days}
                onChange={(e) => setIncome({ allowance: { ...allowance, days: e.target.value ? Math.floor(Number(e.target.value)) : null } })}
              />
              <div className="field-hint">{t('onb.income.forDaysHint')}</div>
            </div>
          )}
        </>
      )}
      {mode === 'irregular' && <p className="onb-text">{t('onb.income.irregularHint')}</p>}
      {nextLine && <div className="onb-note"><Glyph name="calendar" />{nextLine}</div>}
    </section>
  );
}

function RecurringStep({ t, draft, set }) {
  const list = draft.recurring;
  const update = (key, patch) => set({ recurring: list.map((r) => (r.key === key ? { ...r, ...patch } : r)) });
  const toggle = (preset) => {
    if (list.some((r) => r.key === preset.key)) set({ recurring: list.filter((r) => r.key !== preset.key) });
    else set({ recurring: [...list, { ...preset, name: t(`onb.rec.${preset.key}`), amount: null, day: null }] });
  };
  const addCustom = () =>
    set({ recurring: [...list, { key: `custom-${uid()}`, custom: true, name: '', icon: 'repeat', categoryId: 'other', amount: null, day: null }] });

  return (
    <section>
      <h1 className="onb-title">{t('onb.rec.title')}</h1>
      <p className="onb-text">{t('onb.rec.text')}</p>
      <div className="chips">
        {RECURRING_PRESETS.map((p) => (
          <button key={p.key} type="button" className={`chip${list.some((r) => r.key === p.key) ? ' active' : ''}`} onClick={() => toggle(p)}>
            <Glyph name={p.icon} /> {t(`onb.rec.${p.key}`)}
          </button>
        ))}
        <button type="button" className="chip" onClick={addCustom}>
          <Glyph name="plus" /> {t('onb.rec.custom')}
        </button>
      </div>
      {list.map((r) => (
        <div key={r.key} className="card onb-item">
          <div className="onb-item-head">
            <IconTile icon={r.icon} className="ic-sm" />
            {r.custom ? (
              <input
                className="note-input inline"
                value={r.name}
                maxLength={40}
                placeholder={t('onb.rec.namePlaceholder')}
                onChange={(e) => update(r.key, { name: e.target.value })}
              />
            ) : (
              <b>{r.name}</b>
            )}
            <button type="button" className="field-clear" aria-label={t('common.delete')} onClick={() => set({ recurring: list.filter((x) => x.key !== r.key) })}>
              <Glyph name="close" />
            </button>
          </div>
          <div className="onb-pay">
            <AmountField label={t('onb.rec.amount')} tone="expense" value={r.amount} onChange={(amount) => update(r.key, { amount })} />
            <DayField label={t('onb.rec.day')} value={r.day} onChange={(day) => update(r.key, { day })} />
          </div>
        </div>
      ))}
    </section>
  );
}

const PERCENTS = [5, 10, 15, 20, 30];

function SavingsStep({ t, draft, answers, set, today, lang, currency }) {
  const { type, value } = draft.autosave;
  const goal = draft.goal;
  const setAuto = (patch) => set({ autosave: { ...draft.autosave, ...patch } });
  const setGoal = (patch) => set({ goal: { ...goal, ...patch } });
  const monthly = goal.target && goal.deadline && goal.deadline > today
    ? monthlyNeeded(goal.target, goal.deadline, today)
    : null;

  return (
    <section>
      <h1 className="onb-title">{t('onb.sav.title')}</h1>
      {hasScheduledIncome(answers) ? (
        <>
          <div className="field-label">{t('onb.sav.auto')}</div>
          <Choice
            value={type}
            onChange={(next) => setAuto({ type: next, value: null })}
            options={[
              { value: null, label: t('onb.sav.no') },
              { value: 'fixed', label: t('onb.sav.fixed') },
              { value: 'percent', label: t('onb.sav.percent') },
            ]}
          />
          {type === 'fixed' && <AmountField label={t('onb.sav.fixedAmount')} value={value} onChange={(v) => setAuto({ value: v })} />}
          {type === 'percent' && (
            <Choice value={value} onChange={(v) => setAuto({ value: v })} options={PERCENTS.map((p) => ({ value: p, label: `${p}%` }))} />
          )}
          <div className="field-hint">{t('onb.sav.autoHint')}</div>
        </>
      ) : (
        <p className="onb-text">{t('onb.sav.noIncome')}</p>
      )}

      <div className="field-label onb-gap"><Glyph name="target" />{t('onb.sav.goal')} <span className="field-opt">· {t('onb.optional')}</span></div>
      <input
        className="note-input"
        value={goal.name}
        maxLength={40}
        placeholder={t('onb.sav.goalName')}
        onChange={(e) => setGoal({ name: e.target.value })}
      />
      <AmountField label={t('onb.sav.goalTarget')} value={goal.target} onChange={(target) => setGoal({ target })} />
      <div className="field">
        <div className="field-label">{t('onb.sav.deadline')} <span className="field-opt">· {t('onb.optional')}</span></div>
        <DateInput min={today} value={goal.deadline} onChange={(deadline) => setGoal({ deadline })} />
      </div>
      {monthly > 0 && <div className="onb-note"><Glyph name="bulb" />{t('goal.monthly', { amount: formatMoney(monthly, currency, lang) })}</div>}
    </section>
  );
}

function SummaryStep({ t, answers, preview, lang, currency, today, go }) {
  if (!preview) return <p className="onb-text">{t('error.unknown')}</p>;
  const { summary: sum, period } = preview;
  const money = (v) => formatMoney(v, currency, lang);
  const must = sum.obligations + sum.debtsDue + sum.eventsReserve;
  const { mode } = answers.income;
  const incomeText = {
    salary: t('onb.income.salary'),
    advance: t('onb.income.advance'),
    allowance: t('onb.income.allowance'),
    irregular: t('onb.income.irregular'),
  }[mode] || '—';
  const rows = [
    { step: 2, label: t('onb.sum.income'), value: incomeText },
    { step: 3, label: t('onb.sum.recurring'), value: answers.recurring.length ? answers.recurring.map((r) => r.name).join(', ') : '—' },
    {
      step: 4,
      label: t('onb.sum.daily'),
      value: [answers.daily.lunch && `${t('onb.name.lunch')} ${money(answers.daily.lunch)}`, answers.daily.transport && `${t('onb.name.transport')} ${money(answers.daily.transport)}`].filter(Boolean).join(' · ') || '—',
    },
    {
      step: 5,
      label: t('onb.sum.savings'),
      value: [
        answers.autosave.type === 'fixed' && answers.autosave.value && money(answers.autosave.value),
        answers.autosave.type === 'percent' && answers.autosave.value && `${answers.autosave.value}%`,
        answers.goal.name.trim() && answers.goal.name.trim(),
      ].filter(Boolean).join(' · ') || '—',
    },
  ];

  return (
    <section>
      <h1 className="onb-title">{t('onb.sum.title')}</h1>
      <div className="card hero">
        <div className="label">{t('onb.sum.perDay')}</div>
        <div className="big">≈ {money(sum.perDay)}</div>
        <div className="sub">
          {period.mode === 'month' ? t('onb.sum.untilMonthEnd', { n: period.daysLeft }) : t('home.daysUntilPay', { n: period.daysLeft })}
          {period.mode === 'payday' && ` · ${dayTitle(period.end, today, lang)}`}
        </div>
      </div>
      <div className="card">
        <div className="row"><span>{t('home.wallet')}</span><span className="val">{money(sum.wallet)}</span></div>
        <div className="row"><span>{t('onb.sum.must')}</span><span className="val neg">{money(-must)}</span></div>
        <div className="row"><span>{t('home.dailyReserve')}</span><span className="val neg">{money(-sum.dailyReserve)}</span></div>
        <div className="row total"><span>{t('home.free')}</span><span className={`val ${sum.free >= 0 ? 'pos' : 'neg'}`}>{money(sum.free)}</span></div>
        {sum.savings > 0 && <div className="row"><span>{t('home.savings')}</span><span className="val">{money(sum.savings)}</span></div>}
      </div>
      {sum.free < 0 && <div className="onb-note warn"><Glyph name="alert" />{t('onb.sum.negative')}</div>}
      <div className="card list">
        {rows.map((r) => (
          <button key={r.step} type="button" className="tx-row" onClick={() => go(r.step)}>
            <span className="tx-main">
              <span className="tx-sub">{r.label}</span>
              <span className="tx-title">{r.value}</span>
            </span>
            <span className="onb-edit">{t('common.edit')}</span>
          </button>
        ))}
      </div>
      <p className="hint">{t('onb.sum.hint')}</p>
    </section>
  );
}
