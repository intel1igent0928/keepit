import { useEffect, useRef } from 'react';
import { useStoreApi } from '../store/hooks.js';
import { syncInbox } from '../notify/inbox.js';
import { useToast } from './Toast.jsx';
import { useT } from './hooks.js';

/**
 * Связь с чатом бота:
 *  1) при запуске и при возвращении в приложение — забрать «входящие» (траты из чата, ответы на вопросы);
 *  2) один раз после этого — ссылки из кнопок бота:
 *       ?tx=<id>    «Изменить» под тратой из чата → открыть эту операцию (сумму, категорию, удалить);
 *       ?plan=<key> «Другая сумма» под вопросом «Оплатил?» → лист подтверждения с суммой.
 * Параметры убираем из адреса, чтобы при перезагрузке лист не открывался снова (хэш Telegram не трогаем).
 */
export function useBotSync({ openTx, openPlan }) {
  const { store, actions } = useStoreApi();
  const toast = useToast();
  const t = useT();
  const linksDone = useRef(false);
  const handlers = useRef({ openTx, openPlan });
  handlers.current = { openTx, openPlan };

  useEffect(() => {
    let alive = true;
    const run = async () => {
      const out = await syncInbox(store, actions).catch(() => null);
      if (!alive) return;
      if (out?.added) toast.show({ text: t('inbox.added', { n: out.added }) });
      else if (out?.changed) toast.show({ text: t('inbox.changed', { n: out.changed }) });
      if (!linksDone.current) {
        linksDone.current = true;
        openLinks(store, handlers.current);
      }
    };
    run();
    const onVisible = () => { if (document.visibilityState === 'visible') run(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [store, actions, toast, t]);
}

function openLinks(store, { openTx, openPlan }) {
  const loc = globalThis.location;
  if (!loc) return;
  const params = new URLSearchParams(loc.search);
  const txId = params.get('tx');
  const planKey = params.get('plan');
  if (!txId && !planKey) return;
  params.delete('tx');
  params.delete('plan');
  const query = params.toString();
  globalThis.history?.replaceState(null, '', `${loc.pathname}${query ? `?${query}` : ''}${loc.hash}`);
  if (txId) {
    const tx = store.get().transactions.find((x) => x.id === txId);
    if (tx) openTx(tx);
  } else if (planKey) {
    openPlan(planKey);
  }
}
