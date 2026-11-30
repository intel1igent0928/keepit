import { useState } from 'react';
import { useStore } from '../store/hooks.js';
import { categoriesFor } from '../domain/categories.js';
import { categoryName } from '../i18n/index.js';
import { uid } from '../domain/ids.js';
import { Sheet } from './Sheet.jsx';
import { AmountField, Choice, DayField } from './fields.jsx';
import { useGuard, useMainButton, useT } from './hooks.js';
import { Glyph, categoryIcon } from './glyphs.jsx';

/**
 * Универсальная форма в листе (планы, цели, долги, события).
 * fields: [{ key, type: text|amount|day|date|choice|toggle|category|installments, label, hint, options, show(values) }]
 * Проверку делает сама логика (domain): если она вернула ошибку, лист остаётся открытым.
 */
export function FormSheet({ title, fields, initial, onSubmit, onDelete, submitText, onClose, children }) {
  const t = useT();
  const guard = useGuard();
  const [values, setValues] = useState(initial);
  const set = (key, value) => setValues((v) => ({ ...v, [key]: value }));
  const submit = guard(() => onSubmit(values));
  const text = submitText || t('common.save');
  const native = useMainButton({ text, onClick: submit });

  return (
    <Sheet title={title} onClose={onClose} className="form-sheet">
      {fields.filter((f) => !f.show || f.show(values)).map((f) => (
        <FormField key={f.key} field={f} value={values[f.key]} onChange={(v) => set(f.key, v)} />
      ))}
      {children?.(values, setValues)}
      {onDelete && (
        <div className="sheet-actions">
          <button type="button" className="btn ghost danger" onClick={guard(onDelete)}>
            <Glyph name="trash" /> {t('common.delete')}
          </button>
        </div>
      )}
      {!native && (
        <button type="button" className="btn primary block" onClick={submit}>
          {text}
        </button>
      )}
    </Sheet>
  );
}

function FormField({ field: f, value, onChange }) {
  const t = useT();
  const state = useStore((s) => s);
  const { lang } = state.settings;
  switch (f.type) {
    case 'amount':
      return <AmountField label={f.label} value={value ?? null} onChange={onChange} hint={f.hint} optional={f.optional} tone={f.tone} />;
    case 'day':
      return <DayField label={f.label} value={value} onChange={onChange} />;
    case 'toggle':
      return (
        <label className="toggle-row">
          <span>
            {f.label}
            {f.hint && <span className="field-hint">{f.hint}</span>}
          </span>
          <input type="checkbox" className="switch" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
        </label>
      );
    case 'choice':
      return (
        <div className="field">
          <div className="field-label">{f.label}</div>
          <Choice value={value} onChange={onChange} options={f.options} />
          {f.hint && <div className="field-hint">{f.hint}</div>}
        </div>
      );
    case 'category':
      return (
        <div className="field">
          <div className="field-label">{f.label}</div>
          <div className="chips">
            {categoriesFor(state, f.kind || 'expense').map((c) => (
              <button key={c.id} type="button" className={`chip${value === c.id ? ' active' : ''}`} onClick={() => onChange(c.id)}>
                <Glyph name={categoryIcon(c)} /> {categoryName(c, lang)}
              </button>
            ))}
          </div>
        </div>
      );
    case 'date':
      return (
        <div className="field">
          <div className="field-label">
            {f.label}
            {f.optional && <span className="field-opt"> · {t('onb.optional')}</span>}
          </div>
          <input className="note-input" type="date" min={f.min} max={f.max} value={value || ''} onChange={(e) => onChange(e.target.value || null)} />
          {f.hint && <div className="field-hint">{f.hint}</div>}
        </div>
      );
    case 'installments':
      return <Installments label={f.label} value={value || []} onChange={onChange} />;
    default:
      return (
        <div className="field">
          <div className="field-label">
            {f.label}
            {f.optional && <span className="field-opt"> · {t('onb.optional')}</span>}
          </div>
          <input className="note-input" type="text" maxLength={f.maxLength || 60} placeholder={f.placeholder} value={value || ''} onChange={(e) => onChange(e.target.value)} />
          {f.hint && <div className="field-hint">{f.hint}</div>}
        </div>
      );
  }
}

/** Взносы контракта / рассрочки: сумма + дата, можно добавлять и удалять. */
function Installments({ label, value, onChange }) {
  const t = useT();
  const update = (id, patch) => onChange(value.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  return (
    <div className="field">
      <div className="field-label">{label}</div>
      {value.map((inst, i) => (
        <div key={inst.id} className="inst-row">
          <span className="inst-n">{i + 1}</span>
          <AmountField value={inst.amount} tone="expense" onChange={(amount) => update(inst.id, { amount })} />
          <input className="note-input inst-date" type="date" value={inst.dueDate || ''} onChange={(e) => update(inst.id, { dueDate: e.target.value || null })} aria-label={t('plans.dueDate')} />
          <button type="button" className="field-clear" aria-label={t('common.delete')} onClick={() => onChange(value.filter((x) => x.id !== inst.id))}>
            <Glyph name="close" />
          </button>
        </div>
      ))}
      <button type="button" className="chip" onClick={() => onChange([...value, { id: uid(), amount: null, dueDate: null }])}>
        <Glyph name="plus" /> {t('plans.addInstallment')}
      </button>
    </div>
  );
}
