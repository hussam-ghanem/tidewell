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
  checkSleepLog,
  goalBedTimeHHmm,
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


const night = (key: string, bed: string, wake: string) =>
  ({id: key + bed, quality: 'rested', updatedAt: '', ...computeSleepInterval(bed, wake, key)}) as SleepSession;

test('late wake-ups on a weekend still open the morning water window', () => {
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

test('bedtime is wake time minus goal minus 14 minutes and never shifts with history', () => {
  const p = {...baseProfile, wakeTime: '07:00', sleepGoalHours: 8};
  assert.equal(goalBedTimeHHmm(p), '22:46');
  const late = ['08', '09', '10'].map((d) => night(`2026-12-${d}`, '03:00', '08:00'));
  const now = new Date(2026, 11, 10, 20, 0);
  assert.equal(evaluateSleepHealth(late, p, now).recommendedBedTimeHHmm, '22:46');
  assert.equal(computeBedtimeCutoffStatus(p, late, now).effectiveBedTimeHHmm, '22:46');
});

test('a day adds up night and nap; advice ignores old nights', () => {
  const list = [night('2026-12-10', '23:00', '06:00'), night('2026-12-10', '14:00', '15:00')];
  assert.equal(summarizeSleepByDay(list)[0].totalDurationMin, 480);
  const now = new Date(2026, 11, 10, 20, 0);
  assert.equal(evaluateSleepHealth(list, {...baseProfile, sleepGoalHours: 8}, now).lastNightShortfallMin, 0);
  const later = evaluateSleepHealth(list, baseProfile, new Date(2026, 11, 30, 12, 0));
  assert.equal(later.verdict, 'insufficient-data');
  assert.equal(later.lastNightShortfallMin, 0);
  // a nap alone today is not a short night
  assert.equal(evaluateSleepHealth([night('2026-12-10', '14:00', '15:00')], baseProfile, now).verdict, 'insufficient-data');
});

test('short weeks are reported honestly', () => {
  const list = ['08', '09', '10'].map((d) => night(`2026-12-${d}`, '01:00', '06:00'));
  const r = evaluateSleepHealth(list, {...baseProfile, sleepGoalHours: 7.5}, new Date(2026, 11, 10, 20, 0));
  assert.equal(r.verdict, 'needs-improvement');
  assert.equal(r.avgSleepDebtMin, 150);
});

test('a forgotten timer is noticed and suggests the wake-up time', () => {
  const bed = new Date(2026, 11, 10, 23, 0).toISOString();
  assert.equal(inferSleepTimerStatus(bed, baseProfile, new Date(2026, 11, 11, 8, 0)).likelyForgotToStop, false);
  const forgot = inferSleepTimerStatus(bed, baseProfile, new Date(2026, 11, 11, 13, 0));
  assert.equal(forgot.likelyForgotToStop, true);
  assert.equal(forgot.suggestedWakeHHmm, baseProfile.wakeTime);
});

test('impossible logs are blocked, unusually long ones only need a yes', () => {
  const now = new Date(2026, 11, 10, 18, 0);
  assert.match(checkSleepLog(night('2026-12-10', '23:00', '19:00'), [], now).block!, /happened/);
  assert.match(checkSleepLog(night('2026-12-10', '23:30', '07:00'), [night('2026-12-10', '23:00', '07:00')], now).block!, /already/);
  const long = checkSleepLog(night('2026-12-10', '18:00', '12:00'), [], now);
  assert.equal(long.block, undefined);
  assert.match(long.confirm!, /18h/);
  assert.deepEqual(checkSleepLog(night('2026-12-10', '23:00', '07:00'), [], now), {});
});
