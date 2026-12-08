import { describe, expect, it } from 'vitest';
import {
  EMPTY, addThousand, addToInput, caretAt, editAmount, formatInput, inputFromMinor, inputToMinor, parseAmountText, quickAmounts,
} from './amountInput.js';
import { checkDraft, dateChoice, draftFromTx, draftToInput, flipTransfer, newDraft, withType } from './draft.js';
import { createGuard } from './guard.js';
import { addTransaction } from '../domain/ledger.js';
import { at, M, makeState } from '../domain/testkit.js';

/** Как на телефоне: знаки по одному в конец поля; '⌫' — стереть. */
function type(keys, currency = 'UZS', lang = 'ru', start = EMPTY) {
  return [...keys].reduce((before, k) => {
    const beforeText = before.int === '' && before.frac == null ? '' : formatInput(before, lang);
    const text = k === '⌫' ? beforeText.slice(0, -1) : beforeText + k;
    const inputType = k === '⌫' ? 'deleteContentBackward' : 'insertText';
    return editAmount({ before, beforeText, text, caret: text.length, inputType, currency, lang }).value;
  }, start);
}
const plain = (text) => text.replace(/\s/g, ' '); // ru-RU разделяет разряды узким неразрывным пробелом

describe('3.1 сумма с обычной клавиатуры', () => {
  it('цифры и пробелы между разрядами', () => {
    const s = type('1250000');
    expect(inputToMinor(s)).toBe(M(1_250_000));
    expect(plain(formatInput(s, 'ru'))).toBe('1 250 000');
    expect(formatInput(type('1250000', 'UZS', 'en'), 'en')).toBe('1,250,000');
  });

  it('ведущие нули убираются, буквы не набираются, не больше 12 цифр', () => {
    expect(type('005').int).toBe('5');
    expect(type('1а2б').int).toBe('12');
    expect(type('9'.repeat(15)).int).toHaveLength(12);
  });

  it('копейки — только для USD/RUB, максимум 2 знака; годится и точка, и запятая', () => {
    expect(type('1,5', 'UZS')).toMatchObject({ int: '15', frac: null });
    for (const lang of ['ru', 'en', 'uz']) {
      for (const key of ['.', ',']) {
        const usd = type(`1234${key}507`, 'USD', lang);
        expect(usd).toMatchObject({ int: '1234', frac: '50' });
        expect(inputToMinor(usd)).toBe(123450);
      }
    }
    expect(inputToMinor(type(',5', 'USD'))).toBe(50); // «,5» = 0,50
  });

  it('⌫ стирает по одной цифре до пустого поля, в любом языке', () => {
    for (const lang of ['ru', 'en']) {
      expect(type('1234⌫', 'UZS', lang).int).toBe('123');
      expect(type('1234⌫⌫⌫⌫', 'UZS', lang)).toEqual(EMPTY);
    }
    expect(type('1,5⌫⌫', 'USD')).toMatchObject({ int: '1', frac: null });
  });

  it('правка в середине: курсор остаётся на месте, ⌫ через пробел стирает цифру', () => {
    const before = type('1250000', 'UZS', 'en'); // 1,250,000
    const edit = (text, caret, inputType) => {
      const r = editAmount({ before, beforeText: '1,250,000', text, caret, inputType, currency: 'UZS', lang: 'en' });
      const shown = formatInput(r.value, 'en');
      return `${shown.slice(0, caretAt(shown, r.caret))}|${shown.slice(caretAt(shown, r.caret))}`;
    };
    expect(edit('1,2950,000', 4, 'insertText')).toBe('12,9|50,000');
    expect(edit('1,250000', 5, 'deleteContentBackward')).toBe('125|,000'); // стёрли запятую → ушёл «0» перед ней
  });

  it('вставка из буфера: «50 000.00» — это пятьдесят тысяч, а не пять миллионов', () => {
    const paste = (text, currency = 'UZS', lang = 'ru') => inputToMinor(parseAmountText(text, currency, lang, { paste: true }));
    expect(paste('50 000.00 сум')).toBe(M(50_000));
    expect(paste('1.250.000')).toBe(M(1_250_000));
    expect(paste('$1,250.50', 'USD', 'en')).toBe(125050);
  });

  it('подставленная сумма (план/шаблон): выделена, +10K её заменяет', () => {
    const planned = inputFromMinor(M(50_000), 'UZS');
    expect(planned.fresh).toBe(true);
    expect(inputToMinor(type('⌫', 'UZS', 'ru', planned))).toBe(M(5_000));
    expect(inputToMinor(addToInput(planned, M(10_000)))).toBe(M(10_000));
  });

  it('«000» дописывает тысячи, на пустом поле ничего не делает', () => {
    expect(inputToMinor(addThousand(type('25')))).toBe(M(25_000));
    expect(addThousand(EMPTY)).toBe(EMPTY);
  });

  it('быстрые +10K / +50K / +100K прибавляют к набранному', () => {
    const [ten, fifty] = quickAmounts('UZS');
    let s = type('5000');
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
