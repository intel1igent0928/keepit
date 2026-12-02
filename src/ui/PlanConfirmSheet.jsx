import { useEffect, useMemo } from 'react';
import { useActions, useStore } from '../store/hooks.js';
import { todayISO } from '../domain/dates.js';
import { findPlanItem } from '../domain/plan.js';
import { formatMoney } from '../domain/money.js';
import { haptic } from '../telegram/tg.js';
import { AmountSheet } from './AmountSheet.jsx';
import { useToast } from './Toast.jsx';
import { useT } from './hooks.js';

/**
 * «Другая сумма» из вопроса бота («Интернет оплатил?»): сумма платежа с клавиатурой.
 * Уже отмечено (в чате или в приложении) — просто сообщаем об этом.
 */
export function PlanConfirmSheet({ planKey, onClose }) {
  const state = useStore((s) => s);
  const actions = useActions();
  const toast = useToast();
  const t = useT();
  const { lang, currency } = state.settings;
  const item = useMemo(() => findPlanItem(state, planKey, todayISO()), [state, planKey]);
  const open = item && ['due', 'overdue', 'upcoming', 'snoozed'].includes(item.status);

  useEffect(() => {
    if (open) return;
    toast.show({ text: t('plan.alreadyDone') });
    onClose();
    // Проверяем один раз при открытии: после подтверждения лист закрывается сам.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const income = item.kind === 'income';
  const verb = income ? 'income' : 'pay';
  return (
    <AmountSheet
      title={item.title}
      subtitle={t('plan.plannedAmount', { amount: formatMoney(item.amount, currency, lang) })}
      initial={item.amount}
      tone={income ? 'income' : 'expense'}
      confirmText={t(`plan.btn.${verb}`)}
      onConfirm={(amount) => {
        onClose();
        const res = actions.confirmPlanItem(planKey, { amount });
        if (!res.ok) return toast.error(res.error);
        haptic('success');
        return toast.show({
          text: `${item.title} ${income ? '+' : '−'}${formatMoney(res.tx.amount, currency, lang)}`,
          action: { label: t('common.undo'), onClick: () => actions.deleteTransaction(res.tx.id) },
        });
      }}
      onClose={onClose}
    />
  );
}
