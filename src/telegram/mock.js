/**
 * Имитация Telegram для разработки: http://localhost:5173/?tg=1
 * Ставит window.Telegram.WebApp с нижней кнопкой (MainButton), «Назад» (BackButton),
 * облачным хранилищем (CloudStorage на localStorage с лимитом 4096 символов), попапами и цветом шапки.
 * Нужна, чтобы проверять в браузере тот путь, по которому приложение реально работает в Telegram.
 * В сборку для продакшна не попадает (подключается только при import.meta.env.DEV).
 */
export function installTelegramMock({ lang = 'ru' } = {}) {
  const css = 'position:fixed;z-index:9999;font:600 15px system-ui;border:none;cursor:pointer;';
  const header = document.createElement('div');
  header.style.cssText = `${css}top:0;left:0;right:0;height:6px;pointer-events:none;`;
  const mainEl = document.createElement('button');
  mainEl.dataset.tgMock = 'main';
  mainEl.style.cssText = `${css}left:0;right:0;bottom:0;height:56px;display:none;background:#2481cc;color:#fff;`;
  const backEl = document.createElement('button');
  backEl.dataset.tgMock = 'back';
  backEl.textContent = '← Назад';
  backEl.style.cssText = `${css}top:8px;left:8px;padding:6px 12px;border-radius:10px;display:none;background:#0008;color:#fff;`;
  document.body.append(header, mainEl, backEl);

  const handlers = { main: new Set(), back: new Set() };
  const MainButton = {
    text: '', isVisible: false, isActive: true,
    setText(text) { this.text = text; mainEl.textContent = text; return this; },
    show() { this.isVisible = true; mainEl.style.display = 'block'; document.body.style.paddingBottom = '56px'; return this; },
    hide() { this.isVisible = false; mainEl.style.display = 'none'; document.body.style.paddingBottom = ''; return this; },
    enable() { this.isActive = true; mainEl.style.opacity = '1'; return this; },
    disable() { this.isActive = false; mainEl.style.opacity = '0.5'; return this; },
    setParams(p) { if (p.color) mainEl.style.background = p.color; if (p.text_color) mainEl.style.color = p.text_color; return this; },
    onClick(fn) { handlers.main.add(fn); return this; },
    offClick(fn) { handlers.main.delete(fn); return this; },
  };
  mainEl.addEventListener('click', () => MainButton.isActive && [...handlers.main].forEach((fn) => fn()));
  const BackButton = {
    isVisible: false,
    show() { this.isVisible = true; backEl.style.display = 'block'; return this; },
    hide() { this.isVisible = false; backEl.style.display = 'none'; return this; },
    onClick(fn) { handlers.back.add(fn); return this; },
    offClick(fn) { handlers.back.delete(fn); return this; },
  };
  backEl.addEventListener('click', () => [...handlers.back].forEach((fn) => fn()));

  const PREFIX = 'tgcs_';
  const CloudStorage = {
    setItem(key, value, cb) {
      if (String(value).length > 4096) return cb?.(new Error('VALUE_TOO_LONG'));
      localStorage.setItem(PREFIX + key, value);
      return cb?.(null, true);
    },
    getItem(key, cb) { cb?.(null, localStorage.getItem(PREFIX + key) ?? ''); },
    getItems(keys, cb) { cb?.(null, Object.fromEntries(keys.map((k) => [k, localStorage.getItem(PREFIX + k) ?? '']))); },
    removeItem(key, cb) { localStorage.removeItem(PREFIX + key); cb?.(null, true); },
    removeItems(keys, cb) { keys.forEach((k) => localStorage.removeItem(PREFIX + k)); cb?.(null, true); },
    getKeys(cb) { cb?.(null, Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).map((k) => k.slice(PREFIX.length))); },
  };

  const user = { id: 1, first_name: 'Test', language_code: lang };
  window.Telegram = {
    WebApp: {
      // Для проверки с локальным бэкендом можно подложить настоящую подпись (тестовым токеном):
      // sessionStorage.keepit_mock_init = '<initData>'. Иначе — заведомо поддельная, сервер её отклонит.
      initData: globalThis.sessionStorage?.getItem('keepit_mock_init')
        || `user=${encodeURIComponent(JSON.stringify(user))}&auth_date=${Math.floor(Date.now() / 1000)}&hash=mock`,
      initDataUnsafe: { user },
      version: '8.0',
      platform: 'mock',
      colorScheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
      isVersionAtLeast: () => true,
      ready() {},
      expand() {},
      disableVerticalSwipes() {},
      MainButton,
      BackButton,
      CloudStorage,
      HapticFeedback: { impactOccurred() {}, notificationOccurred() {}, selectionChanged() {} },
      showConfirm(message, cb) { cb(window.confirm(message)); },
      showAlert(message, cb) { window.alert(message); cb?.(); },
      showPopup(params, cb) { cb(window.confirm(params.message) ? params.buttons?.[0]?.id ?? 'ok' : null); },
      onEvent() {},
      offEvent() {},
      setHeaderColor(color) { header.style.background = color; window.__tgHeaderColor = color; },
      setBackgroundColor(color) { window.__tgBackgroundColor = color; },
      setBottomBarColor() {},
    },
  };
  window.__tgMock = { MainButton, BackButton, mainEl, backEl };
}
