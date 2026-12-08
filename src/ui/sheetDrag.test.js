import { describe, expect, it } from 'vitest';
import { dragResult } from './sheetDrag.js';

const base = { dy: 0, ms: 120, speed: 0, height: 600, expanded: false, expandable: true };
const drag = (patch) => dragResult({ ...base, ...patch });

describe('шторка: что делает жест', () => {
  it('просто нажали на ручку — развернуть или свернуть, но не закрыть', () => {
    expect(drag({})).toBe('expand');
    expect(drag({ expanded: true })).toBe('collapse');
    expect(drag({ expandable: false })).toBe('stay'); // короткому листу разворачиваться некуда
    expect(drag({ dy: 3 })).toBe('expand'); // палец чуть дрогнул — всё равно нажатие
  });

  it('потянули вверх — на весь экран', () => {
    expect(drag({ dy: -80 })).toBe('expand');
    expect(drag({ dy: -20, speed: -1 })).toBe('expand');
    expect(drag({ dy: -20 })).toBe('stay');
    expect(drag({ dy: -80, expandable: false })).toBe('stay');
  });

  it('потянули вниз — закрыть; чуть-чуть — вернуть на место', () => {
    expect(drag({ dy: 150 })).toBe('close');
    expect(drag({ dy: 50, speed: 1 })).toBe('close');
    expect(drag({ dy: 50 })).toBe('stay');
  });

  it('развёрнутый сначала сворачивается, закрывается только длинным движением', () => {
    expect(drag({ expanded: true, dy: 120 })).toBe('collapse');
    expect(drag({ expanded: true, dy: 400 })).toBe('close');
    expect(drag({ expanded: true, dy: 20 })).toBe('stay');
  });
});
