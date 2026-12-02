import { useMemo, useState } from 'react';
import { useStore } from '../store/hooks.js';
import { diffDays, todayISO } from '../domain/dates.js';
import { nextOccurrence } from '../domain/events.js';
import { formatMoney } from '../domain/money.js';
import { Empty } from '../ui/TxList.jsx';
import { useT } from '../ui/hooks.js';
import { dayTitle } from '../ui/txView.js';
import { Glyph, IconTile } from '../ui/glyphs.jsx';
import { SubHeader } from './MoreScreen.jsx';
import { PlanForm } from './PlansScreen.jsx';

/**
 * «Дни рождения и события» — свой экран: ближайшие сверху, у каждого — сколько дней осталось,
 * повторяется ли каждый год и сколько отложено на подарок. Прошедшие разовые — отдельно внизу.
 */
export function EventsScreen({ onBack }) {
  const state = useStore((s) => s);
  const t = useT();
  const { lang, currency } = state.settings;
  const money = (v) => formatMoney(v, currency, lang);
  const today = todayISO();
  const [form, setForm] = useState(null); // { item }
  const create = () => setForm({ item: null });

  const { coming, past } = useMemo(() => {
    const rows = state.events.map((e) => {
      const date = nextOccurrence(e, today);
      return { ...e, nextDate: date, daysUntil: diffDays(date, today) };
    });
    return {
      coming: rows.filter((e) => e.daysUntil >= 0).sort((a, b) => a.daysUntil - b.daysUntil),
      past: rows.filter((e) => e.daysUntil < 0).sort((a, b) => b.daysUntil - a.daysUntil),
    };
  }, [state.events, today]);

  const countdown = (n) => (n === 0 ? t('rel.today') : n === 1 ? t('rel.tomorrow') : t('rel.inDays', { n }));

  const row = (e, isPast) => (
    <button key={e.id} type="button" className={`tx-row event-row${isPast ? ' off' : ''}`} onClick={() => setForm({ item: state.events.find((x) => x.id === e.id) })}>
      <IconTile icon={e.icon || 'sparkle'} tone={e.icon === 'cake' ? 'rose' : 'apricot'} />
      <span className="tx-main">
        <span className="tx-title">{e.name}</span>
        <span className="tx-sub wrap">
          {dayTitle(e.nextDate, today, lang)}
          {e.yearly ? ` · ${t('plans.yearly').toLowerCase()}` : ''}
          {e.budget > 0 ? ` · ${t('events.gift', { amount: money(e.budget) })}` : ''}
        </span>
      </span>
      {!isPast && <span className={`event-days${e.daysUntil <= 3 ? ' soon' : ''}`}>{countdown(e.daysUntil)}</span>}
    </button>
  );

  return (
    <>
      <SubHeader
        title={t('plans.events')}
        onBack={onBack}
        right={<button type="button" className="link" onClick={create}>＋ {t('plans.add')}</button>}
      />
      <p className="hint">{t('events.screenHint')}</p>

      {state.events.length === 0 && (
        <Empty icon="cake" text={t('plans.eventsEmpty')} action={<button type="button" className="btn primary" onClick={create}><Glyph name="plus" /> {t('events.create')}</button>} />
      )}

      {coming.length > 0 && <div className="card list">{coming.map((e) => row(e, false))}</div>}

      {past.length > 0 && (
        <>
          <div className="h2">{t('events.past')}</div>
          <div className="card list">{past.map((e) => row(e, true))}</div>
        </>
      )}

      {form && <PlanForm kind="events" item={form.item} onClose={() => setForm(null)} />}
    </>
  );
}
