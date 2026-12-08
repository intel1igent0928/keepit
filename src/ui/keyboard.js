/**
 * Клавиатура не должна закрывать поле ввода.
 *
 * В Telegram на iPhone клавиатура не уменьшает страницу, а ложится поверх неё: нижний лист
 * (position: fixed; bottom: 0) оказывается под клавиатурой вместе с полем. Видимую часть экрана
 * знает window.visualViewport — по ней считаем высоту клавиатуры и кладём её в CSS-переменную --kb:
 * лист поднимается ровно над клавиатурой. На Android окно уменьшается само, там --kb = 0.
 *
 * Плюс: поле, на которое нажали, прокручиваем в середину видимой части — и в листе, и на странице.
 *
 * Пока человек печатает, на <html> стоит класс typing: крестик листа превращается в «Готово»
 * (у цифровой клавиатуры iPhone своей кнопки «Готово» нет).
 */

const FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=date]):not([type=file]), textarea, [contenteditable="true"]';

/** Шапка листа прилипает к верху: поле под ней не считается видимым. */
const SHEET_HEAD = 64;

/** Поле, для которого телефон открывает клавиатуру с буквами или цифрами. */
export const isTextField = (el) => Boolean(el?.matches?.(FIELD));

/** Клавиатура выезжает на экран (телефон, планшет), а не стоит на столе. */
export const hasTouchKeyboard = () => Boolean(globalThis.matchMedia?.('(pointer: coarse)').matches);

/** Убрать системную клавиатуру. true — она была открыта (курсор стоял в поле). */
export function hideKeyboard(doc = globalThis.document) {
  const el = doc?.activeElement;
  if (!isTextField(el)) return false;
  el.blur();
  return true;
}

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
  let shown = 0;

  const apply = () => {
    frame = 0;
    // Курсора в поле нет — клавиатура уже уезжает: лист опускаем вместе с ней, не дожидаясь конца.
    const kb = isTextField(doc.activeElement) ? keyboardInset(win) : 0;
    root.style.setProperty('--kb', `${kb}px`);
    root.classList.toggle('kb-open', kb > 0);
    // Клавиатура выехала (или сменила высоту) — только теперь известно, сколько места осталось полю.
    if (kb > 0 && kb !== shown) revealLater(60);
    shown = kb;
  };
  const schedule = () => {
    if (!frame) frame = (win.requestAnimationFrame || ((fn) => setTimeout(fn, 16)))(apply);
  };

  const reveal = (el) => {
    if (!el?.isConnected || !isTextField(el)) return;
    // В листе прокручиваем только лист: scrollIntoView сдвинул бы ещё и страницу под ним.
    const sheet = el.closest?.('.sheet');
    if (sheet) {
      const box = sheet.getBoundingClientRect();
      const field = el.getBoundingClientRect();
      const top = box.top + SHEET_HEAD;
      const bottom = box.top + box.height - 16;
      // Поле и так видно — ничего не двигаем.
      if (field.top < top) sheet.scrollBy({ top: field.top - top, behavior: 'smooth' });
      else if (field.top + field.height > bottom) sheet.scrollBy({ top: field.top + field.height - bottom, behavior: 'smooth' });
      return;
    }
    el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  };
  const revealLater = (ms) => {
    clearTimeout(revealTimer);
    revealTimer = setTimeout(() => reveal(doc.activeElement), ms);
  };
  const syncTyping = () => root.classList.toggle('typing', isTextField(doc.activeElement));
  const onFocus = (e) => {
    syncTyping();
    if (!isTextField(e.target)) return;
    // Ждём, пока клавиатура выедет и лист поднимется, — потом показываем поле.
    revealLater(320);
  };
  const onBlur = () => {
    // Во время focusout курсор ещё «нигде»: ждём, не перешёл ли он в соседнее поле.
    setTimeout(() => {
      syncTyping();
      apply();
    }, 0);
  };
  // «Готово» на клавиатуре телефона убирает её в любом поле в одну строку.
  const onEnter = (e) => {
    if (e.key === 'Enter' && !e.isComposing && e.target?.tagName === 'INPUT') hideKeyboard(doc);
  };

  vv?.addEventListener('resize', schedule);
  vv?.addEventListener('scroll', schedule);
  win.addEventListener?.('resize', schedule);
  doc.addEventListener('focusin', onFocus);
  doc.addEventListener('focusout', onBlur);
  doc.addEventListener('keydown', onEnter);
  apply();

  return () => {
    vv?.removeEventListener('resize', schedule);
    vv?.removeEventListener('scroll', schedule);
    win.removeEventListener?.('resize', schedule);
    doc.removeEventListener('focusin', onFocus);
    doc.removeEventListener('focusout', onBlur);
    doc.removeEventListener('keydown', onEnter);
    clearTimeout(revealTimer);
  };
}
