import { describe, expect, it } from 'vitest';
import { getPeriod, previousPeriod } from './period.js';
import { M, makeState } from './testkit.js';

const withPay = (days, extra = {}) =>
  makeState({ incomePlans: [{ id: 'p1', amount: M(4_000_000), days, active: true }], ...extra });

describe('период «от зарплаты до зарплаты»', () => {
  it('зарплата 25-го', () => {
    const p = getPeriod(withPay([25]), '2026-11-30');
    expect(p).toMatchObject({ start: '2026-11-25', end: '2026-12-25', daysLeft: 25, mode: 'payday', daysElapsed: 6 });
  });

  it('в день зарплаты начинается новый период', () => {
    expect(getPeriod(withPay([25]), '2026-11-25').start).toBe('2026-11-25');
    expect(getPeriod(withPay([25]), '2026-11-24').start).toBe('2026-10-25');
  });

  it('аванс + зарплата: два периода в месяце', () => {
    expect(getPeriod(withPay([10, 25]), '2026-11-12')).toMatchObject({ start: '2026-11-10', end: '2026-11-25' });
    expect(getPeriod(withPay([25, 10]), '2026-11-26')).toMatchObject({ start: '2026-11-25', end: '2026-12-10' });
  });

  it('студент: деньги на N дней', () => {
    const s = makeState({ settings: { allowance: { start: '2026-11-28', days: 7 } } });
    expect(getPeriod(s, '2026-11-30')).toMatchObject({ start: '2026-11-28', end: '2026-12-05', daysLeft: 5, mode: 'allowance' });
    expect(getPeriod(s, '2026-12-06')).toMatchObject({ expired: true, daysLeft: 1 });
  });

  it('без дохода по расписанию — календарный месяц', () => {
    expect(getPeriod(makeState(), '2026-11-30')).toMatchObject({ start: '2026-11-01', end: '2026-12-01', daysLeft: 1 });
  });

  it('предыдущий период', () => {
    const s = withPay([25]);
    expect(previousPeriod(s, getPeriod(s, '2026-11-30'))).toMatchObject({ start: '2026-10-25', end: '2026-11-25' });
  });
});
