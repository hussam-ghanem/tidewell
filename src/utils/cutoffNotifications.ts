import {VolumeUnit} from '../types/wellness';
import {formatTimeShort, mlToDisplay, toDateKey} from './wellnessEngine';

export type CutoffAlertStage = 'pre30' | 'pre5';

export interface CutoffNotifLedger {
  cycleKey: string;
  stages: CutoffAlertStage[];
}

export interface CutoffPreAlertTrigger {
  cycleKey: string;
  stage: CutoffAlertStage;
  title: string;
  body: string;
  toastMessage: string;
}

const LEDGER_STORAGE_KEY = 'tidewell_cutoff_notif_ledger_v1';

export function buildCutoffCycleKey(cutoffDate: Date): string {
  const hh = String(cutoffDate.getHours()).padStart(2, '0');
  const mm = String(cutoffDate.getMinutes()).padStart(2, '0');
  return `${toDateKey(cutoffDate)}@${hh}:${mm}`;
}

export function evaluateCutoffPreAlerts(params: {
  cutoffEnabled: boolean;
  cutoffDate: Date;
  cutoffTimeFormatted: string;
  now: Date;
  remainingMl: number;
  volumeUnit: VolumeUnit;
  ledger: CutoffNotifLedger | null;
}): CutoffPreAlertTrigger | null {
  const {
    cutoffEnabled,
    cutoffDate,
    cutoffTimeFormatted,
    now,
    remainingMl,
    volumeUnit,
    ledger,
  } = params;

  if (!cutoffEnabled) return null;

  const diffMin = (cutoffDate.getTime() - now.getTime()) / 60_000;
  if (!Number.isFinite(diffMin) || diffMin <= 0 || diffMin > 30) {
    return null;
  }

  let stage: CutoffAlertStage | null = null;
  if (diffMin <= 5) {
    stage = 'pre5';
  } else if (diffMin > 25 && diffMin <= 30) {
    stage = 'pre30';
  }

  if (!stage) return null;

  const cycleKey = buildCutoffCycleKey(cutoffDate);
  const alreadySent = ledger?.cycleKey === cycleKey ? ledger.stages : [];
  if (alreadySent.includes(stage)) {
    return null;
  }

  const cutoffLabel = formatTimeShort(cutoffTimeFormatted);
  const actualRemainingMin = Math.max(1, Math.ceil(diffMin));
  const safeRemaining = Math.max(0, Math.round(remainingMl));
  const remDisplay = mlToDisplay(safeRemaining, volumeUnit);

  if (stage === 'pre30') {
    return {
      cycleKey,
      stage,
      title: `Cutoff in ${actualRemainingMin} min (${cutoffLabel})`,
      body:
        safeRemaining > 0
          ? `${remDisplay} left today — good time to finish a glass before your bedtime taper.`
          : 'Daily goal reached — wrap up any final sips before your bedtime taper.',
      toastMessage: `${actualRemainingMin} min until stop-drinking cutoff (${cutoffLabel})`,
    };
  }

  return {
    cycleKey,
    stage,
    title: `${actualRemainingMin} min until fluid cutoff (${cutoffLabel})`,
    body:
      safeRemaining > 0
        ? `${remDisplay} left today — have one last small sip now, then rest easy.`
        : 'Daily goal is complete — wind down fluids now for deeper uninterrupted sleep.',
    toastMessage: `${actualRemainingMin} min until stop-drinking cutoff (${cutoffLabel})`,
  };
}

export function readCutoffNotifLedger(): CutoffNotifLedger | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(LEDGER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CutoffNotifLedger>;
    if (typeof parsed.cycleKey !== 'string' || !Array.isArray(parsed.stages)) return null;
    const stages = parsed.stages.filter(
      (s): s is CutoffAlertStage => s === 'pre30' || s === 'pre5'
    );
    return {cycleKey: parsed.cycleKey, stages};
  } catch {
    return null;
  }
}

export function recordCutoffNotifSent(
  cycleKey: string,
  stage: CutoffAlertStage
): CutoffNotifLedger {
  const existing = readCutoffNotifLedger();
  const prevStages = existing?.cycleKey === cycleKey ? existing.stages : [];
  const nextStages: CutoffAlertStage[] = prevStages.includes(stage)
    ? prevStages
    : [...prevStages, stage];
  const next: CutoffNotifLedger = {cycleKey, stages: nextStages};
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}
