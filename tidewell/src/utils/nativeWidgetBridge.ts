import {HydrationLog} from '../types/wellness';

export interface NativePinnedCup {
  id: string;
  label: string;
  volumeMl: number;
  drinkTypeId: string;
  drinkName: string;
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
}

interface NativeTidewellWidgetPlugin {
  syncState(payload: NativeWidgetSyncPayload): Promise<void>;
  consumePendingLogs(): Promise<{logs?: Array<{id: string; dateKey: string; timestamp: string; volumeMl: number; drinkTypeId: string}>}>;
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

export async function drainPendingWidgetLogsFromNative(): Promise<HydrationLog[]> {
  const plugin = getNativePlugin();
  if (!plugin) return [];
  try {
    const res = await plugin.consumePendingLogs();
    const rawLogs = Array.isArray(res?.logs) ? res.logs : [];
    const nowIso = new Date().toISOString();
    return rawLogs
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
  } catch {
    return [];
  }
}
