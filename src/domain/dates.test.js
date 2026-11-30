import { describe, expect, it } from 'vitest';
import { addDays, countDays, diffDays, isWorkday, makeDate, monthKey, todayISO } from './dates.js';
import { at } from './testkit.js';

describe('dates', () => {
  it('день обрезается до конца месяца, месяц может перелезать', () => {
    expect(makeDate(2026, 11, 31)).toBe('2026-11-30');
    expect(makeDate(2026, 2, 30)).toBe('2026-02-28');
    expect(makeDate(2028, 2, 29)).toBe('2028-02-29');
    expect(makeDate(2026, 13, 5)).toBe('2027-01-05');
    expect(makeDate(2026, 0, 5)).toBe('2025-12-05');
  });

  it('арифметика дат', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(diffDays('2026-12-25', '2026-11-30')).toBe(25);
    expect(monthKey('2026-11-30')).toBe('2026-11');
    expect(todayISO(at('2026-11-30', '23:59:00'))).toBe('2026-11-30');
  });

  it('рабочие дни', () => {
    expect(isWorkday('2026-11-30')).toBe(true); // понедельник
    expect(isWorkday('2026-11-29')).toBe(false); // воскресенье
    expect(countDays('2026-11-01', '2026-12-01', isWorkday)).toBe(21);
  });
});
