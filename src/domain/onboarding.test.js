import { describe, expect, it } from 'vitest';
import { applyOnboarding, defaultCurrency, emptyAnswers, skipStep, stepIssue } from './onboarding.js';
import { createInitialState } from './state.js';
import { getSummary } from './budget.js';
import { getPeriod } from './period.js';
import { accountBalance } from './ledger.js';
import { totals } from './stats.js';
import { at, M } from './testkit.js';

const NAMES = { salary: 'Зарплата', advance: 'Аванс', allowance: 'Стипендия', lunch: 'Обед', transport: 'Проезд' };
const now = at('2026-11-30');
const fresh = () => createInitialState({ lang: 'ru', now });

function answers(patch = {}) {
  const a = emptyAnswers({ lang: 'ru' });
  return { ...a, names: NAMES, ...patch, income: { ...a.income, ...patch.income } };
}

describe('Фаза 4: онбординг', () => {
  it('валюта по языку', () => {
    expect(defaultCurrency('uz')).toBe('UZS');
    expect(defaultCurrency('ru')).toBe('UZS');
    expect(defaultCurrency('en')).toBe('USD');
  });

  it('4.9 без «магических» значений: пустая зарплата не превращается в 4 000 000', () => {
    const a = answers({ income: { mode: 'salary', salary: { amount: null, day: 25 } } });
    expect(stepIssue('income', a)).toBe('amount_invalid');
    expect(stepIssue('income', answers({ income: { mode: 'salary', salary: { amount: M(4_000_000), day: null } } }))).toBe('day_invalid');
    expect(stepIssue('income', answers())).toBe('choose');
    expect(stepIssue('money', answers())).toBe('amount_invalid');
    expect(stepIssue('money', answers({ wallet: 0 }))).toBeNull();
  });

  it('4.3 + 4.4: стартуем с реального остатка, а не «как будто пришла зарплата»', () => {
    const a = answers({
      wallet: M(2_000_000),
      savings: M(500_000),
      income: { mode: 'salary', salary: { amount: M(4_000_000), day: 25 } },
    });
    expect(stepIssue('income', a)).toBeNull();
    const s = applyOnboarding(fresh(), a, now);
    expect(s.settings).toMatchObject({ onboarded: true, startDate: '2026-11-30', currency: 'UZS' });
    expect(accountBalance(s, 'wallet')).toBe(M(2_000_000));
    expect(accountBalance(s, 'savings')).toBe(M(500_000));
    expect(s.incomePlans).toEqual([expect.objectContaining({ name: 'Зарплата', amount: M(4_000_000), days: [25] })]);
    expect(getPeriod(s, '2026-11-30')).toMatchObject({ mode: 'payday', end: '2026-12-25', daysLeft: 25 });
    // Зарплата 25.11 была до начала пользования — не просим её подтвердить.
    expect(getSummary(s, '2026-11-30').pending).toEqual([]);
    // Стартовый остаток — не доход.
    expect(totals(s, '2026-11-01', '2026-12-01').income).toBe(0);
  });

  it('аванс + зарплата — два плана со своими суммами; откладываем с зарплаты в цель', () => {
    const a = answers({
      wallet: M(1_000_000),
      income: { mode: 'advance', advance: { amount: M(1_500_000), day: 10 }, salary: { amount: M(2_500_000), day: 25 } },
      autosave: { type: 'percent', value: 20 },
      goal: { name: 'Ноутбук', target: M(8_000_000), deadline: '2027-06-01' },
    });
    expect(stepIssue('savings', a)).toBeNull();
    const s = applyOnboarding(fresh(), a, now);
    const [adv, sal] = s.incomePlans;
    expect(adv).toMatchObject({ name: 'Аванс', amount: M(1_500_000), days: [10], autoSave: null });
    expect(sal).toMatchObject({ name: 'Зарплата', days: [25], autoSave: { type: 'percent', value: 20, goalId: s.goals[0].id } });
    expect(getPeriod(s, '2026-11-30')).toMatchObject({ start: '2026-11-25', end: '2026-12-10' });
  });

  it('студент: «дали деньги на 7 дней» — период на 7 дней, откладывать не с чего', () => {
    const a = answers({
      wallet: M(700_000),
      income: { mode: 'allowance', allowance: { kind: 'days', amount: null, day: null, days: 7 } },
      autosave: { type: 'fixed', value: M(100_000) },
    });
    expect(stepIssue('income', a)).toBeNull();
    const s = applyOnboarding(fresh(), a, now);
    expect(s.incomePlans).toEqual([]);
    expect(getPeriod(s, '2026-11-30')).toMatchObject({ mode: 'allowance', daysLeft: 7 });
    expect(getSummary(s, '2026-11-30').perDay).toBe(M(100_000));
  });

  it('4.5 + 4.6: платежи, обед и проезд → план, резерв и быстрые траты', () => {
    const a = answers({
      wallet: M(2_000_000),
      income: { mode: 'salary', salary: { amount: M(4_000_000), day: 25 } },
      recurring: [{ key: 'phone', name: 'Телефон', icon: '📱', categoryId: 'phone', amount: M(50_000), day: 5 }],
      daily: { lunch: M(35_000), transport: M(10_000), days: 'workdays' },
    });
    expect(stepIssue('recurring', { ...a, recurring: [{ ...a.recurring[0], day: null }] })).toBe('day_invalid');
    const s = applyOnboarding(fresh(), a, now);
    expect(s.recurring).toEqual([expect.objectContaining({ name: 'Телефон', amount: M(50_000), day: 5 })]);
    expect(s.dailyBudgets.map((b) => [b.categoryId, b.amount])).toEqual([['lunch', M(35_000)], ['transport', M(10_000)]]);
    expect(s.templates.map((t) => t.name)).toEqual(['Обед', 'Проезд']);
    const sum = getSummary(s, '2026-11-30');
    expect(sum.obligations).toBe(M(50_000));
    expect(sum.dailyReserve).toBe(M(45_000) * 19); // сегодня + 18 рабочих дней до 25.12
  });

  it('«Пропустить» сбрасывает недозаполненный шаг', () => {
    const a = answers({ income: { mode: 'salary', salary: { amount: null, day: 25 } }, autosave: { type: 'fixed', value: M(1) } });
    const skipped = skipStep('income', a);
    expect(stepIssue('income', skipped)).toBeNull();
    expect(skipped.income.mode).toBe('irregular');
    expect(skipped.autosave.type).toBeNull();
    expect(stepIssue('savings', answers({ goal: { name: 'Цель', target: null, deadline: null } }))).toBe('amount_invalid');
    expect(stepIssue('savings', skipStep('savings', answers({ goal: { name: 'Цель', target: null, deadline: null } })))).toBeNull();
  });

  it('пропустил всё — пустой, но рабочий план (месяц)', () => {
    let a = answers();
    for (const step of ['money', 'income', 'recurring', 'daily', 'savings']) a = skipStep(step, a);
    const s = applyOnboarding(fresh(), a, now);
    expect(s.transactions).toEqual([]);
    expect(getPeriod(s, '2026-11-30').mode).toBe('month');
    expect(s.settings.onboarded).toBe(true);
  });
});
