import React, {useMemo, useState} from 'react';
import {Check, Droplet, Dumbbell, Edit3, Plus, Trash2, X} from 'lucide-react';
import {useWellness} from '../context/WellnessContext';
import {WorkoutCategory, WorkoutSession} from '../types/wellness';
import {
  computeSimpleWorkoutBoostMl,
  mlToDisplay,
  toDateKey,
} from '../utils/wellnessEngine';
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

export const WorkoutsView: React.FC = () => {
  const {
    snapshot,
    workoutConsistency,
    quickMarkWorkedOutToday,
    saveWorkout,
    deleteWorkout,
    updateProfile,
  } = useWellness();

  const unit = snapshot.profile.volumeUnit;

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dateKey, setDateKey] = useState<string>(toDateKey());
  const [category, setCategory] = useState<WorkoutCategory>('workout');
  const [durationStr, setDurationStr] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [addHydrationBoost, setAddHydrationBoost] = useState<boolean>(
    snapshot.profile.autoLinkWorkoutSweat
  );

  const workouts = useMemo(
    () =>
      snapshot.workouts
        .filter((w) => !w.deletedAt)
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.timestamp.localeCompare(a.timestamp)),
    [snapshot.workouts]
  );

  const openModal = (existing?: WorkoutSession) => {
    if (existing) {
      setEditingId(existing.id);
      setDateKey(existing.dateKey);
      setCategory(existing.category);
      setDurationStr(existing.durationMin ? String(existing.durationMin) : '');
      setNotes(existing.notes ?? '');
      setAddHydrationBoost(existing.addHydrationBoost);
    } else {
      setEditingId(null);
      setDateKey(toDateKey());
      setCategory('workout');
      setDurationStr('');
      setNotes('');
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
    });
    setShowModal(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Workout Tracker
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            Simply track the days you work out—no complex intensity, environment, or calorie inputs.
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
                onClick={() => quickMarkWorkedOutToday('workout')}
                className="px-6 py-3.5 rounded-2xl bg-white text-emerald-700 hover:bg-emerald-50 text-sm font-bold shadow-lg active:scale-[0.97] transition min-h-[52px] whitespace-nowrap"
              >
                Mark Worked Out Today
              </button>
            ) : (
              <button
                onClick={() => openModal()}
                className="px-6 py-3.5 rounded-2xl bg-white/15 hover:bg-white/25 text-white text-sm font-semibold transition min-h-[48px] whitespace-nowrap"
              >
                Log Another Session
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Settings & History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Hydration Connection
          </h2>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={snapshot.profile.autoLinkWorkoutSweat}
              onChange={(e) => updateProfile({autoLinkWorkoutSweat: e.target.checked})}
              className="mt-1 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Automatically add a simple +{mlToDisplay(350, unit)} hydration bump when marking a workout day
            </span>
          </label>
          <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
            You can always uncheck this per workout if you only want to track training consistency without changing your water goal.
          </p>
        </div>

        <div className="lg:col-span-8 rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white pb-3 border-b border-slate-100 dark:border-slate-800">
            Workout Log ({workouts.length})
          </h2>

          {workouts.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                No workouts logged yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Tap &quot;Mark Worked Out Today&quot; whenever you train or stay active.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {workouts.map((w) => (
                <li key={w.id} className="py-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <WorkoutIcon category={w.category} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {WORKOUT_CATEGORY_LABELS[w.category]}
                        {w.notes ? ` · ${w.notes}` : ''}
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
                      aria-label="Edit workout"
                      className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => deleteWorkout(w.id)}
                      aria-label="Delete workout"
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Simple Workout Logger / Editor Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4">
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
