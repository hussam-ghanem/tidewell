import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  Clock,
  CloudSun,
  Dumbbell,
  Edit3,
  MapPin,
  Moon,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useWellness} from '../context/WellnessContext';
import {HydrationLog} from '../types/wellness';
import {
  addDays,
  displayToMl,
  formatDuration,
  formatTimeAgo,
  formatTimeShort,
  mlToDisplay,
  toDateKey,
} from '../utils/wellnessEngine';
import {weatherCodeToLabel} from '../utils/weatherService';
import {DrinkIcon, WORKOUT_CATEGORY_LABELS} from './DrinkIcon';
import {LiquidGauge} from './LiquidGauge';

interface TodayViewProps {
  onNavigate: (tab: 'today' | 'sleep' | 'workouts' | 'stats' | 'widget') => void;
  onOpenSettings: (initialTab?: 'profile' | 'drinks' | 'reminders' | 'backup') => void;
}

export const TodayView: React.FC<TodayViewProps> = ({onNavigate, onOpenSettings}) => {
  const {
    snapshot,
    now,
    todayLogs,
    todayWorkouts,
    todayIntakeMl,
    totalGoalMl,
    lastHydrationLog,
    defaultCup,
    pace,
    learnedSleep,
    cutoffStatus,
    showCutoffAlert,
    sleepEval,
    streak,
    workoutConsistency,
    nextReminderInMin,
    isReminderPaused,
    weatherLoading,
    logDrink,
    updateHydrationLog,
    deleteHydrationLog,
    startSleepTimer,
    finishSleepTimer,
    quickMarkWorkedOutToday,
    pauseReminders,
    resumeReminders,
    detectGpsWeather,
    refreshWeather,
  } = useWellness();

  const unit = snapshot.profile.volumeUnit;
  const activeDrinks = useMemo(
    () => snapshot.drinks.filter((d) => !d.archived),
    [snapshot.drinks]
  );

  // Custom / Forgotten Day Drink Modal State
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [selectedDrinkId, setSelectedDrinkId] = useState<string>('water');
  const [customAmountInput, setCustomAmountInput] = useState<string>(unit === 'oz' ? '10' : '300');
  const [customDateInput, setCustomDateInput] = useState<string>(() => toDateKey());
  const [customTimeInput, setCustomTimeInput] = useState<string>('');
  const [customNote, setCustomNote] = useState<string>('');

  // Edit Existing Log Modal State
  const [editingLog, setEditingLog] = useState<HydrationLog | null>(null);
  const [editVolInput, setEditVolInput] = useState<string>('');
  const [editDrinkId, setEditDrinkId] = useState<string>('');
  const [editDateKey, setEditDateKey] = useState<string>('');
  const [editTimeHHmm, setEditTimeHHmm] = useState<string>('');

  const lastSleep = useMemo(
    () =>
      snapshot.sleepSessions
        .filter((s) => !s.deletedAt)
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0] ?? null,
    [snapshot.sleepSessions]
  );

  const lastDrinkObj = lastHydrationLog
    ? snapshot.drinks.find((d) => d.id === lastHydrationLog.drinkTypeId)
    : null;

  const weather = snapshot.weatherCache;

  const openCustomModal = (defaultToYesterday = false) => {
    const defaultDrink =
      (defaultCup && activeDrinks.find((d) => d.id === defaultCup.drinkTypeId)) ??
      activeDrinks[0] ??
      snapshot.drinks[0];
    const initialVolMl = defaultCup ? defaultCup.volumeMl : defaultDrink.defaultVolumeMl;
    const baseDate = defaultToYesterday ? addDays(now, -1) : now;
    setSelectedDrinkId(defaultDrink.id);
    setCustomAmountInput(mlToDisplay(initialVolMl, unit, false));
    setCustomDateInput(toDateKey(baseDate));
    setCustomTimeInput(
      defaultToYesterday
        ? '14:00'
        : `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    );
    setCustomNote('');
    setShowCustomModal(true);
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericVal = parseFloat(customAmountInput);
    if (!Number.isFinite(numericVal) || numericVal <= 0) return;
    const volumeMl = displayToMl(numericVal, unit);

    const safeDate = customDateInput || toDateKey(now);
    const d = new Date(`${safeDate}T12:00:00`);
    if (/^\d{2}:\d{2}$/.test(customTimeInput)) {
      const [h, m] = customTimeInput.split(':').map(Number);
      d.setHours(h, m, 0, 0);
    }

    logDrink(volumeMl, selectedDrinkId, customNote.trim() || undefined, d.toISOString());
    setShowCustomModal(false);
  };

  const openEditLog = (log: HydrationLog) => {
    setEditingLog(log);
    setEditVolInput(mlToDisplay(log.volumeMl, unit, false));
    setEditDrinkId(log.drinkTypeId);
    setEditDateKey(log.dateKey);
    const d = new Date(log.timestamp);
    setEditTimeHHmm(
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    );
  };

  const handleSaveEditLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLog) return;
    const val = parseFloat(editVolInput);
    if (!Number.isFinite(val) || val <= 0) return;
    const volumeMl = displayToMl(val, unit);

    const safeDate = editDateKey || editingLog.dateKey;
    const d = new Date(`${safeDate}T12:00:00`);
    if (/^\d{2}:\d{2}$/.test(editTimeHHmm)) {
      const [h, m] = editTimeHHmm.split(':').map(Number);
      d.setHours(h, m, 0, 0);
    }

    updateHydrationLog(editingLog.id, {
      volumeMl,
      drinkTypeId: editDrinkId,
      timestamp: d.toISOString(),
    });
    setEditingLog(null);
  };

  const remainingMl = Math.max(0, totalGoalMl - todayIntakeMl);

  return (
    <div className="space-y-6">
      {/* Passive Non-Dismissable Bedtime Cutoff Reminder */}
      <AnimatePresence>
        {showCutoffAlert && (
          <motion.div
            key="cutoff-banner"
            initial={{opacity: 0, y: -12, scale: 0.98}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={{opacity: 0, y: -10, scale: 0.98}}
            transition={{duration: 0.25, ease: [0.16, 1, 0.3, 1]}}
            role="alert"
            className="rounded-3xl bg-gradient-to-r from-indigo-600 to-indigo-700 text-white p-5 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                <BellOff className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold">
                  Stop drinking cutoff active ({formatTimeShort(cutoffStatus.cutoffTimeFormatted)})
                </h2>
                <p className="mt-0.5 text-sm text-indigo-100 leading-snug">
                  Usual bedtime is around {formatTimeShort(cutoffStatus.effectiveBedTimeHHmm)}. Taper fluids now for deeper sleep—you can still log normally if you drink.
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Morning Rehydration Boost Banner */}
      <AnimatePresence>
        {pace.inMorningBoostWindow && !showCutoffAlert && (
          <motion.div
            key="morning-banner"
            initial={{opacity: 0, y: -8}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: -8}}
            transition={{duration: 0.22}}
            className="rounded-2xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-900 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">
                <Sun className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Morning Rehydration Window
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Start your morning with a fresh glass to replenish overnight water loss.
                </p>
              </div>
            </div>
            <motion.button
              whileTap={{scale: 0.96}}
              onClick={() => logDrink(300, 'water', 'Morning Boost')}
              className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 transition min-h-[40px] whitespace-nowrap self-start sm:self-auto"
            >
              Log +{mlToDisplay(300, unit)} Water
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Anti-Chug Guardrail */}
      <AnimatePresence>
        {pace.absorptionWarning && (
          <motion.div
            key="anti-chug"
            initial={{opacity: 0, y: -8}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: -8}}
            className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 p-4 flex items-start gap-3"
          >
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Pace your sips ({mlToDisplay(pace.recent30MinMl, unit)} in 30 min)
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Steady sips (~250 ml every 20 min) hydrate better than chugging all at once.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Signature Atmospheric Hero Tank + Quick-Sip Dock */}
        <div className="lg:col-span-7 space-y-6">
          <motion.section
            initial={{opacity: 0, y: 12}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.3, ease: [0.16, 1, 0.3, 1]}}
            className="rounded-[28px] bg-gradient-to-br from-sky-600 via-sky-700 to-cyan-800 dark:from-sky-950 dark:via-slate-900 dark:to-cyan-950 text-white p-6 sm:p-8 shadow-xl shadow-sky-900/10 dark:shadow-none border border-sky-500/20 dark:border-slate-800"
          >
            {/* Live Weather & City Switcher Top Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-white/15">
              {weather ? (
                <div className="flex flex-wrap items-center gap-2 text-xs text-sky-50">
                  <button
                    onClick={() => refreshWeather()}
                    className="inline-flex items-center gap-2 hover:text-white transition text-left"
                    title="Tap to refresh local temperature"
                  >
                    <CloudSun className="w-4 h-4 shrink-0 text-sky-200" />
                    <span>
                      <strong className="font-semibold">
                        {weather.locationName}
                        {snapshot.profile.location?.admin1 ? `, ${snapshot.profile.location.admin1}` : ''}
                      </strong>{' '}
                      · <span className="font-mono-tabular">{weather.currentTempC}°C</span> (
                      {weatherCodeToLabel(weather.weatherCode)}) ·{' '}
                      <span className="text-sky-200">{weather.transitionNote}</span>
                    </span>
                    <RefreshCw className={`w-3 h-3 opacity-75 ${weatherLoading ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    onClick={() => onOpenSettings('profile')}
                    className="underline text-sky-200 hover:text-white text-[11px] font-medium"
                  >
                    Change city
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 text-xs text-sky-100">
                  <MapPin className="w-3.5 h-3.5 text-sky-200" />
                  <span>Auto heat detection off</span>
                  <button
                    onClick={detectGpsWeather}
                    className="underline font-semibold text-white hover:text-sky-100"
                  >
                    {weatherLoading ? 'Locating...' : 'Use GPS'}
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    onClick={() => onOpenSettings('profile')}
                    className="underline font-semibold text-white hover:text-sky-100"
                  >
                    Search Specific City
                  </button>
                </div>
              )}

              <div className="text-xs font-mono-tabular text-sky-100">
                Streak {streak.currentStreak}d · Best {streak.bestStreak}d
              </div>
            </div>

            {/* Center Gauge & Smart Status */}
            <div className="py-7 flex flex-col sm:flex-row items-center gap-8">
              <LiquidGauge
                intakeMl={todayIntakeMl}
                goalMl={totalGoalMl}
                unit={unit}
                cutoffActive={cutoffStatus.isCutoffActive}
                onHero
                defaultCupLabel={
                  defaultCup
                    ? `+${mlToDisplay(defaultCup.volumeMl, unit)} ${defaultCup.label}`
                    : undefined
                }
                onTapDefaultCup={
                  defaultCup
                    ? () => logDrink(defaultCup.volumeMl, defaultCup.drinkTypeId)
                    : undefined
                }
              />

              <div className="flex-1 w-full space-y-4 text-center sm:text-left">
                <div>
                  <span className="text-xs font-medium text-sky-200">
                    {lastHydrationLog
                      ? `Last sip ${formatTimeAgo(lastHydrationLog.timestamp, now)} · ${lastDrinkObj?.name ?? 'Drink'}`
                      : 'Ready for your first sip today'}
                  </span>
                  <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
                    {pace.statusLabel}
                  </h2>
                  <p className="mt-1 text-xs text-sky-100/90 leading-relaxed">
                    {cutoffStatus.isCutoffActive
                      ? `Stop-drinking cutoff active until bedtime (${formatTimeShort(cutoffStatus.effectiveBedTimeHHmm)}).`
                      : `Target by now: ${mlToDisplay(pace.expectedNowMl, unit)} · Stop fluids at ${formatTimeShort(cutoffStatus.cutoffTimeFormatted)}`}
                  </p>
                </div>

                {/* Clean Daily Goal & Cutoff Readout (Workout Boost removed from Home) */}
                <div className="grid grid-cols-2 gap-3 rounded-2xl bg-white/10 backdrop-blur-sm p-3.5 text-left">
                  <div>
                    <span className="text-[11px] text-sky-100/80 block">
                      Daily Target
                    </span>
                    <span className="font-mono-tabular text-sm font-bold text-white">
                      {mlToDisplay(totalGoalMl, unit)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-sky-100/80 block">
                      {remainingMl > 0 ? 'Remaining Today' : 'Daily Target'}
                    </span>
                    <span className="font-mono-tabular text-sm font-bold text-emerald-300">
                      {remainingMl > 0 ? mlToDisplay(remainingMl, unit) : 'Completed'}
                    </span>
                  </div>
                </div>

                {/* Live Reminder Countdown + Quick Pause + Sound Settings */}
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                  {isReminderPaused ? (
                    <button
                      onClick={resumeReminders}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold transition"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Reminders paused · Resume
                    </button>
                  ) : nextReminderInMin !== null ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 text-xs text-sky-100 font-mono-tabular">
                        <Bell className="w-3.5 h-3.5 text-sky-200" />
                        Next nudge in {nextReminderInMin}m
                      </span>
                      <button
                        onClick={() => pauseReminders(120)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-medium transition"
                      >
                        <Pause className="w-3 h-3" />
                        Pause 2h
                      </button>
                    </>
                  ) : (
                    <span className="text-xs text-sky-100/80">
                      {todayIntakeMl >= totalGoalMl
                        ? 'Reminders complete for today'
                        : 'Reminders quiet during sleep window'}
                    </span>
                  )}
                  <button
                    onClick={() => onOpenSettings('reminders')}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-medium text-sky-100 transition"
                  >
                    Sound &amp; Alerts
                  </button>
                </div>
              </div>
            </div>
          </motion.section>

          {/* Tactile Quick-Sip Cup Grid */}
          <motion.section
            initial={{opacity: 0, y: 12}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.32, delay: 0.05, ease: [0.16, 1, 0.3, 1]}}
            className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm"
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Quick Sip
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tap any container to log{defaultCup ? ` · Default: ${defaultCup.label}` : ''}
                </p>
              </div>
              <motion.button
                whileTap={{scale: 0.95}}
                onClick={() => openCustomModal(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 transition min-h-[40px] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Custom
              </motion.button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {snapshot.cups.map((cup) => {
                const drink =
                  snapshot.drinks.find((d) => d.id === cup.drinkTypeId) ?? snapshot.drinks[0];
                const iconKey = cup.iconKey ?? drink.iconKey;
                const colorHex = cup.colorHex ?? drink.colorHex;
                const isDef = cup.isDefault;
                const showDrinkSub =
                  drink.name.toLowerCase() !== cup.label.toLowerCase();
                return (
                  <motion.button
                    key={cup.id}
                    whileHover={{y: -2}}
                    whileTap={{scale: 0.94}}
                    transition={{duration: 0.14}}
                    onClick={() => logDrink(cup.volumeMl, drink.id)}
                    className={`group flex items-center gap-2.5 sm:gap-3 p-3 sm:p-3.5 rounded-2xl border transition text-left min-h-[62px] ${
                      isDef
                        ? 'border-sky-300 dark:border-sky-700 bg-sky-50/70 dark:bg-sky-950/30 hover:border-sky-500'
                        : 'border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-sky-400 dark:hover:border-sky-600 hover:bg-sky-50/60 dark:hover:bg-sky-950/30'
                    }`}
                  >
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 bg-white dark:bg-slate-900 shadow-xs border border-slate-100 dark:border-slate-700 group-hover:scale-105 transition-transform">
                      <DrinkIcon iconKey={iconKey} color={colorHex} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {cup.label}
                        {isDef && (
                          <span className="ml-1 text-[10px] font-medium text-sky-600 dark:text-sky-400">
                            · Default
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] sm:text-xs font-mono-tabular text-slate-500 dark:text-slate-400 truncate">
                        +{mlToDisplay(cup.volumeMl, unit)}
                        {showDrinkSub ? ` · ${drink.name}` : ''}
                      </div>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          </motion.section>
        </div>

        {/* Right Column: Instant Sleep & Workout Toggles + Today's Drink Log */}
        <div className="lg:col-span-5 space-y-5">
          {/* Quick Sleep Action Card */}
          <motion.div
            initial={{opacity: 0, y: 12}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.32, delay: 0.08, ease: [0.16, 1, 0.3, 1]}}
            className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <Moon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Sleep Schedule
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {snapshot.activeSleepStartISO
                      ? `Asleep since ${formatTimeShort(snapshot.activeSleepStartISO)}`
                      : learnedSleep.hasEnoughData
                        ? `Learned rhythm: ${formatTimeShort(learnedSleep.learnedBedTimeHHmm)} → ${formatTimeShort(learnedSleep.learnedWakeTimeHHmm)}`
                        : lastSleep
                          ? `Last night: ${formatDuration(lastSleep.durationMin)}`
                          : `Wake goal ${formatTimeShort(snapshot.profile.wakeTime)}`}
                  </p>
                  {sleepEval.lastNightShortfallMin >= 30 && !snapshot.activeSleepStartISO && (
                    <p className="text-xs font-medium text-amber-600 dark:text-amber-400 mt-1">
                      Slept {formatDuration(sleepEval.lastNightShortfallMin)} less last night
                    </p>
                  )}
                </div>
              </div>
              <button
                onClick={() => onNavigate('sleep')}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
              >
                Details
              </button>
            </div>

            <div className="mt-4 flex gap-2">
              {snapshot.activeSleepStartISO ? (
                <motion.button
                  whileTap={{scale: 0.96}}
                  onClick={() => finishSleepTimer('rested')}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition min-h-[42px]"
                >
                  I Woke Up Now
                </motion.button>
              ) : (
                <motion.button
                  whileTap={{scale: 0.96}}
                  onClick={startSleepTimer}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition min-h-[42px]"
                >
                  I&apos;m Going to Sleep
                </motion.button>
              )}
              <button
                onClick={() => onNavigate('sleep')}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition min-h-[42px]"
              >
                Forgot last night?
              </button>
            </div>
          </motion.div>

          {/* Quick "Did I Work Out Today?" Card */}
          <motion.div
            initial={{opacity: 0, y: 12}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.32, delay: 0.12, ease: [0.16, 1, 0.3, 1]}}
            className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Dumbbell className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Workout Today
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {workoutConsistency.workedOutToday
                      ? `Logged: ${WORKOUT_CATEGORY_LABELS[todayWorkouts[0].category]}${todayWorkouts[0].durationMin ? ` · ${todayWorkouts[0].durationMin}m` : ''}`
                      : `Active ${workoutConsistency.daysActiveThisWeek} days this week`}
                  </p>
                </div>
              </div>
              <button
                onClick={() => onNavigate('workouts')}
                className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
              >
                Open
              </button>
            </div>

            <div className="mt-4">
              {workoutConsistency.workedOutToday ? (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-4 h-4" />
                    Marked worked out today
                  </span>
                  <button
                    onClick={() => onNavigate('workouts')}
                    className="underline font-medium"
                  >
                    Edit
                  </button>
                </div>
              ) : (
                <motion.button
                  whileTap={{scale: 0.96}}
                  onClick={() => quickMarkWorkedOutToday('workout')}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition min-h-[42px]"
                >
                  Mark Worked Out Today
                </motion.button>
              )}
            </div>
          </motion.div>

          {/* Today's Drinks Timeline */}
          <motion.section
            initial={{opacity: 0, y: 12}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.32, delay: 0.15, ease: [0.16, 1, 0.3, 1]}}
            className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Today&apos;s Log
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {todayLogs.length} {todayLogs.length === 1 ? 'drink' : 'drinks'} logged
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => openCustomModal(true)}
                  className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400 whitespace-nowrap"
                >
                  + Forgot a day?
                </button>
                <button
                  onClick={() => onNavigate('widget')}
                  className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
                >
                  Widget
                </button>
              </div>
            </div>

            {todayLogs.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  No drinks logged yet today
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Tap any cup button on the left to record your first drink.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
                <AnimatePresence initial={false}>
                  {todayLogs.map((log) => {
                    const drink =
                      snapshot.drinks.find((d) => d.id === log.drinkTypeId) ?? snapshot.drinks[0];
                    return (
                      <motion.li
                        key={log.id}
                        initial={{opacity: 0, x: -12}}
                        animate={{opacity: 1, x: 0}}
                        exit={{opacity: 0, x: 12}}
                        transition={{duration: 0.2}}
                        className="py-3 flex items-center justify-between gap-3"
                      >
                        <button
                          onClick={() => openEditLog(log)}
                          className="flex items-center gap-3 flex-1 min-w-0 text-left hover:opacity-80 transition"
                        >
                          <div className="w-9 h-9 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-center shrink-0">
                            <DrinkIcon
                              iconKey={drink.iconKey}
                              color={drink.colorHex}
                              className="w-4 h-4"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                              {drink.name}
                              {log.note ? ` · ${log.note}` : ''}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-mono-tabular">
                              <Clock className="w-3 h-3" />
                              <span>{formatTimeShort(log.timestamp)}</span>
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-sm font-mono-tabular font-semibold text-slate-900 dark:text-white">
                            {mlToDisplay(log.volumeMl, unit)}
                          </span>
                          <button
                            onClick={() => openEditLog(log)}
                            aria-label="Edit log"
                            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 min-h-[44px] min-w-[44px] flex items-center justify-center"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            )}
          </motion.section>
        </div>
      </div>

      {/* Custom Drink Modal */}
      <AnimatePresence>
        {showCustomModal && (
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4"
          >
            <motion.div
              initial={{y: 36, opacity: 0, scale: 0.98}}
              animate={{y: 0, opacity: 1, scale: 1}}
              exit={{y: 24, opacity: 0}}
              transition={{duration: 0.22, ease: [0.16, 1, 0.3, 1]}}
              className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Log Custom Drink
                </h3>
                <button
                  onClick={() => setShowCustomModal(false)}
                  aria-label="Close modal"
                  className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCustomSubmit} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                    Drink Type
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {activeDrinks.map((d) => {
                      const selected = d.id === selectedDrinkId;
                      return (
                        <button
                          type="button"
                          key={d.id}
                          onClick={() => {
                            setSelectedDrinkId(d.id);
                            setCustomAmountInput(mlToDisplay(d.defaultVolumeMl, unit, false));
                          }}
                          className={`p-3 rounded-xl border text-left transition flex flex-col gap-1.5 min-h-[60px] ${
                            selected
                              ? 'border-sky-600 bg-sky-50/70 dark:bg-sky-950/50'
                              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                          }`}
                        >
                          <DrinkIcon iconKey={d.iconKey} color={d.colorHex} className="w-4 h-4" />
                          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {d.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Amount ({unit})
                    </label>
                    <input
                      type="number"
                      step={unit === 'oz' ? '0.5' : '10'}
                      min="1"
                      value={customAmountInput}
                      onChange={(e) => setCustomAmountInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Date
                    </label>
                    <input
                      type="date"
                      max={toDateKey(now)}
                      value={customDateInput}
                      onChange={(e) => setCustomDateInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Time
                    </label>
                    <input
                      type="time"
                      value={customTimeInput}
                      onChange={(e) => setCustomTimeInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Note (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={50}
                    placeholder="e.g., Morning glass, Post-workout"
                    value={customNote}
                    onChange={(e) => setCustomNote(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full rounded-xl bg-sky-600 text-white py-3 text-sm font-semibold hover:bg-sky-700 transition min-h-[48px]"
                >
                  Add Drink
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit Existing Log Modal */}
      <AnimatePresence>
        {editingLog && (
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4"
          >
            <motion.div
              initial={{y: 36, opacity: 0, scale: 0.98}}
              animate={{y: 0, opacity: 1, scale: 1}}
              exit={{y: 24, opacity: 0}}
              transition={{duration: 0.22, ease: [0.16, 1, 0.3, 1]}}
              className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Edit Drink Log
                </h3>
                <button
                  onClick={() => setEditingLog(null)}
                  className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveEditLog} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Drink Type
                  </label>
                  <select
                    value={editDrinkId}
                    onChange={(e) => setEditDrinkId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                  >
                    {snapshot.drinks.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Volume ({unit})
                    </label>
                    <input
                      type="number"
                      step={unit === 'oz' ? '0.5' : '10'}
                      min="1"
                      value={editVolInput}
                      onChange={(e) => setEditVolInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Date
                    </label>
                    <input
                      type="date"
                      max={toDateKey(now)}
                      value={editDateKey}
                      onChange={(e) => setEditDateKey(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Time
                    </label>
                    <input
                      type="time"
                      value={editTimeHHmm}
                      onChange={(e) => setEditTimeHHmm(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      deleteHydrationLog(editingLog.id);
                      setEditingLog(null);
                    }}
                    className="px-4 py-3 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 text-sm font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1.5 min-h-[48px]"
                  >
                    <Trash2 className="w-4 h-4" />
                    Delete
                  </button>
                  <button
                    type="submit"
                    className="flex-1 rounded-xl bg-sky-600 text-white py-3 text-sm font-semibold hover:bg-sky-700 transition min-h-[48px]"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
