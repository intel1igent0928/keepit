import { useCallback, useState } from 'react';
import { useActions, useStore } from '../store/hooks.js';
import { categoriesFor, templateFromTransaction } from '../domain/categories.js';
import { categoryIcon, Glyph, IconTile } from './glyphs.jsx';
import { addDays, todayISO } from '../domain/dates.js';
import { formatMoney } from '../domain/money.js';
import { accountName, categoryName } from '../i18n/index.js';
import { confirmDialog, haptic } from '../telegram/tg.js';
import { inputToMinor } from './amountInput.js';
import { checkDraft, dateChoice, draftFromTx, draftToInput, flipTransfer, newDraft, withType } from './draft.js';
import { AmountDisplay, Keypad } from './AmountPad.jsx';
import { Sheet } from './Sheet.jsx';
import { useToast } from './Toast.jsx';
import { useGuard, useMainButton, useT } from './hooks.js';
import { txView } from './txView.js';

const TYPES = ['expense', 'income', 'transfer'];
const SIGN = { expense: '−', income: '+', transfer: '', allocate: '' };

/**
 * Лист «Операция» (3.2 / 3.4): новая трата, доход, перевод — или правка существующей.
 * Сохранить — Telegram MainButton (вне Telegram — своя кнопка). Удаление — с «Отменить» на 5 секунд.
 */
export function TxSheet({ tx = null, initialType = 'expense', extra = {}, onClose }) {
  const state = useStore((s) => s);
  const actions = useActions();
  const toast = useToast();
  const t = useT();
  const guard = useGuard();
  const { lang, currency } = state.settings;
  const today = todayISO();

  // extra — подстановки для новой операции: «Пополнить копилку» (перевод в цель), «Пришли деньги» (доход) и т. п.
  const [draft, setDraft] = useState(() => (tx ? draftFromTx(state, tx) : { ...newDraft(state, { type: initialType, todayIso: today }), ...extra }));
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const updateAmount = useCallback((fn) => setDraft((d) => ({ ...d, amount: fn(d.amount) })), []);
  const minor = inputToMinor(draft.amount);
  const locked = Boolean(draft.debtId); // операции долга меняются на экране долгов (Фаза 5)
  const acc = (id) => state.accounts.find((a) => a.id === id);

  const save = guard(async () => {
    const check = checkDraft(state, draft, today);
    if (check.error) return toast.error({ code: check.error });
    if (check.warnNegative && !(await confirmDialog(t('warn.goNegative')))) return undefined;
    const input = draftToInput(draft);
    const res = draft.editing ? actions.updateTransaction(draft.id, input) : actions.addTransaction(input);
    if (!res.ok) return toast.error(res.error);
    haptic('success');
    onClose();
    if (draft.editing) return toast.show({ text: t('tx.updated') });
    const view = txView(state, res.tx, lang);
    return toast.show({
      text: `${view.title} ${view.amountText}`,
      action: { label: t('common.undo'), onClick: () => actions.deleteTransaction(res.tx.id) },
    });
  });

  const remove = guard(() => {
    const res = actions.deleteTransaction(draft.id);
    if (!res.ok) return toast.error(res.error);
    haptic('warning');
    onClose();
    return toast.show({
      text: t('common.deleted'),
      action: { label: t('common.undo'), onClick: () => actions.restoreTransactions([res.removed]) },
    });
  });

  const makeTemplate = guard(() => {
    const saved = state.transactions.find((x) => x.id === draft.id);
    if (!saved) return undefined;
    const tpl = templateFromTransaction(state, saved);
    const exists = state.templates.some((x) => x.categoryId === tpl.categoryId && x.amount === tpl.amount && (x.name || '') === tpl.name);
    if (exists) return toast.show({ text: t('quick.exists') });
    const res = actions.upsert('templates', tpl);
    if (!res.ok) return toast.error(res.error);
    haptic('success');
    return toast.show({ text: t('quick.added') });
  });

  const saveText = minor > 0 ? `${t('common.save')} · ${formatMoney(minor, currency, lang)}` : t('common.save');
  const native = useMainButton({ text: saveText, onClick: save, enabled: minor > 0 });

  const categories = draft.type === 'expense' || draft.type === 'income' ? categoriesFor(state, draft.type) : [];
  const goals = state.goals;
  const toSavings = draft.type === 'transfer' && acc(draft.toAccountId)?.type === 'savings';
  const fromSavings = draft.type === 'transfer' && acc(draft.accountId)?.type === 'savings';
  const day = dateChoice(draft.date, today);

  return (
    <Sheet label={draft.editing ? t('tx.editTitle') : t('tx.newTitle')} title={draft.editing ? t('tx.editTitle') : null} onClose={onClose}>
      {!draft.editing && (
        <div className="segmented" role="tablist">
          {TYPES.map((type) => (
            <button
              key={type}
              type="button"
              role="tab"
              aria-selected={draft.type === type}
              className={draft.type === type ? `active ${type}` : ''}
              onClick={() => setDraft((d) => withType(state, d, type))}
            >
              {t(`tx.${type}`)}
            </button>
          ))}
        </div>
      )}

      <AmountDisplay value={draft.amount} currency={currency} lang={lang} tone={draft.type} sign={SIGN[draft.type]} />

      {locked && <p className="sheet-sub">{t('tx.debtLocked')}</p>}

      {!locked && categories.length > 0 && (
        <div className="cat-row" role="listbox" aria-label={t('tx.category')}>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              role="option"
              aria-selected={draft.categoryId === c.id}
              className={`cat${draft.categoryId === c.id ? ' active' : ''}`}
              onClick={() => {
                haptic('select');
                set({ categoryId: c.id });
              }}
            >
              <IconTile icon={categoryIcon(c)} className="ic-cat" />
              <span className="cat-name">{categoryName(c, lang)}</span>
            </button>
          ))}
        </div>
      )}

      {draft.type === 'transfer' && (
        <div className="chips">
          <button type="button" className={`chip${toSavings ? ' active' : ''}`} onClick={() => !toSavings && setDraft(flipTransfer)}>
            <Glyph name="piggy" /> {t('tx.toSavings')}
          </button>
          <button type="button" className={`chip${fromSavings ? ' active' : ''}`} onClick={() => !fromSavings && setDraft(flipTransfer)}>
            <Glyph name="wallet" /> {t('tx.fromSavings')}
          </button>
        </div>
      )}
      {draft.type === 'transfer' && goals.length > 0 && (
        <div className="chips">
          <button type="button" className={`chip${!draft.goalId ? ' active' : ''}`} onClick={() => set({ goalId: null })}>
            {t('tx.noGoal')}
          </button>
          {goals.map((g) => (
            <button key={g.id} type="button" className={`chip${draft.goalId === g.id ? ' active' : ''}`} onClick={() => set({ goalId: g.id })}>
              <Glyph name={g.icon} /> {g.name}
            </button>
          ))}
        </div>
      )}

      <div className="chips nowrap meta-row">
        <button type="button" className={`chip${day === 'today' ? ' active' : ''}`} onClick={() => set({ date: today })}>
          {t('rel.today')}
        </button>
        <button type="button" className={`chip${day === 'yesterday' ? ' active' : ''}`} onClick={() => set({ date: addDays(today, -1) })}>
          {t('rel.yesterday')}
        </button>
        <label className={`chip date-chip${day === 'other' ? ' active' : ''}`} title={t('tx.otherDate')}>
          <Glyph name="calendar" />{day === 'other' ? ` ${draft.date.split('-').reverse().slice(0, 2).join('.')}` : ''}
          <input
            type="date"
            value={draft.date}
            max={draft.planKey ? undefined : today}
            onChange={(e) => e.target.value && set({ date: e.target.value })}
            aria-label={t('tx.otherDate')}
          />
        </label>
        {(draft.type === 'expense' || draft.type === 'income') && !locked && (
          <button
            type="button"
            className="chip"
            onClick={() => {
              const ids = state.accounts.map((a) => a.id);
              set({ accountId: ids[(ids.indexOf(draft.accountId) + 1) % ids.length] });
            }}
          >
            <Glyph name={acc(draft.accountId)?.type === 'savings' ? 'piggy' : 'wallet'} /> {accountName(acc(draft.accountId), lang)}
          </button>
        )}
      </div>

      <input
        className="note-input"
        type="text"
        value={draft.note}
        maxLength={80}
        placeholder={t('tx.notePlaceholder')}
        onChange={(e) => set({ note: e.target.value })}
        enterKeyHint="done"
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />

      {!locked && <Keypad onChange={updateAmount} currency={currency} lang={lang} onEnter={save} />}

      {draft.editing && (
        <div className="sheet-actions">
          {draft.type === 'expense' && !locked && (
            <button type="button" className="btn ghost" onClick={makeTemplate}>
              <Glyph name="bolt" /> {t('quick.make')}
            </button>
          )}
          {!locked && (
            <button type="button" className="btn ghost danger" onClick={remove}>
              <Glyph name="trash" /> {t('common.delete')}
            </button>
          )}
        </div>
      )}

      {!native && (
        <button type="button" className="btn primary block" disabled={!(minor > 0)} onClick={save}>
          {saveText}
        </button>
      )}
    </Sheet>
  );
}
