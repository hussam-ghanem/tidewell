package com.tidewell.app;

import android.content.Context;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;

@CapacitorPlugin(name = "TidewellWidget")
public class TidewellWidgetPlugin extends Plugin {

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
        String cutoffTimeLabel = call.getString("cutoffTimeLabel", "22:00");
        String pinnedCupsJson = call.getString("pinnedCupsJson", "[]");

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
                pinnedCupsJson
        );

        TidewellWidgetProvider.updateAll(context);
        TidewellCompactWidgetProvider.updateAll(context);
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
        call.resolve(result);
    }
}
