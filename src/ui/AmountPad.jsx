import { useEffect } from 'react';
import { formatShort } from '../domain/money.js';
import { haptic } from '../telegram/tg.js';
import { addToInput, decimalSeparator, formatInput, hasCents, inputToMinor, pressKey, quickAmounts } from './amountInput.js';
import { useLongPress, useT } from './hooks.js';
import { hideKeyboard } from './keyboard.js';
import { Glyph } from './glyphs.jsx';

/**
 * Крупная сумма: «1 250 000 UZS». tone: expense | income | transfer — цвет.
 * Нажатие на неё убирает системную клавиатуру (если писали заметку) и возвращает цифровую.
 */
export function AmountDisplay({ value, currency, lang, tone = 'expense', sign = '' }) {
  const empty = inputToMinor(value) === 0 && value.frac == null;
  return (
    <div className={`amount-display ${tone}${value.fresh ? ' fresh' : ''}${empty ? ' empty' : ''}`} aria-live="polite" onClick={() => hideKeyboard()}>
      {sign && !empty && <span className="amount-sign">{sign}</span>}
      <span className="amount-value">{formatInput(value, lang)}</span>
      <span className="amount-cur">{currency}</span>
    </div>
  );
}

const KEY_MAP = { ',': 'sep', '.': 'sep', Backspace: 'back', Delete: 'clear' };

/**
 * onChange получает функцию-обновление (v) => новое значение: так быстрые нажатия подряд
 * не теряются, даже если экран ещё не успел перерисоваться.
 *
 * Своя цифровая клавиатура (3.1): 1–9, 0, «000» (или запятая для USD/RUB), ⌫ (долгое нажатие — очистить),
 * быстрые +10K / +50K / +100K. На компьютере работает и обычная клавиатура (цифры, Backspace, Enter).
 */
export function Keypad({ onChange, currency, lang, onEnter }) {
  const t = useT();
  const press = (key) => {
    haptic('light');
    onChange((v) => pressKey(v, key, currency));
  };
  const back = useLongPress({
    onPress: () => press('back'),
    onLongPress: () => {
      haptic('medium');
      onChange((v) => pressKey(v, 'clear', currency));
    },
  });

  useEffect(() => {
    const onKey = (e) => {
      if (e.target?.closest?.('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        onEnter?.();
        return;
      }
      const key = /^\d$/.test(e.key) ? e.key : KEY_MAP[e.key];
      if (!key) return;
      e.preventDefault();
      onChange((v) => pressKey(v, key, currency));
    };
    globalThis.addEventListener('keydown', onKey);
    return () => globalThis.removeEventListener('keydown', onKey);
  }, [currency, onChange, onEnter]);

  const extra = hasCents(currency) ? 'sep' : '000';
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', extra, '0'];
  const label = (k) => (k === 'sep' ? decimalSeparator(lang) : k);

  return (
    <div className="keypad-wrap">
      {/* Пока пишут текст, вместо цифр — эта кнопка: две клавиатуры сразу не помещаются. */}
      <button type="button" className="btn block to-amount" onClick={() => { haptic('light'); hideKeyboard(); }}>
        <Glyph name="keypad" /> {t('onb.enterAmount')}
      </button>
      <div className="quick-row">
        {quickAmounts(currency).map((q) => (
          <button
            key={q}
            type="button"
            className="chip"
            onClick={() => {
              haptic('light');
              onChange((v) => addToInput(v, q, currency));
            }}
          >
            +{formatShort(q, '', lang)}
          </button>
        ))}
      </div>
      <div className="keypad">
        {keys.map((k) => (
          <button key={k} type="button" className="key" onClick={() => press(k)}>
            {label(k)}
          </button>
        ))}
        <button type="button" className="key key-back" aria-label={t('amount.backspace')} {...back}>
          ⌫
        </button>
      </div>
    </div>
  );
}
