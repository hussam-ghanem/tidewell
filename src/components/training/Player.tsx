import React, {useEffect, useRef, useState} from 'react';
import {Info, Volume2, VolumeX, X} from 'lucide-react';
import * as P from '../../training/planner.js';
import {Picker} from './Picker';
import type {Draft, SetResult} from '../../training/types';
import {computeSimpleWorkoutBoostMl} from '../../utils/wellnessEngine';
import {Anim, EX, ExerciseInfo, Sheet, muted, primary, secondary, unitOf, useTraining} from './common';
import {keepAwake, speak} from './voice';

const setText = (id: string, s: SetResult) => `${s.reps}${unitOf(id) === 'sec' ? 's' : ''}${s.weight ? ` × ${s.weight} kg` : ''}`;

export const Player: React.FC<{onClose: () => void}> = ({onClose}) => {
  const {training, patch, history, saveWorkout, snapshot} = useTraining();
  const d = training!.draft;
  const voice = training!.voice;
  const [left, setLeft] = useState<number | null>(null); // rest countdown
  // stopwatch for warm-up, cool-down and holds: time already counted, plus since when it is running
  const [clock, setClock] = useState<{acc: number; since: number | null}>({acc: 0, since: null});
  const [elapsed, setElapsed] = useState(0);
  const [side, setSide] = useState(0);
  const firstSide = useRef(0);
  const announced = useRef('');
  const [reps, setReps] = useState(0);
  const [kg, setKg] = useState<number | ''>('');
  const [menu, setMenu] = useState<'' | 'exit' | 'hurt' | 'swap' | 'info'>('');
  const [changes, setChanges] = useState<string[] | null>(null);
  const counter = useRef<number | null>(null);

  const item = d?.session.items[d.i];
  const ex = item ? EX[item.id] : null;
  const stopCount = () => { if (counter.current) window.clearInterval(counter.current); counter.current = null; };
  const update = (change: Partial<Draft>) => patch((t) => ({draft: t.draft ? {...t.draft, ...change} : null}));

  useEffect(() => { void keepAwake(true); return () => { stopCount(); void keepAwake(false); }; }, []);

  const list = d?.phase === 'warm' ? d.session.warm : d?.session.cool;
  const move = d && (d.phase === 'warm' || d.phase === 'cool') ? list?.[d.w] : null;
  const hold = d?.phase === 'work' && ex?.mode === 'time';
  const twoSides = move ? Boolean((move as any).sides) : Boolean(hold && ex?.side);
  const target = move ? (twoSides ? move.sec / 2 : move.sec) : item?.target ?? 0;
  const running = clock.since !== null;

  const resetClock = () => { setClock({acc: 0, since: null}); setElapsed(0); announced.current = ''; };
  const resetStep = () => { resetClock(); setSide(0); firstSide.current = 0; };
  // second side: five seconds to get into position, then it starts by itself
  const switchSide = () => {
    setSide(1); announced.current = ''; setElapsed(-5); setClock({acc: -5000, since: Date.now()});
    speak('Switch sides.', voice);
  };
  const toggleClock = () => {
    if (running) setClock((c) => ({acc: c.acc + Date.now() - c.since!, since: null}));
    else { if (!clock.acc) speak(move ? move.name : 'Go.', voice); setClock((c) => ({...c, since: Date.now()})); }
  };

  // fresh inputs for every set and every move
  useEffect(() => {
    stopCount();
    resetStep();
    if (!d || !item) return;
    const done = d.results[d.i].sets.filter((s) => !s.skipped);
    const before = [...history].reverse().flatMap((h) => h.items).find((x) => x.id === item.id);
    setReps(item.target);
    setKg(done.at(-1)?.weight ?? (item.weight || before?.sets.at(-1)?.weight || ''));
  }, [d?.i, d?.s, d?.w, d?.phase, item?.id]);

  useEffect(() => {
    if (clock.since === null) return;
    const tick = () => setElapsed((clock.acc + Date.now() - clock.since!) / 1000);
    tick();
    const t = window.setInterval(tick, 200);
    return () => window.clearInterval(t);
  }, [clock]);

  // what happens as the stopwatch passes the target
  useEffect(() => {
    if (!running || (!move && !hold)) return;
    const remaining = Math.ceil(target - elapsed);
    const mark = `${side}:${remaining}`;
    if (announced.current === mark) return;
    if (remaining > 0 && remaining <= 3 && elapsed >= 0) { announced.current = mark; speak(String(remaining), voice); }
    if (remaining > 0 || announced.current === `${side}:done`) return;
    announced.current = `${side}:done`;
    if (hold) speak('Target reached. Keep going if you can.', voice);
    else if (twoSides && side === 0) switchSide();
    else { speak('Well done.', voice); nextMove(); }
  }, [elapsed]);

  // rest countdown: when it ends, the exercise comes up even if its instructions were open
  const restEnd = d?.phase === 'rest' ? d.restEndsAt ?? null : null;
  useEffect(() => {
    if (!restEnd) return setLeft(null);
    let last = -1;
    const tick = () => {
      const s = Math.max(0, Math.ceil((restEnd - Date.now()) / 1000));
      setLeft(s);
      if (s !== last && s > 0 && s <= 3) speak(String(s), voice);
      last = s;
      if (s > 0) return;
      window.clearInterval(t);
      speak(`Go. ${ex?.name}.`, voice);
      setMenu('');
      update({phase: 'work', restEndsAt: undefined});
    };
    const t = window.setInterval(tick, 250);
    tick();
    return () => window.clearInterval(t);
  }, [restEnd]);

  if (!d) return null;

  const total = d.session.items.reduce((a, i) => a + i.sets, 0);
  const doneCount = d.session.items.slice(0, d.i).reduce((a, i) => a + i.sets, 0) + d.s;

  const withSet = (set: SetResult) => d.results.map((r, i) => (i === d.i ? {sets: [...r.sets, set]} : r));

  // moves on after a set; `results` already holds it
  const advance = (results: Draft['results'], rest: boolean) => {
    const it = d.session.items[d.i];
    let {i, s} = d;
    if (s + 1 < it.sets) s++;
    else if (i + 1 < d.session.items.length) { i++; s = 0; }
    else {
      const cool = d.session.cool.length > 0;
      speak(cool ? 'Great work. Now cool down.' : 'Workout finished.', voice);
      return update({results, phase: cool ? 'cool' : 'summary', w: 0, restEndsAt: undefined});
    }
    if (rest) {
      speak(`Rest ${it.rest} seconds. Next: ${EX[d.session.items[i].id].name}.`, voice);
      update({results, i, s, phase: 'rest', restEndsAt: Date.now() + it.rest * 1000});
    } else update({results, i, s, phase: 'work', restEndsAt: undefined});
  };

  // "easy, good or hard" is asked once, after the last set of each exercise
  function confirmSet(value: number) {
    stopCount();
    const results = withSet({reps: value, weight: kg});
    if (d!.s + 1 >= d!.session.items[d!.i].sets) update({results, phase: 'effort'});
    else advance(results, true);
  }
  const skipSet = () => {
    const results = withSet({skipped: true});
    const lastSet = d.s + 1 >= d.session.items[d.i].sets;
    if (lastSet && results[d.i].sets.some((s) => !s.skipped)) update({results, phase: 'effort'});
    else advance(results, false);
  };
  // one set fewer and longer rests for what is left of today; the plan itself is not changed
  const lighten = () => update({
    beforeTired: d.session.items,
    session: {...d.session, items: d.session.items.map((it, k) => (k < d.i ? it : {...it, sets: Math.max(k === d.i ? d.s + 1 : 1, it.sets - 1), rest: it.rest + 15, tired: true}))},
    restEndsAt: d.restEndsAt ? d.restEndsAt + 15000 : undefined,
  });
  const unlighten = () => update({
    beforeTired: undefined,
    session: {...d.session, items: d.beforeTired!},
    restEndsAt: d.restEndsAt ? d.restEndsAt - 15000 : undefined,
  });

  const rate = (effort: 'easy' | 'good' | 'hard') =>
    advance(d.results.map((r, i) => (i === d.i ? {sets: r.sets.map((s) => ({...s, effort}))} : r)), true);

  function nextMove() {
    const list = d!.phase === 'warm' ? d!.session.warm : d!.session.cool;
    if (d!.w + 1 < list.length) update({w: d!.w + 1});
    else update({w: 0, phase: d!.phase === 'warm' ? (d!.session.items.length ? 'work' : 'summary') : 'summary'});
  }

  const countForMe = () => {
    stopCount();
    let n = 0;
    const each = ex.slow ? 5000 : 3000;
    speak('Ready. Go.', voice);
    counter.current = window.setInterval(() => {
      n++;
      speak(n >= reps ? `${n}. Done.` : String(n), voice);
      if (n >= reps) stopCount();
    }, each);
  };

  const picture = (
    <button type="button" onClick={() => setMenu('info')} aria-label="How to do it" className="relative block w-full max-w-[280px] mx-auto">
      {ex && <Anim anim={ex.anim} label={ex.name} />}
      <span className="absolute right-2 top-2 w-9 h-9 rounded-full bg-white/95 text-slate-800 shadow flex items-center justify-center"><Info className="w-5 h-5" /></span>
    </button>
  );
  const clockButtons = (big: boolean) => (
    <div className="flex gap-2">
      <button type="button" className={big ? `${primary} flex-1` : `${secondary} flex-1`} onClick={toggleClock}>{running ? 'Pause' : clock.acc ? 'Resume' : 'Start'}</button>
      <button type="button" className={`${secondary} flex-1`} onClick={resetClock}>Reset</button>
    </div>
  );
  const counted = Math.max(0, Math.floor(elapsed));
  const reached = counted >= target && counted > 0;
  const sideName = side === 0 ? 'Left side' : 'Right side';

  const anyDone = d.results.some((r) => r.sets.some((s) => !s.skipped));
  const finish = () => {
    const res = P.applyResults(training!.profile, training!.plan, d.session, d.results, d.date);
    const minutes = Math.max(5, Math.min(240, Math.round((Date.now() - d.startedAt) / 60000)));
    saveWorkout({
      dateKey: d.date,
      timestamp: new Date(d.startedAt).toISOString(),
      category: d.session.place === 'gym' ? 'gym' : 'home',
      durationMin: minutes,
      title: d.session.title,
      items: d.session.items.map((it, i) => ({id: it.id, sets: d.results[i].sets.filter((s) => !s.skipped)})).filter((x) => x.sets.length),
      planned: d.session.planned !== false,
      focus: res.record.focus,
      muscles: res.record.muscles,
      hard: res.record.hard,
      addHydrationBoost: snapshot.profile.autoLinkWorkoutSweat,
      sweatBoostMl: computeSimpleWorkoutBoostMl(minutes),
    });
    patch({plan: res.state});
    speak('Saved. Well done.', voice);
    setChanges(res.changes);
  };
  const close = () => { patch({draft: null}); onClose(); };

  const stepper = (label: string, value: number | '', set: (v: number) => void, by: number) => (
    <label className="flex-1 text-center text-xs font-semibold">
      {label}
      <div className="mt-1 flex items-center gap-1">
        <button type="button" aria-label={`Less ${label}`} className={secondary} onClick={() => set(Math.max(0, +value - by))}>−</button>
        <input type="number" inputMode="decimal" min={0} value={value} onChange={(e) => set(+e.target.value)} className="w-full min-w-0 min-h-[44px] text-center text-lg font-bold rounded-xl bg-slate-100 dark:bg-slate-800" />
        <button type="button" aria-label={`More ${label}`} className={secondary} onClick={() => set(+value + by)}>+</button>
      </div>
    </label>
  );

  let title = d.session.title;
  let body: React.ReactNode;
  if (changes) {
    title = 'Saved';
    body = (
      <>
        <p className="text-2xl font-bold text-center">Well done 🎉</p>
        <p className={muted}>What changes next time:</p>
        <ul className="space-y-2 text-sm">{(changes.length ? changes : ['Nothing: the same targets again.']).map((c) => <li key={c}>{c}</li>)}</ul>
        <button type="button" className={primary} onClick={close}>Close</button>
      </>
    );
  } else if (move) {
    title = `${d.phase === 'warm' ? 'Warm-up' : 'Cool-down'} ${d.w + 1} of ${list!.length}`;
    body = (
      <>
        <Anim anim={move.anim} label={move.name} />
        <h2 className="text-xl font-bold text-center">{move.name}</h2>
        <p className={`${muted} text-center`}>{move.tip}</p>
        {twoSides && <p className="text-center text-sm font-bold text-emerald-700 dark:text-emerald-400">{sideName}</p>}
        <p className="text-5xl font-extrabold text-center font-mono-tabular" aria-label="Time left">
          {elapsed < 0 ? <><span className="text-base font-semibold">Get ready </span>{Math.ceil(-elapsed)}</> : Math.max(0, Math.ceil(target - elapsed))}
        </p>
        {clockButtons(true)}
        <div className="flex gap-2">
          <button type="button" className={`${secondary} flex-1`} onClick={nextMove}>Next</button>
          <button type="button" className={`${secondary} flex-1`} onClick={() => update({w: 0, phase: d.phase === 'warm' ? 'work' : 'summary'})}>Skip all</button>
        </div>
      </>
    );
  } else if (d.phase === 'work' && item) {
    title = `Set ${d.s + 1} of ${item.sets} · ${doneCount}/${total} done`;
    body = (
      <>
        {picture}
        <h2 className="text-xl font-bold text-center">{ex.name}</h2>
        {hold && twoSides && <p className="text-center text-sm font-bold text-emerald-700 dark:text-emerald-400">{sideName}</p>}
        <p className="text-5xl font-extrabold text-center font-mono-tabular">
          {!hold ? item.target : elapsed < 0 ? Math.ceil(-elapsed) : reached ? counted : Math.ceil(target - elapsed)}
          <span className="text-base font-semibold"> {hold && elapsed < 0 ? 'get ready' : unitOf(item.id)}{ex.side && !hold ? ' each side' : ''}</span>
        </p>
        {hold && reached && <p className="text-center text-sm font-bold text-emerald-700 dark:text-emerald-400">Target of {target} s reached. Stop when you want.</p>}
        {hold && clockButtons(false)}
        {item.reason && <p className={`${muted} text-center`}>{item.reason}</p>}
        <div className="flex gap-3">
          {!(hold && clock.acc + (running ? 1 : 0)) && stepper(ex.mode === 'time' ? 'Seconds done' : 'Reps done', reps, setReps, ex.mode === 'time' ? 5 : 1)}
          {ex.load && stepper('Weight kg', kg, setKg, ex.inc || 1)}
        </div>
        {hold && twoSides && side === 0 && counted > 0
          ? <button type="button" className={primary} onClick={() => { firstSide.current = counted; switchSide(); }}>Switch side</button>
          : <button type="button" className={primary} onClick={() => confirmSet(hold && counted > 0 ? (firstSide.current ? Math.min(firstSide.current, counted) : counted) : reps)}>Done ✓</button>}
        <div className="flex gap-2">
          {!hold && <button type="button" className={`${secondary} flex-1`} onClick={countForMe}>Count for me</button>}
          <button type="button" className={`${secondary} flex-1`} onClick={skipSet}>Skip set</button>
        </div>
        <div className="flex gap-2">
          {d.s === 0 && <button type="button" className={`${secondary} flex-1`} onClick={() => setMenu('swap')}>Swap exercise</button>}
          <button type="button" className={`${secondary} flex-1 !text-rose-600`} onClick={() => setMenu('hurt')}>Something hurts</button>
        </div>
      </>
    );
  } else if (d.phase === 'effort' && item) {
    title = 'How was that exercise?';
    body = (
      <>
        <h2 className="text-xl font-bold text-center">{ex.name}</h2>
        {([['easy', 'Easy', 'could do many more', 'bg-sky-600'], ['good', 'Good', 'a few left in the tank', 'bg-emerald-600'], ['hard', 'Hard', 'nothing left', 'bg-orange-600']] as const).map(([k, label, hint, color]) => (
          <button key={k} type="button" onClick={() => rate(k)} className={`w-full py-4 rounded-2xl text-white font-bold text-lg ${color}`}>
            {label}<span className="block text-xs font-medium opacity-90">{hint}</span>
          </button>
        ))}
      </>
    );
  } else if (d.phase === 'rest' && item) {
    title = 'Rest';
    body = (
      <>
        <p className="text-7xl font-extrabold text-center font-mono-tabular">{left ?? ''}</p>
        <p className="text-center">Next: <b>{ex.name}</b><br />set {d.s + 1} of {item.sets} · {item.target} {unitOf(item.id)}</p>
        {picture}
        <button type="button" className={primary} onClick={() => update({phase: 'work', restEndsAt: undefined})}>Skip rest</button>
        <button type="button" className={`${secondary} w-full`} onClick={() => update({restEndsAt: (d.restEndsAt ?? Date.now()) + 15000})}>+15 seconds</button>
        {d.beforeTired
          ? <p className={`${muted} text-center`}>Today is lighter: one set fewer, longer rests. <button type="button" className="font-bold underline" onClick={unlighten}>Undo</button></p>
          : <button type="button" className={`${secondary} w-full`} onClick={lighten}>I’m tired: make the rest of today lighter</button>}
      </>
    );
  } else {
    title = 'Workout summary';
    body = (
      <>
        <p className={muted}>Nothing is saved until you press Save.</p>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {d.session.items.map((it, i) => {
            const done = d.results[i].sets.filter((s) => !s.skipped);
            return <li key={i} className="py-2 flex justify-between gap-3 text-sm"><b>{EX[it.id].name}</b><span>{done.length ? done.map((s) => setText(it.id, s)).join(', ') : 'skipped'}</span></li>;
          })}
        </ul>
        {anyDone ? <button type="button" className={primary} onClick={finish}>Save workout</button> : <p className={muted}>No sets were confirmed, so there is nothing to save.</p>}
        <button type="button" className={`${secondary} w-full`} onClick={close}>Discard</button>
      </>
    );
  }

  return (
    <div className="fixed inset-0 z-[46] bg-white dark:bg-slate-950 overflow-y-auto pt-[env(safe-area-inset-top)]">
      <div className="max-w-lg mx-auto px-4 pb-10 space-y-4">
        <header className="sticky top-0 z-10 bg-white dark:bg-slate-950 py-3 flex items-center justify-between gap-2">
          <button type="button" aria-label="Pause or stop" className={secondary} onClick={() => (changes ? close() : setMenu('exit'))}><X className="w-4 h-4" /></button>
          <span className="text-sm font-bold text-center">{title}</span>
          <button type="button" aria-label="Voice on or off" aria-pressed={voice} className={secondary} onClick={() => patch({voice: !voice})}>
            {voice ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
        </header>
        {body}
      </div>

      {menu === 'info' && item && <ExerciseInfo id={item.id} onClose={() => setMenu('')} />}
      {menu === 'exit' && (
        <Sheet onClose={() => setMenu('')}>
          <h2 className="text-lg font-bold pr-12">Stop for now?</h2>
          <button type="button" className={primary} onClick={onClose}>Pause, I’ll come back</button>
          {anyDone && <button type="button" className={`${secondary} w-full`} onClick={() => { setMenu(''); update({phase: 'summary', restEndsAt: undefined}); }}>Finish and save what I did</button>}
          <button type="button" className={`${secondary} w-full !text-rose-600`} onClick={close}>Discard workout</button>
        </Sheet>
      )}
      {menu === 'hurt' && (
        <Sheet onClose={() => setMenu('')}>
          <h2 className="text-lg font-bold pr-12">Stop if something is wrong</h2>
          <p className="text-sm"><b>Chest pain or pressure, fainting, dizziness or unusual shortness of breath:</b> stop now and get medical help.</p>
          <p className="text-sm"><b>Sharp pain, joint pain, swelling or an injury:</b> stop that exercise and see a doctor or physiotherapist.</p>
          <p className={muted}>Ordinary muscle tiredness is normal. Pain is not.</p>
        </Sheet>
      )}
      {menu === 'swap' && item && (
        <Picker single title={`Swap ${EX[item.id].name}`}
          taken={d.session.items.filter((_, i) => i !== d.i).map((x) => x.id)}
          doneLabel={(n) => (n ? 'Swap' : 'Choose one')}
          onClose={() => setMenu('')}
          onDone={([id]) => {
            if (id && id !== item.id) {
              const items = d.session.items.map((x, i) => (i === d.i ? P.swapItem(training!.profile, x, id) : x));
              update({session: {...d.session, items}});
            }
            setMenu('');
          }} />
      )}
    </div>
  );
};
