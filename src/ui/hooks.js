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

/**
 * Главная кнопка Telegram внизу экрана, пока компонент на экране.
 * Возвращает true, если кнопка нативная; иначе экран рисует свою.
 */
export function useMainButton({ text, onClick, enabled = true }) {
  const handler = useLatest(onClick);
  const initial = useLatest({ text, enabled });
  useEffect(() => {
    const hide = showMainButton({ ...initial.current, onClick: () => handler.current?.() });
    return hide || undefined;
  }, [handler, initial]);
  useEffect(() => updateMainButton({ text, enabled }), [text, enabled]);
  return inTelegram();
}

/** Кнопка «Назад» Telegram + Escape на компьютере. */
export function useBack(onBack) {
  const handler = useLatest(onBack);
  useEffect(() => {
    const hide = showBackButton(() => handler.current?.());
    const onKey = (e) => e.key === 'Escape' && handler.current?.();
    globalThis.addEventListener('keydown', onKey);
    return () => {
      hide?.();
      globalThis.removeEventListener('keydown', onKey);
    };
  }, [handler]);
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
