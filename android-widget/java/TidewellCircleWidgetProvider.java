package com.tidewell.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.DisplayMetrics;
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
        if (context == null || intent == null) return;
        try {
            if (ACTION_LOG_DEFAULT.equals(intent.getAction())) {
                TidewellWidgetStore.recordDefaultCupTap(context);
                updateAll(context);
                TidewellWidgetProvider.updateAll(context);
                TidewellCompactWidgetProvider.updateAll(context);
            }
        } catch (Throwable ignored) {
        }
    }

    public static void updateAll(Context context) {
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            if (manager == null) return;
            ComponentName component = new ComponentName(context, TidewellCircleWidgetProvider.class);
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

    private static Bitmap renderCircleRingBitmap(
            TidewellWidgetStore.WidgetSnapshot state,
            TidewellWidgetStore.CupItem defaultCup,
            int accentColor,
            int pxSize,
            int targetCircleDp
    ) {
        // Keep Bitmap <= 320px (~409 KB) so RemoteViews never exceeds Android's 1MB Binder transaction limit
        int size = Math.max(160, Math.min(320, pxSize));
        Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        int targetDpi = Math.max(
                DisplayMetrics.DENSITY_HIGH,
                Math.round((size / (float) Math.max(60, targetCircleDp)) * 160f)
        );
        bitmap.setDensity(targetDpi);

        Canvas canvas = new Canvas(bitmap);
        float center = size / 2f;

        // Floating circular orb backdrop so the center 1x1 circle stands out crisply over any wallpaper
        Paint orbBg = new Paint(Paint.ANTI_ALIAS_FLAG);
        orbBg.setStyle(Paint.Style.FILL);
        orbBg.setColor(0xF5FFFFFF);
        canvas.drawCircle(center, center, center - 2.5f, orbBg);

        Paint orbRim = new Paint(Paint.ANTI_ALIAS_FLAG);
        orbRim.setStyle(Paint.Style.STROKE);
        orbRim.setStrokeWidth(Math.max(2f, size * 0.012f));
        orbRim.setColor(state.cutoffActive ? 0x554F46E5 : 0x440284C7);
        canvas.drawCircle(center, center, center - orbRim.getStrokeWidth(), orbRim);

        float stroke = size * 0.095f;
        float pad = stroke * 1.15f;
        RectF oval = new RectF(pad, pad, size - pad, size - pad);

        // Background track ring
        Paint trackPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        trackPaint.setStyle(Paint.Style.STROKE);
        trackPaint.setStrokeWidth(stroke);
        trackPaint.setColor(state.cutoffActive ? 0x264F46E5 : 0x220284C7);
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

        // Percentage centered cleanly inside ring
        Paint pctPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        pctPaint.setColor(0xFF0F172A);
        pctPaint.setTextAlign(Paint.Align.CENTER);
        pctPaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        pctPaint.setTextSize(size * 0.25f);

        // 1-tap default cup volume right below percentage inside circle
        Paint subPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        subPaint.setColor(accentColor);
        subPaint.setTextAlign(Paint.Align.CENTER);
        subPaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        subPaint.setTextSize(size * 0.11f);

        String pctLabel = state.percent + "%";
        String tapLabel = "+" + TidewellWidgetStore.formatVolume(defaultCup.volumeMl, state.unit, true);

        canvas.drawText(pctLabel, center, center + size * 0.04f, pctPaint);
        canvas.drawText(tapLabel, center, center + size * 0.19f, subPaint);

        return bitmap;
    }

    private static void updateWidget(Context context, AppWidgetManager manager, int widgetId) {
        TidewellWidgetStore.WidgetSnapshot state = TidewellWidgetStore.readSnapshot(context);
        TidewellWidgetStore.CupItem defaultCup = TidewellWidgetStore.readDefaultCup(context);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.appwidget_tidewell_circle);

        String intakeStr = TidewellWidgetStore.formatVolume(state.intakeMl, state.unit, true);
        String goalStr = "/ " + TidewellWidgetStore.formatVolume(state.goalMl, state.unit, true);
        String compactStr = TidewellWidgetStore.formatVolume(state.intakeMl, state.unit, false)
                + "/" + TidewellWidgetStore.formatVolume(state.goalMl, state.unit, true);

        views.setTextViewText(R.id.txt_circle_intake, intakeStr);
        views.setTextViewText(R.id.txt_circle_goal, goalStr);
        views.setTextViewText(R.id.txt_circle_compact_fallback, compactStr);

        float density = context.getResources().getDisplayMetrics().density;
        views.setViewVisibility(R.id.txt_circle_cutoff_badge, View.VISIBLE);
        views.setTextViewText(R.id.txt_circle_cutoff_badge, "Cutoff " + state.cutoffTimeLabel);
        if (state.cutoffActive) {
            int padH = Math.round(6f * density);
            int padV = Math.round(2f * density);
            views.setViewPadding(R.id.txt_circle_cutoff_badge, padH, padV, padH, padV);
            views.setInt(R.id.txt_circle_cutoff_badge, "setBackgroundResource", R.drawable.widget_cutoff_bg);
            views.setTextColor(R.id.txt_circle_cutoff_badge, 0xFF3730A3);
        } else {
            views.setViewPadding(R.id.txt_circle_cutoff_badge, 0, 0, 0, 0);
            views.setInt(R.id.txt_circle_cutoff_badge, "setBackgroundResource", 0);
            views.setTextColor(R.id.txt_circle_cutoff_badge, 0xFFFFFFFF);
        }

        if (state.lastLogMs > 0L) {
            views.setTextViewText(R.id.txt_circle_last_log, "Last: " + TidewellWidgetStore.formatTimeAgo(state.lastLogMs));
            views.setTextViewText(R.id.txt_circle_last_drink, state.lastDrinkName);
        } else {
            views.setTextViewText(R.id.txt_circle_last_log, "No logs today");
            views.setTextViewText(R.id.txt_circle_last_drink, defaultCup.label);
        }

        int cupColor = TidewellWidgetStore.parseColorSafe(defaultCup.colorHex, 0xFF0284C7);
        int ringAccent = state.cutoffActive ? 0xFF4F46E5 : cupColor;

        Bundle options = manager.getAppWidgetOptions(widgetId);
        boolean isLandscape = context.getResources().getConfiguration().orientation
                == Configuration.ORIENTATION_LANDSCAPE;
        int wDp = 240;
        int hDp = 240;
        if (options != null) {
            int minW = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 220);
            int maxW = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minW);
            int minH = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 220);
            int maxH = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minH);
            wDp = Math.max(110, isLandscape ? maxW : minW);
            hDp = Math.max(110, isLandscape ? minH : maxH);
        }

        // On 3-column+ widgets (3x3, 3x2, 4x3, 5x3), place intake/goal on left flank and cutoff/last on right flank,
        // leaving the background transparent and the ~1x1 circle centered in the middle with nothing above/below it.
        boolean showSideInfo = wDp >= 175;
        views.setViewVisibility(R.id.circle_left_info, showSideInfo ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.circle_right_info, showSideInfo ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.txt_circle_compact_fallback, showSideInfo ? View.GONE : View.VISIBLE);

        // Scale flank typography comfortably without horizontal clipping
        boolean wideFlanks = wDp >= 250;
        float intakeSp = wideFlanks ? 16.5f : 14.5f;
        float goalSp = wideFlanks ? 12.5f : 11.0f;
        float cutoffSp = wideFlanks ? 12.0f : 10.5f;
        float lastSp = wideFlanks ? 12.5f : 11.0f;
        float drinkSp = wideFlanks ? 11.5f : 10.5f;
        views.setTextViewTextSize(R.id.txt_circle_intake, TypedValue.COMPLEX_UNIT_SP, intakeSp);
        views.setTextViewTextSize(R.id.txt_circle_goal, TypedValue.COMPLEX_UNIT_SP, goalSp);
        views.setTextViewTextSize(R.id.txt_circle_cutoff_badge, TypedValue.COMPLEX_UNIT_SP, cutoffSp);
        views.setTextViewTextSize(R.id.txt_circle_last_log, TypedValue.COMPLEX_UNIT_SP, lastSp);
        views.setTextViewTextSize(R.id.txt_circle_last_drink, TypedValue.COMPLEX_UNIT_SP, drinkSp);

        int maxCircleByH = showSideInfo ? Math.max(72, hDp - 16) : Math.max(66, hDp - 34);
        int maxCircleByW = showSideInfo
                ? Math.max(72, Math.min(108, Math.round(wDp / 3f)))
                : Math.max(66, wDp - 24);
        int targetCircleDp = Math.max(66, Math.min(108, Math.min(maxCircleByW, maxCircleByH)));

        float renderScale = Math.min(3.0f, Math.max(2.0f, density));
        int pxSize = Math.max(160, Math.min(320, Math.round(targetCircleDp * renderScale)));

        Bitmap ringBitmap = renderCircleRingBitmap(state, defaultCup, ringAccent, pxSize, targetCircleDp);
        views.setImageViewBitmap(R.id.img_circle_gauge, ringBitmap);

        // Tap left or right flank info to open Tidewell app
        Intent openLeftIntent = new Intent(context, MainActivity.class);
        openLeftIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openLeftPending = PendingIntent.getActivity(context, 30, openLeftIntent, pendingFlags());
        views.setOnClickPendingIntent(R.id.circle_left_info, openLeftPending);

        Intent openRightIntent = new Intent(context, MainActivity.class);
        openRightIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openRightPending = PendingIntent.getActivity(context, 31, openRightIntent, pendingFlags());
        views.setOnClickPendingIntent(R.id.circle_right_info, openRightPending);

        // Tap center 1x1 circle orb to log Default Cup in 1 tap
        Intent ringIntent = new Intent(context, TidewellCircleWidgetProvider.class);
        ringIntent.setAction(ACTION_LOG_DEFAULT);
        ringIntent.setData(Uri.parse("tidewell://circle-default-log/ring"));
        ringIntent.addFlags(Intent.FLAG_RECEIVER_FOREGROUND | Intent.FLAG_INCLUDE_STOPPED_PACKAGES);
        PendingIntent ringPending = PendingIntent.getBroadcast(
                context,
                300,
                ringIntent,
                pendingFlags()
        );
        views.setOnClickPendingIntent(R.id.btn_circle_ring_log, ringPending);

        manager.updateAppWidget(widgetId, views);
        ringBitmap.recycle();
    }
}
