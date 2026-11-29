import React, {useMemo, useState} from 'react';
import {Activity, Calendar, Droplet, Moon, TrendingUp} from 'lucide-react';
import {motion} from 'motion/react';
import {useWellness} from '../context/WellnessContext';
import {
  addDays,
  bucketOvertimeSeries,
  buildOvertimeSeriesRange,
  computeDrinkBreakdownRange,
  formatDuration,
  mlToDisplay,
  toDateKey,
} from '../utils/wellnessEngine';
import {DrinkIcon} from './DrinkIcon';

type RangeMode = '7d' | '30d' | '90d' | '1y' | 'custom';
type BucketMode = 'daily' | 'weekly' | 'monthly';
type StatsDomain = 'all' | 'hydration' | 'sleep' | 'workouts';
type HoveredTarget = {chart: 'water' | 'sleep' | 'workout'; idx: number} | null;

export const StatsView: React.FC = () => {
  const {snapshot, streak, workoutConsistency} = useWellness();
  const [rangeMode, setRangeMode] = useState<RangeMode>('7d');
  const [customStart, setCustomStart] = useState<string>(() => toDateKey(addDays(new Date(), -29)));
  const [customEnd, setCustomEnd] = useState<string>(() => toDateKey(new Date()));
  const [manualBucket, setManualBucket] = useState<BucketMode | null>(null);
  const [domain, setDomain] = useState<StatsDomain>('all');
  const [hoveredTarget, setHoveredTarget] = useState<HoveredTarget>(null);

  const unit = snapshot.profile.volumeUnit;

  const {startDateKey, endDateKey, rangeLabel} = useMemo(() => {
    const today = new Date();
    const todayKey = toDateKey(today);
    if (rangeMode === '7d') {
      return {
        startDateKey: toDateKey(addDays(today, -6)),
        endDateKey: todayKey,
        rangeLabel: '7 days',
      };
    }
    if (rangeMode === '30d') {
      return {
        startDateKey: toDateKey(addDays(today, -29)),
        endDateKey: todayKey,
        rangeLabel: '30 days',
      };
    }
    if (rangeMode === '90d') {
      return {
        startDateKey: toDateKey(addDays(today, -89)),
        endDateKey: todayKey,
        rangeLabel: '90 days',
      };
    }
    if (rangeMode === '1y') {
      return {
        startDateKey: toDateKey(addDays(today, -364)),
        endDateKey: todayKey,
        rangeLabel: '1 year',
      };
    }
    const safeStart = customStart && customStart <= customEnd ? customStart : customEnd || todayKey;
    const safeEnd = customEnd || todayKey;
    return {
      startDateKey: safeStart,
      endDateKey: safeEnd,
      rangeLabel: `${safeStart} to ${safeEnd}`,
    };
  }, [rangeMode, customStart, customEnd]);

  const dailySeries = useMemo(
    () =>
      buildOvertimeSeriesRange(
        startDateKey,
        endDateKey,
        snapshot.hydrationLogs,
        snapshot.sleepSessions,
        snapshot.workouts,
        snapshot.profile,
        snapshot.weatherCache
      ),
    [
      startDateKey,
      endDateKey,
      snapshot.hydrationLogs,
      snapshot.sleepSessions,
      snapshot.workouts,
      snapshot.profile,
      snapshot.weatherCache,
    ]
  );

  const totalDays = dailySeries.length;

  const defaultBucket: BucketMode = useMemo(() => {
    if (totalDays <= 31) return 'daily';
    if (totalDays <= 130) return 'weekly';
    return 'monthly';
  }, [totalDays]);

  const activeBucket: BucketMode = useMemo(() => {
    if (!manualBucket) return defaultBucket;
    if (totalDays > 45 && manualBucket === 'daily') return defaultBucket;
    return manualBucket;
  }, [manualBucket, defaultBucket, totalDays]);

  const bars = useMemo(
    () => bucketOvertimeSeries(dailySeries, activeBucket),
    [dailySeries, activeBucket]
  );

  const drinkMix = useMemo(
    () => computeDrinkBreakdownRange(snapshot.hydrationLogs, snapshot.drinks, startDateKey, endDateKey),
    [snapshot.hydrationLogs, snapshot.drinks, startDateKey, endDateKey]
  );

  const summary = useMemo(() => {
    const loggedWaterDays = dailySeries.filter((d) => d.volumeMl > 0);
    const avgWaterMl =
      loggedWaterDays.length > 0
        ? Math.round(loggedWaterDays.reduce((s, d) => s + d.volumeMl, 0) / loggedWaterDays.length)
        : 0;
    const goalHitDays = dailySeries.filter((d) => d.volumeMl >= d.goalMl * 0.9).length;

    const sleepDays = dailySeries.filter((d) => d.sleepDurationMin > 0);
    const avgSleepMin =
      sleepDays.length > 0
        ? Math.round(sleepDays.reduce((s, d) => s + d.sleepDurationMin, 0) / sleepDays.length)
        : 0;

    const activeWorkoutDays = dailySeries.filter((d) => d.workedOut).length;
    return {avgWaterMl, goalHitDays, avgSleepMin, sleepDaysCount: sleepDays.length, activeWorkoutDays};
  }, [dailySeries]);

  const activeWaterBar =
    hoveredTarget?.chart === 'water' && bars[hoveredTarget.idx] ? bars[hoveredTarget.idx] : null;
  const activeSleepBar =
    hoveredTarget?.chart === 'sleep' && bars[hoveredTarget.idx] ? bars[hoveredTarget.idx] : null;
  const activeWorkoutBar =
    hoveredTarget?.chart === 'workout' && bars[hoveredTarget.idx] ? bars[hoveredTarget.idx] : null;

  const maxWaterMl = Math.max(
    1000,
    ...bars.map((b) => Math.max(b.avgVolumeMl, b.avgGoalMl))
  );
  const avgGoalMl =
    bars.length > 0 ? Math.round(bars.reduce((s, b) => s + b.avgGoalMl, 0) / bars.length) : 2500;
  const waterGoalLinePct = Math.min(96, Math.max(8, (avgGoalMl / maxWaterMl) * 100));

  const maxSleepMin = Math.max(
    540,
    ...bars.map((b) => b.avgSleepMin)
  );

  const maxWorkoutInBucket = Math.max(1, ...bars.map((b) => b.workoutDays));

  const heatmapDays = dailySeries.slice(-365);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Statistics Over Time
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            Bar graphs and long-term consistency across {rangeLabel} ({totalDays} days).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            {(
              [
                {id: '7d', label: '7 Days'},
                {id: '30d', label: '30 Days'},
                {id: '90d', label: '90 Days'},
                {id: '1y', label: '1 Year'},
                {id: 'custom', label: 'Custom'},
              ] as Array<{id: RangeMode; label: string}>
            ).map((r) => (
              <button
                key={r.id}
                onClick={() => {
                  setRangeMode(r.id);
                  setManualBucket(null);
                  setHoveredTarget(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                  rangeMode === r.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Custom Date Range Pickers */}
      {rangeMode === 'custom' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center gap-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Calendar className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Custom Period
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>From</span>
              <input
                type="date"
                value={customStart}
                max={customEnd}
                onChange={(e) => {
                  if (e.target.value) {
                    setCustomStart(e.target.value);
                    setHoveredTarget(null);
                  }
                }}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-mono-tabular text-slate-900 dark:text-white"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>To</span>
              <input
                type="date"
                value={customEnd}
                min={customStart}
                max={toDateKey(new Date())}
                onChange={(e) => {
                  if (e.target.value) {
                    setCustomEnd(e.target.value);
                    setHoveredTarget(null);
                  }
                }}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-mono-tabular text-slate-900 dark:text-white"
              />
            </label>
          </div>
        </div>
      )}

      {/* Domain Filter Tabs & Bar Grouping Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
          {(
            [
              {id: 'all', label: 'All'},
              {id: 'hydration', label: 'Hydration'},
              {id: 'sleep', label: 'Sleep'},
              {id: 'workouts', label: 'Workouts'},
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setDomain(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                domain === tab.id
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {totalDays > 14 && (
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            {totalDays <= 45 && (
              <button
                onClick={() => {
                  setManualBucket('daily');
                  setHoveredTarget(null);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  activeBucket === 'daily'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Daily Bars
              </button>
            )}
            <button
              onClick={() => {
                setManualBucket('weekly');
                setHoveredTarget(null);
              }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                activeBucket === 'weekly'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Weekly Bars
            </button>
            {totalDays >= 45 && (
              <button
                onClick={() => {
                  setManualBucket('monthly');
                  setHoveredTarget(null);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  activeBucket === 'monthly'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Monthly Bars
              </button>
            )}
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Avg Daily Intake</span>
            <Droplet className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-1.5 font-mono-tabular text-xl font-bold text-slate-900 dark:text-white">
            {summary.avgWaterMl > 0 ? mlToDisplay(summary.avgWaterMl, unit) : '—'}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {summary.goalHitDays}/{totalDays} days met goal
          </p>
        </div>

        <div className="rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Hydration Streak</span>
            <TrendingUp className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-1.5 font-mono-tabular text-xl font-bold text-slate-900 dark:text-white">
            {streak.currentStreak} days
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Best {streak.bestStreak}d{streak.graceUsed ? ' · Grace active' : ''}
          </p>
        </div>

        <div className="rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Avg Sleep</span>
            <Moon className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-1.5 font-mono-tabular text-xl font-bold text-slate-900 dark:text-white">
            {summary.avgSleepMin > 0 ? formatDuration(summary.avgSleepMin) : '—'}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {summary.sleepDaysCount} {summary.sleepDaysCount === 1 ? 'night' : 'nights'} logged
          </p>
        </div>

        <div className="rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Workout Days</span>
            <Activity className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-1.5 font-mono-tabular text-xl font-bold text-slate-900 dark:text-white">
            {summary.activeWorkoutDays} / {totalDays}d
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {workoutConsistency.daysActiveThisWeek} days this week
          </p>
        </div>
      </div>

      {/* Hydration Bar Graph & Drink Breakdown */}
      {(domain === 'all' || domain === 'hydration') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-8 rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Hydration ({activeBucket === 'daily' ? 'Daily' : activeBucket === 'weekly' ? 'Weekly Avg' : 'Monthly Avg'})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeWaterBar
                    ? `${activeWaterBar.rangeLabel} · ${mlToDisplay(activeWaterBar.avgVolumeMl, unit)} / ${mlToDisplay(activeWaterBar.avgGoalMl, unit)}`
                    : 'Tap or hover a bar to inspect intake'}
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-600 dark:bg-sky-500" />
                  90%+ goal
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-300 dark:bg-sky-800" />
                  Below
                </span>
              </div>
            </div>

            <div className="flex gap-2 sm:gap-3">
              {/* Y-Axis Labels */}
              <div className="flex flex-col justify-between text-[10px] font-mono-tabular text-slate-400 py-1 select-none shrink-0 text-right w-10 sm:w-12">
                <span>{mlToDisplay(maxWaterMl, unit, false)}</span>
                <span>{mlToDisplay(Math.round(maxWaterMl / 2), unit, false)}</span>
                <span>0 {unit}</span>
              </div>

              {/* Bar Chart Canvas */}
              <div
                onMouseLeave={() =>
                  setHoveredTarget((prev) => (prev?.chart === 'water' ? null : prev))
                }
                className="relative flex-1 h-52 sm:h-56 border-b border-slate-200 dark:border-slate-800 flex items-end gap-1 sm:gap-1.5 pt-2"
              >
                {/* Goal Dashed Line */}
                <div
                  className="absolute left-0 right-0 border-t border-dashed border-slate-400/70 dark:border-slate-500/70 pointer-events-none z-10"
                  style={{bottom: `${waterGoalLinePct}%`}}
                >
                  <span className="absolute right-1 -top-4 text-[10px] font-mono-tabular text-slate-500 dark:text-slate-400 bg-white/85 dark:bg-slate-900/85 px-1 rounded">
                    Goal {mlToDisplay(avgGoalMl, unit)}
                  </span>
                </div>

                {bars.map((b, idx) => {
                  const pctH = maxWaterMl > 0 ? Math.min(100, (b.avgVolumeMl / maxWaterMl) * 100) : 0;
                  const metGoal = b.avgVolumeMl > 0 && b.avgVolumeMl >= b.avgGoalMl * 0.9;
                  const isHovered =
                    hoveredTarget?.chart === 'water' && hoveredTarget.idx === idx;
                  return (
                    <button
                      key={b.key}
                      type="button"
                      onMouseEnter={() => setHoveredTarget({chart: 'water', idx})}
                      onClick={() =>
                        setHoveredTarget((prev) =>
                          prev?.chart === 'water' && prev.idx === idx
                            ? null
                            : {chart: 'water', idx}
                        )
                      }
                      className="flex-1 h-full flex flex-col justify-end items-center group focus:outline-none min-w-[4px]"
                      aria-label={`${b.rangeLabel}: ${mlToDisplay(b.avgVolumeMl, unit)}`}
                    >
                      <motion.div
                        key={`${rangeMode}-${activeBucket}-${b.key}`}
                        initial={{scaleY: 0}}
                        animate={{scaleY: 1}}
                        transition={{
                          duration: 0.35,
                          delay: Math.min(0.28, idx * 0.014),
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className={`w-full origin-bottom rounded-t-md transition-colors duration-200 ${
                          b.avgVolumeMl === 0
                            ? 'bg-slate-100 dark:bg-slate-800/70'
                            : metGoal
                              ? 'bg-sky-600 dark:bg-sky-500'
                              : 'bg-sky-300 dark:bg-sky-800'
                        } ${isHovered ? 'ring-2 ring-slate-900 dark:ring-white opacity-95' : 'group-hover:opacity-85'}`}
                        style={{height: b.avgVolumeMl > 0 ? `${Math.max(4, pctH)}%` : '3px'}}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* X-Axis Labels */}
            <div className="mt-2 pl-12 sm:pl-15 flex items-center justify-between text-[10px] font-mono-tabular text-slate-400">
              <span>{bars[0]?.label ?? ''}</span>
              <span>{bars[Math.floor(bars.length / 2)]?.label ?? ''}</span>
              <span>{bars[bars.length - 1]?.label ?? ''}</span>
            </div>
          </section>

          <section className="lg:col-span-4 rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Drink Breakdown
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Share of intake across {rangeLabel}
            </p>
            {drinkMix.length === 0 ? (
              <p className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                No drinks logged in this period yet.
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {drinkMix.slice(0, 6).map((item) => (
                  <li key={item.drink.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                        <DrinkIcon
                          iconKey={item.drink.iconKey}
                          color={item.drink.colorHex}
                          className="w-3.5 h-3.5"
                        />
                        {item.drink.name}
                      </span>
                      <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                        {item.pct}% · {mlToDisplay(item.volumeMl, unit)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <motion.div
                        initial={{width: 0}}
                        animate={{width: `${item.pct}%`}}
                        transition={{duration: 0.45, ease: [0.16, 1, 0.3, 1]}}
                        className="h-full rounded-full"
                        style={{
                          backgroundColor: item.drink.colorHex,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* Sleep Duration Bar Graph & Sleep Timing Ribbon */}
      {(domain === 'all' || domain === 'sleep') && (
        <section className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-6 shadow-sm space-y-6">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Sleep Duration ({activeBucket === 'daily' ? 'Nightly' : activeBucket === 'weekly' ? 'Weekly Avg' : 'Monthly Avg'})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeSleepBar
                    ? `${activeSleepBar.rangeLabel} · ${activeSleepBar.avgSleepMin > 0 ? formatDuration(activeSleepBar.avgSleepMin) : 'No sleep logged'}`
                    : `Period avg: ${summary.avgSleepMin > 0 ? formatDuration(summary.avgSleepMin) : '—'}`}
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600 dark:bg-indigo-500" />
                  Sleep
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-slate-200 dark:bg-slate-700" />
                  No log
                </span>
              </div>
            </div>

            <div className="flex gap-2 sm:gap-3">
              <div className="flex flex-col justify-between text-[10px] font-mono-tabular text-slate-400 py-1 select-none shrink-0 text-right w-10 sm:w-12">
                <span>{(maxSleepMin / 60).toFixed(0)}h</span>
                <span>{(maxSleepMin / 120).toFixed(1)}h</span>
                <span>0h</span>
              </div>

              <div
                onMouseLeave={() =>
                  setHoveredTarget((prev) => (prev?.chart === 'sleep' ? null : prev))
                }
                className="relative flex-1 h-44 border-b border-slate-200 dark:border-slate-800 flex items-end gap-1 sm:gap-1.5 pt-2"
              >
                {bars.map((b, idx) => {
                  const pctH = maxSleepMin > 0 ? Math.min(100, (b.avgSleepMin / maxSleepMin) * 100) : 0;
                  const isHovered =
                    hoveredTarget?.chart === 'sleep' && hoveredTarget.idx === idx;
                  return (
                    <button
                      key={b.key}
                      type="button"
                      onMouseEnter={() => setHoveredTarget({chart: 'sleep', idx})}
                      onClick={() =>
                        setHoveredTarget((prev) =>
                          prev?.chart === 'sleep' && prev.idx === idx
                            ? null
                            : {chart: 'sleep', idx}
                        )
                      }
                      className="flex-1 h-full flex flex-col justify-end items-center group focus:outline-none min-w-[4px]"
                      aria-label={`${b.rangeLabel}: ${b.avgSleepMin > 0 ? formatDuration(b.avgSleepMin) : 'No log'}`}
                    >
                      <motion.div
                        key={`sleep-${rangeMode}-${activeBucket}-${b.key}`}
                        initial={{scaleY: 0}}
                        animate={{scaleY: 1}}
                        transition={{
                          duration: 0.35,
                          delay: Math.min(0.28, idx * 0.014),
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className={`w-full origin-bottom rounded-t-md transition-colors duration-200 ${
                          b.avgSleepMin === 0
                            ? 'bg-slate-100 dark:bg-slate-800/70'
                            : 'bg-indigo-600 dark:bg-indigo-500'
                        } ${isHovered ? 'ring-2 ring-slate-900 dark:ring-white opacity-95' : 'group-hover:opacity-85'}`}
                        style={{height: b.avgSleepMin > 0 ? `${Math.max(5, pctH)}%` : '3px'}}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-2 pl-12 sm:pl-15 flex items-center justify-between text-[10px] font-mono-tabular text-slate-400">
              <span>{bars[0]?.label ?? ''}</span>
              <span>{bars[Math.floor(bars.length / 2)]?.label ?? ''}</span>
              <span>{bars[bars.length - 1]?.label ?? ''}</span>
            </div>
          </div>
        </section>
      )}

      {/* Workouts Bar Graph */}
      {(domain === 'all' || domain === 'workouts') && (
        <section className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Workout Activity
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeWorkoutBar
                  ? `${activeWorkoutBar.rangeLabel} · ${
                      activeWorkoutBar.daysCount > 1
                        ? `${activeWorkoutBar.workoutDays}/${activeWorkoutBar.daysCount} workout days`
                        : activeWorkoutBar.workoutDays > 0
                          ? 'Worked out'
                          : 'Rest day'
                    }`
                  : `${summary.activeWorkoutDays} active workout ${summary.activeWorkoutDays === 1 ? 'day' : 'days'} across ${rangeLabel}`}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                Workout
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-200 dark:bg-slate-700" />
                Rest
              </span>
            </div>
          </div>

          <div className="flex gap-2 sm:gap-3">
            <div className="flex flex-col justify-between text-[10px] font-mono-tabular text-slate-400 py-1 select-none shrink-0 text-right w-10 sm:w-12">
              <span>{maxWorkoutInBucket}d</span>
              <span>0d</span>
            </div>

            <div
              onMouseLeave={() =>
                setHoveredTarget((prev) => (prev?.chart === 'workout' ? null : prev))
              }
              className="relative flex-1 h-32 border-b border-slate-200 dark:border-slate-800 flex items-end gap-1 sm:gap-1.5 pt-2"
            >
              {bars.map((b, idx) => {
                const pctH =
                  maxWorkoutInBucket > 0 ? Math.min(100, (b.workoutDays / maxWorkoutInBucket) * 100) : 0;
                const isHovered =
                  hoveredTarget?.chart === 'workout' && hoveredTarget.idx === idx;
                return (
                  <button
                    key={b.key}
                    type="button"
                    onMouseEnter={() => setHoveredTarget({chart: 'workout', idx})}
                    onClick={() =>
                      setHoveredTarget((prev) =>
                        prev?.chart === 'workout' && prev.idx === idx
                          ? null
                          : {chart: 'workout', idx}
                      )
                    }
                    className="flex-1 h-full flex flex-col justify-end items-center group focus:outline-none min-w-[4px]"
                    aria-label={`${b.rangeLabel}: ${b.workoutDays} workout days`}
                  >
                    <motion.div
                      key={`workout-${rangeMode}-${activeBucket}-${b.key}`}
                      initial={{scaleY: 0}}
                      animate={{scaleY: 1}}
                      transition={{
                        duration: 0.35,
                        delay: Math.min(0.28, idx * 0.014),
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      className={`w-full origin-bottom rounded-t-md transition-colors duration-200 ${
                        b.workoutDays > 0
                          ? 'bg-emerald-500 dark:bg-emerald-500'
                          : 'bg-slate-100 dark:bg-slate-800/70'
                      } ${isHovered ? 'ring-2 ring-slate-900 dark:ring-white opacity-95' : 'group-hover:opacity-85'}`}
                      style={{height: b.workoutDays > 0 ? `${Math.max(12, pctH)}%` : '3px'}}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-2 pl-12 sm:pl-15 flex items-center justify-between text-[10px] font-mono-tabular text-slate-400">
            <span>{bars[0]?.label ?? ''}</span>
            <span>{bars[Math.floor(bars.length / 2)]?.label ?? ''}</span>
            <span>{bars[bars.length - 1]?.label ?? ''}</span>
          </div>
        </section>
      )}

      {/* Consistency Heatmap (Up to 365 Days) */}
      <section className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {heatmapDays.length}-Day Hydration Consistency Grid
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Darker blue squares mark days reaching 90%+ of your goal.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
            <span>Less</span>
            <span className="w-3 h-3 rounded-sm bg-slate-100 dark:bg-slate-800" />
            <span className="w-3 h-3 rounded-sm bg-sky-200 dark:bg-sky-900" />
            <span className="w-3 h-3 rounded-sm bg-sky-400 dark:bg-sky-700" />
            <span className="w-3 h-3 rounded-sm bg-sky-600 dark:bg-sky-500" />
            <span>More</span>
          </div>
        </div>
        <div
          className={`grid gap-1 ${
            heatmapDays.length > 120
              ? 'grid-cols-[repeat(20,minmax(0,1fr))] sm:grid-cols-[repeat(37,minmax(0,1fr))]'
              : 'grid-cols-[repeat(15,minmax(0,1fr))] sm:grid-cols-[repeat(30,minmax(0,1fr))] gap-1.5'
          }`}
        >
          {heatmapDays.map((pt) => {
            const ratio = pt.goalMl > 0 ? pt.volumeMl / pt.goalMl : 0;
            const colorClass =
              ratio >= 0.9
                ? 'bg-sky-600 dark:bg-sky-500'
                : ratio >= 0.55
                  ? 'bg-sky-400 dark:bg-sky-700'
                  : ratio > 0
                    ? 'bg-sky-200 dark:bg-sky-900'
                    : 'bg-slate-100 dark:bg-slate-800';
            return (
              <div
                key={pt.dateKey}
                title={`${pt.dateKey}: ${mlToDisplay(pt.volumeMl, unit)} / ${mlToDisplay(pt.goalMl, unit)}`}
                className={`aspect-square rounded-[3px] ${colorClass}`}
              />
            );
          })}
        </div>
      </section>
    </div>
  );
};
