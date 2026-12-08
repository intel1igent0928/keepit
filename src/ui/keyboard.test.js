import { describe, expect, it, vi } from 'vitest';
import { hideKeyboard, keyboardInset, startKeyboardInset } from './keyboard.js';

function fakeDocument() {
  const vars = new Map();
  const classes = new Set();
  const doc = new EventTarget();
  doc.activeElement = null;
  doc.documentElement = {
    style: { setProperty: (k, v) => vars.set(k, v), getPropertyValue: (k) => vars.get(k) ?? '' },
    classList: {
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c),
    },
  };
  return doc;
}

const fakeInput = (doc) => ({
  tagName: 'INPUT',
  isConnected: true,
  matches: () => true,
  scrollIntoView: vi.fn(),
  blur: vi.fn(() => { doc.activeElement = null; }),
});

function fakeWindow({ innerHeight = 800, height = 800, offsetTop = 0 } = {}) {
  const vv = new EventTarget();
  Object.assign(vv, { height, offsetTop });
  const win = new EventTarget();
  Object.assign(win, { innerHeight, visualViewport: vv, document: fakeDocument(), requestAnimationFrame: (fn) => fn() });
  return win;
}

describe('клавиатура не закрывает поле', () => {
  it('высота клавиатуры — закрытая часть окна снизу', () => {
    expect(keyboardInset(fakeWindow({ height: 460 }))).toBe(340);
    // iOS сдвинул видимую часть вверх на 100 px — закрыто меньше
    expect(keyboardInset(fakeWindow({ height: 460, offsetTop: 100 }))).toBe(240);
  });

  it('мелкие расхождения и отсутствие visualViewport — не клавиатура', () => {
    expect(keyboardInset(fakeWindow({ height: 760 }))).toBe(0);
    expect(keyboardInset({ innerHeight: 800 })).toBe(0);
  });

  it('кладёт высоту в --kb и снимает, когда клавиатура убралась', () => {
    const win = fakeWindow();
    const stop = startKeyboardInset(win);
    const root = win.document.documentElement;
    win.document.activeElement = fakeInput(win.document);
    expect(root.style.getPropertyValue('--kb')).toBe('0px');

    win.visualViewport.height = 480;
    win.visualViewport.dispatchEvent(new Event('resize'));
    expect(root.style.getPropertyValue('--kb')).toBe('320px');
    expect(root.classList.contains('kb-open')).toBe(true);

    win.visualViewport.height = 800;
    win.visualViewport.dispatchEvent(new Event('resize'));
    expect(root.style.getPropertyValue('--kb')).toBe('0px');
    expect(root.classList.contains('kb-open')).toBe(false);
    stop();
  });

  it('поле, на которое нажали, прокручивается в видимую часть', () => {
    vi.useFakeTimers();
    const win = fakeWindow();
    const stop = startKeyboardInset(win);
    const input = fakeInput(win.document);
    win.document.activeElement = input;
    const focus = new Event('focusin');
    Object.defineProperty(focus, 'target', { value: input });
    win.document.dispatchEvent(focus);
    vi.advanceTimersByTime(400);
    expect(input.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
    stop();
    vi.useRealTimers();
  });

  it('в листе прокручивается только лист, страница под ним не едет', () => {
    vi.useFakeTimers();
    const win = fakeWindow();
    const stop = startKeyboardInset(win);
    const sheet = { getBoundingClientRect: () => ({ top: 100, height: 400 }), scrollBy: vi.fn() };
    const input = Object.assign(fakeInput(win.document), {
      closest: () => sheet,
      getBoundingClientRect: () => ({ top: 430, height: 40 }),
    });
    win.document.activeElement = input;
    const focus = new Event('focusin');
    Object.defineProperty(focus, 'target', { value: input });
    win.document.dispatchEvent(focus);
    vi.advanceTimersByTime(400);
    expect(sheet.scrollBy).toHaveBeenCalledWith({ top: 150, behavior: 'smooth' });
    expect(input.scrollIntoView).not.toHaveBeenCalled();

    // Клавиатура выехала позже — поле показываем ещё раз, уже по новой высоте листа.
    win.visualViewport.height = 480;
    win.visualViewport.dispatchEvent(new Event('resize'));
    vi.advanceTimersByTime(100);
    expect(sheet.scrollBy).toHaveBeenCalledTimes(2);
    stop();
    vi.useRealTimers();
  });
});

describe('на экране одна клавиатура', () => {
  it('курсор в поле — typing; нажали на сумму — клавиатура убрана, лист сразу опускается', () => {
    vi.useFakeTimers();
    const win = fakeWindow();
    const doc = win.document;
    const root = doc.documentElement;
    const stop = startKeyboardInset(win);
    doc.activeElement = fakeInput(doc);
    doc.dispatchEvent(new Event('focusin'));
    win.visualViewport.height = 480;
    win.visualViewport.dispatchEvent(new Event('resize'));
    expect(root.classList.contains('typing')).toBe(true);
    expect(root.style.getPropertyValue('--kb')).toBe('320px');

    // Видимая часть ещё не вернулась к полной высоте, но курсора в поле уже нет.
    expect(hideKeyboard(doc)).toBe(true);
    doc.dispatchEvent(new Event('focusout'));
    vi.advanceTimersByTime(1);
    expect(root.classList.contains('typing')).toBe(false);
    expect(root.style.getPropertyValue('--kb')).toBe('0px');
    expect(hideKeyboard(doc)).toBe(false);
    stop();
    vi.useRealTimers();
  });

  it('«Готово» на клавиатуре убирает её', () => {
    const win = fakeWindow();
    const stop = startKeyboardInset(win);
    const input = fakeInput(win.document);
    win.document.activeElement = input;
    const enter = new Event('keydown');
    Object.defineProperties(enter, { target: { value: input }, key: { value: 'Enter' } });
    win.document.dispatchEvent(enter);
    expect(input.blur).toHaveBeenCalled();
    stop();
  });
});
