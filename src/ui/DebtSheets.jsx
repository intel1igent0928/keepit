import { useActions, useStore } from '../store/hooks.js';
import { todayISO } from '../domain/dates.js';
import { formatMoney } from '../domain/money.js';
import { haptic } from '../telegram/tg.js';
import { AmountSheet } from './AmountSheet.jsx';
import { ActionSheet } from './ActionSheet.jsx';
import { FormSheet } from './FormSheet.jsx';
import { useToast } from './Toast.jsx';
import { useT } from './hooks.js';
import { useCrud } from './nav.js';
import { Glyph } from './glyphs.jsx';

/**
 * Все листы долгов в одном месте — их открывают и «Главная», и экран «Долги».
 * sheet: { kind: 'new' | 'menu' | 'repay' | 'edit', debt?, direction? } или null.
 */
export function DebtSheets({ sheet, setSheet }) {
  const { lang, currency } = useStore((s) => s.settings);
  const actions = useActions();
  const toast = useToast();
  const crud = useCrud();
  const t = useT();
  const money = (v) => formatMoney(v, currency, lang);
  const today = todayISO();
  const close = () => setSheet(null);
  if (!sheet) return null;

  const remove = (debt) => {
    const res = actions.deleteDebt(debt.id);
    if (!res.ok) return toast.error(res.error);
    haptic('warning');
    return toast.show({ text: t('common.deleted'), action: { label: t('common.undo'), onClick: () => actions.restoreDebt(res.removed) } });
  };

  if (sheet.kind === 'new') {
    return (
      <FormSheet
        title={t('debts.add')}
        initial={{ direction: sheet.direction || 'owedToMe', person: '', amount: null, dueDate: null, note: '', affectsBalance: true }}
        fields={[
          { key: 'direction', type: 'choice', label: t('debts.direction'), options: [{ value: 'owedToMe', label: <><Glyph name="arrowOut" /> {t('debts.gave')}</> }, { value: 'iOwe', label: <><Glyph name="arrowIn" /> {t('debts.took')}</> }] },
          { key: 'person', type: 'text', label: t('debts.person'), placeholder: t('debts.personPlaceholder') },
          { key: 'amount', type: 'amount', label: t('onb.rec.amount') },
          { key: 'dueDate', type: 'date', label: t('debts.dueDate'), optional: true, min: today },
          { key: 'note', type: 'text', label: t('tx.notePlaceholder'), optional: true },
          { key: 'affectsBalance', type: 'toggle', label: t('debts.affects'), hint: t('debts.affectsHint') },
        ]}
        onSubmit={(v) => {
          if (crud.run(actions.createDebt(v), t('debts.added'))) close();
        }}
        onClose={close}
      />
    );
  }

  const { debt } = sheet;
  if (sheet.kind === 'menu') {
    return (
      <ActionSheet
        title={`${debt.person} · ${money(debt.remaining)}`}
        onClose={close}
        actions={[
          !debt.closed && { icon: 'cash', label: t(debt.direction === 'iOwe' ? 'debts.repayMine' : 'debts.repayTheirs'), onClick: () => setSheet({ kind: 'repay', debt }) },
          { icon: 'edit', label: t('common.edit'), onClick: () => setSheet({ kind: 'edit', debt }) },
          !debt.closed && { icon: 'feather', label: t('debts.writeOff'), onClick: () => crud.run(actions.writeOffDebt(debt.id), t('debts.writtenOff')) },
          { icon: 'trash', label: t('common.delete'), danger: true, onClick: () => remove(debt) },
        ]}
      />
    );
  }

  if (sheet.kind === 'repay') {
    return (
      <AmountSheet
        title={debt.person}
        subtitle={t('debts.remaining', { amount: money(debt.remaining) })}
        initial={debt.remaining}
        tone={debt.direction === 'iOwe' ? 'expense' : 'income'}
        confirmText={t(debt.direction === 'iOwe' ? 'debts.btnRepaidMine' : 'debts.repaid')}
        onConfirm={(amount) => {
          close();
          const res = actions.repayDebt(debt.id, { amount });
          if (!res.ok) return toast.error(res.error);
          haptic('success');
          const rest = debt.remaining - amount;
          return toast.show({
            text: rest > 0 ? t('debts.repaidToast', { person: debt.person, amount: money(amount), rest: money(rest) }) : t('debts.closedToast', { person: debt.person }),
            action: { label: t('common.undo'), onClick: () => actions.deleteTransaction(res.tx.id) },
          });
        }}
        onClose={close}
      />
    );
  }

  if (sheet.kind === 'edit') {
    return (
      <FormSheet
        title={t('common.edit')}
        initial={{ person: debt.person, amount: debt.amount, dueDate: debt.dueDate, note: debt.note }}
        fields={[
          { key: 'person', type: 'text', label: t('debts.person') },
          { key: 'amount', type: 'amount', label: t('onb.rec.amount'), hint: debt.affectsBalance ? t('debts.editHint') : null },
          { key: 'dueDate', type: 'date', label: t('debts.dueDate'), optional: true },
          { key: 'note', type: 'text', label: t('tx.notePlaceholder'), optional: true },
        ]}
        onSubmit={(v) => {
          if (crud.run(actions.updateDebt(debt.id, v), t('tx.updated'))) close();
        }}
        onClose={close}
      />
    );
  }
  return null;
}

/** Порядок на главной: сначала просроченные, потом с ближайшим сроком, потом самые крупные. */
export function debtOrder(today) {
  return (a, b) => {
    const ao = a.dueDate && a.dueDate < today ? 0 : 1;
    const bo = b.dueDate && b.dueDate < today ? 0 : 1;
    if (ao !== bo) return ao - bo;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
    if (!!a.dueDate !== !!b.dueDate) return a.dueDate ? -1 : 1;
    return b.remaining - a.remaining;
  };
}
