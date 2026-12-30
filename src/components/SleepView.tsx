import React, {useState} from 'react';
import {Moon, Pencil, Plus, Sun, Trash2, X} from 'lucide-react';
import {useWellness} from '../context/WellnessContext';
import {SleepQuality, SleepSession} from '../types/wellness';
import {
  addDays,
  checkSleepLog,
  computeSleepInterval,
  formatDuration,
  formatTimeShort,
  getProfileSleepGoalMin,
  isDaytimeNap,
  summarizeSleepByDay,
  toDateKey,
} from '../utils/wellnessEngine';

const card = 'rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-3';
const field = 'mt-1 w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-base text-slate-900 dark:text-white';
const GOALS = [7, 7.5, 8, 8.5, 9];
const QUALITY: [SleepQuality, string][] = [['rested', 'Good'], ['fair', 'Okay'], ['restless', 'Bad']];
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

interface Form {
  mode: 'add' | 'edit' | 'wake';
  id?: string;
  date: string; // the day you woke up
  bed: string;
  wake: string;
  quality: SleepQuality;
  notes: string;
}

export const SleepView: React.FC<{
  onOpenSettings?: (tab?: 'profile' | 'drinks' | 'reminders' | 'backup') => void;
}> = ({onOpenSettings}) => {
  const {
    snapshot, now, cutoffStatus, sleepTimerStatus, sleepEval, learnedSleep,
    startSleepTimer, cancelSleepTimer, finishSleepTimer, saveSleepSession, deleteSleepSession, updateProfile,
  } = useWellness();
  const [form, setForm] = useState<Form | null>(null);
  const [problem, setProblem] = useState<{block?: string; confirm?: string}>({});
  const [showAll, setShowAll] = useState(false);

  const profile = snapshot.profile;
  const goal = getProfileSleepGoalMin(profile);
  const sessions = snapshot.sleepSessions
    .filter((s) => !s.deletedAt)
    .sort((a, b) => new Date(b.wakeTimeISO).getTime() - new Date(a.wakeTimeISO).getTime());
  const days = summarizeSleepByDay(sessions);
  const week = Array.from({length: 7}, (_, i) => {
    const d = addDays(now, i - 6);
    return {key: toDateKey(d), name: d.toLocaleDateString([], {weekday: 'short'}), min: days.find((x) => x.dateKey === toDateKey(d))?.totalDurationMin ?? 0};
  });
  const top = Math.max(goal, ...week.map((d) => d.min));
  const lastNight = days.find((d) => d.dateKey === toDateKey(now) && d.hasMainSleep);

  const startISO = snapshot.activeSleepStartISO;
  const asleepMin = startISO ? Math.max(0, Math.round((now.getTime() - new Date(startISO).getTime()) / 60_000)) : 0;

  const open = (next: Form) => {
    setProblem({});
    setForm(next);
  };
  const addPast = () => open({mode: 'add', date: toDateKey(now), bed: sleepEval.recommendedBedTimeHHmm ?? '23:00', wake: profile.wakeTime, quality: 'rested', notes: ''});
  const edit = (s: SleepSession) =>
    open({mode: 'edit', id: s.id, date: s.dateKey, bed: hhmm(new Date(s.bedTimeISO)), wake: hhmm(new Date(s.wakeTimeISO)), quality: s.quality, notes: s.notes ?? ''});
  const wakeUp = () => {
    const forgot = sleepTimerStatus?.likelyForgotToStop;
    open({
      mode: 'wake',
      date: forgot ? sleepTimerStatus!.suggestedWakeDateKey : toDateKey(now),
      bed: hhmm(new Date(startISO!)),
      wake: forgot ? sleepTimerStatus!.suggestedWakeHHmm : hhmm(now),
      quality: 'rested',
      notes: '',
    });
  };

  // For the running timer the start is the exact moment you tapped, not a typed time.
  const interval = (f: Form) => {
    if (f.mode !== 'wake') return computeSleepInterval(f.bed, f.wake, f.date);
    const wake = new Date(`${f.date}T${f.wake}:00`);
    const bed = new Date(startISO!);
    return {dateKey: f.date, bedTimeISO: bed.toISOString(), wakeTimeISO: wake.toISOString(), durationMin: Math.round((wake.getTime() - bed.getTime()) / 60_000)};
  };
  const preview = form && /^\d{4}-\d\d-\d\d$/.test(form.date) && form.wake && form.bed ? interval(form) : null;
  const set = (patch: Partial<Form>) => {
    setProblem({});
    setForm((f) => (f ? {...f, ...patch} : f));
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !preview) return;
    const found = checkSleepLog(preview, sessions, now, form.id);
    // an unusual length is saved on the second tap
    if (found.block || (found.confirm && !problem.confirm)) return setProblem(found);
    if (form.mode === 'wake') finishSleepTimer(form.quality, form.notes.trim() || undefined, preview.wakeTimeISO);
    else saveSleepSession({id: form.id, ...preview, quality: form.quality, notes: form.notes.trim() || undefined});
    setForm(null);
  };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Sleep</h1>

      <section className="rounded-[28px] bg-gradient-to-br from-indigo-600 to-slate-900 text-white p-6 space-y-4">
        {startISO ? (
          <>
            <p className="text-sm text-indigo-200">Sleeping since {formatTimeShort(startISO)}</p>
            <p className="text-5xl font-extrabold font-mono-tabular">{formatDuration(asleepMin)}</p>
            {sleepTimerStatus?.likelyForgotToStop && <p className="text-sm text-amber-200">Forgot to tap? You can set the real time you woke up.</p>}
            <button type="button" onClick={wakeUp} className="w-full min-h-[54px] rounded-2xl bg-emerald-500 text-base font-bold">I woke up</button>
            <button type="button" onClick={cancelSleepTimer} className="w-full min-h-[40px] text-sm text-indigo-200">Cancel, don&apos;t save</button>
          </>
        ) : (
          <>
            <p className="text-sm text-indigo-200">Tonight, go to bed at</p>
            <p className="text-5xl font-extrabold font-mono-tabular">{formatTimeShort(sleepEval.recommendedBedTimeHHmm ?? '23:00')}</p>
            <p className="text-sm text-indigo-100">
              {formatDuration(goal)} of sleep, up at {formatTimeShort(profile.wakeTime)}.{lastNight ? ` Last night: ${formatDuration(lastNight.totalDurationMin)}.` : ''}
            </p>
            <button type="button" onClick={startSleepTimer} className="w-full min-h-[54px] rounded-2xl bg-white text-indigo-700 text-base font-bold">I&apos;m going to sleep</button>
            <button type="button" onClick={addPast} className="w-full min-h-[44px] rounded-2xl bg-white/15 text-sm font-semibold inline-flex items-center justify-center gap-1.5">
              <Plus className="w-4 h-4" /> Add sleep or a nap
            </button>
          </>
        )}
      </section>

      <section className={card}>
        <label className="flex items-center justify-between gap-3 text-sm font-bold text-slate-900 dark:text-white">
          I wake up at
          <input type="time" aria-label="Target wake-up time" value={profile.wakeTime} className={`${field} !mt-0 !w-36`}
            onChange={(e) => /^\d\d:\d\d$/.test(e.target.value) && updateProfile({wakeTime: e.target.value})} />
        </label>
        <p className="text-sm font-bold text-slate-900 dark:text-white">Sleep goal (hours)</p>
        <div className="grid grid-cols-5 gap-2" role="group" aria-label="Sleep goal">
          {GOALS.map((h) => (
            <button key={h} type="button" aria-pressed={goal === h * 60} onClick={() => updateProfile({sleepGoalHours: h})}
              className={`min-h-[44px] rounded-xl border text-sm font-bold ${goal === h * 60 ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'}`}>
              {h}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          No drinks after {formatTimeShort(cutoffStatus.cutoffTimeFormatted)}.{' '}
          {onOpenSettings && <button type="button" className="font-semibold text-indigo-600 dark:text-indigo-400" onClick={() => onOpenSettings('reminders')}>Change</button>}
        </p>
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-slate-900 dark:text-white">{sleepEval.headline}</h2>
        <div className="flex items-end gap-2 h-32" role="img" aria-label={`Sleep in the last 7 days: ${week.map((d) => `${d.name} ${d.min ? formatDuration(d.min) : 'not logged'}`).join(', ')}`}>
          {week.map((d) => (
            <div key={d.key} className="flex-1 h-full flex flex-col justify-end items-center gap-1">
              <span className="text-[10px] font-mono-tabular text-slate-500 dark:text-slate-400">{d.min ? (d.min / 60).toFixed(1) : '–'}</span>
              <div className={`w-full rounded-t-lg ${d.min >= goal - 30 ? 'bg-indigo-500' : 'bg-amber-400'}`} style={{height: `${(d.min / top) * 70}%`}} />
              <span className="text-[10px] text-slate-500 dark:text-slate-400">{d.name}</span>
            </div>
          ))}
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-xs text-slate-500 dark:text-slate-400">7-day average</dt><dd className="font-bold text-slate-900 dark:text-white">{sleepEval.avgDurationMin ? formatDuration(sleepEval.avgDurationMin) : '–'}</dd></div>
          <div><dt className="text-xs text-slate-500 dark:text-slate-400">Usual sleep</dt><dd className="font-bold text-slate-900 dark:text-white">{learnedSleep.hasEnoughData ? `${formatTimeShort(learnedSleep.learnedBedTimeHHmm)} – ${formatTimeShort(learnedSleep.learnedWakeTimeHHmm)}` : 'Needs 3 nights'}</dd></div>
        </dl>
        {sleepEval.recommendations.slice(1).map((r) => <p key={r} className="text-sm text-slate-600 dark:text-slate-300">{r}</p>)}
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-slate-900 dark:text-white">History</h2>
        {!sessions.length && <p className="text-sm text-slate-500 dark:text-slate-400">Nothing logged yet.</p>}
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {sessions.slice(0, showAll ? sessions.length : 7).map((s) => (
            <li key={s.id} className="py-2.5 flex items-center gap-2">
              {isDaytimeNap(s) ? <Sun className="w-4 h-4 text-amber-500 shrink-0" /> : <Moon className="w-4 h-4 text-indigo-500 shrink-0" />}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-slate-900 dark:text-white">{formatDuration(s.durationMin)}{isDaytimeNap(s) ? ' · nap' : ''}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {new Date(`${s.dateKey}T12:00:00`).toLocaleDateString([], {weekday: 'short', day: 'numeric', month: 'short'})} · {formatTimeShort(s.bedTimeISO)} – {formatTimeShort(s.wakeTimeISO)}
                </div>
                {s.notes && <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{s.notes}</div>}
              </div>
              <button type="button" aria-label="Edit sleep session" onClick={() => edit(s)} className="w-11 h-11 grid place-items-center text-slate-500"><Pencil className="w-4 h-4" /></button>
              <button type="button" aria-label="Delete sleep session" onClick={() => deleteSleepSession(s.id)} className="w-11 h-11 grid place-items-center text-slate-500"><Trash2 className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
        {sessions.length > 7 && <button type="button" className="w-full min-h-[44px] text-sm font-semibold text-indigo-600 dark:text-indigo-400" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show less' : `Show all ${sessions.length}`}</button>}
      </section>

      {form && (
        <div role="dialog" aria-modal="true" aria-label="Sleep details" className="fixed inset-0 z-50 flex items-end justify-center bg-black/60">
          <form onSubmit={save} className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl bg-white dark:bg-slate-900 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{form.mode === 'wake' ? 'Good morning' : form.mode === 'edit' ? 'Edit sleep' : 'Add sleep'}</h3>
              <button type="button" aria-label="Close" onClick={() => setForm(null)} className="w-11 h-11 grid place-items-center"><X className="w-5 h-5" /></button>
            </div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
              Day you woke up
              <input type="date" required max={toDateKey(now)} value={form.date} onChange={(e) => set({date: e.target.value})} className={field} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
                Fell asleep
                <input type="time" required disabled={form.mode === 'wake'} value={form.bed} onChange={(e) => set({bed: e.target.value})} className={`${field} disabled:opacity-60`} />
              </label>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
                Woke up
                <input type="time" required value={form.wake} onChange={(e) => set({wake: e.target.value})} className={field} />
              </label>
            </div>
            <p className="text-center text-2xl font-bold font-mono-tabular text-indigo-600 dark:text-indigo-400">{preview && preview.durationMin > 0 ? formatDuration(preview.durationMin) : '–'}</p>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="How did you sleep?">
              {QUALITY.map(([q, label]) => (
                <button key={q} type="button" aria-pressed={form.quality === q} onClick={() => set({quality: q})}
                  className={`min-h-[44px] rounded-xl border text-sm font-bold ${form.quality === q ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'}`}>
                  {label}
                </button>
              ))}
            </div>
            <input aria-label="Note" placeholder="Note (optional)" maxLength={60} value={form.notes} onChange={(e) => setForm({...form, notes: e.target.value})} className={field} />
            {(problem.block || problem.confirm) && <p role="alert" className="text-sm font-semibold text-rose-600 dark:text-rose-400">{problem.block ?? problem.confirm}</p>}
            <button type="submit" className="w-full min-h-[52px] rounded-2xl bg-indigo-600 text-white text-base font-bold">{problem.confirm ? 'Yes, save it' : 'Save'}</button>
          </form>
        </div>
      )}
    </div>
  );
};
