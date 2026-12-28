import type {ExerciseItem, TrainingState} from '../training/types';

export type BiologicalSex = 'male' | 'female';
export type FemaleModifier = 'none' | 'pregnant' | 'nursing';
export type WeightUnit = 'kg' | 'lbs';
export type VolumeUnit = 'ml' | 'oz';
export type HeatTier = 'cool' | 'moderate' | 'warm' | 'hot';
export type ActivityBaseline = 'sedentary' | 'moderate' | 'active';
export type ThemeMode = 'light' | 'dark';

export type DrinkIconKey =
  | 'droplet'
  | 'sparkles'
  | 'coffee'
  | 'tea'
  | 'milk'
  | 'zap'
  | 'citrus'
  | 'cup'
  | 'wine';

export interface SavedLocation {
  name: string;
  country: string;
  admin1?: string;
  latitude: number;
  longitude: number;
}

export interface WeatherHourPoint {
  hour: number;
  tempC: number;
  apparentTempC: number;
}

export interface WeatherCache {
  fetchedAt: string;
  dateKey: string;
  locationName: string;
  country: string;
  currentTempC: number;
  apparentTempC: number;
  peakTempC: number;
  minTempC: number;
  weatherCode: number;
  heatTier: HeatTier;
  dynamicHeatBoostMl: number;
  hourlyCurve: WeatherHourPoint[];
  transitionNote: string;
}

export interface UserProfile {
  sex: BiologicalSex;
  femaleModifier: FemaleModifier;
  weight: number;
  weightUnit: WeightUnit;
  volumeUnit: VolumeUnit;
  wakeTime: string; // Target wake-up HH:mm
  bedTime: string; // Fallback or cycle-selected bedtime HH:mm
  sleepGoalHours: number; // Auto-guided from cycles or learned
  preSleepCutoffMin: number;
  wakeGoalToleranceMin?: number; // Acceptable ±minutes around wake goal (default 30)
  weekendRelaxedEnabled?: boolean; // Allow late wake / missed goal / extra sleep on off-days
  weekendDays?: number[]; // JS getDay() indices (default [5, 6, 0] = Fri, Sat, Sun)
  baselineActivity: ActivityBaseline;
  autoLinkWorkoutSweat: boolean;
  manualWaterGoalMl: number | null;
  streakGraceEnabled: boolean;
  location: SavedLocation | null;
  autoWeatherEnabled: boolean;
  fallbackClimate: HeatTier;
  onboardingComplete: boolean;
  updatedAt: string;
}

export interface DrinkType {
  id: string;
  name: string;
  colorHex: string;
  iconKey: DrinkIconKey;
  defaultVolumeMl: number;
  archived: boolean;
  updatedAt: string;
}

export interface CupPreset {
  id: string;
  label: string;
  volumeMl: number;
  drinkTypeId: string;
  iconKey?: DrinkIconKey;
  colorHex?: string;
  pinnedToWidget: boolean;
  isDefault?: boolean;
  updatedAt: string;
}

export interface HydrationLog {
  id: string;
  dateKey: string; // YYYY-MM-DD
  timestamp: string; // ISO (single sip time, or interval end time)
  intervalStartISO?: string; // Optional ISO start time for interval/bottle check-ins
  drinkTypeId: string;
  volumeMl: number;
  note?: string;
  updatedAt: string;
  deletedAt?: string;
}

export type SleepQuality = 'rested' | 'fair' | 'restless';

export interface SleepSession {
  id: string;
  dateKey: string; // Wake-up YYYY-MM-DD
  bedTimeISO: string;
  wakeTimeISO: string;
  durationMin: number;
  quality: SleepQuality;
  notes?: string;
  goalDurationMinAtLog?: number; // Active sleep duration goal (min) when logged
  goalWakeTimeAtLog?: string; // Active wake-up goal (HH:mm) when logged
  updatedAt: string;
  deletedAt?: string;
}

export type WorkoutCategory =
  | 'workout'
  | 'gym'
  | 'running'
  | 'walking'
  | 'cycling'
  | 'sports'
  | 'home';

export interface WorkoutSession {
  id: string;
  dateKey: string; // YYYY-MM-DD
  timestamp: string; // ISO
  category: WorkoutCategory;
  durationMin?: number;
  notes?: string;
  addHydrationBoost: boolean;
  sweatBoostMl: number;
  // set only for workouts done with the guided player
  title?: string;
  items?: ExerciseItem[];
  planned?: boolean;
  focus?: string;
  muscles?: string[];
  hard?: boolean;
  updatedAt: string;
  deletedAt?: string;
}

export type NotificationSoundId =
  | 'water-drop'
  | 'crystal-bell'
  | 'bright-chime'
  | 'loud-alarm'
  | 'gentle-gong'
  | 'custom';

export interface ReminderSettings {
  enabled: boolean;
  mode: 'smart-deficit' | 'fixed-interval';
  intervalMin: number;
  soonerWhenHot?: boolean;
  respectSleepHours: boolean;
  cutoffAlertEnabled: boolean;
  soundEnabled: boolean;
  soundId: NotificationSoundId;
  soundVolume: number; // 0.2 to 1.0
  customSoundDataUrl: string | null;
  customSoundName: string | null;
  browserNotificationsEnabled: boolean;
  lastReminderSentAt: string | null;
  pausedUntilISO: string | null;
  cutoffDismissedDateKey: string | null;
  cutoffSnoozedUntilISO: string | null;
  workoutReminderEnabled?: boolean;
  workoutReminderFrequency?: 'once' | 'twice';
  workoutReminderTime?: string; // HH:mm primary workout reminder
  workoutReminderSecondTime?: string; // HH:mm optional second backup nudge
  updatedAt: string;
}

export interface WellnessSnapshot {
  schemaVersion: number;
  theme: ThemeMode;
  profile: UserProfile;
  drinks: DrinkType[];
  cups: CupPreset[];
  hydrationLogs: HydrationLog[];
  sleepSessions: SleepSession[];
  activeSleepStartISO: string | null;
  workouts: WorkoutSession[];
  reminders: ReminderSettings;
  weatherCache: WeatherCache | null;
  training?: TrainingState;
  lastLocalSaveAt: string;
}

export interface SyncMetadata {
  provider: 'local-only' | 'custom-later';
  pendingChangesCount: number;
  lastLocalSaveAt: string;
  syncReady: boolean;
}

export interface StorageSyncAdapter {
  loadSnapshot: () => WellnessSnapshot;
  saveSnapshot: (snapshot: WellnessSnapshot) => void;
  exportJson: (snapshot: WellnessSnapshot) => string;
  importJson: (raw: string) => WellnessSnapshot;
  getSyncMetadata: (snapshot: WellnessSnapshot) => SyncMetadata;
}

export interface HydrationPaceResult {
  expectedNowMl: number;
  deltaMl: number;
  status: 'ahead' | 'on-track' | 'behind' | 'sleeping' | 'goal-met';
  statusLabel: string;
  absorptionWarning: boolean;
  recent30MinMl: number;
  inMorningBoostWindow: boolean;
}

export interface LearnedSleepSchedule {
  hasEnoughData: boolean;
  nightsCount: number;
  learnedBedTimeHHmm: string;
  learnedWakeTimeHHmm: string;
  avgDurationMin: number;
  recommendedTargetMin: number;
}

export interface SleepCycleOption {
  cycles: number;
  durationHours: number;
  bedTimeHHmm: string;
  label: string;
  recommended: boolean;
  isRecovery?: boolean;
  shiftEarlierMin?: number;
}

export interface BedtimeCutoffStatus {
  effectiveBedTimeHHmm: string;
  cutoffTimeFormatted: string;
  cutoffDate: Date;
  bedDate: Date;
  isCutoffActive: boolean;
  isSleepingHours: boolean;
  minutesUntilCutoff: number;
  cutoffReason?: string;
}

export interface HydrationDayRhythm {
  morningMl: number;
  daytimeMl: number;
  eveningMl: number;
  beforeMidAfternoonPct: number;
  targetBeforeMidAfternoonPct: number;
  rhythmStatus: 'well-paced' | 'backloaded' | 'getting-started';
  rhythmTip: string;
}

export interface SleepEvaluation {
  verdict: 'on-track' | 'minor-drift' | 'needs-improvement' | 'insufficient-data';
  headline: string;
  summary: string;
  lastNightShortfallMin: number; // >0 means slept less than 7.5h optimal target
  belowMinimumMin?: number; // >0 means slept below 6h (4-cycle) minimum
  avgDurationMin: number;
  avgSleepDebtMin: number;
  bedtimeSpreadMin: number; // 2 * bedtime std-dev so +/- display equals true SD drift
  wakeSpreadMin: number;
  targetHitRatePct: number;
  regularityScore: number; // 0-100 circadian regularity score
  latestWakeShiftMin?: number; // + = woke later than target wakeTime
  avgWakeShiftMin?: number;
  wakeAlignmentStatus?: 'on-target' | 'slightly-late' | 'late' | 'early';
  evaluatedWakeGoalHHmm?: string;
  bedtimeDriftDirection?: 'steady' | 'later' | 'earlier' | 'irregular';
  latestBedtimeShiftMin?: number;
  recoveryNudgeMin?: number;
  recommendedBedTimeHHmm?: string;
  morningLightRange?: string;
  windDownStartHHmm?: string;
  wakeGoalHitRatePct?: number; // % of accountable workdays waking within configured ±tolerance of wake goal
  wakeGoalHitCount?: number;
  accountableNightsCount?: number;
  wakeGoalToleranceMin?: number;
  latestIsWeekendOffDay?: boolean;
  weekendRestCount?: number;
  recommendations: string[];
}

export interface SleepTimerInference {
  elapsedMin: number;
  likelyForgotToStop: boolean;
  reason: 'past-workday-wake' | 'long-timer' | 'forgotten-nap' | null;
  suggestedWakeDate: Date;
  suggestedWakeDateKey: string;
  suggestedWakeHHmm: string;
  suggestedDurationMin: number;
}
