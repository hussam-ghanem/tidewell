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
import android.util.TypedValue;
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
        int size = Math.max(240, Math.min(540, pxSize));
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

        // Percentage text centered cleanly inside ring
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
        int wDp = 150;
        int hDp = 150;
        if (options != null) {
            int minW = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 140);
            int maxW = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minW);
            int minH = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 140);
            int maxH = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minH);
            // Average min/max reports actual visual span cleanly on MIUI/HyperOS & Pixel launchers
            wDp = Math.max(110, (minW + maxW) / 2);
            hDp = Math.max(110, (minH + maxH) / 2);
        }

        int shortSideDp = Math.max(110, Math.min(wDp, hDp));
        float density = context.getResources().getDisplayMetrics().density;

        // If launcher stretches widget into a wide rectangle, balance horizontal padding so content stays centered
        int basePadDp = shortSideDp >= 210 ? 14 : 10;
        int extraHorizDp = wDp > hDp + 44 ? Math.min(48, (wDp - hDp) / 3) : 0;
        int hPadPx = Math.round((basePadDp + extraHorizDp) * density);
        int vPadPx = Math.round(basePadDp * density);
        views.setViewPadding(R.id.circle_widget_root, hPadPx, vPadPx, hPadPx, vPadPx);

        // Scale typography smoothly with widget size so extending actually enlarges readability
        float headerSp = shortSideDp >= 215 ? 12.5f : (shortSideDp >= 165 ? 11.5f : 10.5f);
        float subSp = shortSideDp >= 215 ? 11.0f : (shortSideDp >= 165 ? 10.0f : 9.5f);
        float pillSp = shortSideDp >= 215 ? 12.0f : (shortSideDp >= 165 ? 11.0f : 10.5f);
        views.setTextViewTextSize(R.id.txt_circle_intake, TypedValue.COMPLEX_UNIT_SP, headerSp);
        views.setTextViewTextSize(R.id.txt_circle_cutoff_badge, TypedValue.COMPLEX_UNIT_SP, subSp);
        views.setTextViewTextSize(R.id.txt_circle_last_log, TypedValue.COMPLEX_UNIT_SP, subSp);
        views.setTextViewTextSize(R.id.txt_circle_cup_action, TypedValue.COMPLEX_UNIT_SP, pillSp);

        int ringDp = Math.max(80, shortSideDp - 40);
        int pxSize = Math.round(ringDp * Math.min(3.0f, Math.max(2.0f, density)));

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
