import { createContext, useContext, useSyncExternalStore } from 'react';

export const StoreContext = createContext(null);

/** Подписка компонента на часть состояния: const tx = useStore(s => s.transactions). */
export function useStore(selector = (s) => s) {
  const { store } = useContext(StoreContext);
  return useSyncExternalStore(store.subscribe, () => selector(store.get()));
}

export function useActions() {
  return useContext(StoreContext).actions;
}

/** Само хранилище и действия — для эффектов вне рендера (синхронизация с ботом). */
export function useStoreApi() {
  return useContext(StoreContext);
}
