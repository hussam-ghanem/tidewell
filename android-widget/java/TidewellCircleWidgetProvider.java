package com.tidewell.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

public class TidewellCircleWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_LOG_DEFAULT = "com.tidewell.app.ACTION_WIDGET_LOG_CIRCLE_DEFAULT";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId);
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(
            Context context,
            AppWidgetManager appWidgetManager,
            int appWidgetId,
            Bundle newOptions
    ) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        updateWidget(context, appWidgetManager, appWidgetId);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ACTION_LOG_DEFAULT.equals(intent.getAction())) {
            TidewellWidgetStore.recordDefaultCupTap(context);
            updateAll(context);
            TidewellWidgetProvider.updateAll(context);
            TidewellCompactWidgetProvider.updateAll(context);
        }
    }

    public static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName component = new ComponentName(context, TidewellCircleWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(component);
        for (int id : ids) {
            updateWidget(context, manager, id);
        }
    }

    private static int pendingFlags() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.FLAG_UPDATE_CURRENT;
    }

    private static Bitmap renderCircleRingBitmap(
            TidewellWidgetStore.WidgetSnapshot state,
            TidewellWidgetStore.CupItem defaultCup,
            int accentColor,
            int pxSize
    ) {
        int size = Math.max(220, Math.min(340, pxSize));
        Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);

        float stroke = size * 0.105f;
        float pad = stroke * 0.65f;
        RectF oval = new RectF(pad, pad, size - pad, size - pad);

        // Inner soft white circle backdrop
        Paint innerBg = new Paint(Paint.ANTI_ALIAS_FLAG);
        innerBg.setStyle(Paint.Style.FILL);
        innerBg.setColor(0xF5FFFFFF);
        canvas.drawCircle(size / 2f, size / 2f, (size / 2f) - stroke * 0.9f, innerBg);

        // Background track ring
        Paint trackPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        trackPaint.setStyle(Paint.Style.STROKE);
        trackPaint.setStrokeWidth(stroke);
        trackPaint.setColor(state.cutoffActive ? 0x264F46E5 : 0x240284C7);
        canvas.drawArc(oval, 0f, 360f, false, trackPaint);

        // Progress arc
        Paint progressPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        progressPaint.setStyle(Paint.Style.STROKE);
        progressPaint.setStrokeWidth(stroke);
        progressPaint.setStrokeCap(Paint.Cap.ROUND);
        progressPaint.setColor(accentColor);
        float sweep = Math.max(0f, Math.min(100f, state.percent)) * 3.6f;
        if (sweep > 0f) {
            canvas.drawArc(oval, -90f, sweep, false, progressPaint);
        }

        // Percentage text in center
        Paint pctPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        pctPaint.setColor(0xFF0F172A);
        pctPaint.setTextAlign(Paint.Align.CENTER);
        pctPaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        pctPaint.setTextSize(size * 0.25f);

        // Subtle "+cup" subtitle inside ring below percentage
        Paint subPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        subPaint.setColor(accentColor);
        subPaint.setTextAlign(Paint.Align.CENTER);
        subPaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        subPaint.setTextSize(size * 0.105f);

        String pctLabel = state.percent + "%";
        String tapLabel = "+" + TidewellWidgetStore.formatVolume(defaultCup.volumeMl, state.unit, true);

        float centerX = size / 2f;
        float centerY = size / 2f;
        canvas.drawText(pctLabel, centerX, centerY + size * 0.045f, pctPaint);
        canvas.drawText(tapLabel, centerX, centerY + size * 0.19f, subPaint);

        return bitmap;
    }

    private static void updateWidget(Context context, AppWidgetManager manager, int widgetId) {
        TidewellWidgetStore.WidgetSnapshot state = TidewellWidgetStore.readSnapshot(context);
        TidewellWidgetStore.CupItem defaultCup = TidewellWidgetStore.readDefaultCup(context);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.appwidget_tidewell_circle);

        String intakeShort = TidewellWidgetStore.formatVolume(state.intakeMl, state.unit, false)
                + "/"
                + TidewellWidgetStore.formatVolume(state.goalMl, state.unit, true);
        views.setTextViewText(R.id.txt_circle_intake, intakeShort);

        views.setViewVisibility(R.id.txt_circle_cutoff_badge, View.VISIBLE);
        views.setTextViewText(R.id.txt_circle_cutoff_badge, "Cutoff " + state.cutoffTimeLabel);
        if (state.cutoffActive) {
            views.setInt(R.id.txt_circle_cutoff_badge, "setBackgroundResource", R.drawable.widget_cutoff_bg);
            views.setTextColor(R.id.txt_circle_cutoff_badge, 0xFF3730A3);
        } else {
            views.setInt(R.id.txt_circle_cutoff_badge, "setBackgroundResource", 0);
            views.setTextColor(R.id.txt_circle_cutoff_badge, 0xFF475569);
        }

        String lastText = state.lastLogMs > 0L
                ? "Last: " + TidewellWidgetStore.formatTimeAgo(state.lastLogMs) + " · " + state.lastDrinkName
                : "Last: None today";
        views.setTextViewText(R.id.txt_circle_last_log, lastText);

        int cupColor = TidewellWidgetStore.parseColorSafe(defaultCup.colorHex, 0xFF0284C7);
        int ringAccent = state.cutoffActive ? 0xFF4F46E5 : cupColor;

        Bundle options = manager.getAppWidgetOptions(widgetId);
        int minDp = 120;
        if (options != null) {
            int wDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 120);
            int hDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 120);
            minDp = Math.max(110, Math.min(wDp, hDp));
        }
        int pxSize = minDp >= 180 ? 300 : 220;

        Bitmap ringBitmap = renderCircleRingBitmap(state, defaultCup, ringAccent, pxSize);
        views.setImageViewBitmap(R.id.img_circle_gauge, ringBitmap);

        int iconRes = TidewellWidgetStore.drawableResForIcon(defaultCup.iconKey);
        views.setImageViewResource(R.id.img_circle_cup_icon, iconRes);
        views.setInt(R.id.img_circle_cup_icon, "setColorFilter", 0xFFFFFFFF);
        views.setTextViewText(
                R.id.txt_circle_cup_action,
                "+" + TidewellWidgetStore.formatVolume(defaultCup.volumeMl, state.unit, true)
                        + " · " + defaultCup.label
        );

        // Tap top header to open Tidewell app
        Intent openAppIntent = new Intent(context, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPending = PendingIntent.getActivity(context, 30, openAppIntent, pendingFlags());
        views.setOnClickPendingIntent(R.id.circle_header_area, openPending);

        // Tap center circle or bottom pill to log Default Cup in 1 tap
        Intent logDefaultIntent = new Intent(context, TidewellCircleWidgetProvider.class);
        logDefaultIntent.setAction(ACTION_LOG_DEFAULT);
        logDefaultIntent.setData(Uri.parse("tidewell://circle-default-log"));
        PendingIntent logPending = PendingIntent.getBroadcast(
                context,
                300,
                logDefaultIntent,
                pendingFlags()
        );
        views.setOnClickPendingIntent(R.id.btn_circle_ring_log, logPending);
        views.setOnClickPendingIntent(R.id.btn_circle_pill_log, logPending);

        manager.updateAppWidget(widgetId, views);
    }
}
