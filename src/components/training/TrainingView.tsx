import React, {useState} from 'react';
import {ArrowLeftRight, BedDouble, CalendarDays, ChevronDown, Flame, Play, Plus, Settings2, Trophy} from 'lucide-react';
import {motion} from 'motion/react';
import * as P from '../../training/planner.js';
import {EX as LIST} from '../../training/data.js';
import type {Draft, PlanItem, Session, TrainingState} from '../../training/types';
import {toDateKey} from '../../utils/wellnessEngine';
import {Chip, EX, ExerciseInfo, Sheet, Thumb, card, muted, primary, secondary, unitOf, useTraining} from './common';
import {Player} from './Player';
import {Setup, StepId} from './Setup';

type Tab = 'today' | 'week' | 'exercises' | 'log';
const TYPES: Record<string, string> = {auto: 'App picks', full: 'Full body', upper: 'Upper body', lower: 'Legs', push: 'Push', pull: 'Pull', core: 'Core', custom: 'My own'};
const EDIT: [StepId, string][] = [['place', 'Where I train, equipment, gym'], ['days', 'Days and workout length'], ['goal', 'Goal and experience'], ['about', 'Age, height, weight'], ['safety', 'Health and safety'], ['test', 'Fitness test']];
const MUSCLE_FILTERS = ['all', 'chest', 'back', 'shoulders', 'quads', 'glutes', 'hams', 'arms', 'core', 'calves'];

const ExerciseRow: React.FC<{id: string; detail: string; note?: string; onInfo: () => void; action?: React.ReactNode}> = ({id, detail, note, onInfo, action}) => (
  <li className="py-2.5 flex items-center gap-3">
    <button type="button" onClick={onInfo} aria-label={`How to do ${EX[id].name}`}><Thumb id={id} /></button>
    <div className="min-w-0 flex-1">
      <div className="text-sm font-bold">{EX[id].name}</div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{detail}</div>
      {note && <div className="text-xs text-emerald-700 dark:text-emerald-400">{note}</div>}
    </div>
    {action}
  </li>
);

/** Pick any exercises, filtered by muscle. Used for "My own" days and for a one-off workout. */
const Picker: React.FC<{ids: string[]; onChange: (ids: string[]) => void; onInfo: (id: string) => void}> = ({ids, onChange, onInfo}) => {
  const {training} = useTraining();
  const [muscle, setMuscle] = useState('all');
  const mine = new Set(P.usableExercises(training!.profile).map((e: any) => e.id));
  const shown = (LIST as any[]).filter((e) => muscle === 'all' || e.pri[0] === muscle);
  return (
    <>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {MUSCLE_FILTERS.map((m) => <Chip key={m} on={muscle === m} onClick={() => setMuscle(m)}>{m}</Chip>)}
      </div>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {shown.map((e) => {
          const on = ids.includes(e.id);
          const can = mine.has(e.id);
          return (
            <ExerciseRow key={e.id} id={e.id} onInfo={() => onInfo(e.id)}
              detail={can ? `${e.pri.join(', ')}${e.need.length ? ` · ${e.need.join(', ')}` : ''}` : e.need.length ? `Needs ${e.need.join(', ')}` : 'Not advised for your injuries'}
              action={
                <button type="button" disabled={!can} aria-pressed={on} aria-label={`${on ? 'Remove' : 'Add'} ${e.name}`}
                  onClick={() => onChange(on ? ids.filter((x) => x !== e.id) : [...ids, e.id])}
                  className={`w-11 h-11 rounded-full border text-lg font-bold shrink-0 disabled:opacity-30 ${on ? 'bg-emerald-600 text-white border-emerald-600' : 'border-slate-200 dark:border-slate-700'}`}>
                  {on ? '✓' : '+'}
                </button>
              }
            />
          );
        })}
      </ul>
    </>
  );
};

export const TrainingView: React.FC<{log: React.ReactNode}> = ({log}) => {
  const {training, history, patch, updateTraining, snapshot, now} = useTraining();
  const [tab, setTab] = useState<Tab>('today');
  const [setup, setSetup] = useState<{only?: StepId} | null>(null);
  const [playing, setPlaying] = useState(false);
  const [info, setInfo] = useState('');
  const [adjust, setAdjust] = useState(false);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [sore, setSore] = useState<string[]>([]);
  const [place, setPlace] = useState<'home' | 'gym' | null>(null);
  const [swaps, setSwaps] = useState<Record<number, string>>({});
  const [swapping, setSwapping] = useState<number | null>(null);
  const [anyway, setAnyway] = useState(false);
  const [editDay, setEditDay] = useState<number | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [changed, setChanged] = useState(false);
  const [justLog, setJustLog] = useState(false);

  const title = <h1 className="text-2xl font-bold">Workout</h1>;

  if (!training && justLog) {
    return (
      <div className="space-y-4">
        {title}
        <button type="button" className={primary} onClick={() => setJustLog(false)}>Build my workout plan</button>
        {log}
      </div>
    );
  }

  if (!training || setup) {
    return (
      <div className="space-y-4">
        {title}
        <Setup key={setup?.only ?? 'all'} only={setup?.only} onDone={(wasChange) => { setSetup(null); if (wasChange) { setChanged(true); setTab('week'); setSwaps({}); } }} />
        {!training && (
          <button type="button" className={`${secondary} w-full`} onClick={() => setJustLog(true)}>Not now, I only want to log workouts</button>
        )}
      </div>
    );
  }

  const profile = training.profile;
  const date = toDateKey(now);
  const info_ = P.today(profile, history, date);
  const missed = P.missedDay(profile, history, date);
  const lastSleep = snapshot.sleepSessions.find((s) => !s.deletedAt && s.dateKey === date);
  const shortNight = Boolean(lastSleep && lastSleep.durationMin < 360);

  const session: Session = P.buildSession(profile, training.plan, history, date, {minutes: minutes ?? undefined, sore, place: place ?? undefined}) as any;
  if (!session.blocked) for (const [i, id] of Object.entries(swaps)) if (session.items[+i]) session.items[+i] = P.swapItem(profile, session.items[+i], id) as PlanItem;

  const start = (s: Session) => {
    const phase: Draft['phase'] = s.warm.length ? 'warm' : 'work';
    patch({draft: {date, session: s, i: 0, s: 0, w: 0, phase, results: s.items.map(() => ({sets: []})), startedAt: Date.now()}});
    setPlaying(true);
  };

  const startPicked = () => {
    const items: PlanItem[] = picked.map((id) => {
      const e = EX[id];
      const last = [...history].reverse().flatMap((h) => h.items).find((x) => x.id === id);
      return {id, fam: e.fam, sets: 3, target: last?.sets.at(-1)?.reps ?? e.range[0], rest: profile.goal === 'strength' ? 120 : 60, reason: '', temp: true, custom: true, weight: last?.sets.at(-1)?.weight ?? ''};
    });
    start({title: 'My workout', focus: '', planned: false, place: picked.some((id) => EX[id].need.includes('gym')) ? 'gym' : 'home', items, warm: [], cool: [], notes: []});
    setPicked([]);
  };

  const tabs: [Tab, string][] = [['today', 'Today'], ['week', 'My week'], ['exercises', 'Exercises'], ['log', 'History']];

  const todayTab = () => {
    if (session.blocked) return <div className={card}><p className="text-sm text-rose-600 font-semibold">{session.message}</p><button type="button" className={secondary} onClick={() => setSetup({only: 'safety'})}>Update my answers</button></div>;
    const rest = (info_.trained || !info_.planned) && !anyway && !missed && !training.draft;
    const next = [1, 2, 3, 4, 5, 6, 7].map((i) => P.addDays(date, i)).find((d) => profile.days.includes(P.dow(d)));
    const tired = P.tiredCheck(history, training.plan, date);
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex gap-1.5" aria-label={`${info_.thisWeek} of ${info_.target} workouts this week`}>
            {Array.from({length: Math.max(info_.target, info_.thisWeek)}, (_, i) => (
              <motion.span key={i} initial={{scale: 0}} animate={{scale: 1}} transition={{delay: i * 0.07}} className={`w-3.5 h-3.5 rounded-full ${i < info_.thisWeek ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`} />
            ))}
          </div>
          <span className="text-sm font-semibold inline-flex items-center gap-1"><Flame className="w-4 h-4 text-orange-500" /> {info_.thisWeek}/{info_.target} this week</span>
        </div>

        {training.draft ? (
          <div className={card}>
            <h2 className="text-lg font-bold">Workout in progress</h2>
            <p className={muted}>{training.draft.session.title}</p>
            <button type="button" className={`${primary} mt-3`} onClick={() => setPlaying(true)}>Resume</button>
            <button type="button" className={`${secondary} w-full mt-2`} onClick={() => patch({draft: null})}>Discard it</button>
          </div>
        ) : (
          <>
            {missed && !info_.trained && (
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-4 text-sm">
                <b>You missed {P.DAY[P.dow(missed)]}.</b> No problem: that workout is next. Do it today, and nothing is crammed in.
              </div>
            )}
            {shortNight && !rest && (
              <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 p-4 text-sm flex items-center gap-3">
                <BedDouble className="w-5 h-5 shrink-0 text-indigo-500" />
                <span className="flex-1">Short night. A lighter workout is fine today.</span>
                <Chip on={minutes === 20} onClick={() => setMinutes(minutes === 20 ? null : 20)}>20 min</Chip>
              </div>
            )}
            {tired && (
              <div className={card}>
                <b>Your last 3 workouts felt hard.</b>
                <p className={muted}>An easier week helps you recover.</p>
                <div className="flex gap-2 mt-3">
                  <button type="button" className={`${secondary} flex-1`} onClick={() => patch((t) => ({plan: {...t.plan, easyUntil: P.addDays(date, 6)}}))}>Easier week</button>
                  <button type="button" className={`${secondary} flex-1`} onClick={() => patch((t) => ({plan: {...t.plan, declinedOn: date}}))}>No thanks</button>
                </div>
              </div>
            )}
            {rest ? (
              <div className={card}>
                <h2 className="text-xl font-bold">{info_.trained ? 'Done for today 🎉' : 'Rest day'}</h2>
                <p className={muted}>{info_.trained ? 'Muscles grow while you recover.' : 'Recovery is part of the plan. A walk is a good idea.'}</p>
                {next && <p className="text-sm mt-2">Next workout: <b>{P.DAY[P.dow(next)]}</b></p>}
                <button type="button" className={`${secondary} w-full mt-3`} onClick={() => setAnyway(true)}>Train anyway</button>
              </div>
            ) : (
              <>
                <motion.div initial={{opacity: 0, y: 16}} animate={{opacity: 1, y: 0}} className="rounded-[28px] bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-900 text-white p-6 shadow-xl">
                  <h2 className="text-2xl font-bold">{session.title}</h2>
                  <p className="text-emerald-100 text-sm">About {session.minutes} min · {session.items.length} exercises · {session.place === 'gym' ? 'Gym' : 'Home'}</p>
                  <button type="button" className="mt-4 w-full min-h-[52px] rounded-2xl bg-white text-emerald-700 font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition" onClick={() => start(session)}>
                    <Play className="w-5 h-5" /> Start workout
                  </button>
                </motion.div>
                {session.message && <p className={muted}>{session.message}</p>}
                {session.notes.map((n) => <p key={n} className="text-sm rounded-xl bg-slate-100 dark:bg-slate-800 p-3">{n}</p>)}
                <button type="button" aria-expanded={adjust} className={`${secondary} w-full inline-flex items-center justify-center gap-2`} onClick={() => setAdjust(!adjust)}>
                  Less time or sore today? <ChevronDown className={`w-4 h-4 transition ${adjust ? 'rotate-180' : ''}`} />
                </button>
                {adjust && (
                  <div className={`${card} space-y-3`}>
                    <p className="text-sm font-semibold">Time I have today</p>
                    <div className="flex flex-wrap gap-2">
                      {[15, 20, 30, 45].map((m) => <Chip key={m} on={minutes === m} onClick={() => setMinutes(minutes === m ? null : m)}>{m} min</Chip>)}
                    </div>
                    <p className="text-sm font-semibold">I’m sore</p>
                    <div className="flex flex-wrap gap-2">
                      {[['legs', 'Legs'], ['upper', 'Arms or chest'], ['back', 'Back'], ['core', 'Core']].map(([k, v]) => <Chip key={k} on={sore.includes(k)} onClick={() => setSore(sore.includes(k) ? sore.filter((x) => x !== k) : [...sore, k])}>{v}</Chip>)}
                    </div>
                    {profile.place === 'both' && (
                      <div className="flex gap-2">
                        {(['home', 'gym'] as const).map((k) => <Chip key={k} on={session.place === k} onClick={() => { setPlace(k); setSwaps({}); }}>{k === 'gym' ? 'Gym' : 'Home'}</Chip>)}
                      </div>
                    )}
                  </div>
                )}
                <ul className={`${card} !py-2 divide-y divide-slate-100 dark:divide-slate-800`}>
                  {session.items.map((it, i) => (
                    <ExerciseRow key={`${i}-${it.id}`} id={it.id} onInfo={() => setInfo(it.id)}
                      detail={`${it.sets} × ${it.target} ${unitOf(it.id)}${EX[it.id].side ? ' each side' : ''}${it.weight ? ` · ${it.weight} kg` : ''}`}
                      note={it.reason}
                      action={<button type="button" aria-label={`Swap ${EX[it.id].name}`} className={secondary} onClick={() => setSwapping(i)}><ArrowLeftRight className="w-4 h-4" /></button>}
                    />
                  ))}
                </ul>
                <p className={muted}>Targets start at your level and change after each workout. Plus {session.warm.length} warm-up and {session.cool.length} cool-down moves.</p>
              </>
            )}
          </>
        )}
      </div>
    );
  };

  const layout = P.weekLayout(profile.days);
  const setDay = (day: number, type: string, ids?: string[]) =>
    updateTraining((t): TrainingState => ({...t!, profile: {...t!.profile, dayPlans: {...t!.profile.dayPlans, [day]: {type, ids}}}}));

  const weekTab = () => (
    <div className="space-y-4">
      {changed && <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 p-4 text-sm font-semibold">Saved. This is your week now.</div>}
      <p className={muted}>This repeats every week. Tap a day to choose what you train on it.</p>
      {layout.map((l: any, i: number) => {
        const preview: any = P.buildSession(profile, training.plan, [], P.addDays('2024-01-01', l.day), {index: i});
        const chosen = profile.dayPlans?.[l.day]?.type ?? 'auto';
        return (
          <button type="button" key={l.day} onClick={() => setEditDay(l.day)} className={`${card} w-full text-left flex items-center gap-3`}>
            <CalendarDays className="w-5 h-5 text-emerald-600 shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block font-bold">{P.DAY[l.day]} · {preview.title}</span>
              <span className="block text-xs text-slate-500">{preview.blocked ? '' : `About ${preview.minutes} min · ${preview.place === 'gym' ? 'Gym' : 'Home'} · ${TYPES[chosen]}`}</span>
              <span className="block text-xs text-slate-500 truncate">{preview.items.map((x: PlanItem) => EX[x.id].name).join(', ')}</span>
            </span>
          </button>
        );
      })}
      <button type="button" className={`${secondary} w-full inline-flex items-center justify-center gap-2`} onClick={() => setEditing(true)}>
        <Settings2 className="w-4 h-4" /> Change my answers
      </button>
    </div>
  );

  const dayEditor = () => {
    const day = editDay!;
    const plan = profile.dayPlans?.[day] ?? {type: 'auto'};
    const index = layout.findIndex((l: any) => l.day === day);
    const gymDay = P.atGym(profile, P.addDays('2024-01-01', day));
    const suggested = () => (P.buildSession(profile, training.plan, [], P.addDays('2024-01-01', day), {index}) as any).items.map((x: PlanItem) => x.id);
    return (
      <Sheet onClose={() => setEditDay(null)}>
        <h2 className="text-lg font-bold pr-12">{P.DAY[day]}</h2>
        <div className="flex flex-wrap gap-2">
          {Object.entries(TYPES).map(([k, v]) => <Chip key={k} on={plan.type === k} onClick={() => setDay(day, k, k === 'custom' ? plan.ids ?? suggested() : plan.ids)}>{v}</Chip>)}
        </div>
        {profile.place === 'both' && (
          <div className="flex gap-2">
            {[false, true].map((g) => <Chip key={String(g)} on={gymDay === g} onClick={() => patch((t) => ({profile: {...t.profile, gymDays: g ? [...new Set([...t.profile.gymDays, day])] : t.profile.gymDays.filter((x) => x !== day)}}))}>{g ? 'Gym' : 'Home'}</Chip>)}
          </div>
        )}
        {plan.type === 'custom' && (
          <>
            <p className={muted}>{plan.ids?.length ?? 0} chosen, done in the order you add them. We started you with a suggestion.</p>
            <Picker ids={plan.ids ?? []} onChange={(ids) => setDay(day, 'custom', ids)} onInfo={setInfo} />
          </>
        )}
        <button type="button" className={primary} onClick={() => setEditDay(null)}>Done</button>
      </Sheet>
    );
  };

  return (
    <div className="space-y-4">
      {title}
      <div role="tablist" className="grid grid-cols-4 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl">
        {tabs.map(([k, v]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setChanged(false); }} className={`min-h-[42px] rounded-xl text-xs font-bold ${tab === k ? 'bg-white dark:bg-slate-900 shadow-sm text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300'}`}>{v}</button>
        ))}
      </div>

      {tab === 'today' && todayTab()}
      {tab === 'week' && weekTab()}
      {tab === 'exercises' && (
        <div className={`${card} space-y-3`}>
          <p className={muted}>Home and gym together. Tap a picture to see how, or + to build a workout for right now.</p>
          <Picker ids={picked} onChange={setPicked} onInfo={setInfo} />
          {picked.length > 0 && !training.draft && (
            <div className="sticky bottom-20">
              <button type="button" className={`${primary} inline-flex items-center justify-center gap-2`} onClick={startPicked}><Plus className="w-5 h-5" /> Start {picked.length} exercise{picked.length > 1 ? 's' : ''}</button>
            </div>
          )}
        </div>
      )}
      {tab === 'log' && log}

      {editDay !== null && dayEditor()}
      {editing && (
        <Sheet onClose={() => setEditing(false)}>
          <h2 className="text-lg font-bold pr-12 inline-flex items-center gap-2"><Trophy className="w-5 h-5 text-emerald-600" /> What do you want to change?</h2>
          {EDIT.map(([id, label]) => <button key={id} type="button" className={`${secondary} w-full text-left`} onClick={() => { setEditing(false); setSetup({only: id}); }}>{label}</button>)}
        </Sheet>
      )}
      {swapping !== null && session.items[swapping] && (
        <Sheet onClose={() => setSwapping(null)}>
          <h2 className="text-lg font-bold pr-12">Swap for today</h2>
          {P.swapOptions(profile, session.items[swapping], session).map((e: any) => (
            <button key={e.id} type="button" className={`${secondary} w-full text-left`} onClick={() => { setSwaps({...swaps, [swapping]: e.id}); setSwapping(null); }}>{e.name}</button>
          ))}
        </Sheet>
      )}
      {info && <ExerciseInfo id={info} onClose={() => setInfo('')} />}
      {playing && training.draft && <Player onClose={() => setPlaying(false)} />}
    </div>
  );
};
