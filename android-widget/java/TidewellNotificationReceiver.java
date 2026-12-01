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
                || Intent.ACTION_DATE_CHANGED.equals(action)) {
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
        } else if (TidewellAlarmScheduler.ACTION_CUTOFF_ALERT.equals(action)) {
            handleCutoffAlert(context, p);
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

        TidewellAlarmScheduler.setNextHydrationDueMs(context, nowMs + intervalMin * 60_000L);
    }

    private void handleCutoffAlert(Context context, SharedPreferences p) {
        if (!p.getBoolean(TidewellAlarmScheduler.KEY_CUTOFF_ENABLED, true)) return;

        int cutoffBeforeMin = Math.max(5, p.getInt(TidewellAlarmScheduler.KEY_CUTOFF_BEFORE_MIN, 60));
        String cutoffLabel = p.getString(TidewellAlarmScheduler.KEY_CUTOFF_LABEL, "10:00 PM");
        boolean soundOn = p.getBoolean(TidewellAlarmScheduler.KEY_SOUND_ENABLED, true);

        postNotification(
                context,
                NOTIF_ID_CUTOFF,
                "Stop Drinking Cutoff (" + cutoffLabel + ")",
                "Bedtime is about " + cutoffBeforeMin + " min away. Taper fluids now for deeper sleep.",
                soundOn
        );

        // Refresh all home-screen widgets so active cutoff indicator updates immediately
        TidewellWidgetProvider.updateAll(context);
        TidewellCompactWidgetProvider.updateAll(context);
        TidewellCircleWidgetProvider.updateAll(context);

        // Reschedule for tomorrow's cutoff window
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
            channel.setDescription("Smart hydration nudges and bedtime fluid cutoff alerts");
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
