import { describe, expect, it } from 'vitest';
import { formatMoney, formatShort, parseAmount, roundForCurrency, toMinor } from './money.js';

const norm = (s) => s.replace(/[  ]/g, ' ');

describe('money', () => {
  it('хранит суммы целыми числами', () => {
    expect(toMinor(4_000_000)).toBe(400_000_000);
    expect(toMinor(0.1) + toMinor(0.2)).toBe(toMinor(0.3));
  });

  it('форматирует по валюте и языку', () => {
    expect(norm(formatMoney(400_000_000, 'UZS', 'ru'))).toBe('4 000 000 UZS');
    expect(norm(formatMoney(400_000_000, 'UZS', 'uz'))).toBe('4 000 000 UZS');
    expect(formatMoney(400_000_000, 'UZS', 'en')).toBe('4,000,000 UZS');
    expect(formatMoney(150, 'USD', 'en')).toBe('1.50 USD');
    expect(formatMoney(10_000, 'USD', 'en')).toBe('100 USD');
    expect(norm(formatMoney(-500_000, 'UZS', 'ru'))).toBe('−5 000 UZS');
    expect(norm(formatMoney(500_000, 'UZS', 'ru', { sign: true }))).toBe('+5 000 UZS');
  });

  it('короткий формат', () => {
    expect(formatShort(125_000_000, 'UZS', 'en')).toBe('1.3M UZS');
    expect(formatShort(3_500_000, '', 'en')).toBe('35K');
  });

  it('UZS округляется до целых сумов', () => {
    expect(roundForCurrency(12_345, 'UZS')).toBe(12_300);
    expect(roundForCurrency(12_399, 'UZS', 'floor')).toBe(12_300);
    expect(roundForCurrency(12_345, 'USD')).toBe(12_345);
  });

  it('разбирает введённые суммы', () => {
    expect(parseAmount('1 500 000')).toBe(150_000_000);
    expect(parseAmount('1 500 000')).toBe(150_000_000);
    expect(parseAmount('1,5', 'USD')).toBe(150);
    expect(parseAmount('1.5', 'USD')).toBe(150);
    expect(parseAmount('1,500')).toBe(150_000);
    expect(parseAmount('12,345.67', 'USD')).toBe(1_234_567);
    expect(parseAmount('12.345,67', 'USD')).toBe(1_234_567);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('1.2345', 'USD')).toBeNull();
  });
});
