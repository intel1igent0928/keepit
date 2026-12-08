import { useRef, useState } from 'react';
import { useActions, useStore } from '../store/hooks.js';
import { exportBackup, parseBackup } from '../domain/report.js';
import { withLightDefault } from '../domain/state.js';
import { todayISO } from '../domain/dates.js';
import { confirmDialog, haptic } from '../telegram/tg.js';
import { BACKEND_URL, sendFeedback } from '../api.js';
import { useToast } from '../ui/Toast.jsx';
import { useGuard, useT } from '../ui/hooks.js';
import { saveFile } from '../ui/download.js';
import { SubHeader } from './MoreScreen.jsx';
import { NOTIFY_KINDS, notifySettings } from '../notify/reminders.js';
import { Glyph, IconTile } from '../ui/glyphs.jsx';
import { ResetSheet } from '../ui/ResetSheet.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { PickSheet, Row, currencyOptions as currencyList, langOptions } from '../ui/PickSheet.jsx';
import { LogoMark } from '../ui/Band.jsx';

const THEME_ICON = { light: 'sun', dark: 'moon', auto: 'auto' };

/** Иконка и цвет для каждого вида напоминаний. */
const KIND_ICON = {
  salary: ['salary', 'apricot'], payments: ['receipt', 'sand'], evening: ['moon', 'lilac'], nudge: ['clock', 'sky'], weekly: ['chart', 'mint'],
  over: ['alert', 'rose'], debts: ['swap', 'peach'], events: ['cake', 'rose'],
};

/** Строка с переключателем: нажимается целиком. */
function ToggleRow({ icon, tone, title, sub, checked, onChange }) {
  return (
    <label className="tx-row set-row">
      <IconTile icon={icon} tone={tone} />
      <span className="tx-main">
        <span className="tx-title">{title}</span>
        {sub && <span className="tx-sub wrap">{sub}</span>}
      </span>
      <input type="checkbox" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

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
  const notify = notifySettings(state);
  const setNotify = (patch) => actions.updateSettings({ notify: { ...notify, ...patch } });
  const [feedback, setFeedback] = useState('');
  const [sending, setSending] = useState(false);
  const [sheet, setSheet] = useState(null); // 'lang' | 'theme' | 'currency' | 'feedback' | 'reset'
  const close = () => setSheet(null);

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
      const next = withLightDefault(parseBackup(await file.text()));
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

  const send = guard(async () => {
    const text = feedback.trim();
    if (!text) return;
    setSending(true);
    const res = await sendFeedback(text);
    setSending(false);
    if (res.ok) {
      setFeedback('');
      setSheet(null);
      haptic('success');
      toast.show({ text: t('settings.feedbackThanks') });
    } else {
      toast.error(t('settings.feedbackFailed', { error: res.error }));
    }
  });

  const themeOptions = ['light', 'dark', 'auto'].map((v) => ({ value: v, label: t(`onb.theme.${v}`), mark: <Glyph name={THEME_ICON[v]} /> }));
  const currencyOptions = currencyList(t);
  const labelOf = (options, value) => options.find((o) => o.value === value)?.label;

  return (
    <>
      <SubHeader title={t('more.settings')} onBack={onBack} />

      <div className="card list">
        <Row icon="globe" tone="sky" title={t('onb.welcome.lang')} value={labelOf(langOptions, lang)} onClick={() => setSheet('lang')} />
        <Row icon={THEME_ICON[theme] || 'sun'} tone="apricot" title={t('onb.welcome.theme')} value={labelOf(themeOptions, theme)} onClick={() => setSheet('theme')} />
        <Row icon="coins" tone="mint" title={t('onb.welcome.currency')} value={currency} onClick={() => setSheet('currency')} />
      </div>

      <div className="h2">{t('settings.payments')}</div>
      <div className="card list">
        <ToggleRow
          icon="repeat"
          tone="sand"
          title={t('settings.autoPay')}
          sub={t('settings.autoPayHint')}
          checked={state.settings.autoPay !== false}
          onChange={(on) => actions.updateSettings(on ? { autoPay: true, autoPaySince: todayISO() } : { autoPay: false })}
        />
      </div>

      <div className="h2">{t('settings.notify')}</div>
      <div className="card list">
        <ToggleRow icon="bell" tone="peach" title={t('settings.notifyOn')} checked={notify.enabled} onChange={(on) => setNotify({ enabled: on })} />
        {notify.enabled && NOTIFY_KINDS.map((k) => (
          <ToggleRow
            key={k}
            icon={KIND_ICON[k][0]}
            tone={KIND_ICON[k][1]}
            title={t(`settings.notify.${k}`)}
            checked={notify.kinds[k]}
            onChange={(on) => setNotify({ kinds: { ...notify.kinds, [k]: on } })}
          />
        ))}
      </div>
      <div className="field-hint">{BACKEND_URL ? t('settings.notifyHint') : t('settings.notifyOff')}</div>

      <div className="h2">{t('settings.data')}</div>
      <div className="card list">
        <Row icon="download" tone="sky" title={t('settings.backup')} sub={t('settings.backupHint')} onClick={backup} />
        <Row icon="folder" tone="apricot" title={t('settings.restore')} sub={t('settings.restoreHint')} onClick={() => fileInput.current?.click()} />
        <Row icon="trash" tone="rose" danger title={t('reset.button')} sub={t('reset.hint')} onClick={() => setSheet('reset')} />
      </div>
      <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(e) => restore(e.target.files?.[0])} />

      <div className="card list set-single">
        <Row icon="send" tone="lilac" title={t('settings.feedback')} sub={t('settings.feedbackPlaceholder')} onClick={() => setSheet('feedback')} />
      </div>

      <div className="set-about">
        <LogoMark size={44} />
        <b>KeepIt 3.0</b>
        <span>{t('settings.localData')}</span>
      </div>

      {sheet === 'lang' && (
        <PickSheet title={t('onb.welcome.lang')} value={lang} options={langOptions} onPick={(code) => actions.updateSettings({ lang: code })} onClose={close} />
      )}
      {sheet === 'theme' && (
        <PickSheet title={t('onb.welcome.theme')} value={theme} options={themeOptions} onPick={(v) => actions.updateSettings({ theme: v })} onClose={close} />
      )}
      {sheet === 'currency' && (
        <PickSheet title={t('onb.welcome.currency')} hint={t('settings.currencyHint')} value={currency} options={currencyOptions} onPick={changeCurrency} onClose={close} />
      )}
      {sheet === 'feedback' && (
        <Sheet title={t('settings.feedback')} onClose={close}>
          <textarea
            className="note-input textarea"
            rows={5}
            maxLength={2000}
            value={feedback}
            placeholder={t('settings.feedbackPlaceholder')}
            onChange={(e) => setFeedback(e.target.value)}
            disabled={!BACKEND_URL}
          />
          {!BACKEND_URL && <div className="field-hint">{t('settings.feedbackOff')}</div>}
          <button type="button" className="btn primary block" disabled={!BACKEND_URL || !feedback.trim() || sending} onClick={send}>
            {sending ? t('common.loading') : <><Glyph name="send" /> {t('settings.feedbackSend')}</>}
          </button>
        </Sheet>
      )}
      {sheet === 'reset' && <ResetSheet onClose={close} />}
    </>
  );
}
