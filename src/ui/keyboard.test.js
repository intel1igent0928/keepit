import { describe, expect, it, vi } from 'vitest';
import { keyboardInset, startKeyboardInset } from './keyboard.js';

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
    const input = { isConnected: true, matches: () => true, scrollIntoView: vi.fn() };
    win.document.activeElement = input;
    const focus = new Event('focusin');
    Object.defineProperty(focus, 'target', { value: input });
    win.document.dispatchEvent(focus);
    vi.advanceTimersByTime(400);
    expect(input.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
    stop();
    vi.useRealTimers();
  });
});
