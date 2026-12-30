import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOvertimeSeriesRange,
  computeBedtimeCutoffStatus,
  computeHydrationDayRhythm,
  computeHydrationIntervalTimestamps,
  computeHydrationPace,
  computeSleepCycleRecommendations,
  computeSleepInterval,
  evaluateSleepHealth,
  inferSleepTimerStatus,
  isDaytimeNap,
  isWeekendOffDay,
  learnSleepSchedule,
  summarizeSleepByDay,
  sleepLogProblem,
} from './wellnessEngine';
import {HydrationLog, SleepSession, UserProfile} from '../types/wellness';
import {createTrailingDebouncer} from './debouncer';
import {CutoffNotifLedger, evaluateCutoffPreAlerts} from './cutoffNotifications';
import {
  evaluateWorkoutReminder,
  getNextWorkoutReminderLabel,
  WorkoutNotifLedger,
} from './workoutNotifications';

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
  const night1 = computeSleepInterval('23:30', '07:00', '2026-11-30'); // Mon 450m
  const night2 = computeSleepInterval('23:30', '07:00', '2026-12-01'); // Tue 450m
  const nap2 = computeSleepInterval('12:00', '13:00', '2026-12-01'); // Tue 60m nap

  const sessions: SleepSession[] = [
    {id: 's1', ...night1, quality: 'rested', updatedAt: night1.wakeTimeISO},
    {id: 's2', ...night2, quality: 'rested', updatedAt: night2.wakeTimeISO},
    {id: 's3', ...nap2, quality: 'rested', notes: 'Daytime nap', updatedAt: nap2.wakeTimeISO},
  ];

  const summaries = summarizeSleepByDay(sessions);
  assert.equal(summaries.length, 2);
  assert.equal(summaries[0].dateKey, '2026-12-01');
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
    '2026-11-30',
    '2026-12-01',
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

test('changing sleep goal today leaves previous logged nights unaffected while updating tonight guidance', () => {
  // User logged two nights under original goal: 7.5h (450m) & 07:00 AM wake
  const n1 = computeSleepInterval('23:30', '07:00', '2026-12-01');
  const n2 = computeSleepInterval('23:30', '07:00', '2026-12-02');
  const sessions: SleepSession[] = [
    {
      id: 's1',
      ...n1,
      quality: 'rested',
      goalDurationMinAtLog: 450,
      goalWakeTimeAtLog: '07:00',
      updatedAt: n1.wakeTimeISO,
    },
    {
      id: 's2',
      ...n2,
      quality: 'rested',
      goalDurationMinAtLog: 450,
      goalWakeTimeAtLog: '07:00',
      updatedAt: n2.wakeTimeISO,
    },
  ];

  // Today user raises goal to 9h (540m) and moves wake target earlier to 06:00 AM
  const updatedProfile: UserProfile = {
    ...baseProfile,
    wakeTime: '06:00',
    sleepGoalHours: 9,
  };

  const evalAfterGoalChange = evaluateSleepHealth(sessions, updatedProfile);
  assert.equal(evalAfterGoalChange.lastNightShortfallMin, 0);
  assert.equal(evalAfterGoalChange.avgSleepDebtMin, 0);
  assert.equal(evalAfterGoalChange.wakeAlignmentStatus, 'on-target');
  assert.equal(evalAfterGoalChange.targetHitRatePct, 100);
  assert.equal(evalAfterGoalChange.verdict, 'on-track');

  // Historical chart point retains the 450m goal active when those sessions were logged
  const series = buildOvertimeSeriesRange(
    '2026-12-01',
    '2026-12-03',
    [],
    sessions,
    [],
    updatedProfile,
    null
  );
  assert.equal(series[0].sleepGoalMin, 450);
  assert.equal(series[1].sleepGoalMin, 450);
  assert.equal(series[2].sleepGoalMin, 540);

  // Cycle recommendations & tonight cutoff reflect the new 9h / 06:00 wake target
  const cycles = computeSleepCycleRecommendations(
    updatedProfile.wakeTime,
    0,
    undefined,
    updatedProfile.sleepGoalHours
  );
  const recCycle = cycles.find((c) => c.recommended);
  assert.equal(recCycle?.cycles, 6);
  assert.equal(recCycle?.durationHours, 9);
  assert.equal(recCycle?.bedTimeHHmm, '20:46');
});

test('bottle interval hydration logs avoid false chug warnings and split evenly across day rhythm windows', () => {
  // 900 ml sipped randomly across 2.5 hours (09:00 -> 11:30), checked at 11:32
  const intervalStart = new Date(2026, 11, 3, 9, 0, 0).toISOString();
  const intervalEnd = new Date(2026, 11, 3, 11, 30, 0).toISOString();
  const nowCheck = new Date(2026, 11, 3, 11, 32, 0);

  const bottleIntervalLog: HydrationLog = {
    id: 'b-interval',
    dateKey: '2026-12-03',
    timestamp: intervalEnd,
    intervalStartISO: intervalStart,
    drinkTypeId: 'water',
    volumeMl: 900,
    note: 'Bottle check-in',
    updatedAt: intervalEnd,
  };

  const paceInterval = computeHydrationPace(
    baseProfile,
    [],
    [bottleIntervalLog],
    2500,
    900,
    nowCheck,
    false
  );
  assert.equal(paceInterval.absorptionWarning, false);
  // Only ~28m of the 150m span overlaps [11:02, 11:32], so recent30MinMl is ~168 ml
  assert.ok(paceInterval.recent30MinMl >= 150 && paceInterval.recent30MinMl <= 200);

  // Instant 900 ml point drink at 11:30 still triggers chug guardrail
  const pointLog: HydrationLog = {
    id: 'p-instant',
    dateKey: '2026-12-03',
    timestamp: intervalEnd,
    drinkTypeId: 'water',
    volumeMl: 900,
    updatedAt: intervalEnd,
  };
  const paceInstant = computeHydrationPace(
    baseProfile,
    [],
    [pointLog],
    2500,
    900,
    nowCheck,
    false
  );
  assert.equal(paceInstant.absorptionWarning, true);
  assert.equal(paceInstant.recent30MinMl, 900);

  // Interval crossing noon (10:00 -> 14:00, 800 ml) splits 400 ml morning + 400 ml midday
  const crossNoonLog: HydrationLog = {
    id: 'b-cross-noon',
    dateKey: '2026-12-03',
    timestamp: new Date(2026, 11, 3, 14, 0, 0).toISOString(),
    intervalStartISO: new Date(2026, 11, 3, 10, 0, 0).toISOString(),
    drinkTypeId: 'water',
    volumeMl: 800,
    updatedAt: '',
  };
  const splitRhythm = computeHydrationDayRhythm([crossNoonLog], 2000, '22:00');
  assert.equal(splitRhythm.morningMl, 400);
  assert.equal(splitRhythm.daytimeMl, 400);
  assert.equal(splitRhythm.eveningMl, 0);
});

test('computeHydrationIntervalTimestamps handles same-day, cross-midnight, and same-minute intervals without 24h wrap', () => {
  const sameDay = computeHydrationIntervalTimestamps('2026-12-10', '09:00', '11:30');
  assert.equal(sameDay.durationMin, 150);
  assert.ok(sameDay.startISO);
  assert.ok(new Date(sameDay.startISO).getTime() < new Date(sameDay.endISO).getTime());

  const crossMidnight = computeHydrationIntervalTimestamps('2026-12-10', '22:30', '01:00');
  assert.equal(crossMidnight.durationMin, 150);
  assert.ok(crossMidnight.startISO);
  const startLocal = new Date(crossMidnight.startISO);
  const endLocal = new Date(crossMidnight.endISO);
  assert.equal(startLocal.getDate(), 9);
  assert.equal(startLocal.getHours(), 22);
  assert.equal(endLocal.getDate(), 10);
  assert.equal(endLocal.getHours(), 1);

  const sameMinute = computeHydrationIntervalTimestamps('2026-12-10', '14:00', '14:00');
  assert.equal(sameMinute.startISO, undefined);
  assert.equal(sameMinute.durationMin, 0);
});

test('isWeekendOffDay defaults to Friday through Sunday and honors user customization', () => {
  assert.equal(isWeekendOffDay('2026-12-10', baseProfile), false); // Thursday
  assert.equal(isWeekendOffDay('2026-12-11', baseProfile), true);  // Friday
  assert.equal(isWeekendOffDay('2026-12-12', baseProfile), true);  // Saturday
  assert.equal(isWeekendOffDay('2026-12-13', baseProfile), true);  // Sunday
  assert.equal(isWeekendOffDay('2026-12-14', baseProfile), false); // Monday

  const disabledProfile: UserProfile = {...baseProfile, weekendRelaxedEnabled: false};
  assert.equal(isWeekendOffDay('2026-12-11', disabledProfile), false);

  const satSunOnly: UserProfile = {...baseProfile, weekendDays: [6, 0]};
  assert.equal(isWeekendOffDay('2026-12-11', satSunOnly), false);
  assert.equal(isWeekendOffDay('2026-12-12', satSunOnly), true);
});

test('waking late, sleeping extra, or missing goal on Fri–Sun carries zero penalty while weekdays remain strict', () => {
  // Mon–Thu steady work schedule (23:15 -> 07:00 = 7h45m)
  const mon = computeSleepInterval('23:15', '07:00', '2026-12-07');
  const tue = computeSleepInterval('23:15', '07:00', '2026-12-08');
  const wed = computeSleepInterval('23:15', '07:00', '2026-12-09');
  const thu = computeSleepInterval('23:15', '07:00', '2026-12-10');
  // Friday: stayed up till 01:30 AM, slept 9h (woke 10:30 AM — +3.5h late & extra sleep)
  const fri = computeSleepInterval('01:30', '10:30', '2026-12-11');
  // Saturday: stayed up till 02:00 AM, slept 6h (woke 08:00 AM — missed 7.5h goal & +1h late)
  const sat = computeSleepInterval('02:00', '08:00', '2026-12-12');

  const weekWithWeekendLogs: SleepSession[] = [
    {id: 'mon', ...mon, quality: 'rested', updatedAt: mon.wakeTimeISO},
    {id: 'tue', ...tue, quality: 'rested', updatedAt: tue.wakeTimeISO},
    {id: 'wed', ...wed, quality: 'rested', updatedAt: wed.wakeTimeISO},
    {id: 'thu', ...thu, quality: 'rested', updatedAt: thu.wakeTimeISO},
    {id: 'fri', ...fri, quality: 'rested', updatedAt: fri.wakeTimeISO},
    {id: 'sat', ...sat, quality: 'fair', updatedAt: sat.wakeTimeISO},
  ];

  const evalRes = evaluateSleepHealth(weekWithWeekendLogs, baseProfile);
  assert.equal(evalRes.verdict, 'on-track');
  assert.equal(evalRes.lastNightShortfallMin, 0);
  assert.equal(evalRes.wakeAlignmentStatus, 'on-target');
  assert.equal(evalRes.regularityScore, 100);
  assert.equal(evalRes.targetHitRatePct, 100);
  assert.equal(evalRes.latestIsWeekendOffDay, true);
  assert.equal(evalRes.weekendRestCount, 2);

  // Learned weekday schedule stays protected at ~23:15 -> 07:00 despite Fri/Sat sleeping in
  const learned = learnSleepSchedule(weekWithWeekendLogs, baseProfile);
  assert.equal(learned.learnedWakeTimeHHmm, '07:00');
  assert.equal(learned.learnedBedTimeHHmm, '23:15');

  // If weekend protection is turned OFF, those same Fri/Sat nights flag late wake & drift
  const strictEval = evaluateSleepHealth(weekWithWeekendLogs, {
    ...baseProfile,
    weekendRelaxedEnabled: false,
  });
  assert.equal(strictEval.verdict, 'needs-improvement');

  // A genuine weekday (Monday) late wake still triggers honest feedback
  const lateMonday = computeSleepInterval('01:30', '09:00', '2026-12-14');
  const lateWeekdayEval = evaluateSleepHealth(
    [
      ...weekWithWeekendLogs,
      {id: 'mon-late', ...lateMonday, quality: 'fair', updatedAt: lateMonday.wakeTimeISO},
    ],
    baseProfile
  );
  assert.equal(lateWeekdayEval.verdict, 'needs-improvement');
});

test('weekend-only sleep logs and late weekend mornings avoid shortfalls and keep morning hydration boost', () => {
  const fri = computeSleepInterval('01:00', '10:30', '2026-12-11'); // 9h30m Friday
  const sun = computeSleepInterval('02:30', '08:30', '2026-12-13'); // 6h Sunday
  const evalWeekendOnly = evaluateSleepHealth(
    [
      {id: 'f1', ...fri, quality: 'rested', updatedAt: fri.wakeTimeISO},
      {id: 'su1', ...sun, quality: 'fair', updatedAt: sun.wakeTimeISO},
    ],
    baseProfile
  );
  assert.equal(evalWeekendOnly.verdict, 'on-track');
  assert.equal(evalWeekendOnly.lastNightShortfallMin, 0);
  assert.equal(evalWeekendOnly.regularityScore, 100);
  assert.equal(evalWeekendOnly.latestIsWeekendOffDay, true);

  // Opening app at 11:15 AM on Saturday after waking at 11:00 AM keeps Morning Rehydration active & on-track
  const satLateWake = computeSleepInterval('02:00', '11:00', '2026-12-12');
  const paceSat = computeHydrationPace(
    baseProfile,
    [{id: 'sat-wake', ...satLateWake, quality: 'rested', updatedAt: satLateWake.wakeTimeISO}],
    [],
    2500,
    0,
    new Date(2026, 11, 12, 11, 15, 0),
    false
  );
  assert.equal(paceSat.inMorningBoostWindow, true);
  assert.equal(paceSat.status, 'on-track');

  // Even waking at 2:15 PM on Sunday still opens the Morning Rehydration window without penalizing
  const sunVeryLateWake = computeSleepInterval('04:00', '14:15', '2026-12-13');
  const paceSun = computeHydrationPace(
    baseProfile,
    [{id: 'sun-wake', ...sunVeryLateWake, quality: 'rested', updatedAt: sunVeryLateWake.wakeTimeISO}],
    [],
    2500,
    0,
    new Date(2026, 11, 13, 14, 30, 0),
    false
  );
  assert.equal(paceSun.inMorningBoostWindow, true);
  assert.equal(paceSun.status, 'on-track');
});

test('waking 10m before or after wake goal counts as on-target with 100% wake goal hit rate', () => {
  const mon = computeSleepInterval('23:16', '06:50', '2026-12-07'); // -10m early wake
  const tue = computeSleepInterval('23:16', '07:10', '2026-12-08'); // +10m late wake
  const wed = computeSleepInterval('23:16', '07:00', '2026-12-09'); // exact wake goal
  const sessions: SleepSession[] = [
    {id: 'm1', ...mon, quality: 'rested', updatedAt: mon.wakeTimeISO},
    {id: 't1', ...tue, quality: 'rested', updatedAt: tue.wakeTimeISO},
    {id: 'w1', ...wed, quality: 'rested', updatedAt: wed.wakeTimeISO},
  ];
  const res = evaluateSleepHealth(sessions, baseProfile);
  assert.equal(res.verdict, 'on-track');
  assert.equal(res.wakeAlignmentStatus, 'on-target');
  assert.equal(res.wakeGoalHitRatePct, 100);
  assert.equal(res.wakeGoalHitCount, 3);
  assert.equal(res.accountableNightsCount, 3);
  assert.ok(res.lastNightShortfallMin < 30);
  assert.ok(res.regularityScore >= 95, `Expected >=95 regularity, got ${res.regularityScore}`);
});

test('inferSleepTimerStatus detects forgotten wake-up taps and protects weekend sleep-ins', () => {
  // Normal morning wakeup at 7:05 AM after 11:15 PM bedtime
  const monBedISO = new Date(2026, 11, 7, 23, 15, 0).toISOString();
  const normalCheck = inferSleepTimerStatus(monBedISO, baseProfile, new Date(2026, 11, 8, 7, 5, 0));
  assert.equal(normalCheck.likelyForgotToStop, false);
  assert.equal(normalCheck.suggestedWakeHHmm, '07:05');

  // Forgot to tap until 10:00 AM Tuesday (>90m past 7:00 AM workday goal)
  const forgotMorningCheck = inferSleepTimerStatus(
    monBedISO,
    baseProfile,
    new Date(2026, 11, 8, 10, 0, 0)
  );
  assert.equal(forgotMorningCheck.likelyForgotToStop, true);
  assert.equal(forgotMorningCheck.reason, 'past-workday-wake');
  assert.equal(forgotMorningCheck.suggestedWakeDateKey, '2026-12-08');
  assert.equal(forgotMorningCheck.suggestedWakeHHmm, '07:00');
  assert.equal(forgotMorningCheck.suggestedDurationMin, 465); // 7h 45m

  // Saturday weekend sleep-in: 1:00 AM -> 10:00 AM (9h < 11h) stays normal
  const satBedISO = new Date(2026, 11, 12, 1, 0, 0).toISOString();
  const weekendSleepIn = inferSleepTimerStatus(satBedISO, baseProfile, new Date(2026, 11, 12, 10, 0, 0));
  assert.equal(weekendSleepIn.likelyForgotToStop, false);

  // Daytime nap at 2:00 PM forgotten until 9:00 PM -> suggests 90m nap ending 3:30 PM
  const napBedISO = new Date(2026, 11, 8, 14, 0, 0).toISOString();
  const forgottenNap = inferSleepTimerStatus(napBedISO, baseProfile, new Date(2026, 11, 8, 21, 0, 0));
  assert.equal(forgottenNap.likelyForgotToStop, true);
  assert.equal(forgottenNap.reason, 'forgotten-nap');
  assert.equal(forgottenNap.suggestedWakeHHmm, '15:30');
  assert.equal(forgottenNap.suggestedDurationMin, 90);
});

test('single weekday night meeting 6h (4-cycle) minimum does not trigger false shortfall alert', () => {
  const fiveAmProfile: UserProfile = {
    ...baseProfile,
    wakeTime: '05:00',
    sleepGoalHours: 7.5,
  };
  // Slept 22:14 -> 05:00 = 6h 46m (406m): 44m below 7h30m optimal, but 46m above 6h minimum
  const dec14 = computeSleepInterval('22:14', '05:00', '2026-12-14');
  const metMinimumSessions: SleepSession[] = [
    {
      id: 'dec14',
      ...dec14,
      quality: 'rested',
      goalDurationMinAtLog: 450,
      goalWakeTimeAtLog: '05:00',
      updatedAt: dec14.wakeTimeISO,
    },
  ];
  const minEval = evaluateSleepHealth(metMinimumSessions, fiveAmProfile);
  assert.equal(minEval.belowMinimumMin, 0);
  assert.equal(minEval.lastNightShortfallMin, 44);
  assert.equal(minEval.wakeAlignmentStatus, 'on-target');
  assert.equal(minEval.verdict, 'on-track');
  assert.equal(minEval.headline.includes('less'), false);

  // Slept 23:45 -> 05:00 = 5h 15m (315m): 45m under 6h minimum -> flags shortfall warning
  const shortDec14 = computeSleepInterval('23:45', '05:00', '2026-12-14');
  const underMinEval = evaluateSleepHealth(
    [
      {
        id: 'dec14-short',
        ...shortDec14,
        quality: 'fair',
        goalDurationMinAtLog: 450,
        goalWakeTimeAtLog: '05:00',
        updatedAt: shortDec14.wakeTimeISO,
      },
    ],
    fiveAmProfile
  );
  assert.equal(underMinEval.belowMinimumMin, 45);
  assert.equal(underMinEval.verdict, 'needs-improvement');
});

test('cutoff pre-alerts show actual remaining minutes and never fire after cutoff passes', () => {
  const cutoffDate = new Date(2026, 11, 14, 20, 30, 0);

  // 29 min before cutoff -> uses actual 29 min, not hardcoded 30 min
  const pre29 = evaluateCutoffPreAlerts({
    cutoffEnabled: true,
    cutoffDate,
    cutoffTimeFormatted: '20:30',
    now: new Date(2026, 11, 14, 20, 1, 0),
    remainingMl: 300,
    volumeUnit: 'ml',
    ledger: null,
  });
  assert.ok(pre29);
  assert.equal(pre29.stage, 'pre30');
  assert.equal(pre29.title.includes('29 min'), true);

  // 4 min before cutoff -> uses actual 4 min, not hardcoded 5 min
  const pre4 = evaluateCutoffPreAlerts({
    cutoffEnabled: true,
    cutoffDate,
    cutoffTimeFormatted: '20:30',
    now: new Date(2026, 11, 14, 20, 26, 0),
    remainingMl: 150,
    volumeUnit: 'ml',
    ledger: null,
  });
  assert.ok(pre4);
  assert.equal(pre4.stage, 'pre5');
  assert.equal(pre4.title.includes('4 min'), true);

  // Past cutoff (e.g., delayed phone unlock at 21:40 for 20:30 cutoff) -> dropped
  const pastCutoff = evaluateCutoffPreAlerts({
    cutoffEnabled: true,
    cutoffDate,
    cutoffTimeFormatted: '20:30',
    now: new Date(2026, 11, 14, 21, 40, 0),
    remainingMl: 150,
    volumeUnit: 'ml',
    ledger: null,
  });
  assert.equal(pastCutoff, null);
});

test('workout reminders support 1x/2x slots, deduplicate, skip stale/quiet hours, and auto-stop after logging', () => {
  const firstWindow = new Date(2026, 11, 14, 17, 10, 0);
  const firstTrigger = evaluateWorkoutReminder({
    enabled: true,
    frequency: 'once',
    primaryTimeHHmm: '17:00',
    secondTimeHHmm: '19:30',
    workedOutToday: false,
    isQuietHours: false,
    now: firstWindow,
    ledger: null,
  });
  assert.ok(firstTrigger);
  assert.equal(firstTrigger.slot, 'first');

  const ledgerAfterFirst: WorkoutNotifLedger = {
    dateKey: firstTrigger.dateKey,
    slots: ['first'],
  };

  // Deduplicated within same day
  assert.equal(
    evaluateWorkoutReminder({
      enabled: true,
      frequency: 'once',
      primaryTimeHHmm: '17:00',
      secondTimeHHmm: '19:30',
      workedOutToday: false,
      now: firstWindow,
      ledger: ledgerAfterFirst,
    }),
    null
  );

  // Second slot only fires when frequency is 'twice'
  const secondWindow = new Date(2026, 11, 14, 19, 40, 0);
  assert.equal(
    evaluateWorkoutReminder({
      enabled: true,
      frequency: 'once',
      primaryTimeHHmm: '17:00',
      secondTimeHHmm: '19:30',
      workedOutToday: false,
      now: secondWindow,
      ledger: ledgerAfterFirst,
    }),
    null
  );
  const secondTrigger = evaluateWorkoutReminder({
    enabled: true,
    frequency: 'twice',
    primaryTimeHHmm: '17:00',
    secondTimeHHmm: '19:30',
    workedOutToday: false,
    now: secondWindow,
    ledger: ledgerAfterFirst,
  });
  assert.ok(secondTrigger);
  assert.equal(secondTrigger.slot, 'second');

  // Auto-stops completely once a workout is logged today
  assert.equal(
    evaluateWorkoutReminder({
      enabled: true,
      frequency: 'twice',
      primaryTimeHHmm: '17:00',
      secondTimeHHmm: '19:30',
      workedOutToday: true,
      now: firstWindow,
      ledger: null,
    }),
    null
  );
  assert.equal(
    getNextWorkoutReminderLabel({
      enabled: true,
      frequency: 'twice',
      primaryTimeHHmm: '17:00',
      secondTimeHHmm: '19:30',
      workedOutToday: true,
      now: firstWindow,
    }).includes('Done for today'),
    true
  );

  // Skips stale alert (> 30m past slot) and quiet hours
  assert.equal(
    evaluateWorkoutReminder({
      enabled: true,
      frequency: 'once',
      primaryTimeHHmm: '17:00',
      workedOutToday: false,
      now: new Date(2026, 11, 14, 18, 0, 0),
      ledger: null,
    }),
    null
  );
  assert.equal(
    evaluateWorkoutReminder({
      enabled: true,
      frequency: 'once',
      primaryTimeHHmm: '17:00',
      workedOutToday: false,
      isQuietHours: true,
      now: firstWindow,
      ledger: null,
    }),
    null
  );
});

test('default ±30m wake goal tolerance counts ±30m as on target and honors custom tolerance changes', () => {
  const mon = computeSleepInterval('22:45', '06:30', '2026-12-07'); // -30m early vs 07:00
  const tue = computeSleepInterval('23:45', '07:30', '2026-12-08'); // +30m late vs 07:00
  const sessions: SleepSession[] = [
    {id: 'wt1', ...mon, quality: 'rested', goalWakeTimeAtLog: '07:00', updatedAt: mon.wakeTimeISO},
    {id: 'wt2', ...tue, quality: 'rested', goalWakeTimeAtLog: '07:00', updatedAt: tue.wakeTimeISO},
  ];

  // Default tolerance (30m)
  const defaultEval = evaluateSleepHealth(sessions, baseProfile);
  assert.equal(defaultEval.wakeGoalToleranceMin, 30);
  assert.equal(defaultEval.wakeAlignmentStatus, 'on-target');
  assert.equal(defaultEval.wakeGoalHitRatePct, 100);
  assert.equal(defaultEval.wakeGoalHitCount, 2);

  // Tightened to 15m -> both ±30m mornings miss the window
  const tightEval = evaluateSleepHealth(sessions, {...baseProfile, wakeGoalToleranceMin: 15});
  assert.equal(tightEval.wakeGoalToleranceMin, 15);
  assert.equal(tightEval.wakeGoalHitRatePct, 0);
  assert.equal(tightEval.wakeGoalHitCount, 0);

  // Expanded to 45m -> waking +40m late stays on-target with 100% hit rate
  const late40 = computeSleepInterval('23:55', '07:40', '2026-12-09');
  const widenedEval = evaluateSleepHealth(
    [{id: 'wt3', ...late40, quality: 'rested', goalWakeTimeAtLog: '07:00', updatedAt: late40.wakeTimeISO}],
    {...baseProfile, wakeGoalToleranceMin: 45}
  );
  assert.equal(widenedEval.wakeGoalToleranceMin, 45);
  assert.equal(widenedEval.wakeAlignmentStatus, 'on-target');
  assert.equal(widenedEval.wakeGoalHitRatePct, 100);
});


test('default ±30m wake goal tolerance counts ±30m as on target and honors custom tolerance changes', () => {
  const mon = computeSleepInterval('22:45', '06:30', '2026-12-07'); // -30m early vs 07:00
  const tue = computeSleepInterval('23:45', '07:30', '2026-12-08'); // +30m late vs 07:00
  const sessions: SleepSession[] = [
    {id: 'wt1', ...mon, quality: 'rested', goalWakeTimeAtLog: '07:00', updatedAt: mon.wakeTimeISO},
    {id: 'wt2', ...tue, quality: 'rested', goalWakeTimeAtLog: '07:00', updatedAt: tue.wakeTimeISO},
  ];

  // Default tolerance (30m)
  const defaultEval = evaluateSleepHealth(sessions, baseProfile);
  assert.equal(defaultEval.wakeGoalToleranceMin, 30);
  assert.equal(defaultEval.wakeAlignmentStatus, 'on-target');
  assert.equal(defaultEval.wakeGoalHitRatePct, 100);
  assert.equal(defaultEval.wakeGoalHitCount, 2);

  // Tightened to 15m -> both ±30m mornings miss the window
  const tightEval = evaluateSleepHealth(sessions, {...baseProfile, wakeGoalToleranceMin: 15});
  assert.equal(tightEval.wakeGoalToleranceMin, 15);
  assert.equal(tightEval.wakeGoalHitRatePct, 0);
  assert.equal(tightEval.wakeGoalHitCount, 0);

  // Expanded to 45m -> waking +40m late stays on-target with 100% hit rate
  const late40 = computeSleepInterval('23:55', '07:40', '2026-12-09');
  const widenedEval = evaluateSleepHealth(
    [{id: 'wt3', ...late40, quality: 'rested', goalWakeTimeAtLog: '07:00', updatedAt: late40.wakeTimeISO}],
    {...baseProfile, wakeGoalToleranceMin: 45}
  );
  assert.equal(widenedEval.wakeGoalToleranceMin, 45);
  assert.equal(widenedEval.wakeAlignmentStatus, 'on-target');
  assert.equal(widenedEval.wakeGoalHitRatePct, 100);
});


test('old nights do not move tonight, and impossible sleep logs are refused', () => {
  const p = {weight: 74, weightUnit: 'kg', sex: 'male', wakeTime: '07:00', preSleepCutoffMin: 60, sleepGoalHours: 7.5, weekendDays: [5, 6]} as unknown as UserProfile;
  const night = (key: string, bed: string, wake: string) => ({id: key + bed, quality: 'rested', updatedAt: '', ...computeSleepInterval(bed, wake, key)}) as SleepSession;
  const short = [night('2026-12-08', '02:00', '07:00'), night('2026-12-09', '02:00', '07:00')];
  const late = evaluateSleepHealth(short, p, new Date(2026, 11, 30, 10));
  assert.equal(late.recoveryNudgeMin, 0);
  assert.match(late.headline, /No night logged for 21 days/);
  assert.ok((evaluateSleepHealth(short, p, new Date(2026, 11, 9, 10)).recoveryNudgeMin ?? 0) > 0);
  const now = new Date(2026, 11, 30, 10);
  assert.match(sleepLogProblem(night('2026-12-30', '07:00', '07:00'), [], now)!, /16 hours/);
  assert.match(sleepLogProblem(night('2026-12-30', '23:00', '14:00'), [], now)!, /happened/);
  assert.match(sleepLogProblem(night('2026-12-30', '23:30', '07:00'), [night('2026-12-30', '23:00', '07:00')], now)!, /already/);
  assert.equal(sleepLogProblem(night('2026-12-30', '08:00', '09:00'), [night('2026-12-30', '23:00', '07:00')], now), null);
});
