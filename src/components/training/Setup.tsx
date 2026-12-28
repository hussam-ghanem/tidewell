import React, {useState} from 'react';
import {Bell, CalendarDays, Check, ChevronLeft, Dumbbell, HeartPulse, House, Sparkles, Target, Timer, User} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import * as P from '../../training/planner.js';
import type {TrainingProfile, TrainingState} from '../../training/types';
import {toDateKey} from '../../utils/wellnessEngine';
import {isNativeAndroidApp} from '../../utils/nativeWidgetBridge';
import {requestNotificationPermission} from '../../utils/notifications';
import {Anim, Chip, card, muted, primary, secondary, useTraining} from './common';

export type StepId = 'welcome' | 'safety' | 'about' | 'goal' | 'place' | 'days' | 'test' | 'reminder';

const HEALTH: Record<string, string> = {heart: 'A doctor said I have a heart condition', bp: 'High blood pressure', chest: 'Chest pain during activity or at rest', dizzy: 'Dizziness, fainting or losing balance', joint: 'A bone or joint problem', diabetes: 'Diabetes or another long-term condition', pregnant: 'Pregnant or gave birth in the last 6 months', doctor: 'A doctor advised me to limit exercise'};
const INJ: Record<string, string> = {knee: 'Knees', back: 'Lower back', shoulder: 'Shoulders', wrist: 'Wrists', neck: 'Neck'};
const EQUIP: Record<string, string> = {chair: 'Sturdy chair', table: 'Heavy table', backpack: 'Backpack', dumbbells: 'Dumbbells', bands: 'Bands', pullupbar: 'Pull-up bar'};
const GOALS: Record<string, string> = {muscle: 'Build muscle', strength: 'Get stronger', fatloss: 'Lose fat', fitness: 'General fitness'};
const EXP: Record<string, string> = {new: 'New to this', some: 'Some experience', regular: 'Training 6+ months'};
const ACT: Record<string, string> = {low: 'Mostly sitting', some: 'Somewhat active', high: 'Very active'};
const PLACE: Record<string, string> = {home: 'At home', gym: 'At the gym', both: 'Both'};

const INFO: Record<StepId, {title: string; text: string; icon: typeof Bell}> = {
  welcome: {title: 'Let’s build your plan', text: 'A few quick questions, about two minutes.', icon: Sparkles},
  safety: {title: 'Safety first', text: 'Tap everything that applies. Leave empty if nothing does.', icon: HeartPulse},
  about: {title: 'About you', text: 'This sets a sensible starting level.', icon: User},
  goal: {title: 'Your goal', text: 'What do you want most?', icon: Target},
  place: {title: 'Where do you train?', text: 'The plan only uses what you have.', icon: House},
  days: {title: 'Your week', text: 'Rest days between workouts work best.', icon: CalendarDays},
  test: {title: 'Quick test', text: 'Optional. Warm up first, and stop if anything hurts.', icon: Timer},
  reminder: {title: 'Reminders', text: 'A nudge on training days, and the day after a missed one.', icon: Bell},
};

const field = 'w-full min-h-[48px] mt-1 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-base';

export const Setup: React.FC<{only?: StepId; onDone: (changed: boolean) => void}> = ({only, onDone}) => {
  const {snapshot, training, updateTraining, updateReminders} = useTraining();
  const old = training?.profile;
  const [p, setP] = useState<TrainingProfile>(
    () =>
      old ?? {
        age: 0, height: 0,
        weight: snapshot.profile.weightUnit === 'kg' ? snapshot.profile.weight : Math.round(snapshot.profile.weight / 2.2046),
        sex: snapshot.profile.sex, activity: snapshot.profile.baselineActivity === 'sedentary' ? 'low' : snapshot.profile.baselineActivity === 'active' ? 'high' : 'some',
        goal: 'fitness', experience: 'new', place: 'home', equipment: [], injuries: [], health: [], cleared: false,
        days: [0, 2, 4], gymDays: [], minutes: 30, since: toDateKey(), test: {},
      }
  );
  const steps: StepId[] = only ? [only] : ['welcome', 'safety', 'about', 'goal', 'place', 'days', ...(p.place === 'gym' ? [] : (['test'] as StepId[])), 'reminder'];
  const [n, setN] = useState(0);
  const [remind, setRemind] = useState(true);
  const [time, setTime] = useState(snapshot.reminders.workoutReminderTime ?? '17:00');
  const [error, setError] = useState('');
  const step = steps[Math.min(n, steps.length - 1)];
  const info = INFO[step];
  const Icon = info.icon;

  const set = (patch: Partial<TrainingProfile>) => { setP((v) => ({...v, ...patch})); setError(''); };
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const one = (key: 'sex' | 'activity' | 'goal' | 'experience' | 'place', opts: Record<string, string>) => (
    <div className="flex flex-wrap gap-2">
      {Object.entries(opts).map(([k, v]) => <Chip key={k} on={p[key] === k} onClick={() => set({[key]: k} as Partial<TrainingProfile>)}>{v}</Chip>)}
    </div>
  );
  const many = (key: 'health' | 'equipment' | 'injuries', opts: Record<string, string>) => (
    <div className="flex flex-wrap gap-2">
      {Object.entries(opts).map(([k, v]) => <Chip key={k} on={p[key].includes(k)} onClick={() => set({[key]: toggle(p[key], k)} as Partial<TrainingProfile>)}>{v}</Chip>)}
    </div>
  );
  const number = (label: string, value: number | undefined, change: (v: number) => void) => (
    <label className="block text-sm font-semibold">
      {label}
      <input type="number" inputMode="numeric" className={field} value={value || ''} onChange={(e) => change(+e.target.value)} />
    </label>
  );
  const dayChips = (days: number[], key: 'days' | 'gymDays') => (
    <div className="flex flex-wrap gap-2">
      {days.map((d) => <Chip key={d} on={p[key].includes(d)} onClick={() => set({[key]: toggle(p[key], d).sort()})}>{P.DAY[d].slice(0, 3)}</Chip>)}
    </div>
  );

  const problem = (): string => {
    if (step === 'safety' && P.screen(p).blocked) return 'Please get a doctor’s OK before the app makes a plan.';
    if (step === 'about') {
      if (!(p.age >= 18 && p.age <= 100)) return 'Enter your age. This app is for adults.';
      if (!(p.height >= 120 && p.height <= 230)) return 'Enter your height in cm.';
      if (!(p.weight >= 30 && p.weight <= 300)) return 'Enter your weight in kg.';
    }
    if ((step === 'days' || step === 'place') && !p.days.length) return 'Pick at least one day.';
    if (step === 'days' && p.days.length > 6) return 'Keep at least one rest day.';
    if ((step === 'days' || step === 'place') && p.place === 'both' && !p.gymDays.some((d) => p.days.includes(d))) return 'Pick at least one gym day.';
    return '';
  };

  const finish = () => {
    const profile: TrainingProfile = {...p, gymDays: p.gymDays.filter((d) => p.days.includes(d))};
    const next: any = P.startState(profile);
    const prev = training?.plan;
    if (prev) {
      // keep what you have already achieved
      Object.assign(next, {weights: prev.weights, ex: prev.ex, bonus: prev.bonus, fine: prev.fine});
      for (const f in prev.fam) if (next.fam[f] && P.allowed(profile, f).some((e: any) => e.id === prev.fam[f].id)) next.fam[f] = prev.fam[f];
    }
    updateTraining((t): TrainingState => ({
      voice: true, draft: null, body: [{date: toDateKey(), kg: profile.weight}],
      ...t,
      profile, plan: next,
    }));
    if (!only) {
      updateReminders({workoutReminderEnabled: remind, workoutReminderTime: time, ...(remind ? {browserNotificationsEnabled: true} : {})});
      if (remind && (isNativeAndroidApp() || 'Notification' in window)) void requestNotificationPermission();
    }
    onDone(Boolean(old));
  };

  const next = () => {
    const e = problem();
    if (e) return setError(e);
    if (n >= steps.length - 1) finish();
    else setN(n + 1);
  };

  return (
    <div className={`${card} space-y-5 max-w-lg mx-auto overflow-hidden`}>
      {!only && (
        <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800">
          <motion.div className="h-full rounded-full bg-emerald-500" animate={{width: `${((n + 1) / steps.length) * 100}%`}} />
        </div>
      )}
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{opacity: 0, x: 40}} animate={{opacity: 1, x: 0}} exit={{opacity: 0, x: -40}} transition={{duration: 0.2}} className="space-y-4">
          <div className="flex items-center gap-3">
            <motion.div initial={{scale: 0, rotate: -30}} animate={{scale: 1, rotate: 0}} transition={{type: 'spring', delay: 0.1}} className="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-600 flex items-center justify-center shrink-0">
              <Icon className="w-7 h-7" />
            </motion.div>
            <div>
              <h2 className="text-xl font-bold">{info.title}</h2>
              <p className={muted}>{info.text}</p>
            </div>
          </div>

          {step === 'welcome' && <Anim anim="v:bodyweight-squat" label="A figure doing squats" />}
          {step === 'safety' && (
            <>
              {many('health', HEALTH)}
              {p.health.some((k) => ['heart', 'chest', 'dizzy', 'pregnant', 'doctor'].includes(k)) && (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-rose-600">Please see a doctor before training.</p>
                  <Chip on={p.cleared} onClick={() => set({cleared: !p.cleared})}>A doctor checked me and cleared me to exercise</Chip>
                </div>
              )}
              <p className={muted}>During any workout, stop and get help if you feel chest pain, dizziness or an injury.</p>
            </>
          )}
          {step === 'about' && (
            <>
              <div className="grid grid-cols-3 gap-2">
                {number('Age', p.age, (age) => set({age}))}
                {number('Height cm', p.height, (height) => set({height}))}
                {number('Weight kg', p.weight, (weight) => set({weight}))}
              </div>
              <p className="text-sm font-semibold">Daily activity</p>
              {one('activity', ACT)}
            </>
          )}
          {step === 'goal' && (<>{one('goal', GOALS)}<p className="text-sm font-semibold">Experience</p>{one('experience', EXP)}</>)}
          {step === 'place' && (
            <>
              {one('place', PLACE)}
              {p.place !== 'gym' && (<><p className="text-sm font-semibold">What do you have at home? Nothing is fine.</p>{many('equipment', EQUIP)}</>)}
              {p.place === 'both' && (<><p className="text-sm font-semibold">Which days are gym days?</p>{dayChips(p.days, 'gymDays')}</>)}
              <p className="text-sm font-semibold">Any pain or injuries?</p>
              {many('injuries', INJ)}
            </>
          )}
          {step === 'days' && (
            <>
              {dayChips([0, 1, 2, 3, 4, 5, 6], 'days')}
              {p.place === 'both' && (<><p className="text-sm font-semibold">Gym days</p>{dayChips(p.days, 'gymDays')}</>)}
              <p className="text-sm font-semibold">How long can a workout be for now?</p>
              <div className="flex flex-wrap gap-2">
                {[15, 20, 30, 45, 60].map((m) => <Chip key={m} on={p.minutes === m} onClick={() => set({minutes: m})}>{m} min</Chip>)}
              </div>
              <p className={muted}>After several workouts go well, the app asks if you want 5 more minutes.</p>
            </>
          )}
          {step === 'test' && (
            <>
              <p className="text-sm font-semibold">Push-ups without stopping</p>
              <div className="flex gap-2">
                {[['wall', 'On a wall'], ['knees', 'On knees'], ['full', 'Full']].map(([k, v]) => <Chip key={k} on={p.test.pushType === k} onClick={() => set({test: {...p.test, pushType: k}})}>{v}</Chip>)}
              </div>
              {number('How many?', p.test.pushups, (pushups) => set({test: {...p.test, pushups}}))}
              {number('Squats in 30 seconds', p.test.squats, (squats) => set({test: {...p.test, squats}}))}
              {number('Plank hold, seconds', p.test.plank, (plank) => set({test: {...p.test, plank}}))}
            </>
          )}
          {step === 'reminder' && (
            <>
              <Chip on={remind} onClick={() => setRemind(!remind)}>{remind ? <span className="inline-flex gap-1 items-center"><Check className="w-4 h-4" /> Remind me</span> : 'Remind me'}</Chip>
              {remind && (
                <label className="block text-sm font-semibold">At what time?<input type="time" className={field} value={time} onChange={(e) => setTime(e.target.value)} /></label>
              )}
            </>
          )}
        </motion.div>
      </AnimatePresence>

      {error && <p role="alert" className="text-sm font-semibold text-rose-600">{error}</p>}
      <div className="flex gap-2">
        {(n > 0 || only) && (
          <button type="button" className={secondary} onClick={() => (n > 0 ? setN(n - 1) : onDone(false))}>
            <ChevronLeft className="w-4 h-4 inline" /> {only ? 'Cancel' : 'Back'}
          </button>
        )}
        <button type="button" className={primary} onClick={next}>
          {step === 'welcome' ? <span className="inline-flex items-center gap-2"><Dumbbell className="w-5 h-5" /> Start</span> : n >= steps.length - 1 ? (only ? 'Save' : 'Make my plan') : 'Next'}
        </button>
      </div>
    </div>
  );
};
