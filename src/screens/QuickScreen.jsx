import { useMemo, useState } from 'react';
import { useStore } from '../store/hooks.js';
import { findCategory } from '../domain/categories.js';
import { todayISO } from '../domain/dates.js';
import { formatMoney } from '../domain/money.js';
import { suggestTemplates } from '../domain/quick.js';
import { categoryName } from '../i18n/index.js';
import { ActionSheet } from '../ui/ActionSheet.jsx';
import { TemplateSheet, templateName, useApplyTemplate } from '../ui/QuickTemplates.jsx';
import { useToast } from '../ui/Toast.jsx';
import { Empty } from '../ui/TxList.jsx';
import { useGuard, useT } from '../ui/hooks.js';
import { useCrud } from '../ui/nav.js';
import { Glyph, IconTile, categoryIcon } from '../ui/glyphs.jsx';
import { SubHeader } from './MoreScreen.jsx';
import { PlanForm } from './PlansScreen.jsx';

/**
 * «Быстрые траты» — свой экран: создать, изменить, удалить, записать в одно касание.
 * Ниже — подсказки из истории: что уже повторялось, можно сделать быстрым одним тапом.
 */
export function QuickScreen({ onBack }) {
  const state = useStore((s) => s);
  const t = useT();
  const crud = useCrud();
  const toast = useToast();
  const guard = useGuard(800);
  const apply = useApplyTemplate();
  const { lang, currency } = state.settings;
  const money = (v) => formatMoney(v, currency, lang);
  const today = todayISO();
  const suggestions = useMemo(() => suggestTemplates(state, today), [state, today]);
  const [sheet, setSheet] = useState(null); // { kind: 'form'|'menu'|'amount', tpl }
  const close = () => setSheet(null);
  const create = () => setSheet({ kind: 'form', tpl: null });

  return (
    <>
      <SubHeader
        title={t('quick.title')}
        onBack={onBack}
        right={<button type="button" className="link" onClick={create}>＋ {t('quick.create')}</button>}
      />
      <p className="hint">{t('quick.screenHint')}</p>

      {state.templates.length === 0 ? (
        <Empty icon="bolt" text={t('quick.emptyScreen')} action={<button type="button" className="btn primary" onClick={create}><Glyph name="plus" /> {t('quick.create')}</button>} />
      ) : (
        <div className="card list">
          {state.templates.map((tpl) => {
            const category = findCategory(state, tpl.categoryId);
            return (
              <div key={tpl.id} className="tx-row quick-row">
                <button type="button" className="quick-main" onClick={() => setSheet({ kind: 'menu', tpl })}>
                  <IconTile icon={categoryIcon(category)} />
                  <span className="tx-main">
                    <span className="tx-title">{templateName(state, tpl, lang)}</span>
                    <span className="tx-sub">{tpl.name ? `${categoryName(category, lang)} · ${money(tpl.amount)}` : money(tpl.amount)}</span>
                  </span>
                </button>
                <button type="button" className="debt-quick" onClick={guard(() => apply(tpl))}>
                  <Glyph name="bolt" />{t('quick.record')}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {suggestions.length > 0 && (
        <>
          <div className="h2">{t('quick.suggest')}</div>
          <p className="hint tight">{t('quick.suggestHint')}</p>
          <div className="suggest-row">
            {suggestions.map((s) => {
              const category = findCategory(state, s.categoryId);
              return (
                <button
                  key={`${s.categoryId}|${s.amount}|${s.name}`}
                  type="button"
                  className="suggest-chip"
                  onClick={() => {
                    const tpl = { name: s.name, amount: s.amount, categoryId: s.categoryId, accountId: 'wallet', icon: categoryIcon(category) };
                    if (crud.save('templates', tpl)) toast.show({ text: t('quick.created') });
                  }}
                >
                  <Glyph name="plus" />
                  <span>{s.name || categoryName(category, lang)}</span>
                  <b>{money(s.amount)}</b>
                  <span className="suggest-count">×{s.count}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {sheet?.kind === 'form' && <PlanForm kind="templates" item={sheet.tpl} onClose={close} />}
      {sheet?.kind === 'amount' && <TemplateSheet tpl={sheet.tpl} onClose={close} />}
      {sheet?.kind === 'menu' && (
        <ActionSheet
          title={`${templateName(state, sheet.tpl, lang)} · ${money(sheet.tpl.amount)}`}
          onClose={close}
          actions={[
            { icon: 'bolt', label: t('quick.recordNow', { amount: money(sheet.tpl.amount) }), onClick: () => apply(sheet.tpl) },
            { icon: 'cash', label: t('quick.otherAmount'), onClick: () => setSheet({ kind: 'amount', tpl: sheet.tpl }) },
            { icon: 'edit', label: t('common.edit'), onClick: () => setSheet({ kind: 'form', tpl: sheet.tpl }) },
            { icon: 'trash', label: t('quick.delete'), danger: true, onClick: () => crud.remove('templates', sheet.tpl.id) },
          ]}
        />
      )}
    </>
  );
}
