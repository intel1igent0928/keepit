import { describe, expect, it } from 'vitest';
import { buildAsks, buildDigest, reminderPayload } from './reminders.js';
import { applyInbox } from './inbox.js';
import { createStore } from '../store/store.js';
import { createActions } from '../store/actions.js';
import { addTransaction } from '../domain/ledger.js';
import { confirmPlanItem } from '../domain/plan.js';
import { at, M, makeState } from '../domain/testkit.js';

function scenario(extra = {}) {
  return makeState({
    startDate: '2026-11-30',
    incomePlans: [{ id: 'job', name: 'Зарплата', amount: M(5_000_000), days: [10], active: true, accountId: 'wallet', categoryId: 'salary' }],
    recurring: [{ id: 'phone', name: 'Телефон', amount: M(50_000), day: 5, active: true, accountId: 'wallet', categoryId: 'phone' }],
    ...extra,
  });
}

describe('вопросы бота «Пришла? / Оплатил?»', () => {
  it('в день оплаты, с готовой суммой; оплаченное не спрашиваем', () => {
    const plain = (list) => list.map((a) => ({ ...a, amount: a.amount.replace(/[  ]/g, ' ') }));
    expect(plain(buildAsks(scenario(), '2026-11-30'))).toEqual([
      { key: 'recurring:phone:2026-12', date: '2026-12-05', kind: 'payment', title: 'Телефон', amount: '50 000 UZS' },
      { key: 'income:job:2026-12-10', date: '2026-12-10', kind: 'income', title: 'Зарплата', amount: '5 000 000 UZS' },
    ]);
    const paid = confirmPlanItem(scenario(), 'recurring:phone:2026-12', {}, at('2026-12-01')).state;
    expect(buildAsks(paid, '2026-12-01').map((a) => a.key)).toEqual(['income:job:2026-12-10']);
  });

  it('выключенные поводы не спрашиваем', () => {
    const s = scenario();
    const off = { ...s, settings: { ...s.settings, notify: { enabled: true, kinds: { salary: false } } } };
    expect(buildAsks(off, '2026-11-30').map((a) => a.kind)).toEqual(['payment']);
  });
});

describe('итоги дня', () => {
  it('потрачено сегодня, крупные сверху, и сколько ещё можно', () => {
    let s = scenario({ recurring: [], incomePlans: [] });
    s = addTransaction(s, { type: 'income', amount: M(3_000_000), accountId: 'wallet', categoryId: 'extra', date: '2026-11-30' }, at('2026-11-30')).state;
    s = addTransaction(s, { type: 'expense', amount: M(20_000), accountId: 'wallet', categoryId: 'transport', note: 'Такси', date: '2026-12-01' }, at('2026-12-01')).state;
    s = addTransaction(s, { type: 'expense', amount: M(35_000), accountId: 'wallet', categoryId: 'lunch', date: '2026-12-01' }, at('2026-12-01')).state;
    const d = buildDigest(s, '2026-12-01');
    expect(d.empty).toBe(false);
    const lines = d.text.replace(/[  ]/g, ' ').split('\n');
    expect(lines.slice(0, 3)).toEqual(['Потрачено сегодня: 55 000 UZS', '• Обеды — 35 000 UZS', '• Такси — 20 000 UZS']);
    expect(lines.at(-1)).toMatch(/^Можно ещё сегодня: /);
  });

  it('ничего не записано — empty (бот мягко напомнит)', () => {
    const d = buildDigest(scenario(), '2026-12-01');
    expect(d).toMatchObject({ date: '2026-12-01', empty: true });
    expect(d.text.startsWith('Сегодня без трат')).toBe(true);
  });

  it('в синхронизацию уходят язык, валюта, вопросы, сводка и «вечером — да/нет»', () => {
    const p = reminderPayload(scenario(), '2026-11-30');
    expect(p).toMatchObject({ lang: 'ru', currency: 'UZS', evening: true });
    expect(p.asks).toHaveLength(2);
    expect(p.digest.date).toBe('2026-11-30');
  });
});

describe('входящие из чата', () => {
  const setup = () => {
    let s = scenario();
    s = { ...s, settings: { ...s.settings, onboarded: true } };
    const store = createStore(s);
    const actions = createActions(store, { clock: () => at('2026-12-05') });
    return { store, actions };
  };

  it('трата из чата появляется с id бота; повтор не дублирует; «Удалить» убирает', () => {
    const { store, actions } = setup();
    const add = { id: 'c1', type: 'add', tx: { id: 'b123', type: 'expense', amount: M(50_000), categoryId: 'lunch', note: 'Обед', date: '2026-12-05' } };
    expect(applyInbox(actions, store.get, [add], '2026-12-05')).toEqual({ done: ['c1'], added: 1, changed: 0 });
    const tx = store.get().transactions.find((t) => t.id === 'b123');
    expect(tx).toMatchObject({ amount: M(50_000), categoryId: 'lunch', note: 'Обед', source: 'bot' });
    expect(applyInbox(actions, store.get, [add], '2026-12-05').added).toBe(0);
    applyInbox(actions, store.get, [{ id: 'c2', type: 'delete', txId: 'b123' }], '2026-12-05');
    expect(store.get().transactions.some((t) => t.id === 'b123')).toBe(false);
  });

  it('дата «завтра» с сервера (другой часовой пояс) становится сегодняшней; неизвестная категория → «Другое»', () => {
    const { store, actions } = setup();
    applyInbox(actions, store.get, [{ id: 'c1', type: 'add', tx: { id: 'b1', type: 'expense', amount: M(10_000), categoryId: 'nope', note: '', date: '2026-12-06' } }], '2026-12-05');
    expect(store.get().transactions[0]).toMatchObject({ date: '2026-12-05', categoryId: 'other' });
  });

  it('ответы на вопросы: «Оплатил» подтверждает, «Пропустить» пропускает; неизвестное подтверждаем, чтобы не крутилось', () => {
    const { store, actions } = setup();
    const out = applyInbox(actions, store.get, [
      { id: 'c1', type: 'confirm', key: 'recurring:phone:2026-12', date: '2026-12-05' },
      { id: 'c2', type: 'skip', key: 'income:job:2026-12-10' },
      { id: 'c3', type: 'confirm', key: 'recurring:gone:2026-12', date: '2026-12-05' },
      { id: 'c4', type: 'whatever' },
    ], '2026-12-05');
    expect(out).toEqual({ done: ['c1', 'c2', 'c3', 'c4'], added: 0, changed: 2 });
    expect(store.get().transactions.find((t) => t.planKey === 'recurring:phone:2026-12')).toMatchObject({ date: '2026-12-05', amount: M(50_000) });
    expect(store.get().skips).toContain('income:job:2026-12-10');
  });
});

describe('снимок лимита для бота (предупреждение и «сегодня можно ещё»)', () => {
  it('сколько можно сегодня и категории ежедневных трат; выключено — не отправляем', () => {
    let s = scenario({ recurring: [], incomePlans: [], dailyBudgets: [{ id: 'l', name: 'Обед', amount: M(35_000), days: 'all', categoryId: 'lunch' }] });
    s = addTransaction(s, { type: 'income', amount: M(1_000_000), accountId: 'wallet', categoryId: 'extra', date: '2026-11-30' }, at('2026-11-30')).state;
    const p = reminderPayload(s, '2026-11-30');
    expect(p.limit.date).toBe('2026-11-30');
    expect(p.limit.cats).toEqual(['lunch']);
    expect(Number.isInteger(p.limit.left)).toBe(true);
    expect(p.nudge).toBe(true);

    const off = { ...s, settings: { ...s.settings, notify: { enabled: true, kinds: { over: false, nudge: false } } } };
    expect(reminderPayload(off, '2026-11-30')).toMatchObject({ limit: null, nudge: false });
  });

  it('трата «сверх плана» уменьшает left ровно на свою сумму, обед — нет', () => {
    const base = scenario({ recurring: [], incomePlans: [], dailyBudgets: [{ id: 'l', name: 'Обед', amount: M(35_000), days: 'all', categoryId: 'lunch' }] });
    const before = reminderPayload(base, '2026-11-30').limit.left;
    const taxi = addTransaction(base, { type: 'expense', amount: M(20_000), accountId: 'wallet', categoryId: 'transport', date: '2026-11-30' }, at('2026-11-30')).state;
    expect(reminderPayload(taxi, '2026-11-30').limit.left).toBe(before - M(20_000));
    const lunch = addTransaction(base, { type: 'expense', amount: M(30_000), accountId: 'wallet', categoryId: 'lunch', date: '2026-11-30' }, at('2026-11-30')).state;
    expect(reminderPayload(lunch, '2026-11-30').limit.left).toBe(before);
  });
});
