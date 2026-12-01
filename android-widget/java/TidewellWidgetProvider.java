package com.tidewell.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;

public class TidewellWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_LOG_CUP = "com.tidewell.app.ACTION_WIDGET_LOG_RICH";
    private static final String EXTRA_CUP_INDEX = "cup_index";

    private static final int[] BUTTON_IDS = {
            R.id.btn_cup_0,
            R.id.btn_cup_1,
            R.id.btn_cup_2,
            R.id.btn_cup_3
    };
    private static final int[] IMG_IDS = {
            R.id.img_cup_0,
            R.id.img_cup_1,
            R.id.img_cup_2,
            R.id.img_cup_3
    };
    private static final int[] VOL_IDS = {
            R.id.txt_cup_vol_0,
            R.id.txt_cup_vol_1,
            R.id.txt_cup_vol_2,
            R.id.txt_cup_vol_3
    };
    private static final int[] LABEL_IDS = {
            R.id.txt_cup_label_0,
            R.id.txt_cup_label_1,
            R.id.txt_cup_label_2,
            R.id.txt_cup_label_3
    };

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (context == null || intent == null) return;
        try {
            if (ACTION_LOG_CUP.equals(intent.getAction())) {
                int cupIndex = intent.getIntExtra(EXTRA_CUP_INDEX, 0);
                TidewellWidgetStore.recordCupTap(context, cupIndex);
                updateAll(context);
                TidewellCompactWidgetProvider.updateAll(context);
                TidewellCircleWidgetProvider.updateAll(context);
            }
        } catch (Throwable ignored) {
        }
    }

    public static void updateAll(Context context) {
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            if (manager == null) return;
            ComponentName component = new ComponentName(context, TidewellWidgetProvider.class);
            int[] ids = manager.getAppWidgetIds(component);
            for (int id : ids) {
                updateWidget(context, manager, id);
            }
        } catch (Throwable ignored) {
        }
    }

    private static int pendingFlags() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.FLAG_UPDATE_CURRENT;
    }

    private static void updateWidget(Context context, AppWidgetManager manager, int widgetId) {
        TidewellWidgetStore.WidgetSnapshot state = TidewellWidgetStore.readSnapshot(context);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.appwidget_tidewell_rich);

        views.setTextViewText(
                R.id.txt_intake,
                TidewellWidgetStore.formatVolume(state.intakeMl, state.unit, true)
        );
        views.setTextViewText(
                R.id.txt_goal,
                "/ " + TidewellWidgetStore.formatVolume(state.goalMl, state.unit, true)
        );
        views.setTextViewText(R.id.txt_percent, state.percent + "%");
        views.setProgressBar(R.id.progress_hydration, 100, state.percent, false);

        int accentColor = state.cutoffActive ? 0xFF4F46E5 : 0xFF0284C7;
        views.setInt(R.id.img_header_droplet, "setColorFilter", accentColor);
        views.setTextColor(R.id.txt_percent, accentColor);

        String lastText = state.lastLogMs > 0L
                ? "Last: " + TidewellWidgetStore.formatTimeAgo(state.lastLogMs) + " · " + state.lastDrinkName
                : "Last log: None today";
        views.setTextViewText(R.id.txt_last_log, lastText);

        if (state.cutoffActive) {
            views.setViewVisibility(R.id.txt_rich_cutoff, View.GONE);
            views.setViewVisibility(R.id.cutoff_banner, View.VISIBLE);
            views.setTextViewText(
                    R.id.txt_cutoff_banner,
                    "Stop drinking cutoff active (" + state.cutoffTimeLabel + ")"
            );
        } else {
            views.setViewVisibility(R.id.cutoff_banner, View.GONE);
            views.setViewVisibility(R.id.txt_rich_cutoff, View.VISIBLE);
            views.setTextViewText(R.id.txt_rich_cutoff, "Cutoff " + state.cutoffTimeLabel);
        }

        // Open Tidewell when tapping header
        Intent openAppIntent = new Intent(context, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPending = PendingIntent.getActivity(context, 10, openAppIntent, pendingFlags());
        views.setOnClickPendingIntent(R.id.widget_header_area, openPending);

        // Bind up to 4 quick-sip buttons with custom cup icons & tint
        for (int i = 0; i < 4; i++) {
            if (i < state.cups.length) {
                TidewellWidgetStore.CupItem cup = state.cups[i];
                views.setViewVisibility(BUTTON_IDS[i], View.VISIBLE);

                int iconRes = TidewellWidgetStore.drawableResForIcon(cup.iconKey);
                int cupColor = TidewellWidgetStore.parseColorSafe(cup.colorHex, 0xFF0284C7);
                views.setImageViewResource(IMG_IDS[i], iconRes);
                views.setInt(IMG_IDS[i], "setColorFilter", cupColor);

                views.setTextViewText(
                        VOL_IDS[i],
                        "+" + TidewellWidgetStore.formatVolume(cup.volumeMl, state.unit, true)
                );
                views.setTextViewText(LABEL_IDS[i], cup.label);

                Intent logIntent = new Intent(context, TidewellWidgetProvider.class);
                logIntent.setAction(ACTION_LOG_CUP);
                logIntent.setData(Uri.parse("tidewell://rich-log/" + i));
                logIntent.putExtra(EXTRA_CUP_INDEX, i);
                logIntent.addFlags(Intent.FLAG_RECEIVER_FOREGROUND | Intent.FLAG_INCLUDE_STOPPED_PACKAGES);
                PendingIntent logPending = PendingIntent.getBroadcast(
                        context,
                        100 + i,
                        logIntent,
                        pendingFlags()
                );
                views.setOnClickPendingIntent(BUTTON_IDS[i], logPending);
            } else {
                views.setViewVisibility(BUTTON_IDS[i], View.GONE);
            }
        }

        manager.updateAppWidget(widgetId, views);
    }
}
