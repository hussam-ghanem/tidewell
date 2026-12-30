package com.tidewell.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.PowerManager;
import java.util.Calendar;

public final class TidewellAlarmScheduler {
    private static final String PREFS_NAME = "tidewell_widget_prefs";

    public static final String ACTION_HYDRATION_REMINDER = "com.tidewell.app.ACTION_HYDRATION_REMINDER";
    public static final String ACTION_CUTOFF_ALERT = "com.tidewell.app.ACTION_CUTOFF_ALERT";
    public static final String ACTION_CUTOFF_PRE_30 = "com.tidewell.app.ACTION_CUTOFF_PRE_30";
    public static final String ACTION_CUTOFF_PRE_5 = "com.tidewell.app.ACTION_CUTOFF_PRE_5";
    public static final String ACTION_CUTOFF_WINDOW_SYNC = "com.tidewell.app.ACTION_CUTOFF_WINDOW_SYNC";
    public static final String ACTION_WORKOUT_REMINDER_1 = "com.tidewell.app.ACTION_WORKOUT_REMINDER_1";
    public static final String ACTION_WORKOUT_REMINDER_2 = "com.tidewell.app.ACTION_WORKOUT_REMINDER_2";

    public static final String EXTRA_SCHEDULED_AT_MS = "extra_scheduled_at_ms";
    public static final String EXTRA_CUTOFF_TARGET_MS = "extra_cutoff_target_ms";

    private static final int REQ_HYDRATION = 7001;
    private static final int REQ_CUTOFF_PRE_30 = 7002;
    private static final int REQ_CUTOFF_PRE_5 = 7003;
    private static final int REQ_CUTOFF_SYNC = 7004;
    private static final int REQ_WORKOUT_1 = 7005;
    private static final int REQ_WORKOUT_2 = 7006;

    static final String KEY_PUSH_ENABLED = "push_notifications_enabled";
    static final String KEY_REMINDERS_ENABLED = "reminders_enabled";
    static final String KEY_CUTOFF_ENABLED = "cutoff_alert_enabled";
    static final String KEY_INTERVAL_MIN = "reminder_interval_min";
    static final String KEY_RESPECT_SLEEP = "respect_sleep_hours";
    static final String KEY_SOUND_ENABLED = "sound_enabled";
    static final String KEY_PAUSED_UNTIL_MS = "paused_until_ms";
    static final String KEY_NEXT_REMINDER_DUE_MS = "next_reminder_due_ms";
    static final String KEY_LAST_NATIVE_HYDRATION_SENT_MS = "last_native_hydration_sent_ms";
    static final String KEY_CUTOFF_HH = "cutoff_hh";
    static final String KEY_CUTOFF_MM = "cutoff_mm";
    static final String KEY_CUTOFF_BEFORE_MIN = "cutoff_before_min";
    static final String KEY_CUTOFF_LABEL = "cutoff_time_label";
    static final String KEY_WAKE_HH = "wake_hh";
    static final String KEY_WAKE_MM = "wake_mm";
    static final String KEY_BED_HH = "bed_hh";
    static final String KEY_BED_MM = "bed_mm";
    static final String KEY_LAST_PRE30_CYCLE = "last_cutoff_pre30_cycle";
    static final String KEY_LAST_PRE5_CYCLE = "last_cutoff_pre5_cycle";
    static final String KEY_WORKOUT_ENABLED = "workout_reminder_enabled";
    static final String KEY_WORKOUT_TWICE = "workout_reminder_twice";
    static final String KEY_WORKOUT_HH_1 = "workout_hh_1";
    static final String KEY_WORKOUT_MM_1 = "workout_mm_1";
    static final String KEY_WORKOUT_HH_2 = "workout_hh_2";
    static final String KEY_WORKOUT_MM_2 = "workout_mm_2";
    static final String KEY_LAST_WORKOUT_DATE = "last_workout_date_key";
    static final String KEY_WORKOUT_DAYS_MASK = "workout_days_mask"; // bit 0 = Monday
    static final String KEY_LAST_WORKOUT_SLOT1_DATE = "last_workout_slot1_date";
    static final String KEY_LAST_WORKOUT_SLOT2_DATE = "last_workout_slot2_date";

    private TidewellAlarmScheduler() {}

    static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static long getLastNativeHydrationSentMs(Context context) {
        return prefs(context).getLong(KEY_LAST_NATIVE_HYDRATION_SENT_MS, 0L);
    }

    public static void setLastNativeHydrationSentMs(Context context, long tsMs) {
        prefs(context).edit().putLong(KEY_LAST_NATIVE_HYDRATION_SENT_MS, tsMs).commit();
    }

    public static long getNextHydrationDueMs(Context context) {
        return prefs(context).getLong(KEY_NEXT_REMINDER_DUE_MS, 0L);
    }

    public static boolean canScheduleExactAlarms(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    public static boolean isIgnoringBatteryOptimizations(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName());
    }

    public static synchronized void updateScheduleAndReschedule(
            Context context,
            boolean pushEnabled,
            boolean remindersEnabled,
            boolean cutoffEnabled,
            int intervalMin,
            boolean respectSleepHours,
            boolean soundEnabled,
            long pausedUntilMs,
            long nextReminderDueMs,
            int cutoffHour,
            int cutoffMin,
            int cutoffBeforeBedMin,
            String cutoffTimeLabel,
            int wakeHour,
            int wakeMin,
            int bedHour,
            int bedMin
    ) {
        SharedPreferences p = prefs(context);
        updateScheduleAndReschedule(
                context,
                pushEnabled,
                remindersEnabled,
                cutoffEnabled,
                intervalMin,
                respectSleepHours,
                soundEnabled,
                pausedUntilMs,
                nextReminderDueMs,
                cutoffHour,
                cutoffMin,
                cutoffBeforeBedMin,
                cutoffTimeLabel,
                wakeHour,
                wakeMin,
                bedHour,
                bedMin,
                p.getBoolean(KEY_WORKOUT_ENABLED, false),
                p.getBoolean(KEY_WORKOUT_TWICE, false),
                p.getInt(KEY_WORKOUT_HH_1, 17),
                p.getInt(KEY_WORKOUT_MM_1, 0),
                p.getInt(KEY_WORKOUT_HH_2, 19),
                p.getInt(KEY_WORKOUT_MM_2, 30),
                p.getString(KEY_LAST_WORKOUT_DATE, "")
        );
    }

    public static synchronized void updateScheduleAndReschedule(
            Context context,
            boolean pushEnabled,
            boolean remindersEnabled,
            boolean cutoffEnabled,
            int intervalMin,
            boolean respectSleepHours,
            boolean soundEnabled,
            long pausedUntilMs,
            long nextReminderDueMs,
            int cutoffHour,
            int cutoffMin,
            int cutoffBeforeBedMin,
            String cutoffTimeLabel,
            int wakeHour,
            int wakeMin,
            int bedHour,
            int bedMin,
            boolean workoutReminderEnabled,
            boolean workoutReminderTwice,
            int workoutHour1,
            int workoutMin1,
            int workoutHour2,
            int workoutMin2,
            String lastWorkoutDateKey
    ) {
        SharedPreferences p = prefs(context);
        long nowMs = System.currentTimeMillis();
        int safeInterval = Math.max(5, Math.min(360, intervalMin));
        long existingDue = p.getLong(KEY_NEXT_REMINDER_DUE_MS, 0L);
        long lastNativeSent = p.getLong(KEY_LAST_NATIVE_HYDRATION_SENT_MS, 0L);

        // Preserve valid upcoming native alarm if JS sent a stale timestamp or native fired more recently
        long effectiveDue = nextReminderDueMs;
        if (existingDue > nowMs + 15_000L
                && existingDue <= nowMs + (safeInterval * 60_000L)
                && (nextReminderDueMs <= nowMs + 15_000L
                    || lastNativeSent + (safeInterval * 60_000L) > nextReminderDueMs + 15_000L)) {
            effectiveDue = existingDue;
        }

        p.edit()
                .putBoolean(KEY_PUSH_ENABLED, pushEnabled)
                .putBoolean(KEY_REMINDERS_ENABLED, remindersEnabled)
                .putBoolean(KEY_CUTOFF_ENABLED, cutoffEnabled)
                .putInt(KEY_INTERVAL_MIN, safeInterval)
                .putBoolean(KEY_RESPECT_SLEEP, respectSleepHours)
                .putBoolean(KEY_SOUND_ENABLED, soundEnabled)
                .putLong(KEY_PAUSED_UNTIL_MS, pausedUntilMs)
                .putLong(KEY_NEXT_REMINDER_DUE_MS, effectiveDue)
                .putInt(KEY_CUTOFF_HH, clampHour(cutoffHour))
                .putInt(KEY_CUTOFF_MM, clampMinute(cutoffMin))
                .putInt(KEY_CUTOFF_BEFORE_MIN, Math.max(5, cutoffBeforeBedMin))
                .putString(KEY_CUTOFF_LABEL, cutoffTimeLabel != null ? cutoffTimeLabel : "10:00 PM")
                .putInt(KEY_WAKE_HH, clampHour(wakeHour))
                .putInt(KEY_WAKE_MM, clampMinute(wakeMin))
                .putInt(KEY_BED_HH, clampHour(bedHour))
                .putInt(KEY_BED_MM, clampMinute(bedMin))
                .putBoolean(KEY_WORKOUT_ENABLED, workoutReminderEnabled)
                .putBoolean(KEY_WORKOUT_TWICE, workoutReminderTwice)
                .putInt(KEY_WORKOUT_HH_1, clampHour(workoutHour1))
                .putInt(KEY_WORKOUT_MM_1, clampMinute(workoutMin1))
                .putInt(KEY_WORKOUT_HH_2, clampHour(workoutHour2))
                .putInt(KEY_WORKOUT_MM_2, clampMinute(workoutMin2))
                .putString(KEY_LAST_WORKOUT_DATE, lastWorkoutDateKey != null ? lastWorkoutDateKey : "")
                .commit();

        rescheduleAll(context);
    }

    public static void setTrainingDays(Context context, int mask) {
        prefs(context).edit().putInt(KEY_WORKOUT_DAYS_MASK, mask).commit();
    }

    public static synchronized void onWaterLoggedFromWidget(Context context) {
        SharedPreferences p = prefs(context);
        if (!p.getBoolean(KEY_PUSH_ENABLED, false) || !p.getBoolean(KEY_REMINDERS_ENABLED, true)) {
            return;
        }
        int intervalMin = Math.max(5, p.getInt(KEY_INTERVAL_MIN, 60));
        long nowMs = System.currentTimeMillis();
        setLastNativeHydrationSentMs(context, nowMs);
        setNextHydrationDueMs(context, nowMs + (intervalMin * 60_000L));
    }

    public static synchronized void setNextHydrationDueMs(Context context, long dueMs) {
        prefs(context).edit().putLong(KEY_NEXT_REMINDER_DUE_MS, dueMs).commit();
        rescheduleAll(context);
    }

    public static synchronized void rescheduleAll(Context context) {
        SharedPreferences p = prefs(context);
        boolean pushEnabled = p.getBoolean(KEY_PUSH_ENABLED, false);
        boolean remindersEnabled = p.getBoolean(KEY_REMINDERS_ENABLED, true);
        boolean cutoffEnabled = p.getBoolean(KEY_CUTOFF_ENABLED, true);

        long nowMs = System.currentTimeMillis();

        // 1. Schedule Hydration Reminder Alarm
        if (pushEnabled && remindersEnabled) {
            int intervalMin = Math.max(5, p.getInt(KEY_INTERVAL_MIN, 60));
            long pausedUntilMs = p.getLong(KEY_PAUSED_UNTIL_MS, 0L);
            long storedDueMs = p.getLong(KEY_NEXT_REMINDER_DUE_MS, 0L);

            long triggerAt = storedDueMs > nowMs + 15_000L
                    ? storedDueMs
                    : nowMs + (intervalMin * 60_000L);

            if (pausedUntilMs > triggerAt) {
                triggerAt = pausedUntilMs + 5_000L;
            }

            TidewellWidgetStore.WidgetSnapshot snap = TidewellWidgetStore.readSnapshot(context);
            if (snap.intakeMl >= snap.goalMl) {
                int wakeHH = p.getInt(KEY_WAKE_HH, 7);
                int wakeMM = p.getInt(KEY_WAKE_MM, 0);
                triggerAt = nextDailyTimestampMs(wakeHH, wakeMM, nowMs) + (intervalMin * 60_000L);
            }

            if (storedDueMs != triggerAt) {
                p.edit().putLong(KEY_NEXT_REMINDER_DUE_MS, triggerAt).commit();
            }
            scheduleAlarm(context, REQ_HYDRATION, ACTION_HYDRATION_REMINDER, triggerAt, 0L);
        } else {
            cancelAlarm(context, REQ_HYDRATION, ACTION_HYDRATION_REMINDER);
        }

        // 2. Schedule Pre-Cutoff Warnings (30m & 5m before cutoff) + Silent Widget Sync at Cutoff
        int cutoffHH = p.getInt(KEY_CUTOFF_HH, 22);
        int cutoffMM = p.getInt(KEY_CUTOFF_MM, 0);
        if (pushEnabled && cutoffEnabled) {
            long pre30At = nextDailyTimestampWithOffsetMs(cutoffHH, cutoffMM, -30, nowMs + 30_000L);
            long pre30CutoffTarget = pre30At + 30L * 60_000L;
            long pre5At = nextDailyTimestampWithOffsetMs(cutoffHH, cutoffMM, -5, nowMs + 30_000L);
            long pre5CutoffTarget = pre5At + 5L * 60_000L;
            scheduleAlarm(context, REQ_CUTOFF_PRE_30, ACTION_CUTOFF_PRE_30, pre30At, pre30CutoffTarget);
            scheduleAlarm(context, REQ_CUTOFF_PRE_5, ACTION_CUTOFF_PRE_5, pre5At, pre5CutoffTarget);
        } else {
            cancelAlarm(context, REQ_CUTOFF_PRE_30, ACTION_CUTOFF_PRE_30);
            cancelAlarm(context, REQ_CUTOFF_PRE_5, ACTION_CUTOFF_PRE_5);
        }

        // Always keep widget cutoff active status in sync right when cutoff window opens (no notification)
        long syncAt = nextDailyTimestampWithOffsetMs(cutoffHH, cutoffMM, 0, nowMs + 30_000L);
        scheduleAlarm(context, REQ_CUTOFF_SYNC, ACTION_CUTOFF_WINDOW_SYNC, syncAt, syncAt);

        // 3. Schedule Workout Reminders (1x or 2x/day) — automatically skip remaining reminders today if already worked out
        boolean workoutEnabled = p.getBoolean(KEY_WORKOUT_ENABLED, false);
        if (pushEnabled && workoutEnabled) {
            String todayKey = TidewellWidgetStore.todayDateKey();
            String lastWorkoutKey = p.getString(KEY_LAST_WORKOUT_DATE, "");
            boolean workedOutToday = todayKey.equals(lastWorkoutKey);

            long workoutAfterMs = workedOutToday ? startOfTomorrowMs(nowMs) : nowMs + 30_000L;
            int wHH1 = p.getInt(KEY_WORKOUT_HH_1, 17);
            int wMM1 = p.getInt(KEY_WORKOUT_MM_1, 0);
            long wAt1 = nextDailyTimestampWithOffsetMs(wHH1, wMM1, 0, workoutAfterMs);
            scheduleAlarm(context, REQ_WORKOUT_1, ACTION_WORKOUT_REMINDER_1, wAt1, 0L);

            boolean workoutTwice = p.getBoolean(KEY_WORKOUT_TWICE, false);
            int wHH2 = p.getInt(KEY_WORKOUT_HH_2, 19);
            int wMM2 = p.getInt(KEY_WORKOUT_MM_2, 30);
            if (workoutTwice && (wHH1 != wHH2 || wMM1 != wMM2)) {
                long wAt2 = nextDailyTimestampWithOffsetMs(wHH2, wMM2, 0, workoutAfterMs);
                scheduleAlarm(context, REQ_WORKOUT_2, ACTION_WORKOUT_REMINDER_2, wAt2, 0L);
            } else {
                cancelAlarm(context, REQ_WORKOUT_2, ACTION_WORKOUT_REMINDER_2);
            }
        } else {
            cancelAlarm(context, REQ_WORKOUT_1, ACTION_WORKOUT_REMINDER_1);
            cancelAlarm(context, REQ_WORKOUT_2, ACTION_WORKOUT_REMINDER_2);
        }
    }

    private static long startOfTomorrowMs(long nowMs) {
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(nowMs);
        cal.add(Calendar.DAY_OF_YEAR, 1);
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        return cal.getTimeInMillis();
    }

    public static long nextDailyTimestampMs(int hour24, int minute, long afterMs) {
        return nextDailyTimestampWithOffsetMs(hour24, minute, 0, afterMs);
    }

    public static long nextDailyTimestampWithOffsetMs(int hour24, int minute, int offsetMin, long afterMs) {
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(afterMs);
        cal.set(Calendar.HOUR_OF_DAY, clampHour(hour24));
        cal.set(Calendar.MINUTE, clampMinute(minute));
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (offsetMin != 0) {
            cal.add(Calendar.MINUTE, offsetMin);
        }
        while (cal.getTimeInMillis() <= afterMs) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }
        return cal.getTimeInMillis();
    }

    static void setSmartPace(Context context, boolean smart) {
        prefs(context).edit().putBoolean("smart_pace", smart).apply();
    }

    /** "Smart pace": only remind when at least 100 ml behind a steady pace from wake-up to cutoff. */
    static boolean skipForSmartPace(Context context, int intakeMl, int goalMl) {
        SharedPreferences p = prefs(context);
        if (!p.getBoolean("smart_pace", false)) return false;
        int wake = p.getInt(KEY_WAKE_HH, 7) * 60 + p.getInt(KEY_WAKE_MM, 0);
        int cutoff = p.getInt(KEY_CUTOFF_HH, 22) * 60 + p.getInt(KEY_CUTOFF_MM, 0);
        if (cutoff <= wake) cutoff += 1440;
        Calendar c = Calendar.getInstance();
        int now = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
        if (now < wake) now += 1440;
        double part = Math.min(1.0, (now - wake) / (double) Math.max(60, cutoff - wake));
        return goalMl * part - intakeMl < 100;
    }

    public static boolean isQuietSleepOrCutoffWindow(Context context) {
        SharedPreferences p = prefs(context);
        if (!p.getBoolean(KEY_RESPECT_SLEEP, true)) return false;

        int cutoffHH = p.getInt(KEY_CUTOFF_HH, 22);
        int cutoffMM = p.getInt(KEY_CUTOFF_MM, 0);
        int wakeHH = p.getInt(KEY_WAKE_HH, 7);
        int wakeMM = p.getInt(KEY_WAKE_MM, 0);

        Calendar now = Calendar.getInstance();
        int nowMin = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
        int cutoffTotal = cutoffHH * 60 + cutoffMM;
        int wakeTotal = wakeHH * 60 + wakeMM;

        if (cutoffTotal > wakeTotal) {
            return nowMin >= cutoffTotal || nowMin < wakeTotal;
        }
        return nowMin >= cutoffTotal && nowMin < wakeTotal;
    }

    public static boolean isCutoffWindowActive(Context context) {
        SharedPreferences p = prefs(context);
        if (!p.getBoolean(KEY_CUTOFF_ENABLED, true)) return false;

        int cutoffHH = p.getInt(KEY_CUTOFF_HH, 22);
        int cutoffMM = p.getInt(KEY_CUTOFF_MM, 0);
        int bedHH = p.getInt(KEY_BED_HH, 23);
        int bedMM = p.getInt(KEY_BED_MM, 0);

        Calendar now = Calendar.getInstance();
        int nowMin = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
        int cutoffTotal = cutoffHH * 60 + cutoffMM;
        int bedTotal = bedHH * 60 + bedMM;

        if (cutoffTotal == bedTotal) return false;
        if (cutoffTotal < bedTotal) {
            return nowMin >= cutoffTotal && nowMin < bedTotal;
        }
        return nowMin >= cutoffTotal || nowMin < bedTotal;
    }

    private static PendingIntent alarmPendingIntent(
            Context context,
            int requestCode,
            String action,
            long scheduledAtMs,
            long cutoffTargetMs
    ) {
        Intent intent = new Intent(context, TidewellNotificationReceiver.class);
        intent.setAction(action);
        intent.addFlags(Intent.FLAG_RECEIVER_FOREGROUND | Intent.FLAG_INCLUDE_STOPPED_PACKAGES);
        if (scheduledAtMs > 0L) {
            intent.putExtra(EXTRA_SCHEDULED_AT_MS, scheduledAtMs);
        }
        if (cutoffTargetMs > 0L) {
            intent.putExtra(EXTRA_CUTOFF_TARGET_MS, cutoffTargetMs);
        }
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                : PendingIntent.FLAG_UPDATE_CURRENT;
        return PendingIntent.getBroadcast(context, requestCode, intent, flags);
    }

    private static void scheduleAlarm(
            Context context,
            int requestCode,
            String action,
            long triggerAtMs,
            long cutoffTargetMs
    ) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = alarmPendingIntent(context, requestCode, action, triggerAtMs, cutoffTargetMs);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (am.canScheduleExactAlarms()) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                } else {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
            }
        } catch (SecurityException e) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
            }
        }
    }

    private static void cancelAlarm(Context context, int requestCode, String action) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = alarmPendingIntent(context, requestCode, action, 0L, 0L);
        am.cancel(pi);
    }

    private static int clampHour(int h) {
        return Math.max(0, Math.min(23, h));
    }

    private static int clampMinute(int m) {
        return Math.max(0, Math.min(59, m));
    }
}
