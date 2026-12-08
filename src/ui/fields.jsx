import { useState } from 'react';
import { useStore } from '../store/hooks.js';
import { inputFromMinor, inputToMinor } from './amountInput.js';
import { useAmountInput } from './AmountInput.jsx';
import { Sheet } from './Sheet.jsx';
import { useT } from './hooks.js';
import { Glyph } from './glyphs.jsx';
import { dateLocale } from './txView.js';

/**
 * Поле «Сумма»: нажал — вышла цифровая клавиатура телефона, печатаешь прямо в поле.
 * Пусто = «не указано» (null), никаких значений по умолчанию (4.9).
 */
export function AmountField({ label, value, onChange, currency: currencyProp, hint, optional = false }) {
  const t = useT();
  const settings = useStore((s) => s.settings);
  const currency = currencyProp || settings.currency;
  // Своё состояние нужно для недописанного («12,»); если сумму поменяли снаружи — показываем новую.
  const [typed, setTyped] = useState(() => inputFromMinor(value || 0, currency));
  const shown = inputToMinor(typed) === (value || 0) ? typed : inputFromMinor(value || 0, currency);
  const { text, inputProps } = useAmountInput({
    value: shown,
    currency,
    lang: settings.lang,
    onChange: (next) => {
      setTyped(next);
      onChange(inputToMinor(next) || null);
    },
  });
  return (
    <div className="field">
      {label && <div className="field-label">{label}{optional && <span className="field-opt"> · {t('onb.optional')}</span>}</div>}
      <div className="field-row">
        <label className="money-field">
          <input {...inputProps} aria-label={label || t('amount.label')} />
          <span className="money-cur">{currency}</span>
        </label>
        {text && (
          <button type="button" className="field-clear" aria-label={t('onb.clear')} onClick={() => { setTyped(inputFromMinor(0, currency)); onChange(null); }}>
            <Glyph name="close" />
          </button>
        )}
      </div>
      {hint && <div className="field-hint">{hint}</div>}
    </div>
  );
}

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

/** Поле «День месяца»: сетка 1–31. 31 = последний день месяца (в ноябре — 30-е). */
export function DayField({ label, value, onChange }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="field">
      {label && <div className="field-label">{label}</div>}
      <button type="button" className={`field-btn${value ? '' : ' empty'}`} onClick={() => setOpen(true)}>
        {value ? t('onb.dayN', { n: value }) : t('onb.chooseDay')}
      </button>
      {open && (
        <Sheet title={label || t('onb.chooseDay')} onClose={() => setOpen(false)}>
          <div className="day-grid">
            {DAYS.map((d) => (
              <button
                key={d}
                type="button"
                className={`day${value === d ? ' active' : ''}`}
                onClick={() => {
                  onChange(d);
                  setOpen(false);
                }}
              >
                {d}
              </button>
            ))}
          </div>
          <p className="sheet-sub">{t('onb.day31')}</p>
        </Sheet>
      )}
    </div>
  );
}

/** Чипы выбора одного варианта. */
export function Choice({ options, value, onChange, wrap = true }) {
  return (
    <div className={`chips${wrap ? '' : ' nowrap'}`} role="radiogroup">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={`chip${value === o.value ? ' active' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** «15 марта 2027» — дата целиком, для полей ввода. */
export function longDate(iso, lang) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat(dateLocale(lang), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(y, m - 1, d));
}

/**
 * Поле даты в стиле остальных полей. Настоящий <input type="date"> лежит прозрачным поверх:
 * тап открывает системный календарь, а мы показываем «Выбрать дату» или «15 марта 2027».
 * Голое поле даты на iPhone в Telegram без значения сжимается и съезжает, подсказку не показывает.
 */
export function DateInput({ value, onChange, min, max, placeholder, clearable = true, className = '' }) {
  const lang = useStore((s) => s.settings.lang);
  const t = useT();
  const text = value ? longDate(value, lang) : placeholder || t('common.pickDate');
  return (
    <div className={`date-input${value ? ' filled' : ''}${className ? ` ${className}` : ''}`}>
      <Glyph name="calendar" />
      <span className="date-input-text">{text}</span>
      <input
        type="date"
        min={min}
        max={max}
        value={value || ''}
        aria-label={text}
        onChange={(e) => onChange(e.target.value || null)}
      />
      {clearable && value && (
        <button type="button" className="date-input-clear" aria-label={t('common.clear')} onClick={() => onChange(null)}>
          <Glyph name="close" />
        </button>
      )}
    </div>
  );
}
