import {
  BedtimeCutoffStatus,
  DrinkType,
  HeatTier,
  HydrationLog,
  HydrationPaceResult,
  LearnedSleepSchedule,
  SleepCycleOption,
  SleepEvaluation,
  SleepSession,
  UserProfile,
  VolumeUnit,
  WeatherCache,
  WorkoutSession,
} from '../types/wellness';

const ML_PER_OZ = 29.5735;

export function toDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(date: Date, delta: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + delta);
  return copy;
}

export function mlToDisplay(ml: number, unit: VolumeUnit, includeUnit = true): string {
  if (unit === 'oz') {
    const oz = Math.round((ml / ML_PER_OZ) * 10) / 10;
    const formatted = Number.isInteger(oz) ? String(oz) : oz.toFixed(1);
    return includeUnit ? `${formatted} oz` : formatted;
  }
  const rounded = Math.round(ml);
  return includeUnit ? `${rounded.toLocaleString()} ml` : String(rounded);
}

export function displayToMl(value: number, unit: VolumeUnit): number {
  if (unit === 'oz') {
    return Math.round(value * ML_PER_OZ);
  }
  return Math.round(value);
}

export function formatDuration(minutes: number): string {
  const abs = Math.max(0, Math.round(minutes));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function formatTimeShort(isoOrHHmm: string): string {
  if (/^\d{2}:\d{2}$/.test(isoOrHHmm)) {
    const [hh, mm] = isoOrHHmm.split(':').map(Number);
    const d = new Date();
    d.setHours(hh, mm, 0, 0);
    return d.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit', hour12: true});
  }
  const d = new Date(isoOrHHmm);
  if (Number.isNaN(d.getTime())) return isoOrHHmm;
  return d.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit', hour12: true});
}

export function formatTimeAgo(iso: string, now: Date = new Date()): string {
  const diffSec = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 1000));
  if (diffSec < 45) return 'Just now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  const remMin = min % 60;
  if (hrs < 24) return remMin > 0 ? `${hrs}h ${remMin}m ago` : `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function parseHHmmToday(hhmm: string, baseDate: Date = new Date()): Date {
  const safe = /^\d{1,2}:\d{2}$/.test(hhmm) ? hhmm : '07:00';
  const [h, m] = safe.split(':').map((v) => parseInt(v, 10) || 0);
  const d = new Date(baseDate);
  d.setHours(Math.min(23, Math.max(0, h)), Math.min(59, Math.max(0, m)), 0, 0);
  return d;
}

function minutesToHHmm(totalMinutes: number): string {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function fallbackTierBoostMl(tier: HeatTier): number {
  if (tier === 'hot') return 450;
  if (tier === 'warm') return 250;
  if (tier === 'moderate') return 100;
  return 0;
}

export function computeBaseWaterGoalMl(
  profile: UserProfile,
  weatherCache: WeatherCache | null
): {
  baseWeightMl: number;
  sexAdjustmentMl: number;
  activityAdjustmentMl: number;
  heatAdjustmentMl: number;
  recommendedBaseMl: number;
} {
  const weightKg =
    profile.weightUnit === 'lbs' ? profile.weight * 0.453592 : profile.weight;

  const perKg = profile.sex === 'male' ? 35 : 31;
  const baseWeightMl = Math.round((weightKg * perKg) / 50) * 50;

  let sexAdjustmentMl = 0;
  if (profile.sex === 'female') {
    if (profile.femaleModifier === 'pregnant') sexAdjustmentMl = 300;
    if (profile.femaleModifier === 'nursing') sexAdjustmentMl = 700;
  }

  let activityAdjustmentMl = 0;
  if (profile.baselineActivity === 'moderate') activityAdjustmentMl = 250;
  if (profile.baselineActivity === 'active') activityAdjustmentMl = 500;

  const heatAdjustmentMl =
    profile.autoWeatherEnabled && weatherCache
      ? weatherCache.dynamicHeatBoostMl
      : fallbackTierBoostMl(profile.fallbackClimate);

  const rawTotal = baseWeightMl + sexAdjustmentMl + activityAdjustmentMl + heatAdjustmentMl;
  const recommendedBaseMl = Math.max(1500, Math.min(5500, Math.round(rawTotal / 50) * 50));

  return {
    baseWeightMl,
    sexAdjustmentMl,
    activityAdjustmentMl,
    heatAdjustmentMl,
    recommendedBaseMl,
  };
}

export function computeSimpleWorkoutBoostMl(durationMin?: number): number {
  if (!durationMin || durationMin <= 0) return 350;
  const raw = Math.round((durationMin * 8) / 25) * 25;
  return Math.max(250, Math.min(700, raw));
}

export function computeDailyGoalMl(
  profile: UserProfile,
  workoutsForDay: WorkoutSession[],
  weatherCache: WeatherCache | null
): {
  baseGoalMl: number;
  workoutBoostMl: number;
  totalGoalMl: number;
} {
  const baseGoalMl =
    profile.manualWaterGoalMl ??
    computeBaseWaterGoalMl(profile, weatherCache).recommendedBaseMl;
  const workoutBoostMl = workoutsForDay
    .filter((w) => !w.deletedAt && w.addHydrationBoost)
    .reduce((sum, w) => sum + w.sweatBoostMl, 0);
  return {
    baseGoalMl,
    workoutBoostMl,
    totalGoalMl: baseGoalMl + workoutBoostMl,
  };
}

/**
 * Generates suggested sleep cycle bedtimes from the user's target wake-up time
 * (using 90-minute sleep cycles + 14 minutes average sleep onset), optionally
 * applying a gentle earlier recovery nudge (<=30 min) when recovering sleep debt.
 */
export function computeSleepCycleRecommendations(
  targetWakeHHmm: string,
  recoveryNudgeMin = 0
): SleepCycleOption[] {
  const safeWake = /^\d{1,2}:\d{2}$/.test(targetWakeHHmm) ? targetWakeHHmm : '07:00';
  const [wh, wm] = safeWake.split(':').map((v) => parseInt(v, 10) || 0);
  const wakeTotalMin = wh * 60 + wm;
  const fallAsleepBuffer = 14;
  const clampedNudge = Math.max(0, Math.min(30, Math.round(recoveryNudgeMin)));

  return [
    {
      cycles: 6,
      durationHours: 9,
      bedTimeHHmm: minutesToHHmm(wakeTotalMin - (6 * 90 + fallAsleepBuffer)),
      label: clampedNudge > 0 ? 'Catch-Up Tonight · 9h' : 'Deep Recovery · 9h',
      recommended: false,
      isRecovery: clampedNudge > 0,
    },
    {
      cycles: 5,
      durationHours: 7.5,
      bedTimeHHmm: minutesToHHmm(wakeTotalMin - (5 * 90 + fallAsleepBuffer + clampedNudge)),
      label:
        clampedNudge > 0
          ? `Recovery · 7h 30m (+${clampedNudge}m early)`
          : 'Optimal · 7h 30m',
      recommended: true,
      isRecovery: clampedNudge > 0,
      shiftEarlierMin: clampedNudge > 0 ? clampedNudge : undefined,
    },
    {
      cycles: 4,
      durationHours: 6,
      bedTimeHHmm: minutesToHHmm(wakeTotalMin - (4 * 90 + fallAsleepBuffer)),
      label: 'Minimum · 6h',
      recommended: false,
    },
  ];
}

function localMinutesOfDay(iso: string): number {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
}

function circularMeanMinutes(isos: string[]): number {
  if (isos.length === 0) return 0;
  let sinSum = 0;
  let cosSum = 0;
  for (const iso of isos) {
    const rad = (localMinutesOfDay(iso) / 1440) * 2 * Math.PI;
    sinSum += Math.sin(rad);
    cosSum += Math.cos(rad);
  }
  const mag = Math.hypot(sinSum, cosSum);
  if (mag < 1e-6) {
    return localMinutesOfDay(isos[0]);
  }
  let angle = Math.atan2(sinSum / isos.length, cosSum / isos.length);
  if (angle < 0) angle += 2 * Math.PI;
  return (angle / (2 * Math.PI)) * 1440;
}

export function signedCircularDiffMin(mins: number, refMins: number): number {
  const diff = (((mins - refMins + 720) % 1440) + 1440) % 1440 - 720;
  return diff;
}

function computeCircularDispersion(isos: string[], refMin?: number): {
  meanMin: number;
  stdDevMin: number;
  latestShiftMin: number;
} {
  if (isos.length === 0) {
    return {meanMin: 0, stdDevMin: 0, latestShiftMin: 0};
  }
  const meanMin = circularMeanMinutes(isos);
  const anchor = refMin ?? meanMin;
  const diffs = isos.map((iso) => signedCircularDiffMin(localMinutesOfDay(iso), meanMin));
  const variance = diffs.reduce((s, d) => s + d * d, 0) / diffs.length;
  const stdDevMin = Math.round(Math.sqrt(variance));
  const latestShiftMin = Math.round(signedCircularDiffMin(localMinutesOfDay(isos[0]), anchor));
  return {meanMin, stdDevMin, latestShiftMin};
}

export interface SleepDaySummary {
  dateKey: string;
  sessions: SleepSession[];
  totalDurationMin: number;
  mainSession: SleepSession;
  hasMainSleep: boolean;
  napCount: number;
  latestWakeISO: string;
}

export function computeSleepInterval(
  bedHHmm: string,
  wakeHHmm: string,
  wakeDateKey: string
): {bedTimeISO: string; wakeTimeISO: string; durationMin: number; dateKey: string} {
  const [wh, wm] = wakeHHmm.split(':').map((n) => parseInt(n, 10) || 0);
  const [bh, bm] = bedHHmm.split(':').map((n) => parseInt(n, 10) || 0);

  const wakeDate = new Date(`${wakeDateKey}T00:00:00`);
  wakeDate.setHours(wh, wm, 0, 0);

  const bedDate = new Date(`${wakeDateKey}T00:00:00`);
  bedDate.setHours(bh, bm, 0, 0);
  if (bedDate.getTime() >= wakeDate.getTime()) {
    bedDate.setDate(bedDate.getDate() - 1);
  }

  const durationMin = Math.max(1, Math.round((wakeDate.getTime() - bedDate.getTime()) / 60_000));
  return {
    dateKey: toDateKey(wakeDate),
    bedTimeISO: bedDate.toISOString(),
    wakeTimeISO: wakeDate.toISOString(),
    durationMin,
  };
}

/**
 * Classifies daytime sleep periods (naps and longer daytime catch-up rests up to 6h)
 * so 100% of their duration counts toward daily sleep totals & debt recovery
 * without pulling overnight bedtime/wake-up learning into midday hours.
 */
export function isDaytimeNap(session: SleepSession): boolean {
  const b = new Date(session.bedTimeISO);
  const w = new Date(session.wakeTimeISO);
  const dur =
    session.durationMin > 0
      ? session.durationMin
      : Math.max(0, Math.round((w.getTime() - b.getTime()) / 60_000));

  if (dur <= 0 || dur > 360) return false;
  const noteLower = session.notes?.toLowerCase() ?? '';
  if (noteLower.includes('nap') || noteLower.includes('day sleep')) return true;

  const sameDay = toDateKey(b) === toDateKey(w);
  if (!sameDay) return false;

  const bedHour = b.getHours();
  const wakeHour = w.getHours();
  return bedHour >= 6 && bedHour <= 20 && wakeHour >= 7 && wakeHour <= 22;
}

export function summarizeSleepByDay(sessions: SleepSession[]): SleepDaySummary[] {
  const byDay = new Map<string, SleepSession[]>();
  for (const s of sessions) {
    if (s.deletedAt || s.durationMin <= 0) continue;
    const arr = byDay.get(s.dateKey) ?? [];
    arr.push(s);
    byDay.set(s.dateKey, arr);
  }

  const summaries: SleepDaySummary[] = [];
  for (const [dateKey, daySessions] of byDay.entries()) {
    const ordered = [...daySessions].sort(
      (a, b) => new Date(b.wakeTimeISO).getTime() - new Date(a.wakeTimeISO).getTime()
    );
    const hasLongSleep = ordered.some((s) => s.durationMin >= 240);
    const nonNaps = ordered.filter((s) => {
      if (isDaytimeNap(s)) return false;
      // If day already contains a core 4h+ sleep, any shorter supplementary block (<4h) stays a nap
      if (hasLongSleep && s.durationMin < 240) return false;
      return true;
    });
    const hasMainSleep = nonNaps.length > 0;
    const candidates = hasMainSleep ? nonNaps : ordered;
    const mainSession = candidates.reduce((best, cur) =>
      cur.durationMin > best.durationMin ? cur : best
    );
    const totalDurationMin = ordered.reduce((sum, s) => sum + s.durationMin, 0);
    const napCount = ordered.length - nonNaps.length;

    summaries.push({
      dateKey,
      sessions: ordered,
      totalDurationMin,
      mainSession,
      hasMainSleep,
      napCount,
      latestWakeISO: ordered[0].wakeTimeISO,
    });
  }

  return summaries.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
}

/**
 * Automatically learns approximate bedtime, wake-up time, and realistic sleep target
 * from the user's actual logged nights (excluding standalone daytime naps from bedtime math).
 */
export function learnSleepSchedule(
  sessions: SleepSession[],
  profile: UserProfile
): LearnedSleepSchedule {
  const daySummaries = summarizeSleepByDay(sessions);
  const mainDays = daySummaries.filter((d) => d.hasMainSleep).slice(0, 14);
  const cycleRec = computeSleepCycleRecommendations(profile.wakeTime)[1]; // 5-cycle optimal

  if (mainDays.length < 2) {
    return {
      hasEnoughData: false,
      nightsCount: mainDays.length,
      learnedBedTimeHHmm: cycleRec.bedTimeHHmm,
      learnedWakeTimeHHmm: profile.wakeTime,
      avgDurationMin: mainDays[0]?.totalDurationMin ?? daySummaries[0]?.totalDurationMin ?? 450,
      recommendedTargetMin: 450, // 7h 30m science-backed default
    };
  }

  const avgBedMins = circularMeanMinutes(mainDays.map((d) => d.mainSession.bedTimeISO));
  const avgWakeMins = circularMeanMinutes(mainDays.map((d) => d.mainSession.wakeTimeISO));
  const avgDurationMin = Math.round(
    mainDays.reduce((sum, d) => sum + d.totalDurationMin, 0) / mainDays.length
  );

  // If user's natural healthy sleep is around 7-8.5h, use at least 7.5h (450m) as baseline health target
  const recommendedTargetMin = Math.max(450, Math.min(510, Math.round(avgDurationMin / 15) * 15));

  return {
    hasEnoughData: true,
    nightsCount: mainDays.length,
    learnedBedTimeHHmm: minutesToHHmm(avgBedMins),
    learnedWakeTimeHHmm: minutesToHHmm(avgWakeMins),
    avgDurationMin,
    recommendedTargetMin,
  };
}

function buildSleepCycleWindow(wakeDay: Date, wakeHHmm: string, bedHHmm: string, cutoffMin: number) {
  const wakeDate = parseHHmmToday(wakeHHmm, wakeDay);
  let bedDate = parseHHmmToday(bedHHmm, wakeDay);
  if (bedDate.getTime() >= wakeDate.getTime()) {
    bedDate = addDays(bedDate, -1);
  }
  const cutoffDate = new Date(bedDate.getTime() - cutoffMin * 60_000);
  return {wakeDate, bedDate, cutoffDate};
}

function hhmmToMinutes(hhmm: string): number {
  const safe = /^\d{1,2}:\d{2}$/.test(hhmm) ? hhmm : '23:16';
  const [h, m] = safe.split(':').map((v) => parseInt(v, 10) || 0);
  return h * 60 + m;
}

function computeAdaptiveSleepGuidance(
  sessions: SleepSession[],
  profile: UserProfile
): {
  daySummaries: SleepDaySummary[];
  mainDays: SleepDaySummary[];
  recent7: SleepDaySummary[];
  learned: LearnedSleepSchedule;
  cycle: SleepCycleOption;
  extraDayRecoveryMin: number;
  lastNightShortfallMin: number;
  avgDurationMin: number;
  avgSleepDebtMin: number;
  recoveryNudgeMin: number;
  recommendedBedTimeHHmm: string;
} {
  const daySummaries = summarizeSleepByDay(sessions);
  const mainDays = daySummaries.filter((d) => d.hasMainSleep);
  const learned = learnSleepSchedule(sessions, profile);
  const baseCycle = computeSleepCycleRecommendations(profile.wakeTime)[1];

  if (mainDays.length === 0) {
    const totalDayRest = daySummaries.slice(0, 7).reduce((s, d) => s + d.totalDurationMin, 0);
    const avgDayRest = daySummaries.length > 0 ? Math.round(totalDayRest / Math.min(7, daySummaries.length)) : 0;
    return {
      daySummaries,
      mainDays,
      recent7: [],
      learned,
      cycle: baseCycle,
      extraDayRecoveryMin: daySummaries[0]?.totalDurationMin ?? 0,
      lastNightShortfallMin: 0,
      avgDurationMin: avgDayRest,
      avgSleepDebtMin: 0,
      recoveryNudgeMin: 0,
      recommendedBedTimeHHmm: baseCycle.bedTimeHHmm,
    };
  }

  const recent7 = mainDays.slice(0, 7);
  const latestMainDate = recent7[0].dateKey;
  // Day-sleep-only days logged AFTER the latest main night count as catch-up credit toward recovery
  const extraDayRecoveryMin = daySummaries
    .filter((d) => !d.hasMainSleep && d.dateKey > latestMainDate)
    .reduce((sum, d) => sum + d.totalDurationMin, 0);

  const targetMin = learned.recommendedTargetMin;
  const effectiveLatestTotal = recent7[0].totalDurationMin + extraDayRecoveryMin;
  const lastNightShortfallMin = Math.max(0, targetMin - effectiveLatestTotal);

  const totalWindowMin =
    recent7.reduce((sum, d) => sum + d.totalDurationMin, 0) + extraDayRecoveryMin;
  const avgDurationMin = Math.round(totalWindowMin / recent7.length);
  const avgSleepDebtMin = Math.max(0, targetMin - avgDurationMin);

  let recoveryNudgeMin = 0;
  if (avgSleepDebtMin >= 45 || lastNightShortfallMin >= 75) {
    const deficit = Math.max(avgSleepDebtMin, lastNightShortfallMin);
    recoveryNudgeMin = Math.min(30, Math.max(15, Math.round((deficit * 0.35) / 5) * 5));
  }

  const targetBedMin = hhmmToMinutes(baseCycle.bedTimeHHmm);
  const learnedBedMin = hhmmToMinutes(learned.learnedBedTimeHHmm);
  let anchorBedMin = learned.hasEnoughData ? learnedBedMin : targetBedMin;

  if (recoveryNudgeMin > 0) {
    // When recovering sleep debt, keep recommended bedtime from drifting late after short nights
    // and gently pull tonight's bedtime up to 30m earlier than target (or preserve an even earlier healthy anchor)
    const recoveryTargetMin = targetBedMin - recoveryNudgeMin;
    const shiftVsTarget = signedCircularDiffMin(anchorBedMin, targetBedMin);
    if (shiftVsTarget > 0) {
      anchorBedMin = recoveryTargetMin;
    } else {
      const nudgedUserMin = anchorBedMin - Math.min(recoveryNudgeMin, 20);
      anchorBedMin =
        signedCircularDiffMin(nudgedUserMin, recoveryTargetMin) < 0
          ? nudgedUserMin
          : recoveryTargetMin;
    }
  }

  const recommendedBedTimeHHmm = minutesToHHmm(anchorBedMin);
  const cycle = computeSleepCycleRecommendations(profile.wakeTime, recoveryNudgeMin)[1];

  return {
    daySummaries,
    mainDays,
    recent7,
    learned,
    cycle,
    extraDayRecoveryMin,
    lastNightShortfallMin,
    avgDurationMin,
    avgSleepDebtMin,
    recoveryNudgeMin,
    recommendedBedTimeHHmm,
  };
}

export function computeBedtimeCutoffStatus(
  profile: UserProfile,
  sessions: SleepSession[],
  now: Date = new Date(),
  isActivelySleeping = false
): BedtimeCutoffStatus {
  const guidance = computeAdaptiveSleepGuidance(sessions, profile);
  const effectiveBedTimeHHmm = guidance.recommendedBedTimeHHmm;

  const nowMs = now.getTime();
  const cutoffMin = Math.max(0, profile.preSleepCutoffMin ?? 60);

  // Evaluate sleep cycle ending today, tomorrow, and day+2 to handle past-midnight bedtimes cleanly
  const cycles = [
    buildSleepCycleWindow(now, profile.wakeTime, effectiveBedTimeHHmm, cutoffMin),
    buildSleepCycleWindow(addDays(now, 1), profile.wakeTime, effectiveBedTimeHHmm, cutoffMin),
    buildSleepCycleWindow(addDays(now, 2), profile.wakeTime, effectiveBedTimeHHmm, cutoffMin),
  ];

  const activeSleepCycle = cycles.find(
    (c) => nowMs >= c.bedDate.getTime() && nowMs < c.wakeDate.getTime()
  );
  const activeCutoffCycle = cycles.find(
    (c) => nowMs >= c.cutoffDate.getTime() && nowMs < c.bedDate.getTime()
  );
  const upcomingCycle =
    cycles.find((c) => c.bedDate.getTime() > nowMs) ?? cycles[1];

  const isSleepingHours = isActivelySleeping || Boolean(activeSleepCycle);
  const isCutoffActive = !isSleepingHours && Boolean(activeCutoffCycle);

  const refCycle = activeCutoffCycle ?? activeSleepCycle ?? upcomingCycle;
  const minutesUntilCutoff = Math.round((refCycle.cutoffDate.getTime() - nowMs) / 60_000);

  const cutoffHH = String(refCycle.cutoffDate.getHours()).padStart(2, '0');
  const cutoffMM = String(refCycle.cutoffDate.getMinutes()).padStart(2, '0');

  return {
    effectiveBedTimeHHmm,
    cutoffTimeFormatted: `${cutoffHH}:${cutoffMM}`,
    cutoffDate: refCycle.cutoffDate,
    bedDate: refCycle.bedDate,
    isCutoffActive,
    isSleepingHours,
    minutesUntilCutoff,
  };
}

export function computeHydrationPace(
  profile: UserProfile,
  sessions: SleepSession[],
  todayLogs: HydrationLog[],
  totalGoalMl: number,
  todayIntakeMl: number,
  now: Date = new Date(),
  isActivelySleeping = false
): HydrationPaceResult {
  const cutoff = computeBedtimeCutoffStatus(profile, sessions, now, isActivelySleeping);
  const wakeToday = parseHHmmToday(profile.wakeTime, now);
  const lastWakeDate = wakeToday.getTime() <= now.getTime() ? wakeToday : addDays(wakeToday, -1);

  const thirtyMinAgo = now.getTime() - 30 * 60_000;
  const recent30MinMl = todayLogs
    .filter((l) => !l.deletedAt && new Date(l.timestamp).getTime() >= thirtyMinAgo)
    .reduce((sum, l) => sum + l.volumeMl, 0);

  const loggedAfterWake = todayLogs.some(
    (l) => !l.deletedAt && l.volumeMl > 0 && new Date(l.timestamp).getTime() >= wakeToday.getTime()
  );

  const inMorningBoostWindow =
    !isActivelySleeping &&
    now.getTime() >= wakeToday.getTime() &&
    now.getTime() <= wakeToday.getTime() + 45 * 60_000 &&
    !loggedAfterWake &&
    todayIntakeMl < 350;

  if (todayIntakeMl >= totalGoalMl) {
    return {
      expectedNowMl: totalGoalMl,
      deltaMl: todayIntakeMl - totalGoalMl,
      status: 'goal-met',
      statusLabel: 'Daily hydration goal reached',
      absorptionWarning: recent30MinMl > 750,
      recent30MinMl,
      inMorningBoostWindow,
    };
  }

  if (cutoff.isSleepingHours) {
    return {
      expectedNowMl: todayIntakeMl,
      deltaMl: 0,
      status: 'sleeping',
      statusLabel: isActivelySleeping ? 'Sleeping · Reminders paused' : 'Sleep quiet hours active',
      absorptionWarning: recent30MinMl > 750,
      recent30MinMl,
      inMorningBoostWindow: false,
    };
  }

  const activeWindowMs = Math.max(60 * 60_000, cutoff.cutoffDate.getTime() - lastWakeDate.getTime());
  const elapsedMs = Math.min(activeWindowMs, Math.max(0, now.getTime() - lastWakeDate.getTime()));
  const expectedNowMl = Math.round((totalGoalMl * (elapsedMs / activeWindowMs)) / 25) * 25;
  const deltaMl = Math.round(todayIntakeMl - expectedNowMl);

  let status: HydrationPaceResult['status'] = 'on-track';
  let statusLabel = 'Right on pace for today';
  if (deltaMl >= 150) {
    status = 'ahead';
    statusLabel = `${mlToDisplay(deltaMl, profile.volumeUnit)} ahead of schedule`;
  } else if (deltaMl <= -150) {
    status = 'behind';
    statusLabel = `${mlToDisplay(Math.abs(deltaMl), profile.volumeUnit)} behind pace`;
  }

  return {
    expectedNowMl,
    deltaMl,
    status,
    statusLabel,
    absorptionWarning: recent30MinMl > 750,
    recent30MinMl,
    inMorningBoostWindow,
  };
}

export function evaluateSleepHealth(
  sessions: SleepSession[],
  profile: UserProfile
): SleepEvaluation {
  const guidance = computeAdaptiveSleepGuidance(sessions, profile);
  const {
    daySummaries,
    recent7,
    learned,
    cycle,
    extraDayRecoveryMin,
    lastNightShortfallMin,
    avgDurationMin,
    avgSleepDebtMin,
    recoveryNudgeMin,
    recommendedBedTimeHHmm,
  } = guidance;

  if (daySummaries.length === 0) {
    return {
      verdict: 'insufficient-data',
      headline: 'Log your first couple of nights so Tidewell can learn your rhythm',
      summary: `Based on your ${formatTimeShort(profile.wakeTime)} wake target, aiming for bed around ${formatTimeShort(cycle.bedTimeHHmm)} gives you 5 full sleep cycles (7h 30m).`,
      lastNightShortfallMin: 0,
      avgDurationMin: 0,
      avgSleepDebtMin: 0,
      bedtimeSpreadMin: 0,
      wakeSpreadMin: 0,
      targetHitRatePct: 0,
      recoveryNudgeMin: 0,
      recommendedBedTimeHHmm: cycle.bedTimeHHmm,
      recommendations: [
        'Tap "I\'m Going to Sleep" when you head to bed, or log past nights and daytime sleeps anytime.',
        `Stop drinking large amounts ${profile.preSleepCutoffMin}m before bedtime.`,
      ],
    };
  }

  if (recent7.length === 0) {
    const latestDay = daySummaries[0];
    const totalDayCount = daySummaries.length;
    return {
      verdict: 'insufficient-data',
      headline:
        totalDayCount >= 2
          ? `${formatDuration(avgDurationMin)} avg day sleep across ${totalDayCount} days`
          : `${formatDuration(latestDay.totalDurationMin)} day sleep logged — counts toward daily rest`,
      summary: `Day sleeps add directly to your 24h recovery total. Log overnight sleep when ready so Tidewell can align your ${formatTimeShort(cycle.bedTimeHHmm)} → ${formatTimeShort(profile.wakeTime)} clock.`,
      lastNightShortfallMin: 0,
      avgDurationMin,
      avgSleepDebtMin: 0,
      bedtimeSpreadMin: 0,
      wakeSpreadMin: 0,
      targetHitRatePct: 0,
      recoveryNudgeMin: 0,
      recommendedBedTimeHHmm: cycle.bedTimeHHmm,
      recommendations: [
        'All day sleeps count toward your daily sleep total and help close sleep debt.',
        'Log at least 2 overnight sleeps so Tidewell can track bedtime drift and nocturnal rhythm.',
      ],
    };
  }

  const targetMin = learned.recommendedTargetMin;
  const lastNight = recent7[0];
  const effectiveLastTotal = lastNight.totalDurationMin + extraDayRecoveryMin;
  const hitCount = recent7.filter((d, idx) => {
    const credit = idx === 0 ? extraDayRecoveryMin : 0;
    return d.totalDurationMin + credit >= targetMin - 20;
  }).length;
  const targetHitRatePct = Math.round((hitCount / recent7.length) * 100);

  const baseCycle = computeSleepCycleRecommendations(profile.wakeTime)[1];
  const [cycleBedH, cycleBedM] = baseCycle.bedTimeHHmm.split(':').map((v) => parseInt(v, 10) || 0);
  const targetBedMin = cycleBedH * 60 + cycleBedM;
  const bedIsos = recent7.map((d) => d.mainSession.bedTimeISO);
  const wakeIsos = recent7.map((d) => d.mainSession.wakeTimeISO);

  // Prior nights (excluding latest) give an anchor so adding/editing last night immediately reveals bedtime drift
  const priorBedMeanMin =
    recent7.length >= 2
      ? circularMeanMinutes(bedIsos.slice(1))
      : targetBedMin;

  const bedDispersion = computeCircularDispersion(bedIsos, priorBedMeanMin);
  const wakeDispersion = computeCircularDispersion(wakeIsos);

  // When only 1 night exists, measure drift directly vs ideal target bedtime for that wake schedule
  const singleNightShift = Math.abs(
    signedCircularDiffMin(localMinutesOfDay(bedIsos[0]), targetBedMin)
  );
  const bedtimeDriftMin = recent7.length >= 2 ? bedDispersion.stdDevMin : singleNightShift;
  const wakeDriftMin = wakeDispersion.stdDevMin;

  // Keep bedtimeSpreadMin = 2 * stdDev so ±(spread/2) in UI & charts cleanly shows true ±SD drift
  const bedtimeSpreadMin = bedtimeDriftMin * 2;
  const wakeSpreadMin = wakeDriftMin * 2;
  const latestShift =
    recent7.length >= 2
      ? bedDispersion.latestShiftMin
      : signedCircularDiffMin(localMinutesOfDay(bedIsos[0]), targetBedMin);

  let bedtimeDriftDirection: SleepEvaluation['bedtimeDriftDirection'] = 'steady';
  if (Math.abs(latestShift) >= 35) {
    bedtimeDriftDirection = latestShift > 0 ? 'later' : 'earlier';
  } else if (bedtimeDriftMin >= 35) {
    bedtimeDriftDirection = 'irregular';
  }

  const recommendations: string[] = [];
  if (lastNightShortfallMin >= 30) {
    const recoveryPhrase =
      recoveryNudgeMin > 0
        ? `Tonight's bedtime target gently shifted ${recoveryNudgeMin}m earlier (${formatTimeShort(recommendedBedTimeHHmm)}) so you catch up steadily without throwing off your clock.`
        : `Aim for bed ~30m earlier tonight (${formatTimeShort(recommendedBedTimeHHmm)}).`;
    recommendations.push(
      `Your latest rest totaled ${formatDuration(effectiveLastTotal)}—${formatDuration(lastNightShortfallMin)} short of your ${formatDuration(targetMin)} target. ${recoveryPhrase}`
    );
  }
  if (bedtimeDriftMin >= 30 || Math.abs(latestShift) >= 45) {
    const dirPhrase =
      bedtimeDriftDirection === 'later'
        ? `latest bedtime drifted ${formatDuration(Math.abs(latestShift))} later`
        : bedtimeDriftDirection === 'earlier'
          ? `latest bedtime shifted ${formatDuration(Math.abs(latestShift))} earlier`
          : `bedtime varied ±${formatDuration(bedtimeDriftMin)} across recent nights`;
    recommendations.push(
      `Your ${dirPhrase}. Keeping bedtime within ±30m of ${formatTimeShort(recommendedBedTimeHHmm)} improves deep & REM sleep.`
    );
  }
  if (avgSleepDebtMin >= 35) {
    recommendations.push(
      `Your ${recent7.length}-night average (${formatDuration(avgDurationMin)}) leaves ${formatDuration(avgSleepDebtMin)}/day sleep debt. Aim for ${formatTimeShort(recommendedBedTimeHHmm)} tonight (or a 6-cycle 9h catch-up night) while keeping your wake time fixed.`
    );
  }

  let verdict: SleepEvaluation['verdict'] = 'on-track';
  let headline = 'Sleep schedule is consistent and well rested';
  let summary = `Usual window ${formatTimeShort(learned.learnedBedTimeHHmm)} → ${formatTimeShort(learned.learnedWakeTimeHHmm)} · Averaging ${formatDuration(avgDurationMin)} (±${formatDuration(bedtimeDriftMin)} drift).`;

  const severeDrift = bedtimeDriftMin >= 60 || Math.abs(latestShift) >= 90;
  const moderateDrift = bedtimeDriftMin >= 30 || Math.abs(latestShift) >= 45;

  if (avgSleepDebtMin >= 45 || severeDrift || lastNightShortfallMin >= 75) {
    verdict = 'needs-improvement';
    if (lastNightShortfallMin >= 45 && severeDrift) {
      headline = `Slept ${formatDuration(lastNightShortfallMin)} less · bedtime shifted ${formatDuration(Math.abs(latestShift))} ${latestShift >= 0 ? 'later' : 'earlier'}`;
    } else if (lastNightShortfallMin >= 45) {
      headline = `You slept ${formatDuration(lastNightShortfallMin)} less than target`;
    } else if (bedtimeDriftDirection === 'later') {
      headline = `Bedtime drifted ${formatDuration(Math.abs(latestShift))} later (±${formatDuration(bedtimeDriftMin)})`;
    } else if (bedtimeDriftDirection === 'earlier') {
      headline = `Bedtime shifted ${formatDuration(Math.abs(latestShift))} earlier (±${formatDuration(bedtimeDriftMin)})`;
    } else {
      headline = `High bedtime drift (±${formatDuration(bedtimeDriftMin)})`;
    }
    summary =
      recoveryNudgeMin > 0
        ? `Averaging ${formatDuration(avgDurationMin)} across ${recent7.length} ${recent7.length === 1 ? 'night' : 'nights'} · Tonight's bedtime nudged ${recoveryNudgeMin}m earlier (${formatTimeShort(recommendedBedTimeHHmm)}).`
        : `Averaging ${formatDuration(avgDurationMin)} across ${recent7.length} ${recent7.length === 1 ? 'night' : 'nights'} · ${targetHitRatePct}% on target.`;
  } else if (avgSleepDebtMin >= 20 || moderateDrift || lastNightShortfallMin >= 30) {
    verdict = 'minor-drift';
    if (lastNightShortfallMin >= 30) {
      headline = `Slightly short last night (-${formatDuration(lastNightShortfallMin)})`;
    } else if (bedtimeDriftDirection === 'later') {
      headline = `Bedtime drifting slightly later (±${formatDuration(bedtimeDriftMin)})`;
    } else if (bedtimeDriftDirection === 'earlier') {
      headline = `Bedtime shifted slightly earlier (±${formatDuration(bedtimeDriftMin)})`;
    } else {
      headline = `Minor bedtime drift (±${formatDuration(bedtimeDriftMin)})`;
    }
    summary = `Averaging ${formatDuration(avgDurationMin)} · Anchor bedtime around ${formatTimeShort(recommendedBedTimeHHmm)}.`;
  }

  if (recommendations.length === 0) {
    recommendations.push(
      `Your bedtime rhythm (~${formatTimeShort(recommendedBedTimeHHmm)}) aligns within ±${formatDuration(bedtimeDriftMin)} of your ${formatTimeShort(profile.wakeTime)} wake target.`
    );
  }

  return {
    verdict,
    headline,
    summary,
    lastNightShortfallMin,
    avgDurationMin,
    avgSleepDebtMin,
    bedtimeSpreadMin,
    wakeSpreadMin,
    targetHitRatePct,
    bedtimeDriftDirection,
    latestBedtimeShiftMin: latestShift,
    recoveryNudgeMin,
    recommendedBedTimeHHmm,
    recommendations,
  };
}

export function computeHydrationStreak(
  logs: HydrationLog[],
  workouts: WorkoutSession[],
  profile: UserProfile,
  weatherCache: WeatherCache | null,
  todayKey: string = toDateKey()
): {currentStreak: number; bestStreak: number; graceUsed: boolean} {
  const byDay = new Map<string, number>();
  for (const log of logs) {
    if (log.deletedAt) continue;
    byDay.set(log.dateKey, (byDay.get(log.dateKey) ?? 0) + log.volumeMl);
  }

  const checkDayMet = (dateKey: string): boolean => {
    const dayWorkouts = workouts.filter((w) => !w.deletedAt && w.dateKey === dateKey);
    const {totalGoalMl} = computeDailyGoalMl(profile, dayWorkouts, weatherCache);
    const intake = byDay.get(dateKey) ?? 0;
    return intake >= totalGoalMl * 0.9;
  };

  let currentStreak = 0;
  let graceUsed = false;
  let missesInGrace = 0;
  const startDate = new Date();
  const startOffset = checkDayMet(todayKey) ? 0 : -1;

  for (let i = startOffset; i >= -365; i--) {
    const key = toDateKey(addDays(startDate, i));
    if (checkDayMet(key)) {
      currentStreak++;
    } else if (profile.streakGraceEnabled && missesInGrace === 0 && currentStreak > 0) {
      missesInGrace++;
      graceUsed = true;
    } else {
      break;
    }
  }

  let bestStreak = currentStreak;
  let run = 0;
  for (let i = -365; i <= 0; i++) {
    const key = toDateKey(addDays(startDate, i));
    if (checkDayMet(key)) {
      run++;
      if (run > bestStreak) bestStreak = run;
    } else {
      run = 0;
    }
  }

  return {currentStreak, bestStreak, graceUsed};
}

export function computeWorkoutConsistency(
  workouts: WorkoutSession[],
  now: Date = new Date()
): {
  workedOutToday: boolean;
  daysActiveThisWeek: number;
  daysActiveLast30: number;
  weekDaysStatus: Array<{dateKey: string; label: string; active: boolean}>;
} {
  const activeDates = new Set(workouts.filter((w) => !w.deletedAt).map((w) => w.dateKey));
  const todayKey = toDateKey(now);
  const workedOutToday = activeDates.has(todayKey);

  const dayOfWeek = (now.getDay() + 6) % 7;
  const monday = addDays(now, -dayOfWeek);
  const weekDaysStatus: Array<{dateKey: string; label: string; active: boolean}> = [];
  let daysActiveThisWeek = 0;

  for (let i = 0; i < 7; i++) {
    const d = addDays(monday, i);
    const key = toDateKey(d);
    const active = activeDates.has(key);
    if (active) daysActiveThisWeek++;
    weekDaysStatus.push({
      dateKey: key,
      label: d.toLocaleDateString([], {weekday: 'narrow'}),
      active,
    });
  }

  let daysActiveLast30 = 0;
  for (let i = 0; i < 30; i++) {
    if (activeDates.has(toDateKey(addDays(now, -i)))) {
      daysActiveLast30++;
    }
  }

  return {workedOutToday, daysActiveThisWeek, daysActiveLast30, weekDaysStatus};
}

export interface OvertimeDayPoint {
  dateKey: string;
  label: string;
  volumeMl: number;
  goalMl: number;
  sleepDurationMin: number;
  sleepBedOffsetMin: number | null; // minutes from 20:00
  sleepWakeOffsetMin: number | null; // minutes from 20:00
  sleepGoalMin: number;
  workedOut: boolean;
  workoutDurationMin: number;
}

export interface OvertimeBarBucket {
  key: string;
  label: string;
  rangeLabel: string;
  daysCount: number;
  avgVolumeMl: number;
  avgGoalMl: number;
  goalHitDays: number;
  avgSleepMin: number;
  sleepGoalMin: number;
  sleepLoggedDays: number;
  workoutDays: number;
}

export function buildOvertimeSeriesRange(
  startDateKey: string,
  endDateKey: string,
  logs: HydrationLog[],
  sleepSessions: SleepSession[],
  workouts: WorkoutSession[],
  profile: UserProfile,
  weatherCache: WeatherCache | null
): OvertimeDayPoint[] {
  const startD = new Date(`${startDateKey}T12:00:00`);
  const endD = new Date(`${endDateKey}T12:00:00`);
  if (Number.isNaN(startD.getTime()) || Number.isNaN(endD.getTime()) || startD > endD) {
    return [];
  }

  const diffDays = Math.min(730, Math.round((endD.getTime() - startD.getTime()) / 86_400_000) + 1);
  const effectiveStart = addDays(endD, -(diffDays - 1));

  // Index logs, workouts, sleep once in O(N) for fast 365-day / custom range performance
  const logsByDay = new Map<string, number>();
  for (const l of logs) {
    if (l.deletedAt) continue;
    logsByDay.set(l.dateKey, (logsByDay.get(l.dateKey) ?? 0) + l.volumeMl);
  }

  const workoutsByDay = new Map<string, WorkoutSession[]>();
  for (const w of workouts) {
    if (w.deletedAt) continue;
    const arr = workoutsByDay.get(w.dateKey) ?? [];
    arr.push(w);
    workoutsByDay.set(w.dateKey, arr);
  }

  const sleepDaysByKey = new Map<string, SleepDaySummary>();
  for (const summary of summarizeSleepByDay(sleepSessions)) {
    sleepDaysByKey.set(summary.dateKey, summary);
  }

  const points: OvertimeDayPoint[] = [];
  const learned = learnSleepSchedule(sleepSessions, profile);

  for (let i = 0; i < diffDays; i++) {
    const d = addDays(effectiveStart, i);
    const key = toDateKey(d);
    const dayWorkouts = workoutsByDay.get(key) ?? [];
    const daySleepSummary = sleepDaysByKey.get(key);
    const volumeMl = logsByDay.get(key) ?? 0;
    const {totalGoalMl} = computeDailyGoalMl(profile, dayWorkouts, weatherCache);

    let sleepBedOffsetMin: number | null = null;
    let sleepWakeOffsetMin: number | null = null;
    if (daySleepSummary && daySleepSummary.hasMainSleep) {
      const mainSleep = daySleepSummary.mainSession;
      const b = new Date(mainSleep.bedTimeISO);
      const w = new Date(mainSleep.wakeTimeISO);

      // Axis runs from 20:00 (0m) to 12:00 next day (960m)
      let wMin = w.getHours() * 60 + w.getMinutes();
      if (wMin < 20 * 60) wMin += 24 * 60;
      const wakeRel = Math.min(960, Math.max(45, wMin - 20 * 60));

      const rawDur = Math.max(30, mainSleep.durationMin || Math.round((w.getTime() - b.getTime()) / 60_000));
      const bedRel = Math.max(0, wakeRel - rawDur);

      sleepBedOffsetMin = bedRel;
      sleepWakeOffsetMin = Math.max(bedRel + 30, wakeRel);
    }

    const label =
      diffDays <= 7
        ? d.toLocaleDateString([], {weekday: 'short'})
        : d.toLocaleDateString([], {month: 'short', day: 'numeric'});

    points.push({
      dateKey: key,
      label,
      volumeMl,
      goalMl: totalGoalMl,
      sleepDurationMin: daySleepSummary?.totalDurationMin ?? 0,
      sleepBedOffsetMin,
      sleepWakeOffsetMin,
      sleepGoalMin: learned.recommendedTargetMin,
      workedOut: dayWorkouts.length > 0,
      workoutDurationMin: dayWorkouts.reduce((s, w) => s + (w.durationMin ?? 45), 0),
    });
  }

  return points;
}

export function buildOvertimeSeries(
  daysCount: number,
  logs: HydrationLog[],
  sleepSessions: SleepSession[],
  workouts: WorkoutSession[],
  profile: UserProfile,
  weatherCache: WeatherCache | null
): OvertimeDayPoint[] {
  const end = new Date();
  const start = addDays(end, -(daysCount - 1));
  return buildOvertimeSeriesRange(
    toDateKey(start),
    toDateKey(end),
    logs,
    sleepSessions,
    workouts,
    profile,
    weatherCache
  );
}

export function bucketOvertimeSeries(
  points: OvertimeDayPoint[],
  bucketMode: 'daily' | 'weekly' | 'monthly'
): OvertimeBarBucket[] {
  if (points.length === 0) return [];

  if (bucketMode === 'daily') {
    return points.map((pt) => ({
      key: pt.dateKey,
      label: pt.label,
      rangeLabel: pt.dateKey,
      daysCount: 1,
      avgVolumeMl: pt.volumeMl,
      avgGoalMl: pt.goalMl,
      goalHitDays: pt.volumeMl >= pt.goalMl * 0.9 ? 1 : 0,
      avgSleepMin: pt.sleepDurationMin,
      sleepGoalMin: pt.sleepGoalMin,
      sleepLoggedDays: pt.sleepDurationMin > 0 ? 1 : 0,
      workoutDays: pt.workedOut ? 1 : 0,
    }));
  }

  if (bucketMode === 'weekly') {
    const buckets: OvertimeBarBucket[] = [];
    for (let i = 0; i < points.length; i += 7) {
      const slice = points.slice(i, i + 7);
      const first = slice[0];
      const last = slice[slice.length - 1];
      const sleepDays = slice.filter((d) => d.sleepDurationMin > 0);
      buckets.push({
        key: `${first.dateKey}_${last.dateKey}`,
        label: new Date(`${first.dateKey}T12:00:00`).toLocaleDateString([], {
          month: 'short',
          day: 'numeric',
        }),
        rangeLabel: `${first.dateKey} → ${last.dateKey}`,
        daysCount: slice.length,
        avgVolumeMl: Math.round(slice.reduce((s, d) => s + d.volumeMl, 0) / slice.length),
        avgGoalMl: Math.round(slice.reduce((s, d) => s + d.goalMl, 0) / slice.length),
        goalHitDays: slice.filter((d) => d.volumeMl >= d.goalMl * 0.9).length,
        avgSleepMin:
          sleepDays.length > 0
            ? Math.round(sleepDays.reduce((s, d) => s + d.sleepDurationMin, 0) / sleepDays.length)
            : 0,
        sleepGoalMin: first.sleepGoalMin,
        sleepLoggedDays: sleepDays.length,
        workoutDays: slice.filter((d) => d.workedOut).length,
      });
    }
    return buckets;
  }

  // Monthly grouping (YYYY-MM)
  const monthMap = new Map<string, OvertimeDayPoint[]>();
  for (const pt of points) {
    const monthKey = pt.dateKey.slice(0, 7);
    const arr = monthMap.get(monthKey) ?? [];
    arr.push(pt);
    monthMap.set(monthKey, arr);
  }

  return Array.from(monthMap.entries()).map(([monthKey, slice]) => {
    const d = new Date(`${monthKey}-15T12:00:00`);
    const label = d.toLocaleDateString([], {month: 'short'});
    const sleepDays = slice.filter((x) => x.sleepDurationMin > 0);
    return {
      key: monthKey,
      label,
      rangeLabel: d.toLocaleDateString([], {month: 'long', year: 'numeric'}),
      daysCount: slice.length,
      avgVolumeMl: Math.round(slice.reduce((s, x) => s + x.volumeMl, 0) / slice.length),
      avgGoalMl: Math.round(slice.reduce((s, x) => s + x.goalMl, 0) / slice.length),
      goalHitDays: slice.filter((x) => x.volumeMl >= x.goalMl * 0.9).length,
      avgSleepMin:
        sleepDays.length > 0
          ? Math.round(sleepDays.reduce((s, x) => s + x.sleepDurationMin, 0) / sleepDays.length)
          : 0,
      sleepGoalMin: slice[0].sleepGoalMin,
      sleepLoggedDays: sleepDays.length,
      workoutDays: slice.filter((x) => x.workedOut).length,
    };
  });
}

export function computeDrinkBreakdownRange(
  logs: HydrationLog[],
  drinks: DrinkType[],
  startDateKey: string,
  endDateKey: string
): Array<{drink: DrinkType; volumeMl: number; pct: number}> {
  const byDrink = new Map<string, number>();
  let grandTotal = 0;

  for (const log of logs) {
    if (log.deletedAt || log.dateKey < startDateKey || log.dateKey > endDateKey) continue;
    byDrink.set(log.drinkTypeId, (byDrink.get(log.drinkTypeId) ?? 0) + log.volumeMl);
    grandTotal += log.volumeMl;
  }

  return Array.from(byDrink.entries())
    .map(([id, volumeMl]) => {
      const drink = drinks.find((d) => d.id === id) ?? {
        id,
        name: 'Other',
        colorHex: '#0284C7',
        iconKey: 'droplet' as const,
        defaultVolumeMl: 250,
        archived: false,
        updatedAt: '',
      };
      return {
        drink,
        volumeMl,
        pct: grandTotal > 0 ? Math.round((volumeMl / grandTotal) * 100) : 0,
      };
    })
    .sort((a, b) => b.volumeMl - a.volumeMl);
}

export function computeDrinkBreakdown(
  logs: HydrationLog[],
  drinks: DrinkType[],
  daysCount: number
): Array<{drink: DrinkType; volumeMl: number; pct: number}> {
  const endKey = toDateKey(new Date());
  const startKey = toDateKey(addDays(new Date(), -(daysCount - 1)));
  return computeDrinkBreakdownRange(logs, drinks, startKey, endKey);
}
