/** Уникальный ID. Вместо Date.now(), который совпадает при двух записях в одну миллисекунду. */
export function uid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}
