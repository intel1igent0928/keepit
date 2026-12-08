import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { haptic } from '../telegram/tg.js';
import { useBack, useT } from './hooks.js';
import { hasTouchKeyboard, hideKeyboard, isTextField } from './keyboard.js';
import { dragResult } from './sheetDrag.js';
import { Glyph } from './glyphs.jsx';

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

const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const play = (el, frames, duration = 320) => {
  if (!reduced()) el.animate?.(frames, { duration, easing: EASE });
};

/**
 * Жесты листа: потянуть вверх — на весь экран, вниз — свернуть или закрыть, нажать на ручку — развернуть/свернуть.
 * Тянуть можно за шапку, а пальцем — и за само содержимое, если оно прокручено до самого верха.
 *
 * Анимации — через element.animate, а не классами: раньше на время касания класс выключал анимацию
 * появления, а когда палец отпускали, она запускалась с начала — лист «закрывался и открывался».
 */
function createDrag(sheet, close) {
  let from = null;
  const isExpanded = () => sheet.hasAttribute('data-expanded');
  // Короткому листу (пара кнопок) разворачиваться незачем.
  const canExpand = () => sheet.scrollHeight > window.innerHeight * 0.45;

  const setExpanded = (on) => {
    const start = sheet.getBoundingClientRect();
    sheet.style.height = '';
    sheet.style.maxHeight = '';
    sheet.style.transform = '';
    sheet.toggleAttribute('data-expanded', on);
    const end = sheet.offsetHeight;
    const shift = Math.max(0, start.bottom - sheet.getBoundingClientRect().bottom);
    play(sheet, [
      { height: `${start.height}px`, maxHeight: 'none', transform: `translateY(${shift}px)` },
      { height: `${end}px`, maxHeight: 'none', transform: 'none' },
    ]);
  };
  const settle = () => {
    const { transform, height } = sheet.style;
    const now = sheet.offsetHeight;
    sheet.style.transform = '';
    sheet.style.height = '';
    sheet.style.maxHeight = '';
    if (transform) play(sheet, [{ transform }, { transform: 'none' }]);
    else if (height) play(sheet, [{ height: `${now}px`, maxHeight: 'none' }, { height: `${sheet.offsetHeight}px`, maxHeight: 'none' }]);
  };

  return {
    canExpand,
    start(y) {
      from = { y, dy: 0, t: performance.now(), lastY: y, lastT: performance.now(), speed: 0, height: sheet.offsetHeight, expanded: isExpanded(), expandable: canExpand() };
    },
    move(y) {
      if (!from) return;
      const now = performance.now();
      if (now > from.lastT) from.speed = (y - from.lastY) / (now - from.lastT);
      from.lastY = y;
      from.lastT = now;
      from.dy = y - from.y;
      if (from.dy >= 0) {
        sheet.style.height = '';
        sheet.style.maxHeight = '';
        sheet.style.transform = from.dy ? `translateY(${from.dy}px)` : '';
      } else {
        sheet.style.transform = '';
        if (from.expandable && !from.expanded) {
          sheet.style.maxHeight = 'none';
          sheet.style.height = `${Math.min(window.innerHeight - 10, from.height - from.dy)}px`;
        }
      }
    },
    end() {
      const d = from;
      from = null;
      if (!d) return;
      const now = performance.now();
      const speed = now - d.lastT > 80 ? 0 : d.speed; // задержал палец перед тем как отпустить — не «бросок»
      const result = dragResult({ ...d, speed, ms: now - d.t });
      if (Math.abs(d.dy) < 6 && hideKeyboard()) return settle(); // печатал — нажатие на шапку сначала убирает клавиатуру
      if (result === 'expand' || result === 'collapse') {
        haptic('light');
        return setExpanded(result === 'expand');
      }
      if (result === 'close') {
        close();
        // Лист не закрыли (экран решил иначе) — вернуть на место.
        return setTimeout(() => sheet.isConnected && settle(), 60);
      }
      return settle();
    },
    cancel() {
      if (from) settle();
      from = null;
    },
  };
}

/** Тянуть лист за содержимое. Решаем по первому движению: вбок или внутри прокрутки — не мешаем. */
function listenContentDrag(sheet, drag) {
  let touch = null;
  const onStart = (e) => {
    const skip = e.touches.length > 1 || e.target.closest('.sheet-head, input, textarea, select');
    touch = skip ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY, active: false, top: sheet.scrollTop <= 0 };
  };
  const onMove = (e) => {
    if (!touch) return;
    const { clientX: x, clientY: y } = e.touches[0];
    if (!touch.active) {
      const dx = x - touch.x;
      const dy = y - touch.y;
      if (Math.hypot(dx, dy) < 8) return;
      const fits = sheet.scrollHeight <= sheet.clientHeight + 1;
      const down = dy > 0 && touch.top && sheet.scrollTop <= 0;
      const up = dy < 0 && fits && drag.canExpand() && !sheet.hasAttribute('data-expanded');
      if (Math.abs(dx) > Math.abs(dy) || !(down || up) || !e.cancelable) {
        touch = null;
        return;
      }
      touch.active = true;
      drag.start(y);
    }
    e.preventDefault(); // страница и лист не прокручиваются, пока тянем
    drag.move(y);
  };
  const onEnd = () => {
    if (touch?.active) drag.end();
    touch = null;
  };
  const onCancel = () => {
    if (touch?.active) drag.cancel();
    touch = null;
  };
  sheet.addEventListener('touchstart', onStart, { passive: true });
  sheet.addEventListener('touchmove', onMove, { passive: false });
  sheet.addEventListener('touchend', onEnd);
  sheet.addEventListener('touchcancel', onCancel);
  return () => {
    sheet.removeEventListener('touchstart', onStart);
    sheet.removeEventListener('touchmove', onMove);
    sheet.removeEventListener('touchend', onEnd);
    sheet.removeEventListener('touchcancel', onCancel);
  };
}

const INTERACTIVE = 'input, textarea, select, button, label, a, [role="button"]';

/**
 * Лист снизу экрана. Показывается, пока смонтирован (родитель решает: {open && <Sheet/>}),
 * поэтому каждый раз открывается с чистым состоянием.
 * Закрывается: крестик, фон, смахивание вниз, Telegram «Назад», Escape. Вверх — разворачивается на весь экран.
 * Если открыта клавиатура, первое нажатие мимо поля убирает только её — введённое не пропадает,
 * а вместо крестика в шапке стоит «Готово».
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
  const drag = useRef(null);
  const t = useT();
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
    // На компьютере сразу можно набирать сумму; на телефоне клавиатура выходит только по нажатию.
    const first = hasTouchKeyboard() ? null : sheet?.querySelector('[data-autofocus]');
    (first || sheet)?.focus({ preventScroll: true });
    drag.current = createDrag(sheet, () => closeRef.current?.());
    const stopContentDrag = listenContentDrag(sheet, drag.current);
    return () => {
      stopContentDrag();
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
      onPointerDown={() => { wasTyping.current = hasTouchKeyboard() && isTextField(document.activeElement); }}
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
        onClick={(e) => {
          e.stopPropagation();
          if (hasTouchKeyboard() && !e.target.closest(INTERACTIVE)) hideKeyboard();
        }}
      >
        <div
          className="sheet-head"
          onPointerDown={(e) => {
            if (e.button > 0 || e.target.closest('button')) return;
            e.currentTarget.setPointerCapture?.(e.pointerId);
            drag.current?.start(e.clientY);
          }}
          onPointerMove={(e) => drag.current?.move(e.clientY)}
          onPointerUp={() => drag.current?.end()}
          onPointerCancel={() => drag.current?.cancel()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="sheet-handle" aria-hidden="true" />
          {title && <div className="sheet-title">{title}</div>}
          <button type="button" className="sheet-x" aria-label={t('common.close')} onClick={() => onClose?.()}>
            <Glyph name="close" />
          </button>
          <button type="button" className="sheet-done" onClick={() => hideKeyboard()}>
            {t('common.done')}
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
