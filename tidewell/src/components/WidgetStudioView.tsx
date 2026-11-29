import React, {useMemo, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  BellOff,
  Check,
  Clock,
  Code2,
  Copy,
  Smartphone,
} from 'lucide-react';
import {motion} from 'motion/react';
import {useWellness} from '../context/WellnessContext';
import {formatTimeAgo, formatTimeShort, mlToDisplay} from '../utils/wellnessEngine';
import {DrinkIcon} from './DrinkIcon';

type WallpaperStyle = 'material-light' | 'deep-ocean' | 'frosted-glass';

export const WidgetStudioView: React.FC = () => {
  const {
    snapshot,
    now,
    todayIntakeMl,
    totalGoalMl,
    lastHydrationLog,
    cutoffStatus,
    showCutoffAlert,
    logDrink,
    togglePinWidgetCup,
    moveCupOrder,
  } = useWellness();

  const [wallpaper, setWallpaper] = useState<WallpaperStyle>('material-light');
  const [showKotlin, setShowKotlin] = useState(false);
  const [copied, setCopied] = useState(false);

  const unit = snapshot.profile.volumeUnit;
  const pct = totalGoalMl > 0 ? Math.min(100, Math.round((todayIntakeMl / totalGoalMl) * 100)) : 0;

  const pinnedAll = useMemo(
    () => snapshot.cups.filter((c) => c.pinnedToWidget),
    [snapshot.cups]
  );

  const pinnedCups = useMemo(() => {
    return (pinnedAll.length > 0 ? pinnedAll : snapshot.cups).slice(0, 4);
  }, [pinnedAll, snapshot.cups]);

  const lastDrink = lastHydrationLog
    ? snapshot.drinks.find((d) => d.id === lastHydrationLog.drinkTypeId)
    : null;

  const widgetSurfaceClass =
    wallpaper === 'deep-ocean'
      ? 'bg-slate-900/95 text-white border-slate-700/80'
      : wallpaper === 'frosted-glass'
        ? 'bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl text-slate-900 dark:text-white border-white/60 dark:border-slate-700/60'
        : 'bg-[#EEF5FB] text-slate-900 border-sky-200/80';

  const wallpaperBackdropClass =
    wallpaper === 'deep-ocean'
      ? 'bg-gradient-to-br from-slate-950 via-sky-950 to-slate-900'
      : wallpaper === 'frosted-glass'
        ? 'bg-gradient-to-br from-sky-500 via-cyan-600 to-indigo-700'
        : 'bg-gradient-to-br from-sky-100 via-slate-100 to-indigo-100 dark:from-slate-900 dark:via-slate-800 dark:to-slate-900';

  const kotlinGlanceCode = useMemo(() => {
    const quickButtonsCode = pinnedCups
      .slice(0, 4)
      .map(
        (c) =>
          `QuickLogButton(label = "+${mlToDisplay(c.volumeMl, unit)}", volumeMl = ${c.volumeMl}, drinkId = "${c.drinkTypeId}")`
      )
      .join('\n                        ');

    return `package com.tidewell.app.widget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.glance.*
import androidx.glance.appwidget.*
import androidx.glance.layout.*
import androidx.glance.text.*

class TidewellHydrationWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val state = HydrationStore.readToday(context) // intakeMl, goalMl, lastLogLabel, cutoffActive
        provideContent {
            GlanceTheme {
                Column(
                    modifier = GlanceModifier
                        .fillMaxSize()
                        .background(GlanceTheme.colors.surface)
                        .padding(14.dp)
                ) {
                    Row(
                        modifier = GlanceModifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = GlanceModifier.defaultWeight()) {
                            Text(
                                text = "\${state.intakeMl} / \${state.goalMl} ml",
                                style = TextStyle(fontWeight = FontWeight.Bold)
                            )
                            Text(
                                text = if (state.cutoffActive) "Bedtime cutoff active · Taper fluids" else "Last log: \${state.lastLogLabel}",
                                style = TextStyle(color = GlanceTheme.colors.onSurfaceVariant)
                            )
                        }
                        Text(text = "\${state.percent}%")
                    }
                    Spacer(modifier = GlanceModifier.height(10.dp))
                    LinearProgressIndicator(
                        progress = state.percent / 100f,
                        modifier = GlanceModifier.fillMaxWidth().height(8.dp)
                    )
                    Spacer(modifier = GlanceModifier.height(12.dp))
                    Row(
                        modifier = GlanceModifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        ${quickButtonsCode}
                    }
                }
            }
        }
    }
}`;
  }, [pinnedCups, unit]);

  const copyKotlin = async () => {
    try {
      await navigator.clipboard.writeText(kotlinGlanceCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Android Home Screen Widget
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            Interactive Material You widget preview—tap any log button to record drinks directly.
          </p>
        </div>

        <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-1 self-start">
          {(
            [
              {id: 'material-light', label: 'Material Light'},
              {id: 'deep-ocean', label: 'Deep Ocean'},
              {id: 'frosted-glass', label: 'Glass'},
            ] as const
          ).map((w) => (
            <button
              key={w.id}
              onClick={() => setWallpaper(w.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap ${
                wallpaper === w.id
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <motion.div
          initial={{opacity: 0, y: 12}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.28}}
          className={`lg:col-span-7 rounded-3xl p-4 sm:p-7 ${wallpaperBackdropClass} border border-slate-200 dark:border-slate-800 shadow-inner space-y-5`}
        >
          <div className="flex items-center justify-between text-xs font-mono-tabular px-2 opacity-80 text-slate-900 dark:text-white">
            <span>{now.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}</span>
            <span className="inline-flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5" />
              Android Home Preview
            </span>
          </div>

          {/* 4x2 Rich Android Control Widget */}
          <div>
            <p className="text-[11px] font-medium mb-2 px-1 text-slate-700 dark:text-slate-200 opacity-80">
              4 × 2 Rich Hydration Widget (up to 4 pinned cups)
            </p>
            <div className={`rounded-[28px] border p-5 shadow-xl transition-colors ${widgetSurfaceClass}`}>
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono-tabular text-2xl font-bold tracking-tight">
                      {mlToDisplay(todayIntakeMl, unit)}
                    </span>
                    <span className="text-xs opacity-70 font-mono-tabular">
                      / {mlToDisplay(totalGoalMl, unit)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs opacity-75">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      Last log:{' '}
                      {lastHydrationLog
                        ? `${formatTimeAgo(lastHydrationLog.timestamp, now)} · ${lastDrink?.name ?? 'Drink'}`
                        : 'None today'}
                    </span>
                  </div>
                </div>

                <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
                  <svg viewBox="0 0 56 56" className="w-14 h-14 -rotate-90">
                    <circle
                      cx="28"
                      cy="28"
                      r="22"
                      fill="none"
                      stroke="currentColor"
                      strokeOpacity="0.14"
                      strokeWidth="5"
                    />
                    <circle
                      cx="28"
                      cy="28"
                      r="22"
                      fill="none"
                      stroke={showCutoffAlert ? '#6366F1' : '#0284C7'}
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 22}
                      strokeDashoffset={2 * Math.PI * 22 * (1 - pct / 100)}
                      style={{transition: 'stroke-dashoffset 500ms cubic-bezier(0.16, 1, 0.3, 1)'}}
                    />
                  </svg>
                  <span className="absolute font-mono-tabular text-xs font-bold">{pct}%</span>
                </div>
              </div>

              {showCutoffAlert && (
                <div className="mt-3 rounded-xl bg-indigo-600/15 border border-indigo-500/35 px-3 py-2 flex items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-200">
                  <BellOff className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Stop drinking cutoff active ({formatTimeShort(cutoffStatus.cutoffTimeFormatted)}) · Taper fluids
                  </span>
                </div>
              )}

              <div className="mt-4 h-2 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    showCutoffAlert ? 'bg-indigo-500' : 'bg-sky-500'
                  }`}
                  style={{width: `${pct}%`}}
                />
              </div>

              <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
                {pinnedCups.map((cup) => {
                  const drink =
                    snapshot.drinks.find((d) => d.id === cup.drinkTypeId) ?? snapshot.drinks[0];
                  const iconKey = cup.iconKey ?? drink.iconKey;
                  const colorHex = cup.colorHex ?? drink.colorHex;
                  return (
                    <motion.button
                      key={cup.id}
                      whileTap={{scale: 0.94}}
                      onClick={() => logDrink(cup.volumeMl, drink.id, 'Widget Log')}
                      className={`flex flex-col items-center justify-center gap-1 rounded-2xl py-2.5 px-2 min-h-[56px] transition border ${
                        wallpaper === 'deep-ocean'
                          ? 'bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-white'
                          : 'bg-white/90 dark:bg-slate-800/90 hover:bg-white border-black/5 dark:border-white/10 text-slate-900 dark:text-white'
                      }`}
                    >
                      <DrinkIcon iconKey={iconKey} color={colorHex} className="w-4 h-4" />
                      <span className="font-mono-tabular text-xs font-semibold">
                        +{mlToDisplay(cup.volumeMl, unit)}
                      </span>
                      <span className="text-[10px] opacity-70 truncate max-w-full">
                        {cup.label}
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 4x1 Compact Android Bar Widget — fits all pinned buttons cleanly */}
          <div>
            <p className="text-[11px] font-medium mb-2 px-1 text-slate-700 dark:text-slate-200 opacity-80">
              4 × 1 Compact Bar Widget (fits all {pinnedCups.length} pinned cups)
            </p>
            <div className={`rounded-[22px] border px-3.5 py-3 shadow-lg space-y-2.5 ${widgetSurfaceClass}`}>
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="font-mono-tabular text-xs sm:text-sm font-bold flex items-center gap-2 min-w-0">
                  <span className="truncate">
                    {pct}% · {mlToDisplay(todayIntakeMl, unit)}
                  </span>
                  {showCutoffAlert && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 shrink-0">
                      <BellOff className="w-3 h-3" />
                      Cutoff
                    </span>
                  )}
                </div>
                <span className="text-[11px] opacity-75 truncate shrink-0">
                  {showCutoffAlert
                    ? `Stop at ${formatTimeShort(cutoffStatus.cutoffTimeFormatted)}`
                    : lastHydrationLog
                      ? `Last: ${formatTimeAgo(lastHydrationLog.timestamp, now)}`
                      : 'Tap to log'}
                </span>
              </div>

              <div
                className="grid gap-1.5"
                style={{gridTemplateColumns: `repeat(${Math.max(1, pinnedCups.length)}, minmax(0, 1fr))`}}
              >
                {pinnedCups.map((cup) => {
                  const drink =
                    snapshot.drinks.find((d) => d.id === cup.drinkTypeId) ?? snapshot.drinks[0];
                  const iconKey = cup.iconKey ?? drink.iconKey;
                  const colorHex = cup.colorHex ?? drink.colorHex;
                  return (
                    <motion.button
                      key={cup.id}
                      whileTap={{scale: 0.94}}
                      onClick={() => logDrink(cup.volumeMl, drink.id, 'Compact Widget')}
                      className={`flex items-center justify-center gap-1 px-1.5 py-2 rounded-xl text-[11px] font-mono-tabular font-semibold transition min-h-[38px] border ${
                        wallpaper === 'deep-ocean'
                          ? 'bg-sky-600/90 hover:bg-sky-500 border-sky-500 text-white'
                          : 'bg-sky-600 hover:bg-sky-700 border-sky-600 text-white'
                      }`}
                    >
                      <DrinkIcon
                        iconKey={iconKey}
                        color={wallpaper === 'deep-ocean' ? '#E0F2FE' : colorHex === '#0284C7' ? '#FFFFFF' : '#FFFFFF'}
                        className="w-3 h-3 shrink-0"
                      />
                      <span className="truncate">
                        +{mlToDisplay(cup.volumeMl, unit, false)}
                        <span className="hidden sm:inline"> {unit}</span>
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </div>
        </motion.div>

        {/* Right Panel: Pin Buttons (4 max, Reorder for 4x1 top 2) & Kotlin Export */}
        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Pin &amp; Order Widget Cups
              </h2>
              <span className="text-xs font-mono-tabular font-semibold text-sky-600 dark:text-sky-400">
                {Math.min(4, pinnedAll.length)} / 4 pinned
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Both 4×2 and 4×1 widgets display up to 4 pinned cups—use arrows to reorder them.
            </p>
            <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {snapshot.cups.map((cup, idx) => {
                const drink =
                  snapshot.drinks.find((d) => d.id === cup.drinkTypeId) ?? snapshot.drinks[0];
                const iconKey = cup.iconKey ?? drink.iconKey;
                const colorHex = cup.colorHex ?? drink.colorHex;
                const pinSlotIdx = pinnedCups.findIndex((p) => p.id === cup.id);
                const slotText = pinSlotIdx >= 0 ? `Slot ${pinSlotIdx + 1}` : null;

                return (
                  <li key={cup.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <DrinkIcon iconKey={iconKey} color={colorHex} className="w-4 h-4 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {cup.label}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular truncate">
                          {mlToDisplay(cup.volumeMl, unit)}
                          {slotText ? ` · ${slotText}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => moveCupOrder(cup.id, -1)}
                        disabled={idx === 0}
                        aria-label="Move up"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-25"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => moveCupOrder(cup.id, 1)}
                        disabled={idx === snapshot.cups.length - 1}
                        aria-label="Move down"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-25"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => togglePinWidgetCup(cup.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition min-h-[36px] ${
                          cup.pinnedToWidget
                            ? 'bg-sky-600 text-white'
                            : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {cup.pinnedToWidget ? 'Pinned' : 'Pin'}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Native Android Jetpack Glance Code
                </h2>
              </div>
              <button
                onClick={() => setShowKotlin((v) => !v)}
                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
              >
                {showKotlin ? 'Hide' : 'View Kotlin'}
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
              Installing from Chrome puts Tidewell on your home screen offline (with long-press quick shortcuts), while Android only allows native <code className="font-mono">.apk</code> builds to appear in the phone&apos;s Widgets picker. When packaged in Android Studio with this Jetpack Glance code, the widget and app share the same on-device storage and stay synced even with no Wi-Fi.
            </p>

            {showKotlin && (
              <div className="mt-4">
                <div className="flex justify-end mb-2">
                  <button
                    onClick={copyKotlin}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium hover:opacity-90"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy Kotlin'}
                  </button>
                </div>
                <pre className="rounded-xl bg-slate-950 text-slate-100 p-3.5 text-[11px] font-mono overflow-x-auto max-h-64 leading-relaxed">
                  {kotlinGlanceCode}
                </pre>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
