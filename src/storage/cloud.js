import { fromChunks, toChunks } from './chunks.js';

const META_KEY = 'kv3_meta';
const CHUNK_PREFIX = 'kv3_c';

const call = (cs, method, ...args) =>
  new Promise((resolve, reject) => {
    try {
      cs[method](...args, (err, value) => (err ? reject(err) : resolve(value)));
    } catch (e) {
      reject(e);
    }
  });

/**
 * Адаптер Telegram CloudStorage: данные режутся на куски, затем пишется «оглавление» (meta).
 * Пока meta не записан, при чтении видна прежняя целая версия, поэтому половинчатых данных не будет.
 */
export function createCloudAdapter(cs) {
  if (!cs) return null;
  let lastChunkCount = null;
  return {
    async load() {
      const metaRaw = await call(cs, 'getItem', META_KEY);
      if (!metaRaw) return null;
      const meta = JSON.parse(metaRaw);
      lastChunkCount = meta.chunks;
      const keys = Array.from({ length: meta.chunks }, (_, i) => CHUNK_PREFIX + i);
      const values = keys.length ? await call(cs, 'getItems', keys) : {};
      const parts = keys.map((k) => values?.[k]);
      if (parts.some((p) => typeof p !== 'string' || p === '')) return null;
      const state = JSON.parse(fromChunks(parts));
      return state.updatedAt === meta.updatedAt ? state : null;
    },
    async save(state) {
      const parts = toChunks(JSON.stringify(state));
      for (let i = 0; i < parts.length; i++) await call(cs, 'setItem', CHUNK_PREFIX + i, parts[i]);
      await call(cs, 'setItem', META_KEY, JSON.stringify({ updatedAt: state.updatedAt, chunks: parts.length }));
      if (lastChunkCount && lastChunkCount > parts.length) {
        const extra = Array.from({ length: lastChunkCount - parts.length }, (_, i) => CHUNK_PREFIX + (parts.length + i));
        await call(cs, 'removeItems', extra).catch(() => {});
      }
      lastChunkCount = parts.length;
    },
  };
}
