import {
  BedtimeCutoffStatus,
  DrinkType,
  HeatTier,
  HydrationDayRhythm,
  HydrationLog,
  HydrationPaceResult,
  LearnedSleepSchedule,
  SleepCycleOption,
  SleepEvaluation,
  SleepSession,
  SleepTimerInference,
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

export function getProfileSleepGoalMin(profile: Pick<UserProfile, 'sleepGoalHours'>): number {
  const hrs = Number(profile.sleepGoalHours);
  if (!Number.isFinite(hrs) || hrs < 5 || hrs > 11) return 450;
  return Math.round(hrs * 60);
}

export const DEFAULT_WEEKEND_DAYS = [5, 6, 0]; // Friday, Saturday, Sunday
export const WAKE_GOAL_TOLERANCE_MIN = 30; // Default ±30m around wake goal counts as on target

export function getWakeGoalToleranceMin(
  profile?: Pick<UserProfile, 'wakeGoalToleranceMin'>
): number {
  const raw = Number(profile?.wakeGoalToleranceMin);
  if (!Number.isFinite(raw)) return WAKE_GOAL_TOLERANCE_MIN;
  return Math.max(5, Math.min(90, Math.round(raw)));
}

export function getWeekendDays(
  profile: Pick<UserProfile, 'weekendRelaxedEnabled' | 'weekendDays'>
): number[] {
  if (profile.weekendRelaxedEnabled === false) return [];
  if (!Array.isArray(profile.weekendDays)) return DEFAULT_WEEKEND_DAYS;
  const seen = new Set<number>();
  for (const d of profile.weekendDays) {
    if (Number.isInteger(d) && d >= 0 && d <= 6) seen.add(d);
  }
  return Array.from(seen);
}

export function isWeekendOffDay(
  dateOrKey: Date | string,
  profile: Pick<UserProfile, 'weekendRelaxedEnabled' | 'weekendDays'>
): boolean {
  const days = getWeekendDays(profile);
  if (days.length === 0) return false;
  let d: Date;
  if (dateOrKey instanceof Date) {
    d = dateOrKey;
  } else {
    d = /^\d{4}-\d{2}-\d{2}$/.test(dateOrKey)
      ? new Date(`${dateOrKey}T12:00:00`)
      : new Date(dateOrKey);
  }
  if (Number.isNaN(d.getTime())) return false;
  return days.includes(d.getDay());
}

export function formatWeekendDaysLabel(days: number[]): string {
  if (days.length === 0) return 'None';
  const ordered = [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d));
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  if (ordered.length === 3 && ordered[0] === 5 && ordered[1] === 6 && ordered[2] === 0) {
    return 'Fri–Sun';
  }
  if (ordered.length === 2 && ordered[0] === 6 && ordered[1] === 0) {
    return 'Sat–Sun';
  }
  if (ordered.length === 2 && ordered[0] === 5 && ordered[1] === 6) {
    return 'Fri–Sat';
  }
  return ordered.map((d) => names[d]).join(', ');
}

/**
 * Generates suggested sleep cycle bedtimes from the user's target wake-up time
 * (using 90-minute sleep cycles + 14 minutes average sleep onset), optionally
 * applying a gentle earlier recovery nudge (<=30 min) when recovering sleep debt.
 */
export function computeSleepCycleRecommendations(
  targetWakeHHmm: string,
  recoveryNudgeMin = 0,
  adaptedBedTimeHHmm?: string,
  sleepGoalHours = 7.5
): SleepCycleOption[] {
  const safeWake = /^\d{1,2}:\d{2}$/.test(targetWakeHHmm) ? targetWakeHHmm : '07:00';
  const [wh, wm] = safeWake.split(':').map((v) => parseInt(v, 10) || 0);
  const wakeTotalMin = wh * 60 + wm;
  const fallAsleepBuffer = 14;
  const clampedNudge = Math.max(0, Math.min(30, Math.round(recoveryNudgeMin)));
  const safeGoalHours =
    Number.isFinite(sleepGoalHours) && sleepGoalHours >= 5.5 && sleepGoalHours <= 10.5
      ? sleepGoalHours
      : 7.5;
  const preferredCycles: 4 | 5 | 6 =
    safeGoalHours >= 8.25 ? 6 : safeGoalHours <= 6.5 ? 4 : 5;

  const baseBedForCycles = (cycles: number) =>
    minutesToHHmm(wakeTotalMin - (cycles * 90 + fallAsleepBuffer));

  const buildTargetForPreferred = (cycles: number) => {
    const goalBed = baseBedForCycles(cycles);
    let bedHHmm = minutesToHHmm(wakeTotalMin - (cycles * 90 + fallAsleepBuffer + clampedNudge));
    let label =
      clampedNudge > 0
        ? `Recovery · ${cycles * 1.5 === 7.5 ? '7h 30m' : `${cycles * 1.5}h`} (+${clampedNudge}m early)`
        : cycles === 5
          ? 'Optimal · 7h 30m'
          : cycles === 6
            ? 'Goal · 9h'
            : 'Goal · 6h';
    let isRecovery = clampedNudge > 0;
    let stepShiftMin: number | undefined = clampedNudge > 0 ? clampedNudge : undefined;

    if (clampedNudge === 0 && adaptedBedTimeHHmm && /^\d{2}:\d{2}$/.test(adaptedBedTimeHHmm)) {
      const [ah, am] = adaptedBedTimeHHmm.split(':').map(Number);
      const [gh, gm] = goalBed.split(':').map(Number);
      const diffVsGoal = (((ah * 60 + am - (gh * 60 + gm) + 720) % 1440) + 1440) % 1440 - 720;
      if (Math.abs(diffVsGoal) >= 10) {
        bedHHmm = adaptedBedTimeHHmm;
        const durText = cycles === 5 ? '7h 30m' : `${cycles * 1.5}h`;
        if (diffVsGoal > 25) {
          label = `Step-Back · ${durText} rhythm`;
          isRecovery = true;
        } else {
          label = `Adapted · ${durText} rhythm`;
        }
        stepShiftMin = diffVsGoal < 0 ? Math.abs(diffVsGoal) : undefined;
      }
    }

    return {bedHHmm, label, isRecovery, stepShiftMin};
  };

  const sixGoal =
    preferredCycles === 6
      ? buildTargetForPreferred(6)
      : {
          bedHHmm: baseBedForCycles(6),
          label: clampedNudge > 0 ? 'Catch-Up Tonight · 9h' : 'Deep Recovery · 9h',
          isRecovery: clampedNudge > 0,
          stepShiftMin: undefined,
        };

  const fiveGoal =
    preferredCycles === 5
      ? buildTargetForPreferred(5)
      : {
          bedHHmm: baseBedForCycles(5),
          label: 'Balanced · 7h 30m',
          isRecovery: false,
          stepShiftMin: undefined,
        };

  const fourGoal =
    preferredCycles === 4
      ? buildTargetForPreferred(4)
      : {
          bedHHmm: baseBedForCycles(4),
          label: 'Minimum · 6h',
          isRecovery: false,
          stepShiftMin: undefined,
        };

  return [
    {
      cycles: 6,
      durationHours: 9,
      bedTimeHHmm: sixGoal.bedHHmm,
      label: sixGoal.label,
      recommended: preferredCycles === 6,
      isRecovery: sixGoal.isRecovery,
      shiftEarlierMin: sixGoal.stepShiftMin,
    },
    {
      cycles: 5,
      durationHours: 7.5,
      bedTimeHHmm: fiveGoal.bedHHmm,
      label: fiveGoal.label,
      recommended: preferredCycles === 5,
      isRecovery: fiveGoal.isRecovery,
      shiftEarlierMin: fiveGoal.stepShiftMin,
    },
    {
      cycles: 4,
      durationHours: 6,
      bedTimeHHmm: fourGoal.bedHHmm,
      label: fourGoal.label,
      recommended: preferredCycles === 4,
      isRecovery: fourGoal.isRecovery,
      shiftEarlierMin: fourGoal.stepShiftMin,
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

/** Why a sleep log can't be right, or null if it is fine. */
export function sleepLogProblem(
  log: {bedTimeISO: string; wakeTimeISO: string},
  sessions: SleepSession[],
  now: Date = new Date(),
  ignoreId?: string | null
): string | null {
  const bed = new Date(log.bedTimeISO).getTime();
  const wake = new Date(log.wakeTimeISO).getTime();
  if (wake > now.getTime() + 5 * 60_000) return "That wake-up time hasn't happened yet.";
  if (wake - bed > 16 * 3_600_000) return 'That is more than 16 hours of sleep. Check the two times.';
  const clash = sessions.some(
    (s) =>
      !s.deletedAt &&
      s.id !== ignoreId &&
      bed < new Date(s.wakeTimeISO).getTime() &&
      wake > new Date(s.bedTimeISO).getTime()
  );
  return clash ? 'You already logged sleep for that time. Edit or delete that one in Sleep History.' : null;
}

/*
 * Sleep rules, kept deliberately simple:
 *  - bedtime = wake-up time - sleep goal - 14 minutes to fall asleep (never shifted behind your back)
 *  - a day's sleep = everything that ended that day, naps included
 *  - anything under 3 hours is a nap; advice only uses recent nights
 */
export const FALL_ASLEEP_MIN = 14;
export const NAP_UNDER_MIN = 180;

export function goalBedTimeHHmm(profile: UserProfile): string {
  const [h, m] = (profile.wakeTime || '07:00').split(':').map(Number);
  return minutesToHHmm((h || 0) * 60 + (m || 0) - getProfileSleepGoalMin(profile) - FALL_ASLEEP_MIN);
}

/** A running sleep timer counts as forgotten 3h after your wake-up time, or after 12 hours. */
export function inferSleepTimerStatus(
  activeSleepStartISO: string,
  profile: UserProfile,
  now: Date = new Date()
): SleepTimerInference {
  const parsed = new Date(activeSleepStartISO).getTime();
  const bedMs = Number.isNaN(parsed) ? now.getTime() : parsed;
  const elapsedMin = Math.max(0, Math.round((now.getTime() - bedMs) / 60_000));

  let wake = parseHHmmToday(profile.wakeTime, new Date(bedMs));
  if (wake.getTime() < bedMs + NAP_UNDER_MIN * 60_000) wake = addDays(wake, 1);
  const startedAtNight = new Date(bedMs).getHours() >= 19 || new Date(bedMs).getHours() <= 5;
  const pastWake = startedAtNight && now.getTime() >= wake.getTime() + 3 * 3_600_000;
  const likelyForgotToStop = pastWake || elapsedMin >= 12 * 60;

  let suggested = now;
  if (likelyForgotToStop) {
    suggested = startedAtNight && wake <= now ? wake : new Date(Math.min(now.getTime(), bedMs + getProfileSleepGoalMin(profile) * 60_000));
  }
  return {
    elapsedMin,
    likelyForgotToStop,
    reason: likelyForgotToStop ? (pastWake ? 'past-workday-wake' : 'long-timer') : null,
    suggestedWakeDate: suggested,
    suggestedWakeDateKey: toDateKey(suggested),
    suggestedWakeHHmm: `${String(suggested.getHours()).padStart(2, '0')}:${String(suggested.getMinutes()).padStart(2, '0')}`,
    suggestedDurationMin: Math.max(1, Math.round((suggested.getTime() - bedMs) / 60_000)),
  };
}

export function isDaytimeNap(session: SleepSession): boolean {
  return session.durationMin > 0 && session.durationMin < NAP_UNDER_MIN;
}

/** Whether a log can be saved. "block" can't be true; "confirm" is unusual, so ask first. */
export function checkSleepLog(
  log: {bedTimeISO: string; wakeTimeISO: string},
  sessions: SleepSession[],
  now: Date = new Date(),
  ignoreId?: string | null
): {block?: string; confirm?: string} {
  const bed = new Date(log.bedTimeISO).getTime();
  const wake = new Date(log.wakeTimeISO).getTime();
  if (!(wake > bed)) return {block: 'The wake-up time must be after you fell asleep.'};
  if (wake > now.getTime() + 5 * 60_000) return {block: "That wake-up time hasn't happened yet."};
  if (sessions.some((s) => !s.deletedAt && s.id !== ignoreId && bed < new Date(s.wakeTimeISO).getTime() && wake > new Date(s.bedTimeISO).getTime())) {
    return {block: 'You already logged sleep for that time. Edit or delete that one in your history.'};
  }
  const min = Math.round((wake - bed) / 60_000);
  if (min > 16 * 60) return {confirm: `That is ${formatDuration(min)} of sleep. Is that right?`};
  return {};
}

export function summarizeSleepByDay(sessions: SleepSession[]): SleepDaySummary[] {
  const byDay = new Map<string, SleepSession[]>();
  for (const s of sessions) {
    if (s.deletedAt || s.durationMin <= 0) continue;
    byDay.set(s.dateKey, [...(byDay.get(s.dateKey) ?? []), s]);
  }
  return [...byDay.entries()]
    .map(([dateKey, list]) => {
      const ordered = [...list].sort((a, b) => new Date(b.wakeTimeISO).getTime() - new Date(a.wakeTimeISO).getTime());
      const mainSession = ordered.reduce((best, cur) => (cur.durationMin > best.durationMin ? cur : best));
      return {
        dateKey,
        sessions: ordered,
        totalDurationMin: ordered.reduce((sum, s) => sum + s.durationMin, 0),
        mainSession,
        hasMainSleep: !isDaytimeNap(mainSession),
        napCount: ordered.filter(isDaytimeNap).length,
        latestWakeISO: mainSession.wakeTimeISO,
      };
    })
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
}

/** Your usual bedtime and wake-up time, from your last 14 nights (needs 3). */
export function learnSleepSchedule(sessions: SleepSession[], profile: UserProfile): LearnedSleepSchedule {
  const nights = summarizeSleepByDay(sessions).filter((d) => d.hasMainSleep).slice(0, 14);
  const enough = nights.length >= 3;
  const goal = getProfileSleepGoalMin(profile);
  return {
    hasEnoughData: enough,
    nightsCount: nights.length,
    learnedBedTimeHHmm: enough ? minutesToHHmm(circularMeanMinutes(nights.map((d) => d.mainSession.bedTimeISO))) : goalBedTimeHHmm(profile),
    learnedWakeTimeHHmm: enough ? minutesToHHmm(circularMeanMinutes(nights.map((d) => d.mainSession.wakeTimeISO))) : profile.wakeTime,
    avgDurationMin: nights.length ? Math.round(nights.reduce((s, d) => s + d.totalDurationMin, 0) / nights.length) : goal,
    recommendedTargetMin: goal,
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

export function computeBedtimeCutoffStatus(
  profile: UserProfile,
  sessions: SleepSession[],
  now: Date = new Date(),
  isActivelySleeping = false
): BedtimeCutoffStatus {
  const effectiveBedTimeHHmm = goalBedTimeHHmm(profile);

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
    cutoffReason: `${cutoffMin} min before your ${formatTimeShort(effectiveBedTimeHHmm)} bedtime`,
  };
}

export function computeHydrationIntervalTimestamps(
  dateKey: string,
  startHHmm: string,
  endHHmm: string
): {startISO: string | undefined; endISO: string; durationMin: number} {
  const endDate = new Date(`${dateKey}T12:00:00`);
  if (/^\d{1,2}:\d{2}$/.test(endHHmm)) {
    const [eh, em] = endHHmm.split(':').map((n) => parseInt(n, 10) || 0);
    endDate.setHours(eh, em, 0, 0);
  }
  if (!/^\d{1,2}:\d{2}$/.test(startHHmm)) {
    return {startISO: undefined, endISO: endDate.toISOString(), durationMin: 0};
  }
  const [sh, sm] = startHHmm.split(':').map((n) => parseInt(n, 10) || 0);
  const startDate = new Date(`${dateKey}T12:00:00`);
  startDate.setHours(sh, sm, 0, 0);

  if (startDate.getTime() === endDate.getTime()) {
    return {startISO: undefined, endISO: endDate.toISOString(), durationMin: 0};
  }
  if (startDate.getTime() > endDate.getTime()) {
    startDate.setDate(startDate.getDate() - 1);
  }
  const durationMin = Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / 60_000));
  return {
    startISO: startDate.toISOString(),
    endISO: endDate.toISOString(),
    durationMin,
  };
}

function computeLogOverlapFraction(
  log: HydrationLog,
  windowStartMs: number,
  windowEndMs: number,
  endInclusive = false
): number {
  const endMs = new Date(log.timestamp).getTime();
  if (!Number.isFinite(endMs)) return 0;
  const startMs = log.intervalStartISO ? new Date(log.intervalStartISO).getTime() : NaN;
  if (Number.isFinite(startMs) && endMs > startMs + 60_000) {
    const oStart = Math.max(startMs, windowStartMs);
    const oEnd = Math.min(endMs, windowEndMs);
    if (oEnd <= oStart) return 0;
    return (oEnd - oStart) / (endMs - startMs);
  }
  return endMs >= windowStartMs && (endInclusive ? endMs <= windowEndMs : endMs < windowEndMs) ? 1 : 0;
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

  // Check if user logged an actual morning wake-up today (supports early 6:15 AM or late weekend wakes)
  const todayKeyStr = toDateKey(now);
  const isTodayWeekend = isWeekendOffDay(now, profile);
  const maxWakeHour = isTodayWeekend ? 14 : 13;
  const todaySleep = summarizeSleepByDay(sessions).find((d) => d.dateKey === todayKeyStr && d.hasMainSleep);
  let actualWakeToday: Date | null = null;
  if (todaySleep) {
    const w = new Date(todaySleep.latestWakeISO);
    const wh = w.getHours();
    if (!Number.isNaN(w.getTime()) && wh >= 3 && wh <= maxWakeHour && w.getTime() <= now.getTime()) {
      actualWakeToday = w;
    }
  }

  const earliestAllowedStart = new Date(now);
  earliestAllowedStart.setHours(4, 30, 0, 0);
  const twoHoursBeforeGoal = new Date(wakeToday.getTime() - 120 * 60_000);
  const goalBasedEarlyStart =
    twoHoursBeforeGoal.getTime() >= earliestAllowedStart.getTime()
      ? twoHoursBeforeGoal
      : earliestAllowedStart;

  const morningStartDate = actualWakeToday
    ? actualWakeToday.getTime() < goalBasedEarlyStart.getTime()
      ? actualWakeToday
      : goalBasedEarlyStart
    : goalBasedEarlyStart;

  const morningCutoffAnchor = new Date(now);
  morningCutoffAnchor.setHours(isTodayWeekend ? 12 : 11, 30, 0, 0);
  const morningEndDate = new Date(
    Math.max(
      wakeToday.getTime() + 150 * 60_000,
      morningStartDate.getTime() + 150 * 60_000,
      actualWakeToday ? actualWakeToday.getTime() + 150 * 60_000 : 0,
      morningCutoffAnchor.getTime()
    )
  );

  const effectiveWakeAnchor =
    actualWakeToday ??
    (now.getTime() >= morningStartDate.getTime() && now.getTime() < wakeToday.getTime()
      ? morningStartDate
      : wakeToday);
  const lastWakeDate =
    effectiveWakeAnchor.getTime() <= now.getTime() ? effectiveWakeAnchor : addDays(wakeToday, -1);

  const thirtyMinAgo = now.getTime() - 30 * 60_000;
  const recent30MinMl = Math.round(
    todayLogs
      .filter((l) => !l.deletedAt && l.volumeMl > 0)
      .reduce(
        (sum, l) => sum + l.volumeMl * computeLogOverlapFraction(l, thirtyMinAgo, now.getTime(), true),
        0
      )
  );

  const loggedMorningDrink = todayLogs.some((l) => {
    if (l.deletedAt || l.volumeMl <= 0) return false;
    const endMs = new Date(l.timestamp).getTime();
    const startMs = l.intervalStartISO ? new Date(l.intervalStartISO).getTime() : NaN;
    if (Number.isFinite(startMs) && endMs > startMs + 60_000) {
      return computeLogOverlapFraction(l, morningStartDate.getTime(), morningEndDate.getTime(), true) > 0;
    }
    return endMs >= morningStartDate.getTime();
  });

  const inMorningBoostWindow =
    !isActivelySleeping &&
    now.getTime() >= morningStartDate.getTime() &&
    now.getTime() <= morningEndDate.getTime() &&
    !loggedMorningDrink &&
    todayIntakeMl < 350;

  if (todayIntakeMl >= totalGoalMl) {
    return {
      expectedNowMl: totalGoalMl,
      deltaMl: todayIntakeMl - totalGoalMl,
      status: 'goal-met',
      statusLabel: 'Daily hydration goal reached',
      absorptionWarning: recent30MinMl > 750,
      recent30MinMl,
      inMorningBoostWindow: false,
    };
  }

  // If user clearly opened app in the morning window without activating sleep timer (e.g. woke at 6:15 AM),
  // keep Morning Rehydration visible instead of suppressing it under scheduled sleep quiet hours.
  if (cutoff.isSleepingHours && !inMorningBoostWindow && !actualWakeToday) {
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

export function computeHydrationDayRhythm(
  todayLogs: HydrationLog[],
  totalGoalMl: number,
  cutoffTimeHHmm = '22:00'
): HydrationDayRhythm {
  const cutoffMin = hhmmToMinutes(cutoffTimeHHmm);
  const lateAfternoonMin = Math.max(15 * 60, cutoffMin - 180); // ~3h before cutoff (e.g., 4-7 PM taper)

  let morningRaw = 0;
  let daytimeRaw = 0;
  let eveningRaw = 0;

  for (const log of todayLogs) {
    if (log.deletedAt || log.volumeMl <= 0) continue;
    const endDate = new Date(log.timestamp);
    const endMs = endDate.getTime();
    if (!Number.isFinite(endMs)) continue;

    const startMs = log.intervalStartISO ? new Date(log.intervalStartISO).getTime() : NaN;
    if (Number.isFinite(startMs) && endMs > startMs + 60_000) {
      const dayStart = new Date(endDate);
      dayStart.setHours(0, 0, 0, 0);
      const noon = new Date(dayStart);
      noon.setHours(12, 0, 0, 0);
      const taper = new Date(dayStart.getTime() + lateAfternoonMin * 60_000);
      const dayEnd = new Date(dayStart);
      dayEnd.setDate(dayEnd.getDate() + 1);

      const mFrac = computeLogOverlapFraction(log, dayStart.getTime(), noon.getTime());
      const dFrac = computeLogOverlapFraction(log, noon.getTime(), taper.getTime());
      const eFrac = computeLogOverlapFraction(log, taper.getTime(), dayEnd.getTime());
      const fracSum = mFrac + dFrac + eFrac;

      if (fracSum > 0) {
        morningRaw += log.volumeMl * (mFrac / fracSum);
        daytimeRaw += log.volumeMl * (dFrac / fracSum);
        eveningRaw += log.volumeMl * (eFrac / fracSum);
        continue;
      }
    }

    const m = localMinutesOfDay(log.timestamp);
    if (m < 12 * 60) {
      morningRaw += log.volumeMl;
    } else if (m < lateAfternoonMin) {
      daytimeRaw += log.volumeMl;
    } else {
      eveningRaw += log.volumeMl;
    }
  }

  const morningMl = Math.round(morningRaw);
  const daytimeMl = Math.round(daytimeRaw);
  const eveningMl = Math.round(eveningRaw);
  const frontTotal = morningMl + daytimeMl;
  const totalLogged = frontTotal + eveningMl;
  const targetBeforeMidAfternoonPct = 65;
  const beforeMidAfternoonPct =
    totalGoalMl > 0 ? Math.min(100, Math.round((frontTotal / totalGoalMl) * 100)) : 0;

  let rhythmStatus: HydrationDayRhythm['rhythmStatus'] = 'getting-started';
  let rhythmTip = 'Start with 300–500 ml within 1h of waking and front-load ~65% before late afternoon.';

  if (totalLogged >= 400) {
    if (eveningMl > frontTotal && eveningMl >= totalGoalMl * 0.3) {
      rhythmStatus = 'backloaded';
      rhythmTip = 'Most intake happened late—shift an extra glass into morning hours to reduce nighttime wakeups.';
    } else {
      rhythmStatus = 'well-paced';
      rhythmTip = 'Kidney filtration peaks earlier in the day—steady morning & afternoon sips keep sleep undisturbed.';
    }
  }

  return {
    morningMl,
    daytimeMl,
    eveningMl,
    beforeMidAfternoonPct,
    targetBeforeMidAfternoonPct,
    rhythmStatus,
    rhythmTip,
  };
}

export function evaluateSleepHealth(
  sessions: SleepSession[],
  profile: UserProfile,
  now: Date = new Date()
): SleepEvaluation {
  const goal = getProfileSleepGoalMin(profile);
  const bedTime = goalBedTimeHHmm(profile);
  const today = toDateKey(now);
  const weekStart = toDateKey(addDays(now, -6));
  const yesterday = toDateKey(addDays(now, -1));
  const days = summarizeSleepByDay(sessions).filter((d) => d.dateKey <= today);
  // a day with only a nap so far says nothing about the night
  const week = days.filter((d) => d.dateKey >= weekStart && d.hasMainSleep);
  const last = week[0] && week[0].dateKey >= yesterday ? week[0] : null;
  const avg = week.length ? Math.round(week.reduce((s, d) => s + d.totalDurationMin, 0) / week.length) : 0;
  const shortfall = last ? Math.max(0, goal - last.totalDurationMin) : 0;
  const debt = week.length >= 3 ? Math.max(0, goal - avg) : 0;

  const bedIsos = week.map((d) => d.mainSession.bedTimeISO);
  const wakeIsos = week.map((d) => d.mainSession.wakeTimeISO);
  const bedDrift = week.length >= 3 ? computeCircularDispersion(bedIsos).stdDevMin : 0;
  const wakeDrift = week.length >= 3 ? computeCircularDispersion(wakeIsos).stdDevMin : 0;

  const tonight = `Go to bed at ${formatTimeShort(bedTime)} to get ${formatDuration(goal)} before ${formatTimeShort(profile.wakeTime)}.`;
  let verdict: SleepEvaluation['verdict'] = 'on-track';
  let headline = 'You are sleeping enough';
  const tips: string[] = [];
  if (!week.length) {
    verdict = 'insufficient-data';
    headline = days.length ? 'No nights logged this week' : 'No nights logged yet';
  } else if (debt >= 30) {
    verdict = 'needs-improvement';
    headline = `You average ${formatDuration(debt)} less than your goal`;
  } else if (shortfall >= 30) {
    verdict = 'needs-improvement';
    headline = `Last night was ${formatDuration(shortfall)} short`;
  } else if (week.length < 3) {
    headline = 'Good start. Log 3 nights to see your week';
  } else if (bedDrift >= 60) {
    verdict = 'needs-improvement';
    headline = 'Your bedtime changes a lot';
  }
  tips.push(tonight);
  if (bedDrift >= 60) tips.push('A steadier bedtime, even on days off, makes waking up easier.');

  return {
    verdict,
    headline,
    summary: tonight,
    lastNightShortfallMin: shortfall,
    belowMinimumMin: 0,
    avgDurationMin: avg,
    avgSleepDebtMin: debt,
    bedtimeSpreadMin: bedDrift * 2,
    wakeSpreadMin: wakeDrift * 2,
    targetHitRatePct: week.length ? Math.round((week.filter((d) => d.totalDurationMin >= goal - 30).length / week.length) * 100) : 0,
    regularityScore: Math.max(0, Math.round(100 - bedDrift * 0.5 - wakeDrift * 0.5)),
    latestWakeShiftMin: 0,
    avgWakeShiftMin: 0,
    wakeAlignmentStatus: 'on-target',
    recoveryNudgeMin: 0,
    recommendedBedTimeHHmm: bedTime,
    recommendations: tips,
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
      sleepGoalMin:
        daySleepSummary?.mainSession.goalDurationMinAtLog ?? learned.recommendedTargetMin,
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
