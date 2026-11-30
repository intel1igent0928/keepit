/**
 * Telegram CloudStorage хранит в одном ключе максимум 4096 символов.
 * Раньше всё лежало в одном ключе — когда данные выросли, запись молча перестала работать,
 * а при запуске старая облачная копия затирала свежие данные. Теперь режем на куски.
 */
export const CHUNK_SIZE = 3500;

export function toChunks(text, size = CHUNK_SIZE) {
  const parts = [];
  let i = 0;
  while (i < text.length) {
    let end = Math.min(i + size, text.length);
    // не разрезать эмодзи (суррогатную пару) пополам
    const code = text.charCodeAt(end - 1);
    if (end < text.length && code >= 0xd800 && code <= 0xdbff) end -= 1;
    parts.push(text.slice(i, end));
    i = end;
  }
  return parts;
}

export const fromChunks = (parts) => parts.join('');

/** Из двух копий берём более свежую — по времени последнего изменения. */
export function pickNewer(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return (b.updatedAt || '') > (a.updatedAt || '') ? b : a;
}
