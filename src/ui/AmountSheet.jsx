import { useState } from 'react';
import { useStore } from '../store/hooks.js';
import { inputFromMinor, inputToMinor } from './amountInput.js';
import { AmountInput, QuickAmounts } from './AmountInput.jsx';
import { Sheet } from './Sheet.jsx';
import { useGuard, useMainButton } from './hooks.js';

/**
 * Одно окно «Сумма» на всё приложение (3.1): быстрая трата с другой суммой,
 * подтверждение платежа «списалось 55 000 вместо 50 000», пополнение цели и т. п.
 * Подставленная сумма выделена: первая цифра её заменяет.
 */
export function AmountSheet({ title, subtitle, initial = 0, confirmText, onConfirm, onClose, tone = 'expense', currency: currencyProp, children }) {
  const settings = useStore((s) => s.settings);
  const { lang } = settings;
  const currency = currencyProp || settings.currency;
  const [value, setValue] = useState(() => inputFromMinor(initial, currency));
  const minor = inputToMinor(value);
  const guard = useGuard();
  const submit = guard(() => {
    if (minor > 0) onConfirm(minor);
  });
  const native = useMainButton({ text: confirmText, onClick: submit, enabled: minor > 0 });

  return (
    <Sheet title={title} onClose={onClose}>
      {subtitle && <p className="sheet-sub">{subtitle}</p>}
      <AmountInput value={value} onChange={setValue} currency={currency} lang={lang} tone={tone} onEnter={submit} />
      <QuickAmounts value={value} onChange={setValue} currency={currency} lang={lang} />
      {children}
      {!native && (
        <button type="button" className="btn primary block" disabled={!(minor > 0)} onClick={submit}>
          {confirmText}
        </button>
      )}
    </Sheet>
  );
}
