import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { DICTS, detectLang, errorText, translate } from './index.js';
import { DomainError } from '../domain/errors.js';
import { DEFAULT_CATEGORIES } from '../domain/state.js';

const here = dirname(fileURLToPath(import.meta.url));
const placeholders = (v) => JSON.stringify(v).match(/\{\w+\}/g)?.filter((p) => p !== '{days}').sort() ?? [];

describe('переводы', () => {
  it('во всех языках одинаковый набор ключей (узбекский больше не «забывается»)', () => {
    const ruKeys = Object.keys(DICTS.ru).sort();
    for (const lang of ['en', 'uz']) expect(Object.keys(DICTS[lang]).sort()).toEqual(ruKeys);
  });

  it('во всех языках одинаковые подстановки', () => {
    for (const key of Object.keys(DICTS.ru)) {
      for (const lang of ['en', 'uz']) expect([key, placeholders(DICTS[lang][key])]).toEqual([key, placeholders(DICTS.ru[key])]);
    }
  });

  it('у каждой ошибки из domain/ есть текст', () => {
    const domainDir = join(here, '..', 'domain');
    const codes = new Set();
    for (const f of readdirSync(domainDir).filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))) {
      for (const m of readFileSync(join(domainDir, f), 'utf8').matchAll(/fail\('(\w+)'/g)) codes.add(m[1]);
    }
    expect(codes.size).toBeGreaterThan(10);
    for (const code of codes) expect(DICTS.ru[`error.${code}`], code).toBeTruthy();
  });

  it('у каждой встроенной категории есть название', () => {
    for (const c of DEFAULT_CATEGORIES) expect(DICTS.ru[`cat.${c.id}`], c.id).toBeTruthy();
  });

  it('множественное число и подстановки', () => {
    expect(translate('ru', 'rel.inDays', { n: 5 })).toBe('Через 5 дней');
    expect(translate('ru', 'rel.inDays', { n: 2 })).toBe('Через 2 дня');
    expect(translate('ru', 'rel.inDays', { n: 21 })).toBe('Через 21 день');
    expect(translate('en', 'rel.inDays', { n: 3 })).toBe('In 3 days');
    expect(translate('uz', 'rel.inDays', { n: 3 })).toBe('3 kundan keyin');
  });

  it('прогресс цели содержит «из» (раньше слово терялось)', () => {
    expect(translate('ru', 'goal.progress', { saved: '500 000', target: '10 000 000' })).toBe('500 000 из 10 000 000');
  });

  it('язык из Telegram и текст ошибки', () => {
    expect(detectLang('uz')).toBe('uz');
    expect(detectLang('ru-RU')).toBe('ru');
    expect(detectLang('de')).toBe('en');
    expect(detectLang(undefined)).toBe('ru');
    expect(errorText(new DomainError('insufficient_funds'), 'uz')).toBe("Hisobda mablag' yetarli emas");
    expect(errorText(new DomainError('weird'), 'en')).toBe('Something went wrong');
  });
});
