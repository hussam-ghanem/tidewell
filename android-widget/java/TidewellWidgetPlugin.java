package com.tidewell.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.ComponentName;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;

@CapacitorPlugin(
        name = "TidewellWidget",
        permissions = {
                @Permission(
                        alias = "location",
                        strings = {
                                Manifest.permission.ACCESS_FINE_LOCATION,
                                Manifest.permission.ACCESS_COARSE_LOCATION
                        }
                ),
                @Permission(
                        alias = "notifications",
                        strings = {
                                "android.permission.POST_NOTIFICATIONS"
                        }
                )
        }
)
public class TidewellWidgetPlugin extends Plugin {
    private static volatile boolean atHomeRoot = true;

    public static boolean isAtHomeRoot() {
        return atHomeRoot;
    }

    @PluginMethod
    public void setAtHomeRoot(PluginCall call) {
        atHomeRoot = Boolean.TRUE.equals(call.getBoolean("atHomeRoot", true));
        call.resolve();
    }

    @PluginMethod
    public void syncState(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }

        String todayDateKey = call.getString("todayDateKey", TidewellWidgetStore.todayDateKey());
        int todayIntakeMl = call.getInt("todayIntakeMl", 0);
        int totalGoalMl = call.getInt("totalGoalMl", 2500);
        String volumeUnit = call.getString("volumeUnit", "ml");
        Double lastMsDouble = call.getDouble("lastLogMs", 0.0);
        long lastLogMs = lastMsDouble != null ? lastMsDouble.longValue() : 0L;
        String lastDrink = call.getString("lastLogDrinkName", "Drink");
        boolean cutoffActive = Boolean.TRUE.equals(call.getBoolean("cutoffActive", false));
        String cutoffTimeLabel = call.getString("cutoffTimeLabel", "10:00 PM");
        String pinnedCupsJson = call.getString("pinnedCupsJson", "[]");
        String defaultCupJson = call.getString("defaultCupJson", "");

        TidewellWidgetStore.syncFromApp(
                context,
                todayDateKey,
                todayIntakeMl,
                totalGoalMl,
                volumeUnit,
                lastLogMs,
                lastDrink,
                cutoffActive,
                cutoffTimeLabel,
                pinnedCupsJson,
                defaultCupJson
        );

        TidewellWidgetProvider.updateAll(context);
        TidewellCompactWidgetProvider.updateAll(context);
        TidewellCircleWidgetProvider.updateAll(context);
        call.resolve();
    }

    @PluginMethod
    public void scheduleReminders(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }

        boolean pushEnabled = Boolean.TRUE.equals(call.getBoolean("pushEnabled", false));
        boolean remindersEnabled = Boolean.TRUE.equals(call.getBoolean("remindersEnabled", true));
        boolean cutoffEnabled = Boolean.TRUE.equals(call.getBoolean("cutoffEnabled", true));
        int intervalMin = call.getInt("intervalMin", 60);
        boolean respectSleepHours = Boolean.TRUE.equals(call.getBoolean("respectSleepHours", true));
        TidewellAlarmScheduler.setSmartPace(getContext(), Boolean.TRUE.equals(call.getBoolean("smartPace", false)));
        boolean soundEnabled = Boolean.TRUE.equals(call.getBoolean("soundEnabled", true));

        Double pausedDouble = call.getDouble("pausedUntilMs", 0.0);
        long pausedUntilMs = pausedDouble != null ? pausedDouble.longValue() : 0L;

        Double nextDueDouble = call.getDouble("nextReminderDueMs", 0.0);
        long nextReminderDueMs = nextDueDouble != null ? nextDueDouble.longValue() : 0L;

        int cutoffHour = call.getInt("cutoffHour", 22);
        int cutoffMin = call.getInt("cutoffMin", 0);
        int cutoffBeforeBedMin = call.getInt("cutoffBeforeBedMin", 60);
        String cutoffTimeLabel = call.getString("cutoffTimeLabel", "10:00 PM");
        int wakeHour = call.getInt("wakeHour", 7);
        int wakeMin = call.getInt("wakeMin", 0);
        int bedHour = call.getInt("bedHour", 23);
        int bedMin = call.getInt("bedMin", 0);

        boolean workoutReminderEnabled = Boolean.TRUE.equals(call.getBoolean("workoutReminderEnabled", false));
        boolean workoutReminderTwice = Boolean.TRUE.equals(call.getBoolean("workoutReminderTwice", false));
        int workoutHour1 = call.getInt("workoutHour1", 17);
        int workoutMin1 = call.getInt("workoutMin1", 0);
        int workoutHour2 = call.getInt("workoutHour2", 19);
        int workoutMin2 = call.getInt("workoutMin2", 30);
        String lastWorkoutDateKey = call.getString("lastWorkoutDateKey", "");
        TidewellAlarmScheduler.setTrainingDays(context, call.getInt("trainingDaysMask", 0));

        TidewellAlarmScheduler.updateScheduleAndReschedule(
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
                workoutReminderEnabled,
                workoutReminderTwice,
                workoutHour1,
                workoutMin1,
                workoutHour2,
                workoutMin2,
                lastWorkoutDateKey
        );

        call.resolve();
    }

    @PluginMethod
    public void consumePendingLogs(PluginCall call) {
        Context context = getContext();
        JSObject result = new JSObject();
        if (context == null) {
            result.put("logs", new JSArray());
            call.resolve(result);
            return;
        }

        JSONArray arr = TidewellWidgetStore.consumePendingLogs(context);
        JSArray jsArray = new JSArray();
        for (int i = 0; i < arr.length(); i++) {
            jsArray.put(arr.opt(i));
        }
        result.put("logs", jsArray);
        result.put("lastNativeHydrationSentMs", (double) TidewellAlarmScheduler.getLastNativeHydrationSentMs(context));
        result.put("nextNativeHydrationDueMs", (double) TidewellAlarmScheduler.getNextHydrationDueMs(context));
        call.resolve(result);
    }

    @PluginMethod
    public void getNativeLocation(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            requestPermissionForAlias("location", call, "locationPermsCallback");
            return;
        }
        resolveNativeLocation(call);
    }

    @PermissionCallback
    private void locationPermsCallback(PluginCall call) {
        if (getPermissionState("location") == PermissionState.GRANTED) {
            resolveNativeLocation(call);
        } else {
            call.reject("Location permission denied");
        }
    }

    @SuppressLint("MissingPermission")
    private void resolveNativeLocation(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Context unavailable");
            return;
        }

        LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) {
            call.reject("Location service unavailable");
            return;
        }

        Location bestLast = findBestLastKnownLocation(lm);
        long maxFreshAgeMs = 10 * 60 * 1000L;
        if (bestLast != null && (System.currentTimeMillis() - bestLast.getTime()) <= maxFreshAgeMs) {
            resolveWithLocation(call, bestLast);
            return;
        }

        String provider = null;
        if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
            provider = LocationManager.NETWORK_PROVIDER;
        } else if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
            provider = LocationManager.GPS_PROVIDER;
        }

        if (provider == null) {
            if (bestLast != null) {
                resolveWithLocation(call, bestLast);
            } else {
                call.reject("GPS or network location is turned off");
            }
            return;
        }

        final boolean[] settled = {false};
        final Handler handler = new Handler(Looper.getMainLooper());

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            final CancellationSignal signal = new CancellationSignal();
            handler.postDelayed(() -> {
                if (!settled[0]) {
                    settled[0] = true;
                    signal.cancel();
                    if (bestLast != null) {
                        resolveWithLocation(call, bestLast);
                    } else {
                        call.reject("GPS fix timed out");
                    }
                }
            }, 10_000L);

            try {
                lm.getCurrentLocation(provider, signal, context.getMainExecutor(), location -> {
                    if (settled[0]) return;
                    settled[0] = true;
                    handler.removeCallbacksAndMessages(null);
                    if (location != null) {
                        resolveWithLocation(call, location);
                    } else if (bestLast != null) {
                        resolveWithLocation(call, bestLast);
                    } else {
                        call.reject("Could not read GPS coordinates");
                    }
                });
            } catch (Exception e) {
                if (!settled[0]) {
                    settled[0] = true;
                    handler.removeCallbacksAndMessages(null);
                    if (bestLast != null) {
                        resolveWithLocation(call, bestLast);
                    } else {
                        call.reject("GPS lookup failed");
                    }
                }
            }
        } else {
            final LocationListener listener = new LocationListener() {
                @Override
                public void onLocationChanged(Location location) {
                    if (settled[0]) return;
                    settled[0] = true;
                    handler.removeCallbacksAndMessages(null);
                    lm.removeUpdates(this);
                    resolveWithLocation(call, location);
                }

                @Override
                public void onStatusChanged(String p, int status, Bundle extras) {}

                @Override
                public void onProviderEnabled(String p) {}

                @Override
                public void onProviderDisabled(String p) {}
            };

            handler.postDelayed(() -> {
                if (!settled[0]) {
                    settled[0] = true;
                    lm.removeUpdates(listener);
                    if (bestLast != null) {
                        resolveWithLocation(call, bestLast);
                    } else {
                        call.reject("GPS fix timed out");
                    }
                }
            }, 10_000L);

            try {
                lm.requestSingleUpdate(provider, listener, Looper.getMainLooper());
            } catch (Exception e) {
                if (!settled[0]) {
                    settled[0] = true;
                    handler.removeCallbacksAndMessages(null);
                    if (bestLast != null) {
                        resolveWithLocation(call, bestLast);
                    } else {
                        call.reject("GPS lookup failed");
                    }
                }
            }
        }
    }

    @SuppressLint("MissingPermission")
    private Location findBestLastKnownLocation(LocationManager lm) {
        String[] providers = {
                LocationManager.GPS_PROVIDER,
                LocationManager.NETWORK_PROVIDER,
                LocationManager.PASSIVE_PROVIDER
        };
        Location best = null;
        for (String p : providers) {
            try {
                Location l = lm.getLastKnownLocation(p);
                if (l == null) continue;
                if (best == null || l.getTime() > best.getTime()) {
                    best = l;
                }
            } catch (Exception ignored) {
            }
        }
        return best;
    }

    private void resolveWithLocation(PluginCall call, Location location) {
        JSObject res = new JSObject();
        res.put("latitude", location.getLatitude());
        res.put("longitude", location.getLongitude());
        call.resolve(res);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) {
            JSObject res = new JSObject();
            res.put("status", "granted");
            call.resolve(res);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsPermsCallback");
    }

    @PermissionCallback
    private void notificationsPermsCallback(PluginCall call) {
        JSObject res = new JSObject();
        res.put("status", getPermissionState("notifications") == PermissionState.GRANTED ? "granted" : "denied");
        call.resolve(res);
    }

    @PluginMethod
    public void showNotification(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }

        String title = call.getString("title", "Tidewell Hydration");
        String body = call.getString("body", "Time for a glass of water.");
        TidewellNotificationReceiver.postNotification(
                context,
                (int) (System.currentTimeMillis() % 100000),
                title,
                body,
                true
        );
        call.resolve();
    }

    @PluginMethod
    public void exportBackup(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Context unavailable");
            return;
        }

        String fileName = call.getString("fileName", "tidewell-backup.json");
        String jsonContent = call.getString("jsonContent", "{}");
        boolean forceShare = Boolean.TRUE.equals(call.getBoolean("preferShare", false));

        if (!forceShare && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                ContentResolver resolver = context.getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
                values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);

                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri != null) {
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out != null) {
                            out.write(jsonContent.getBytes(StandardCharsets.UTF_8));
                            out.flush();
                            JSObject res = new JSObject();
                            res.put("saved", true);
                            res.put("mode", "downloads");
                            res.put("fileName", fileName);
                            call.resolve(res);
                            return;
                        }
                    }
                }
            } catch (Exception ignored) {
                // Fall back cleanly to Android share sheet below
            }
        }

        try {
            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType("text/plain");
            sendIntent.putExtra(Intent.EXTRA_SUBJECT, fileName);
            sendIntent.putExtra(Intent.EXTRA_TEXT, jsonContent);
            Intent chooser = Intent.createChooser(sendIntent, "Save or Share Tidewell Backup");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(chooser);

            JSObject res = new JSObject();
            res.put("saved", true);
            res.put("mode", "share");
            res.put("fileName", fileName);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Could not export backup on this device");
        }
    }

    @PluginMethod
    public void getNotificationDiagnostics(PluginCall call) {
        Context context = getContext();
        JSObject res = new JSObject();
        if (context == null) {
            res.put("notificationsGranted", false);
            res.put("canScheduleExactAlarms", false);
            res.put("ignoringBatteryOptimizations", false);
            call.resolve(res);
            return;
        }

        boolean notifGranted = Build.VERSION.SDK_INT < 33
                || getPermissionState("notifications") == PermissionState.GRANTED;
        boolean exactAllowed = TidewellAlarmScheduler.canScheduleExactAlarms(context);
        boolean batteryUnrestricted = TidewellAlarmScheduler.isIgnoringBatteryOptimizations(context);

        res.put("notificationsGranted", notifGranted);
        res.put("canScheduleExactAlarms", exactAllowed);
        res.put("ignoringBatteryOptimizations", batteryUnrestricted);
        call.resolve(res);
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                Intent i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                i.setData(Uri.parse("package:" + context.getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(i);
                call.resolve();
                return;
            } catch (Exception ignored) {
            }
        }
        openAppDetailsFallback(context);
        call.resolve();
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }

        // Try Xiaomi MIUI / HyperOS per-app Battery Saver screen ("No restrictions") first
        try {
            Intent miuiPower = new Intent();
            miuiPower.setComponent(new ComponentName(
                    "com.miui.powerkeeper",
                    "com.miui.powerkeeper.ui.HiddenAppsConfigActivity"
            ));
            miuiPower.putExtra("package_name", context.getPackageName());
            miuiPower.putExtra("package_label", "Tidewell");
            miuiPower.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(miuiPower);
            call.resolve();
            return;
        } catch (Exception ignored) {
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                i.setData(Uri.parse("package:" + context.getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(i);
                call.resolve();
                return;
            } catch (Exception ignored) {
            }
            try {
                Intent i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(i);
                call.resolve();
                return;
            } catch (Exception ignored) {
            }
        }
        openAppDetailsFallback(context);
        call.resolve();
    }

    @PluginMethod
    public void openAutostartSettings(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }

        // Try Xiaomi MIUI / HyperOS Autostart manager first
        Intent[] candidates = new Intent[]{
                new Intent("miui.intent.action.OP_AUTO_START").addCategory(Intent.CATEGORY_DEFAULT),
                new Intent().setComponent(new ComponentName(
                        "com.miui.securitycenter",
                        "com.miui.permcenter.autostart.AutoStartManagementActivity"
                )),
        };

        for (Intent candidate : candidates) {
            try {
                candidate.putExtra("packageName", context.getPackageName());
                candidate.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(candidate);
                call.resolve();
                return;
            } catch (Exception ignored) {
            }
        }

        openAppDetailsFallback(context);
        call.resolve();
    }

    private void openAppDetailsFallback(Context context) {
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            i.setData(Uri.parse("package:" + context.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(i);
        } catch (Exception ignored) {
        }
    }
}
