import React, {useEffect, useRef, useState} from 'react';
import {
  BarChart3,
  Droplet,
  Dumbbell,
  Moon,
  Settings,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {WellnessProvider, useWellness} from './context/WellnessContext';
import {TodayView} from './components/TodayView';
import {SleepView} from './components/SleepView';
import {WorkoutsView} from './components/WorkoutsView';
import {StatsView} from './components/StatsView';
import {WidgetStudioView} from './components/WidgetStudioView';
import {SettingsModal} from './components/SettingsModal';
import {OnboardingModal} from './components/OnboardingModal';
import {OfflineIndicator, PWAInstallButton} from './components/PWAInstallBanner';

type AppTab = 'today' | 'sleep' | 'workouts' | 'stats' | 'widget';
type SettingsTab = 'profile' | 'drinks' | 'reminders' | 'backup';

const AppShell: React.FC = () => {
  const {snapshot, defaultCup, logDrink, toggleTheme, toast, dismissToast} = useWellness();
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    if (typeof window === 'undefined') return 'today';
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (tab === 'sleep' || tab === 'workouts' || tab === 'stats' || tab === 'widget') {
      return tab;
    }
    return 'today';
  });
  const [settingsSection, setSettingsSection] = useState<SettingsTab | null>(null);
  const shortcutHandledRef = useRef(false);

  useEffect(() => {
    if (shortcutHandledRef.current || typeof window === 'undefined') return;
    shortcutHandledRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const quicklog = params.get('quicklog');
    const tab = params.get('tab');
    if (quicklog === 'default' && defaultCup) {
      logDrink(defaultCup.volumeMl, defaultCup.drinkTypeId);
    }
    if (quicklog || tab) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [defaultCup, logDrink]);

  const navItems: Array<{id: AppTab; label: string; icon: React.ReactNode}> = [
    {id: 'today', label: 'Today', icon: <Droplet className="w-5 h-5" />},
    {id: 'sleep', label: 'Sleep', icon: <Moon className="w-5 h-5" />},
    {id: 'workouts', label: 'Workouts', icon: <Dumbbell className="w-5 h-5" />},
    {id: 'stats', label: 'Stats', icon: <BarChart3 className="w-5 h-5" />},
    {id: 'widget', label: 'Widget', icon: <Smartphone className="w-5 h-5" />},
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Bar (3-Zone Contract on Desktop, Compact App Bar on Mobile) */}
      <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top)] bg-white/85 dark:bg-slate-900/85 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <button
            onClick={() => setActiveTab('today')}
            className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            Tidewell
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? 'text-sky-600 dark:text-sky-400 border-sky-600 dark:border-sky-400 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 border-transparent hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setSettingsSection('profile')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-sky-600 text-white text-xs font-semibold hover:opacity-90 transition whitespace-nowrap shrink-0 min-h-[38px]"
            >
              <Settings className="w-3.5 h-3.5" />
              Settings
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-12">
        <div className="mb-4 flex items-center justify-end gap-2">
          <PWAInstallButton compact />
          <button
            onClick={toggleTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition min-h-[36px]"
          >
            {snapshot.theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            {snapshot.theme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{opacity: 0, y: 14, scale: 0.99}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={{opacity: 0, y: -10}}
            transition={{duration: 0.24, ease: [0.16, 1, 0.3, 1]}}
          >
            {activeTab === 'today' && (
              <TodayView
                onNavigate={setActiveTab}
                onOpenSettings={(tab) => setSettingsSection(tab ?? 'profile')}
              />
            )}
            {activeTab === 'sleep' && (
              <SleepView onOpenSettings={(tab) => setSettingsSection(tab ?? 'reminders')} />
            )}
            {activeTab === 'workouts' && <WorkoutsView />}
            {activeTab === 'stats' && <StatsView />}
            {activeTab === 'widget' && <WidgetStudioView />}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 pb-[env(safe-area-inset-bottom)] bg-white/95 dark:bg-slate-900/95 backdrop-blur-lg border-t border-slate-200 dark:border-slate-800"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center h-full min-w-[44px] transition-colors relative ${
                  active
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && (
                  <span className="absolute top-0 w-8 h-0.5 rounded-full bg-sky-600 dark:bg-sky-400" />
                )}
                {item.icon}
                <span className="text-[10px] font-semibold tracking-tight mt-1">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Undo / Reminder Snackbar */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{opacity: 0, y: 18, scale: 0.96}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={{opacity: 0, y: 14, scale: 0.96}}
            transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
            className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 right-4 left-4 sm:left-auto sm:min-w-[300px] z-50 rounded-2xl bg-slate-900 dark:bg-slate-800 text-white px-4 py-3 shadow-2xl flex items-center justify-between gap-3"
          >
            <span className="text-xs font-medium">{toast.message}</span>
            <div className="flex items-center gap-2 shrink-0">
              {toast.onUndo && (
                <button
                  onClick={() => {
                    toast.onUndo?.();
                    dismissToast();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-sky-500 text-white text-xs font-semibold hover:bg-sky-400"
                >
                  {toast.undoLabel ?? 'Undo'}
                </button>
              )}
              <button
                onClick={dismissToast}
                aria-label="Dismiss notification"
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <OfflineIndicator />
      <OnboardingModal />
      <AnimatePresence>
        {settingsSection && (
          <SettingsModal
            initialSection={settingsSection}
            onClose={() => setSettingsSection(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export default function App() {
  return (
    <WellnessProvider>
      <AppShell />
    </WellnessProvider>
  );
}
