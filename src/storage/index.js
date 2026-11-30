import { SCHEMA_VERSION } from '../domain/state.js';
import { pickNewer } from './chunks.js';

export const LOCAL_KEY = 'keepit_v3';

/** localStorage с защитой: в приватном режиме или при запрете он может бросать ошибки. */
export function createLocalAdapter(storage = globalThis.localStorage) {
  return {
    load() {
      try {
        const raw = storage?.getItem(LOCAL_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    save(state) {
      try {
        storage?.setItem(LOCAL_KEY, JSON.stringify(state));
      } catch {
        /* нет места или запрещено — облако всё равно попробуем */
      }
    },
  };
}

const isValid = (s) => s && typeof s === 'object' && s.schemaVersion === SCHEMA_VERSION && Array.isArray(s.transactions);

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);

/**
 * Загрузка: берём более свежую из локальной и облачной копий.
 * Старые данные версии 2 (ключ k2_data) не трогаем — решение 0.6 «чистая схема».
 */
export async function loadState({ local, cloud, timeoutMs = 4000 }) {
  const rawLocal = local.load();
  const localState = isValid(rawLocal) ? rawLocal : null;
  let cloudState = null;
  if (cloud) {
    try {
      const c = await withTimeout(cloud.load(), timeoutMs);
      cloudState = isValid(c) ? c : null;
    } catch {
      cloudState = null;
    }
  }
  const chosen = pickNewer(localState, cloudState);
  if (chosen && chosen === cloudState) local.save(chosen);
  if (chosen && cloud && chosen === localState && localState !== cloudState) {
    cloud.save(chosen).catch(() => {});
  }
  return chosen;
}

/**
 * Сохранение: локально — сразу, в облако — с задержкой (пачкой) и строго по очереди.
 */
export function createPersister({ local, cloud, delayMs = 1500 }) {
  let timer = null;
  let pending = null;
  let chain = Promise.resolve();
  const flush = () => {
    clearTimeout(timer);
    timer = null;
    if (!pending || !cloud) return chain;
    const snapshot = pending;
    pending = null;
    chain = chain.then(() => cloud.save(snapshot)).catch(() => {});
    return chain;
  };
  return {
    save(state) {
      local.save(state);
      if (!cloud) return;
      pending = state;
      clearTimeout(timer);
      timer = setTimeout(flush, delayMs);
    },
    flush,
  };
}
