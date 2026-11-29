package com.tidewell.app;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;

public final class TidewellWidgetStore {
    private static final String PREFS_NAME = "tidewell_widget_prefs";
    private static final String KEY_DATE = "today_date_key";
    private static final String KEY_INTAKE = "today_intake_ml";
    private static final String KEY_GOAL = "total_goal_ml";
    private static final String KEY_UNIT = "volume_unit";
    private static final String KEY_LAST_MS = "last_log_ms";
    private static final String KEY_LAST_DRINK = "last_log_drink";
    private static final String KEY_CUTOFF_ACTIVE = "cutoff_active";
    private static final String KEY_CUTOFF_LABEL = "cutoff_time_label";
    private static final String KEY_CUPS_JSON = "pinned_cups_json";
    private static final String KEY_PENDING_LOGS = "pending_logs_json";

    private TidewellWidgetStore() {}

    public static final class CupItem {
        public final String id;
        public final String label;
        public final int volumeMl;
        public final String drinkTypeId;
        public final String drinkName;

        public CupItem(String id, String label, int volumeMl, String drinkTypeId, String drinkName) {
            this.id = id;
            this.label = label;
            this.volumeMl = volumeMl;
            this.drinkTypeId = drinkTypeId;
            this.drinkName = drinkName;
        }
    }

    public static final class WidgetSnapshot {
        public final int intakeMl;
        public final int goalMl;
        public final int percent;
        public final String unit;
        public final long lastLogMs;
        public final String lastDrinkName;
        public final boolean cutoffActive;
        public final String cutoffTimeLabel;
        public final CupItem[] cups;

        public WidgetSnapshot(
                int intakeMl,
                int goalMl,
                int percent,
                String unit,
                long lastLogMs,
                String lastDrinkName,
                boolean cutoffActive,
                String cutoffTimeLabel,
                CupItem[] cups
        ) {
            this.intakeMl = intakeMl;
            this.goalMl = goalMl;
            this.percent = percent;
            this.unit = unit;
            this.lastLogMs = lastLogMs;
            this.lastDrinkName = lastDrinkName;
            this.cutoffActive = cutoffActive;
            this.cutoffTimeLabel = cutoffTimeLabel;
            this.cups = cups;
        }
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static String todayDateKey() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    private static String isoNow() {
        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
        return fmt.format(new Date());
    }

    private static CupItem[] defaultCups() {
        return new CupItem[]{
                new CupItem("cup-glass", "Glass", 250, "water", "Water"),
                new CupItem("cup-bottle", "Bottle", 500, "water", "Water"),
                new CupItem("cup-coffee", "Mug", 200, "coffee", "Coffee"),
                new CupItem("cup-gym", "Flask", 750, "electrolyte", "Electrolytes")
        };
    }

    private static CupItem[] parseCups(String json) {
        if (json == null || json.isEmpty()) return defaultCups();
        try {
            JSONArray arr = new JSONArray(json);
            if (arr.length() == 0) return defaultCups();
            int count = Math.min(4, arr.length());
            CupItem[] out = new CupItem[count];
            for (int i = 0; i < count; i++) {
                JSONObject o = arr.getJSONObject(i);
                out[i] = new CupItem(
                        o.optString("id", "cup-" + i),
                        o.optString("label", "Cup"),
                        Math.max(30, o.optInt("volumeMl", 250)),
                        o.optString("drinkTypeId", "water"),
                        o.optString("drinkName", "Water")
                );
            }
            return out;
        } catch (Exception e) {
            return defaultCups();
        }
    }

    public static synchronized WidgetSnapshot readSnapshot(Context context) {
        SharedPreferences p = prefs(context);
        String today = todayDateKey();
        String storedDate = p.getString(KEY_DATE, today);
        int intake = storedDate.equals(today) ? Math.max(0, p.getInt(KEY_INTAKE, 0)) : 0;
        int goal = Math.max(500, p.getInt(KEY_GOAL, 2500));
        int pct = Math.min(100, Math.round((intake * 100f) / goal));
        String unit = p.getString(KEY_UNIT, "ml");
        long lastMs = storedDate.equals(today) ? p.getLong(KEY_LAST_MS, 0L) : 0L;
        String lastDrink = p.getString(KEY_LAST_DRINK, "Water");
        boolean cutoff = p.getBoolean(KEY_CUTOFF_ACTIVE, false);
        String cutoffLabel = p.getString(KEY_CUTOFF_LABEL, "22:00");
        CupItem[] cups = parseCups(p.getString(KEY_CUPS_JSON, null));
        return new WidgetSnapshot(intake, goal, pct, unit, lastMs, lastDrink, cutoff, cutoffLabel, cups);
    }

    public static synchronized void syncFromApp(
            Context context,
            String todayDateKey,
            int appIntakeMl,
            int goalMl,
            String unit,
            long lastLogMs,
            String lastDrink,
            boolean cutoffActive,
            String cutoffTimeLabel,
            String pinnedCupsJson
    ) {
        SharedPreferences p = prefs(context);
        int pendingExtraMl = 0;
        long effectiveLastMs = lastLogMs;
        String effectiveLastDrink = lastDrink != null ? lastDrink : "Drink";

        // Preserve any widget taps that haven't been drained by the app yet
        try {
            JSONArray pending = new JSONArray(p.getString(KEY_PENDING_LOGS, "[]"));
            for (int i = 0; i < pending.length(); i++) {
                JSONObject item = pending.getJSONObject(i);
                if (todayDateKey.equals(item.optString("dateKey"))) {
                    pendingExtraMl += Math.max(0, item.optInt("volumeMl", 0));
                }
            }
            if (pending.length() > 0) {
                long storedLastMs = p.getLong(KEY_LAST_MS, 0L);
                if (storedLastMs > effectiveLastMs) {
                    effectiveLastMs = storedLastMs;
                    effectiveLastDrink = p.getString(KEY_LAST_DRINK, effectiveLastDrink);
                }
            }
        } catch (Exception ignored) {
        }

        p.edit()
                .putString(KEY_DATE, todayDateKey)
                .putInt(KEY_INTAKE, Math.max(0, appIntakeMl + pendingExtraMl))
                .putInt(KEY_GOAL, Math.max(500, goalMl))
                .putString(KEY_UNIT, "oz".equals(unit) ? "oz" : "ml")
                .putLong(KEY_LAST_MS, effectiveLastMs)
                .putString(KEY_LAST_DRINK, effectiveLastDrink)
                .putBoolean(KEY_CUTOFF_ACTIVE, cutoffActive)
                .putString(KEY_CUTOFF_LABEL, cutoffTimeLabel != null ? cutoffTimeLabel : "22:00")
                .putString(KEY_CUPS_JSON, pinnedCupsJson != null ? pinnedCupsJson : "[]")
                .apply();
    }

    public static synchronized void recordCupTap(Context context, int cupIndex) {
        SharedPreferences p = prefs(context);
        String today = todayDateKey();
        String storedDate = p.getString(KEY_DATE, today);
        int currentIntake = storedDate.equals(today) ? Math.max(0, p.getInt(KEY_INTAKE, 0)) : 0;

        CupItem[] cups = parseCups(p.getString(KEY_CUPS_JSON, null));
        if (cups.length == 0) return;
        int safeIdx = Math.max(0, Math.min(cupIndex, cups.length - 1));
        CupItem cup = cups[safeIdx];

        long nowMs = System.currentTimeMillis();
        int nextIntake = currentIntake + cup.volumeMl;

        try {
            JSONArray pending = new JSONArray(p.getString(KEY_PENDING_LOGS, "[]"));
            JSONObject entry = new JSONObject();
            entry.put("id", "hw-" + nowMs + "-" + UUID.randomUUID().toString().substring(0, 6));
            entry.put("dateKey", today);
            entry.put("timestamp", isoNow());
            entry.put("volumeMl", cup.volumeMl);
            entry.put("drinkTypeId", cup.drinkTypeId);
            pending.put(entry);

            p.edit()
                    .putString(KEY_DATE, today)
                    .putInt(KEY_INTAKE, nextIntake)
                    .putLong(KEY_LAST_MS, nowMs)
                    .putString(KEY_LAST_DRINK, cup.drinkName)
                    .putString(KEY_PENDING_LOGS, pending.toString())
                    .apply();
        } catch (Exception ignored) {
        }
    }

    public static synchronized JSONArray consumePendingLogs(Context context) {
        SharedPreferences p = prefs(context);
        String raw = p.getString(KEY_PENDING_LOGS, "[]");
        p.edit().putString(KEY_PENDING_LOGS, "[]").apply();
        try {
            return new JSONArray(raw);
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static String formatVolume(int ml, String unit, boolean includeUnit) {
        if ("oz".equals(unit)) {
            double oz = ml / 29.5735;
            String num = String.format(Locale.US, "%.1f", oz);
            if (num.endsWith(".0")) num = num.substring(0, num.length() - 2);
            return includeUnit ? num + " oz" : num;
        }
        return includeUnit ? ml + " ml" : String.valueOf(ml);
    }

    public static String formatTimeAgo(long lastMs) {
        if (lastMs <= 0L) return "None today";
        long diffMin = Math.max(0L, (System.currentTimeMillis() - lastMs) / 60000L);
        if (diffMin < 1L) return "Just now";
        if (diffMin < 60L) return diffMin + "m ago";
        long hrs = diffMin / 60L;
        long rem = diffMin % 60L;
        return rem > 0L ? hrs + "h " + rem + "m ago" : hrs + "h ago";
    }
}
