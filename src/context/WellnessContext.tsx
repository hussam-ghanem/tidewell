import React, {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {
  BedtimeCutoffStatus,
  CupPreset,
  DrinkType,
  HydrationLog,
  HydrationPaceResult,
  LearnedSleepSchedule,
  ReminderSettings,
  SavedLocation,
  SleepEvaluation,
  SleepQuality,
  SleepSession,
  SleepTimerInference,
  ThemeMode,
  UserProfile,
  WellnessSnapshot,
  WorkoutCategory,
  WorkoutSession,
} from '../types/wellness';
import {
  computeBedtimeCutoffStatus,
  computeDailyGoalMl,
  computeHydrationPace,
  computeHydrationStreak,
  computeSimpleWorkoutBoostMl,
  computeSleepInterval,
  computeWorkoutConsistency,
  evaluateSleepHealth,
  formatTimeShort,
  getProfileSleepGoalMin,
  inferSleepTimerStatus,
  learnSleepSchedule,
  mlToDisplay,
  toDateKey,
} from '../utils/wellnessEngine';
import {
  createDefaultCups,
  createDefaultDrinks,
  createEmptySnapshot,
  LocalSyncAdapter,
} from '../utils/syncAdapter';
import {
  fetchDynamicWeather,
  reverseLookupLocationName,
} from '../utils/weatherService';
import {playReminderSound, sendBrowserNotification} from '../utils/notifications';
import {
  isNativeAndroidApp,
  getNativeAndroidLocation,
  scheduleNativeReminders,
  syncPendingStateFromNative,
  syncWidgetStateToNative,
} from '../utils/nativeWidgetBridge';
import {createTrailingDebouncer} from '../utils/debouncer';
import {
  evaluateCutoffPreAlerts,
  readCutoffNotifLedger,
  recordCutoffNotifSent,
} from '../utils/cutoffNotifications';
import {
  evaluateWorkoutReminder,
  readWorkoutNotifLedger,
  recordWorkoutNotifSent,
} from '../utils/workoutNotifications';
import type {TrainingState} from '../training/types';

interface ToastState {
  id: string;
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
}

interface WellnessContextValue {
  snapshot: WellnessSnapshot;
  now: Date;
  todayKey: string;
  todayLogs: HydrationLog[];
  todayWorkouts: WorkoutSession[];
  todayIntakeMl: number;
  baseGoalMl: number;
  workoutBoostMl: number;
  totalGoalMl: number;
  lastHydrationLog: HydrationLog | null;
  defaultCup: CupPreset | null;
  pace: HydrationPaceResult;
  learnedSleep: LearnedSleepSchedule;
  cutoffStatus: BedtimeCutoffStatus;
  sleepTimerStatus: SleepTimerInference | null;
  showCutoffAlert: boolean;
  isManualCutoffPreview: boolean;
  sleepEval: SleepEvaluation;
  streak: {currentStreak: number; bestStreak: number; graceUsed: boolean};
  workoutConsistency: {
    workedOutToday: boolean;
    daysActiveThisWeek: number;
    daysActiveLast30: number;
    weekDaysStatus: Array<{dateKey: string; label: string; active: boolean}>;
  };
  nextReminderInMin: number | null;
  isReminderPaused: boolean;
  weatherLoading: boolean;
  weatherError: string | null;
  toast: ToastState | null;
  dismissToast: () => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  updateProfile: (patch: Partial<UserProfile>) => void;
  updateReminders: (patch: Partial<ReminderSettings>) => void;
  pauseReminders: (minutes: number) => void;
  resumeReminders: () => void;
  logDrink: (
    volumeMl: number,
    drinkTypeId: string,
    note?: string,
    customTimestampISO?: string,
    intervalStartISO?: string
  ) => void;
  updateHydrationLog: (
    id: string,
    patch: {
      volumeMl?: number;
      drinkTypeId?: string;
      timestamp?: string;
      intervalStartISO?: string;
      note?: string;
    }
  ) => void;
  deleteHydrationLog: (id: string) => void;
  startSleepTimer: () => void;
  cancelSleepTimer: () => void;
  finishSleepTimer: (quality: SleepQuality, notes?: string, customWakeISO?: string) => void;
  quickLogLastNightSleep: (
    bedHHmm: string,
    wakeHHmm: string,
    quality?: SleepQuality,
    wakeDateKey?: string,
    notes?: string
  ) => void;
  saveSleepSession: (session: Omit<SleepSession, 'id' | 'updatedAt'> & {id?: string}) => void;
  deleteSleepSession: (id: string) => void;
  quickMarkWorkedOutToday: (category?: WorkoutCategory, durationMin?: number, notes?: string) => void;
  saveWorkout: (workout: Omit<WorkoutSession, 'id' | 'updatedAt'> & {id?: string}) => void;
  updateTraining: (change: (prev: TrainingState | undefined) => TrainingState) => void;
  deleteWorkout: (id: string) => void;
  saveDrinkType: (drink: Omit<DrinkType, 'updatedAt'>) => void;
  toggleArchiveDrink: (id: string) => void;
  saveCupPreset: (cup: Omit<CupPreset, 'updatedAt'>) => void;
  deleteCupPreset: (id: string) => void;
  setDefaultCup: (id: string) => void;
  togglePinWidgetCup: (id: string) => void;
  moveCupOrder: (id: string, dir: -1 | 1) => void;
  resetDrinksAndCupsToDefaults: () => void;
  detectGpsWeather: () => Promise<void>;
  setLocationAndFetchWeather: (location: SavedLocation) => Promise<void>;
  refreshWeather: () => Promise<void>;
  testCutoffAlert: () => void;
  stopCutoffPreview: () => void;
  resetAllData: () => void;
  importBackup: (raw: string) => void;
  exportBackup: () => string;
}

const WellnessContext = createContext<WellnessContextValue | null>(null);

export const WellnessProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [snapshot, setSnapshot] = useState<WellnessSnapshot>(() => LocalSyncAdapter.loadSnapshot());
  const [now, setNow] = useState<Date>(() => new Date());
  const [toast, setToast] = useState<ToastState | null>(null);
  const [manualTestCutoff, setManualTestCutoff] = useState(false);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [widgetDrainReady, setWidgetDrainReady] = useState<boolean>(() => !isNativeAndroidApp());
  const [nativeNextDueMs, setNativeNextDueMs] = useState<number>(0);

  const toastTimerRef = useRef<number | null>(null);
  const lastWidgetSyncSignatureRef = useRef<string>('');
  const lastReminderSignatureRef = useRef<string>('');

  const saveDebouncerRef = useRef(
    createTrailingDebouncer<WellnessSnapshot>(280, (nextSnap) => {
      LocalSyncAdapter.saveSnapshot(nextSnap);
    })
  );

  const widgetSyncDebouncerRef = useRef(
    createTrailingDebouncer<Parameters<typeof syncWidgetStateToNative>[0]>(220, (payload) => {
      void syncWidgetStateToNative(payload);
    })
  );

  const reminderSyncDebouncerRef = useRef(
    createTrailingDebouncer<Parameters<typeof scheduleNativeReminders>[0]>(220, (payload) => {
      void scheduleNativeReminders(payload);
    })
  );

  useEffect(() => {
    const root = document.documentElement;
    if (snapshot.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [snapshot.theme]);

  useEffect(() => {
    saveDebouncerRef.current.schedule(snapshot);
  }, [snapshot]);

  useEffect(() => {
    const flushAllPending = () => {
      saveDebouncerRef.current.flush();
      widgetSyncDebouncerRef.current.flush();
      reminderSyncDebouncerRef.current.flush();
    };
    const onVisibilityHide = () => {
      if (document.visibilityState === 'hidden') {
        flushAllPending();
      }
    };
    window.addEventListener('pagehide', flushAllPending);
    window.addEventListener('beforeunload', flushAllPending);
    document.addEventListener('visibilitychange', onVisibilityHide);
    return () => {
      window.removeEventListener('pagehide', flushAllPending);
      window.removeEventListener('beforeunload', flushAllPending);
      document.removeEventListener('visibilitychange', onVisibilityHide);
      flushAllPending();
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const showToast = useCallback((message: string, onUndo?: () => void) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({
      id: `${Date.now()}`,
      message,
      undoLabel: onUndo ? 'Undo' : undefined,
      onUndo,
    });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 5000);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  const syncPendingFromWidget = useCallback(async () => {
    try {
      const {logs: pending, lastNativeHydrationSentMs, nextNativeHydrationDueMs} =
        await syncPendingStateFromNative();

      if (nextNativeHydrationDueMs > Date.now()) {
        setNativeNextDueMs(nextNativeHydrationDueMs);
      }

      if (pending.length === 0 && lastNativeHydrationSentMs <= 0) return;

      const ts = new Date().toISOString();
      const currentToday = toDateKey(new Date());
      let addedCount = 0;

      setSnapshot((prev) => {
        const existingIds = new Set(prev.hydrationLogs.map((l) => l.id));
        const fresh = pending.filter((l) => !existingIds.has(l.id));
        addedCount = fresh.length;

        const prevRemMs = prev.reminders.lastReminderSentAt
          ? new Date(prev.reminders.lastReminderSentAt).getTime()
          : 0;
        const shouldSyncNativeSent = lastNativeHydrationSentMs > prevRemMs;
        const hasTodayLog = fresh.some((l) => l.dateKey === currentToday);

        if (fresh.length === 0 && !shouldSyncNativeSent) {
          return prev;
        }

        const newestActivityMs = Math.max(
          hasTodayLog ? Date.now() : 0,
          shouldSyncNativeSent ? lastNativeHydrationSentMs : 0
        );

        return {
          ...prev,
          hydrationLogs: fresh.length > 0 ? [...fresh, ...prev.hydrationLogs] : prev.hydrationLogs,
          reminders:
            newestActivityMs > 0
              ? {
                  ...prev.reminders,
                  lastReminderSentAt: new Date(newestActivityMs).toISOString(),
                  updatedAt: ts,
                }
              : prev.reminders,
          lastLocalSaveAt: ts,
        };
      });

      if (addedCount > 0) {
        showToast(
          `Synced ${addedCount} ${addedCount === 1 ? 'drink' : 'drinks'} from home widget`
        );
      }
    } finally {
      setWidgetDrainReady(true);
    }
  }, [showToast]);

  useEffect(() => {
    void syncPendingFromWidget();
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        setNow(new Date());
        void syncPendingFromWidget();
      }
    };
    window.addEventListener('focus', onResume);
    document.addEventListener('visibilitychange', onResume);
    return () => {
      window.removeEventListener('focus', onResume);
      document.removeEventListener('visibilitychange', onResume);
    };
  }, [syncPendingFromWidget]);

  const todayKey = useMemo(() => toDateKey(now), [now]);

  const learnedSleep = useMemo(
    () => learnSleepSchedule(snapshot.sleepSessions, snapshot.profile),
    [snapshot.sleepSessions, snapshot.profile]
  );

  // Refresh dynamic hourly weather automatically if stale (> 45 min) or day changed
  const refreshWeather = useCallback(async () => {
    const loc = snapshot.profile.location;
    if (!loc || !snapshot.profile.autoWeatherEnabled) return;
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const cache = await fetchDynamicWeather(
        loc,
        snapshot.profile.wakeTime,
        learnedSleep.learnedBedTimeHHmm
      );
      setSnapshot((prev) => ({
        ...prev,
        weatherCache: cache,
        lastLocalSaveAt: new Date().toISOString(),
      }));
    } catch {
      setWeatherError('Offline — using last saved local weather');
    } finally {
      setWeatherLoading(false);
    }
  }, [snapshot.profile.location, snapshot.profile.autoWeatherEnabled, snapshot.profile.wakeTime, learnedSleep.learnedBedTimeHHmm]);

  useEffect(() => {
    if (!snapshot.profile.location || !snapshot.profile.autoWeatherEnabled) return;
    const cache = snapshot.weatherCache;
    const isStale =
      !cache ||
      cache.dateKey !== todayKey ||
      Date.now() - new Date(cache.fetchedAt).getTime() > 45 * 60_000;
    if (isStale) {
      refreshWeather();
    }
  }, [snapshot.profile.location, snapshot.profile.autoWeatherEnabled, snapshot.weatherCache, todayKey, refreshWeather]);

  const setLocationAndFetchWeather = useCallback(
    async (location: SavedLocation) => {
      const ts = new Date().toISOString();
      setSnapshot((prev) => ({
        ...prev,
        profile: {...prev.profile, location, autoWeatherEnabled: true, updatedAt: ts},
        lastLocalSaveAt: ts,
      }));
      setWeatherLoading(true);
      setWeatherError(null);
      try {
        const cache = await fetchDynamicWeather(
          location,
          snapshot.profile.wakeTime,
          learnedSleep.learnedBedTimeHHmm
        );
        setSnapshot((prev) => ({
          ...prev,
          weatherCache: cache,
          lastLocalSaveAt: new Date().toISOString(),
        }));
        showToast(`Weather synced for ${location.name} (${cache.currentTempC}°C)`);
      } catch {
        setWeatherError('Saved location — weather will update when online');
      } finally {
        setWeatherLoading(false);
      }
    },
    [snapshot.profile.wakeTime, learnedSleep.learnedBedTimeHHmm, showToast]
  );

  const detectGpsWeather = useCallback(async () => {
    setWeatherLoading(true);
    setWeatherError(null);

    if (isNativeAndroidApp()) {
      try {
        const coords = await getNativeAndroidLocation();
        if (coords) {
          const place = await reverseLookupLocationName(coords.latitude, coords.longitude);
          await setLocationAndFetchWeather({
            name: place.name,
            country: place.country,
            admin1: place.admin1,
            latitude: coords.latitude,
            longitude: coords.longitude,
          });
          return;
        }
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Turn on Location (GPS) in phone settings or search your city.';
        setWeatherLoading(false);
        setWeatherError(msg);
        showToast(msg);
        return;
      }
    }

    if (!('geolocation' in navigator)) {
      const msg = 'GPS is not supported here; search your city instead.';
      setWeatherLoading(false);
      setWeatherError(msg);
      showToast(msg);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const {latitude, longitude} = pos.coords;
          const place = await reverseLookupLocationName(latitude, longitude);
          await setLocationAndFetchWeather({
            name: place.name,
            country: place.country,
            admin1: place.admin1,
            latitude,
            longitude,
          });
        } catch {
          const msg = 'Could not fetch local weather after GPS lock.';
          setWeatherError(msg);
          setWeatherLoading(false);
          showToast(msg);
        }
      },
      (err) => {
        setWeatherLoading(false);
        const msg =
          err.code === 1
            ? 'Location permission declined. Allow location or search your city.'
            : 'GPS timed out. Make sure Location is on or search your city.';
        setWeatherError(msg);
        showToast(msg);
      },
      {enableHighAccuracy: false, timeout: 15_000, maximumAge: 300_000}
    );
  }, [setLocationAndFetchWeather, showToast]);

  const todayLogs = useMemo(
    () =>
      snapshot.hydrationLogs
        .filter((l) => !l.deletedAt && l.dateKey === todayKey)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [snapshot.hydrationLogs, todayKey]
  );

  const todayWorkouts = useMemo(
    () =>
      snapshot.workouts
        .filter((w) => !w.deletedAt && w.dateKey === todayKey)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [snapshot.workouts, todayKey]
  );

  const todayIntakeMl = useMemo(
    () => todayLogs.reduce((sum, l) => sum + l.volumeMl, 0),
    [todayLogs]
  );

  const {baseGoalMl, workoutBoostMl, totalGoalMl} = useMemo(
    () => computeDailyGoalMl(snapshot.profile, todayWorkouts, snapshot.weatherCache),
    [snapshot.profile, todayWorkouts, snapshot.weatherCache]
  );

  const lastHydrationLog = useMemo(() => {
    const active = snapshot.hydrationLogs
      .filter((l) => !l.deletedAt)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return active[0] ?? null;
  }, [snapshot.hydrationLogs]);

  const sleepTimerStatus = useMemo(
    () =>
      snapshot.activeSleepStartISO
        ? inferSleepTimerStatus(snapshot.activeSleepStartISO, snapshot.profile, now)
        : null,
    [snapshot.activeSleepStartISO, snapshot.profile, now]
  );

  // If the sleep timer appears forgotten in the daytime, don't freeze daytime water reminders
  const isActivelySleeping = Boolean(
    snapshot.activeSleepStartISO && !sleepTimerStatus?.likelyForgotToStop
  );

  const pace = useMemo(
    () =>
      computeHydrationPace(
        snapshot.profile,
        snapshot.sleepSessions,
        todayLogs,
        totalGoalMl,
        todayIntakeMl,
        now,
        isActivelySleeping
      ),
    [snapshot.profile, snapshot.sleepSessions, todayLogs, totalGoalMl, todayIntakeMl, now, isActivelySleeping]
  );

  const cutoffStatus = useMemo(
    () =>
      computeBedtimeCutoffStatus(
        snapshot.profile,
        snapshot.sleepSessions,
        now,
        isActivelySleeping
      ),
    [snapshot.profile, snapshot.sleepSessions, now, isActivelySleeping]
  );

  const defaultCup = useMemo(
    () => snapshot.cups.find((c) => c.isDefault) ?? snapshot.cups[0] ?? null,
    [snapshot.cups]
  );

  // Passive non-dismissable cutoff reminder whenever Cutoff Alert is enabled and within cutoff window
  const showCutoffAlert =
    manualTestCutoff ||
    (snapshot.reminders.cutoffAlertEnabled && cutoffStatus.isCutoffActive);

  // Keep native Android Home Screen Widgets synchronized offline (debounced & post-drain)
  useEffect(() => {
    if (!widgetDrainReady || !isNativeAndroidApp()) return;

    const pinnedAll = snapshot.cups.filter((c) => c.pinnedToWidget);
    const pinnedCups = (pinnedAll.length > 0 ? pinnedAll : snapshot.cups)
      .slice(0, 4)
      .map((c) => {
        const drink = snapshot.drinks.find((d) => d.id === c.drinkTypeId) ?? snapshot.drinks[0];
        return {
          id: c.id,
          label: c.label,
          volumeMl: c.volumeMl,
          drinkTypeId: drink.id,
          drinkName: drink.name,
          iconKey: c.iconKey ?? drink.iconKey,
          colorHex: c.colorHex ?? drink.colorHex,
        };
      });

    const defaultDrink = defaultCup
      ? snapshot.drinks.find((d) => d.id === defaultCup.drinkTypeId) ?? snapshot.drinks[0]
      : snapshot.drinks[0];
    const defaultCupPayload = defaultCup
      ? {
          id: defaultCup.id,
          label: defaultCup.label,
          volumeMl: defaultCup.volumeMl,
          drinkTypeId: defaultDrink.id,
          drinkName: defaultDrink.name,
          iconKey: defaultCup.iconKey ?? defaultDrink.iconKey,
          colorHex: defaultCup.colorHex ?? defaultDrink.colorHex,
        }
      : pinnedCups[0];

    const lastDrink = lastHydrationLog
      ? snapshot.drinks.find((d) => d.id === lastHydrationLog.drinkTypeId)
      : null;

    const payload = {
      todayDateKey: todayKey,
      todayIntakeMl,
      totalGoalMl,
      volumeUnit: snapshot.profile.volumeUnit,
      lastLogMs: lastHydrationLog ? new Date(lastHydrationLog.timestamp).getTime() : 0,
      lastLogDrinkName: lastDrink?.name ?? 'Drink',
      cutoffActive: showCutoffAlert,
      cutoffTimeLabel: formatTimeShort(cutoffStatus.cutoffTimeFormatted),
      pinnedCupsJson: JSON.stringify(pinnedCups),
      defaultCupJson: defaultCupPayload ? JSON.stringify(defaultCupPayload) : undefined,
    };

    const sig = JSON.stringify(payload);
    if (sig === lastWidgetSyncSignatureRef.current) return;
    lastWidgetSyncSignatureRef.current = sig;
    widgetSyncDebouncerRef.current.schedule(payload);
  }, [
    widgetDrainReady,
    todayKey,
    todayIntakeMl,
    totalGoalMl,
    snapshot.profile.volumeUnit,
    lastHydrationLog,
    showCutoffAlert,
    cutoffStatus.cutoffTimeFormatted,
    snapshot.cups,
    snapshot.drinks,
    defaultCup,
  ]);

  const isReminderPaused =
    snapshot.reminders.pausedUntilISO !== null &&
    new Date(snapshot.reminders.pausedUntilISO).getTime() > now.getTime();

  // Fixed-interval uses exact entered minutes; smart-deficit adapts gently when >= 30m
  const effectiveIntervalMin = useMemo(() => {
    const base = Math.max(5, snapshot.reminders.intervalMin);
    if (!snapshot.reminders.soonerWhenHot || snapshot.reminders.mode === 'fixed-interval' || base < 30) {
      return base;
    }
    let adjusted = base;
    if (snapshot.weatherCache?.heatTier === 'hot') adjusted = Math.max(20, adjusted - 10);
    if (todayWorkouts.length > 0) adjusted = Math.max(20, adjusted - 10);
    return adjusted;
  }, [
    snapshot.reminders.intervalMin,
    snapshot.reminders.soonerWhenHot,
    snapshot.reminders.mode,
    snapshot.weatherCache?.heatTier,
    todayWorkouts.length,
  ]);

  const nextReminderInMin = useMemo(() => {
    const r = snapshot.reminders;
    if (!r.enabled || isReminderPaused || cutoffStatus.isSleepingHours || cutoffStatus.isCutoffActive || todayIntakeMl >= totalGoalMl) {
      return null;
    }
    const lastMs = Math.max(
      lastHydrationLog ? new Date(lastHydrationLog.timestamp).getTime() : 0,
      r.lastReminderSentAt ? new Date(r.lastReminderSentAt).getTime() : 0
    );
    const intervalMs = effectiveIntervalMin * 60_000;
    const nowMs = now.getTime();
    const fallbackDueMs = lastMs > 0 ? lastMs + intervalMs : 0;

    if (nativeNextDueMs > nowMs && nativeNextDueMs <= nowMs + intervalMs + 60_000) {
      const effectiveDueMs =
        fallbackDueMs > nowMs ? Math.max(nativeNextDueMs, fallbackDueMs) : nativeNextDueMs;
      return Math.min(effectiveIntervalMin, Math.max(1, Math.ceil((effectiveDueMs - nowMs) / 60_000)));
    }

    if (lastMs === 0) return effectiveIntervalMin;
    const elapsedMin = (nowMs - lastMs) / 60_000;
    return Math.max(1, Math.ceil(effectiveIntervalMin - elapsedMin));
  }, [
    snapshot.reminders,
    isReminderPaused,
    cutoffStatus.isSleepingHours,
    cutoffStatus.isCutoffActive,
    todayIntakeMl,
    totalGoalMl,
    lastHydrationLog,
    effectiveIntervalMin,
    nativeNextDueMs,
    now,
  ]);

  // Smart Pre-Cutoff Reminders (30m & 5m before cutoff; strictly once per cycle, never on app reopen during cutoff)
  useEffect(() => {
    const ledger = readCutoffNotifLedger();
    const trigger = evaluateCutoffPreAlerts({
      cutoffEnabled: snapshot.reminders.cutoffAlertEnabled,
      cutoffDate: cutoffStatus.cutoffDate,
      cutoffTimeFormatted: cutoffStatus.cutoffTimeFormatted,
      now,
      remainingMl: Math.max(0, totalGoalMl - todayIntakeMl),
      volumeUnit: snapshot.profile.volumeUnit,
      ledger,
    });
    if (!trigger) return;

    recordCutoffNotifSent(trigger.cycleKey, trigger.stage);

    if (snapshot.reminders.soundEnabled) {
      playReminderSound({
        soundId: snapshot.reminders.soundId,
        volume: snapshot.reminders.soundVolume,
        customSoundDataUrl: snapshot.reminders.customSoundDataUrl,
        variant: 'cutoff',
      });
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate?.([110, 60, 110]);
    }
    showToast(trigger.toastMessage);

    // On native Android, AlarmManager delivers the exact background/phone notification for -30m and -5m.
    // Only send via browser/SW channel on web/PWA so opening the app never creates duplicate phone notifications.
    if (snapshot.reminders.browserNotificationsEnabled && !isNativeAndroidApp()) {
      sendBrowserNotification(trigger.title, trigger.body);
    }
  }, [
    now,
    snapshot.reminders.cutoffAlertEnabled,
    snapshot.reminders.soundEnabled,
    snapshot.reminders.soundId,
    snapshot.reminders.soundVolume,
    snapshot.reminders.customSoundDataUrl,
    snapshot.reminders.browserNotificationsEnabled,
    snapshot.profile.volumeUnit,
    cutoffStatus.cutoffDate,
    cutoffStatus.cutoffTimeFormatted,
    totalGoalMl,
    todayIntakeMl,
    showToast,
  ]);

  // Smart Adaptive Reminder Engine
  useEffect(() => {
    if (!widgetDrainReady) return;
    const r = snapshot.reminders;
    if (!r.enabled || isReminderPaused) return;
    if (r.respectSleepHours && (cutoffStatus.isSleepingHours || cutoffStatus.isCutoffActive)) return;
    if (todayIntakeMl >= totalGoalMl) return;
    if (nativeNextDueMs > now.getTime() + 15_000) return;

    const lastActivityMs = Math.max(
      lastHydrationLog ? new Date(lastHydrationLog.timestamp).getTime() : 0,
      r.lastReminderSentAt ? new Date(r.lastReminderSentAt).getTime() : 0
    );
    const elapsedMin = (now.getTime() - lastActivityMs) / 60_000;
    const dueByInterval = lastActivityMs > 0 && elapsedMin >= effectiveIntervalMin;
    const dueByMode =
      r.mode === 'fixed-interval' ? dueByInterval : dueByInterval && pace.deltaMl <= -100;

    if (dueByMode) {
      const iso = now.toISOString();
      setSnapshot((prev) => ({
        ...prev,
        reminders: {...prev.reminders, lastReminderSentAt: iso, updatedAt: iso},
      }));
      if (r.soundEnabled) {
        playReminderSound({
          soundId: r.soundId,
          volume: r.soundVolume,
          customSoundDataUrl: r.customSoundDataUrl,
          variant: 'reminder',
        });
      }
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate?.([80, 40, 80]);
      }
      showToast(`Hydration reminder · ${pace.statusLabel}`);
      // On native Android, AlarmManager + TidewellNotificationReceiver owns phone push notifications.
      // Only fire Web Notification API on web/PWA so opening the Android app never sends a duplicate banner.
      if (r.browserNotificationsEnabled && !isNativeAndroidApp()) {
        sendBrowserNotification(
          'Time for a hydration sip',
          `At ${mlToDisplay(todayIntakeMl, snapshot.profile.volumeUnit)} of ${mlToDisplay(totalGoalMl, snapshot.profile.volumeUnit)} · ${pace.statusLabel}`
        );
      }
    }
  }, [
    widgetDrainReady,
    nativeNextDueMs,
    now,
    snapshot.reminders,
    isReminderPaused,
    cutoffStatus.isSleepingHours,
    cutoffStatus.isCutoffActive,
    todayIntakeMl,
    totalGoalMl,
    lastHydrationLog,
    effectiveIntervalMin,
    pace.deltaMl,
    pace.statusLabel,
    snapshot.profile.volumeUnit,
    showToast,
  ]);

  // Smart Workout Reminders (1x or 2x/day; auto-stops completely once a workout is logged today)
  useEffect(() => {
    const r = snapshot.reminders;
    const ledger = readWorkoutNotifLedger();
    const trigger = evaluateWorkoutReminder({
      enabled: Boolean(r.workoutReminderEnabled),
      frequency: r.workoutReminderFrequency ?? 'once',
      primaryTimeHHmm: r.workoutReminderTime ?? '17:00',
      secondTimeHHmm: r.workoutReminderSecondTime ?? '19:30',
      workedOutToday: todayWorkouts.length > 0,
      trainingDays: snapshot.training?.profile.days,
      lastWorkoutDateKey: snapshot.workouts.reduce((a, w) => (w.dateKey > a ? w.dateKey : a), ''),
      isQuietHours: cutoffStatus.isSleepingHours || cutoffStatus.isCutoffActive,
      now,
      ledger,
    });
    if (!trigger) return;

    recordWorkoutNotifSent(trigger.dateKey, trigger.slot);

    if (r.soundEnabled) {
      playReminderSound({
        soundId: r.soundId,
        volume: r.soundVolume,
        customSoundDataUrl: r.customSoundDataUrl,
        variant: 'reminder',
      });
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate?.([90, 50, 90]);
    }
    showToast(trigger.toastMessage);

    if (r.browserNotificationsEnabled && !isNativeAndroidApp()) {
      sendBrowserNotification(trigger.title, trigger.body);
    }
  }, [
    now,
    snapshot.reminders.workoutReminderEnabled,
    snapshot.reminders.workoutReminderFrequency,
    snapshot.reminders.workoutReminderTime,
    snapshot.reminders.workoutReminderSecondTime,
    snapshot.reminders.soundEnabled,
    snapshot.reminders.soundId,
    snapshot.reminders.soundVolume,
    snapshot.reminders.customSoundDataUrl,
    snapshot.reminders.browserNotificationsEnabled,
    todayWorkouts.length,
    cutoffStatus.isSleepingHours,
    cutoffStatus.isCutoffActive,
    showToast,
  ]);

  // Sync native Android AlarmManager schedules for background reminders, workout nudges & bedtime cutoff (debounced)
  useEffect(() => {
    if (!widgetDrainReady || !isNativeAndroidApp()) return;
    const r = snapshot.reminders;
    const [cutH, cutM] = cutoffStatus.cutoffTimeFormatted.split(':').map((n) => parseInt(n, 10));
    const [wakeH, wakeM] = snapshot.profile.wakeTime.split(':').map((n) => parseInt(n, 10));
    const [bedH, bedM] = cutoffStatus.effectiveBedTimeHHmm.split(':').map((n) => parseInt(n, 10));
    const [wH1, wM1] = (r.workoutReminderTime ?? '17:00').split(':').map((n) => parseInt(n, 10));
    const [wH2, wM2] = (r.workoutReminderSecondTime ?? '19:30').split(':').map((n) => parseInt(n, 10));

    const lastActivityMs = Math.max(
      lastHydrationLog ? new Date(lastHydrationLog.timestamp).getTime() : 0,
      r.lastReminderSentAt ? new Date(r.lastReminderSentAt).getTime() : 0
    );
    const baseMs = lastActivityMs > 0 ? lastActivityMs : Date.now();
    const computedDueMs = baseMs + effectiveIntervalMin * 60_000;
    const nextDueMs =
      nativeNextDueMs > Date.now() ? Math.max(nativeNextDueMs, computedDueMs) : computedDueMs;

    const payload = {
      pushEnabled: Boolean(r.browserNotificationsEnabled),
      remindersEnabled: Boolean(r.enabled),
      cutoffEnabled: Boolean(r.cutoffAlertEnabled),
      intervalMin: effectiveIntervalMin,
      respectSleepHours: Boolean(r.respectSleepHours),
      smartPace: r.mode === 'smart-deficit',
      soundEnabled: Boolean(r.soundEnabled),
      pausedUntilMs: r.pausedUntilISO ? new Date(r.pausedUntilISO).getTime() : 0,
      nextReminderDueMs: nextDueMs,
      cutoffHour: Number.isFinite(cutH) ? cutH : 22,
      cutoffMin: Number.isFinite(cutM) ? cutM : 0,
      cutoffBeforeBedMin: snapshot.profile.preSleepCutoffMin,
      cutoffTimeLabel: formatTimeShort(cutoffStatus.cutoffTimeFormatted),
      wakeHour: Number.isFinite(wakeH) ? wakeH : 7,
      wakeMin: Number.isFinite(wakeM) ? wakeM : 0,
      bedHour: Number.isFinite(bedH) ? bedH : 23,
      bedMin: Number.isFinite(bedM) ? bedM : 0,
      workoutReminderEnabled: Boolean(r.workoutReminderEnabled),
      workoutReminderTwice: (r.workoutReminderFrequency ?? 'once') === 'twice',
      workoutHour1: Number.isFinite(wH1) ? wH1 : 17,
      workoutMin1: Number.isFinite(wM1) ? wM1 : 0,
      workoutHour2: Number.isFinite(wH2) ? wH2 : 19,
      workoutMin2: Number.isFinite(wM2) ? wM2 : 30,
      lastWorkoutDateKey: snapshot.workouts.reduce((a, w) => (w.dateKey > a ? w.dateKey : a), ''),
      trainingDaysMask: (snapshot.training?.profile.days ?? []).reduce((m, d) => m | (1 << d), 0),
    };

    const sig = JSON.stringify({
      ...payload,
      lastActivityMs,
    });
    if (sig === lastReminderSignatureRef.current) return;
    lastReminderSignatureRef.current = sig;
    reminderSyncDebouncerRef.current.schedule(payload);
  }, [
    widgetDrainReady,
    nativeNextDueMs,
    snapshot.reminders.browserNotificationsEnabled,
    snapshot.reminders.enabled,
    snapshot.reminders.cutoffAlertEnabled,
    snapshot.reminders.respectSleepHours,
    snapshot.reminders.mode,
    snapshot.reminders.soundEnabled,
    snapshot.reminders.pausedUntilISO,
    snapshot.reminders.lastReminderSentAt,
    snapshot.reminders.workoutReminderEnabled,
    snapshot.reminders.workoutReminderFrequency,
    snapshot.reminders.workoutReminderTime,
    snapshot.reminders.workoutReminderSecondTime,
    snapshot.profile.wakeTime,
    snapshot.profile.preSleepCutoffMin,
    cutoffStatus.cutoffTimeFormatted,
    cutoffStatus.effectiveBedTimeHHmm,
    effectiveIntervalMin,
    lastHydrationLog,
    todayIntakeMl,
    totalGoalMl,
    todayWorkouts.length,
    todayKey,
    snapshot.training?.profile.days,
  ]);

  const sleepEval = useMemo(
    () => evaluateSleepHealth(snapshot.sleepSessions, snapshot.profile, new Date()),
    [snapshot.sleepSessions, snapshot.profile, todayKey]
  );

  const streak = useMemo(
    () =>
      computeHydrationStreak(
        snapshot.hydrationLogs,
        snapshot.workouts,
        snapshot.profile,
        snapshot.weatherCache,
        todayKey
      ),
    [snapshot.hydrationLogs, snapshot.workouts, snapshot.profile, snapshot.weatherCache, todayKey]
  );

  const workoutConsistency = useMemo(
    () => computeWorkoutConsistency(snapshot.workouts, now),
    [snapshot.workouts, now]
  );

  const setTheme = useCallback((theme: ThemeMode) => {
    setSnapshot((prev) => ({...prev, theme, lastLocalSaveAt: new Date().toISOString()}));
  }, []);

  const toggleTheme = useCallback(() => {
    setSnapshot((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
      lastLocalSaveAt: new Date().toISOString(),
    }));
  }, []);

  const updateProfile = useCallback((patch: Partial<UserProfile>) => {
    const ts = new Date().toISOString();
    setSnapshot((prev) => {
      const sleepGoalChanged =
        (patch.wakeTime !== undefined && patch.wakeTime !== prev.profile.wakeTime) ||
        (patch.sleepGoalHours !== undefined && patch.sleepGoalHours !== prev.profile.sleepGoalHours);
      const prevGoalMin = getProfileSleepGoalMin(prev.profile);
      const prevWakeTime = prev.profile.wakeTime;
      const nextSleepSessions = sleepGoalChanged
        ? prev.sleepSessions.map((s) =>
            s.goalDurationMinAtLog === undefined || s.goalWakeTimeAtLog === undefined
              ? {
                  ...s,
                  goalDurationMinAtLog: s.goalDurationMinAtLog ?? prevGoalMin,
                  goalWakeTimeAtLog: s.goalWakeTimeAtLog ?? prevWakeTime,
                }
              : s
          )
        : prev.sleepSessions;

      return {
        ...prev,
        profile: {...prev.profile, ...patch, updatedAt: ts},
        sleepSessions: nextSleepSessions,
        lastLocalSaveAt: ts,
      };
    });
  }, []);

  const updateReminders = useCallback((patch: Partial<ReminderSettings>) => {
    const ts = new Date().toISOString();
    setSnapshot((prev) => ({
      ...prev,
      reminders: {...prev.reminders, ...patch, updatedAt: ts},
      lastLocalSaveAt: ts,
    }));
  }, []);

  const pauseReminders = useCallback(
    (minutes: number) => {
      const until = new Date(Date.now() + minutes * 60_000).toISOString();
      updateReminders({pausedUntilISO: until});
      showToast(`Reminders paused for ${minutes >= 60 ? `${minutes / 60}h` : `${minutes}m`}`);
    },
    [updateReminders, showToast]
  );

  const resumeReminders = useCallback(() => {
    updateReminders({pausedUntilISO: null});
    showToast('Reminders resumed');
  }, [updateReminders, showToast]);

  const logDrink = useCallback(
    (
      volumeMl: number,
      drinkTypeId: string,
      note?: string,
      customTimestampISO?: string,
      intervalStartISO?: string
    ) => {
      const ts = new Date().toISOString();
      const logTimeISO = customTimestampISO ?? ts;
      const logDateKey = toDateKey(new Date(logTimeISO));
      const drink = snapshot.drinks.find((d) => d.id === drinkTypeId) ?? snapshot.drinks[0];
      const id = `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const newLog: HydrationLog = {
        id,
        dateKey: logDateKey,
        timestamp: logTimeISO,
        intervalStartISO,
        drinkTypeId: drink.id,
        volumeMl,
        note,
        updatedAt: ts,
      };

      setSnapshot((prev) => ({
        ...prev,
        hydrationLogs: [newLog, ...prev.hydrationLogs],
        reminders:
          logDateKey === todayKey
            ? {...prev.reminders, lastReminderSentAt: ts, updatedAt: ts}
            : prev.reminders,
        lastLocalSaveAt: ts,
      }));
      if (logDateKey === todayKey) {
        setNativeNextDueMs(Date.now() + effectiveIntervalMin * 60_000);
      }

      if (snapshot.reminders.soundEnabled) {
        playReminderSound({
          soundId: snapshot.reminders.soundId,
          volume: snapshot.reminders.soundVolume,
          customSoundDataUrl: snapshot.reminders.customSoundDataUrl,
          variant: 'sip',
        });
      }
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate?.(25);
      }

      const displayVol = mlToDisplay(volumeMl, snapshot.profile.volumeUnit);
      const dateSuffix = logDateKey !== todayKey ? ` on ${logDateKey}` : '';
      const rangeSuffix = intervalStartISO
        ? ` (${formatTimeShort(intervalStartISO)} – ${formatTimeShort(logTimeISO)})`
        : '';
      showToast(`Logged ${displayVol} ${drink.name}${rangeSuffix}${dateSuffix}`, () => {
        setSnapshot((prev) => ({
          ...prev,
          hydrationLogs: prev.hydrationLogs.filter((l) => l.id !== id),
          lastLocalSaveAt: new Date().toISOString(),
        }));
      });
    },
    [
      snapshot.drinks,
      snapshot.reminders.soundEnabled,
      snapshot.reminders.soundId,
      snapshot.reminders.soundVolume,
      snapshot.reminders.customSoundDataUrl,
      snapshot.profile.volumeUnit,
      effectiveIntervalMin,
      todayKey,
      showToast,
    ]
  );

  const updateHydrationLog = useCallback(
    (
      id: string,
      patch: {
        volumeMl?: number;
        drinkTypeId?: string;
        timestamp?: string;
        intervalStartISO?: string;
        note?: string;
      }
    ) => {
      const ts = new Date().toISOString();
      setSnapshot((prev) => ({
        ...prev,
        hydrationLogs: prev.hydrationLogs.map((l) => {
          if (l.id !== id) return l;
          const nextTimestamp = patch.timestamp ?? l.timestamp;
          return {
            ...l,
            ...patch,
            timestamp: nextTimestamp,
            dateKey: toDateKey(new Date(nextTimestamp)),
            updatedAt: ts,
          };
        }),
        lastLocalSaveAt: ts,
      }));
    },
    []
  );

  const deleteHydrationLog = useCallback(
    (id: string) => {
      const deleted = snapshot.hydrationLogs.find((l) => l.id === id);
      const ts = new Date().toISOString();
      setSnapshot((prev) => ({
        ...prev,
        hydrationLogs: prev.hydrationLogs.filter((l) => l.id !== id),
        lastLocalSaveAt: ts,
      }));
      if (deleted) {
        showToast('Removed drink log', () => {
          setSnapshot((prev) => ({
            ...prev,
            hydrationLogs: [deleted, ...prev.hydrationLogs],
            lastLocalSaveAt: new Date().toISOString(),
          }));
        });
      }
    },
    [snapshot.hydrationLogs, showToast]
  );

  const startSleepTimer = useCallback(() => {
    const ts = new Date().toISOString();
    setSnapshot((prev) => ({
      ...prev,
      activeSleepStartISO: ts,
      lastLocalSaveAt: ts,
    }));
    showToast('Marked as going to sleep — tap "I Woke Up" in the morning');
  }, [showToast]);

  const cancelSleepTimer = useCallback(() => {
    setSnapshot((prev) => ({
      ...prev,
      activeSleepStartISO: null,
      lastLocalSaveAt: new Date().toISOString(),
    }));
  }, []);

  const finishSleepTimer = useCallback(
    (quality: SleepQuality, notes?: string, customWakeISO?: string) => {
      if (!snapshot.activeSleepStartISO) return;
      const bedDate = new Date(snapshot.activeSleepStartISO);
      const parsedWake = customWakeISO ? new Date(customWakeISO) : new Date();
      const wakeDate =
        !Number.isNaN(parsedWake.getTime()) && parsedWake.getTime() > bedDate.getTime()
          ? parsedWake
          : new Date();
      const durationMin = Math.max(1, Math.round((wakeDate.getTime() - bedDate.getTime()) / 60_000));
      const ts = wakeDate.toISOString();
      setSnapshot((prev) => {
        const newSession: SleepSession = {
          id: `s-${Date.now()}`,
          dateKey: toDateKey(wakeDate),
          bedTimeISO: bedDate.toISOString(),
          wakeTimeISO: ts,
          durationMin,
          quality,
          notes,
          goalDurationMinAtLog: getProfileSleepGoalMin(prev.profile),
          goalWakeTimeAtLog: prev.profile.wakeTime,
          updatedAt: ts,
        };
        return {
          ...prev,
          activeSleepStartISO: null,
          sleepSessions: [newSession, ...prev.sleepSessions],
          lastLocalSaveAt: ts,
        };
      });
      showToast('Sleep logged — schedule updated');
    },
    [snapshot.activeSleepStartISO, showToast]
  );

  const quickLogLastNightSleep = useCallback(
    (
      bedHHmm: string,
      wakeHHmm: string,
      quality: SleepQuality = 'rested',
      wakeDateKey?: string,
      notes?: string
    ) => {
      const targetKey = wakeDateKey || toDateKey();
      const interval = computeSleepInterval(bedHHmm, wakeHHmm, targetKey);
      const ts = new Date().toISOString();
      setSnapshot((prev) => {
        const session: SleepSession = {
          id: `s-${Date.now()}`,
          dateKey: interval.dateKey,
          bedTimeISO: interval.bedTimeISO,
          wakeTimeISO: interval.wakeTimeISO,
          durationMin: interval.durationMin,
          quality,
          notes: notes?.trim() || undefined,
          goalDurationMinAtLog: getProfileSleepGoalMin(prev.profile),
          goalWakeTimeAtLog: prev.profile.wakeTime,
          updatedAt: ts,
        };
        return {
          ...prev,
          sleepSessions: [session, ...prev.sleepSessions],
          lastLocalSaveAt: ts,
        };
      });
      showToast('Sleep log saved');
    },
    [showToast]
  );

  const saveSleepSession = useCallback(
    (session: Omit<SleepSession, 'id' | 'updatedAt'> & {id?: string}) => {
      const ts = new Date().toISOString();
      setSnapshot((prev) => {
        const exists = session.id && prev.sleepSessions.some((s) => s.id === session.id);
        const currentGoalMin = getProfileSleepGoalMin(prev.profile);
        const currentWake = prev.profile.wakeTime;
        const updatedList = exists
          ? prev.sleepSessions.map((s) =>
              s.id === session.id
                ? {
                    ...s,
                    ...session,
                    id: s.id,
                    goalDurationMinAtLog: s.goalDurationMinAtLog ?? currentGoalMin,
                    goalWakeTimeAtLog: s.goalWakeTimeAtLog ?? currentWake,
                    updatedAt: ts,
                  }
                : s
            )
          : [
              {
                ...session,
                id: session.id ?? `s-${Date.now()}`,
                goalDurationMinAtLog: session.goalDurationMinAtLog ?? currentGoalMin,
                goalWakeTimeAtLog: session.goalWakeTimeAtLog ?? currentWake,
                updatedAt: ts,
              },
              ...prev.sleepSessions,
            ];
        return {...prev, sleepSessions: updatedList, lastLocalSaveAt: ts};
      });
      showToast('Sleep record saved');
    },
    [showToast]
  );

  const deleteSleepSession = useCallback(
    (id: string) => {
      const removed = snapshot.sleepSessions.find((s) => s.id === id);
      const ts = new Date().toISOString();
      setSnapshot((prev) => ({
        ...prev,
        sleepSessions: prev.sleepSessions.filter((s) => s.id !== id),
        lastLocalSaveAt: ts,
      }));
      if (removed) {
        showToast('Deleted sleep log', () => {
          setSnapshot((prev) => ({
            ...prev,
            sleepSessions: [removed, ...prev.sleepSessions],
            lastLocalSaveAt: new Date().toISOString(),
          }));
        });
      }
    },
    [snapshot.sleepSessions, showToast]
  );

  const quickMarkWorkedOutToday = useCallback(
    (category: WorkoutCategory = 'workout', durationMin?: number, notes?: string) => {
      const ts = new Date().toISOString();
      const sweatBoostMl = computeSimpleWorkoutBoostMl(durationMin);
      const addHydrationBoost = snapshot.profile.autoLinkWorkoutSweat;
      const newW: WorkoutSession = {
        id: `w-${Date.now()}`,
        dateKey: todayKey,
        timestamp: ts,
        category,
        durationMin,
        notes,
        addHydrationBoost,
        sweatBoostMl,
        updatedAt: ts,
      };
      setSnapshot((prev) => ({
        ...prev,
        workouts: [newW, ...prev.workouts],
        lastLocalSaveAt: ts,
      }));
      showToast('Marked worked out today');
    },
    [snapshot.profile.autoLinkWorkoutSweat, todayKey, showToast]
  );

  const saveWorkout = useCallback(
    (workout: Omit<WorkoutSession, 'id' | 'updatedAt'> & {id?: string}) => {
      const ts = new Date().toISOString();
      setSnapshot((prev) => {
        const exists = workout.id && prev.workouts.some((w) => w.id === workout.id);
        const updatedList = exists
          ? prev.workouts.map((w) =>
              w.id === workout.id ? {...w, ...workout, id: w.id, updatedAt: ts} : w
            )
          : [{...workout, id: workout.id ?? `w-${Date.now()}`, updatedAt: ts}, ...prev.workouts];
        return {...prev, workouts: updatedList, lastLocalSaveAt: ts};
      });
      showToast('Workout saved');
    },
    [showToast]
  );

  const updateTraining = useCallback(
    (change: (prev: TrainingState | undefined) => TrainingState) => {
      setSnapshot((prev) => ({...prev, training: change(prev.training), lastLocalSaveAt: new Date().toISOString()}));
    },
    []
  );

  const deleteWorkout = useCallback(
    (id: string) => {
      const removed = snapshot.workouts.find((w) => w.id === id);
      const ts = new Date().toISOString();
      setSnapshot((prev) => ({
        ...prev,
        workouts: prev.workouts.filter((w) => w.id !== id),
        lastLocalSaveAt: ts,
      }));
      if (removed) {
        showToast('Removed workout', () => {
          setSnapshot((prev) => ({
            ...prev,
            workouts: [removed, ...prev.workouts],
            lastLocalSaveAt: new Date().toISOString(),
          }));
        });
      }
    },
    [snapshot.workouts, showToast]
  );

  const saveDrinkType = useCallback((drink: Omit<DrinkType, 'updatedAt'>) => {
    const ts = new Date().toISOString();
    setSnapshot((prev) => {
      const exists = prev.drinks.some((d) => d.id === drink.id);
      const nextDrinks = exists
        ? prev.drinks.map((d) => (d.id === drink.id ? {...drink, updatedAt: ts} : d))
        : [...prev.drinks, {...drink, updatedAt: ts}];
      return {...prev, drinks: nextDrinks, lastLocalSaveAt: ts};
    });
    showToast(`Saved ${drink.name}`);
  }, [showToast]);

  const toggleArchiveDrink = useCallback((id: string) => {
    const ts = new Date().toISOString();
    setSnapshot((prev) => ({
      ...prev,
      drinks: prev.drinks.map((d) => (d.id === id ? {...d, archived: !d.archived, updatedAt: ts} : d)),
      lastLocalSaveAt: ts,
    }));
  }, []);

  const saveCupPreset = useCallback((cup: Omit<CupPreset, 'updatedAt'>) => {
    const ts = new Date().toISOString();
    setSnapshot((prev) => {
      const exists = prev.cups.some((c) => c.id === cup.id);
      const nextCups = exists
        ? prev.cups.map((c) => (c.id === cup.id ? {...cup, updatedAt: ts} : c))
        : [...prev.cups, {...cup, updatedAt: ts}];

      // Keep corresponding DrinkType in sync when cup carries custom icon/color
      let nextDrinks = prev.drinks;
      if (cup.iconKey && cup.colorHex) {
        const linkedExists = prev.drinks.some((d) => d.id === cup.drinkTypeId);
        if (linkedExists) {
          nextDrinks = prev.drinks.map((d) =>
            d.id === cup.drinkTypeId && d.id.startsWith('cupdrink-')
              ? {
                  ...d,
                  name: cup.label,
                  iconKey: cup.iconKey!,
                  colorHex: cup.colorHex!,
                  defaultVolumeMl: cup.volumeMl,
                  archived: false,
                  updatedAt: ts,
                }
              : d
          );
        } else {
          nextDrinks = [
            ...prev.drinks,
            {
              id: cup.drinkTypeId,
              name: cup.label,
              iconKey: cup.iconKey,
              colorHex: cup.colorHex,
              defaultVolumeMl: cup.volumeMl,
              archived: false,
              updatedAt: ts,
            },
          ];
        }
      }

      return {...prev, cups: nextCups, drinks: nextDrinks, lastLocalSaveAt: ts};
    });
    showToast(`Saved ${cup.label}`);
  }, [showToast]);

  const deleteCupPreset = useCallback((id: string) => {
    const ts = new Date().toISOString();
    setSnapshot((prev) => ({
      ...prev,
      cups: prev.cups.filter((c) => c.id !== id),
      lastLocalSaveAt: ts,
    }));
  }, []);

  const setDefaultCup = useCallback(
    (id: string) => {
      const ts = new Date().toISOString();
      let label = 'Default';
      setSnapshot((prev) => ({
        ...prev,
        cups: prev.cups.map((c) => {
          if (c.id === id) label = c.label;
          return {...c, isDefault: c.id === id, updatedAt: ts};
        }),
        lastLocalSaveAt: ts,
      }));
      showToast(`"${label}" set as default cup`);
    },
    [showToast]
  );

  const togglePinWidgetCup = useCallback(
    (id: string) => {
      const target = snapshot.cups.find((c) => c.id === id);
      if (!target) return;
      const pinnedCount = snapshot.cups.filter((c) => c.pinnedToWidget).length;
      if (!target.pinnedToWidget && pinnedCount >= 4) {
        showToast('Widgets fit max 4 cups — unpin one first');
        return;
      }
      const ts = new Date().toISOString();
      setSnapshot((prev) => ({
        ...prev,
        cups: prev.cups.map((c) =>
          c.id === id ? {...c, pinnedToWidget: !c.pinnedToWidget, updatedAt: ts} : c
        ),
        lastLocalSaveAt: ts,
      }));
    },
    [snapshot.cups, showToast]
  );

  const moveCupOrder = useCallback((id: string, dir: -1 | 1) => {
    const ts = new Date().toISOString();
    setSnapshot((prev) => {
      const idx = prev.cups.findIndex((c) => c.id === id);
      if (idx === -1) return prev;
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= prev.cups.length) return prev;
      const copy = [...prev.cups];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, {...item, updatedAt: ts});
      return {...prev, cups: copy, lastLocalSaveAt: ts};
    });
  }, []);

  const resetDrinksAndCupsToDefaults = useCallback(() => {
    const ts = new Date().toISOString();
    setSnapshot((prev) => ({
      ...prev,
      drinks: createDefaultDrinks(),
      cups: createDefaultCups(),
      lastLocalSaveAt: ts,
    }));
    showToast('Restored default cups');
  }, [showToast]);

  const stopCutoffPreview = useCallback(() => {
    setManualTestCutoff(false);
  }, []);

  const testCutoffAlert = useCallback(() => {
    setManualTestCutoff(true);
    if (snapshot.reminders.soundEnabled) {
      playReminderSound({
        soundId: snapshot.reminders.soundId,
        volume: snapshot.reminders.soundVolume,
        customSoundDataUrl: snapshot.reminders.customSoundDataUrl,
        variant: 'cutoff',
      });
    }
    window.setTimeout(() => setManualTestCutoff(false), 8_000);
  }, [
    snapshot.reminders.soundEnabled,
    snapshot.reminders.soundId,
    snapshot.reminders.soundVolume,
    snapshot.reminders.customSoundDataUrl,
  ]);

  const resetAllData = useCallback(() => {
    setSnapshot(createEmptySnapshot());
    showToast('All local data reset');
  }, [showToast]);

  const importBackup = useCallback(
    (raw: string) => {
      const imported = LocalSyncAdapter.importJson(raw);
      setSnapshot(imported);
      showToast('Backup restored successfully');
    },
    [showToast]
  );

  const exportBackup = useCallback(() => LocalSyncAdapter.exportJson(snapshot), [snapshot]);

  const value = useMemo<WellnessContextValue>(
    () => ({
      snapshot,
      now,
      todayKey,
      todayLogs,
      todayWorkouts,
      todayIntakeMl,
      baseGoalMl,
      workoutBoostMl,
      totalGoalMl,
      lastHydrationLog,
      defaultCup,
      pace,
      learnedSleep,
      cutoffStatus,
      sleepTimerStatus,
      showCutoffAlert,
      isManualCutoffPreview: manualTestCutoff,
      sleepEval,
      streak,
      workoutConsistency,
      nextReminderInMin,
      isReminderPaused,
      weatherLoading,
      weatherError,
      toast,
      dismissToast,
      setTheme,
      toggleTheme,
      updateProfile,
      updateReminders,
      pauseReminders,
      resumeReminders,
      logDrink,
      updateHydrationLog,
      deleteHydrationLog,
      startSleepTimer,
      cancelSleepTimer,
      finishSleepTimer,
      quickLogLastNightSleep,
      saveSleepSession,
      deleteSleepSession,
      quickMarkWorkedOutToday,
      saveWorkout,
      updateTraining,
      deleteWorkout,
      saveDrinkType,
      toggleArchiveDrink,
      saveCupPreset,
      deleteCupPreset,
      setDefaultCup,
      togglePinWidgetCup,
      moveCupOrder,
      resetDrinksAndCupsToDefaults,
      detectGpsWeather,
      setLocationAndFetchWeather,
      refreshWeather,
      testCutoffAlert,
      stopCutoffPreview,
      resetAllData,
      importBackup,
      exportBackup,
    }),
    [
      snapshot,
      now,
      todayKey,
      todayLogs,
      todayWorkouts,
      todayIntakeMl,
      baseGoalMl,
      workoutBoostMl,
      totalGoalMl,
      lastHydrationLog,
      defaultCup,
      pace,
      learnedSleep,
      cutoffStatus,
      sleepTimerStatus,
      showCutoffAlert,
      manualTestCutoff,
      sleepEval,
      streak,
      workoutConsistency,
      nextReminderInMin,
      isReminderPaused,
      weatherLoading,
      weatherError,
      toast,
      dismissToast,
      setTheme,
      toggleTheme,
      updateProfile,
      updateReminders,
      pauseReminders,
      resumeReminders,
      logDrink,
      updateHydrationLog,
      deleteHydrationLog,
      startSleepTimer,
      cancelSleepTimer,
      finishSleepTimer,
      quickLogLastNightSleep,
      saveSleepSession,
      deleteSleepSession,
      quickMarkWorkedOutToday,
      saveWorkout,
      updateTraining,
      deleteWorkout,
      saveDrinkType,
      toggleArchiveDrink,
      saveCupPreset,
      deleteCupPreset,
      setDefaultCup,
      togglePinWidgetCup,
      moveCupOrder,
      resetDrinksAndCupsToDefaults,
      detectGpsWeather,
      setLocationAndFetchWeather,
      refreshWeather,
      testCutoffAlert,
      stopCutoffPreview,
      resetAllData,
      importBackup,
      exportBackup,
    ]
  );

  return <WellnessContext.Provider value={value}>{children}</WellnessContext.Provider>;
};

export function useWellness(): WellnessContextValue {
  const ctx = useContext(WellnessContext);
  if (!ctx) throw new Error('useWellness must be used inside WellnessProvider');
  return ctx;
}
