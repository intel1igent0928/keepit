import { useCallback, useMemo, useRef, useState } from 'react';
import { useStore } from './store/hooks.js';
import { ToastProvider } from './ui/Toast.jsx';
import { TxSheet } from './ui/TxSheet.jsx';
import { TemplateSheet } from './ui/QuickTemplates.jsx';
import { NavContext } from './ui/nav.js';
import { useT } from './ui/hooks.js';
import { IconHome, IconList, IconMore, IconPlus, IconSavings } from './ui/icons.jsx';
import { Onboarding } from './onboarding/Onboarding.jsx';
import { HomeScreen } from './screens/HomeScreen.jsx';
import { OperationsScreen } from './screens/OperationsScreen.jsx';
import { SavingsScreen } from './screens/SavingsScreen.jsx';
import { MoreScreen } from './screens/MoreScreen.jsx';
import { PlansScreen } from './screens/PlansScreen.jsx';
import { DebtsScreen } from './screens/DebtsScreen.jsx';
import { QuickScreen } from './screens/QuickScreen.jsx';
import { useAutoPay } from './ui/useAutoPay.js';
import { useBotSync } from './ui/useBotSync.js';
import { PlanConfirmSheet } from './ui/PlanConfirmSheet.jsx';
import { EventsScreen } from './screens/EventsScreen.jsx';
import { StatsScreen } from './screens/StatsScreen.jsx';
import { SettingsScreen } from './screens/SettingsScreen.jsx';

const TABS = [
  { id: 'home', Icon: IconHome },
  { id: 'operations', Icon: IconList },
  { id: 'add' },
  { id: 'savings', Icon: IconSavings },
  { id: 'more', Icon: IconMore },
];
const TAB_ORDER = ['home', 'operations', 'savings', 'more'];

const SUBSCREENS = { plans: PlansScreen, quick: QuickScreen, events: EventsScreen, debts: DebtsScreen, stats: StatsScreen, settings: SettingsScreen };

/** 5.1 Навигация: 4 вкладки + большая «＋» по центру; Планы, Долги, Статистика, Настройки — внутри «Ещё». */
function Shell() {
  const t = useT();
  useAutoPay();
  const [tab, setTab] = useState('home');
  const [sub, setSubState] = useState(null);
  // Направление анимации: вкладка правее — въезжает справа; вложенный экран — «толкается» как в iOS.
  const [motion, setMotion] = useState('');
  const setSub = useCallback((next) => {
    setMotion(next ? 'push' : 'pop');
    setSubState(next);
    globalThis.scrollTo?.({ top: 0 });
  }, []);
  const [sheet, setSheetState] = useState(null);

  // После закрытия листа 0,6 с не открываем новый: второй тап по «Сохранить»
  // попадал в «＋» (он на том же месте) и открывал лист заново (3.6).
  const closedAt = useRef(0);
  const closeSheet = useCallback(() => {
    closedAt.current = Date.now();
    setSheetState(null);
  }, []);
  const openSheet = useCallback((next) => {
    if (Date.now() - closedAt.current > 600) setSheetState(next);
  }, []);

  const go = useCallback((nextTab, nextSub = null) => {
    setTab((prev) => {
      if (prev !== nextTab) setMotion(TAB_ORDER.indexOf(nextTab) > TAB_ORDER.indexOf(prev) ? 'from-right' : 'from-left');
      else if (nextSub) setMotion('push');
      return nextTab;
    });
    setSubState(nextSub);
    globalThis.scrollTo?.({ top: 0 });
  }, []);
  const nav = useMemo(
    () => ({
      openTx: (tx = null, type = 'expense', extra = {}) => openSheet({ kind: 'tx', tx, type, extra }),
      openTemplate: (tpl) => openSheet({ kind: 'template', tpl }),
      go,
    }),
    [openSheet, go],
  );

  const [planKey, setPlanKey] = useState(null);
  useBotSync({ openTx: (tx) => nav.openTx(tx), openPlan: setPlanKey });

  const Sub = sub ? SUBSCREENS[sub] : null;
  return (
    <NavContext.Provider value={nav}>
      <main className="screen">
        <div key={`${tab}/${sub || ''}`} className={`screen-anim ${motion}`}>
        {tab === 'home' && <HomeScreen />}
        {tab === 'operations' && <OperationsScreen />}
        {tab === 'savings' && <SavingsScreen />}
        {tab === 'more' && (Sub ? <Sub onBack={() => setSub(null)} /> : <MoreScreen onOpen={setSub} />)}
        </div>
      </main>

      <nav className="tabbar" aria-label={t('app.name')}>
        {TABS.map((item) =>
          item.id === 'add' ? (
            <button key="add" type="button" className="tab-add" aria-label={t('tx.newTitle')} onClick={() => nav.openTx()}>
              <IconPlus />
            </button>
          ) : (
            <button
              key={item.id}
              type="button"
              className={`tab${tab === item.id ? ' active' : ''}`}
              aria-current={tab === item.id ? 'page' : undefined}
              onClick={() => go(item.id)}
            >
              <item.Icon />
              <span className="tab-label">{t(`tab.${item.id}`)}</span>
            </button>
          ),
        )}
      </nav>

      {sheet?.kind === 'tx' && <TxSheet tx={sheet.tx} initialType={sheet.type} extra={sheet.extra} onClose={closeSheet} />}
      {sheet?.kind === 'template' && <TemplateSheet tpl={sheet.tpl} onClose={closeSheet} />}
      {planKey && <PlanConfirmSheet planKey={planKey} onClose={() => setPlanKey(null)} />}
    </NavContext.Provider>
  );
}

export default function App() {
  const onboarded = useStore((s) => s.settings.onboarded);
  return <ToastProvider>{onboarded ? <Shell /> : <Onboarding />}</ToastProvider>;
}
