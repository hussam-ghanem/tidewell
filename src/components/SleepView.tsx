import React, {useMemo, useState} from 'react';
import {
  AlertCircle,
  BellOff,
  CheckCircle2,
  Clock,
  Edit3,
  Moon,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useWellness} from '../context/WellnessContext';
import {SleepQuality, SleepSession} from '../types/wellness';
import {
  computeSleepCycleRecommendations,
  computeSleepInterval,
  DEFAULT_WEEKEND_DAYS,
  formatDuration,
  formatTimeShort,
  formatWeekendDaysLabel,
  getProfileSleepGoalMin,
  getWakeGoalToleranceMin,
  getWeekendDays,
  isDaytimeNap,
  isWeekendOffDay,
  summarizeSleepByDay,
  toDateKey,
  WAKE_GOAL_TOLERANCE_MIN,
} from '../utils/wellnessEngine';

const WAKE_TOLERANCE_PRESETS = [10, 15, 30, 45, 60];

const QUICK_BEDTIMES = ['22:30', '23:30', '00:30', '01:30'];

const WEEKDAY_OPTIONS: Array<{day: number; label: string; fullName: string}> = [
  {day: 1, label: 'Mon', fullName: 'Monday'},
  {day: 2, label: 'Tue', fullName: 'Tuesday'},
  {day: 3, label: 'Wed', fullName: 'Wednesday'},
  {day: 4, label: 'Thu', fullName: 'Thursday'},
  {day: 5, label: 'Fri', fullName: 'Friday'},
  {day: 6, label: 'Sat', fullName: 'Saturday'},
  {day: 0, label: 'Sun', fullName: 'Sunday'},
];

export const SleepView: React.FC<{
  onOpenSettings?: (tab?: 'profile' | 'drinks' | 'reminders' | 'backup') => void;
}> = ({onOpenSettings}) => {
  const {
    snapshot,
    now,
    learnedSleep,
    cutoffStatus,
    sleepTimerStatus,
    sleepEval,
    startSleepTimer,
    cancelSleepTimer,
    finishSleepTimer,
    quickLogLastNightSleep,
    saveSleepSession,
    deleteSleepSession,
    updateProfile,
    testCutoffAlert,
  } = useWellness();

  const [showLogModal, setShowLogModal] = useState(false);
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [showFinishTimerModal, setShowFinishTimerModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Forgot Last Night / Past Night Quick Form
  const [forgotWakeDate, setForgotWakeDate] = useState<string>(() => toDateKey());
  const [forgotBedTime, setForgotBedTime] = useState<string>('23:30');
  const [forgotWakeTime, setForgotWakeTime] = useState<string>(snapshot.profile.wakeTime);
  const [forgotQuality, setForgotQuality] = useState<SleepQuality>('rested');

  // Finish Timer Modal State
  const [finishQuality, setFinishQuality] = useState<SleepQuality>('rested');
  const [finishWakeDate, setFinishWakeDate] = useState<string>(() => toDateKey());
  const [finishWakeTime, setFinishWakeTime] = useState<string>(() =>
    `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`
  );
  const [finishTimerError, setFinishTimerError] = useState<string | null>(null);

  // Manual Full Log/Edit Form
  const [wakeDate, setWakeDate] = useState<string>(toDateKey());
  const [bedTimeStr, setBedTimeStr] = useState<string>(learnedSleep.learnedBedTimeHHmm);
  const [wakeTimeStr, setWakeTimeStr] = useState<string>(snapshot.profile.wakeTime);
  const [quality, setQuality] = useState<SleepQuality>('rested');
  const [notes, setNotes] = useState<string>('');

  const sessions = useMemo(
    () =>
      snapshot.sleepSessions
        .filter((s) => !s.deletedAt)
        .sort((a, b) => new Date(b.wakeTimeISO).getTime() - new Date(a.wakeTimeISO).getTime()),
    [snapshot.sleepSessions]
  );

  const daySummaries = useMemo(() => summarizeSleepByDay(sessions), [sessions]);
  const daySummaryMap = useMemo(
    () => new Map(daySummaries.map((d) => [d.dateKey, d])),
    [daySummaries]
  );
  const todaySummary = daySummaryMap.get(toDateKey(now)) ?? null;

  const cycleOptions = useMemo(
    () =>
      computeSleepCycleRecommendations(
        snapshot.profile.wakeTime,
        sleepEval.recoveryNudgeMin ?? 0,
        cutoffStatus.effectiveBedTimeHHmm,
        snapshot.profile.sleepGoalHours
      ),
    [
      snapshot.profile.wakeTime,
      snapshot.profile.sleepGoalHours,
      sleepEval.recoveryNudgeMin,
      cutoffStatus.effectiveBedTimeHHmm,
    ]
  );

  const activeSleepGoalMin = getProfileSleepGoalMin(snapshot.profile);
  const weekendRelaxedEnabled = snapshot.profile.weekendRelaxedEnabled !== false;
  const activeWeekendDays = getWeekendDays(snapshot.profile);
  const weekendDaysSummary = formatWeekendDaysLabel(activeWeekendDays);

  const toggleWeekendDay = (day: number) => {
    const baseDays = Array.isArray(snapshot.profile.weekendDays)
      ? snapshot.profile.weekendDays
      : DEFAULT_WEEKEND_DAYS;
    const exists = baseDays.includes(day);
    const nextDays = exists ? baseDays.filter((d) => d !== day) : [...baseDays, day];
    updateProfile({
      weekendDays: nextDays,
      weekendRelaxedEnabled: nextDays.length > 0 ? true : false,
    });
  };

  const activeSleepMinutes = snapshot.activeSleepStartISO
    ? Math.max(0, Math.round((now.getTime() - new Date(snapshot.activeSleepStartISO).getTime()) / 60_000))
    : 0;

  const manualPreview = useMemo(
    () => computeSleepInterval(bedTimeStr, wakeTimeStr, wakeDate || toDateKey()),
    [bedTimeStr, wakeTimeStr, wakeDate]
  );

  const forgotPreview = useMemo(
    () => computeSleepInterval(forgotBedTime, forgotWakeTime, forgotWakeDate || toDateKey()),
    [forgotBedTime, forgotWakeTime, forgotWakeDate]
  );

  const openManualModal = (existing?: SleepSession) => {
    if (existing) {
      setEditingId(existing.id);
      setWakeDate(existing.dateKey);
      const b = new Date(existing.bedTimeISO);
      const w = new Date(existing.wakeTimeISO);
      setBedTimeStr(`${String(b.getHours()).padStart(2, '0')}:${String(b.getMinutes()).padStart(2, '0')}`);
      setWakeTimeStr(`${String(w.getHours()).padStart(2, '0')}:${String(w.getMinutes()).padStart(2, '0')}`);
      setQuality(existing.quality);
      setNotes(existing.notes ?? '');
    } else {
      setEditingId(null);
      setWakeDate(toDateKey());
      setBedTimeStr(learnedSleep.learnedBedTimeHHmm);
      setWakeTimeStr(snapshot.profile.wakeTime);
      setQuality('rested');
      setNotes('');
    }
    setShowLogModal(true);
  };

  const applyNapPreset = (minutes: number) => {
    const todayKey = toDateKey(now);
    setWakeDate(todayKey);
    const hourNow = now.getHours();
    const end = new Date(now);
    if (hourNow < 9 || hourNow > 21) {
      end.setHours(13, 0, 0, 0);
    }
    const start = new Date(end.getTime() - minutes * 60_000);
    setBedTimeStr(`${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`);
    setWakeTimeStr(`${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`);
    setNotes('Daytime nap');
  };

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    const interval = computeSleepInterval(bedTimeStr, wakeTimeStr, wakeDate || toDateKey());
    saveSleepSession({
      id: editingId ?? undefined,
      dateKey: interval.dateKey,
      bedTimeISO: interval.bedTimeISO,
      wakeTimeISO: interval.wakeTimeISO,
      durationMin: interval.durationMin,
      quality,
      notes: notes.trim() || undefined,
    });
    setShowLogModal(false);
  };

  const openFinishTimerModal = () => {
    const fallbackNowHHmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    setFinishQuality('rested');
    setFinishWakeDate(sleepTimerStatus?.suggestedWakeDateKey ?? toDateKey(now));
    setFinishWakeTime(sleepTimerStatus?.suggestedWakeHHmm ?? fallbackNowHHmm);
    setFinishTimerError(null);
    setShowFinishTimerModal(true);
  };

  const finishWakePreview = useMemo(() => {
    if (!snapshot.activeSleepStartISO) return null;
    const bed = new Date(snapshot.activeSleepStartISO);
    const [wy, wm, wd] = (finishWakeDate || toDateKey(now)).split('-').map(Number);
    const [wh, wmin] = (finishWakeTime || '07:00').split(':').map(Number);
    const wake = new Date(wy, (wm || 1) - 1, wd || 1, wh || 0, wmin || 0, 0, 0);
    const durationMin = Math.round((wake.getTime() - bed.getTime()) / 60_000);
    const valid =
      !Number.isNaN(wake.getTime()) &&
      durationMin >= 1 &&
      wake.getTime() <= now.getTime() + 5 * 60_000;
    return {
      bed,
      wake,
      durationMin,
      valid,
      isFuture: wake.getTime() > now.getTime() + 5 * 60_000,
      isNap:
        valid &&
        isDaytimeNap({
          id: 'finish-preview',
          dateKey: toDateKey(wake),
          bedTimeISO: bed.toISOString(),
          wakeTimeISO: wake.toISOString(),
          durationMin,
          quality: finishQuality,
          updatedAt: '',
        }),
    };
  }, [snapshot.activeSleepStartISO, finishWakeDate, finishWakeTime, finishQuality, now]);

  const handleFinishActiveTimer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!finishWakePreview || !finishWakePreview.valid) {
      setFinishTimerError(
        finishWakePreview?.isFuture
          ? 'Wake-up time cannot be in the future.'
          : 'Wake-up time must be after you went to sleep.'
      );
      return;
    }
    finishSleepTimer(finishQuality, undefined, finishWakePreview.wake.toISOString());
    setShowFinishTimerModal(false);
  };

  const handleForgotSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    quickLogLastNightSleep(forgotBedTime, forgotWakeTime, forgotQuality, forgotWakeDate);
    setShowForgotModal(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Adaptive Sleep Tracker
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            Tap when you go to sleep and wake up—Tidewell learns your approximate rhythm and recommends ideal bedtimes.
          </p>
        </div>

        <button
          onClick={() => openManualModal()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition min-h-[42px] self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Log Sleep / Nap
        </button>
      </div>

      {/* Hero Sleep Action Card */}
      <motion.section
        initial={{opacity: 0, y: 12}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.28, ease: [0.16, 1, 0.3, 1]}}
        className="rounded-[28px] bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 text-white p-6 sm:p-8 shadow-xl shadow-indigo-950/15"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-200">
              <Sparkles className="w-3.5 h-3.5" />
              {learnedSleep.hasEnoughData
                ? `Learned usual schedule (${learnedSleep.nightsCount} nights): ${formatTimeShort(learnedSleep.learnedBedTimeHHmm)} → ${formatTimeShort(learnedSleep.learnedWakeTimeHHmm)}`
                : 'Log your nights and naps — Tidewell learns your schedule automatically'}
            </span>

            {snapshot.activeSleepStartISO ? (
              <div>
                <div className="font-mono-tabular text-4xl sm:text-5xl font-extrabold tracking-tight">
                  {formatDuration(activeSleepMinutes)}
                </div>
                <p className="text-sm text-indigo-100 mt-1">
                  {sleepTimerStatus?.likelyForgotToStop
                    ? `Sleeping since ${formatTimeShort(snapshot.activeSleepStartISO)} · Forgot to tap I Woke Up? Set your actual wake time`
                    : `Sleeping since ${formatTimeShort(snapshot.activeSleepStartISO)} · Tap "I Woke Up" when ready`}
                </p>
              </div>
            ) : (
              <div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  {(sleepEval.belowMinimumMin ?? 0) >= 15
                    ? `You slept ${formatDuration(sleepEval.belowMinimumMin ?? 0)} below 6h minimum`
                    : sleepEval.avgSleepDebtMin >= 45 && sleepEval.lastNightShortfallMin >= 30
                      ? `You slept ${formatDuration(sleepEval.lastNightShortfallMin)} less last night`
                      : sleepEval.verdict !== 'on-track' && sleepEval.verdict !== 'insufficient-data'
                        ? sleepEval.headline
                        : todaySummary
                          ? `Today's rest: ${formatDuration(todaySummary.totalDurationMin)}${todaySummary.sessions.length > 1 ? ` (${todaySummary.sessions.length} sleeps)` : !todaySummary.hasMainSleep ? ' · Day sleep' : ''}`
                          : learnedSleep.hasEnoughData
                            ? `Averaging ${formatDuration(learnedSleep.avgDurationMin)} per night`
                            : 'Ready to track tonight or a nap'}
                </h2>
                <p className="text-sm text-indigo-100 mt-1">
                  {todaySummary && ((sleepEval.belowMinimumMin ?? 0) >= 15 || sleepEval.verdict === 'needs-improvement')
                    ? `Today's logged total: ${formatDuration(todaySummary.totalDurationMin)} · `
                    : ''}
                  {sleepEval.recoveryNudgeMin && sleepEval.recoveryNudgeMin > 0
                    ? `Recovery bedtime: ${formatTimeShort(cutoffStatus.effectiveBedTimeHHmm)} (-${sleepEval.recoveryNudgeMin}m) · `
                    : weekendRelaxedEnabled && isWeekendOffDay(now, snapshot.profile)
                      ? `Weekend off-day (${weekendDaysSummary}) · Extra sleep OK · `
                      : `Target wake-up: ${formatTimeShort(snapshot.profile.wakeTime)} · `}
                  Stop drinking cutoff at {formatTimeShort(cutoffStatus.cutoffTimeFormatted)}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row md:flex-col gap-2.5 shrink-0">
            {snapshot.activeSleepStartISO ? (
              <>
                <button
                  onClick={openFinishTimerModal}
                  className="px-6 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-white text-sm font-bold shadow-lg active:scale-[0.97] transition min-h-[52px] whitespace-nowrap"
                >
                  {sleepTimerStatus?.likelyForgotToStop ? 'Set Actual Wake Time' : 'I Woke Up'}
                </button>
                <button
                  onClick={cancelSleepTimer}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium text-indigo-100 transition"
                >
                  Cancel Timer
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={startSleepTimer}
                  className="px-6 py-3.5 rounded-2xl bg-white text-indigo-700 hover:bg-indigo-50 text-sm font-bold shadow-lg active:scale-[0.97] transition min-h-[52px] whitespace-nowrap"
                >
                  I&apos;m Going to Sleep
                </button>
                <button
                  onClick={() => {
                    setForgotWakeDate(toDateKey());
                    setForgotBedTime(learnedSleep.learnedBedTimeHHmm);
                    setForgotWakeTime(snapshot.profile.wakeTime);
                    setShowForgotModal(true);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold text-white transition min-h-[40px] whitespace-nowrap"
                >
                  Forgot to tap?
                </button>
              </>
            )}
          </div>
        </div>
      </motion.section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Wake-Up Target -> Auto-Suggested Bedtime Cycles + Verdict */}
        <div className="lg:col-span-7 space-y-6">
          {/* Wake-Up Driven Sleep Cycle Recommender */}
          <section className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  When Do You Want to Wake Up?
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Pick when you want to wake up—Tidewell suggests 6, 5, and 4 sleep-cycle bedtimes automatically.
                </p>
              </div>
              <input
                type="time"
                aria-label="Target wake-up time"
                value={snapshot.profile.wakeTime}
                onChange={(e) => {
                  if (/^\d{2}:\d{2}$/.test(e.target.value)) {
                    updateProfile({wakeTime: e.target.value});
                  }
                }}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-base font-mono-tabular font-bold text-slate-900 dark:text-white shrink-0 min-h-[44px]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {cycleOptions.map((opt) => (
                <div
                  key={opt.cycles}
                  className={`rounded-2xl p-4 border text-left ${
                    opt.recommended
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                      : opt.isRecovery
                        ? 'border-emerald-400/70 bg-emerald-50/60 dark:border-emerald-700 dark:bg-emerald-950/25'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30'
                  }`}
                >
                  <div
                    className={`text-[11px] font-semibold ${
                      opt.isRecovery && !opt.recommended
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-indigo-600 dark:text-indigo-400'
                    }`}
                  >
                    {opt.cycles} Cycles{' '}
                    {opt.recommended
                      ? opt.shiftEarlierMin
                        ? '· Recovery Target'
                        : '· Recommended'
                      : opt.isRecovery
                        ? '· Recovery Option'
                        : ''}
                  </div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                    {formatTimeShort(opt.bedTimeHHmm)}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    {opt.label}
                  </div>
                </div>
              ))}
            </div>

            {/* Customizable Wake-Up Flexibility Window */}
            {(() => {
              const wakeToleranceMin = getWakeGoalToleranceMin(snapshot.profile);
              return (
                <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/70 p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        On-Time Wake Window
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Waking within ±{wakeToleranceMin} min of your goal counts as on target.
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">±</span>
                      <input
                        type="number"
                        min={5}
                        max={90}
                        step={5}
                        aria-label="Custom wake window tolerance in minutes"
                        value={wakeToleranceMin}
                        onChange={(e) => {
                          const parsed = parseInt(e.target.value, 10);
                          if (Number.isFinite(parsed)) {
                            updateProfile({
                              wakeGoalToleranceMin: Math.max(5, Math.min(90, parsed)),
                            });
                          }
                        }}
                        className="w-14 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-center text-xs font-mono-tabular font-bold text-slate-900 dark:text-white min-h-[32px]"
                      />
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">min</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {WAKE_TOLERANCE_PRESETS.map((preset) => {
                      const active = wakeToleranceMin === preset;
                      return (
                        <button
                          type="button"
                          key={preset}
                          onClick={() => updateProfile({wakeGoalToleranceMin: preset})}
                          aria-pressed={active}
                          className={`py-1.5 rounded-xl border text-[11px] font-semibold font-mono-tabular transition min-h-[34px] ${
                            active
                              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                          }`}
                        >
                          ±{preset}m
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Customizable Wake-Up Flexibility Window */}
            {(() => {
              const wakeToleranceMin = getWakeGoalToleranceMin(snapshot.profile);
              return (
                <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/70 p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        On-Time Wake Window
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Waking within ±{wakeToleranceMin} min of your goal counts as on target.
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">±</span>
                      <input
                        type="number"
                        min={5}
                        max={90}
                        step={5}
                        aria-label="Custom wake window tolerance in minutes"
                        value={wakeToleranceMin}
                        onChange={(e) => {
                          const parsed = parseInt(e.target.value, 10);
                          if (Number.isFinite(parsed)) {
                            updateProfile({
                              wakeGoalToleranceMin: Math.max(5, Math.min(90, parsed)),
                            });
                          }
                        }}
                        className="w-14 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-center text-xs font-mono-tabular font-bold text-slate-900 dark:text-white min-h-[32px]"
                      />
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">min</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {WAKE_TOLERANCE_PRESETS.map((preset) => {
                      const active = wakeToleranceMin === preset;
                      return (
                        <button
                          type="button"
                          key={preset}
                          onClick={() => updateProfile({wakeGoalToleranceMin: preset})}
                          aria-pressed={active}
                          className={`py-1.5 rounded-xl border text-[11px] font-semibold font-mono-tabular transition min-h-[34px] ${
                            active
                              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                          }`}
                        >
                          ±{preset}m
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Relaxed Weekend / Off-Days Selector */}
            <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/70 p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    Relaxed Weekend Days (No Work)
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Sleeping more, waking late, or missing your weekday goal on selected days won&apos;t penalize your score.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0 min-h-[28px]">
                  <input
                    type="checkbox"
                    aria-label="Enable relaxed weekend days"
                    checked={weekendRelaxedEnabled}
                    onChange={(e) => {
                      const nextEnabled = e.target.checked;
                      const currentDays = Array.isArray(snapshot.profile.weekendDays)
                        ? snapshot.profile.weekendDays
                        : DEFAULT_WEEKEND_DAYS;
                      updateProfile({
                        weekendRelaxedEnabled: nextEnabled,
                        weekendDays:
                          nextEnabled && currentDays.length === 0
                            ? DEFAULT_WEEKEND_DAYS
                            : currentDays,
                      });
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  <span>{weekendRelaxedEnabled ? weekendDaysSummary : 'Off'}</span>
                </label>
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAY_OPTIONS.map((opt) => {
                  const selected =
                    weekendRelaxedEnabled && activeWeekendDays.includes(opt.day);
                  return (
                    <button
                      type="button"
                      key={opt.day}
                      onClick={() => toggleWeekendDay(opt.day)}
                      aria-pressed={selected}
                      aria-label={`Toggle ${opt.fullName} as relaxed off-day`}
                      className={`py-2 rounded-xl border text-[11px] font-semibold transition min-h-[38px] ${
                        selected
                          ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-2">
                <BellOff className="w-4 h-4 text-indigo-500 shrink-0" />
                <span>
                  {snapshot.reminders.cutoffAlertEnabled
                    ? `Stop-drinking cutoff at ${formatTimeShort(cutoffStatus.cutoffTimeFormatted)} (${cutoffStatus.cutoffReason ?? `${snapshot.profile.preSleepCutoffMin} min before bedtime`})`
                    : `Bedtime cutoff alert is off (${snapshot.profile.preSleepCutoffMin} min before bedtime)`}
                </span>
              </div>
              <div className="flex items-center gap-3">
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={() => onOpenSettings('reminders')}
                    className="font-semibold text-slate-700 dark:text-slate-200 hover:underline"
                  >
                    Adjust cutoff
                  </button>
                )}
                <button
                  type="button"
                  onClick={testCutoffAlert}
                  className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Test Cutoff Alert
                </button>
              </div>
            </div>
          </section>

          {/* Sleep Evaluation & Improvement Verdict */}
          <section className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-start gap-3">
              {sleepEval.verdict === 'on-track' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
              ) : sleepEval.verdict === 'needs-improvement' ? (
                <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              ) : (
                <Moon className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Should You Improve?
                </span>
                <h3 className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">
                  {sleepEval.headline}
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {sleepEval.summary}
                </p>
              </div>
            </div>

            {sleepEval.verdict !== 'insufficient-data' && (
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/85 dark:bg-slate-800/45 p-3.5 sm:p-4 flex flex-col justify-between min-h-[108px]">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    7-Day Avg
                  </span>
                  <span className="font-mono-tabular text-lg sm:text-xl font-bold text-slate-900 dark:text-white my-1 whitespace-nowrap">
                    {formatDuration(sleepEval.avgDurationMin)}
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    {sleepEval.avgDurationMin >= 450
                      ? '7.5h+ optimal'
                      : sleepEval.avgDurationMin >= 360
                        ? '6h+ minimum met'
                        : 'Below 6h min'}
                  </span>
                </div>

                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/85 dark:bg-slate-800/45 p-3.5 sm:p-4 flex flex-col justify-between min-h-[108px]">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Bedtime Drift
                  </span>
                  <span className="font-mono-tabular text-lg sm:text-xl font-bold text-slate-900 dark:text-white my-1 whitespace-nowrap">
                    ±{formatDuration(sleepEval.bedtimeSpreadMin / 2)}
                  </span>
                  <span
                    className={`text-[10px] font-medium ${
                      sleepEval.bedtimeDriftDirection && sleepEval.bedtimeDriftDirection !== 'steady'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {sleepEval.bedtimeDriftDirection && sleepEval.bedtimeDriftDirection !== 'steady'
                      ? sleepEval.bedtimeDriftDirection === 'irregular'
                        ? 'Irregular timing'
                        : `Shifted ${sleepEval.bedtimeDriftDirection}`
                      : 'Steady bedtime'}
                  </span>
                </div>

                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/85 dark:bg-slate-800/45 p-3.5 sm:p-4 flex flex-col justify-between min-h-[108px]">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Wake vs Goal
                  </span>
                  <span
                    className={`font-mono-tabular text-lg sm:text-xl font-bold my-1 whitespace-nowrap ${
                      sleepEval.wakeAlignmentStatus === 'late'
                        ? 'text-rose-600 dark:text-rose-400'
                        : sleepEval.wakeAlignmentStatus === 'slightly-late'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {typeof sleepEval.avgWakeShiftMin === 'number' &&
                    Math.abs(sleepEval.avgWakeShiftMin) >
                      (sleepEval.wakeGoalToleranceMin ?? WAKE_GOAL_TOLERANCE_MIN)
                      ? `${sleepEval.avgWakeShiftMin > 0 ? '+' : '-'}${formatDuration(Math.abs(sleepEval.avgWakeShiftMin))}`
                      : 'On target'}
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    {typeof sleepEval.wakeGoalHitRatePct === 'number' && (sleepEval.accountableNightsCount ?? 0) > 0
                      ? `${sleepEval.wakeGoalHitRatePct}% within ±${sleepEval.wakeGoalToleranceMin ?? WAKE_GOAL_TOLERANCE_MIN}m`
                      : sleepEval.evaluatedWakeGoalHHmm &&
                          sleepEval.evaluatedWakeGoalHHmm !== snapshot.profile.wakeTime
                        ? `Logged vs ${formatTimeShort(sleepEval.evaluatedWakeGoalHHmm)}`
                        : `Goal ${formatTimeShort(snapshot.profile.wakeTime)}`}
                  </span>
                </div>

                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/85 dark:bg-slate-800/45 p-3.5 sm:p-4 flex flex-col justify-between min-h-[108px]">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Regularity
                  </span>
                  <span className="font-mono-tabular text-lg sm:text-xl font-bold text-slate-900 dark:text-white my-1 whitespace-nowrap">
                    {sleepEval.regularityScore}%
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    {sleepEval.targetHitRatePct}% optimal hit
                  </span>
                </div>
              </div>
            )}

            {sleepEval.morningLightRange && sleepEval.windDownStartHHmm && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-900/50 px-3 py-2 flex items-center gap-2.5 text-xs">
                  <Sun className="w-4 h-4 text-amber-500 shrink-0" />
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-white block">
                      Morning Light Anchor
                    </span>
                    <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                      {sleepEval.morningLightRange}
                    </span>
                  </div>
                </div>
                <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50 px-3 py-2 flex items-center gap-2.5 text-xs">
                  <Clock className="w-4 h-4 text-indigo-500 shrink-0" />
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-white block">
                      Dim Lights &amp; Wind-Down
                    </span>
                    <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                      Start around {formatTimeShort(sleepEval.windDownStartHHmm)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              {sleepEval.recommendations.map((rec, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span aria-hidden="true" className="font-bold text-indigo-500">
                    ·
                  </span>
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Right Column: Recent Nights */}
        <div className="lg:col-span-5">
          <section className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white pb-3 border-b border-slate-100 dark:border-slate-800">
              Sleep History ({sessions.length} {sessions.length === 1 ? 'log' : 'logs'})
            </h3>
            {sessions.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No sleep logged yet. Tap &quot;I&apos;m Going to Sleep&quot; tonight or log a nap or past night.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[460px] overflow-y-auto">
                {sessions.slice(0, 20).map((s) => {
                  const isNap = isDaytimeNap(s);
                  const isWeekend = !isNap && isWeekendOffDay(s.dateKey, snapshot.profile);
                  const daySum = daySummaryMap.get(s.dateKey);
                  const historicalGoalMin =
                    s.goalDurationMinAtLog ??
                    daySum?.mainSession.goalDurationMinAtLog ??
                    activeSleepGoalMin;
                  const minDayTarget = Math.min(360, historicalGoalMin);
                  const belowMinDay =
                    !isNap && !isWeekend && daySum && daySum.hasMainSleep
                      ? Math.max(0, minDayTarget - daySum.totalDurationMin)
                      : 0;
                  const metMinBelowOpt =
                    !isNap &&
                    !isWeekend &&
                    daySum &&
                    daySum.hasMainSleep &&
                    belowMinDay === 0 &&
                    daySum.totalDurationMin < historicalGoalMin - 20;
                  return (
                    <li key={s.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                          <span className="font-mono-tabular">{formatDuration(s.durationMin)}</span>
                          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                            · {s.dateKey}
                          </span>
                          {isNap ? (
                            <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                              · Day sleep (counts)
                            </span>
                          ) : isWeekend ? (
                            <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                              · Weekend rest
                            </span>
                          ) : belowMinDay >= 15 ? (
                            <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                              · -{formatDuration(belowMinDay)} under min
                            </span>
                          ) : metMinBelowOpt ? (
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              · 6h+ min met
                            </span>
                          ) : null}
                          {daySum && daySum.sessions.length > 1 && !isNap && (
                            <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500">
                              · Day total {formatDuration(daySum.totalDurationMin)}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                          <Moon className="w-3 h-3" />
                          <span>{formatTimeShort(s.bedTimeISO)}</span>
                          <span>→</span>
                          <Sun className="w-3 h-3" />
                          <span>{formatTimeShort(s.wakeTimeISO)}</span>
                          <span>·</span>
                          <span className="capitalize">{s.quality}</span>
                          {s.notes && (
                            <>
                              <span>·</span>
                              <span className="truncate max-w-[140px]">{s.notes}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => openManualModal(s)}
                          aria-label="Edit sleep session"
                          className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => deleteSleepSession(s.id)}
                          aria-label="Delete sleep session"
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Forgot to Tap Last Night? Quick-Log Modal */}
      <AnimatePresence>
        {showForgotModal && (
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
          >
            <motion.div
              initial={{opacity: 0, y: 24, scale: 0.98}}
              animate={{opacity: 1, y: 0, scale: 1}}
              exit={{opacity: 0, y: 16}}
              transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
              className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl"
            >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Quick-Log Last Night
              </h3>
              <button
                onClick={() => setShowForgotModal(false)}
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleForgotSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                  Approximately when did you fall asleep?
                </label>
                <div className="grid grid-cols-4 gap-2 mb-2">
                  {QUICK_BEDTIMES.map((bt) => (
                    <button
                      type="button"
                      key={bt}
                      onClick={() => setForgotBedTime(bt)}
                      className={`py-2 rounded-xl border text-xs font-mono-tabular font-semibold ${
                        forgotBedTime === bt
                          ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {formatTimeShort(bt)}
                    </button>
                  ))}
                </div>
                <input
                  type="time"
                  value={forgotBedTime}
                  onChange={(e) => setForgotBedTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Wake-up Date
                  </label>
                  <input
                    type="date"
                    max={toDateKey()}
                    value={forgotWakeDate}
                    onChange={(e) => setForgotWakeDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Woke Up Time
                  </label>
                  <input
                    type="time"
                    value={forgotWakeTime}
                    onChange={(e) => setForgotWakeTime(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  How did you feel?
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['rested', 'fair', 'restless'] as SleepQuality[]).map((q) => (
                    <button
                      type="button"
                      key={q}
                      onClick={() => setForgotQuality(q)}
                      className={`py-2 rounded-xl border text-xs font-semibold capitalize min-h-[42px] ${
                        forgotQuality === q
                          ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  {isDaytimeNap({
                    id: 'preview',
                    ...forgotPreview,
                    quality: forgotQuality,
                    updatedAt: '',
                  })
                    ? 'Day sleep / Nap (counts toward daily rest)'
                    : 'Overnight sleep'}
                </span>
                <span className="font-mono-tabular font-bold text-indigo-600 dark:text-indigo-400">
                  {formatDuration(forgotPreview.durationMin)}
                </span>
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-indigo-600 text-white py-3 text-sm font-semibold hover:bg-indigo-700 min-h-[48px]"
              >
                Save Sleep Log
              </button>
            </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Finish Active Sleep Timer Modal */}
      <AnimatePresence>
        {showFinishTimerModal && (
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
          >
            <motion.div
              initial={{opacity: 0, y: 24, scale: 0.98}}
              animate={{opacity: 1, y: 0, scale: 1}}
              exit={{opacity: 0, y: 16}}
              transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
              className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl"
            >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {sleepTimerStatus?.likelyForgotToStop ? 'Confirm When You Woke Up' : 'Good Morning'}
                </h3>
                {snapshot.activeSleepStartISO && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Went to sleep {formatTimeShort(snapshot.activeSleepStartISO)} ({toDateKey(new Date(snapshot.activeSleepStartISO))})
                  </p>
                )}
              </div>
              <button
                onClick={() => setShowFinishTimerModal(false)}
                aria-label="Close wake timer modal"
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleFinishActiveTimer} className="mt-4 space-y-4">
              {sleepTimerStatus?.likelyForgotToStop && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                  Timer ran for <strong className="font-mono-tabular">{formatDuration(sleepTimerStatus.elapsedMin)}</strong>. We pre-filled{' '}
                  <strong className="font-mono-tabular">{formatTimeShort(sleepTimerStatus.suggestedWakeHHmm)}</strong>—adjust below if you woke at a different time.
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {sleepTimerStatus && (
                  <button
                    type="button"
                    onClick={() => {
                      setFinishWakeDate(sleepTimerStatus.suggestedWakeDateKey);
                      setFinishWakeTime(sleepTimerStatus.suggestedWakeHHmm);
                      setFinishTimerError(null);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:border-indigo-500"
                  >
                    {sleepTimerStatus.reason === 'forgotten-nap'
                      ? `90m Nap (${formatTimeShort(sleepTimerStatus.suggestedWakeHHmm)})`
                      : `Wake Goal (${formatTimeShort(snapshot.profile.wakeTime)})`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const nowHHmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
                    setFinishWakeDate(toDateKey(now));
                    setFinishWakeTime(nowHHmm);
                    setFinishTimerError(null);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400"
                >
                  Woke Now ({formatTimeShort(now.toISOString())})
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Wake-Up Date
                  </label>
                  <input
                    type="date"
                    max={toDateKey(now)}
                    value={finishWakeDate}
                    onChange={(e) => {
                      setFinishWakeDate(e.target.value);
                      setFinishTimerError(null);
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Actual Wake Time
                  </label>
                  <input
                    type="time"
                    value={finishWakeTime}
                    onChange={(e) => {
                      setFinishWakeTime(e.target.value);
                      setFinishTimerError(null);
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-white"
                    required
                  />
                </div>
              </div>

              {finishWakePreview && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    {finishWakePreview.valid
                      ? finishWakePreview.isNap
                        ? 'Day sleep / Nap (counts toward daily rest)'
                        : 'Overnight sleep'
                      : 'Invalid wake time'}
                  </span>
                  <span className="font-mono-tabular font-bold text-indigo-600 dark:text-indigo-400">
                    {finishWakePreview.valid ? formatDuration(finishWakePreview.durationMin) : '—'}
                  </span>
                </div>
              )}

              {finishTimerError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {finishTimerError}
                </p>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  How rested do you feel?
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['rested', 'fair', 'restless'] as SleepQuality[]).map((q) => (
                    <button
                      type="button"
                      key={q}
                      onClick={() => setFinishQuality(q)}
                      className={`py-2.5 rounded-xl border text-xs font-semibold capitalize min-h-[44px] ${
                        finishQuality === q
                          ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-indigo-600 text-white py-3 text-sm font-semibold hover:bg-indigo-700 min-h-[48px]"
              >
                Save Sleep Session
              </button>
              <button
                type="button"
                onClick={() => {
                  cancelSleepTimer();
                  setShowFinishTimerModal(false);
                }}
                className="w-full rounded-xl py-2 text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Discard timer without saving
              </button>
            </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full Manual Sleep Log / Edit Modal */}
      <AnimatePresence>
        {showLogModal && (
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
          >
            <motion.div
              initial={{opacity: 0, y: 24, scale: 0.98}}
              animate={{opacity: 1, y: 0, scale: 1}}
              exit={{opacity: 0, y: 16}}
              transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
              className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl"
            >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingId ? 'Edit Sleep Log' : 'Log Sleep or Nap'}
              </h3>
              <button
                onClick={() => setShowLogModal(false)}
                aria-label="Close modal"
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveManual} className="mt-4 space-y-4">
              {!editingId && (
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setWakeDate(toDateKey(now));
                      setBedTimeStr(learnedSleep.learnedBedTimeHHmm);
                      setWakeTimeStr(snapshot.profile.wakeTime);
                      setNotes('');
                    }}
                    className="py-1.5 px-2 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-500"
                  >
                    Last Night
                  </button>
                  <button
                    type="button"
                    onClick={() => applyNapPreset(30)}
                    className="py-1.5 px-2 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-500"
                  >
                    30m Nap
                  </button>
                  <button
                    type="button"
                    onClick={() => applyNapPreset(60)}
                    className="py-1.5 px-2 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-500"
                  >
                    1h Nap
                  </button>
                  <button
                    type="button"
                    onClick={() => applyNapPreset(90)}
                    className="py-1.5 px-2 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-500"
                  >
                    90m Nap
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Wake-Up Date
                </label>
                <input
                  type="date"
                  max={toDateKey(now)}
                  value={wakeDate}
                  onChange={(e) => setWakeDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Fell Asleep
                  </label>
                  <input
                    type="time"
                    value={bedTimeStr}
                    onChange={(e) => setBedTimeStr(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Woke Up
                  </label>
                  <input
                    type="time"
                    value={wakeTimeStr}
                    onChange={(e) => setWakeTimeStr(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                    required
                  />
                </div>
              </div>

              <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-900/60 px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300">
                  {isDaytimeNap({
                    id: 'preview',
                    ...manualPreview,
                    quality,
                    notes: notes.trim() || undefined,
                    updatedAt: '',
                  })
                    ? 'Day sleep / Nap (counts toward daily rest)'
                    : 'Overnight sleep'}
                </span>
                <span className="font-mono-tabular font-bold text-indigo-700 dark:text-indigo-300">
                  {formatDuration(manualPreview.durationMin)}
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Sleep Quality
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['rested', 'fair', 'restless'] as SleepQuality[]).map((q) => (
                    <button
                      type="button"
                      key={q}
                      onClick={() => setQuality(q)}
                      className={`py-2 rounded-xl border text-xs font-semibold capitalize min-h-[42px] ${
                        quality === q
                          ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Note (optional)
                </label>
                <input
                  type="text"
                  maxLength={50}
                  placeholder="e.g., Daytime nap, Deep rest"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-indigo-600 text-white py-3 text-sm font-semibold hover:bg-indigo-700 min-h-[48px]"
              >
                Save Sleep Record
              </button>
            </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
