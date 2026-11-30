import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { errorText } from '../i18n/index.js';
import { haptic } from '../telegram/tg.js';
import { useStore } from '../store/hooks.js';
import { useGuard } from './hooks.js';

const ToastContext = createContext(null);

/**
 * Плашка внизу экрана: «Записано · Отменить», «Удалено · Отменить» (5 секунд), ошибки.
 * Одна за раз — новая заменяет старую.
 */
export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  const lang = useStore((s) => s.settings.lang);
  const guard = useGuard();

  const hide = useCallback(() => setToast(null), []);
  const show = useCallback(
    ({ text, action = null, kind = 'info', duration }) => {
      clearTimeout(timer.current);
      setToast({ id: Math.random(), text, action, kind });
      timer.current = setTimeout(hide, duration ?? (action ? 5000 : 2500));
    },
    [hide],
  );
  const error = useCallback(
    (err) => {
      haptic('error');
      show({ text: typeof err === 'string' ? err : errorText(err, lang), kind: 'error', duration: 3500 });
    },
    [lang, show],
  );
  useEffect(() => () => clearTimeout(timer.current), []);

  const api = useMemo(() => ({ show, error, hide }), [show, error, hide]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-host" aria-live="polite">
        {toast && (
          <div key={toast.id} className={`toast ${toast.kind}`} role="status">
            <span className="toast-text">{toast.text}</span>
            {toast.action && (
              <button
                type="button"
                className="toast-action"
                onClick={guard(() => {
                  hide();
                  toast.action.onClick();
                })}
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
