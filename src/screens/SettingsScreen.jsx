import { useRef, useState } from 'react';
import { useActions, useStore } from '../store/hooks.js';
import { CURRENCIES } from '../domain/money.js';
import { createInitialState } from '../domain/state.js';
import { exportBackup, parseBackup } from '../domain/report.js';
import { todayISO } from '../domain/dates.js';
import { LANGS } from '../i18n/index.js';
import { confirmDialog, haptic } from '../telegram/tg.js';
import { BACKEND_URL, sendFeedback } from '../api.js';
import { Choice } from '../ui/fields.jsx';
import { useToast } from '../ui/Toast.jsx';
import { useGuard, useT } from '../ui/hooks.js';
import { saveFile } from '../ui/download.js';
import { SubHeader } from './MoreScreen.jsx';

/**
 * 5.7 Настройки: язык, тема, валюта (без удаления данных!), резервная копия, сброс, отзыв.
 */
export function SettingsScreen({ onBack }) {
  const state = useStore((s) => s);
  const actions = useActions();
  const toast = useToast();
  const t = useT();
  const guard = useGuard();
  const { lang, theme, currency } = state.settings;
  const fileInput = useRef(null);
  const [feedback, setFeedback] = useState('');
  const [sending, setSending] = useState(false);

  // Баг #17: раньше смена валюты стирала все данные. Теперь меняется только значок.
  const changeCurrency = async (code) => {
    if (code === currency) return;
    if (!(await confirmDialog(t('settings.currencyChange')))) return;
    actions.updateSettings({ currency: code });
    toast.show({ text: t('settings.currencyChanged', { code }) });
  };

  const backup = guard(async () => {
    const res = await saveFile(`keepit-backup-${todayISO()}.json`, exportBackup(state), 'application/json');
    if (res !== 'cancelled') toast.show({ text: t('settings.backupSaved') });
  });

  const restore = async (file) => {
    if (!file) return;
    try {
      const next = parseBackup(await file.text());
      if (!(await confirmDialog(t('settings.restoreConfirm')))) return;
      actions.replaceState(next);
      haptic('success');
      toast.show({ text: t('settings.restored', { n: next.transactions.length }) });
    } catch (e) {
      toast.error(e?.code ? e : { code: 'backup_invalid' });
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const reset = async () => {
    if (!(await confirmDialog(t('settings.resetConfirm')))) return;
    actions.replaceState(createInitialState({ lang }));
  };

  const send = guard(async () => {
    const text = feedback.trim();
    if (!text) return;
    setSending(true);
    const res = await sendFeedback(text);
    setSending(false);
    if (res.ok) {
      setFeedback('');
      haptic('success');
      toast.show({ text: t('settings.feedbackThanks') });
    } else {
      toast.error(t('settings.feedbackFailed', { error: res.error }));
    }
  });

  return (
    <>
      <SubHeader title={t('more.settings')} onBack={onBack} />

      <div className="field-label">{t('onb.welcome.lang')}</div>
      <Choice value={lang} onChange={(code) => actions.updateSettings({ lang: code })} options={LANGS.map((l) => ({ value: l.code, label: `${l.flag} ${l.label}` }))} />

      <div className="field-label">{t('onb.welcome.theme')}</div>
      <Choice
        value={theme}
        onChange={(value) => actions.updateSettings({ theme: value })}
        options={[
          { value: 'auto', label: `✨ ${t('onb.theme.auto')}` },
          { value: 'light', label: `☀️ ${t('onb.theme.light')}` },
          { value: 'dark', label: `🌙 ${t('onb.theme.dark')}` },
        ]}
      />

      <div className="field-label">{t('onb.welcome.currency')}</div>
      <Choice value={currency} onChange={changeCurrency} options={Object.keys(CURRENCIES).map((c) => ({ value: c, label: c }))} />
      <div className="field-hint">{t('settings.currencyHint')}</div>

      <div className="h2">{t('settings.data')}</div>
      <div className="card list">
        <button type="button" className="tx-row" onClick={backup}>
          <span className="tx-icon">💾</span>
          <span className="tx-main"><span className="tx-title">{t('settings.backup')}</span><span className="tx-sub">{t('settings.backupHint')}</span></span>
        </button>
        <button type="button" className="tx-row" onClick={() => fileInput.current?.click()}>
          <span className="tx-icon">📂</span>
          <span className="tx-main"><span className="tx-title">{t('settings.restore')}</span><span className="tx-sub">{t('settings.restoreHint')}</span></span>
        </button>
        <button type="button" className="tx-row" onClick={reset}>
          <span className="tx-icon">♻️</span>
          <span className="tx-main"><span className="tx-title neg">{t('settings.reset')}</span><span className="tx-sub">{t('settings.resetHint')}</span></span>
        </button>
      </div>
      <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(e) => restore(e.target.files?.[0])} />

      <div className="h2">💡 {t('settings.feedback')}</div>
      <textarea
        className="note-input textarea"
        rows={4}
        maxLength={2000}
        value={feedback}
        placeholder={t('settings.feedbackPlaceholder')}
        onChange={(e) => setFeedback(e.target.value)}
        disabled={!BACKEND_URL}
      />
      <button type="button" className="btn primary block" disabled={!BACKEND_URL || !feedback.trim() || sending} onClick={send}>
        {sending ? t('common.loading') : `📤 ${t('settings.feedbackSend')}`}
      </button>
      {!BACKEND_URL && <div className="field-hint">{t('settings.feedbackOff')}</div>}

      <p className="hint center">KeepIt 3.0 · {t('settings.localData')}</p>
    </>
  );
}
