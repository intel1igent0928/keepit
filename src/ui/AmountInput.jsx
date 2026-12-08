import { useLayoutEffect, useRef } from 'react';
import { formatShort } from '../domain/money.js';
import { haptic } from '../telegram/tg.js';
import {
  addThousand, addToInput, caretAt, editAmount, formatInput, hasCents, isEmptyInput, quickAmounts, significant,
} from './amountInput.js';
import { useT } from './hooks.js';
import { hasTouchKeyboard } from './keyboard.js';

/**
 * Сумму набирают обычной клавиатурой телефона (цифровой): нажал на сумму — клавиатура вышла.
 * Пробелы между тысячами ставим сами и следим, чтобы курсор оставался на своём месте.
 * Подставленная сумма (план, шаблон) при нажатии выделяется целиком: первая цифра её заменяет.
 */
export function useAmountInput({ value, onChange, currency, lang, onEnter }) {
  const t = useT();
  const ref = useRef(null);
  const caret = useRef(null);
  const text = isEmptyInput(value) ? '' : formatInput(value, lang);

  useLayoutEffect(() => {
    const el = ref.current;
    if (caret.current == null || !el) return;
    const pos = caretAt(text, caret.current);
    caret.current = null;
    if (document.activeElement === el) el.setSelectionRange(pos, pos);
  });

  return {
    text,
    inputProps: {
      ref,
      type: 'text',
      inputMode: hasCents(currency) ? 'decimal' : 'numeric',
      enterKeyHint: 'done',
      autoComplete: 'off',
      value: text,
      placeholder: '0',
      'aria-label': t('amount.label'),
      onChange: (e) => {
        const el = e.target;
        const res = editAmount({
          before: value,
          beforeText: text,
          text: el.value,
          caret: el.selectionStart ?? el.value.length,
          inputType: e.nativeEvent.inputType,
          currency,
          lang,
        });
        caret.current = res.caret;
        onChange(res.value);
      },
      onFocus: (e) => {
        const el = e.target;
        // iPhone ставит курсор уже после focus — выделяем чуть позже.
        if (value.fresh) setTimeout(() => document.activeElement === el && el.setSelectionRange(0, el.value.length), 30);
      },
      // На компьютере Enter сохраняет; на телефоне «Готово» только убирает клавиатуру.
      onKeyDown: (e) => {
        if (e.key === 'Enter' && onEnter && !hasTouchKeyboard()) onEnter();
      },
    },
  };
}

/** Крупная сумма: «− 1 250 000 UZS». tone: expense | income | transfer — цвет. Нажимается целиком. */
export function AmountInput({ value, onChange, currency, lang, tone = 'expense', sign = '', readOnly = false, onEnter }) {
  const { text, inputProps } = useAmountInput({ value, onChange, currency, lang, onEnter });
  const long = significant(text).length > 8;
  return (
    <label className={`amount-display ${tone}${text ? '' : ' empty'}${long ? ' long' : ''}${readOnly ? ' locked' : ''}`}>
      {sign && text && <span className="amount-sign">{sign}</span>}
      {/* Невидимая копия текста задаёт ширину поля: сумма всегда по центру вместе с валютой. */}
      <span className="amount-box">
        <span className="amount-value amount-mirror" aria-hidden="true">{text || '0'}</span>
        <input {...inputProps} className="amount-value amount-input" size={1} readOnly={readOnly} data-autofocus={readOnly ? undefined : ''} />
      </span>
      <span className="amount-cur">{currency}</span>
    </label>
  );
}

/** Быстрые кнопки под суммой: «000» и «+10K / +50K / +100K». Клавиатуру не убирают. */
export function QuickAmounts({ value, onChange, currency, lang }) {
  const keepFocus = (e) => e.preventDefault();
  const press = (next) => {
    haptic('light');
    onChange(next);
  };
  return (
    <div className="quick-row">
      {!hasCents(currency) && (
        <button type="button" className="chip" onMouseDown={keepFocus} onClick={() => press(addThousand(value))}>
          000
        </button>
      )}
      {quickAmounts(currency).map((q) => (
        <button key={q} type="button" className="chip" onMouseDown={keepFocus} onClick={() => press(addToInput(value, q, currency))}>
          +{formatShort(q, '', lang)}
        </button>
      ))}
    </div>
  );
}
