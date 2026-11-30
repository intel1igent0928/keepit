import { useEffect, useRef, useState } from 'react';
import { formatMoney } from '../domain/money.js';
import { useStore } from '../store/hooks.js';

const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const easeOut = (x) => 1 - (1 - x) ** 3;

/** Число, которое плавно «перетекает» к новому значению (420 мс). */
export function useAnimatedNumber(value, duration = 420) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const frame = useRef(0);
  useEffect(() => {
    const start = from.current;
    if (start === value || reduced()) {
      from.current = value;
      setShown(value);
      return undefined;
    }
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / duration);
      const v = Math.round(start + (value - start) * easeOut(k));
      from.current = v;
      setShown(v);
      if (k < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [value, duration]);
  return shown;
}

/** Сумма с анимацией: <Money value={minor} />. */
export function Money({ value, sign = false, abs = false, currency: currencyProp, bare = false }) {
  const { lang, currency } = useStore((s) => s.settings);
  const shown = useAnimatedNumber(abs ? Math.abs(value) : value);
  const text = formatMoney(shown, currencyProp || currency, lang, { sign });
  return bare ? text.replace(/\s[A-Z]{3}$/, '') : text;
}
