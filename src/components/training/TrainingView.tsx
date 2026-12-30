import React, {useState} from 'react';
import {ArrowLeftRight, BedDouble, CalendarDays, ChevronDown, Flame, Play, Plus, Trash2, UserRound, X} from 'lucide-react';
import {motion} from 'motion/react';
import * as P from '../../training/planner.js';
import type {Draft, PlanItem, Session, TrainingState} from '../../training/types';
import {toDateKey} from '../../utils/wellnessEngine';
import {Balance, ExerciseList, Picker, pickedItem} from './Picker';
import {Chip, EX, ExerciseInfo, Sheet, Thumb, card, muted, primary, secondary, unitOf, useTraining} from './common';
import {Player} from './Player';
import {Setup, StepId} from './Setup';

type Tab = 'today' | 'week' | 'mine' | 'exercises' | 'log';
const TYPES: Record<string, string> = {auto: 'App picks', full: 'Full body', upper: 'Upper body', lower: 'Legs', push: 'Push', pull: 'Pull', core: 'Core', custom: 'Just this day'};
const EDIT: [StepId, string][] = [['place', 'Where I train, equipment, gym'], ['goal', 'Goal and experience'], ['about', 'Age, height, weight'], ['safety', 'Health and safety'], ['test', 'Fitness test']];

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
  const [adding, setAdding] = useState(false);
  const [workout, setWorkout] = useState(''); // the saved workout being edited
  const [choosing, setChoosing] = useState<'' | 'workout' | 'day'>('');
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
        <Setup key={setup?.only ?? 'all'} only={setup?.only} onDone={(wasChange) => { setSetup(null); if (wasChange) { setChanged(true); setTab('week'); patch({today: null}); } }} />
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
  const handMade = !session.blocked && training.today?.date === date ? training.today.items : null;
  if (handMade) {
    session.items = handMade;
    session.minutes = P.estimate(handMade, session.warm, session.cool);
  }
  const setItems = (items: PlanItem[]) => patch({today: {date, items}});
  const clearHandMade = () => patch({today: null});

  const start = (s: Session) => {
    const phase: Draft['phase'] = s.warm.length ? 'warm' : 'work';
    setAnyway(false); // discarding or finishing goes back to the normal day view
    patch({draft: {date, session: s, i: 0, s: 0, w: 0, phase, results: s.items.map(() => ({sets: []})), startedAt: Date.now()}});
    setPlaying(true);
  };

  // starts any list of exercises right now, outside the weekly plan
  const startList = (ids: string[], name: string) => {
    const items = ids.filter((id) => EX[id]).map((id) => pickedItem(profile, id, history) as PlanItem);
    start({title: name, focus: '', planned: false, place: ids.some((id) => EX[id]?.need.includes('gym')) ? 'gym' : 'home', items, warm: [], cool: [], notes: []});
  };

  const mine = profile.myWorkouts ?? [];
  const setMine = (change: (list: NonNullable<typeof profile.myWorkouts>) => NonNullable<typeof profile.myWorkouts>) =>
    updateTraining((t): TrainingState => ({...t!, profile: {...t!.profile, myWorkouts: change(t!.profile.myWorkouts ?? [])}}));
  const newWorkout = (ids: string[] = []) => {
    const id = `w${Date.now()}`;
    setMine((list) => [...list, {id, name: `My workout ${list.length + 1}`, ids}]);
    setWorkout(id);
    setPicked([]);
    setTab('mine');
  };
  const blocked = P.screen(profile).blocked;
  const blockedNote = blocked && <p className="text-sm text-rose-600 font-semibold">{P.screen(profile).message}</p>;

  const tabs: [Tab, string][] = [['today', 'Today'], ['week', 'My week'], ['mine', 'My workouts'], ['exercises', 'Exercises'], ['log', 'History']];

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
                <Chip on={minutes === 20} onClick={() => { setMinutes(minutes === 20 ? null : 20); clearHandMade(); }}>20 min</Chip>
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
            {training.plan.offer && (
              <div className={card}>
                <b>Your workouts are going well.</b>
                <p className={muted}>Do you want them 5 minutes longer?</p>
                <div className="flex gap-2 mt-3">
                  <button type="button" className={`${secondary} flex-1`} onClick={() => patch((t) => ({plan: {...t.plan, bonus: (t.plan.bonus || 0) + 5, offer: false}}))}>Yes, add 5 min</button>
                  <button type="button" className={`${secondary} flex-1`} onClick={() => patch((t) => ({plan: {...t.plan, offer: false}}))}>Keep as is</button>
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
                  {anyway && <button type="button" className="mt-2 w-full min-h-[44px] rounded-2xl border border-white/50 text-sm font-bold" onClick={() => setAnyway(false)}>Cancel</button>}
                </motion.div>
                {session.message && <p className={muted}>{session.message}</p>}
                {(session.minutes ?? 0) > (minutes ?? chosenMin) + 5 && (
                  <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">About {session.minutes} min, you chose {minutes ?? chosenMin}. Remove an exercise to make it shorter.</p>
                )}
                {session.notes.map((n) => <p key={n} className="text-sm rounded-xl bg-slate-100 dark:bg-slate-800 p-3">{n}</p>)}
                <button type="button" aria-expanded={adjust} className={`${secondary} w-full inline-flex items-center justify-center gap-2`} onClick={() => setAdjust(!adjust)}>
                  Less time or sore today? <ChevronDown className={`w-4 h-4 transition ${adjust ? 'rotate-180' : ''}`} />
                </button>
                {adjust && (
                  <div className={`${card} space-y-3`}>
                    <p className="text-sm font-semibold">Time I have today</p>
                    <div className="flex flex-wrap gap-2">
                      {[15, 20, 30, 45].map((m) => <Chip key={m} on={minutes === m} onClick={() => { setMinutes(minutes === m ? null : m); clearHandMade(); }}>{m} min</Chip>)}
                    </div>
                    <p className="text-sm font-semibold">I’m sore</p>
                    <div className="flex flex-wrap gap-2">
                      {[['legs', 'Legs'], ['upper', 'Arms or chest'], ['back', 'Back'], ['core', 'Core']].map(([k, v]) => <Chip key={k} on={sore.includes(k)} onClick={() => { setSore(sore.includes(k) ? sore.filter((x) => x !== k) : [...sore, k]); clearHandMade(); }}>{v}</Chip>)}
                    </div>
                    {profile.place === 'both' && (
                      <div className="flex gap-2">
                        {(['home', 'gym'] as const).map((k) => <Chip key={k} on={session.place === k} onClick={() => { setPlace(k); clearHandMade(); }}>{k === 'gym' ? 'Gym' : 'Home'}</Chip>)}
                      </div>
                    )}
                  </div>
                )}
                <ul className={`${card} !py-2 divide-y divide-slate-100 dark:divide-slate-800`}>
                  {session.items.map((it, i) => (
                    <ExerciseRow key={`${i}-${it.id}`} id={it.id} onInfo={() => setInfo(it.id)}
                      detail={`${it.sets} × ${it.target} ${unitOf(it.id)}${EX[it.id].side ? ' each side' : ''}${it.weight ? ` · ${it.weight} kg` : ''}`}
                      note={it.reason}
                      action={
                        <div className="flex gap-1.5 shrink-0">
                          <button type="button" aria-label={`Swap ${EX[it.id].name}`} className={`${secondary} !px-3`} onClick={() => setSwapping(i)}><ArrowLeftRight className="w-4 h-4" /></button>
                          <button type="button" aria-label={`Remove ${EX[it.id].name} from today`} disabled={session.items.length < 2} className={`${secondary} !px-3 disabled:opacity-30`} onClick={() => setItems(session.items.filter((_, x) => x !== i))}><X className="w-4 h-4" /></button>
                        </div>
                      }
                    />
                  ))}
                </ul>
                <button type="button" className={`${secondary} w-full inline-flex items-center justify-center gap-2`} onClick={() => setAdding(true)}><Plus className="w-4 h-4" /> Add exercises</button>
                <div className={card}><Balance ids={session.items.map((it) => it.id)} /></div>
                {handMade && (
                  <p className={muted}>Changed for today only. <button type="button" className="font-bold underline" onClick={clearHandMade}>Undo my changes</button></p>
                )}
                <p className={muted}>Targets start at your level and change after each workout. Plus {session.warm.length} warm-up and {session.cool.length} cool-down moves.</p>
              </>
            )}
          </>
        )}
      </div>
    );
  };

  const chosenMin = P.targetMinutes(profile, training.plan);
  const setProfile = (change: Partial<typeof profile>, plan?: object) =>
    updateTraining((t): TrainingState => ({...t!, today: null, profile: {...t!.profile, ...change}, plan: {...t!.plan, ...plan}}));
  const toggleDay = (day: number) => {
    const days = profile.days.includes(day) ? profile.days.filter((x) => x !== day) : [...profile.days, day].sort((a, b) => a - b);
    if (days.length >= 1 && days.length <= 6) setProfile({days});
  };

  const layout = P.weekLayout(profile.days);
  const setDay = (day: number, type: string, ids?: string[], wid?: string) => {
    updateTraining((t): TrainingState => ({...t!, today: null, profile: {...t!.profile, dayPlans: {...t!.profile.dayPlans, [day]: {type, ...(ids ? {ids} : {}), ...(wid ? {wid} : {})}}}}));
  };

  const weekTab = () => (
    <div className="space-y-4">
      {changed && <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 p-4 text-sm font-semibold">Saved. This is your week now.</div>}
      <div className={`${card} space-y-3`}>
        <p className="text-sm font-bold">Training days <span className="font-normal text-slate-500">(1 to 6)</span></p>
        <div className="grid grid-cols-7 gap-1">
          {[0, 1, 2, 3, 4, 5, 6].map((d) => (
            <button type="button" key={d} aria-pressed={profile.days.includes(d)} aria-label={`Train on ${P.DAY[d]}`} onClick={() => toggleDay(d)}
              className={`min-h-[44px] rounded-xl border text-xs font-bold ${profile.days.includes(d) ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-200 dark:border-slate-700'}`}>{P.DAY[d].slice(0, 2)}</button>
          ))}
        </div>
        <p className="text-sm font-bold">Workout length</p>
        <div className="flex flex-wrap gap-2">
          {[15, 20, 30, 45, 60].map((m) => <Chip key={m} on={profile.minutes === m} onClick={() => setProfile({minutes: m}, {bonus: 0, offer: false, fine: 0})}>{m} min</Chip>)}
        </div>
        {chosenMin > profile.minutes && (
          <p className={muted}>+{chosenMin - profile.minutes} min added after good workouts. <button type="button" className="font-bold underline" onClick={() => setProfile({}, {bonus: 0, fine: 0})}>Remove</button></p>
        )}
      </div>
      <p className={muted}>This repeats every week. Tap a day to choose what you train on it.</p>
      {layout.map((l: any, i: number) => {
        const preview: any = P.buildSession(profile, training.plan, [], P.addDays('2024-01-01', l.day), {index: i});
        const chosen = profile.dayPlans?.[l.day]?.type ?? 'auto';
        return (
          <button type="button" key={l.day} onClick={() => setEditDay(l.day)} className={`${card} w-full text-left flex items-center gap-3`}>
            <CalendarDays className="w-5 h-5 text-emerald-600 shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block font-bold">{P.DAY[l.day]} · {preview.title}</span>
              <span className="block text-xs text-slate-500">{preview.blocked ? '' : `About ${preview.minutes} min · ${preview.place === 'gym' ? 'Gym' : 'Home'} · ${TYPES[chosen] ?? 'My workout'}`}</span>
              <span className="block text-xs text-slate-500 truncate">{preview.items.map((x: PlanItem) => EX[x.id].name).join(', ')}</span>
            </span>
          </button>
        );
      })}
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
          {mine.filter((w) => w.ids.length).map((w) => <Chip key={w.id} on={plan.type === 'saved' && plan.wid === w.id} onClick={() => setDay(day, 'saved', plan.ids, w.id)}>★ {w.name}</Chip>)}
        </div>
        {profile.place === 'both' && (
          <div className="flex gap-2">
            {[false, true].map((g) => <Chip key={String(g)} on={gymDay === g} onClick={() => patch((t) => ({profile: {...t.profile, gymDays: g ? [...new Set([...t.profile.gymDays, day])] : t.profile.gymDays.filter((x) => x !== day)}}))}>{g ? 'Gym' : 'Home'}</Chip>)}
          </div>
        )}
        {plan.type === 'custom' && (
          <>
            <ul className="text-sm list-disc pl-5">{(plan.ids ?? []).map((id) => <li key={id}>{EX[id]?.name}</li>)}</ul>
            <Balance ids={plan.ids ?? []} />
            <button type="button" className={`${secondary} w-full`} onClick={() => setChoosing('day')}>Choose exercises</button>
          </>
        )}
        <button type="button" className={primary} onClick={() => setEditDay(null)}>Done</button>
      </Sheet>
    );
  };

  const mineTab = () => (
    <div className="space-y-4">
      <p className={muted}>Build your own workouts. Start one any time, or put it on one of your training days.</p>
      {blockedNote}
      <button type="button" className={primary} onClick={() => newWorkout()}>New workout</button>
      {mine.map((w) => (
        <div key={w.id} className={`${card} space-y-3`}>
          <div className="flex items-center gap-2">
            <input aria-label="Workout name" value={w.name} maxLength={40}
              onChange={(e) => { const name = e.target.value; setMine((list) => list.map((x) => (x.id === w.id ? {...x, name} : x))); }}
              className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent px-3 py-2 text-base font-bold" />
            <button type="button" aria-label={`Delete ${w.name}`} className={`${secondary} !px-3 text-rose-600`} onClick={() => setWorkout(workout === `del${w.id}` ? '' : `del${w.id}`)}><Trash2 className="w-4 h-4" /></button>
          </div>
          {workout === `del${w.id}` && (
            <div className="flex items-center gap-2 text-sm font-semibold">
              <span className="flex-1">Delete this workout?</span>
              <button type="button" className={secondary} onClick={() => setWorkout('')}>No</button>
              <button type="button" className={`${secondary} text-rose-600`} onClick={() => { setMine((list) => list.filter((x) => x.id !== w.id)); setWorkout(''); }}>Yes</button>
            </div>
          )}
          <p className={muted}>{w.ids.length ? w.ids.map((id) => EX[id]?.name).join(', ') : 'No exercises yet.'}</p>
          {w.ids.length > 0 && <Balance ids={w.ids} />}
          {w.ids.length > 0 && (() => {
            const about = P.estimate(w.ids.filter((id) => EX[id]).map((id) => pickedItem(profile, id, history)), [], []);
            return <p className={`text-xs font-semibold ${about > chosenMin + 5 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500'}`}>About {about} min{about > chosenMin + 5 ? `, you chose ${chosenMin}` : ''}</p>;
          })()}
          <div className="flex gap-2">
            <button type="button" className={`${secondary} flex-1`} onClick={() => { setWorkout(w.id); setChoosing('workout'); }}>Choose exercises</button>
            <button type="button" className={`${secondary} flex-1 disabled:opacity-30`} disabled={!w.ids.length || blocked || Boolean(training.draft)} onClick={() => startList(w.ids, w.name)}>Start</button>
          </div>
          {w.ids.length > 0 && (
            <div className="flex flex-wrap gap-2 items-center">
              <span className="text-xs font-semibold text-slate-500">Use on:</span>
              {layout.map((l: any) => {
                const on = profile.dayPlans?.[l.day]?.type === 'saved' && profile.dayPlans[l.day].wid === w.id;
                return <Chip key={l.day} on={on} onClick={() => setDay(l.day, on ? 'auto' : 'saved', profile.dayPlans?.[l.day]?.ids, on ? undefined : w.id)}>{P.DAY[l.day].slice(0, 3)}</Chip>;
              })}
            </div>
          )}
        </div>
      ))}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        {title}
        <button type="button" aria-label="My training details" className={`${secondary} !px-3`} onClick={() => setEditing(true)}><UserRound className="w-5 h-5" /></button>
      </div>
      <div role="tablist" className="grid grid-cols-5 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl">
        {tabs.map(([k, v]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setChanged(false); }} className={`min-h-[42px] rounded-xl text-[11px] leading-tight font-bold ${tab === k ? 'bg-white dark:bg-slate-900 shadow-sm text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300'}`}>{v}</button>
        ))}
      </div>

      {tab === 'today' && todayTab()}
      {tab === 'week' && weekTab()}
      {tab === 'mine' && mineTab()}
      {tab === 'exercises' && (
        <div className={`${card} space-y-3`}>
          <p className={muted}>Every exercise, home and gym. Tap a picture to see how, or + to choose.</p>
          {blockedNote}
          <ExerciseList chosen={picked} onToggle={(id) => setPicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]))} />
          {picked.length > 0 && (
            <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] md:bottom-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-xl space-y-2">
              <Balance ids={picked} />
              <div className="flex gap-2">
                <button type="button" className={`${secondary} flex-1`} onClick={() => newWorkout(picked)}>Save as workout</button>
                <button type="button" className={`${primary} flex-1`} disabled={blocked || Boolean(training.draft)} onClick={() => { startList(picked, 'My workout'); setPicked([]); }}>Start {picked.length}</button>
              </div>
            </div>
          )}
        </div>
      )}
      {tab === 'log' && log}

      {editDay !== null && dayEditor()}
      {editing && (
        <Sheet onClose={() => setEditing(false)}>
          <h2 className="text-lg font-bold pr-12">My training details</h2>
          {EDIT.map(([id, label]) => <button key={id} type="button" className={`${secondary} w-full text-left`} onClick={() => { setEditing(false); setSetup({only: id}); }}>{label}</button>)}
        </Sheet>
      )}
      {swapping !== null && session.items[swapping] && (
        <Picker single title={`Swap ${EX[session.items[swapping].id].name}`}
          taken={session.items.filter((_, i) => i !== swapping).map((it) => it.id)}
          doneLabel={(n) => (n ? 'Swap' : 'Choose one')}
          onClose={() => setSwapping(null)}
          onDone={([id]) => {
            if (id && id !== session.items[swapping].id) setItems(session.items.map((it, i) => (i === swapping ? (P.swapItem(profile, it, id) as PlanItem) : it)));
            setSwapping(null);
          }} />
      )}
      {adding && (
        <Picker title="Add to today" taken={session.items.map((it) => it.id)} doneLabel={(n) => `Add ${n}`}
          onClose={() => setAdding(false)}
          onDone={(ids) => { setItems([...session.items, ...ids.map((id) => pickedItem(profile, id, history) as PlanItem)]); setAdding(false); }} />
      )}
      {choosing === 'workout' && (
        <Picker title={mine.find((w) => w.id === workout)?.name ?? 'My workout'} initial={mine.find((w) => w.id === workout)?.ids}
          onClose={() => setChoosing('')}
          onDone={(ids) => { setMine((list) => list.map((w) => (w.id === workout ? {...w, ids} : w))); setChoosing(''); }} />
      )}
      {choosing === 'day' && editDay !== null && (
        <Picker title={P.DAY[editDay]} initial={profile.dayPlans?.[editDay]?.ids}
          onClose={() => setChoosing('')}
          onDone={(ids) => { setDay(editDay, 'custom', ids); setChoosing(''); }} />
      )}
      {info && <ExerciseInfo id={info} onClose={() => setInfo('')} />}
      {playing && training.draft && <Player onClose={() => setPlaying(false)} />}
    </div>
  );
};
