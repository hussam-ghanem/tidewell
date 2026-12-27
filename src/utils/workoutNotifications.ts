import {formatTimeShort, toDateKey} from './wellnessEngine';

export type WorkoutReminderSlot = 'first' | 'second';

export interface WorkoutNotifLedger {
  dateKey: string;
  slots: WorkoutReminderSlot[];
}

export interface WorkoutReminderTrigger {
  dateKey: string;
  slot: WorkoutReminderSlot;
  title: string;
  body: string;
  toastMessage: string;
}

const LEDGER_STORAGE_KEY = 'tidewell_workout_notif_ledger_v1';

function parseHHmm(hhmm: string | undefined, fallbackH: number, fallbackM: number): {h: number; m: number} {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return {h: fallbackH, m: fallbackM};
  const [hRaw, mRaw] = hhmm.split(':').map((v) => parseInt(v, 10));
  return {
    h: Number.isFinite(hRaw) ? Math.max(0, Math.min(23, hRaw)) : fallbackH,
    m: Number.isFinite(mRaw) ? Math.max(0, Math.min(59, mRaw)) : fallbackM,
  };
}

function slotDateForDay(now: Date, hhmm: string | undefined, fallbackH: number, fallbackM: number): Date {
  const {h, m} = parseHHmm(hhmm, fallbackH, fallbackM);
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  return d;
}

export function evaluateWorkoutReminder(params: {
  enabled: boolean;
  frequency: 'once' | 'twice';
  primaryTimeHHmm?: string;
  secondTimeHHmm?: string;
  workedOutToday: boolean;
  isQuietHours?: boolean;
  now: Date;
  ledger: WorkoutNotifLedger | null;
  trainingDays?: number[]; // Monday = 0; empty means every day
  lastWorkoutDateKey?: string;
}): WorkoutReminderTrigger | null {
  const {
    enabled,
    frequency,
    primaryTimeHHmm = '17:00',
    secondTimeHHmm = '19:30',
    workedOutToday,
    isQuietHours = false,
    now,
    ledger,
  } = params;

  // Auto-stop completely once a workout is logged today
  if (!enabled || workedOutToday || isQuietHours) return null;

  const {trainingDays = [], lastWorkoutDateKey = ''} = params;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isTraining = (d: Date) => trainingDays.includes((d.getDay() + 6) % 7);
  const missed =
    trainingDays.length > 0 && isTraining(yesterday) && lastWorkoutDateKey < toDateKey(yesterday);
  // With a plan: remind on training days, and the day after a missed one
  if (trainingDays.length > 0 && !isTraining(now) && !missed) return null;

  const dateKey = toDateKey(now);
  const alreadySent = ledger?.dateKey === dateKey ? ledger.slots : [];
  const nowMs = now.getTime();
  const maxLateWindowMs = 30 * 60_000;

  const candidates: Array<{slot: WorkoutReminderSlot; timeStr: string; fallbackH: number; fallbackM: number}> = [
    {slot: 'first', timeStr: primaryTimeHHmm, fallbackH: 17, fallbackM: 0},
  ];
  if (frequency === 'twice' && secondTimeHHmm && secondTimeHHmm !== primaryTimeHHmm) {
    candidates.push({slot: 'second', timeStr: secondTimeHHmm, fallbackH: 19, fallbackM: 30});
  }

  for (const c of candidates) {
    if (alreadySent.includes(c.slot)) continue;
    const targetDate = slotDateForDay(now, c.timeStr, c.fallbackH, c.fallbackM);
    const elapsedMs = nowMs - targetDate.getTime();
    // Only trigger on time or within 30m — never fire hours late
    if (elapsedMs >= 0 && elapsedMs <= maxLateWindowMs) {
      const label = formatTimeShort(c.timeStr);
      if (c.slot === 'second') {
        return {
          dateKey,
          slot: 'second',
          title: 'Evening workout check-in',
          body: 'Still time for a quick session or walk before bed. Log it to stop reminders for today.',
          toastMessage: `Workout reminder (${label}) · Log a session to silence for today`,
        };
      }
      if (missed) {
        return {
          dateKey,
          slot: 'first',
          title: 'You missed yesterday',
          body: 'No problem. Your workout is still waiting, so do it today.',
          toastMessage: 'You missed yesterday’s workout. You can do it today.',
        };
      }
      return {
        dateKey,
        slot: 'first',
        title: 'Time to move',
        body: 'No workout logged today yet. Even a short walk counts — reminders stop once you log it.',
        toastMessage: `Workout reminder (${label}) · Log a session to silence for today`,
      };
    }
  }

  return null;
}

export function getNextWorkoutReminderLabel(params: {
  enabled: boolean;
  frequency: 'once' | 'twice';
  primaryTimeHHmm?: string;
  secondTimeHHmm?: string;
  workedOutToday: boolean;
  now: Date;
}): string {
  const {
    enabled,
    frequency,
    primaryTimeHHmm = '17:00',
    secondTimeHHmm = '19:30',
    workedOutToday,
    now,
  } = params;

  if (!enabled) return 'Off';
  if (workedOutToday) {
    return `Done for today · Next tomorrow at ${formatTimeShort(primaryTimeHHmm)}`;
  }

  const slots: Array<{timeStr: string; fallbackH: number; fallbackM: number}> = [
    {timeStr: primaryTimeHHmm, fallbackH: 17, fallbackM: 0},
  ];
  if (frequency === 'twice' && secondTimeHHmm && secondTimeHHmm !== primaryTimeHHmm) {
    slots.push({timeStr: secondTimeHHmm, fallbackH: 19, fallbackM: 30});
  }
  const upcomingToday = slots
    .map((s) => ({
      timeStr: s.timeStr,
      ms: slotDateForDay(now, s.timeStr, s.fallbackH, s.fallbackM).getTime(),
    }))
    .filter((s) => s.ms > now.getTime())
    .sort((a, b) => a.ms - b.ms)[0];

  if (upcomingToday) {
    return `Next today at ${formatTimeShort(upcomingToday.timeStr)}`;
  }
  return `Tomorrow at ${formatTimeShort(primaryTimeHHmm)}`;
}

export function readWorkoutNotifLedger(): WorkoutNotifLedger | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(LEDGER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkoutNotifLedger>;
    if (typeof parsed.dateKey !== 'string' || !Array.isArray(parsed.slots)) return null;
    const slots = parsed.slots.filter(
      (s): s is WorkoutReminderSlot => s === 'first' || s === 'second'
    );
    return {dateKey: parsed.dateKey, slots};
  } catch {
    return null;
  }
}

export function recordWorkoutNotifSent(
  dateKey: string,
  slot: WorkoutReminderSlot
): WorkoutNotifLedger {
  const existing = readWorkoutNotifLedger();
  const prevSlots = existing?.dateKey === dateKey ? existing.slots : [];
  const nextSlots: WorkoutReminderSlot[] = prevSlots.includes(slot)
    ? prevSlots
    : [...prevSlots, slot];
  const next: WorkoutNotifLedger = {dateKey, slots: nextSlots};
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}
