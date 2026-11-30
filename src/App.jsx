import { useCallback, useMemo, useRef, useState } from 'react';
import { useActions, useStore } from './store/hooks.js';
import { createInitialState, formatMoney, getSummary, todayISO } from './domain/index.js';
import { confirmDialog } from './telegram/tg.js';
import { ToastProvider } from './ui/Toast.jsx';
import { TxSheet } from './ui/TxSheet.jsx';
import { TxList } from './ui/TxList.jsx';
import { QuickTemplates, TemplateSheet } from './ui/QuickTemplates.jsx';
import { useT } from './ui/hooks.js';
import { Onboarding } from './onboarding/Onboarding.jsx';

/**
 * Временная главная (Фаза 3): настоящие цифры, быстрые траты, последние операции и «＋».
 * Онбординг — Фаза 4, полный интерфейс с вкладками — Фаза 5.
 */
function Home() {
  const state = useStore((s) => s);
  const t = useT();
  const actions = useActions();
  const { lang } = state.settings;
  // Временно, до экрана настроек (5.7): пройти онбординг ещё раз с чистыми данными.
  const restart = async () => {
    if (await confirmDialog(t('dev.resetConfirm'))) actions.replaceState(createInitialState({ lang }));
  };
  const today = todayISO();
  const sum = useMemo(() => getSummary(state, today), [state, today]);
  const money = (v) => formatMoney(v, sum.currency, lang);

  // После закрытия листа 0,6 с не открываем новый: второй тап по «Сохранить»
  // попадал в «＋» (он на том же месте) и открывал лист заново (3.6).
  const [sheet, setSheetState] = useState(null);
  const closedAt = useRef(0);
  const close = useCallback(() => {
    closedAt.current = Date.now();
    setSheetState(null);
  }, []);
  const setSheet = (next) => {
    if (Date.now() - closedAt.current > 600) setSheetState(next);
  };

  return (
    <main>
      <header className="top">
        <h1 className="h1">{t('app.name')}</h1>
        <span className="badge">{t('dev.badge')}</span>
      </header>

      <div className="card hero">
        <div className="label">{t('home.canSpendToday')}</div>
        <div className="big">{money(sum.leftToday)}</div>
        <div className="sub">
          {t('home.limitToday', { amount: money(sum.perDay) })} · {t('home.daysUntilPay', { n: sum.period.daysLeft })}
        </div>
        <div className="hero-row">
          <span>{t('home.wallet')}: <b>{money(sum.wallet)}</b></span>
          <span>{t('home.savings')}: <b>{money(sum.savings)}</b></span>
        </div>
      </div>

      <div className="h2">{t('quick.title')}</div>
      <QuickTemplates onEdit={(tpl) => setSheet({ kind: 'template', tpl })} />

      <div className="h2">{t('home.recent')}</div>
      <TxList onOpen={(tx) => setSheet({ kind: 'tx', tx })} />

      <p className="muted dev-note">{t('dev.text')}</p>
      <button type="button" className="btn ghost block" onClick={restart}>
        ↺ {t('dev.reset')}
      </button>

      <button type="button" className="fab" aria-label={t('tx.newTitle')} onClick={() => setSheet({ kind: 'tx' })}>
        ＋
      </button>

      {sheet?.kind === 'tx' && <TxSheet tx={sheet.tx} onClose={close} />}
      {sheet?.kind === 'template' && <TemplateSheet tpl={sheet.tpl} onClose={close} />}
    </main>
  );
}

export default function App() {
  const onboarded = useStore((s) => s.settings.onboarded);
  return <ToastProvider>{onboarded ? <Home /> : <Onboarding />}</ToastProvider>;
}
