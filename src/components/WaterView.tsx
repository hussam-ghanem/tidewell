import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Bell,
  Clock,
  Edit3,
  Pause,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useWellness} from '../context/WellnessContext';
import {HydrationLog} from '../types/wellness';
import {
  addDays,
  computeHydrationDayRhythm,
  computeHydrationIntervalTimestamps,
  displayToMl,
  formatTimeAgo,
  formatTimeShort,
  mlToDisplay,
  toDateKey,
} from '../utils/wellnessEngine';
import {DrinkIcon} from './DrinkIcon';
import {LiquidGauge} from './LiquidGauge';

interface WaterViewProps {
  onOpenSettings: (initialTab?: 'profile' | 'drinks' | 'reminders' | 'backup') => void;
}

type IntervalMeasureMode = 'direct' | 'bottle';

interface BottleAnchorState {
  capacityMl: number;
  startLevel: number;
  startTimeHHmm: string;
  startDateKey: string;
  intervalMeasureMode?: IntervalMeasureMode;
}

const BOTTLE_CFG_STORAGE_KEY = 'tidewell_bottle_cfg_v1';

const DIRECT_INTERVAL_PRESETS_ML = [200, 300, 500, 750, 1000];

const START_LEVELS: Array<{value: number; label: string}> = [
  {value: 1, label: 'Full'},
  {value: 0.75, label: '3/4'},
  {value: 0.5, label: '1/2'},
  {value: 0.25, label: '1/4'},
];

const END_LEVELS: Array<{value: number; label: string}> = [
  {value: 0.75, label: '3/4'},
  {value: 0.5, label: '1/2'},
  {value: 0.25, label: '1/4'},
  {value: 0, label: 'Empty'},
];

function formatHHmmFromDate(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function readBottleAnchor(now: Date): BottleAnchorState {
  const todayKey = toDateKey(now);
  const twoHoursAgo = new Date(now.getTime() - 120 * 60_000);
  const fallbackStartHHmm =
    toDateKey(twoHoursAgo) === todayKey ? formatHHmmFromDate(twoHoursAgo) : '08:00';
  const fallback: BottleAnchorState = {
    capacityMl: 1000,
    startLevel: 1,
    startTimeHHmm: fallbackStartHHmm,
    startDateKey: todayKey,
    intervalMeasureMode: 'bottle',
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(BOTTLE_CFG_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<BottleAnchorState>;
    const sameDay = parsed.startDateKey === todayKey;
    return {
      capacityMl:
        typeof parsed.capacityMl === 'number' && parsed.capacityMl >= 100
          ? parsed.capacityMl
          : 1000,
      startLevel:
        sameDay && typeof parsed.startLevel === 'number' && parsed.startLevel > 0
          ? parsed.startLevel
          : 1,
      startTimeHHmm:
        sameDay && typeof parsed.startTimeHHmm === 'string' && /^\d{2}:\d{2}$/.test(parsed.startTimeHHmm)
          ? parsed.startTimeHHmm
          : fallbackStartHHmm,
      startDateKey: todayKey,
      intervalMeasureMode: parsed.intervalMeasureMode === 'direct' ? 'direct' : 'bottle',
    };
  } catch {
    return fallback;
  }
}

function writeBottleAnchor(anchor: BottleAnchorState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BOTTLE_CFG_STORAGE_KEY, JSON.stringify(anchor));
  } catch {
    // Ignore storage errors
  }
}

export const WaterView: React.FC<WaterViewProps> = ({onOpenSettings}) => {
  const {
    snapshot,
    now,
    todayLogs,
    todayIntakeMl,
    totalGoalMl,
    lastHydrationLog,
    defaultCup,
    pace,
    cutoffStatus,
    streak,
    nextReminderInMin,
    isReminderPaused,
    logDrink,
    updateHydrationLog,
    deleteHydrationLog,
    pauseReminders,
    resumeReminders,
  } = useWellness();

  const unit = snapshot.profile.volumeUnit;
  const activeDrinks = useMemo(
    () => snapshot.drinks.filter((d) => !d.archived),
    [snapshot.drinks]
  );

  // Custom / Interval Drink Modal State
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [modalMode, setModalMode] = useState<'single' | 'bottle'>('single');
  const [intervalMeasureMode, setIntervalMeasureMode] = useState<IntervalMeasureMode>('bottle');
  const [selectedDrinkId, setSelectedDrinkId] = useState<string>('water');
  const [customAmountInput, setCustomAmountInput] = useState<string>(unit === 'oz' ? '10' : '300');
  const [customDateInput, setCustomDateInput] = useState<string>(() => toDateKey());
  const [customTimeInput, setCustomTimeInput] = useState<string>('');
  const [customNote, setCustomNote] = useState<string>('');

  // Unlabeled Bottle Interval Estimator State
  const [bottleCapInput, setBottleCapInput] = useState<string>(unit === 'oz' ? '32' : '1000');
  const [bottleStartLevel, setBottleStartLevel] = useState<number>(1);
  const [bottleEndLevel, setBottleEndLevel] = useState<number>(0.5);
  const [bottleStartTimeInput, setBottleStartTimeInput] = useState<string>('09:00');

  // Edit Existing Log Modal State
  const [editingLog, setEditingLog] = useState<HydrationLog | null>(null);
  const [editVolInput, setEditVolInput] = useState<string>('');
  const [editDrinkId, setEditDrinkId] = useState<string>('');
  const [editDateKey, setEditDateKey] = useState<string>('');
  const [editTimeHHmm, setEditTimeHHmm] = useState<string>('');
  const [editStartTimeHHmm, setEditStartTimeHHmm] = useState<string>('');

  const lastDrinkObj = lastHydrationLog
    ? snapshot.drinks.find((d) => d.id === lastHydrationLog.drinkTypeId)
    : null;

  const remainingMl = Math.max(0, totalGoalMl - todayIntakeMl);

  const dayRhythm = useMemo(
    () =>
      computeHydrationDayRhythm(
        todayLogs,
        totalGoalMl,
        cutoffStatus.cutoffTimeFormatted
      ),
    [todayLogs, totalGoalMl, cutoffStatus.cutoffTimeFormatted]
  );

  const applyBottleEstimate = (capMl: number, startLvl: number, endLvl: number) => {
    const dropFrac = Math.max(0.05, startLvl - endLvl);
    const estMl = Math.max(25, Math.round((capMl * dropFrac) / 25) * 25);
    setCustomAmountInput(mlToDisplay(estMl, unit, false));
  };

  const openCustomModal = (defaultToYesterday = false, initialMode: 'single' | 'bottle' = 'single') => {
    const defaultDrink =
      (defaultCup && activeDrinks.find((d) => d.id === defaultCup.drinkTypeId)) ??
      activeDrinks[0] ??
      snapshot.drinks[0];
    const initialVolMl = defaultCup ? defaultCup.volumeMl : defaultDrink.defaultVolumeMl;
    const baseDate = defaultToYesterday ? addDays(now, -1) : now;
    const savedBottle = readBottleAnchor(now);
    const defaultEndLvl = savedBottle.startLevel > 0.5 ? 0.5 : 0;
    const savedMeasureMode = savedBottle.intervalMeasureMode ?? 'bottle';

    setModalMode(initialMode);
    setIntervalMeasureMode(savedMeasureMode);
    setSelectedDrinkId(initialMode === 'bottle' ? 'water' : defaultDrink.id);
    setCustomDateInput(toDateKey(baseDate));
    setCustomTimeInput(defaultToYesterday ? '14:00' : formatHHmmFromDate(now));
    setCustomNote('');

    setBottleCapInput(mlToDisplay(savedBottle.capacityMl, unit, false));
    setBottleStartLevel(savedBottle.startLevel);
    setBottleEndLevel(defaultEndLvl);
    setBottleStartTimeInput(defaultToYesterday ? '10:00' : savedBottle.startTimeHHmm);

    if (initialMode === 'bottle') {
      if (savedMeasureMode === 'bottle') {
        applyBottleEstimate(savedBottle.capacityMl, savedBottle.startLevel, defaultEndLvl);
      } else {
        setCustomAmountInput(mlToDisplay(500, unit, false));
      }
    } else {
      setCustomAmountInput(mlToDisplay(initialVolMl, unit, false));
    }
    setShowCustomModal(true);
  };

  const switchModalMode = (nextMode: 'single' | 'bottle') => {
    setModalMode(nextMode);
    if (nextMode === 'bottle') {
      if (intervalMeasureMode === 'bottle') {
        const capNum = parseFloat(bottleCapInput);
        const capMl = Number.isFinite(capNum) && capNum > 0 ? displayToMl(capNum, unit) : 1000;
        applyBottleEstimate(capMl, bottleStartLevel, bottleEndLevel);
      } else if (!parseFloat(customAmountInput)) {
        setCustomAmountInput(mlToDisplay(500, unit, false));
      }
    } else {
      const drink = activeDrinks.find((d) => d.id === selectedDrinkId) ?? snapshot.drinks[0];
      setCustomAmountInput(mlToDisplay(drink.defaultVolumeMl, unit, false));
    }
  };

  const switchIntervalMeasureMode = (nextMeasure: IntervalMeasureMode) => {
    setIntervalMeasureMode(nextMeasure);
    if (nextMeasure === 'bottle') {
      const capNum = parseFloat(bottleCapInput);
      const capMl = Number.isFinite(capNum) && capNum > 0 ? displayToMl(capNum, unit) : 1000;
      applyBottleEstimate(capMl, bottleStartLevel, bottleEndLevel);
    } else {
      const cur = parseFloat(customAmountInput);
      if (!Number.isFinite(cur) || cur <= 0) {
        setCustomAmountInput(mlToDisplay(500, unit, false));
      }
    }
  };

  const intervalPreview = useMemo(
    () =>
      computeHydrationIntervalTimestamps(
        customDateInput || toDateKey(now),
        bottleStartTimeInput,
        customTimeInput
      ),
    [customDateInput, bottleStartTimeInput, customTimeInput, now]
  );

  const bottleSpanLabel = useMemo(() => {
    if (!intervalPreview.startISO || intervalPreview.durationMin <= 0) {
      return '';
    }
    const h = Math.floor(intervalPreview.durationMin / 60);
    const m = intervalPreview.durationMin % 60;
    return h > 0 ? `${h}h ${m}m interval` : `${m}m interval`;
  }, [intervalPreview]);

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericVal = parseFloat(customAmountInput);
    if (!Number.isFinite(numericVal) || numericVal <= 0) return;
    const volumeMl = displayToMl(numericVal, unit);
    const safeDate = customDateInput || toDateKey(now);

    if (modalMode === 'bottle') {
      const {startISO, endISO} = computeHydrationIntervalTimestamps(
        safeDate,
        bottleStartTimeInput,
        customTimeInput
      );

      if (safeDate === toDateKey(now)) {
        const existing = readBottleAnchor(now);
        const capNum = parseFloat(bottleCapInput);
        const capMl =
          Number.isFinite(capNum) && capNum > 0 ? displayToMl(capNum, unit) : existing.capacityMl;
        const nextEndTime = /^\d{2}:\d{2}$/.test(customTimeInput)
          ? customTimeInput
          : formatHHmmFromDate(new Date(endISO));
        writeBottleAnchor({
          capacityMl: capMl,
          startLevel:
            intervalMeasureMode === 'bottle'
              ? bottleEndLevel > 0
                ? bottleEndLevel
                : 1
              : existing.startLevel,
          startTimeHHmm: nextEndTime,
          startDateKey: safeDate,
          intervalMeasureMode,
        });
      }

      const defaultNote =
        intervalMeasureMode === 'bottle' ? 'Bottle check-in' : 'Interval sips';
      const noteText = customNote.trim() || (startISO ? defaultNote : undefined);
      logDrink(volumeMl, selectedDrinkId, noteText, endISO, startISO);
      setShowCustomModal(false);
      return;
    }

    const endDate = new Date(`${safeDate}T12:00:00`);
    if (/^\d{2}:\d{2}$/.test(customTimeInput)) {
      const [h, m] = customTimeInput.split(':').map(Number);
      endDate.setHours(h, m, 0, 0);
    }
    logDrink(volumeMl, selectedDrinkId, customNote.trim() || undefined, endDate.toISOString());
    setShowCustomModal(false);
  };

  const openEditLog = (log: HydrationLog) => {
    setEditingLog(log);
    setEditVolInput(mlToDisplay(log.volumeMl, unit, false));
    setEditDrinkId(log.drinkTypeId);
    setEditDateKey(log.dateKey);
    const d = new Date(log.timestamp);
    setEditTimeHHmm(formatHHmmFromDate(d));
    if (log.intervalStartISO) {
      setEditStartTimeHHmm(formatHHmmFromDate(new Date(log.intervalStartISO)));
    } else {
      setEditStartTimeHHmm('');
    }
  };

  const handleSaveEditLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLog) return;
    const val = parseFloat(editVolInput);
    if (!Number.isFinite(val) || val <= 0) return;
    const volumeMl = displayToMl(val, unit);

    const safeDate = editDateKey || editingLog.dateKey;
    const {startISO: nextStartISO, endISO} = /^\d{2}:\d{2}$/.test(editStartTimeHHmm)
      ? computeHydrationIntervalTimestamps(safeDate, editStartTimeHHmm, editTimeHHmm)
      : (() => {
          const d = new Date(`${safeDate}T12:00:00`);
          if (/^\d{2}:\d{2}$/.test(editTimeHHmm)) {
            const [h, m] = editTimeHHmm.split(':').map(Number);
            d.setHours(h, m, 0, 0);
          }
          return {startISO: undefined, endISO: d.toISOString()};
        })();

    updateHydrationLog(editingLog.id, {
      volumeMl,
      drinkTypeId: editDrinkId,
      timestamp: endISO,
      intervalStartISO: nextStartISO,
    });
    setEditingLog(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Water &amp; Hydration
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Tap the liquid gauge for your default cup, or choose any container below.
          </p>
        </div>
        <button
          onClick={() => openCustomModal(false)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 transition min-h-[40px]"
        >
          <Plus className="w-3.5 h-3.5" />
          Log Custom Drink
        </button>
      </div>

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

      {/* Main Hydration Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Hero Liquid Gauge + Quick Sip */}
        <div className="lg:col-span-7 space-y-6">
          <motion.section
            initial={{opacity: 0, y: 12}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.28, ease: [0.16, 1, 0.3, 1]}}
            className="rounded-[28px] bg-gradient-to-br from-sky-600 via-sky-700 to-cyan-800 dark:from-sky-950 dark:via-slate-900 dark:to-cyan-950 text-white p-6 sm:p-7 shadow-xl shadow-sky-900/10 dark:shadow-none border border-sky-500/20 dark:border-slate-800"
          >
            <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8">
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

              <div className="flex-1 w-full space-y-3.5 text-center sm:text-left">
                <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2">
                  <span className="text-xs font-medium text-sky-200">
                    {lastHydrationLog
                      ? `Last sip ${formatTimeAgo(lastHydrationLog.timestamp, now)} · ${lastDrinkObj?.name ?? 'Drink'}`
                      : 'Ready for your first sip today'}
                  </span>
                  <span className="text-xs font-mono-tabular text-sky-100">
                    Streak {streak.currentStreak}d
                  </span>
                </div>

                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-white">
                    {pace.statusLabel}
                  </h2>
                  <p className="mt-1 text-xs text-sky-100/90 leading-relaxed">
                    {cutoffStatus.isCutoffActive
                      ? `Stop-drinking cutoff active until bedtime (${formatTimeShort(cutoffStatus.effectiveBedTimeHHmm)}).`
                      : `Target by now: ${mlToDisplay(pace.expectedNowMl, unit)} · Stop fluids at ${formatTimeShort(cutoffStatus.cutoffTimeFormatted)}`}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-2xl bg-white/10 backdrop-blur-none p-3.5 text-left">
                  <div>
                    <span className="text-[11px] text-sky-100/80 block">Daily Target</span>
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

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-0.5">
                  {isReminderPaused ? (
                    <button
                      onClick={resumeReminders}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold transition"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Paused · Resume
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

          {/* Quick Sip Cup Grid */}
          <section className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Quick Sip Cups
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tap any cup to log{defaultCup ? ` · Default: ${defaultCup.label}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openCustomModal(false, 'bottle')}
                  className="px-3 py-2 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-100/70 dark:hover:bg-sky-900/50 min-h-[40px] whitespace-nowrap"
                >
                  Bottle / Interval
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSettings('drinks')}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px] whitespace-nowrap"
                >
                  Edit Cups
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {snapshot.cups.map((cup) => {
                const drink =
                  snapshot.drinks.find((d) => d.id === cup.drinkTypeId) ?? snapshot.drinks[0];
                const iconKey = cup.iconKey ?? drink.iconKey;
                const colorHex = cup.colorHex ?? drink.colorHex;
                const isDef = cup.isDefault;
                const showDrinkSub = drink.name.toLowerCase() !== cup.label.toLowerCase();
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
          </section>

          {/* V2 Circadian Hydration Split */}
          <section className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Daytime Hydration Rhythm
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {dayRhythm.rhythmTip}
                </p>
              </div>
              <span className="font-mono-tabular text-xs font-bold text-sky-600 dark:text-sky-400 shrink-0">
                {dayRhythm.beforeMidAfternoonPct}% front-loaded
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-100 dark:border-sky-900/50 p-3">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  Morning (&lt;12p)
                </span>
                <span className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                  {mlToDisplay(dayRhythm.morningMl, unit)}
                </span>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 p-3">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  Midday
                </span>
                <span className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                  {mlToDisplay(dayRhythm.daytimeMl, unit)}
                </span>
              </div>
              <div className="rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/25 border border-indigo-100 dark:border-indigo-900/50 p-3">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  Pre-Cutoff Taper
                </span>
                <span className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                  {mlToDisplay(dayRhythm.eveningMl, unit)}
                </span>
              </div>
            </div>
          </section>
        </div>

        {/* Right: Today's Drink Log */}
        <section className="lg:col-span-5 rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Today&apos;s Drink Log
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {todayLogs.length} {todayLogs.length === 1 ? 'drink' : 'drinks'} logged
              </p>
            </div>
          </div>

          {todayLogs.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                No drinks logged yet today
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Tap the circle gauge or any Quick Sip cup to log.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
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
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              {log.intervalStartISO
                                ? `${formatTimeShort(log.intervalStartISO)} – ${formatTimeShort(log.timestamp)}`
                                : formatTimeShort(log.timestamp)}
                            </span>
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <span className="text-sm font-mono-tabular font-semibold text-slate-900 dark:text-white mr-1">
                          {mlToDisplay(log.volumeMl, unit)}
                        </span>
                        <button
                          onClick={() => openEditLog(log)}
                          aria-label={`Edit ${drink.name} (${mlToDisplay(log.volumeMl, unit)})`}
                          className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 min-h-[44px] min-w-[44px] flex items-center justify-center"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => deleteHydrationLog(log.id)}
                          aria-label={`Delete ${drink.name} (${mlToDisplay(log.volumeMl, unit)})`}
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 min-h-[44px] min-w-[44px] flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          )}
        </section>
      </div>

      {/* Custom / Forgotten Day Drink Modal */}
      <AnimatePresence>
        {showCustomModal && (
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-none p-0 sm:p-4"
          >
            <motion.div
              initial={{y: 36, opacity: 0, scale: 0.98}}
              animate={{y: 0, opacity: 1, scale: 1}}
              exit={{y: 24, opacity: 0}}
              transition={{duration: 0.22, ease: [0.16, 1, 0.3, 1]}}
              className={`w-full ${modalMode === 'bottle' ? 'sm:max-w-lg' : 'sm:max-w-md'} rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden`}
            >
              <div className="shrink-0 px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 space-y-2.5 bg-white dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    {modalMode === 'bottle' ? 'Interval Drink Log' : 'Log Custom Drink'}
                  </h3>
                  <button
                    onClick={() => setShowCustomModal(false)}
                    aria-label="Close modal"
                    className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80 p-1">
                  <button
                    type="button"
                    onClick={() => switchModalMode('single')}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold transition min-h-[38px] ${
                      modalMode === 'single'
                        ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Single Drink
                  </button>
                  <button
                    type="button"
                    onClick={() => switchModalMode('bottle')}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold transition min-h-[38px] ${
                      modalMode === 'bottle'
                        ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Time Interval
                  </button>
                </div>
              </div>

              <form onSubmit={handleCustomSubmit} className="flex-1 flex flex-col min-h-0">
                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
                  {modalMode === 'bottle' && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          How to enter intake
                        </span>
                        <div className="inline-grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5">
                          <button
                            type="button"
                            onClick={() => switchIntervalMeasureMode('direct')}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition min-h-[32px] whitespace-nowrap ${
                              intervalMeasureMode === 'direct'
                                ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            Exact {unit}
                          </button>
                          <button
                            type="button"
                            onClick={() => switchIntervalMeasureMode('bottle')}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition min-h-[32px] whitespace-nowrap ${
                              intervalMeasureMode === 'bottle'
                                ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            Bottle Level
                          </button>
                        </div>
                      </div>

                      {intervalMeasureMode === 'direct' ? (
                        <div className="rounded-2xl bg-sky-50/60 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-900/60 p-3 space-y-2.5">
                          <div className="flex items-center justify-between gap-3">
                            <label
                              htmlFor="interval-direct-amount"
                              className="text-xs font-medium text-slate-700 dark:text-slate-200"
                            >
                              Amount drank ({unit})
                            </label>
                            <input
                              id="interval-direct-amount"
                              type="number"
                              step="any"
                              inputMode="decimal"
                              min="1"
                              value={customAmountInput}
                              onChange={(e) => setCustomAmountInput(e.target.value)}
                              className="w-28 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-base font-mono-tabular font-bold text-right text-slate-900 dark:text-white min-h-[42px]"
                              required
                            />
                          </div>
                          <div className="grid grid-cols-5 gap-1.5">
                            {DIRECT_INTERVAL_PRESETS_ML.map((presetMl) => {
                              const disp = mlToDisplay(presetMl, unit, false);
                              const activePreset =
                                Math.abs((parseFloat(customAmountInput) || 0) - parseFloat(disp)) < 0.6;
                              return (
                                <button
                                  type="button"
                                  key={presetMl}
                                  onClick={() => setCustomAmountInput(disp)}
                                  className={`py-1.5 px-1 rounded-xl border text-[11px] font-mono-tabular font-semibold min-h-[36px] ${
                                    activePreset
                                      ? 'border-sky-600 bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300'
                                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 bg-white/70 dark:bg-slate-900/50'
                                  }`}
                                >
                                  {disp}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-2xl bg-sky-50/60 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-900/60 p-3 space-y-2.5">
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <label className="text-xs font-medium text-slate-700 dark:text-slate-200">
                                Bottle Capacity ({unit})
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  const capNum = parseFloat(bottleCapInput);
                                  const capMl =
                                    Number.isFinite(capNum) && capNum > 0
                                      ? displayToMl(capNum, unit)
                                      : 1000;
                                  const nowStr = formatHHmmFromDate(now);
                                  setBottleStartLevel(1);
                                  setBottleEndLevel(0.5);
                                  setBottleStartTimeInput(nowStr);
                                  setCustomTimeInput(nowStr);
                                  writeBottleAnchor({
                                    capacityMl: capMl,
                                    startLevel: 1,
                                    startTimeHHmm: nowStr,
                                    startDateKey: toDateKey(now),
                                    intervalMeasureMode: 'bottle',
                                  });
                                  applyBottleEstimate(capMl, 1, 0.5);
                                }}
                                className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                              >
                                Reset full now
                              </button>
                            </div>
                            <div className="grid grid-cols-5 gap-1.5">
                              {[500, 750, 1000, 1500].map((capMl) => {
                                const disp = mlToDisplay(capMl, unit, false);
                                const activeCap =
                                  Math.abs((parseFloat(bottleCapInput) || 0) - parseFloat(disp)) < 0.6;
                                return (
                                  <button
                                    type="button"
                                    key={capMl}
                                    onClick={() => {
                                      setBottleCapInput(disp);
                                      applyBottleEstimate(capMl, bottleStartLevel, bottleEndLevel);
                                    }}
                                    className={`py-1.5 px-1 rounded-xl border text-[11px] font-mono-tabular font-semibold min-h-[36px] ${
                                      activeCap
                                        ? 'border-sky-600 bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300'
                                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 bg-white/60 dark:bg-slate-900/50'
                                    }`}
                                  >
                                    {disp}
                                  </button>
                                );
                              })}
                              <input
                                type="number"
                                min="1"
                                step="any"
                                aria-label={`Bottle capacity in ${unit}`}
                                value={bottleCapInput}
                                onChange={(e) => {
                                  setBottleCapInput(e.target.value);
                                  const v = parseFloat(e.target.value);
                                  if (Number.isFinite(v) && v > 0) {
                                    applyBottleEstimate(
                                      displayToMl(v, unit),
                                      bottleStartLevel,
                                      bottleEndLevel
                                    );
                                  }
                                }}
                                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs font-mono-tabular text-center text-slate-900 dark:text-white min-h-[36px]"
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            {/* Compact Visual Unlabeled Bottle Indicator */}
                            <div
                              aria-hidden="true"
                              className="w-11 h-22 rounded-2xl border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 relative overflow-hidden shrink-0"
                            >
                              <div
                                className="absolute inset-x-0 bottom-0 bg-sky-200/70 dark:bg-sky-800/40 transition-all duration-200"
                                style={{height: `${Math.round(bottleStartLevel * 100)}%`}}
                              />
                              <div
                                className="absolute inset-x-0 bottom-0 bg-sky-500/85 dark:bg-sky-500/75 transition-all duration-200"
                                style={{height: `${Math.round(bottleEndLevel * 100)}%`}}
                              />
                              <div
                                className="absolute inset-x-0 border-t-2 border-dashed border-sky-900/50 dark:border-white/70"
                                style={{bottom: `${Math.round(bottleStartLevel * 100)}%`}}
                              />
                            </div>

                            <div className="flex-1 space-y-2">
                              <div>
                                <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                                  Started at
                                </span>
                                <div className="grid grid-cols-4 gap-1.5">
                                  {START_LEVELS.map((lvl) => (
                                    <button
                                      type="button"
                                      key={lvl.label}
                                      onClick={() => {
                                        const nextEnd =
                                          bottleEndLevel >= lvl.value
                                            ? Math.max(0, lvl.value - 0.25)
                                            : bottleEndLevel;
                                        setBottleStartLevel(lvl.value);
                                        setBottleEndLevel(nextEnd);
                                        const v = parseFloat(bottleCapInput);
                                        const capMl =
                                          Number.isFinite(v) && v > 0 ? displayToMl(v, unit) : 1000;
                                        applyBottleEstimate(capMl, lvl.value, nextEnd);
                                      }}
                                      className={`py-1.5 rounded-lg border text-[11px] font-semibold min-h-[34px] ${
                                        bottleStartLevel === lvl.value
                                          ? 'border-sky-600 bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300'
                                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-white/60 dark:bg-slate-900/50'
                                      }`}
                                    >
                                      {lvl.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div>
                                <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                                  Reached level
                                </span>
                                <div className="grid grid-cols-4 gap-1.5">
                                  {END_LEVELS.map((lvl) => {
                                    const disabled = lvl.value >= bottleStartLevel;
                                    return (
                                      <button
                                        type="button"
                                        key={lvl.label}
                                        disabled={disabled}
                                        onClick={() => {
                                          setBottleEndLevel(lvl.value);
                                          const v = parseFloat(bottleCapInput);
                                          const capMl =
                                            Number.isFinite(v) && v > 0 ? displayToMl(v, unit) : 1000;
                                          applyBottleEstimate(capMl, bottleStartLevel, lvl.value);
                                        }}
                                        className={`py-1.5 rounded-lg border text-[11px] font-semibold min-h-[34px] ${
                                          disabled
                                            ? 'border-slate-200/50 dark:border-slate-800 text-slate-300 dark:text-slate-600 cursor-not-allowed'
                                            : bottleEndLevel === lvl.value
                                              ? 'border-sky-600 bg-sky-600 text-white'
                                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 bg-white/60 dark:bg-slate-900/50'
                                        }`}
                                      >
                                        {lvl.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-3 pt-1 border-t border-sky-200/60 dark:border-sky-900/60">
                            <label
                              htmlFor="bottle-estimated-amount"
                              className="text-xs font-medium text-slate-700 dark:text-slate-200"
                            >
                              Estimated drank ({unit})
                            </label>
                            <input
                              id="bottle-estimated-amount"
                              type="number"
                              step="any"
                              inputMode="decimal"
                              min="1"
                              value={customAmountInput}
                              onChange={(e) => setCustomAmountInput(e.target.value)}
                              className="w-28 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm font-mono-tabular font-bold text-right text-slate-900 dark:text-white min-h-[38px]"
                              required
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Drink Type
                    </label>
                    <div className={`grid gap-1.5 ${modalMode === 'bottle' ? 'grid-cols-4' : 'grid-cols-3 gap-2'}`}>
                      {activeDrinks.map((d) => {
                        const selected = d.id === selectedDrinkId;
                        return (
                          <button
                            type="button"
                            key={d.id}
                            onClick={() => {
                              setSelectedDrinkId(d.id);
                              if (modalMode === 'single') {
                                setCustomAmountInput(mlToDisplay(d.defaultVolumeMl, unit, false));
                              }
                            }}
                            className={`rounded-xl border text-left transition flex ${
                              modalMode === 'bottle'
                                ? 'px-2 py-2 items-center gap-1.5 min-h-[40px]'
                                : 'p-3 flex-col gap-1.5 min-h-[60px]'
                            } ${
                              selected
                                ? 'border-sky-600 bg-sky-50/70 dark:bg-sky-950/50'
                                : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                            }`}
                          >
                            <DrinkIcon iconKey={d.iconKey} color={d.colorHex} className="w-3.5 h-3.5 shrink-0" />
                            <span className="text-[11px] sm:text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {d.name}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomDateInput(toDateKey(now));
                        setCustomTimeInput(formatHHmmFromDate(now));
                      }}
                      className={`py-2 rounded-xl border text-xs font-semibold transition min-h-[38px] ${
                        customDateInput === toDateKey(now)
                          ? 'border-sky-600 bg-sky-50/70 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomDateInput(toDateKey(addDays(now, -1)));
                        setCustomTimeInput('14:00');
                        if (modalMode === 'bottle') {
                          setBottleStartTimeInput('10:00');
                        }
                      }}
                      className={`py-2 rounded-xl border text-xs font-semibold transition min-h-[38px] ${
                        customDateInput === toDateKey(addDays(now, -1))
                          ? 'border-sky-600 bg-sky-50/70 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Yesterday (Forgot Day)
                    </button>
                  </div>

                  {modalMode === 'bottle' ? (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          Quick span
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            {label: '1h', min: 60},
                            {label: '2h', min: 120},
                            {label: '3h', min: 180},
                          ].map((span) => (
                            <button
                              type="button"
                              key={span.label}
                              onClick={() => {
                                const base = new Date(`${customDateInput || toDateKey(now)}T12:00:00`);
                                if (/^\d{2}:\d{2}$/.test(customTimeInput)) {
                                  const [eh, em] = customTimeInput.split(':').map(Number);
                                  base.setHours(eh, em, 0, 0);
                                }
                                const st = new Date(base.getTime() - span.min * 60_000);
                                setBottleStartTimeInput(formatHHmmFromDate(st));
                              }}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-mono-tabular font-semibold text-slate-600 dark:text-slate-300 hover:border-sky-500"
                            >
                              Last {span.label}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setBottleStartTimeInput(snapshot.profile.wakeTime)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-sky-500"
                          >
                            Since Wake
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                            From
                          </label>
                          <input
                            type="time"
                            aria-label="Interval start time"
                            value={bottleStartTimeInput}
                            onChange={(e) => setBottleStartTimeInput(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-white min-h-[42px]"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                            To
                          </label>
                          <input
                            type="time"
                            aria-label="Interval end time"
                            value={customTimeInput}
                            onChange={(e) => setCustomTimeInput(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-white min-h-[42px]"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                            Date
                          </label>
                          <input
                            type="date"
                            max={toDateKey(now)}
                            value={customDateInput}
                            onChange={(e) => setCustomDateInput(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-white min-h-[42px]"
                            required
                          />
                        </div>
                      </div>

                      {bottleSpanLabel ? (
                        <p className="text-[11px] font-mono-tabular text-sky-700 dark:text-sky-300">
                          Spread across {bottleSpanLabel} — won&apos;t trigger chugging alert.
                        </p>
                      ) : (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Set different From and To times to spread sips over an interval.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                          Amount ({unit})
                        </label>
                        <input
                          type="number"
                          step="any"
                          inputMode="decimal"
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
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Note (optional)
                    </label>
                    <input
                      type="text"
                      maxLength={50}
                      placeholder={
                        modalMode === 'bottle'
                          ? intervalMeasureMode === 'bottle'
                            ? 'e.g., Gym bottle, Desk bottle'
                            : 'e.g., Afternoon desk water'
                          : 'e.g., Morning glass, Post-workout'
                      }
                      value={customNote}
                      onChange={(e) => setCustomNote(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="shrink-0 px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-sky-600 text-white py-3 text-sm font-semibold hover:bg-sky-700 transition min-h-[48px]"
                  >
                    {modalMode === 'bottle'
                      ? `Log ${customAmountInput || '0'} ${unit} Interval`
                      : 'Add Drink'}
                  </button>
                </div>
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
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-none p-0 sm:p-4"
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Volume ({unit})
                    </label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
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
                      Interval From (optional)
                    </label>
                    <input
                      type="time"
                      value={editStartTimeHHmm}
                      onChange={(e) => setEditStartTimeHHmm(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      {editStartTimeHHmm ? 'Interval To' : 'Time'}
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
