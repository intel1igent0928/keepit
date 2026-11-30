import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBack } from './hooks.js';

/** Сколько листов открыто сейчас (лист «Сумма» может лежать поверх формы). */
let openSheets = 0;

const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Плавное закрытие при любом способе (кнопка, «Назад», сохранение): когда React убирает лист,
 * на его месте на 0,24 с остаётся копия, которая уезжает вниз. Копия не нажимается.
 */
function playExit(backdrop, sheet) {
  if (!backdrop || reduced()) return;
  const ghost = backdrop.cloneNode(true);
  ghost.classList.add('closing');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.removeAttribute('role');
  const ghostSheet = ghost.querySelector('.sheet');
  if (ghostSheet && sheet) {
    ghostSheet.scrollTop = sheet.scrollTop;
    ghostSheet.style.setProperty('--drag', sheet.style.transform || 'none');
  }
  document.body.appendChild(ghost);
  setTimeout(() => ghost.remove(), 260);
}

/** Смахнуть лист вниз за «ручку»: дальше 110 px или быстрый жест — закрыть. */
function useDragToClose(sheetRef, onClose) {
  const drag = useRef(null);
  return {
    onPointerDown(e) {
      drag.current = { y: e.clientY, t: performance.now(), dy: 0 };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      sheetRef.current?.classList.add('dragging');
    },
    onPointerMove(e) {
      if (!drag.current) return;
      const dy = Math.max(0, e.clientY - drag.current.y);
      drag.current.dy = dy;
      if (sheetRef.current) sheetRef.current.style.transform = `translateY(${dy}px)`;
    },
    onPointerUp() {
      const d = drag.current;
      drag.current = null;
      const sheet = sheetRef.current;
      if (!d || !sheet) return;
      sheet.classList.remove('dragging');
      const speed = d.dy / Math.max(1, performance.now() - d.t);
      if (d.dy > 110 || (d.dy > 30 && speed > 0.6)) {
        onClose();
      } else {
        sheet.style.transition = 'transform 0.35s cubic-bezier(0.32, 0.72, 0, 1)';
        sheet.style.transform = '';
        setTimeout(() => { if (sheet) sheet.style.transition = ''; }, 360);
      }
    },
    onPointerCancel() {
      drag.current = null;
      if (sheetRef.current) {
        sheetRef.current.classList.remove('dragging');
        sheetRef.current.style.transform = '';
      }
    },
  };
}

/**
 * Лист снизу экрана. Показывается, пока смонтирован (родитель решает: {open && <Sheet/>}),
 * поэтому каждый раз открывается с чистым состоянием.
 * Закрывается: фон, смахивание вниз, Telegram «Назад», Escape.
 *
 * Пока открыт хоть один лист, экран под ними неактивен (inert) и фокус внутри листа: иначе Enter
 * «нажимал» кнопку под листом (быстрая трата записывалась второй раз).
 */
export function Sheet({ title, onClose, children, label, className = '' }) {
  const ref = useRef(null);
  const backdropRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const dragHandlers = useDragToClose(ref, () => closeRef.current?.());
  useBack(onClose);

  useEffect(() => {
    const root = document.getElementById('root');
    const previous = document.activeElement;
    const backdrop = backdropRef.current;
    const sheet = ref.current;
    openSheets += 1;
    document.body.classList.add('no-scroll');
    if (root) root.inert = true;
    sheet?.focus({ preventScroll: true });
    return () => {
      playExit(backdrop, sheet);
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
    <div ref={backdropRef} className="sheet-backdrop" onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        className={`sheet ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={label || title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-grip" {...dragHandlers}>
          <div className="sheet-handle" aria-hidden="true" />
        </div>
        {title && <div className="sheet-title">{title}</div>}
        {children}
      </div>
    </div>,
    document.body,
  );
}
