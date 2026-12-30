import {DrinkIconKey, HydrationLog} from '../types/wellness';

export interface NativePinnedCup {
  id: string;
  label: string;
  volumeMl: number;
  drinkTypeId: string;
  drinkName: string;
  iconKey: DrinkIconKey;
  colorHex: string;
}

export interface NativeWidgetSyncPayload {
  todayDateKey: string;
  todayIntakeMl: number;
  totalGoalMl: number;
  volumeUnit: 'ml' | 'oz';
  lastLogMs: number;
  lastLogDrinkName: string;
  cutoffActive: boolean;
  cutoffTimeLabel: string;
  pinnedCupsJson: string;
  defaultCupJson?: string;
}

export interface NativeReminderSchedulePayload {
  pushEnabled: boolean;
  remindersEnabled: boolean;
  cutoffEnabled: boolean;
  intervalMin: number;
  respectSleepHours: boolean;
  smartPace?: boolean;
  soundEnabled: boolean;
  pausedUntilMs: number;
  nextReminderDueMs: number;
  cutoffHour: number;
  cutoffMin: number;
  cutoffBeforeBedMin: number;
  cutoffTimeLabel: string;
  wakeHour: number;
  wakeMin: number;
  bedHour: number;
  bedMin: number;
  workoutReminderEnabled?: boolean;
  workoutReminderTwice?: boolean;
  workoutHour1?: number;
  workoutMin1?: number;
  workoutHour2?: number;
  workoutMin2?: number;
  trainingDaysMask?: number;
  lastWorkoutDateKey?: string;
}

export interface NativeNotificationDiagnostics {
  notificationsGranted: boolean;
  canScheduleExactAlarms: boolean;
  ignoringBatteryOptimizations: boolean;
}

interface NativeTidewellWidgetPlugin {
  syncState(payload: NativeWidgetSyncPayload): Promise<void>;
  scheduleReminders?: (payload: NativeReminderSchedulePayload) => Promise<void>;
  setAtHomeRoot?: (payload: {atHomeRoot: boolean}) => Promise<void>;
  consumePendingLogs(): Promise<{
    logs?: Array<{id: string; dateKey: string; timestamp: string; volumeMl: number; drinkTypeId: string}>;
    lastNativeHydrationSentMs?: number;
    nextNativeHydrationDueMs?: number;
  }>;
  getNativeLocation?: () => Promise<{latitude: number; longitude: number}>;
  requestNotificationPermission?: () => Promise<{status: 'granted' | 'denied'}>;
  showNotification?: (payload: {title: string; body: string}) => Promise<void>;
  exportBackup?: (payload: {
    fileName: string;
    jsonContent: string;
    preferShare?: boolean;
  }) => Promise<{saved: boolean; mode: 'downloads' | 'share'; fileName: string}>;
  getNotificationDiagnostics?: () => Promise<NativeNotificationDiagnostics>;
  openExactAlarmSettings?: () => Promise<void>;
  openBatterySettings?: () => Promise<void>;
  openAutostartSettings?: () => Promise<void>;
}

export function isNativeAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {Capacitor?: {isNativePlatform?: () => boolean}}).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

function getNativePlugin(): NativeTidewellWidgetPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: {TidewellWidget?: NativeTidewellWidgetPlugin};
    };
  }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.TidewellWidget ?? null;
}

export async function syncWidgetStateToNative(payload: NativeWidgetSyncPayload): Promise<void> {
  const plugin = getNativePlugin();
  if (!plugin) return;
  try {
    await plugin.syncState(payload);
  } catch {
    // Ignore bridge failures outside native Android shell
  }
}

export async function scheduleNativeReminders(
  payload: NativeReminderSchedulePayload
): Promise<void> {
  const plugin = getNativePlugin();
  if (!plugin?.scheduleReminders) return;
  try {
    await plugin.scheduleReminders(payload);
  } catch {
    // Ignore bridge failures outside native Android shell
  }
}

export interface NativeSyncResumeState {
  logs: HydrationLog[];
  lastNativeHydrationSentMs: number;
  nextNativeHydrationDueMs: number;
}

export async function syncPendingStateFromNative(): Promise<NativeSyncResumeState> {
  const plugin = getNativePlugin();
  if (!plugin) {
    return {logs: [], lastNativeHydrationSentMs: 0, nextNativeHydrationDueMs: 0};
  }
  try {
    const res = await plugin.consumePendingLogs();
    const rawLogs = Array.isArray(res?.logs) ? res.logs : [];
    const nowIso = new Date().toISOString();
    const logs: HydrationLog[] = rawLogs
      .filter((item) => item && typeof item.id === 'string' && Number(item.volumeMl) > 0)
      .map((item) => ({
        id: item.id,
        dateKey: item.dateKey,
        timestamp: item.timestamp,
        drinkTypeId: item.drinkTypeId || 'water',
        volumeMl: Math.round(Number(item.volumeMl)),
        note: 'Home Widget',
        updatedAt: nowIso,
      }));
    return {
      logs,
      lastNativeHydrationSentMs: Number(res?.lastNativeHydrationSentMs) || 0,
      nextNativeHydrationDueMs: Number(res?.nextNativeHydrationDueMs) || 0,
    };
  } catch {
    return {logs: [], lastNativeHydrationSentMs: 0, nextNativeHydrationDueMs: 0};
  }
}

export async function drainPendingWidgetLogsFromNative(): Promise<HydrationLog[]> {
  const res = await syncPendingStateFromNative();
  return res.logs;
}

export async function setNativeAtHomeRoot(atHomeRoot: boolean): Promise<void> {
  const plugin = getNativePlugin();
  if (!plugin?.setAtHomeRoot) return;
  try {
    await plugin.setAtHomeRoot({atHomeRoot});
  } catch {
    // Ignore outside native Android shell
  }
}

export async function getNativeAndroidLocation(): Promise<{latitude: number; longitude: number} | null> {
  const plugin = getNativePlugin();
  if (!plugin?.getNativeLocation) return null;
  // asks to switch location on first, so there is no need to use the quick settings panel
  await (window as any).Capacitor?.Plugins?.TidewellTraining?.ensureLocationOn?.();
  return plugin.getNativeLocation();
}

export async function requestNativeAndroidNotificationPermission(): Promise<'granted' | 'denied' | null> {
  const plugin = getNativePlugin();
  if (!plugin?.requestNotificationPermission) return null;
  try {
    const res = await plugin.requestNotificationPermission();
    return res?.status === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

export async function showNativeAndroidNotification(title: string, body: string): Promise<boolean> {
  const plugin = getNativePlugin();
  if (!plugin?.showNotification) return false;
  try {
    await plugin.showNotification({title, body});
    return true;
  } catch {
    return false;
  }
}

export async function exportNativeAndroidBackup(
  fileName: string,
  jsonContent: string,
  preferShare = false
): Promise<{saved: boolean; mode: 'downloads' | 'share'; fileName: string} | null> {
  const plugin = getNativePlugin();
  if (!plugin?.exportBackup) return null;
  return plugin.exportBackup({fileName, jsonContent, preferShare});
}

export async function getNativeNotificationDiagnostics(): Promise<NativeNotificationDiagnostics | null> {
  const plugin = getNativePlugin();
  if (!plugin?.getNotificationDiagnostics) return null;
  try {
    return await plugin.getNotificationDiagnostics();
  } catch {
    return null;
  }
}

export async function openNativeExactAlarmSettings(): Promise<void> {
  const plugin = getNativePlugin();
  if (!plugin?.openExactAlarmSettings) return;
  try {
    await plugin.openExactAlarmSettings();
  } catch {
    // Ignore fallback failure
  }
}

export async function openNativeBatterySettings(): Promise<void> {
  const plugin = getNativePlugin();
  if (!plugin?.openBatterySettings) return;
  try {
    await plugin.openBatterySettings();
  } catch {
    // Ignore fallback failure
  }
}

export async function openNativeAutostartSettings(): Promise<void> {
  const plugin = getNativePlugin();
  if (!plugin?.openAutostartSettings) return;
  try {
    await plugin.openAutostartSettings();
  } catch {
    // Ignore fallback failure
  }
}
