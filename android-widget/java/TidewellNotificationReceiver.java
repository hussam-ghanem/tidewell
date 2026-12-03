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

public class TidewellNotificationReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID_SOUND = "tidewell_reminders_v2";
    public static final String CHANNEL_ID_SILENT = "tidewell_reminders_silent_v2";
    private static final int NOTIF_ID_HYDRATION = 8001;
    private static final int NOTIF_ID_CUTOFF = 8002;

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

        if (TidewellAlarmScheduler.ACTION_HYDRATION_REMINDER.equals(action)) {
            handleHydrationReminder(context, p);
        } else if (TidewellAlarmScheduler.ACTION_CUTOFF_PRE_30.equals(action)) {
            handlePreCutoffAlert(context, p, 30);
        } else if (TidewellAlarmScheduler.ACTION_CUTOFF_PRE_5.equals(action)
                || TidewellAlarmScheduler.ACTION_CUTOFF_ALERT.equals(action)) {
            handlePreCutoffAlert(context, p, 5);
        }
    }

    private void handleHydrationReminder(Context context, SharedPreferences p) {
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

        String intakeStr = TidewellWidgetStore.formatVolume(snap.intakeMl, snap.unit, true);
        String goalStr = TidewellWidgetStore.formatVolume(snap.goalMl, snap.unit, true);
        boolean soundOn = p.getBoolean(TidewellAlarmScheduler.KEY_SOUND_ENABLED, true);

        postNotification(
                context,
                NOTIF_ID_HYDRATION,
                "Time to Hydrate",
                "You're at " + intakeStr + " / " + goalStr + " (" + snap.percent + "%). Have a glass of water!",
                soundOn
        );

        TidewellAlarmScheduler.setLastNativeHydrationSentMs(context, nowMs);
        TidewellAlarmScheduler.setNextHydrationDueMs(context, nowMs + intervalMin * 60_000L);
    }

    private void handlePreCutoffAlert(Context context, SharedPreferences p, int minutesBefore) {
        if (!p.getBoolean(TidewellAlarmScheduler.KEY_CUTOFF_ENABLED, true)) {
            TidewellAlarmScheduler.rescheduleAll(context);
            return;
        }

        String cutoffLabel = p.getString(TidewellAlarmScheduler.KEY_CUTOFF_LABEL, "10:00 PM");
        String cycleKey = TidewellWidgetStore.todayDateKey() + "@" + cutoffLabel;
        String prefKey = minutesBefore >= 20
                ? TidewellAlarmScheduler.KEY_LAST_PRE30_CYCLE
                : TidewellAlarmScheduler.KEY_LAST_PRE5_CYCLE;

        // Guarantee strictly once per cycle even if alarms are rescheduled or time jumps
        if (cycleKey.equals(p.getString(prefKey, ""))) {
            TidewellAlarmScheduler.rescheduleAll(context);
            return;
        }
        p.edit().putString(prefKey, cycleKey).commit();

        TidewellWidgetStore.WidgetSnapshot snap = TidewellWidgetStore.readSnapshot(context);
        int remainingMl = Math.max(0, snap.goalMl - snap.intakeMl);
        boolean soundOn = p.getBoolean(TidewellAlarmScheduler.KEY_SOUND_ENABLED, true);

        String title;
        String body;
        if (minutesBefore >= 20) {
            title = "Cutoff in 30 min (" + cutoffLabel + ")";
            if (remainingMl > 0) {
                body = TidewellWidgetStore.formatVolume(remainingMl, snap.unit, true)
                        + " left today — good time to finish a glass before your bedtime taper.";
            } else {
                body = "Daily goal reached — wrap up any final sips before your bedtime taper.";
            }
        } else {
            title = "5 min until fluid cutoff (" + cutoffLabel + ")";
            if (remainingMl > 0) {
                body = TidewellWidgetStore.formatVolume(remainingMl, snap.unit, true)
                        + " left today — take one last small sip now, then rest easy.";
            } else {
                body = "Daily goal is complete — wind down fluids now for deeper uninterrupted sleep.";
            }
        }

        postNotification(
                context,
                NOTIF_ID_CUTOFF,
                title,
                body,
                soundOn
        );

        // Schedule next day's cycle
        TidewellAlarmScheduler.rescheduleAll(context);
    }

    @SuppressWarnings("deprecation")
    public static void postNotification(
            Context context,
            int notificationId,
            String title,
            String body,
            boolean withSound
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
                    withSound ? "Hydration Reminders" : "Hydration Reminders (Silent)",
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Smart hydration nudges and pre-cutoff heads-up alerts");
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

        builder.setSmallIcon(iconRes)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setOnlyAlertOnce(false)
                .setWhen(System.currentTimeMillis())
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
