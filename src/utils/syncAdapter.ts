import {
  CupPreset,
  DrinkType,
  ReminderSettings,
  StorageSyncAdapter,
  SyncMetadata,
  UserProfile,
  WellnessSnapshot,
} from '../types/wellness';

const STORAGE_KEY = 'tidewell_wellness_snapshot_v2';
const LEGACY_STORAGE_KEY = 'tidewell_wellness_snapshot_v1';

export function createDefaultDrinks(): DrinkType[] {
  const now = new Date().toISOString();
  return [
    {id: 'water', name: 'Water', colorHex: '#0284C7', iconKey: 'droplet', defaultVolumeMl: 250, archived: false, updatedAt: now},
    {id: 'sparkling', name: 'Sparkling Water', colorHex: '#0EA5E9', iconKey: 'sparkles', defaultVolumeMl: 330, archived: false, updatedAt: now},
    {id: 'electrolyte', name: 'Electrolytes', colorHex: '#10B981', iconKey: 'zap', defaultVolumeMl: 500, archived: false, updatedAt: now},
    {id: 'herbal-tea', name: 'Tea', colorHex: '#14B8A6', iconKey: 'tea', defaultVolumeMl: 240, archived: false, updatedAt: now},
    {id: 'milk', name: 'Milk', colorHex: '#64748B', iconKey: 'milk', defaultVolumeMl: 250, archived: false, updatedAt: now},
    {id: 'juice', name: 'Fresh Juice', colorHex: '#F59E0B', iconKey: 'citrus', defaultVolumeMl: 200, archived: false, updatedAt: now},
    {id: 'coffee', name: 'Coffee', colorHex: '#92400E', iconKey: 'coffee', defaultVolumeMl: 200, archived: false, updatedAt: now},
    {id: 'soda', name: 'Soda', colorHex: '#EC4899', iconKey: 'cup', defaultVolumeMl: 330, archived: false, updatedAt: now},
  ];
}

export function createDefaultCups(): CupPreset[] {
  const now = new Date().toISOString();
  return [
    {id: 'cup-glass', label: 'Glass', volumeMl: 250, drinkTypeId: 'water', iconKey: 'droplet', colorHex: '#0284C7', pinnedToWidget: true, isDefault: true, updatedAt: now},
    {id: 'cup-bottle', label: 'Bottle', volumeMl: 500, drinkTypeId: 'water', iconKey: 'sparkles', colorHex: '#0EA5E9', pinnedToWidget: true, updatedAt: now},
    {id: 'cup-coffee', label: 'Mug', volumeMl: 200, drinkTypeId: 'coffee', iconKey: 'coffee', colorHex: '#92400E', pinnedToWidget: true, updatedAt: now},
    {id: 'cup-gym', label: 'Flask', volumeMl: 750, drinkTypeId: 'electrolyte', iconKey: 'zap', colorHex: '#10B981', pinnedToWidget: true, updatedAt: now},
    {id: 'cup-sip', label: 'Small Sip', volumeMl: 150, drinkTypeId: 'water', iconKey: 'cup', colorHex: '#14B8A6', pinnedToWidget: false, updatedAt: now},
  ];
}

export function createDefaultProfile(): UserProfile {
  return {
    sex: 'male',
    femaleModifier: 'none',
    weight: 74,
    weightUnit: 'kg',
    volumeUnit: 'ml',
    wakeTime: '07:00',
    bedTime: '23:15',
    sleepGoalHours: 7.5,
    preSleepCutoffMin: 60,
    wakeGoalToleranceMin: 30,
    weekendRelaxedEnabled: true,
    weekendDays: [5, 6, 0],
    baselineActivity: 'moderate',
    autoLinkWorkoutSweat: true,
    manualWaterGoalMl: null,
    streakGraceEnabled: true,
    location: null,
    autoWeatherEnabled: true,
    fallbackClimate: 'moderate',
    onboardingComplete: false,
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultReminders(): ReminderSettings {
  return {
    enabled: true,
    mode: 'smart-deficit',
    intervalMin: 75,
    respectSleepHours: true,
    cutoffAlertEnabled: true,
    soundEnabled: true,
    soundId: 'bright-chime',
    soundVolume: 0.85,
    customSoundDataUrl: null,
    customSoundName: null,
    browserNotificationsEnabled: false,
    lastReminderSentAt: null,
    pausedUntilISO: null,
    cutoffDismissedDateKey: null,
    cutoffSnoozedUntilISO: null,
    workoutReminderEnabled: false,
    workoutReminderFrequency: 'once',
    workoutReminderTime: '17:00',
    workoutReminderSecondTime: '19:30',
    updatedAt: new Date().toISOString(),
  };
}

export function createEmptySnapshot(): WellnessSnapshot {
  const now = new Date().toISOString();
  return {
    schemaVersion: 2,
    theme: 'light',
    profile: createDefaultProfile(),
    drinks: createDefaultDrinks(),
    cups: createDefaultCups(),
    hydrationLogs: [],
    sleepSessions: [],
    activeSleepStartISO: null,
    workouts: [],
    reminders: createDefaultReminders(),
    weatherCache: null,
    lastLocalSaveAt: now,
  };
}

// Earlier versions made a new "drink" for every custom cup, so Water appeared many times.
// Fold those into the real drinks; the cups keep their own name, size, icon and colour.
export function mergeCupDrinks(s: WellnessSnapshot): WellnessSnapshot {
  const real = s.drinks.filter((d) => !d.id.startsWith('cupdrink-'));
  const byIcon: Record<string, string> = {coffee: 'coffee', tea: 'herbal-tea', milk: 'milk', citrus: 'juice', zap: 'electrolyte'};
  const target = (id: string): string => {
    if (!id.startsWith('cupdrink-')) return id;
    const drink = s.drinks.find((d) => d.id === id);
    if (!drink) return 'water';
    const name = drink.name.toLowerCase().replace(/[\d.]+\s*(ml|oz|l)?/g, '').trim();
    const same = real.find((d) => d.name.toLowerCase() === name);
    if (same) return same.id;
    const icon = byIcon[drink.iconKey];
    return icon && real.some((d) => d.id === icon) ? icon : 'water';
  };
  return {
    ...s,
    drinks: real,
    cups: s.cups.map((c) => ({...c, drinkTypeId: target(c.drinkTypeId)})),
    hydrationLogs: s.hydrationLogs.map((l) => ({...l, drinkTypeId: target(l.drinkTypeId)})),
  };
}

export const LocalSyncAdapter: StorageSyncAdapter = {
  loadSnapshot(): WellnessSnapshot {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!raw) return createEmptySnapshot();
      const parsed = JSON.parse(raw) as Partial<WellnessSnapshot>;
      const fallback = createEmptySnapshot();
      return mergeCupDrinks({
        ...fallback,
        ...parsed,
        schemaVersion: 2,
        profile: {...fallback.profile, ...(parsed.profile ?? {}), sleepGoalHours: 7.5},
        reminders: {...fallback.reminders, ...(parsed.reminders ?? {})},
        drinks: Array.isArray(parsed.drinks) && parsed.drinks.length > 0 ? parsed.drinks : fallback.drinks,
        cups: Array.isArray(parsed.cups) && parsed.cups.length > 0 ? parsed.cups : fallback.cups,
        hydrationLogs: Array.isArray(parsed.hydrationLogs) ? parsed.hydrationLogs : [],
        sleepSessions: Array.isArray(parsed.sleepSessions) ? parsed.sleepSessions : [],
        workouts: Array.isArray(parsed.workouts)
          ? parsed.workouts.map((w) => ({
              ...w,
              category: w.category ?? ('workout' as const),
              sweatBoostMl: w.sweatBoostMl ?? 350,
            }))
          : [],
        weatherCache: parsed.weatherCache ?? null,
      });
    } catch {
      return createEmptySnapshot();
    }
  },

  saveSnapshot(snapshot: WellnessSnapshot): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota errors
    }
  },

  exportJson(snapshot: WellnessSnapshot): string {
    return JSON.stringify(snapshot, null, 2);
  },

  importJson(raw: string): WellnessSnapshot {
    const parsed = JSON.parse(raw) as Partial<WellnessSnapshot>;
    if (!parsed || typeof parsed !== 'object' || !parsed.profile) {
      throw new Error('Invalid Tidewell backup file.');
    }
    const fallback = createEmptySnapshot();
    return mergeCupDrinks({
      ...fallback,
      ...parsed,
      schemaVersion: 2,
      profile: {...fallback.profile, ...parsed.profile, sleepGoalHours: 7.5},
      reminders: {...fallback.reminders, ...(parsed.reminders ?? {})},
      drinks: Array.isArray(parsed.drinks) && parsed.drinks.length > 0 ? parsed.drinks : fallback.drinks,
      cups: Array.isArray(parsed.cups) && parsed.cups.length > 0 ? parsed.cups : fallback.cups,
      hydrationLogs: Array.isArray(parsed.hydrationLogs) ? parsed.hydrationLogs : [],
      sleepSessions: Array.isArray(parsed.sleepSessions) ? parsed.sleepSessions : [],
      workouts: Array.isArray(parsed.workouts)
        ? parsed.workouts.map((w) => ({
            ...w,
            category: w.category ?? ('workout' as const),
            sweatBoostMl: w.sweatBoostMl ?? 350,
          }))
        : [],
      weatherCache: parsed.weatherCache ?? null,
      lastLocalSaveAt: new Date().toISOString(),
    });
  },

  getSyncMetadata(snapshot: WellnessSnapshot): SyncMetadata {
    const pendingChangesCount =
      snapshot.hydrationLogs.length +
      snapshot.sleepSessions.length +
      snapshot.workouts.length;
    return {
      provider: 'local-only',
      pendingChangesCount,
      lastLocalSaveAt: snapshot.lastLocalSaveAt,
      syncReady: true,
    };
  },
};
