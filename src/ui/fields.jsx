import { useState } from 'react';
import { useStore } from '../store/hooks.js';
import { formatMoney } from '../domain/money.js';
import { AmountSheet } from './AmountSheet.jsx';
import { Sheet } from './Sheet.jsx';
import { useT } from './hooks.js';
import { Glyph } from './glyphs.jsx';
import { dateLocale } from './txView.js';

/**
 * Поле «Сумма»: показывает введённое или подсказку, тап — окно с клавиатурой (3.1).
 * Пусто = «не указано» (null), никаких значений по умолчанию (4.9).
 */
export function AmountField({ label, value, onChange, currency: currencyProp, hint, tone = 'income', optional = false }) {
  const t = useT();
  const settings = useStore((s) => s.settings);
  const currency = currencyProp || settings.currency;
  const [open, setOpen] = useState(false);
  const has = value != null;
  return (
    <div className="field">
      {label && <div className="field-label">{label}{optional && <span className="field-opt"> · {t('onb.optional')}</span>}</div>}
      <div className="field-row">
        <button type="button" className={`field-btn${has ? '' : ' empty'}`} onClick={() => setOpen(true)}>
          {has ? formatMoney(value, currency, settings.lang) : t('onb.enterAmount')}
        </button>
        {has && (
          <button type="button" className="field-clear" aria-label={t('onb.clear')} onClick={() => onChange(null)}>
            <Glyph name="close" />
          </button>
        )}
      </div>
      {hint && <div className="field-hint">{hint}</div>}
      {open && (
        <AmountSheet
          title={label}
          initial={value || 0}
          tone={tone}
          currency={currency}
          confirmText={t('common.done')}
          onConfirm={(minor) => {
            onChange(minor);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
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
