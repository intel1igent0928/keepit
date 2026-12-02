import { useActions, useStore } from '../store/hooks.js';
import { createInitialState } from '../domain/state.js';
import { exportBackup } from '../domain/report.js';
import { todayISO } from '../domain/dates.js';
import { haptic } from '../telegram/tg.js';
import { forgetBotData } from '../notify/inbox.js';
import { saveFile } from './download.js';
import { Sheet } from './Sheet.jsx';
import { useGuard, useT } from './hooks.js';
import { Glyph } from './glyphs.jsx';

/** Ключи браузера, которые тоже начинаем с чистого листа. */
const LOCAL_KEYS = ['keepit_onboarding', 'keepit_reminders_sent'];

/**
 * «Сбросить всё»: показываем, что именно удалится, и предлагаем сначала сохранить копию.
 * После сброса — снова онбординг. Боту тоже говорим забыть расписание и необработанные траты из чата,
 * иначе он напомнил бы об удалённом платеже, а старые траты из чата вернулись бы после настройки.
 */
export function ResetSheet({ onClose }) {
  const state = useStore((s) => s);
  const actions = useActions();
  const t = useT();
  const guard = useGuard(1500);
  const { lang } = state.settings;
  const counts = [
    [t('reset.tx'), state.transactions.length],
    [t('reset.plans'), state.incomePlans.length + state.recurring.length + state.dailyBudgets.length + state.plannedPayments.length],
    [t('reset.goals'), state.goals.length],
    [t('reset.debts'), state.debts.length],
    [t('reset.quick'), state.templates.length],
    [t('reset.events'), state.events.length],
  ].filter(([, n]) => n > 0);

  const wipe = async () => {
    for (const key of LOCAL_KEYS) {
      try {
        globalThis.localStorage?.removeItem(key);
      } catch {
        /* приватный режим */
      }
    }
    haptic('warning');
    forgetBotData().catch(() => {});
    actions.replaceState(createInitialState({ lang }));
  };

  const saveThenWipe = guard(async () => {
    const res = await saveFile(`keepit-backup-${todayISO()}.json`, exportBackup(state), 'application/json');
    if (res === 'cancelled') return; // копию не сохранили — ничего не удаляем
    await wipe();
  });

  return (
    <Sheet title={t('reset.title')} onClose={onClose}>
      <div className="reset-warn">
        <Glyph name="alert" />
        <span>{t('reset.warn')}</span>
      </div>
      {counts.length > 0 && (
        <div className="card list reset-list">
          {counts.map(([label, n]) => (
            <div key={label} className="row"><span>{label}</span><span className="val">{n}</span></div>
          ))}
        </div>
      )}
      <div className="sheet-actions stack">
        <button type="button" className="btn primary block" onClick={saveThenWipe}>
          <Glyph name="download" /> {t('reset.saveAndReset')}
        </button>
        <button type="button" className="btn ghost danger block" onClick={guard(wipe)}>
          <Glyph name="trash" /> {t('reset.now')}
        </button>
        <button type="button" className="btn ghost block" onClick={onClose}>{t('common.cancel')}</button>
      </div>
    </Sheet>
  );
}
