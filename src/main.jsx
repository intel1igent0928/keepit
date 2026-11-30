import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App.jsx';
import { StoreContext } from './store/hooks.js';
import { createStore } from './store/store.js';
import { createActions } from './store/actions.js';
import { createLocalAdapter, createPersister, loadState } from './storage/index.js';
import { createCloudAdapter } from './storage/cloud.js';
import { cloudStorage, colorScheme, initTelegram, onThemeChange, telegramLangCode } from './telegram/tg.js';
import { createInitialState } from './domain/state.js';
import { detectLang } from './i18n/index.js';

async function boot() {
  initTelegram();
  const local = createLocalAdapter();
  const cloud = createCloudAdapter(cloudStorage());
  const saved = await loadState({ local, cloud });
  const initial = saved || createInitialState({ lang: detectLang(telegramLangCode()) });

  const persister = createPersister({ local, cloud });
  const store = createStore(initial, { onChange: (s) => persister.save(s) });
  const actions = createActions(store);
  globalThis.addEventListener?.('pagehide', () => persister.flush());

  const applyTheme = () => {
    const pref = store.get().settings.theme;
    document.documentElement.dataset.theme = pref === 'auto' ? colorScheme() : pref;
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
