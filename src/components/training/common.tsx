import React from 'react';
import {X} from 'lucide-react';
import {motion} from 'motion/react';
import {BYID} from '../../training/data.js';
import {useWellness} from '../../context/WellnessContext';
import type {TrainingState} from '../../training/types';
import type {WorkoutSession} from '../../types/wellness';

export const EX = BYID as Record<string, any>;
export const unitOf = (id: string) => (EX[id]?.mode === 'time' ? 'sec' : 'reps');

export const card = 'rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm';
export const primary = 'w-full min-h-[52px] rounded-2xl bg-emerald-600 text-white text-base font-bold shadow-lg shadow-emerald-900/20 active:scale-[0.98] transition disabled:opacity-40';
export const secondary = 'min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200';
export const muted = 'text-sm text-slate-600 dark:text-slate-300';

export const Chip: React.FC<{on: boolean; onClick: () => void; children: React.ReactNode}> = ({on, onClick, children}) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={onClick}
    className={`min-h-[44px] px-4 rounded-full text-sm font-semibold border transition active:scale-95 ${
      on ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
    }`}
  >
    {children}
  </button>
);

const src = (anim: string, ext: string) => `media/${anim.split(':')[1]}.${ext}`;
export const Anim: React.FC<{anim: string; label: string; className?: string}> = ({anim, label, className}) => (
  <video
    key={anim}
    src={src(anim, 'webm')}
    poster={src(anim, 'webp')}
    autoPlay
    loop
    muted
    playsInline
    aria-label={label}
    className={className ?? 'w-full max-w-[280px] aspect-square mx-auto rounded-2xl bg-[#ececea]'}
  />
);
export const Thumb: React.FC<{id: string}> = ({id}) => (
  <img src={src(EX[id].anim, 'webp')} alt="" loading="lazy" className="w-14 h-14 rounded-xl bg-[#ececea] shrink-0" />
);

export const Sheet: React.FC<{onClose: () => void; children: React.ReactNode}> = ({onClose, children}) => (
  <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60" onClick={onClose}>
    <motion.div
      initial={{y: 60, opacity: 0}}
      animate={{y: 0, opacity: 1}}
      role="dialog"
      aria-modal="true"
      onClick={(e) => e.stopPropagation()}
      className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 p-5 pb-8 space-y-3"
    >
      <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 w-11 h-11 flex items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
        <X className="w-4 h-4" />
      </button>
      {children}
    </motion.div>
  </div>
);

export const ExerciseInfo: React.FC<{id: string; onClose: () => void}> = ({id, onClose}) => {
  const e = EX[id];
  return (
    <Sheet onClose={onClose}>
      <Anim anim={e.anim} label={e.name} />
      <h2 className="text-xl font-bold">{e.name}</h2>
      <p className={muted}>Works: {e.pri.join(', ')}{e.sec.length ? ` · helps: ${e.sec.join(', ')}` : ''}</p>
      <h3 className="font-bold">How to</h3>
      <ol className="list-decimal pl-5 text-sm space-y-1">{e.steps.map((s: string) => <li key={s}>{s}</li>)}</ol>
      {e.wrong.length > 0 && (
        <>
          <h3 className="font-bold">Common mistakes</h3>
          <ul className="list-disc pl-5 text-sm space-y-1">{e.wrong.map((s: string) => <li key={s}>{s}</li>)}</ul>
        </>
      )}
    </Sheet>
  );
};

// what the planner needs from the workout log, oldest first
export const toHistory = (workouts: WorkoutSession[]) =>
  workouts
    .filter((w) => !w.deletedAt)
    .map((w) => ({date: w.dateKey, planned: Boolean(w.planned), focus: w.focus, muscles: w.muscles ?? [], hard: Boolean(w.hard), items: w.items ?? []}))
    .sort((a, b) => a.date.localeCompare(b.date));

export function useTraining() {
  const wellness = useWellness();
  const training = wellness.snapshot.training;
  const patch = (change: Partial<TrainingState> | ((t: TrainingState) => Partial<TrainingState>)) =>
    wellness.updateTraining((t) => ({...t!, ...(typeof change === 'function' ? change(t!) : change)}));
  return {...wellness, training, patch, history: toHistory(wellness.snapshot.workouts)};
}
