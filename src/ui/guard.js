/**
 * Защита от двойного нажатия (3.6): после срабатывания кнопка «глухая» ms миллисекунд.
 * Telegram на слабых телефонах иногда присылает два клика подряд — второй просто игнорируем.
 * Это второй рубеж: сам журнал тоже не создаст дубль (id и planKey).
 */
export function createGuard(ms = 700, clock = () => Date.now()) {
  let lockedUntil = 0;
  return (fn) =>
    (...args) => {
      const now = clock();
      if (now < lockedUntil) return undefined;
      lockedUntil = now + ms;
      return fn(...args);
    };
}
