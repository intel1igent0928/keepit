import { CURRENCIES } from '../domain/money.js';
import { LANGS } from '../i18n/index.js';
import { Glyph, IconTile } from './glyphs.jsx';
import { Sheet } from './Sheet.jsx';

/** Варианты языка и валюты — одни и те же на старте и в настройках. */
export const langOptions = LANGS.map((l) => ({ value: l.code, label: l.label, mark: l.code.toUpperCase() }));
export const currencyOptions = (t) => Object.keys(CURRENCIES).map((c) => ({ value: c, label: t(`settings.cur.${c}`), mark: c }));

/** Строка настройки: иконка, название, пояснение; справа — значение со стрелкой. */
export function Row({ icon, tone, title, sub, value, danger, onClick }) {
  return (
    <button type="button" className={`tx-row set-row${danger ? ' danger' : ''}`} onClick={onClick}>
      <IconTile icon={icon} tone={tone} />
      <span className="tx-main">
        <span className="tx-title">{title}</span>
        {sub && <span className="tx-sub wrap">{sub}</span>}
      </span>
      {value && <span className="set-value">{value}</span>}
      <span className="chevron">›</span>
    </button>
  );
}

/** Выбор одного значения в листе снизу; у выбранного — галочка. */
export function PickSheet({ title, hint, value, options, onPick, onClose }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="action-list" role="radiogroup" aria-label={title}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            className={`action-item pick${o.value === value ? ' active' : ''}`}
            onClick={() => { onClose(); onPick(o.value); }}
          >
            <span className="pick-mark">{o.mark}</span>
            <span className="pick-label">{o.label}</span>
            {o.value === value && <Glyph name="check" className="pick-check" strokeWidth={2.4} />}
          </button>
        ))}
      </div>
      {hint && <div className="field-hint">{hint}</div>}
    </Sheet>
  );
}
