import React, {useState} from 'react';
import {Trophy} from 'lucide-react';
import {toDateKey} from '../../utils/wellnessEngine';
import {EX, card, muted, secondary, unitOf, useTraining} from './common';

/** Personal bests and body weight, shown under Stats. */
export const TrainingProgress: React.FC = () => {
  const {training, history, patch, now} = useTraining();
  const [kg, setKg] = useState('');
  if (!training) return null;

  const best: Record<string, {reps: number; weight: number}> = {};
  for (const item of history.flatMap((h) => h.items)) {
    for (const s of item.sets) {
      const reps = Number(s.reps) || 0;
      const weight = Number(s.weight) || 0;
      const b = best[item.id];
      if (!b || weight > b.weight || (weight === b.weight && reps > b.reps)) best[item.id] = {reps, weight};
    }
  }

  const body = training.body.slice(-20);
  const values = body.map((b) => b.kg);
  const low = Math.min(...values) - 1;
  const high = Math.max(...values) + 1;
  const points = body.map((b, i) => `${body.length === 1 ? 150 : (i / (body.length - 1)) * 300},${90 - ((b.kg - low) / (high - low)) * 80}`).join(' ');

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const v = +kg;
    if (!(v >= 30 && v <= 300)) return;
    const date = toDateKey(now);
    patch((t) => ({body: [...t.body.filter((b) => b.date !== date), {date, kg: v}]}));
    setKg('');
  };

  return (
    <>
      <section className={card}>
        <h2 className="text-sm font-bold flex items-center gap-2"><Trophy className="w-4 h-4 text-amber-500" /> Personal bests</h2>
        {Object.keys(best).length === 0 ? (
          <p className={`${muted} mt-2`}>Finish a workout and your best sets appear here.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
            {Object.entries(best).filter(([id]) => EX[id]).map(([id, b]) => (
              <li key={id} className="py-2 flex justify-between text-sm"><span>{EX[id].name}</span><b>{b.reps} {unitOf(id)}{b.weight ? ` × ${b.weight} kg` : ''}</b></li>
            ))}
          </ul>
        )}
      </section>
      <section className={card}>
        <h2 className="text-sm font-bold">Body weight</h2>
        {body.length > 0 && (
          <>
            <svg viewBox="-5 0 310 100" className="w-full mt-2" role="img" aria-label={`Body weight, latest ${values.at(-1)} kg`}>
              <polyline points={points} fill="none" stroke="#059669" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              {body.length === 1 && <circle cx="150" cy={points.split(',')[1]} r="4" fill="#059669" />}
            </svg>
            <p className={muted}>{values.at(-1)} kg on {body.at(-1)!.date}</p>
          </>
        )}
        <form onSubmit={add} className="flex gap-2 mt-3">
          <input type="number" step="0.1" inputMode="decimal" placeholder="Today’s weight in kg" aria-label="Weight in kg" value={kg} onChange={(e) => setKg(e.target.value)} className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
          <button type="submit" className={secondary}>Add</button>
        </form>
      </section>
    </>
  );
};
