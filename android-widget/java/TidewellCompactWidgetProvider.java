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

public class TidewellCompactWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_LOG_CUP = "com.tidewell.app.ACTION_WIDGET_LOG_COMPACT";
    private static final String EXTRA_CUP_INDEX = "cup_index";

    private static final int[] BUTTON_IDS = {
            R.id.btn_compact_0,
            R.id.btn_compact_1,
            R.id.btn_compact_2,
            R.id.btn_compact_3
    };
    private static final int[] IMG_IDS = {
            R.id.img_compact_0,
            R.id.img_compact_1,
            R.id.img_compact_2,
            R.id.img_compact_3
    };
    private static final int[] VOL_IDS = {
            R.id.txt_compact_vol_0,
            R.id.txt_compact_vol_1,
            R.id.txt_compact_vol_2,
            R.id.txt_compact_vol_3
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
                TidewellWidgetProvider.updateAll(context);
                TidewellCircleWidgetProvider.updateAll(context);
            }
        } catch (Throwable ignored) {
        }
    }

    public static void updateAll(Context context) {
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            if (manager == null) return;
            ComponentName component = new ComponentName(context, TidewellCompactWidgetProvider.class);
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
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.appwidget_tidewell_compact);

        String title = state.percent + "% · " + TidewellWidgetStore.formatVolume(state.intakeMl, state.unit, true);
        views.setTextViewText(R.id.txt_compact_progress, title);

        int accentColor = state.cutoffActive ? 0xFF4F46E5 : 0xFF0284C7;
        views.setInt(R.id.img_compact_droplet, "setColorFilter", accentColor);

        String lastPart = state.lastLogMs > 0L
                ? "Last: " + TidewellWidgetStore.formatTimeAgo(state.lastLogMs)
                : "Last: None";
        String cutoffPart = (state.cutoffActive ? "Cutoff ON " : "Cutoff ") + state.cutoffTimeLabel;
        views.setTextViewText(R.id.txt_compact_status, lastPart + " · " + cutoffPart);
        views.setTextColor(R.id.txt_compact_status, state.cutoffActive ? 0xFF4338CA : 0xFF475569);

        Intent openAppIntent = new Intent(context, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPending = PendingIntent.getActivity(context, 20, openAppIntent, pendingFlags());
        views.setOnClickPendingIntent(R.id.compact_header_area, openPending);

        for (int i = 0; i < 4; i++) {
            if (i < state.cups.length) {
                TidewellWidgetStore.CupItem cup = state.cups[i];
                views.setViewVisibility(BUTTON_IDS[i], View.VISIBLE);
                views.setImageViewResource(IMG_IDS[i], TidewellWidgetStore.drawableResForIcon(cup.iconKey));
                views.setInt(IMG_IDS[i], "setColorFilter", 0xFFFFFFFF);
                views.setTextViewText(
                        VOL_IDS[i],
                        "+" + TidewellWidgetStore.formatVolume(cup.volumeMl, state.unit, false)
                );

                Intent logIntent = new Intent(context, TidewellCompactWidgetProvider.class);
                logIntent.setAction(ACTION_LOG_CUP);
                logIntent.setData(Uri.parse("tidewell://compact-log/" + i));
                logIntent.putExtra(EXTRA_CUP_INDEX, i);
                logIntent.addFlags(Intent.FLAG_RECEIVER_FOREGROUND | Intent.FLAG_INCLUDE_STOPPED_PACKAGES);
                PendingIntent logPending = PendingIntent.getBroadcast(
                        context,
                        200 + i,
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
