import { diffDays, makeDate, parseISO } from './dates.js';

/** Ближайшая дата события. Ежегодное 29 февраля в невисокосный год → 28 февраля. */
export function nextOccurrence(event, todayIso) {
  if (!event.yearly) return event.date;
  const { m, d } = parseISO(event.date);
  const { y } = parseISO(todayIso);
  const thisYear = makeDate(y, m, d);
  return thisYear >= todayIso ? thisYear : makeDate(y + 1, m, d);
}

/**
 * Относительная подпись дня — ключ перевода + число.
 * Раньше событие «завтра» подписывалось как «Вчера!».
 */
export function relativeDay(dateIso, todayIso) {
  const n = diffDays(dateIso, todayIso);
  if (n === 0) return { key: 'rel.today', n };
  if (n === 1) return { key: 'rel.tomorrow', n };
  if (n === -1) return { key: 'rel.yesterday', n };
  if (n > 1) return { key: 'rel.inDays', n };
  return { key: 'rel.daysAgo', n: -n };
}

/** События в ближайшие horizonDays дней (сегодняшние включительно), по возрастанию даты. */
export function upcomingEvents(state, todayIso, horizonDays = 60) {
  return state.events
    .map((ev) => {
      const date = nextOccurrence(ev, todayIso);
      return { ...ev, nextDate: date, daysUntil: diffDays(date, todayIso) };
    })
    .filter((ev) => ev.daysUntil >= 0 && ev.daysUntil <= horizonDays)
    .sort((a, b) => a.daysUntil - b.daysUntil);
}
