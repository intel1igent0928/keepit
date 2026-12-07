import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App.jsx';
import { StoreContext } from './store/hooks.js';
import { createStore } from './store/store.js';
import { createActions } from './store/actions.js';
import { createLocalAdapter, createPersister, loadState } from './storage/index.js';
import { createCloudAdapter } from './storage/cloud.js';
import { cloudStorage, colorScheme, initTelegram, onThemeChange, setChromeColor, telegramLangCode } from './telegram/tg.js';
import { createInitialState, withLightDefault } from './domain/state.js';
import { todayISO } from './domain/dates.js';
import { detectLang } from './i18n/index.js';
import { startReminderSync } from './notify/sync.js';
import { checkAccess } from './telegram/gate.js';
import { OutsideTelegram } from './ui/OutsideTelegram.jsx';
import { startKeyboardInset } from './ui/keyboard.js';

async function boot() {
  // Разработка: ?tg=1 — имитация Telegram (нижняя кнопка, «Назад», облако). В продакшн не попадает.
  if (import.meta.env.DEV && new URLSearchParams(globalThis.location?.search).has('tg')) {
    (await import('./telegram/mock.js')).installTelegramMock();
  }
  initTelegram();
  startKeyboardInset();

  // Только через Telegram: в обычном браузере (или с поддельной подписью) — заглушка со ссылкой на бота.
  const access = await checkAccess();
  if (access !== 'ok') {
    document.documentElement.dataset.theme = 'light';
    createRoot(document.getElementById('root')).render(
      <OutsideTelegram lang={detectLang(telegramLangCode())} reason={access} />,
    );
    return;
  }

  const local = createLocalAdapter();
  const cloud = createCloudAdapter(cloudStorage());
  const saved = await loadState({ local, cloud });
  let initial = saved || createInitialState({ lang: detectLang(telegramLangCode()) });
  // Данные из версии без автосписания: включаем с сегодняшнего дня, чтобы не списать старое задним числом.
  if (initial.settings.autoPaySince === undefined) {
    initial = { ...initial, settings: { ...initial.settings, autoPay: initial.settings.autoPay ?? true, autoPaySince: todayISO() } };
  }

  initial = withLightDefault(initial);

  const persister = createPersister({ local, cloud });
  const store = createStore(initial, { onChange: (s) => persister.save(s) });
  const actions = createActions(store);
  startReminderSync(store); // TODO 6.7: расписание напоминаний бота
  globalThis.addEventListener?.('pagehide', () => persister.flush());

  const applyTheme = () => {
    const pref = store.get().settings.theme;
    document.documentElement.dataset.theme = pref === 'auto' ? colorScheme() : pref;
    const css = getComputedStyle(document.documentElement);
    const bg = css.getPropertyValue('--bg').trim();
    // Шапка Telegram — цвета витрины, чтобы сверху не было светлой полосы над тёмной шапкой экрана.
    setChromeColor(bg, css.getPropertyValue('--chrome-header').trim());
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg);
  };
  applyTheme();
  onThemeChange(applyTheme);
  store.subscribe(applyTheme);

  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <StoreContext.Provider value={{ store, actions }}>
        <App />
      </StoreContext.Provider>
    </StrictMode>,
  );
}

boot();
