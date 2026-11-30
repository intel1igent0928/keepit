import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBack } from './hooks.js';

/**
 * Лист снизу экрана. Показывается, пока смонтирован (родитель решает: {open && <Sheet/>}),
 * поэтому каждый раз открывается с чистым состоянием.
 * Закрывается: фон, Telegram «Назад», Escape.
 *
 * Пока лист открыт, экран под ним неактивен (inert) и фокус внутри листа: иначе Enter
 * «нажимал» кнопку под листом (быстрая трата записывалась второй раз).
 */
export function Sheet({ title, onClose, children, label }) {
  const ref = useRef(null);
  useBack(onClose);
  useEffect(() => {
    const root = document.getElementById('root');
    const previous = document.activeElement;
    document.body.classList.add('no-scroll');
    if (root) root.inert = true;
    ref.current?.focus({ preventScroll: true });
    return () => {
      document.body.classList.remove('no-scroll');
      if (root) root.inert = false;
      previous?.blur?.();
    };
  }, []);

  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        className="sheet"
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
