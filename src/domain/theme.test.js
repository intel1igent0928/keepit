import { describe, expect, it } from 'vitest';
import { createInitialState, withLightDefault } from './state.js';

const old = (theme) => {
  const s = createInitialState();
  const { lightDefault: _, ...settings } = s.settings;
  return { ...s, settings: { ...settings, theme } };
};

describe('светлая тема по умолчанию', () => {
  it('новый пользователь видит светлую', () => {
    expect(createInitialState().settings.theme).toBe('light');
  });

  it('старые данные: «Как в Telegram» один раз становится светлой, тёмная остаётся', () => {
    expect(withLightDefault(old('auto')).settings.theme).toBe('light');
    expect(withLightDefault(old('dark')).settings.theme).toBe('dark');
  });

  it('«Как в Telegram», выбранное потом, не сбрасывается', () => {
    const s = withLightDefault(old('auto'));
    const chosen = { ...s, settings: { ...s.settings, theme: 'auto' } };
    expect(withLightDefault(chosen).settings.theme).toBe('auto');
  });
});
