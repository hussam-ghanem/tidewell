import React, {useMemo, useState} from 'react';
import {Bell, Check, ChevronDown, ChevronRight, Droplet, Edit3, Plus, Trash2, X} from 'lucide-react';
import {useWellness} from '../context/WellnessContext';
import {WorkoutCategory, WorkoutSession} from '../types/wellness';
import {
  computeSimpleWorkoutBoostMl,
  mlToDisplay,
  toDateKey,
} from '../utils/wellnessEngine';
import {getNextWorkoutReminderLabel} from '../utils/workoutNotifications';
import type {ExerciseItem} from '../training/types';
import {TrainingView} from './training/TrainingView';
import {EX} from './training/common';
import {WORKOUT_CATEGORY_LABELS, WorkoutIcon} from './DrinkIcon';

const CATEGORIES: WorkoutCategory[] = [
  'workout',
  'gym',
  'running',
  'walking',
  'home',
  'cycling',
  'sports',
];

const WorkoutLog: React.FC<{
  onOpenSettings?: (section?: 'profile' | 'drinks' | 'reminders' | 'backup') => void;
}> = ({onOpenSettings}) => {
  const {
    snapshot,
    now,
    workoutConsistency,
    saveWorkout,
    deleteWorkout,
    updateReminders,
  } = useWellness();

  const unit = snapshot.profile.volumeUnit;

  const [showModal, setShowModal] = useState(false);
  const [items, setItems] = useState<ExerciseItem[] | undefined>(undefined);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dateKey, setDateKey] = useState<string>(toDateKey());
  const [category, setCategory] = useState<WorkoutCategory>('workout');
  const [durationStr, setDurationStr] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [addHydrationBoost, setAddHydrationBoost] = useState<boolean>(
    snapshot.profile.autoLinkWorkoutSweat
  );

  const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});

  const workouts = useMemo(
    () =>
      snapshot.workouts
        .filter((w) => !w.deletedAt)
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.timestamp.localeCompare(a.timestamp)),
    [snapshot.workouts]
  );

  const groupedWorkouts = useMemo(() => {
    const byDay = new Map<string, WorkoutSession[]>();
    for (const w of workouts) {
      const arr = byDay.get(w.dateKey) ?? [];
      arr.push(w);
      byDay.set(w.dateKey, arr);
    }
    return Array.from(byDay.entries()).map(([dk, items]) => ({
      dateKey: dk,
      items,
      totalDurationMin: items.reduce((sum, x) => sum + (x.durationMin ?? 0), 0),
      totalBoostMl: items
        .filter((x) => x.addHydrationBoost)
        .reduce((sum, x) => sum + x.sweatBoostMl, 0),
    }));
  }, [workouts]);

  const toggleDayExpand = (dk: string) => {
    setExpandedDays((prev) => ({...prev, [dk]: !prev[dk]}));
  };

  const openModal = (existing?: WorkoutSession) => {
    if (existing) {
      setEditingId(existing.id);
      setDateKey(existing.dateKey);
      setCategory(existing.category);
      setDurationStr(existing.durationMin ? String(existing.durationMin) : '');
      setNotes(existing.notes ?? '');
      setItems(existing.items);
      setAddHydrationBoost(existing.addHydrationBoost);
    } else {
      setEditingId(null);
      setDateKey(toDateKey());
      setCategory('workout');
      setDurationStr('');
      setNotes('');
      setItems(undefined);
      setAddHydrationBoost(snapshot.profile.autoLinkWorkoutSweat);
    }
    setShowModal(true);
  };

  const rawDur = parseInt(durationStr, 10);
  const parsedDuration =
    durationStr.trim() && Number.isFinite(rawDur) && rawDur > 0
      ? Math.min(480, Math.max(5, rawDur))
      : undefined;
  const previewBoostMl = computeSimpleWorkoutBoostMl(parsedDuration);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const safeDate = dateKey || toDateKey();
    const d = new Date(`${safeDate}T12:00:00`);
    saveWorkout({
      id: editingId ?? undefined,
      dateKey: safeDate,
      timestamp: d.toISOString(),
      category,
      durationMin: parsedDuration,
      notes: notes.trim() || undefined,
      addHydrationBoost,
      sweatBoostMl: previewBoostMl,
      ...(items ? {items} : {}),
    });
    setShowModal(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Every workout, including ones you log yourself.
          </p>
        </div>

        <button
          onClick={() => openModal()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition min-h-[42px] self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Log Past Day
        </button>
      </div>

      {/* Hero "Did You Work Out Today?" Card */}
      <section className="rounded-[28px] bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-900 text-white p-6 sm:p-8 shadow-xl shadow-emerald-950/15">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-3">
            <span className="text-xs font-medium text-emerald-100">
              {workoutConsistency.daysActiveThisWeek} active days this week · {workoutConsistency.daysActiveLast30} days in the last 30 days
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              {workoutConsistency.workedOutToday
                ? 'You worked out today'
                : 'Did you work out today?'}
            </h2>

            {/* 7-Day Dot Matrix */}
            <div className="flex items-center gap-2.5 pt-1">
              {workoutConsistency.weekDaysStatus.map((day) => (
                <div key={day.dateKey} className="flex flex-col items-center gap-1">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold transition ${
                      day.active
                        ? 'bg-white text-emerald-700 shadow-sm'
                        : 'bg-white/15 text-emerald-100'
                    }`}
                  >
                    {day.active ? <Check className="w-4 h-4" /> : day.label}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 shrink-0">
            {!workoutConsistency.workedOutToday ? (
              <button
                type="button"
                onClick={() => openModal()}
                className="px-6 py-3.5 rounded-2xl bg-white text-emerald-700 hover:bg-emerald-50 text-sm font-bold shadow-lg active:scale-[0.97] transition min-h-[52px] whitespace-nowrap"
              >
                Log Workout Today
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openModal()}
                className="px-6 py-3.5 rounded-2xl bg-white/15 hover:bg-white/25 text-white text-sm font-semibold transition min-h-[48px] whitespace-nowrap"
              >
                Log Another Session
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Workout Reminder Quick Strip */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-4 py-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Bell className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              Daily Workout Reminder
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {getNextWorkoutReminderLabel({
                enabled: Boolean(snapshot.reminders.workoutReminderEnabled),
                frequency: snapshot.reminders.workoutReminderFrequency ?? 'once',
                primaryTimeHHmm: snapshot.reminders.workoutReminderTime ?? '17:00',
                secondTimeHHmm: snapshot.reminders.workoutReminderSecondTime ?? '19:30',
                workedOutToday: workoutConsistency.workedOutToday,
                now,
              })}
              {snapshot.reminders.workoutReminderEnabled && !workoutConsistency.workedOutToday
                ? ` · ${(snapshot.reminders.workoutReminderFrequency ?? 'once') === 'twice' ? '2x/day' : '1x/day'}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenSettings && (
            <button
              type="button"
              onClick={() => onOpenSettings('reminders')}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px]"
            >
              Adjust
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              updateReminders({
                workoutReminderEnabled: !snapshot.reminders.workoutReminderEnabled,
              })
            }
            aria-pressed={Boolean(snapshot.reminders.workoutReminderEnabled)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition min-h-[36px] ${
              snapshot.reminders.workoutReminderEnabled
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {snapshot.reminders.workoutReminderEnabled ? 'On' : 'Turn On'}
          </button>
        </div>
      </section>

      {/* Workout History */}
      <section className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white pb-3 border-b border-slate-100 dark:border-slate-800">
          Workout Log ({workouts.length})
        </h2>

        {workouts.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              No workouts logged yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Tap &quot;Log Workout Today&quot; whenever you train or stay active.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {groupedWorkouts.map((group) => {
              if (group.items.length === 1) {
                const w = group.items[0];
                return (
                  <li key={w.id} className="py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <WorkoutIcon category={w.category} className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {WORKOUT_CATEGORY_LABELS[w.category]}
                          {w.title ? ` · ${w.title}` : ''}{w.notes ? ` · ${w.notes}` : ''}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="font-mono-tabular">{w.dateKey}</span>
                          {w.durationMin && (
                            <>
                              <span>·</span>
                              <span className="font-mono-tabular">{w.durationMin}m</span>
                            </>
                          )}
                          {w.addHydrationBoost && (
                            <>
                              <span>·</span>
                              <span className="text-sky-600 dark:text-sky-400 inline-flex items-center gap-0.5 font-mono-tabular">
                                <Droplet className="w-3 h-3" />+{mlToDisplay(w.sweatBoostMl, unit)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => openModal(w)}
                        aria-label={`Edit ${WORKOUT_CATEGORY_LABELS[w.category]} on ${w.dateKey}`}
                        className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 min-h-[44px] min-w-[44px] flex items-center justify-center"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => deleteWorkout(w.id)}
                        aria-label={`Delete ${WORKOUT_CATEGORY_LABELS[w.category]} on ${w.dateKey}`}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 min-h-[44px] min-w-[44px] flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              }

              const isExpanded = Boolean(expandedDays[group.dateKey]);
              const primary = group.items[0];
              return (
                <li key={group.dateKey} className="py-2">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleDayExpand(group.dateKey)}
                    className="w-full py-2 flex items-center justify-between gap-3 text-left rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/40 px-1.5 transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <WorkoutIcon category={primary.category} className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {group.items.length} workouts ·{' '}
                          <span className="font-mono-tabular">{group.dateKey}</span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="truncate">
                            {group.items
                              .map((x) => WORKOUT_CATEGORY_LABELS[x.category])
                              .slice(0, 3)
                              .join(', ')}
                          </span>
                          {group.totalDurationMin > 0 && (
                            <>
                              <span>·</span>
                              <span className="font-mono-tabular">{group.totalDurationMin}m total</span>
                            </>
                          )}
                          {group.totalBoostMl > 0 && (
                            <>
                              <span>·</span>
                              <span className="text-sky-600 dark:text-sky-400 inline-flex items-center gap-0.5 font-mono-tabular">
                                <Droplet className="w-3 h-3" />+{mlToDisplay(group.totalBoostMl, unit)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="p-2 text-slate-500 dark:text-slate-400 shrink-0">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <ul className="mt-1 ml-6 pl-4 border-l-2 border-emerald-200 dark:border-emerald-900 space-y-1">
                      {group.items.map((w) => (
                        <li
                          key={w.id}
                          className="py-2 flex items-center justify-between gap-2 text-sm"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <WorkoutIcon
                              category={w.category}
                              className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                                {WORKOUT_CATEGORY_LABELS[w.category]}
                                {w.notes ? ` · ${w.notes}` : ''}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                                {w.durationMin && (
                                  <span className="font-mono-tabular">{w.durationMin}m</span>
                                )}
                                {w.addHydrationBoost && (
                                  <span className="text-sky-600 dark:text-sky-400 font-mono-tabular">
                                    +{mlToDisplay(w.sweatBoostMl, unit)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              onClick={() => openModal(w)}
                              aria-label={`Edit ${WORKOUT_CATEGORY_LABELS[w.category]}`}
                              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 min-h-[40px] min-w-[40px] flex items-center justify-center"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => deleteWorkout(w.id)}
                              aria-label={`Delete ${WORKOUT_CATEGORY_LABELS[w.category]}`}
                              className="p-2 rounded-lg text-slate-400 hover:text-rose-600 min-h-[40px] min-w-[40px] flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Simple Workout Logger / Editor Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingId ? 'Edit Workout' : 'Log Workout'}
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                  Activity (optional tag)
                </label>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setCategory(c)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition ${
                        category === c
                          ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <WorkoutIcon category={c} className="w-3.5 h-3.5" />
                      {WORKOUT_CATEGORY_LABELS[c]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={dateKey}
                    onChange={(e) => setDateKey(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Duration (min · optional)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={360}
                    placeholder="Optional"
                    value={durationStr}
                    onChange={(e) => setDurationStr(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Notes (optional)
                </label>
                <input
                  type="text"
                  maxLength={70}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Upper body, Morning walk"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <label className="flex items-start gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={addHydrationBoost}
                  onChange={(e) => setAddHydrationBoost(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <div className="text-xs leading-relaxed">
                  <span className="font-semibold text-slate-900 dark:text-white block">
                    Add +{mlToDisplay(previewBoostMl, unit)} to today&apos;s water goal
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    Uncheck to log workout independently of hydration.
                  </span>
                </div>
              </label>

              {items?.map((item, i) => (
                <div key={item.id}>
                  <div className="text-xs font-semibold mb-1">{EX[item.id]?.name ?? item.id}</div>
                  {item.sets.map((set, k) => (
                    <div key={k} className="flex gap-2 mb-1">
                      {(['reps', 'weight'] as const).map((field) => (
                        <label key={field} className="flex-1 text-[11px] text-slate-500">
                          Set {k + 1} {field === 'reps' ? (EX[item.id]?.mode === 'time' ? 'seconds' : 'reps') : 'kg'}
                          <input
                            type="number"
                            min={0}
                            value={set[field] ?? ''}
                            onChange={(ev) => setItems(items.map((x, a) => a !== i ? x : {...x, sets: x.sets.map((y, b) => b !== k ? y : {...y, [field]: ev.target.value === '' ? '' : +ev.target.value})}))}
                            className="w-full min-h-[40px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-sm"
                          />
                        </label>
                      ))}
                    </div>
                  ))}
                </div>
              ))}

              <button
                type="submit"
                className="w-full rounded-xl bg-emerald-600 text-white py-3 text-sm font-semibold hover:bg-emerald-700 min-h-[48px]"
              >
                Save Workout
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const WorkoutsView: React.FC<{
  onOpenSettings?: (section?: 'profile' | 'drinks' | 'reminders' | 'backup') => void;
}> = (props) => <TrainingView log={<WorkoutLog {...props} />} />;
