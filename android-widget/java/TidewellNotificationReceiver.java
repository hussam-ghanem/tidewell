package com.tidewell.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.content.ContextCompat;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

public class TidewellNotificationReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID_SOUND = "tidewell_reminders_v2";
    public static final String CHANNEL_ID_SILENT = "tidewell_reminders_silent_v2";
    private static final int NOTIF_ID_HYDRATION = 8001;
    private static final int NOTIF_ID_CUTOFF = 8002;
    private static final int NOTIF_ID_WORKOUT = 8003;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (action == null) return;

        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || Intent.ACTION_DATE_CHANGED.equals(action)
                || TidewellAlarmScheduler.ACTION_CUTOFF_WINDOW_SYNC.equals(action)) {
            TidewellAlarmScheduler.rescheduleAll(context);
            TidewellWidgetProvider.updateAll(context);
            TidewellCompactWidgetProvider.updateAll(context);
            TidewellCircleWidgetProvider.updateAll(context);
            return;
        }

        SharedPreferences p = TidewellAlarmScheduler.prefs(context);
        boolean pushEnabled = p.getBoolean(TidewellAlarmScheduler.KEY_PUSH_ENABLED, false);
        if (!pushEnabled) return;

        long scheduledAtMs = intent.getLongExtra(TidewellAlarmScheduler.EXTRA_SCHEDULED_AT_MS, 0L);
        long cutoffTargetMs = intent.getLongExtra(TidewellAlarmScheduler.EXTRA_CUTOFF_TARGET_MS, 0L);

        if (TidewellAlarmScheduler.ACTION_HYDRATION_REMINDER.equals(action)) {
            handleHydrationReminder(context, p, scheduledAtMs);
        } else if (TidewellAlarmScheduler.ACTION_CUTOFF_PRE_30.equals(action)) {
            handlePreCutoffAlert(context, p, 30, scheduledAtMs, cutoffTargetMs);
        } else if (TidewellAlarmScheduler.ACTION_CUTOFF_PRE_5.equals(action)
                || TidewellAlarmScheduler.ACTION_CUTOFF_ALERT.equals(action)) {
            handlePreCutoffAlert(context, p, 5, scheduledAtMs, cutoffTargetMs);
        } else if (TidewellAlarmScheduler.ACTION_WORKOUT_REMINDER_1.equals(action)) {
            handleWorkoutReminder(context, p, 1, scheduledAtMs);
        } else if (TidewellAlarmScheduler.ACTION_WORKOUT_REMINDER_2.equals(action)) {
            handleWorkoutReminder(context, p, 2, scheduledAtMs);
        }
    }

    private static String formatClockTime(long timeMs) {
        return new SimpleDateFormat("h:mm a", Locale.US).format(new Date(timeMs));
    }

    private long resolveCutoffTargetMs(SharedPreferences p, long nowMs, long passedCutoffTargetMs) {
        if (passedCutoffTargetMs > 0L) return passedCutoffTargetMs;
        int cutoffHH = p.getInt(TidewellAlarmScheduler.KEY_CUTOFF_HH, 22);
        int cutoffMM = p.getInt(TidewellAlarmScheduler.KEY_CUTOFF_MM, 0);
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(nowMs);
        cal.set(Calendar.HOUR_OF_DAY, cutoffHH);
        cal.set(Calendar.MINUTE, cutoffMM);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        long candidate = cal.getTimeInMillis();
        // Handle late-night cutoff shortly after midnight vs evening
        if (candidate - nowMs > 12L * 3_600_000L) {
            cal.add(Calendar.DAY_OF_YEAR, -1);
            return cal.getTimeInMillis();
        }
        if (nowMs - candidate > 12L * 3_600_000L) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
            return cal.getTimeInMillis();
        }
        return candidate;
    }

    private void handleHydrationReminder(Context context, SharedPreferences p, long scheduledAtMs) {
        if (!p.getBoolean(TidewellAlarmScheduler.KEY_REMINDERS_ENABLED, true)) return;

        int intervalMin = Math.max(5, p.getInt(TidewellAlarmScheduler.KEY_INTERVAL_MIN, 60));
        long nowMs = System.currentTimeMillis();
        long pausedUntilMs = p.getLong(TidewellAlarmScheduler.KEY_PAUSED_UNTIL_MS, 0L);

        if (pausedUntilMs > nowMs) {
            TidewellAlarmScheduler.setNextHydrationDueMs(context, pausedUntilMs + 5_000L);
            return;
        }

        TidewellWidgetStore.WidgetSnapshot snap = TidewellWidgetStore.readSnapshot(context);
        if (snap.intakeMl >= snap.goalMl) {
            int wakeHH = p.getInt(TidewellAlarmScheduler.KEY_WAKE_HH, 7);
            int wakeMM = p.getInt(TidewellAlarmScheduler.KEY_WAKE_MM, 0);
            long tomorrowWake = TidewellAlarmScheduler.nextDailyTimestampMs(wakeHH, wakeMM, nowMs);
            TidewellAlarmScheduler.setNextHydrationDueMs(context, tomorrowWake + intervalMin * 60_000L);
            return;
        }

        if (TidewellAlarmScheduler.isQuietSleepOrCutoffWindow(context)) {
            int wakeHH = p.getInt(TidewellAlarmScheduler.KEY_WAKE_HH, 7);
            int wakeMM = p.getInt(TidewellAlarmScheduler.KEY_WAKE_MM, 0);
            long nextWake = TidewellAlarmScheduler.nextDailyTimestampMs(wakeHH, wakeMM, nowMs);
            TidewellAlarmScheduler.setNextHydrationDueMs(context, nextWake + intervalMin * 60_000L);
            return;
        }

        if (TidewellAlarmScheduler.skipForSmartPace(context, snap.intakeMl, snap.goalMl)) {
            TidewellAlarmScheduler.setNextHydrationDueMs(context, nowMs + intervalMin * 60_000L);
            return;
        }

        String intakeStr = TidewellWidgetStore.formatVolume(snap.intakeMl, snap.unit, true);
        String goalStr = TidewellWidgetStore.formatVolume(snap.goalMl, snap.unit, true);
        boolean soundOn = p.getBoolean(TidewellAlarmScheduler.KEY_SOUND_ENABLED, true);

        boolean delayed = scheduledAtMs > 0L && (nowMs - scheduledAtMs) >= 10L * 60_000L;
        long displayWhenMs = scheduledAtMs > 0L && scheduledAtMs <= nowMs ? scheduledAtMs : nowMs;
        String body = "You're at " + intakeStr + " / " + goalStr + " (" + snap.percent + "%). Have a glass of water!";
        if (delayed) {
            body = body + " (Due " + formatClockTime(scheduledAtMs) + " · phone delayed alert)";
        }

        postNotification(
                context,
                NOTIF_ID_HYDRATION,
                "Time to Hydrate",
                body,
                soundOn,
                displayWhenMs
        );

        TidewellAlarmScheduler.setLastNativeHydrationSentMs(context, nowMs);
        TidewellAlarmScheduler.setNextHydrationDueMs(context, nowMs + intervalMin * 60_000L);
    }

    private void handlePreCutoffAlert(
            Context context,
            SharedPreferences p,
            int minutesBefore,
            long scheduledAtMs,
            long passedCutoffTargetMs
    ) {
        if (!p.getBoolean(TidewellAlarmScheduler.KEY_CUTOFF_ENABLED, true)) {
            TidewellAlarmScheduler.rescheduleAll(context);
            return;
        }

        long nowMs = System.currentTimeMillis();
        long actualCutoffMs = resolveCutoffTargetMs(p, nowMs, passedCutoffTargetMs);
        long remainingMs = actualCutoffMs - nowMs;

        // STRICT STALENESS GUARD: Never fire a "cutoff in X min" alert after cutoff has already passed
        // (e.g., when Android Doze/MIUI delayed the alarm until the user unlocked their phone later at night).
        if (remainingMs <= 0L) {
            TidewellAlarmScheduler.rescheduleAll(context);
            return;
        }

        int actualRemainingMin = Math.max(1, (int) Math.ceil(remainingMs / 60_000.0));
        String cutoffLabel = p.getString(TidewellAlarmScheduler.KEY_CUTOFF_LABEL, "10:00 PM");
        String cycleKey = TidewellWidgetStore.todayDateKey() + "@" + cutoffLabel;
        String prefKey = minutesBefore >= 20
                ? TidewellAlarmScheduler.KEY_LAST_PRE30_CYCLE
                : TidewellAlarmScheduler.KEY_LAST_PRE5_CYCLE;

        // If the 30m warning arrived so late that we're already inside the final 7m window,
        // coalesce cleanly into the final warning and mark both sent so we never double-ping.
        if (minutesBefore >= 20 && actualRemainingMin <= 7) {
            if (cycleKey.equals(p.getString(TidewellAlarmScheduler.KEY_LAST_PRE5_CYCLE, ""))) {
                TidewellAlarmScheduler.rescheduleAll(context);
                return;
            }
            p.edit()
                    .putString(TidewellAlarmScheduler.KEY_LAST_PRE30_CYCLE, cycleKey)
                    .putString(TidewellAlarmScheduler.KEY_LAST_PRE5_CYCLE, cycleKey)
                    .commit();
            minutesBefore = 5;
        } else {
            if (cycleKey.equals(p.getString(prefKey, ""))) {
                TidewellAlarmScheduler.rescheduleAll(context);
                return;
            }
            p.edit().putString(prefKey, cycleKey).commit();
        }

        TidewellWidgetStore.WidgetSnapshot snap = TidewellWidgetStore.readSnapshot(context);
        int remainingMl = Math.max(0, snap.goalMl - snap.intakeMl);
        boolean soundOn = p.getBoolean(TidewellAlarmScheduler.KEY_SOUND_ENABLED, true);

        String title;
        String body;
        if (minutesBefore >= 20) {
            title = "Cutoff in " + actualRemainingMin + " min (" + cutoffLabel + ")";
            if (remainingMl > 0) {
                body = TidewellWidgetStore.formatVolume(remainingMl, snap.unit, true)
                        + " left today — good time to finish a glass before your bedtime taper.";
            } else {
                body = "Daily goal reached — wrap up any final sips before your bedtime taper.";
            }
        } else {
            title = actualRemainingMin + " min until fluid cutoff (" + cutoffLabel + ")";
            if (remainingMl > 0) {
                body = TidewellWidgetStore.formatVolume(remainingMl, snap.unit, true)
                        + " left today — take one last small sip now, then rest easy.";
            } else {
                body = "Daily goal is complete — wind down fluids now for deeper uninterrupted sleep.";
            }
        }

        boolean delayed = scheduledAtMs > 0L && (nowMs - scheduledAtMs) >= 3L * 60_000L;
        if (delayed) {
            body = body + " (Due " + formatClockTime(scheduledAtMs) + ")";
        }
        long displayWhenMs = scheduledAtMs > 0L && scheduledAtMs <= nowMs ? scheduledAtMs : nowMs;

        postNotification(
                context,
                NOTIF_ID_CUTOFF,
                title,
                body,
                soundOn,
                displayWhenMs
        );

        // Schedule next day's cycle
        TidewellAlarmScheduler.rescheduleAll(context);
    }

    private static boolean isTrainingDay(int mask, Calendar day) {
        int mondayBased = (day.get(Calendar.DAY_OF_WEEK) + 5) % 7;
        return (mask & (1 << mondayBased)) != 0;
    }

    private void handleWorkoutReminder(Context context, SharedPreferences p, int slot, long scheduledAtMs) {
        if (!p.getBoolean(TidewellAlarmScheduler.KEY_WORKOUT_ENABLED, false)) {
            TidewellAlarmScheduler.rescheduleAll(context);
            return;
        }

        String todayKey = TidewellWidgetStore.todayDateKey();
        String lastWorkoutKey = p.getString(TidewellAlarmScheduler.KEY_LAST_WORKOUT_DATE, "");
        // Auto-stop once user has logged a workout today
        if (todayKey.equals(lastWorkoutKey)) {
            TidewellAlarmScheduler.rescheduleAll(context);
            return;
        }

        // Skip if quiet bedtime/cutoff hours already started
        if (TidewellAlarmScheduler.isQuietSleepOrCutoffWindow(context)) {
            TidewellAlarmScheduler.rescheduleAll(context);
            return;
        }

        // With a training plan: remind on training days, and the day after a missed one
        int mask = p.getInt(TidewellAlarmScheduler.KEY_WORKOUT_DAYS_MASK, 0);
        Calendar yesterday = Calendar.getInstance();
        yesterday.add(Calendar.DAY_OF_MONTH, -1);
        String yesterdayKey = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(yesterday.getTime());
        boolean missed = mask != 0 && isTrainingDay(mask, yesterday)
                && lastWorkoutKey.compareTo(yesterdayKey) < 0;
        if (mask != 0 && !missed && !isTrainingDay(mask, Calendar.getInstance())) {
            TidewellAlarmScheduler.rescheduleAll(context);
            return;
        }

        long nowMs = System.currentTimeMillis();
        // Drop stale workout alerts delayed over 60 min past their scheduled slot
        if (scheduledAtMs > 0L && (nowMs - scheduledAtMs) > 60L * 60_000L) {
            TidewellAlarmScheduler.rescheduleAll(context);
            return;
        }

        String sentKey = slot == 2
                ? TidewellAlarmScheduler.KEY_LAST_WORKOUT_SLOT2_DATE
                : TidewellAlarmScheduler.KEY_LAST_WORKOUT_SLOT1_DATE;
        if (todayKey.equals(p.getString(sentKey, ""))) {
            TidewellAlarmScheduler.rescheduleAll(context);
            return;
        }
        p.edit().putString(sentKey, todayKey).commit();

        boolean soundOn = p.getBoolean(TidewellAlarmScheduler.KEY_SOUND_ENABLED, true);
        boolean delayed = scheduledAtMs > 0L && (nowMs - scheduledAtMs) >= 10L * 60_000L;
        long displayWhenMs = scheduledAtMs > 0L && scheduledAtMs <= nowMs ? scheduledAtMs : nowMs;

        String title = slot == 2 ? "Evening workout check-in" : "Time to move";
        String body = slot == 2
                ? "Still time for a quick session or walk before bed. Log it to stop reminders for today."
                : "No workout logged today yet. Even a short walk counts — reminders stop once you log it.";
        if (missed && slot != 2) {
            title = "You missed yesterday";
            body = "No problem. Your workout is still waiting, so do it today.";
        }
        if (delayed) {
            body = body + " (Due " + formatClockTime(scheduledAtMs) + ")";
        }

        postNotification(
                context,
                NOTIF_ID_WORKOUT,
                title,
                body,
                soundOn,
                displayWhenMs
        );

        TidewellAlarmScheduler.rescheduleAll(context);
    }

    public static void postNotification(
            Context context,
            int notificationId,
            String title,
            String body,
            boolean withSound
    ) {
        postNotification(context, notificationId, title, body, withSound, System.currentTimeMillis());
    }

    @SuppressWarnings("deprecation")
    public static void postNotification(
            Context context,
            int notificationId,
            String title,
            String body,
            boolean withSound,
            long whenMs
    ) {
        if (Build.VERSION.SDK_INT >= 33) {
            int perm = ContextCompat.checkSelfPermission(context, "android.permission.POST_NOTIFICATIONS");
            if (perm != PackageManager.PERMISSION_GRANTED) return;
        }

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        String channelId = withSound ? CHANNEL_ID_SOUND : CHANNEL_ID_SILENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    channelId,
                    withSound ? "Tidewell Reminders" : "Tidewell Reminders (Silent)",
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Hydration nudges, workout check-ins, and pre-cutoff alerts");
            channel.enableVibration(true);
            if (!withSound) {
                channel.setSound(null, null);
            }
            nm.createNotificationChannel(channel);
        }

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent pendingIntent = PendingIntent.getActivity(context, notificationId, openIntent, flags);

        int iconRes = context.getApplicationInfo().icon != 0
                ? context.getApplicationInfo().icon
                : android.R.drawable.ic_popup_reminder;

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(context, channelId)
                : new Notification.Builder(context);

        long safeWhen = whenMs > 0L ? whenMs : System.currentTimeMillis();
        builder.setSmallIcon(iconRes)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setOnlyAlertOnce(false)
                .setWhen(safeWhen)
                .setShowWhen(true)
                .setContentIntent(pendingIntent);

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            builder.setPriority(Notification.PRIORITY_HIGH);
            if (withSound) {
                builder.setDefaults(Notification.DEFAULT_ALL);
            } else {
                builder.setDefaults(Notification.DEFAULT_VIBRATE);
            }
        }

        // Cancel existing notification with same ID so Xiaomi/HyperOS re-alerts & wakes banner cleanly
        nm.cancel(notificationId);
        nm.notify(notificationId, builder.build());
    }
}
