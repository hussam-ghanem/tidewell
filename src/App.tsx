import React, {useEffect, useRef, useState} from 'react';
import {
  BarChart3,
  Droplet,
  Dumbbell,
  Home,
  Moon,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {WellnessProvider, useWellness} from './context/WellnessContext';
import {HomeView} from './components/HomeView';
import {WaterView} from './components/WaterView';
import {SleepView} from './components/SleepView';
import {WorkoutsView} from './components/WorkoutsView';
import {StatsView} from './components/StatsView';
import {SettingsModal} from './components/SettingsModal';
import {OnboardingModal} from './components/OnboardingModal';
import {OfflineIndicator, PWAInstallButton} from './components/PWAInstallBanner';
import {autoBackup} from './utils/driveAccount';
import {setNativeAtHomeRoot} from './utils/nativeWidgetBridge';

type AppTab = 'home' | 'water' | 'sleep' | 'workouts' | 'stats';
type SettingsTab = 'profile' | 'drinks' | 'reminders' | 'backup';

const AppShell: React.FC = () => {
  const {snapshot, defaultCup, logDrink, toggleTheme, toast, dismissToast, exportBackup} = useWellness();
  const backupRef = useRef<() => void>(() => {});
  backupRef.current = () =>
    void autoBackup(exportBackup, snapshot.hydrationLogs.length + snapshot.sleepSessions.length + snapshot.workouts.length > 0);
  // automatic Google backup: checked when the app is opened or brought back
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible') backupRef.current();
    };
    const id = window.setTimeout(check, 4000);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    if (typeof window !== 'undefined') {
      const tab = new URLSearchParams(window.location.search).get('tab');
      if (tab === 'water' || tab === 'sleep' || tab === 'workouts' || tab === 'stats') {
        return tab;
      }
      if (tab === 'home') {
        return 'home';
      }
    }
    return snapshot.activeSleepStartISO ? 'sleep' : 'home';
  });
  const [settingsSection, setSettingsSection] = useState<SettingsTab | null>(null);
  const shortcutHandledRef = useRef(false);
  const activeTabRef = useRef<AppTab>(activeTab);
  const settingsRef = useRef<SettingsTab | null>(settingsSection);
  const sleepActiveRef = useRef<boolean>(Boolean(snapshot.activeSleepStartISO));
  const wasHiddenRef = useRef<boolean>(false);
  const subHistoryPushedRef = useRef(false);

  activeTabRef.current = activeTab;
  settingsRef.current = settingsSection;
  sleepActiveRef.current = Boolean(snapshot.activeSleepStartISO);

  const isAtHomeRoot = activeTab === 'home' && settingsSection === null;

  useEffect(() => {
    void setNativeAtHomeRoot(isAtHomeRoot);
    if (!isAtHomeRoot && typeof window !== 'undefined' && !subHistoryPushedRef.current) {
      window.history.pushState({tidewellNav: 'sub'}, '', window.location.href);
      subHistoryPushedRef.current = true;
    } else if (isAtHomeRoot) {
      subHistoryPushedRef.current = false;
    }
  }, [isAtHomeRoot]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        wasHiddenRef.current = true;
      } else if (document.visibilityState === 'visible' && wasHiddenRef.current) {
        wasHiddenRef.current = false;
        if (sleepActiveRef.current) {
          setSettingsSection(null);
          setActiveTab('sleep');
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleReturnToHome = () => {
      subHistoryPushedRef.current = false;
      if (settingsRef.current !== null) {
        setSettingsSection(null);
      }
      if (activeTabRef.current !== 'home') {
        setActiveTab('home');
      }
    };
    window.addEventListener('popstate', handleReturnToHome);
    window.addEventListener('tidewell:android-back', handleReturnToHome);
    return () => {
      window.removeEventListener('popstate', handleReturnToHome);
      window.removeEventListener('tidewell:android-back', handleReturnToHome);
    };
  }, []);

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

  const desktopNavItems: Array<{id: AppTab; label: string}> = [
    {id: 'home', label: 'Home'},
    {id: 'water', label: 'Water'},
    {id: 'sleep', label: 'Sleep'},
    {id: 'workouts', label: 'Workouts'},
    {id: 'stats', label: 'Stats'},
  ];

  const mobileNavItems: Array<{id: AppTab; label: string; icon: React.ReactNode}> = [
    {id: 'home', label: 'Home', icon: <Home className="w-5 h-5" />},
    {id: 'water', label: 'Water', icon: <Droplet className="w-5 h-5" />},
    {id: 'sleep', label: 'Sleep', icon: <Moon className="w-5 h-5" />},
    {id: 'workouts', label: 'Workout', icon: <Dumbbell className="w-5 h-5" />},
    {id: 'stats', label: 'Stats', icon: <BarChart3 className="w-5 h-5" />},
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top)] bg-white/95 dark:bg-slate-900/95 border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-13 flex items-center justify-between gap-4">
          <button
            onClick={() => {
              setActiveTab('home');
              setSettingsSection(null);
            }}
            className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            Tidewell
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {desktopNavItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setSettingsSection(null);
                    setActiveTab(item.id);
                  }}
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
            <PWAInstallButton compact />
            <button
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="inline-flex items-center justify-center p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition min-h-[36px] min-w-[36px]"
            >
              {snapshot.theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            <button
              onClick={() => setSettingsSection('profile')}
              className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-sky-600 text-white text-xs font-semibold hover:opacity-90 transition whitespace-nowrap shrink-0 min-h-[38px]"
            >
              <Settings className="w-3.5 h-3.5" />
              Settings
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-12">
        {settingsSection ? (
          <SettingsModal
            key={settingsSection}
            initialSection={settingsSection}
            onClose={() => setSettingsSection(null)}
          />
        ) : (
        <div key={activeTab}>
          {activeTab === 'home' && (
            <HomeView
              onNavigate={setActiveTab}
              onOpenSettings={(tab) => setSettingsSection(tab ?? 'profile')}
            />
          )}
          {activeTab === 'water' && (
            <WaterView
              onOpenSettings={(tab) => setSettingsSection(tab ?? 'profile')}
            />
          )}
          {activeTab === 'sleep' && (
            <SleepView onOpenSettings={(tab) => setSettingsSection(tab ?? 'reminders')} />
          )}
          {activeTab === 'workouts' && (
            <WorkoutsView onOpenSettings={(tab) => setSettingsSection(tab ?? 'reminders')} />
          )}
          {activeTab === 'stats' && <StatsView />}
        </div>
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 pb-[env(safe-area-inset-bottom)] bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800"
      >
        <div className="grid grid-cols-6 h-16 items-center">
          {mobileNavItems.map((item) => {
            const active = activeTab === item.id && !settingsSection;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setSettingsSection(null);
                  setActiveTab(item.id);
                }}
                className={`flex flex-col items-center justify-center h-full min-w-[44px] px-0.5 transition-colors relative ${
                  active
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && (
                  <span className="absolute top-0 w-7 h-0.5 rounded-full bg-sky-600 dark:bg-sky-400" />
                )}
                {item.icon}
                <span className="text-[10px] font-semibold tracking-tight mt-1 truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}

          <button
            onClick={() => setSettingsSection('profile')}
            className={`flex flex-col items-center justify-center h-full min-w-[44px] px-0.5 transition-colors relative ${
              settingsSection
                ? 'text-sky-600 dark:text-sky-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {settingsSection && (
              <span className="absolute top-0 w-7 h-0.5 rounded-full bg-sky-600 dark:bg-sky-400" />
            )}
            <Settings className="w-5 h-5" />
            <span className="text-[10px] font-semibold tracking-tight mt-1 truncate max-w-full">
              Settings
            </span>
          </button>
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
            className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 right-4 left-4 sm:left-auto sm:min-w-[300px] z-[45] rounded-2xl bg-slate-900 dark:bg-slate-800 text-white px-4 py-3 shadow-2xl flex items-center justify-between gap-3"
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
