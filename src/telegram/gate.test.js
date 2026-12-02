import { describe, expect, it } from 'vitest';
import { decideAccess } from './gate.js';

describe('вход только через Telegram', () => {
  it('обычный браузер → заглушка', () => {
    expect(decideAccess({ dev: false, telegram: false, server: 'skip' })).toBe('outside');
  });

  it('Telegram с настоящей подписью → приложение', () => {
    expect(decideAccess({ dev: false, telegram: true, server: 'skip' })).toBe('ok');
  });

  it('подпись не сошлась на сервере → заглушка', () => {
    expect(decideAccess({ dev: false, telegram: true, server: 'invalid' })).toBe('invalid');
  });

  it('разработка не мешает, но заглушку можно включить ?gate=1', () => {
    expect(decideAccess({ dev: true, telegram: false, server: 'skip' })).toBe('ok');
    expect(decideAccess({ dev: true, forceGate: true, telegram: false, server: 'skip' })).toBe('outside');
  });
});
