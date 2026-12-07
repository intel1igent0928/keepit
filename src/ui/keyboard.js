/**
 * Клавиатура не должна закрывать поле ввода.
 *
 * В Telegram на iPhone клавиатура не уменьшает страницу, а ложится поверх неё: нижний лист
 * (position: fixed; bottom: 0) оказывается под клавиатурой вместе с полем. Видимую часть экрана
 * знает window.visualViewport — по ней считаем высоту клавиатуры и кладём её в CSS-переменную --kb:
 * лист поднимается ровно над клавиатурой. На Android окно уменьшается само, там --kb = 0.
 *
 * Плюс: поле, на которое нажали, прокручиваем в середину видимой части — и в листе, и на странице.
 */

const FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, [contenteditable="true"]';

/** Высота клавиатуры: сколько от низа окна закрыто (с учётом того, что iOS мог сдвинуть видимую часть). */
export function keyboardInset(win = globalThis) {
  const vv = win.visualViewport;
  if (!vv) return 0;
  const hidden = win.innerHeight - vv.height - vv.offsetTop;
  // Меньше 80 px — это не клавиатура, а панель браузера или округление.
  return hidden > 80 ? Math.round(hidden) : 0;
}

export function startKeyboardInset(win = globalThis) {
  const doc = win.document;
  const vv = win.visualViewport;
  if (!doc) return () => {};
  const root = doc.documentElement;
  let frame = 0;
  let revealTimer = 0;

  const apply = () => {
    frame = 0;
    const kb = keyboardInset(win);
    root.style.setProperty('--kb', `${kb}px`);
    root.classList.toggle('kb-open', kb > 0);
  };
  const schedule = () => {
    if (!frame) frame = (win.requestAnimationFrame || ((fn) => setTimeout(fn, 16)))(apply);
  };

  const reveal = (el) => {
    if (!el?.isConnected || el !== doc.activeElement) return;
    el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  };
  const onFocus = (e) => {
    const el = e.target;
    if (!el?.matches?.(FIELD)) return;
    // Ждём, пока клавиатура выедет и лист поднимется, — потом показываем поле.
    clearTimeout(revealTimer);
    revealTimer = setTimeout(() => reveal(el), 320);
  };

  vv?.addEventListener('resize', schedule);
  vv?.addEventListener('scroll', schedule);
  win.addEventListener?.('resize', schedule);
  doc.addEventListener('focusin', onFocus);
  apply();

  return () => {
    vv?.removeEventListener('resize', schedule);
    vv?.removeEventListener('scroll', schedule);
    win.removeEventListener?.('resize', schedule);
    doc.removeEventListener('focusin', onFocus);
    clearTimeout(revealTimer);
  };
}
