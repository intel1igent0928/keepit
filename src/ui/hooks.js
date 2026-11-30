import { useEffect, useMemo, useRef } from 'react';
import { inTelegram, showBackButton, showMainButton, updateMainButton } from '../telegram/tg.js';
import { createGuard } from './guard.js';
import { makeT } from '../i18n/index.js';
import { useStore } from '../store/hooks.js';

/** const t = useT(); t('common.save') */
export function useT() {
  const lang = useStore((s) => s.settings.lang);
  return useMemo(() => makeT(lang), [lang]);
}

/** const guard = useGuard(); onClick={guard(save)} — второй тап в течение 700 мс игнорируется. */
export function useGuard(ms = 700) {
  return useMemo(() => createGuard(ms), [ms]);
}

/** Самое свежее значение без перезапуска эффектов (для обработчиков Telegram-кнопок). */
function useLatest(value) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

/*
 * Кнопки Telegram одни на всё приложение, а экранов может быть несколько друг над другом
 * (шаг онбординга + лист «Сумма» поверх). Поэтому — стек: работает верхний экран,
 * а когда лист закрывается, кнопка возвращается к экрану под ним (текст, обработчик).
 */
const mainStack = [];
let hideMain = null;

function renderMain() {
  const top = mainStack.at(-1);
  if (!top) {
    hideMain?.();
    hideMain = null;
    return;
  }
  if (!hideMain) hideMain = showMainButton({ ...top.opts, onClick: () => mainStack.at(-1)?.handler.current?.() });
  else updateMainButton(top.opts);
}

/**
 * Главная кнопка Telegram внизу экрана, пока компонент на экране.
 * Возвращает true, если кнопка нативная; иначе экран рисует свою.
 */
export function useMainButton({ text, onClick, enabled = true }) {
  const handler = useLatest(onClick);
  const entry = useRef(null);
  if (!entry.current) entry.current = { handler, opts: { text, enabled } };
  entry.current.opts = { text, enabled };
  useEffect(() => {
    const e = entry.current;
    mainStack.push(e);
    renderMain();
    return () => {
      mainStack.splice(mainStack.indexOf(e), 1);
      renderMain();
    };
  }, []);
  useEffect(() => {
    if (mainStack.at(-1) === entry.current) renderMain();
  }, [text, enabled]);
  return inTelegram();
}

const backStack = [];
let hideBack = null;
const runBack = () => backStack.at(-1)?.current?.();
const onEscape = (e) => {
  if (e.key === 'Escape' && backStack.length) runBack();
};

/** Кнопка «Назад» Telegram + Escape на компьютере. Срабатывает только у верхнего экрана. */
export function useBack(onBack, enabled = true) {
  const handler = useLatest(onBack);
  useEffect(() => {
    if (!enabled) return undefined;
    backStack.push(handler);
    if (backStack.length === 1) {
      hideBack = showBackButton(runBack);
      globalThis.addEventListener('keydown', onEscape);
    }
    return () => {
      backStack.splice(backStack.indexOf(handler), 1);
      if (!backStack.length) {
        hideBack?.();
        hideBack = null;
        globalThis.removeEventListener('keydown', onEscape);
      }
    };
  }, [handler, enabled]);
}

/**
 * Короткое и долгое нажатие на одной кнопке (шаблон: тап = записать, долгий тап = другая сумма;
 * ⌫: тап = стереть цифру, долгий = очистить). Если палец сдвинулся — это прокрутка, не нажатие.
 */
export function useLongPress({ onPress, onLongPress, ms = 450 }) {
  const timer = useRef(null);
  const origin = useRef(null);
  const handlers = useLatest({ onPress, onLongPress });
  const clear = () => {
    clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);
  return {
    onPointerDown(e) {
      if (e.button > 0) return;
      origin.current = { x: e.clientX, y: e.clientY };
      clear();
      timer.current = setTimeout(() => {
        timer.current = null;
        origin.current = null;
        handlers.current.onLongPress?.();
      }, ms);
    },
    onPointerMove(e) {
      if (origin.current && Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > 10) {
        clear();
        origin.current = null;
      }
    },
    onPointerUp() {
      if (timer.current && origin.current) {
        clear();
        handlers.current.onPress?.();
      }
      origin.current = null;
    },
    onPointerCancel() {
      clear();
      origin.current = null;
    },
    onContextMenu: (e) => e.preventDefault(),
    onKeyDown(e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handlers.current.onPress?.();
      }
    },
  };
}
