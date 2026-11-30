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
import { createInitialState } from './domain/state.js';
import { detectLang } from './i18n/index.js';
import { startReminderSync } from './notify/sync.js';

async function boot() {
  // Разработка: ?tg=1 — имитация Telegram (нижняя кнопка, «Назад», облако). В продакшн не попадает.
  if (import.meta.env.DEV && new URLSearchParams(globalThis.location?.search).has('tg')) {
    (await import('./telegram/mock.js')).installTelegramMock();
  }
  initTelegram();
  const local = createLocalAdapter();
  const cloud = createCloudAdapter(cloudStorage());
  const saved = await loadState({ local, cloud });
  const initial = saved || createInitialState({ lang: detectLang(telegramLangCode()) });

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
