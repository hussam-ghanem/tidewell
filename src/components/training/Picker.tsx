import React, {useState} from 'react';
import {X} from 'lucide-react';
import * as P from '../../training/planner.js';
import {EX as LIST} from '../../training/data.js';
import type {TrainingProfile} from '../../training/types';
import {Chip, ExerciseInfo, Thumb, primary, secondary, useTraining} from './common';

const GROUPS: [string, string[]][] = [
  ['Legs', ['quads', 'glutes', 'hams', 'calves']],
  ['Chest', ['chest']],
  ['Back', ['back']],
  ['Shoulders', ['shoulders']],
  ['Arms', ['arms']],
  ['Core', ['core']],
];
export const groupOf = (e: any): string => GROUPS.find(([, muscles]) => muscles.includes(e.pri[0]))?.[0] ?? 'Other';

/** How the chosen exercises are spread over the body, plus gentle notes. Never blocks anything. */
export function balanceOf(ids: string[]) {
  const counts = Object.fromEntries(GROUPS.map(([g]) => [g, 0])) as Record<string, number>;
  ids.forEach((id) => {
    const e = (LIST as any[]).find((x) => x.id === id);
    if (e) counts[groupOf(e)] += 1;
  });
  const notes: string[] = [];
  if (ids.length >= 3) {
    const missing = ['Legs', 'Chest', 'Back'].filter((g) => !counts[g]);
    if (missing.length) notes.push(`No ${missing.join(' or ').toLowerCase()} exercise yet.`);
    Object.entries(counts).forEach(([g, n]) => {
      if (n >= 4 && n > ids.length / 2) notes.push(`A lot of ${g.toLowerCase()}: ${n} of ${ids.length}.`);
    });
  }
  return {counts, notes};
}

export const Balance: React.FC<{ids: string[]}> = ({ids}) => {
  const {counts, notes} = balanceOf(ids);
  return (
    <div aria-label="Muscle balance">
      <p className="text-xs font-semibold flex flex-wrap gap-x-2.5">
        {GROUPS.map(([g]) => <span key={g} className={counts[g] ? '' : 'text-slate-400'}>{g} {counts[g]}</span>)}
      </p>
      {notes.map((n) => <p key={n} className="text-xs text-amber-700 dark:text-amber-400">{n}</p>)}
    </div>
  );
};

const hurts = (profile: TrainingProfile, e: any): string => {
  const areas = (profile.injuries ?? []).filter((a) => e.avoid.includes(a));
  return areas.length ? `Could make your ${areas.join(' and ')} problem worse` : '';
};

interface ListProps {
  chosen: string[];
  onToggle: (id: string) => void;
  /** ids already in the workout: shown, and not selectable again */
  taken?: string[];
}

export const ExerciseList: React.FC<ListProps> = ({chosen, onToggle, taken = []}) => {
  const {training} = useTraining();
  const [muscle, setMuscle] = useState('all');
  const [search, setSearch] = useState('');
  const [info, setInfo] = useState('');
  const [limit, setLimit] = useState(40); // a short list first, so the screen opens fast
  const counts = balanceOf([...taken, ...chosen]).counts;
  // every typed word must appear in the name, muscle group or equipment, in any order
  const words = search.toLowerCase().replace(/-/g, ' ').split(/\s+/).filter(Boolean);
  const shown = (LIST as any[]).filter((e) => {
    if (muscle !== 'all' && groupOf(e) !== muscle) return false;
    const text = `${e.name} ${groupOf(e)} ${e.need.join(' ') || 'no equipment bodyweight'}`.toLowerCase().replace(/-/g, ' ');
    return words.every((w) => text.includes(w));
  });
  return (
    <>
      <input type="search" aria-label="Search exercises" placeholder="Search: squat, chest, dumbbell…" value={search}
        onChange={(e) => { setSearch(e.target.value); setLimit(40); }}
        className="w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 text-base" />
      <div className="flex gap-2 overflow-x-auto pb-1">
        {['all', ...GROUPS.map(([g]) => g)].map((m) => <Chip key={m} on={muscle === m} onClick={() => { setMuscle(m); setLimit(40); }}>{m === 'all' ? 'All' : m}</Chip>)}
      </div>
      {!shown.length && <p className="text-sm text-slate-500 dark:text-slate-400">No exercise matches. Try a shorter word{muscle !== 'all' ? ', or tap All' : ''}.</p>}
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {shown.slice(0, limit).map((e) => {
          const on = chosen.includes(e.id);
          const already = taken.includes(e.id);
          const group = groupOf(e);
          const warning = hurts(training!.profile, e);
          return (
            <li key={e.id} className="py-2.5 flex items-center gap-3">
              <button type="button" onClick={() => setInfo(e.id)} aria-label={`How to do ${e.name}`}><Thumb id={e.id} /></button>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold">{e.name}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {group}{counts[group] ? ` · you have ${counts[group]}` : ''}{e.need.length ? ` · needs ${e.need.join(', ')}` : ''}
                </div>
                {already && <div className="text-xs font-semibold text-sky-600 dark:text-sky-400">Already added</div>}
                {warning && <div className="text-xs font-semibold text-rose-600 dark:text-rose-400">⚠ {warning}</div>}
              </div>
              <button type="button" disabled={already} aria-pressed={on} aria-label={`${on ? 'Remove' : 'Add'} ${e.name}`} onClick={() => onToggle(e.id)}
                className={`w-11 h-11 rounded-full border text-lg font-bold shrink-0 disabled:opacity-30 ${on ? 'bg-emerald-600 text-white border-emerald-600' : 'border-slate-200 dark:border-slate-700'}`}>
                {on || already ? '✓' : '+'}
              </button>
            </li>
          );
        })}
      </ul>
      {shown.length > limit && (
        <button type="button" className={`${secondary} w-full`} onClick={() => setLimit(limit + 40)}>Show more ({shown.length - limit} left)</button>
      )}
      {info && <ExerciseInfo id={info} onClose={() => setInfo('')} />}
    </>
  );
};

/** Full-screen chooser. The Done button is always on screen. */
export const Picker: React.FC<{
  title: string;
  initial?: string[];
  taken?: string[];
  single?: boolean;
  doneLabel?: (n: number) => string;
  onDone: (ids: string[]) => void;
  onClose: () => void;
}> = ({title, initial = [], taken = [], single, doneLabel, onDone, onClose}) => {
  const [chosen, setChosen] = useState<string[]>(initial);
  const toggle = (id: string) =>
    setChosen((now) => (now.includes(id) ? now.filter((x) => x !== id) : single ? [id] : [...now, id]));
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[47] flex flex-col bg-white dark:bg-slate-950 pt-[env(safe-area-inset-top)]">
      <div className="max-w-lg w-full mx-auto px-4 py-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        <button type="button" className={secondary} aria-label="Cancel" onClick={onClose}><X className="w-4 h-4" /></button>
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-lg mx-auto px-4 pb-4 space-y-3">
          <ExerciseList chosen={chosen} onToggle={toggle} taken={taken} />
        </div>
      </div>
      <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-lg mx-auto px-4 py-3 space-y-2">
          <Balance ids={[...taken, ...chosen]} />
          <button type="button" className={primary} disabled={!chosen.length && !initial.length} onClick={() => onDone(chosen)}>
            {doneLabel ? doneLabel(chosen.length) : `Done · ${chosen.length} chosen`}
          </button>
        </div>
      </div>
    </div>
  );
};

/** One planned item for an exercise the person picked by hand. */
export function pickedItem(profile: TrainingProfile, id: string, history: any[]) {
  const e = (LIST as any[]).find((x) => x.id === id);
  const last = [...history].reverse().flatMap((h) => h.items).find((x) => x.id === id);
  return {
    id, fam: e.fam, sets: 3, target: last?.sets.at(-1)?.reps ?? e.range[0], rest: P.restFor(profile, e),
    reason: '', custom: true, weight: last?.sets.at(-1)?.weight ?? '',
  };
}
