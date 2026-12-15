import React, {useMemo} from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Bell,
  BellOff,
  Check,
  CloudSun,
  Droplet,
  Dumbbell,
  MapPin,
  Moon,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Sun,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useWellness} from '../context/WellnessContext';
import {
  formatDuration,
  formatTimeAgo,
  formatTimeShort,
  isWeekendOffDay,
  mlToDisplay,
  summarizeSleepByDay,
  toDateKey,
} from '../utils/wellnessEngine';
import {weatherCodeToLabel} from '../utils/weatherService';
import {WORKOUT_CATEGORY_LABELS} from './DrinkIcon';

export type HomeNavTarget = 'home' | 'water' | 'sleep' | 'workouts' | 'stats';

interface HomeViewProps {
  onNavigate: (tab: HomeNavTarget) => void;
  onOpenSettings: (initialTab?: 'profile' | 'drinks' | 'reminders' | 'backup') => void;
}

function getGreeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const HomeView: React.FC<HomeViewProps> = ({onNavigate, onOpenSettings}) => {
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
    sleepTimerStatus,
    showCutoffAlert,
    sleepEval,
    streak,
    workoutConsistency,
    nextReminderInMin,
    isReminderPaused,
    weatherLoading,
    weatherError,
    logDrink,
    pauseReminders,
    resumeReminders,
    detectGpsWeather,
    refreshWeather,
  } = useWellness();

  const unit = snapshot.profile.volumeUnit;
  const pct = totalGoalMl > 0 ? Math.min(100, Math.round((todayIntakeMl / totalGoalMl) * 100)) : 0;
  const remainingMl = Math.max(0, totalGoalMl - todayIntakeMl);
  const weather = snapshot.weatherCache;

  const todayKey = toDateKey(now);
  const sleepDays = useMemo(
    () => summarizeSleepByDay(snapshot.sleepSessions),
    [snapshot.sleepSessions]
  );
  const todaySleepDay = sleepDays.find((d) => d.dateKey === todayKey) ?? null;
  const displaySleepDay = todaySleepDay ?? sleepDays[0] ?? null;

  const defaultDrink = defaultCup
    ? snapshot.drinks.find((d) => d.id === defaultCup.drinkTypeId) ?? snapshot.drinks[0]
    : snapshot.drinks[0];

  const dateLabel = useMemo(
    () =>
      now.toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }),
    [now]
  );

  return (
    <div className="space-y-5">
      {/* General Daily Overview Header Card */}
      <motion.section
        initial={{opacity: 0, y: 10}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.25, ease: [0.16, 1, 0.3, 1]}}
        className="rounded-[26px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {dateLabel}
            </p>
            <h1 className="mt-0.5 text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 dark:text-white">
              {getGreeting(now.getHours())}
            </h1>
          </div>

          <div className="text-right">
            <div className="text-xs font-mono-tabular font-semibold text-sky-600 dark:text-sky-400">
              {streak.currentStreak}d Streak
            </div>
            <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
              Best {streak.bestStreak}d
            </div>
          </div>
        </div>

        {/* Weather & GPS Bar */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          {weather ? (
            <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
              <button
                type="button"
                onClick={() => refreshWeather()}
                className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition text-left"
              >
                <CloudSun className="w-4 h-4 shrink-0 text-sky-500" />
                <span>
                  <strong className="font-semibold text-slate-900 dark:text-white">
                    {weather.locationName}
                    {snapshot.profile.location?.admin1 ? `, ${snapshot.profile.location.admin1}` : ''}
                  </strong>{' '}
                  · <span className="font-mono-tabular">{weather.currentTempC}°C</span> (
                  {weatherCodeToLabel(weather.weatherCode)}) · {weather.transitionNote}
                </span>
                <RefreshCw className={`w-3 h-3 opacity-70 ${weatherLoading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => onOpenSettings('profile')}
                className="text-sky-600 dark:text-sky-400 font-semibold hover:underline"
              >
                Change
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
              <MapPin className="w-3.5 h-3.5 text-sky-500 shrink-0" />
              <span>{weatherError ?? 'Local weather off'}</span>
              <button
                type="button"
                onClick={detectGpsWeather}
                className="font-semibold text-sky-600 dark:text-sky-400 hover:underline min-h-[28px] inline-flex items-center"
              >
                {weatherLoading ? 'Locating...' : 'Use GPS'}
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onOpenSettings('profile')}
                className="font-semibold text-slate-700 dark:text-slate-200 hover:underline min-h-[28px] inline-flex items-center"
              >
                Search City
              </button>
            </div>
          )}
        </div>
      </motion.section>

      {/* Passive Cutoff & Morning Boost Banners */}
      <AnimatePresence>
        {showCutoffAlert && (
          <motion.div
            key="cutoff-banner"
            initial={{opacity: 0, y: -10}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: -8}}
            role="alert"
            className="rounded-3xl bg-gradient-to-r from-indigo-600 to-indigo-700 text-white p-4 sm:p-5 shadow-lg flex items-start gap-3.5"
          >
            <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <BellOff className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold">
                Stop drinking cutoff active ({formatTimeShort(cutoffStatus.cutoffTimeFormatted)})
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-indigo-100 leading-snug">
                Usual bedtime is around {formatTimeShort(cutoffStatus.effectiveBedTimeHHmm)}. Taper fluids now for deeper uninterrupted sleep.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {pace.inMorningBoostWindow && !showCutoffAlert && (
          <motion.div
            key="morning-banner"
            initial={{opacity: 0, y: -8}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: -8}}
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
                  Start your day with a glass to replenish overnight fluid loss.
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

      {/* 3 BIGGER Interactive Domain Boxes: Water · Sleep · Workout */}
      <section aria-label="Core Trackers" className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Box 1: Water (First, Water Droplet icon, opens Water section + 1-tap quick sip) */}
        <motion.div
          role="button"
          tabIndex={0}
          whileHover={{y: -2}}
          whileTap={{scale: 0.985}}
          onClick={() => onNavigate('water')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onNavigate('water');
            }
          }}
          className="cursor-pointer group rounded-[26px] bg-gradient-to-br from-sky-600 via-sky-700 to-cyan-800 dark:from-sky-950 dark:via-slate-900 dark:to-cyan-950 text-white p-5 sm:p-6 shadow-lg shadow-sky-900/10 dark:shadow-none border border-sky-500/25 dark:border-slate-800 flex flex-col justify-between min-h-[188px] sm:min-h-[224px] transition"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                <Droplet className="w-6 h-6 text-white" />
              </div>
              <div>
                <h2 className="text-lg font-bold tracking-tight text-white">Water</h2>
                <p className="text-xs text-sky-100/90">
                  {pace.statusLabel}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-mono-tabular text-lg font-extrabold text-white">
                {pct}%
              </span>
              <ArrowUpRight className="w-4 h-4 text-sky-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
            </div>
          </div>

          <div className="my-4">
            <div className="flex items-baseline justify-between gap-2">
              <div className="font-mono-tabular text-2xl sm:text-[26px] font-extrabold tracking-tight">
                {mlToDisplay(todayIntakeMl, unit)}
                <span className="ml-1.5 text-xs sm:text-sm font-medium text-sky-100/80">
                  / {mlToDisplay(totalGoalMl, unit)}
                </span>
              </div>
              <span className="text-xs font-mono-tabular text-sky-100/85">
                {remainingMl > 0 ? `${mlToDisplay(remainingMl, unit)} left` : 'Goal done'}
              </span>
            </div>

            <div className="mt-2.5 h-2.5 w-full rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full rounded-full bg-white transition-all duration-500"
                style={{width: `${pct}%`}}
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs text-sky-100/85 truncate">
              {lastHydrationLog
                ? `Last sip ${formatTimeAgo(lastHydrationLog.timestamp, now)} (${todayLogs.length})`
                : `Cutoff at ${formatTimeShort(cutoffStatus.cutoffTimeFormatted)}`}
            </span>

            {defaultCup && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  logDrink(defaultCup.volumeMl, defaultDrink.id);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-sky-700 hover:bg-sky-50 text-xs font-bold shadow-xs transition min-h-[38px] shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {mlToDisplay(defaultCup.volumeMl, unit)} {defaultCup.label}
              </button>
            )}
          </div>
        </motion.div>

        {/* Box 2: Sleep (Indigo tab gradient matching SleepView hero) */}
        <motion.div
          role="button"
          tabIndex={0}
          whileHover={{y: -2}}
          whileTap={{scale: 0.985}}
          onClick={() => onNavigate('sleep')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onNavigate('sleep');
            }
          }}
          className="cursor-pointer group rounded-[26px] bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 dark:from-indigo-950 dark:via-slate-900 dark:to-slate-950 text-white p-5 sm:p-6 shadow-lg shadow-indigo-950/15 dark:shadow-none border border-indigo-500/25 dark:border-slate-800 flex flex-col justify-between min-h-[168px] sm:min-h-[224px] transition"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white/15 text-white flex items-center justify-center shrink-0">
                <Moon className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold tracking-tight text-white">
                  Sleep
                </h2>
                <p className="text-xs text-indigo-100/90">
                  {snapshot.activeSleepStartISO
                    ? sleepTimerStatus?.likelyForgotToStop
                      ? 'Timer left running · Forgot to stop?'
                      : 'Sleep timer active'
                    : sleepEval.latestIsWeekendOffDay && sleepEval.verdict === 'on-track'
                      ? 'Weekend rest · Extra sleep OK'
                      : sleepEval.recoveryNudgeMin && sleepEval.recoveryNudgeMin > 0
                        ? 'Recovery schedule active'
                        : learnedSleep.hasEnoughData
                          ? 'Adaptive sleep rhythm'
                          : 'Bedtime & recovery'}
                </p>
              </div>
            </div>

            {snapshot.activeSleepStartISO ? (
              <span
                className={`text-xs font-bold tracking-tight shrink-0 ${
                  sleepTimerStatus?.likelyForgotToStop ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                {sleepTimerStatus?.likelyForgotToStop ? 'Forgot?' : 'Active'}
              </span>
            ) : (
              <ArrowUpRight className="w-4 h-4 text-indigo-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0" />
            )}
          </div>

          <div className="my-4">
            <div className="font-mono-tabular text-2xl sm:text-[26px] font-extrabold tracking-tight text-white">
              {snapshot.activeSleepStartISO
                ? sleepTimerStatus?.likelyForgotToStop
                  ? formatDuration(sleepTimerStatus.elapsedMin)
                  : 'Asleep'
                : displaySleepDay
                  ? formatDuration(displaySleepDay.totalDurationMin)
                  : formatTimeShort(snapshot.profile.wakeTime)}
            </div>
            <p className="mt-1 text-xs text-indigo-100/85">
              {snapshot.activeSleepStartISO
                ? sleepTimerStatus?.likelyForgotToStop
                  ? `Started ${formatTimeShort(snapshot.activeSleepStartISO)} · Tap to set wake time`
                  : `Started at ${formatTimeShort(snapshot.activeSleepStartISO)} · Tap to wake up`
                : displaySleepDay
                  ? displaySleepDay.dateKey === todayKey
                    ? isWeekendOffDay(displaySleepDay.dateKey, snapshot.profile)
                      ? `${displaySleepDay.sessions.length > 1 ? `Today (${displaySleepDay.sessions.length} sleeps)` : 'Today'} · Weekend off-day (no penalty)`
                      : `${displaySleepDay.sessions.length > 1 ? `Today (${displaySleepDay.sessions.length} sleeps)` : displaySleepDay.hasMainSleep ? 'Today' : 'Day sleep today'} · Wake ${formatTimeShort(displaySleepDay.mainSession.goalWakeTimeAtLog ?? snapshot.profile.wakeTime)}`
                    : isWeekendOffDay(displaySleepDay.dateKey, snapshot.profile)
                      ? `${displaySleepDay.dateKey} · Weekend rest`
                      : `${displaySleepDay.dateKey} · Wake target ${formatTimeShort(displaySleepDay.mainSession.goalWakeTimeAtLog ?? snapshot.profile.wakeTime)}`
                  : isWeekendOffDay(now, snapshot.profile)
                    ? `Weekend off-day · Cutoff ${formatTimeShort(cutoffStatus.cutoffTimeFormatted)}`
                    : `Target wake-up · Cutoff ${formatTimeShort(cutoffStatus.cutoffTimeFormatted)}`}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/15 text-xs">
            <span className="text-indigo-100/90 truncate">
              {((sleepEval.belowMinimumMin ?? 0) >= 15 ||
                (sleepEval.avgSleepDebtMin >= 45 && sleepEval.lastNightShortfallMin >= 30)) &&
              !snapshot.activeSleepStartISO
                ? `${formatDuration(sleepEval.belowMinimumMin && sleepEval.belowMinimumMin >= 15 ? sleepEval.belowMinimumMin : sleepEval.lastNightShortfallMin)} shortfall`
                : (sleepEval.wakeAlignmentStatus === 'late' || sleepEval.wakeAlignmentStatus === 'slightly-late') &&
                    !snapshot.activeSleepStartISO &&
                    typeof sleepEval.avgWakeShiftMin === 'number'
                  ? `Waking +${formatDuration(Math.abs(sleepEval.avgWakeShiftMin))} late`
                  : sleepEval.bedtimeSpreadMin >= 60 && !snapshot.activeSleepStartISO
                    ? `±${formatDuration(sleepEval.bedtimeSpreadMin / 2)} bedtime drift`
                    : `Bedtime ~${formatTimeShort(cutoffStatus.effectiveBedTimeHHmm)}`}
            </span>
            <span className="font-semibold text-white shrink-0">
              Open Sleep
            </span>
          </div>
        </motion.div>

        {/* Box 3: Workout (Emerald-teal tab gradient matching WorkoutsView hero) */}
        <motion.div
          role="button"
          tabIndex={0}
          whileHover={{y: -2}}
          whileTap={{scale: 0.985}}
          onClick={() => onNavigate('workouts')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onNavigate('workouts');
            }
          }}
          className="cursor-pointer group rounded-[26px] bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-900 dark:from-emerald-950 dark:via-slate-900 dark:to-teal-950 text-white p-5 sm:p-6 shadow-lg shadow-emerald-950/15 dark:shadow-none border border-emerald-500/25 dark:border-slate-800 flex flex-col justify-between min-h-[168px] sm:min-h-[224px] transition"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white/15 text-white flex items-center justify-center shrink-0">
                <Dumbbell className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold tracking-tight text-white">
                  Workout
                </h2>
                <p className="text-xs text-emerald-100/90">
                  Exercise &amp; activity
                </p>
              </div>
            </div>

            {workoutConsistency.workedOutToday ? (
              <div className="w-7 h-7 rounded-full bg-white text-emerald-700 flex items-center justify-center shrink-0 shadow-xs">
                <Check className="w-4 h-4" />
              </div>
            ) : (
              <ArrowUpRight className="w-4 h-4 text-emerald-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0" />
            )}
          </div>

          <div className="my-4">
            <div className="font-mono-tabular text-2xl sm:text-[26px] font-extrabold tracking-tight text-white">
              {workoutConsistency.workedOutToday
                ? todayWorkouts[0].durationMin
                  ? `${todayWorkouts[0].durationMin} min`
                  : 'Done'
                : `${workoutConsistency.daysActiveThisWeek} / 7 days`}
            </div>
            <p className="mt-1 text-xs text-emerald-100/85">
              {workoutConsistency.workedOutToday
                ? `${WORKOUT_CATEGORY_LABELS[todayWorkouts[0].category]} logged today`
                : 'Active days this week'}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/15 text-xs">
            <span className="text-emerald-100/90 truncate">
              {workoutConsistency.daysActiveLast30 > 0
                ? `${workoutConsistency.daysActiveLast30} active days in 30d`
                : 'No sessions logged yet'}
            </span>
            <span className="font-semibold text-white shrink-0">
              Open Workouts
            </span>
          </div>
        </motion.div>
      </section>

      {/* Bottom General Strip: Reminder Schedule + Stats/Widget Quick Access */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <div className="md:col-span-7 rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {isReminderPaused
                  ? 'Hydration Reminders Paused'
                  : nextReminderInMin !== null
                    ? `Next nudge in ${nextReminderInMin}m`
                    : todayIntakeMl >= totalGoalMl
                      ? 'Daily Hydration Goal Reached'
                      : 'Quiet Hours Active'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Stop-drinking cutoff at {formatTimeShort(cutoffStatus.cutoffTimeFormatted)} ·{' '}
                {snapshot.reminders.browserNotificationsEnabled ? 'Push alerts on' : 'Push alerts off'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isReminderPaused ? (
              <button
                type="button"
                onClick={resumeReminders}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 min-h-[38px]"
              >
                <Play className="w-3.5 h-3.5" />
                Resume
              </button>
            ) : nextReminderInMin !== null ? (
              <button
                type="button"
                onClick={() => pauseReminders(120)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[38px]"
              >
                <Pause className="w-3.5 h-3.5" />
                Pause 2h
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => onOpenSettings('reminders')}
              className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:opacity-90 min-h-[38px]"
            >
              Alerts
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('stats')}
          className="md:col-span-5 group rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-600 p-4 sm:p-5 text-left shadow-sm transition flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-white">Stats &amp; History</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Charts, trends &amp; daily logs
              </div>
            </div>
          </div>
          <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors shrink-0" />
        </button>
      </div>
    </div>
  );
};
