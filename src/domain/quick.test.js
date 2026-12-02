import { describe, expect, it } from 'vitest';
import { applyTemplate, suggestTemplates } from './quick.js';
import { addTransaction } from './ledger.js';
import { at, M, makeState } from './testkit.js';

const spend = (s, amount, date, categoryId = 'lunch', note = 'Обед') =>
  addTransaction(s, { type: 'expense', amount: M(amount), accountId: 'wallet', categoryId, note, date }, at(date)).state;

describe('быстрые траты', () => {
  it('по шаблону записывается трата, сумму можно поменять в этот раз', () => {
    const s = { ...makeState(), templates: [{ id: 't1', name: 'Обед', amount: M(35_000), categoryId: 'lunch', accountId: 'wallet' }] };
    const res = applyTemplate(s, 't1', { amount: M(40_000), date: '2026-11-05' }, at('2026-11-05'));
    expect(res.tx).toMatchObject({ type: 'expense', amount: M(40_000), categoryId: 'lunch', note: 'Обед' });
  });

  it('подсказки: повторялось 2+ раза, частые первыми, уже созданные не предлагаем', () => {
    let s = makeState();
    s = spend(s, 35_000, '2026-11-02');
    s = spend(s, 35_000, '2026-11-03');
    s = spend(s, 35_000, '2026-11-04');
    s = spend(s, 20_000, '2026-11-03', 'transport', 'Такси');
    s = spend(s, 20_000, '2026-11-05', 'transport', ' такси ');
    s = spend(s, 99_000, '2026-11-05', 'fun', 'Кино'); // один раз — не подсказываем
    const list = suggestTemplates(s, '2026-11-06');
    expect(list.map((x) => [x.categoryId, x.count])).toEqual([['lunch', 3], ['transport', 2]]);
    const withTpl = { ...s, templates: [{ id: 't', categoryId: 'lunch', amount: M(35_000) }] };
    expect(suggestTemplates(withTpl, '2026-11-06').map((x) => x.categoryId)).toEqual(['transport']);
  });

  it('подсказки: старше 60 дней не учитываются', () => {
    let s = makeState({ startDate: '2026-08-01' });
    s = spend(s, 35_000, '2026-08-02');
    s = spend(s, 35_000, '2026-08-03');
    expect(suggestTemplates(s, '2026-11-06')).toEqual([]);
  });
});
