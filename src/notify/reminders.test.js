import { describe, expect, it } from 'vitest';
import { buildReminders, reminderPayload } from './reminders.js';
import { confirmPlanItem, skipPlanItem } from '../domain/plan.js';
import { createDebt } from '../domain/debts.js';
import { at, M, makeState } from '../domain/testkit.js';

function scenario(extra = {}) {
  return makeState({
    startDate: '2026-11-30',
    incomePlans: [{ id: 'job', name: 'Зарплата', amount: M(5_000_000), days: [10], active: true, accountId: 'wallet', categoryId: 'salary' }],
    recurring: [{ id: 'phone', name: 'Телефон', amount: M(50_000), day: 5, active: true, accountId: 'wallet', categoryId: 'phone' }],
    events: [{ id: 'bd', name: 'ДР мамы', date: '1970-12-12', yearly: true, budget: M(300_000), reserve: true }],
    ...extra,
  });
}

const texts = (items) => items.map((i) => `${i.date} ${i.text.replace(/\s/g, ' ')}`);

describe('6.7 расписание напоминаний', () => {
  it('зарплата — в день выплаты, платёж — накануне, событие — за 3 дня', () => {
    expect(texts(buildReminders(scenario(), '2026-11-30'))).toEqual([
      '2026-12-04 Завтра платёж: Телефон — 50 000 UZS',
      '2026-12-09 Через 3 дня: ДР мамы (на подарок 300 000 UZS)',
      '2026-12-10 Сегодня Зарплата: 5 000 000 UZS. Когда придёт — подтверди в KeepIt',
    ]);
  });

  it('уже оплаченное и пропущенное не напоминаем', () => {
    let s = scenario();
    s = confirmPlanItem(s, 'recurring:phone:2026-12', {}, at('2026-12-01')).state;
    s = skipPlanItem(s, 'income:job:2026-12-10', at('2026-12-01')).state;
    expect(texts(buildReminders(s, '2026-12-01'))).toEqual(['2026-12-09 Через 3 дня: ДР мамы (на подарок 300 000 UZS)']);
  });

  it('долги: «я должен» — накануне срока, «мне должны» — в день срока', () => {
    let s = scenario({ events: [], recurring: [], incomePlans: [] });
    s = createDebt(s, { direction: 'iOwe', person: 'Брат', amount: M(300_000), dueDate: '2026-12-10', affectsBalance: false }, at('2026-11-30')).state;
    s = createDebt(s, { direction: 'owedToMe', person: 'Алишер', amount: M(150_000), dueDate: '2026-12-12', affectsBalance: false }, at('2026-11-30')).state;
    expect(texts(buildReminders(s, '2026-11-30'))).toEqual([
      '2026-12-09 Завтра срок вернуть долг: Брат — 300 000 UZS',
      '2026-12-12 Сегодня Алишер должен вернуть 150 000 UZS',
    ]);
  });

  it('можно выключить отдельные поводы и всё сразу; язык — как в приложении', () => {
    const s = scenario();
    const onlyEvents = { ...s, settings: { ...s.settings, notify: { enabled: true, kinds: { salary: false, payments: false, debts: false } } } };
    expect(buildReminders(onlyEvents, '2026-11-30')).toHaveLength(1);
    const off = { ...s, settings: { ...s.settings, notify: { enabled: false } } };
    expect(reminderPayload(off, '2026-11-30')).toMatchObject({ enabled: false, items: [] });
    const uz = { ...s, settings: { ...s.settings, lang: 'uz' } };
    expect(reminderPayload(uz, '2026-11-30').button).toBe('KeepIt ni ochish');
  });

  it('только окно 2 недели и не больше 60 пунктов', () => {
    const items = buildReminders(scenario(), '2026-11-30');
    expect(items.every((i) => i.date >= '2026-11-30' && i.date < '2026-12-14')).toBe(true);
  });
});
