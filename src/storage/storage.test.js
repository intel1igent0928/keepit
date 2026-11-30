import { describe, expect, it } from 'vitest';
import { CHUNK_SIZE, fromChunks, pickNewer, toChunks } from './chunks.js';
import { createCloudAdapter } from './cloud.js';
import { createLocalAdapter, createPersister, loadState } from './index.js';
import { createInitialState } from '../domain/state.js';

/** Имитация Telegram CloudStorage с его ограничением 4096 символов на значение. */
function fakeCloud() {
  const data = new Map();
  return {
    data,
    setItem(k, v, cb) {
      if (v.length > 4096) return cb(new Error('VALUE_TOO_LONG'));
      data.set(k, v);
      cb(null, true);
    },
    getItem(k, cb) { cb(null, data.get(k) ?? ''); },
    getItems(keys, cb) { cb(null, Object.fromEntries(keys.map((k) => [k, data.get(k) ?? '']))); },
    removeItems(keys, cb) { keys.forEach((k) => data.delete(k)); cb(null, true); },
  };
}

function fakeLocalStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

/** Большое состояние — сотни операций с кириллицей и эмодзи. */
function bigState(updatedAt) {
  const s = createInitialState({ now: new Date('2026-11-30T12:00:00') });
  const transactions = Array.from({ length: 400 }, (_, i) => ({
    id: `t${i}`, type: 'expense', amount: 3_500_000, accountId: 'wallet', categoryId: 'lunch',
    note: `Обед с коллегами 🍽️ №${i}`, date: '2026-11-30', createdAt: updatedAt, updatedAt,
  }));
  return { ...s, transactions, updatedAt };
}

describe('хранилище', () => {
  it('куски не длиннее лимита и собираются обратно, эмодзи не рвутся', () => {
    const text = '😀'.repeat(5000) + 'abc';
    const parts = toChunks(text);
    expect(parts.every((p) => p.length <= CHUNK_SIZE)).toBe(true);
    expect(fromChunks(parts)).toBe(text);
  });

  it('выбирается более свежая копия', () => {
    const a = { updatedAt: '2026-11-30T10:00:00Z' };
    const b = { updatedAt: '2026-11-30T11:00:00Z' };
    expect(pickNewer(a, b)).toBe(b);
    expect(pickNewer(b, a)).toBe(b);
    expect(pickNewer(null, a)).toBe(a);
  });

  it('Баг #1: большие данные сохраняются в облако и читаются целиком', async () => {
    const cloud = createCloudAdapter(fakeCloud());
    const state = bigState('2026-11-30T12:00:00.000Z');
    expect(JSON.stringify(state).length).toBeGreaterThan(4096 * 10);
    await cloud.save(state);
    expect(await cloud.load()).toEqual(state);
  });

  it('Баг #1: старая облачная копия НЕ затирает более свежую локальную', async () => {
    const cs = fakeCloud();
    const cloud = createCloudAdapter(cs);
    await cloud.save(bigState('2026-11-29T10:00:00.000Z'));
    const local = createLocalAdapter(fakeLocalStorage());
    const fresh = bigState('2026-11-30T12:00:00.000Z');
    local.save(fresh);
    const loaded = await loadState({ local, cloud });
    expect(loaded.updatedAt).toBe(fresh.updatedAt);
  });

  it('свежая облачная копия (с другого телефона) подхватывается и пишется локально', async () => {
    const cloud = createCloudAdapter(fakeCloud());
    await cloud.save(bigState('2026-11-30T12:00:00.000Z'));
    const local = createLocalAdapter(fakeLocalStorage());
    local.save(bigState('2026-11-29T10:00:00.000Z'));
    const loaded = await loadState({ local, cloud });
    expect(loaded.updatedAt).toBe('2026-11-30T12:00:00.000Z');
    expect(local.load().updatedAt).toBe('2026-11-30T12:00:00.000Z');
  });

  it('когда данных стало меньше, лишние куски удаляются', async () => {
    const cs = fakeCloud();
    const cloud = createCloudAdapter(cs);
    await cloud.save(bigState('2026-11-30T12:00:00.000Z'));
    const before = cs.data.size;
    const small = createInitialState({ now: new Date('2026-11-30T13:00:00') });
    await cloud.save(small);
    expect(cs.data.size).toBeLessThan(before);
    expect(await cloud.load()).toEqual(small);
  });

  it('сохранение: локально сразу, в облако — пачкой', async () => {
    const cs = fakeCloud();
    const local = createLocalAdapter(fakeLocalStorage());
    const persister = createPersister({ local, cloud: createCloudAdapter(cs), delayMs: 10_000 });
    const s = createInitialState();
    persister.save(s);
    expect(local.load()).toEqual(s);
    expect(cs.data.size).toBe(0);
    await persister.flush();
    expect(cs.data.size).toBeGreaterThan(0);
  });

  it('данные старой версии (без schemaVersion 3) не подхватываются', async () => {
    const ls = fakeLocalStorage();
    ls.setItem('keepit_v3', JSON.stringify({ salary: 4_000_000 }));
    expect(await loadState({ local: createLocalAdapter(ls), cloud: null })).toBeNull();
  });
});
