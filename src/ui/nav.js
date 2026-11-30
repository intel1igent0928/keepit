import { createContext, useContext } from 'react';
import { useActions } from '../store/hooks.js';
import { haptic } from '../telegram/tg.js';
import { useToast } from './Toast.jsx';
import { useT } from './hooks.js';

/** Навигация и общие листы: openTx(tx | null, type), openTemplate(tpl), go(tab, sub). */
export const NavContext = createContext(null);
export const useNav = () => useContext(NavContext);

/**
 * Сохранить / удалить элемент плана с понятной ошибкой и «Отменить» после удаления.
 * Возвращает true, если получилось (лист можно закрывать).
 */
export function useCrud() {
  const actions = useActions();
  const toast = useToast();
  const t = useT();
  return {
    save(collection, item) {
      const res = actions.upsert(collection, item);
      if (!res.ok) {
        toast.error(res.error);
        return false;
      }
      haptic('success');
      return true;
    },
    remove(collection, id) {
      const res = actions.remove(collection, id);
      if (!res.ok) return toast.error(res.error);
      haptic('warning');
      return toast.show({
        text: t('common.deleted'),
        action: { label: t('common.undo'), onClick: () => actions.upsert(collection, res.removed) },
      });
    },
    /** Выполнить действие стора; при ошибке — тост. */
    run(res, okText) {
      if (!res.ok) {
        toast.error(res.error);
        return false;
      }
      haptic('success');
      if (okText) toast.show({ text: okText });
      return true;
    },
  };
}
