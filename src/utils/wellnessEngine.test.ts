import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOvertimeSeriesRange,
  computeBedtimeCutoffStatus,
  computeHydrationDayRhythm,
  computeHydrationPace,
  computeSleepCycleRecommendations,
  computeSleepInterval,
  evaluateSleepHealth,
  isDaytimeNap,
  learnSleepSchedule,
  summarizeSleepByDay,
} from './wellnessEngine';
import {HydrationLog, SleepSession, UserProfile} from '../types/wellness';
import {createTrailingDebouncer} from './debouncer';
import {CutoffNotifLedger, evaluateCutoffPreAlerts} from './cutoffNotifications';

const baseProfile: UserProfile = {
  sex: 'male',
  femaleModifier: 'none',
  weight: 75,
  weightUnit: 'kg',
  volumeUnit: 'ml',
  wakeTime: '07:00',
  bedTime: '23:15',
  sleepGoalHours: 7.5,
  preSleepCutoffMin: 60,
  baselineActivity: 'moderate',
  autoLinkWorkoutSweat: true,
  manualWaterGoalMl: null,
  streakGraceEnabled: true,
  location: null,
  autoWeatherEnabled: false,
  fallbackClimate: 'moderate',
  onboardingComplete: true,
  updatedAt: '2026-11-30T08:00:00.000Z',
};

test('computeSleepInterval handles same-day naps and overnight spans accurately', () => {
  const nap = computeSleepInterval('12:00', '13:00', '2026-11-30');
  assert.equal(nap.dateKey, '2026-11-30');
  assert.equal(nap.durationMin, 60);

  const shortNap = computeSleepInterval('14:10', '14:22', '2026-11-30');
  assert.equal(shortNap.durationMin, 12);

  const night = computeSleepInterval('23:30', '07:00', '2026-11-30');
  assert.equal(night.dateKey, '2026-11-30');
  assert.equal(night.durationMin, 450);
});

test('isDaytimeNap distinguishes midday/afternoon day sleeps from short overnight sleeps', () => {
  const napInterval = computeSleepInterval('12:00', '13:00', '2026-11-30');
  const napSession: SleepSession = {
    id: 'nap-1',
    ...napInterval,
    quality: 'rested',
    updatedAt: napInterval.wakeTimeISO,
  };
  assert.equal(isDaytimeNap(napSession), true);

  // Longer afternoon catch-up day sleep (5h, no notes) still classifies as day sleep
  const longDaySleep = computeSleepInterval('12:00', '17:00', '2026-11-30');
  assert.equal(
    isDaytimeNap({
      id: 'day-long',
      ...longDaySleep,
      quality: 'rested',
      updatedAt: longDaySleep.wakeTimeISO,
    }),
    true
  );

  const shortNightInterval = computeSleepInterval('02:00', '04:30', '2026-11-30');
  const shortNightSession: SleepSession = {
    id: 'night-short',
    ...shortNightInterval,
    quality: 'restless',
    updatedAt: shortNightInterval.wakeTimeISO,
  };
  assert.equal(isDaytimeNap(shortNightSession), false);
});

test('multi-session day sums nap and night sleep without skewing learned bedtime or shortfall', () => {
  const night1 = computeSleepInterval('23:30', '07:00', '2026-11-29'); // 450m
  const night2 = computeSleepInterval('23:30', '07:00', '2026-11-30'); // 450m
  const nap2 = computeSleepInterval('12:00', '13:00', '2026-11-30'); // 60m

  const sessions: SleepSession[] = [
    {id: 's1', ...night1, quality: 'rested', updatedAt: night1.wakeTimeISO},
    {id: 's2', ...night2, quality: 'rested', updatedAt: night2.wakeTimeISO},
    {id: 's3', ...nap2, quality: 'rested', notes: 'Daytime nap', updatedAt: nap2.wakeTimeISO},
  ];

  const summaries = summarizeSleepByDay(sessions);
  assert.equal(summaries.length, 2);
  assert.equal(summaries[0].dateKey, '2026-11-30');
  assert.equal(summaries[0].totalDurationMin, 510);
  assert.equal(summaries[0].napCount, 1);

  const learned = learnSleepSchedule(sessions, baseProfile);
  assert.equal(learned.hasEnoughData, true);
  assert.equal(learned.nightsCount, 2);
  assert.equal(learned.learnedBedTimeHHmm, '23:30');
  assert.equal(learned.learnedWakeTimeHHmm, '07:00');
  assert.equal(learned.avgDurationMin, 480);

  const evaluation = evaluateSleepHealth(sessions, baseProfile);
  assert.equal(evaluation.lastNightShortfallMin, 0);
  assert.equal(evaluation.verdict, 'on-track');

  const series = buildOvertimeSeriesRange(
    '2026-11-29',
    '2026-11-30',
    [],
    sessions,
    [],
    baseProfile,
    null
  );
  assert.equal(series.length, 2);
  assert.equal(series[0].sleepDurationMin, 450);
  assert.equal(series[1].sleepDurationMin, 510);
});

test('standalone daytime nap does not trigger false night shortfall warning', () => {
  const night1 = computeSleepInterval('23:30', '07:00', '2026-11-28');
  const night2 = computeSleepInterval('23:30', '07:00', '2026-11-29');
  const todayNap = computeSleepInterval('12:00', '13:00', '2026-11-30');

  const sessions: SleepSession[] = [
    {id: 'n1', ...night1, quality: 'rested', updatedAt: night1.wakeTimeISO},
    {id: 'n2', ...night2, quality: 'rested', updatedAt: night2.wakeTimeISO},
    {id: 'nap', ...todayNap, quality: 'rested', updatedAt: todayNap.wakeTimeISO},
  ];

  const evaluation = evaluateSleepHealth(sessions, baseProfile);
  assert.equal(evaluation.lastNightShortfallMin, 0);
  assert.equal(evaluation.verdict, 'on-track');
});

test('evaluateSleepHealth detects bedtime drift even when total duration meets target, and updates on edit', () => {
  const n1 = computeSleepInterval('23:15', '06:45', '2026-11-28'); // 7h30m
  const n2 = computeSleepInterval('23:30', '07:00', '2026-11-29'); // 7h30m
  const shiftedNight = computeSleepInterval('01:45', '09:15', '2026-11-30'); // 7h30m but ~2h15m later

  const sessionsWithDrift: SleepSession[] = [
    {id: '1', ...n1, quality: 'rested', updatedAt: n1.wakeTimeISO},
    {id: '2', ...n2, quality: 'rested', updatedAt: n2.wakeTimeISO},
    {id: '3', ...shiftedNight, quality: 'rested', updatedAt: shiftedNight.wakeTimeISO},
  ];

  const driftEval = evaluateSleepHealth(sessionsWithDrift, baseProfile);
  assert.equal(driftEval.verdict, 'needs-improvement');
  assert.equal(driftEval.bedtimeDriftDirection, 'later');
  assert.ok(driftEval.bedtimeSpreadMin >= 120);

  // Edit the shifted session back near usual bedtime -> verdict & drift recover cleanly
  const editedNight = computeSleepInterval('23:25', '06:55', '2026-11-30');
  const editedSessions: SleepSession[] = [
    ...sessionsWithDrift.slice(0, 2),
    {id: '3', ...editedNight, quality: 'rested', updatedAt: editedNight.wakeTimeISO},
  ];
  const recoveredEval = evaluateSleepHealth(editedSessions, baseProfile);
  assert.equal(recoveredEval.verdict, 'on-track');
  assert.equal(recoveredEval.bedtimeDriftDirection, 'steady');
});

test('short nights gently nudge recommended bedtime earlier and later day sleep closes the debt', () => {
  // Two short late nights (12:45 AM -> 7:00 AM = 6h15m, 75m debt/night)
  const s1 = computeSleepInterval('00:45', '07:00', '2026-11-29');
  const s2 = computeSleepInterval('00:45', '07:00', '2026-11-30');
  const shortSessions: SleepSession[] = [
    {id: 'short-1', ...s1, quality: 'fair', updatedAt: s1.wakeTimeISO},
    {id: 'short-2', ...s2, quality: 'fair', updatedAt: s2.wakeTimeISO},
  ];

  const debtEval = evaluateSleepHealth(shortSessions, baseProfile);
  assert.equal(debtEval.verdict, 'needs-improvement');
  assert.equal(debtEval.lastNightShortfallMin, 75);
  assert.ok((debtEval.recoveryNudgeMin ?? 0) >= 20 && (debtEval.recoveryNudgeMin ?? 0) <= 30);
  // Ideal 5-cycle bedtime for 07:00 is 23:16; with recovery nudge it pulls earlier (~22:51), not late to 00:45
  assert.equal(debtEval.recommendedBedTimeHHmm, '22:51');

  const cycles = computeSleepCycleRecommendations('07:00', debtEval.recoveryNudgeMin);
  assert.equal(cycles[0].isRecovery, true); // 6 Cycles promoted as Catch-Up option
  assert.equal(cycles[1].bedTimeHHmm, '22:51');

  const cutoff = computeBedtimeCutoffStatus(baseProfile, shortSessions, new Date(2026, 10, 30, 15, 0, 0));
  assert.equal(cutoff.effectiveBedTimeHHmm, '22:51');
  assert.equal(cutoff.cutoffTimeFormatted, '21:51');

  // Logging a 2h day sleep on Dec 1 closes recent debt & restores normal bedtime anchor
  const dayCatchUp = computeSleepInterval('13:00', '15:00', '2026-12-01');
  const withDaySleep: SleepSession[] = [
    ...shortSessions,
    {id: 'day-1', ...dayCatchUp, quality: 'rested', updatedAt: dayCatchUp.wakeTimeISO},
  ];
  const afterDayEval = evaluateSleepHealth(withDaySleep, baseProfile);
  assert.equal(afterDayEval.lastNightShortfallMin, 0);
  assert.ok(afterDayEval.avgDurationMin > debtEval.avgDurationMin);
});

test('morning rehydration window closes immediately after logging a drink past wake time', () => {
  const nowMorning = new Date(2026, 10, 30, 7, 15, 0); // 7:15 AM after 7:00 AM wake
  const beforeDrink = computeHydrationPace(
    baseProfile,
    [],
    [],
    2500,
    0,
    nowMorning,
    false
  );
  assert.equal(beforeDrink.inMorningBoostWindow, true);

  const morningDrink: HydrationLog = {
    id: 'h-morning',
    dateKey: '2026-11-30',
    timestamp: nowMorning.toISOString(),
    drinkTypeId: 'water',
    volumeMl: 300,
    note: 'Morning Boost',
    updatedAt: nowMorning.toISOString(),
  };
  const afterDrink = computeHydrationPace(
    baseProfile,
    [],
    [morningDrink],
    2500,
    300,
    nowMorning,
    false
  );
  assert.equal(afterDrink.inMorningBoostWindow, false);
});

test('createTrailingDebouncer coalesces rapid calls and supports synchronous flush and cancel', async () => {
  const flushed: number[] = [];
  const debouncer = createTrailingDebouncer<number>(40, (v) => flushed.push(v));

  debouncer.schedule(10);
  debouncer.schedule(20);
  debouncer.schedule(30);
  assert.equal(debouncer.hasPending(), true);
  assert.deepEqual(flushed, []);

  // Synchronous flush commits immediately without waiting for timer
  debouncer.flush();
  assert.equal(debouncer.hasPending(), false);
  assert.deepEqual(flushed, [30]);

  // Cancel drops queued updates cleanly
  debouncer.schedule(99);
  debouncer.cancel();
  assert.equal(debouncer.hasPending(), false);

  // Scheduled call fires once after delay with latest value
  debouncer.schedule(45);
  debouncer.schedule(55);
  await new Promise((r) => setTimeout(r, 70));
  assert.deepEqual(flushed, [30, 55]);
});

test('evaluateCutoffPreAlerts sends 30m and 5m warnings at most once and never triggers after cutoff starts', () => {
  const cutoffDate = new Date(2026, 11, 1, 22, 0, 0); // 10:00 PM
  let ledger: CutoffNotifLedger | null = null;

  // 29 min before cutoff -> fires pre30 once
  const pre30 = evaluateCutoffPreAlerts({
    cutoffEnabled: true,
    cutoffDate,
    cutoffTimeFormatted: '22:00',
    now: new Date(2026, 11, 1, 21, 31, 0),
    remainingMl: 350,
    volumeUnit: 'ml',
    ledger,
  });
  assert.ok(pre30);
  assert.equal(pre30.stage, 'pre30');
  assert.match(pre30.body, /350 ml left/);
  ledger = {cycleKey: pre30.cycleKey, stages: [pre30.stage]};

  // Reopening app 1 minute later at 21:32 -> suppressed
  const dupPre30 = evaluateCutoffPreAlerts({
    cutoffEnabled: true,
    cutoffDate,
    cutoffTimeFormatted: '22:00',
    now: new Date(2026, 11, 1, 21, 32, 0),
    remainingMl: 350,
    volumeUnit: 'ml',
    ledger,
  });
  assert.equal(dupPre30, null);

  // 4 min before cutoff -> fires pre5 once
  const pre5 = evaluateCutoffPreAlerts({
    cutoffEnabled: true,
    cutoffDate,
    cutoffTimeFormatted: '22:00',
    now: new Date(2026, 11, 1, 21, 56, 0),
    remainingMl: 0,
    volumeUnit: 'ml',
    ledger,
  });
  assert.ok(pre5);
  assert.equal(pre5.stage, 'pre5');
  assert.match(pre5.body, /Daily goal is complete/);
  ledger = {cycleKey: pre5.cycleKey, stages: [...ledger.stages, pre5.stage]};

  // Reopening app at 21:58 or 22:15 (after cutoff started) -> never triggers phone notification
  assert.equal(
    evaluateCutoffPreAlerts({
      cutoffEnabled: true,
      cutoffDate,
      cutoffTimeFormatted: '22:00',
      now: new Date(2026, 11, 1, 21, 58, 0),
      remainingMl: 0,
      volumeUnit: 'ml',
      ledger,
    }),
    null
  );
  assert.equal(
    evaluateCutoffPreAlerts({
      cutoffEnabled: true,
      cutoffDate,
      cutoffTimeFormatted: '22:00',
      now: new Date(2026, 11, 1, 22, 15, 0),
      remainingMl: 200,
      volumeUnit: 'ml',
      ledger,
    }),
    null
  );

  // Next day resets cleanly
  const nextDayCutoff = new Date(2026, 11, 2, 22, 0, 0);
  const nextDayPre30 = evaluateCutoffPreAlerts({
    cutoffEnabled: true,
    cutoffDate: nextDayCutoff,
    cutoffTimeFormatted: '22:00',
    now: new Date(2026, 11, 2, 21, 30, 0),
    remainingMl: 400,
    volumeUnit: 'ml',
    ledger,
  });
  assert.ok(nextDayPre30);
  assert.equal(nextDayPre30.stage, 'pre30');
});

test('early 6:15 AM wakeup shows Morning Rehydration window even when target wakeTime is 7:00 AM', () => {
  const earlyWakeNow = new Date(2026, 11, 3, 6, 15, 0); // 6:15 AM, profile.wakeTime = 07:00
  const earlyPace = computeHydrationPace(
    baseProfile,
    [],
    [],
    2500,
    0,
    earlyWakeNow,
    false
  );
  assert.equal(earlyPace.inMorningBoostWindow, true);
  assert.notEqual(earlyPace.status, 'sleeping');

  const morningDrink: HydrationLog = {
    id: 'h-early',
    dateKey: '2026-12-03',
    timestamp: earlyWakeNow.toISOString(),
    drinkTypeId: 'water',
    volumeMl: 300,
    updatedAt: earlyWakeNow.toISOString(),
  };
  const afterEarlyDrink = computeHydrationPace(
    baseProfile,
    [],
    [morningDrink],
    2500,
    300,
    earlyWakeNow,
    false
  );
  assert.equal(afterEarlyDrink.inMorningBoostWindow, false);
});

test('waking consistently later than goal flags sleep timing drift and keeps cutoff & cycle suggestions synchronized', () => {
  // User wants 07:00 AM wake target, but slept 01:00 -> 08:30 (+90m late) two nights in a row
  const late1 = computeSleepInterval('01:00', '08:30', '2026-12-01');
  const late2 = computeSleepInterval('01:00', '08:30', '2026-12-02');
  const sessions: SleepSession[] = [
    {id: 'l1', ...late1, quality: 'rested', updatedAt: late1.wakeTimeISO},
    {id: 'l2', ...late2, quality: 'rested', updatedAt: late2.wakeTimeISO},
  ];

  const evaluation = evaluateSleepHealth(sessions, baseProfile);
  assert.equal(evaluation.verdict, 'needs-improvement');
  assert.equal(evaluation.wakeAlignmentStatus, 'late');
  assert.equal(evaluation.avgWakeShiftMin, 90);
  assert.ok(evaluation.regularityScore < 85);

  // Cutoff and 5-cycle optimal suggestion stay unified at the gentle step-back target (~00:01) rather than diverging
  const cutoff = computeBedtimeCutoffStatus(baseProfile, sessions, new Date(2026, 11, 2, 15, 0, 0));
  const cycles = computeSleepCycleRecommendations(
    baseProfile.wakeTime,
    evaluation.recoveryNudgeMin ?? 0,
    cutoff.effectiveBedTimeHHmm
  );
  assert.equal(cycles[1].bedTimeHHmm, cutoff.effectiveBedTimeHHmm);
  assert.match(cycles[1].label, /Step-Back/i);
});

test('computeHydrationDayRhythm breaks down morning, daytime, and evening intake accurately', () => {
  const logs: HydrationLog[] = [
    {
      id: 'm1',
      dateKey: '2026-12-03',
      timestamp: new Date(2026, 11, 3, 7, 30, 0).toISOString(),
      drinkTypeId: 'water',
      volumeMl: 500,
      updatedAt: '',
    },
    {
      id: 'd1',
      dateKey: '2026-12-03',
      timestamp: new Date(2026, 11, 3, 14, 0, 0).toISOString(),
      drinkTypeId: 'water',
      volumeMl: 800,
      updatedAt: '',
    },
    {
      id: 'e1',
      dateKey: '2026-12-03',
      timestamp: new Date(2026, 11, 3, 20, 0, 0).toISOString(),
      drinkTypeId: 'tea',
      volumeMl: 200,
      updatedAt: '',
    },
  ];

  const rhythm = computeHydrationDayRhythm(logs, 2000, '22:00');
  assert.equal(rhythm.morningMl, 500);
  assert.equal(rhythm.daytimeMl, 800);
  assert.equal(rhythm.eveningMl, 200);
  assert.equal(rhythm.beforeMidAfternoonPct, 65);
  assert.equal(rhythm.rhythmStatus, 'well-paced');
});




