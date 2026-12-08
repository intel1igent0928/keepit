import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBack } from './hooks.js';
import { hideKeyboard, isTextField } from './keyboard.js';

/** Сколько листов открыто сейчас (лист «Сумма» может лежать поверх формы). */
let openSheets = 0;

const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Плавное закрытие при любом способе (кнопка, «Назад», сохранение): когда React убирает лист,
 * на его месте на 0,26 с остаётся копия, которая уезжает вниз. Копия не нажимается.
 *
 * Копию показываем, только если лист ДЕЙСТВИТЕЛЬНО исчез со страницы. React в разработке
 * (StrictMode) нарочно «снимает и ставит» компонент ещё раз при открытии — раньше на это
 * играла анимация закрытия, и лист выглядел так: появился → уехал → появился снова.
 */
function playExit(backdrop, sheet) {
  if (!backdrop || reduced()) return;
  // Копию и её положение снимаем сейчас, пока лист ещё на странице.
  const ghost = backdrop.cloneNode(true);
  ghost.classList.add('closing');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.removeAttribute('role');
  const ghostSheet = ghost.querySelector('.sheet');
  const scrollTop = sheet?.scrollTop || 0;
  ghostSheet?.style.setProperty('--drag', sheet?.style.transform || 'none');
  // Решаем сразу после того, как React закончит удаление, но ДО отрисовки кадра (микрозадача):
  // так нет кадра «без листа и без затемнения» — раньше из-за него всё мигало при закрытии.
  // Лист остался на странице (мнимое снятие в StrictMode) — ничего не показываем.
  queueMicrotask(() => {
    if (backdrop.isConnected) return;
    document.body.appendChild(ghost);
    if (ghostSheet) ghostSheet.scrollTop = scrollTop;
    setTimeout(() => ghost.remove(), 260);
  });
}

/** Прокрутку страницы возвращаем, когда лист уже уехал, — иначе страница «дёргается» под ним. */
let unlockTimer = 0;
const lockScroll = () => {
  clearTimeout(unlockTimer);
  document.body.classList.add('no-scroll');
};
const unlockScrollLater = () => {
  clearTimeout(unlockTimer);
  unlockTimer = setTimeout(() => {
    if (openSheets === 0) document.body.classList.remove('no-scroll');
  }, 280);
};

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
 * Если открыта клавиатура, первое нажатие на фон убирает только её — введённое не пропадает.
 *
 * Пока открыт хоть один лист, экран под ними неактивен (inert) и фокус внутри листа: иначе Enter
 * «нажимал» кнопку под листом (быстрая трата записывалась второй раз).
 */
export function Sheet({ title, onClose, children, label, className = '' }) {
  const ref = useRef(null);
  const backdropRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const wasTyping = useRef(false);
  const dragHandlers = useDragToClose(ref, () => closeRef.current?.());
  useBack(onClose);

  // useLayoutEffect, а не useEffect: уборка выполняется в том же кадре, что и удаление листа,
  // до отрисовки — копия для анимации закрытия встаёт без «пустого» кадра (иначе мигало).
  useLayoutEffect(() => {
    const root = document.getElementById('root');
    const previous = document.activeElement;
    const backdrop = backdropRef.current;
    const sheet = ref.current;
    openSheets += 1;
    lockScroll();
    if (root) root.inert = true;
    sheet?.focus({ preventScroll: true });
    return () => {
      playExit(backdrop, sheet);
      openSheets -= 1;
      if (openSheets === 0) {
        unlockScrollLater();
        if (root) root.inert = false;
        previous?.blur?.();
      } else if (previous && document.body.contains(previous)) {
        // Текстовому полю курсор не возвращаем: снова выскочила бы системная клавиатура.
        const target = isTextField(previous) ? previous.closest('.sheet') : previous;
        target?.focus({ preventScroll: true });
      }
    };
  }, []);

  return createPortal(
    <div
      ref={backdropRef}
      className="sheet-backdrop"
      onPointerDown={() => { wasTyping.current = isTextField(document.activeElement); }}
      onClick={() => {
        if (wasTyping.current) {
          wasTyping.current = false;
          hideKeyboard();
        } else onClose?.();
      }}
    >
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
