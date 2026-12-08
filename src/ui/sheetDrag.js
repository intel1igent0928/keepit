/**
 * Что делать, когда палец отпустили. Отдельно от экрана — чтобы проверять тестами.
 *   tap      — просто нажали на ручку: развернуть / свернуть (лист НЕ закрывается);
 *   вверх    — развернуть на весь экран;
 *   вниз     — из развёрнутого свернуть обратно, из обычного (или очень далеко) — закрыть.
 * dy — сдвиг пальца (вниз > 0), ms — сколько держали, speed — px/мс в конце жеста.
 */
export function dragResult({ dy, ms, speed = 0, height, expanded, expandable }) {
  if (Math.abs(dy) < 6) return ms < 500 && expandable ? (expanded ? 'collapse' : 'expand') : 'stay';
  if (dy < 0) return expandable && !expanded && (dy < -40 || speed < -0.5) ? 'expand' : 'stay';
  if (expanded) {
    if (dy > height * 0.5) return 'close';
    return dy > 60 || speed > 0.5 ? 'collapse' : 'stay';
  }
  return dy > 110 || (dy > 30 && speed > 0.6) ? 'close' : 'stay';
}
