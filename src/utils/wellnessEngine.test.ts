import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOvertimeSeriesRange,
  computeSleepInterval,
  evaluateSleepHealth,
  isDaytimeNap,
  learnSleepSchedule,
  summarizeSleepByDay,
} from './wellnessEngine';
import {SleepSession, UserProfile} from '../types/wellness';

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

test('isDaytimeNap distinguishes midday naps from short overnight sleeps', () => {
  const napInterval = computeSleepInterval('12:00', '13:00', '2026-11-30');
  const napSession: SleepSession = {
    id: 'nap-1',
    ...napInterval,
    quality: 'rested',
    updatedAt: napInterval.wakeTimeISO,
  };
  assert.equal(isDaytimeNap(napSession), true);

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
