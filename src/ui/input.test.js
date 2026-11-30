import { describe, expect, it } from 'vitest';
import {
  EMPTY, addToInput, formatInput, inputFromMinor, inputToMinor, pressKey, quickAmounts,
} from './amountInput.js';
import { checkDraft, dateChoice, draftFromTx, draftToInput, flipTransfer, newDraft, withType } from './draft.js';
import { createGuard } from './guard.js';
import { addTransaction } from '../domain/ledger.js';
import { at, M, makeState } from '../domain/testkit.js';

const type = (keys, currency = 'UZS', start = EMPTY) => keys.reduce((s, k) => pressKey(s, k, currency), start);
const plain = (text) => text.replace(/\s/g, ' '); // ru-RU разделяет разряды узким неразрывным пробелом

describe('3.1 клавиатура суммы', () => {
  it('цифры, 000 и пробелы между разрядами', () => {
    const s = type(['1', '2', '5', '000', '000']);
    expect(inputToMinor(s)).toBe(M(125_000_000));
    expect(plain(formatInput(type(['1', '2', '5', '0', '000']), 'ru'))).toBe('1 250 000');
    expect(formatInput(type(['1', '2', '5', '0', '000']), 'en')).toBe('1,250,000');
  });

  it('ведущие нули и «000» на пустом поле не набираются', () => {
    expect(type(['0', '0', '5']).int).toBe('5');
    expect(type(['000']).int).toBe('');
    expect(type(['0', '000']).int).toBe('0');
  });

  it('копейки — только для USD/RUB, максимум 2 знака', () => {
    expect(type(['1', 'sep', '5'], 'UZS').frac).toBeNull();
    const usd = type(['1', '2', 'sep', '5', '0', '7'], 'USD');
    expect(usd).toMatchObject({ int: '12', frac: '50' });
    expect(inputToMinor(usd)).toBe(1250);
    expect(formatInput(usd, 'ru')).toBe('12,50');
    expect(formatInput(usd, 'en')).toBe('12.50');
    expect(inputToMinor(type(['sep', '5'], 'USD'))).toBe(50); // «,5» = 0,50
  });

  it('⌫ стирает по одной цифре, долгое нажатие (clear) — всё', () => {
    expect(type(['1', '2', '3', 'back']).int).toBe('12');
    expect(type(['1', 'sep', '5', 'back', 'back'], 'USD')).toMatchObject({ int: '1', frac: null });
    expect(type(['1', '2', 'clear'])).toEqual(EMPTY);
  });

  it('не больше 12 цифр', () => {
    const s = type(Array(15).fill('9'));
    expect(s.int).toHaveLength(12);
  });

  it('подставленная сумма (план/шаблон): первая цифра заменяет её, ⌫ правит', () => {
    const planned = inputFromMinor(M(50_000), 'UZS');
    expect(planned.fresh).toBe(true);
    expect(inputToMinor(type(['5', '5', '000'], 'UZS', planned))).toBe(M(55_000));
    expect(inputToMinor(type(['back'], 'UZS', planned))).toBe(M(5_000));
    expect(inputToMinor(addToInput(planned, M(10_000)))).toBe(M(10_000));
  });

  it('быстрые +10K / +50K / +100K прибавляют к набранному', () => {
    const [ten, fifty] = quickAmounts('UZS');
    let s = type(['5', '000']);
    s = addToInput(s, ten);
    s = addToInput(s, fifty);
    expect(inputToMinor(s)).toBe(M(65_000));
    expect(quickAmounts('USD')).toEqual([M(10), M(50), M(100)]);
  });

  it('сумма из журнала ↔ поле ввода', () => {
    expect(inputFromMinor(M(12.5), 'USD')).toMatchObject({ int: '12', frac: '5' });
    expect(inputFromMinor(0, 'UZS')).toEqual(EMPTY);
  });
});

describe('3.2 / 3.5 черновик операции и проверки', () => {
  const base = () => addTransaction(makeState(), { type: 'income', amount: M(100_000), accountId: 'wallet' }, at('2026-11-30')).state;
  const withAmount = (d, major) => ({ ...d, amount: inputFromMinor(M(major), 'UZS', { fresh: false }) });

  it('новый черновик: расход из кошелька за сегодня, первая категория', () => {
    const d = newDraft(base(), { todayIso: '2026-11-30' });
    expect(d).toMatchObject({ type: 'expense', accountId: 'wallet', date: '2026-11-30', categoryId: 'food' });
    expect(withType(base(), d, 'income').categoryId).toBe('salary');
    const tr = withType(base(), d, 'transfer');
    expect(tr).toMatchObject({ accountId: 'wallet', toAccountId: 'savings', categoryId: null });
    expect(flipTransfer(tr)).toMatchObject({ accountId: 'savings', toAccountId: 'wallet' });
  });

  it('сумма 0 и дата в будущем не сохраняются', () => {
    const d = newDraft(base(), { todayIso: '2026-11-30' });
    expect(checkDraft(base(), d, '2026-11-30').error).toBe('amount_invalid');
    expect(checkDraft(base(), { ...withAmount(d, 10), date: '2026-12-01' }, '2026-11-30').error).toBe('date_in_future');
    expect(checkDraft(base(), withAmount(d, 10), '2026-11-30')).toEqual({ error: null, warnNegative: false });
  });

  it('трата больше, чем в кошельке → спросить «уйти в минус?», а не запрещать', () => {
    const s = base();
    const d = withAmount(newDraft(s, { todayIso: '2026-11-30' }), 150_000);
    expect(checkDraft(s, d, '2026-11-30').warnNegative).toBe(true);
    expect(checkDraft(s, withType(s, withAmount(d, 50_000), 'income'), '2026-11-30').warnNegative).toBe(false);
  });

  it('правка операции: уменьшение суммы не пугает минусом', () => {
    let s = base();
    s = addTransaction(s, { id: 'big', type: 'expense', amount: M(150_000), accountId: 'wallet', categoryId: 'fun' }, at('2026-11-30')).state;
    const d = draftFromTx(s, s.transactions.find((t) => t.id === 'big'));
    expect(checkDraft(s, withAmount(d, 120_000), '2026-11-30').warnNegative).toBe(false);
    expect(checkDraft(s, withAmount(d, 200_000), '2026-11-30').warnNegative).toBe(true);
  });

  it('в журнал уходит id черновика (новая) или только изменяемые поля (правка)', () => {
    const s = base();
    const d = withAmount({ ...newDraft(s, { todayIso: '2026-11-30' }), note: '  кофе ' }, 25_000);
    expect(draftToInput(d)).toMatchObject({ id: d.id, type: 'expense', amount: M(25_000), note: 'кофе', categoryId: 'food' });
    const edit = draftFromTx(s, s.transactions[0]);
    expect(draftToInput(edit)).not.toHaveProperty('id');
    expect(draftToInput(edit)).not.toHaveProperty('type');
  });

  it('чипы даты', () => {
    expect(dateChoice('2026-11-30', '2026-11-30')).toBe('today');
    expect(dateChoice('2026-11-29', '2026-11-30')).toBe('yesterday');
    expect(dateChoice('2026-11-20', '2026-11-30')).toBe('other');
  });
});

describe('3.6 защита от двойного нажатия', () => {
  it('второе нажатие в течение 700 мс игнорируется', () => {
    let now = 0;
    const guard = createGuard(700, () => now);
    let calls = 0;
    const onSave = guard(() => calls++);
    onSave();
    now = 100;
    onSave();
    now = 800;
    onSave();
    expect(calls).toBe(2);
  });
});
