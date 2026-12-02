import { useActions, useStore } from '../store/hooks.js';
import { findCategory } from '../domain/categories.js';
import { formatMoney, formatShort } from '../domain/money.js';
import { categoryName } from '../i18n/index.js';
import { haptic } from '../telegram/tg.js';
import { AmountSheet } from './AmountSheet.jsx';
import { useToast } from './Toast.jsx';
import { useGuard, useLongPress, useT } from './hooks.js';
import { txView } from './txView.js';
import { categoryIcon, Glyph, IconTile } from './glyphs.jsx';

const tplIcon = (state, tpl) => (tpl.categoryId ? categoryIcon(findCategory(state, tpl.categoryId)) : tpl.icon);

export const templateName = (state, tpl, lang) => tpl.name || categoryName(findCategory(state, tpl.categoryId), lang);

/** Записать трату по шаблону и показать «🍽 Обед −35 000 · Отменить». */
export function useApplyTemplate() {
  const actions = useActions();
  const toast = useToast();
  const t = useT();
  const state = useStore((s) => s);
  return (tpl, overrides) => {
    const res = actions.applyTemplate(tpl.id, overrides);
    if (!res.ok) return toast.error(res.error);
    haptic('success');
    const view = txView(state, res.tx, state.settings.lang);
    return toast.show({
      text: `${view.title} ${view.amountText}`,
      action: { label: t('common.undo'), onClick: () => actions.deleteTransaction(res.tx.id) },
    });
  };
}

function TemplateChip({ tpl, onPress, onLongPress }) {
  const state = useStore((s) => s);
  const { lang } = state.settings;
  const press = useLongPress({ onPress, onLongPress });
  return (
    <button type="button" className="tpl" {...press}>
      <IconTile icon={tplIcon(state, tpl)} />
      <span>
        <span className="tpl-name">{templateName(state, tpl, lang)}</span>
        <span className="tpl-amount">{formatMoney(tpl.amount, state.settings.currency, lang)}</span>
      </span>
    </button>
  );
}

/**
 * Быстрые траты (3.3): тап = запись в один тап, долгое нажатие = открыть с правкой суммы.
 * Шаблоны появляются из истории («В быстрые траты» в любой трате) или создаются сами — «＋» в конце ряда.
 */
export function QuickTemplates({ onEdit, onCreate }) {
  const templates = useStore((s) => s.templates);
  const t = useT();
  const guard = useGuard(800);
  const apply = useApplyTemplate();

  if (!templates.length) {
    return (
      <button type="button" className="card goal-cta quick-cta" onClick={onCreate}>
        <IconTile icon="bolt" tone="peach" />
        <span className="tx-main">
          <span className="tx-title">{t('quick.createFirst')}</span>
          <span className="tx-sub wrap">{t('quick.createFirstHint')}</span>
        </span>
        <span className="chevron">›</span>
      </button>
    );
  }
  return (
    <>
      <div className="tpl-row">
        {templates.map((tpl) => (
          <TemplateChip key={tpl.id} tpl={tpl} onPress={guard(() => apply(tpl))} onLongPress={() => { haptic('medium'); onEdit(tpl); }} />
        ))}
        {onCreate && (
          <button type="button" className="tpl tpl-add" onClick={onCreate} aria-label={t('quick.create')}>
            <span className="tpl-add-icon"><Glyph name="plus" /></span>
            <span className="tpl-name">{t('quick.create')}</span>
          </button>
        )}
      </div>
    </>
  );
}

/** Долгое нажатие на шаблон: «Обед — сумма в этот раз» + удалить шаблон. */
export function TemplateSheet({ tpl, onClose }) {
  const state = useStore((s) => s);
  const actions = useActions();
  const toast = useToast();
  const t = useT();
  const guard = useGuard();
  const apply = useApplyTemplate();
  const { lang, currency } = state.settings;
  const name = templateName(state, tpl, lang);

  const remove = guard(() => {
    const res = actions.remove('templates', tpl.id);
    if (!res.ok) return toast.error(res.error);
    onClose();
    return toast.show({
      text: t('quick.removed'),
      action: { label: t('common.undo'), onClick: () => actions.upsert('templates', res.removed) },
    });
  });

  return (
    <AmountSheet
      title={name}
      subtitle={t('quick.thisTime', { amount: formatMoney(tpl.amount, currency, lang) })}
      initial={tpl.amount}
      confirmText={t('quick.record')}
      onConfirm={(amount) => {
        onClose();
        apply(tpl, { amount });
      }}
      onClose={onClose}
    >
      <div className="sheet-actions">
        <button type="button" className="btn ghost danger" onClick={remove}>
          <Glyph name="trash" /> {t('quick.delete')}
        </button>
      </div>
    </AmountSheet>
  );
}
