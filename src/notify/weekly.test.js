import { describe, expect, it } from 'vitest';
import { buildWeek, buildWeeks, weekStart } from './weekly.js';
import { reminderPayload } from './reminders.js';
import { addTransaction } from '../domain/ledger.js';
import { at, M, makeState } from '../domain/testkit.js';

function add(s, date, major, extra = {}) {
  const res = addTransaction(s, { type: 'expense', amount: M(major), accountId: 'wallet', categoryId: 'food', date, ...extra }, at('2026-12-31'));
  return res.state;
}
const plain = (text) => text.replace(/[  ]/g, ' ');

// Неделя 30.11–06.12.2026 (пн–вс)
function scenario() {
  let s = makeState({ startDate: '2026-11-20' });
  s = add(s, '2026-11-20', 3_000_000, { type: 'income', categoryId: 'opening' });
  s = add(s, '2026-11-25', 200_000);
  s = add(s, '2026-11-30', 50_000);
  s = add(s, '2026-12-02', 30_000, { categoryId: 'transport' });
  s = add(s, '2026-12-06', 40_000);
  s = add(s, '2026-12-07', 999_000); // уже следующая неделя
  return add(s, '2026-12-03', 100_000, { type: 'transfer', toAccountId: 'savings', categoryId: null });
}

describe('итоги недели для бота', () => {
  it('неделя начинается в понедельник', () => {
    expect(['2026-11-30', '2026-12-03', '2026-12-06'].map(weekStart)).toEqual(Array(3).fill('2026-11-30'));
    expect(weekStart('2026-12-07')).toBe('2026-12-07');
  });

  it('сумма, сравнение с прошлой неделей, категории, отложенное; соседние дни не попадают', () => {
    const week = buildWeek(scenario(), '2026-11-30', '2026-12-07');
    const text = plain(week.text);
    expect(week).toMatchObject({ start: '2026-11-30', empty: false });
    expect(text).toContain('Потрачено: 120 000 UZS');
    expect(text).toContain('80 000 UZS меньше');
    expect(text.indexOf('— 90 000 UZS')).toBeGreaterThan(0);
    expect(text.indexOf('— 90 000 UZS')).toBeLessThan(text.indexOf('— 30 000 UZS')); // еда выше транспорта
    expect(text).toContain('+100 000 UZS');
    expect(text).toMatch(/из 7/);
    expect(text).not.toContain('999 000');
    expect(text).not.toMatch(/week\./); // все тексты переведены
  });

  it('стартовый остаток копилки — не «отложил»; без записей неделя пустая', () => {
    let s = makeState({ startDate: '2026-12-01' });
    s = add(s, '2026-12-01', 500_000, { type: 'income', accountId: 'savings', categoryId: 'opening' });
    const week = buildWeek(s, '2026-11-30', '2026-12-02');
    expect(week.empty).toBe(true);
    expect(plain(week.text)).not.toContain('500 000');
    expect(week.text).toMatch(/из 2/); // пользуется второй день
  });

  it('на сервер уходят прошлая и текущая недели; тексты есть на всех языках; можно выключить', () => {
    expect(buildWeeks(scenario(), '2026-12-07').map((w) => w.start)).toEqual(['2026-11-30', '2026-12-07']);
    for (const lang of ['ru', 'en', 'uz']) {
      const s = scenario();
      const p = reminderPayload({ ...s, settings: { ...s.settings, lang } }, '2026-12-07');
      expect(p.weekly).toBe(true);
      expect(p.weeks).toHaveLength(2);
      expect(p.weeks.every((w) => w.text.length <= 1500 && !/week\./.test(w.text))).toBe(true);
    }
    const s = scenario();
    const off = { ...s, settings: { ...s.settings, notify: { enabled: true, kinds: { weekly: false } } } };
    expect(reminderPayload(off, '2026-12-07')).toMatchObject({ weekly: false, weeks: [] });
  });
});
