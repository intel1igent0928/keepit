/**
 * Обёртка над Telegram WebApp. Всё, что связано с Telegram, — только здесь.
 * Вне Telegram (в обычном браузере при разработке) всё работает через запасные варианты.
 */
const webApp = () => globalThis.window?.Telegram?.WebApp;

/** Открыто ли внутри Telegram (а не просто подключён скрипт). */
export const inTelegram = () => Boolean(webApp()?.initData);

const supports = (version) => {
  const w = webApp();
  return Boolean(w && inTelegram() && w.isVersionAtLeast?.(version));
};

export function initTelegram() {
  const w = webApp();
  if (!w) return;
  try {
    w.ready();
    w.expand();
    if (supports('7.7')) w.disableVerticalSwipes?.();
  } catch {
    /* старый клиент */
  }
}

export const telegramUser = () => webApp()?.initDataUnsafe?.user || null;
export const telegramLangCode = () => telegramUser()?.language_code || globalThis.navigator?.language || '';
/** Подписанные данные запуска — их будет проверять бэкенд (TODO 6.3). */
export const initData = () => webApp()?.initData || '';

/** Тема: из Telegram, иначе из системы. */
export function colorScheme() {
  const scheme = webApp()?.colorScheme;
  if (inTelegram() && scheme) return scheme;
  return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function onThemeChange(callback) {
  const w = webApp();
  const media = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  const handler = () => callback(colorScheme());
  if (inTelegram()) w.onEvent?.('themeChanged', handler);
  media?.addEventListener?.('change', handler);
  return () => {
    if (inTelegram()) w.offEvent?.('themeChanged', handler);
    media?.removeEventListener?.('change', handler);
  };
}

/** Цвет шапки и фона Telegram под тему приложения — без «полосы» другого цвета сверху. */
export function setChromeColor(color, headerColor = color) {
  const w = webApp();
  if (!inTelegram() || !color) return;
  try {
    if (supports('6.1')) {
      w.setHeaderColor?.(headerColor);
      w.setBackgroundColor?.(color);
    }
    if (supports('7.10')) w.setBottomBarColor?.(color);
  } catch {
    /* старый клиент */
  }
}

/** Виброотклик: 'light' | 'medium' | 'heavy' | 'select' | 'success' | 'error' | 'warning'. */
export function haptic(kind = 'light') {
  const h = webApp()?.HapticFeedback;
  if (!h || !inTelegram()) return;
  try {
    if (['success', 'error', 'warning'].includes(kind)) h.notificationOccurred(kind);
    else if (kind === 'select') h.selectionChanged();
    else h.impactOccurred(kind);
  } catch {
    /* не поддерживается */
  }
}

/** Подтверждение «Да/Нет» нативным окном Telegram (вместо window.confirm, который в Telegram работает плохо). */
export function confirmDialog(message) {
  if (supports('6.2')) return new Promise((resolve) => webApp().showConfirm(message, (ok) => resolve(Boolean(ok))));
  return Promise.resolve(globalThis.confirm?.(message) ?? false);
}

export function alertDialog(message) {
  if (supports('6.2')) return new Promise((resolve) => webApp().showAlert(message, () => resolve()));
  globalThis.alert?.(message);
  return Promise.resolve();
}

/**
 * Окно с кнопками. buttons: [{ id, type?: 'default'|'destructive'|'cancel', text }]
 * Возвращает id нажатой кнопки или null.
 */
export function popup({ title, message, buttons }) {
  if (supports('6.2')) {
    return new Promise((resolve) => webApp().showPopup({ title, message, buttons }, (id) => resolve(id || null)));
  }
  const ok = globalThis.confirm?.(`${title ? title + '\n\n' : ''}${message}`);
  const main = buttons.find((b) => b.type !== 'cancel');
  return Promise.resolve(ok ? main?.id ?? null : null);
}

/**
 * Главная кнопка Telegram внизу экрана. Возвращает функцию «убрать».
 * Вне Telegram возвращает null — экран рисует свою кнопку.
 */
export function showMainButton({ text, onClick, enabled = true }) {
  const w = webApp();
  if (!inTelegram() || !w?.MainButton) return null;
  const mb = w.MainButton;
  paintMainButton(mb);
  mb.setText(text);
  enabled ? mb.enable() : mb.disable();
  mb.onClick(onClick);
  mb.show();
  return () => {
    mb.offClick(onClick);
    mb.hide();
  };
}

/** Цвет главной кнопки Telegram — как у остальных главных кнопок приложения, а не стандартный синий. */
function paintMainButton(mb) {
  try {
    const css = getComputedStyle(document.documentElement);
    const color = css.getPropertyValue('--btn-grad').trim();
    const textColor = css.getPropertyValue('--accent-on').trim();
    if (color) mb.setParams?.({ color, text_color: textColor || '#ffffff' });
  } catch {
    /* старый клиент */
  }
}

/** Поменять текст / доступность уже показанной главной кнопки (без мигания). */
export function updateMainButton({ text, enabled = true }) {
  const mb = webApp()?.MainButton;
  if (!inTelegram() || !mb) return;
  if (text) mb.setText(text);
  enabled ? mb.enable() : mb.disable();
}

/** Кнопка «Назад» в шапке Telegram. Возвращает функцию «убрать» или null. */
export function showBackButton(onClick) {
  const w = webApp();
  if (!supports('6.1') || !w?.BackButton) return null;
  w.BackButton.onClick(onClick);
  w.BackButton.show();
  return () => {
    w.BackButton.offClick(onClick);
    w.BackButton.hide();
  };
}

export const cloudStorage = () => (supports('6.9') ? webApp().CloudStorage : null);
