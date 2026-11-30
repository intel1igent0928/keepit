/**
 * Ошибка бизнес-логики. `code` — ключ для перевода (i18n: `error.<code>`),
 * `params` — данные для подстановки в текст.
 */
export class DomainError extends Error {
  constructor(code, params = {}) {
    super(code);
    this.name = 'DomainError';
    this.code = code;
    this.params = params;
  }
}

export const fail = (code, params) => {
  throw new DomainError(code, params);
};
