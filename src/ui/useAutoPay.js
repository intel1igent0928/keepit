import { useEffect } from 'react';
import { useActions, useStore } from '../store/hooks.js';
import { formatMoney } from '../domain/money.js';
import { haptic } from '../telegram/tg.js';
import { useToast } from './Toast.jsx';
import { useT } from './hooks.js';

/**
 * Автосписание при входе в приложение и при возвращении в него (новый день, пока было свёрнуто).
 * Что списалось — тост с «Отменить»: операция убирается, а платёж снова ждёт ответа в «Нужно подтвердить».
 */
export function useAutoPay() {
  const actions = useActions();
  const toast = useToast();
  const t = useT();
  const { lang, currency } = useStore((s) => s.settings);

  useEffect(() => {
    const run = () => {
      const res = actions.runAutoPay();
      if (!res.ok || !res.confirmed?.length) return;
      haptic('success');
      const list = res.confirmed;
      const total = list.reduce((s, tx) => s + tx.amount, 0);
      const text = list.length === 1
        ? t('autopay.one', { title: list[0].title, amount: formatMoney(total, currency, lang) })
        : t('autopay.many', { n: list.length, amount: formatMoney(total, currency, lang) });
      toast.show({
        text,
        action: { label: t('common.undo'), onClick: () => list.forEach((tx) => actions.declineAutoPay(tx.planKey)) },
      });
    };
    run();
    const onVisible = () => { if (document.visibilityState === 'visible') run(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
    // Язык и валюта нужны только для текста тоста; перезапуск при их смене ничего не спишет повторно.
  }, [actions, toast, t, lang, currency]);
}
