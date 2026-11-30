import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBack } from './hooks.js';

/** Сколько листов открыто сейчас (лист «Сумма» может лежать поверх формы). */
let openSheets = 0;

/**
 * Лист снизу экрана. Показывается, пока смонтирован (родитель решает: {open && <Sheet/>}),
 * поэтому каждый раз открывается с чистым состоянием.
 * Закрывается: фон, Telegram «Назад», Escape.
 *
 * Пока открыт хоть один лист, экран под ними неактивен (inert) и фокус внутри листа: иначе Enter
 * «нажимал» кнопку под листом (быстрая трата записывалась второй раз).
 */
export function Sheet({ title, onClose, children, label, className = '' }) {
  const ref = useRef(null);
  useBack(onClose);
  useEffect(() => {
    const root = document.getElementById('root');
    const previous = document.activeElement;
    openSheets += 1;
    document.body.classList.add('no-scroll');
    if (root) root.inert = true;
    ref.current?.focus({ preventScroll: true });
    return () => {
      openSheets -= 1;
      if (openSheets === 0) {
        document.body.classList.remove('no-scroll');
        if (root) root.inert = false;
        previous?.blur?.();
      } else if (previous && document.body.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        className={`sheet ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={label || title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-handle" aria-hidden="true" />
        {title && <div className="sheet-title">{title}</div>}
        {children}
      </div>
    </div>,
    document.body,
  );
}
