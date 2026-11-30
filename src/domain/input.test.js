import { describe, expect, it } from 'vitest';
import { addTransaction, updateTransaction } from './ledger.js';
import { confirmPlanItem } from './plan.js';
import { applyTemplate } from './quick.js';
import { upsertEntity } from './entities.js';
import { categoriesFor, templateFromTransaction } from './categories.js';
import { at, M, makeState } from './testkit.js';

describe('Фаза 3: журнал при вводе', () => {
  it('двойной «Сохранить» с одним id — одна операция', () => {
    let s = makeState();
    const input = { id: 'draft-1', type: 'expense', amount: M(10_000), accountId: 'wallet', categoryId: 'food' };
    s = addTransaction(s, input, at('2026-11-30')).state;
    const again = addTransaction(s, input, at('2026-11-30'));
    expect(again.duplicate).toBe(true);
    expect(again.state.transactions).toHaveLength(1);
  });

  it('обычную трату нельзя записать на завтра, плановую — можно подтвердить заранее', () => {
    const s = makeState({
      recurring: [{ id: 'phone', name: 'Телефон', amount: M(50_000), day: 1, active: true, accountId: 'wallet', categoryId: 'phone' }],
    });
    expect(() => addTransaction(s, { type: 'expense', amount: M(1), accountId: 'wallet', date: '2026-12-01' }, at('2026-11-30')))
      .toThrow('date_in_future');
    const ok = addTransaction(s, { type: 'expense', amount: M(1), accountId: 'wallet', date: '2026-11-29' }, at('2026-11-30'));
    expect(ok.tx.date).toBe('2026-11-29');
    expect(() => updateTransaction(ok.state, ok.tx.id, { date: '2026-12-05' }, at('2026-11-30'))).toThrow('date_in_future');
    const paid = confirmPlanItem(s, 'recurring:phone:2026-12', { date: '2026-12-01' }, at('2026-11-30'));
    expect(paid.tx.date).toBe('2026-12-01');
  });

  it('недавние категории — первыми', () => {
    let s = makeState();
    s = addTransaction(s, { type: 'expense', amount: M(1), accountId: 'wallet', categoryId: 'transport' }, at('2026-11-29', '10:00')).state;
    s = addTransaction(s, { type: 'expense', amount: M(1), accountId: 'wallet', categoryId: 'lunch' }, at('2026-11-30', '12:00')).state;
    const ids = categoriesFor(s, 'expense').map((c) => c.id);
    expect(ids.slice(0, 3)).toEqual(['lunch', 'transport', 'food']);
    expect(ids).not.toContain('salary');
    expect(categoriesFor(s, 'income').map((c) => c.id)).toEqual(['salary', 'allowance', 'extra']);
  });

  it('«сделать шаблоном» из операции, тап по шаблону = одна запись, сумму можно поправить', () => {
    let s = makeState();
    const { state, tx } = addTransaction(s, { type: 'expense', amount: M(35_000), accountId: 'wallet', categoryId: 'lunch', note: 'Обед' }, at('2026-11-30'));
    const tplInput = templateFromTransaction(state, tx);
    expect(tplInput).toMatchObject({ name: 'Обед', icon: '🍽️', amount: M(35_000), categoryId: 'lunch', accountId: 'wallet' });
    const { state: s2, item } = upsertEntity(state, 'templates', tplInput, at('2026-11-30'));
    s = applyTemplate(s2, item.id, {}, at('2026-11-30')).state;
    s = applyTemplate(s, item.id, { amount: M(40_000) }, at('2026-11-30')).state;
    expect(s.transactions.map((t) => t.amount)).toEqual([M(35_000), M(35_000), M(40_000)]);
  });
});
