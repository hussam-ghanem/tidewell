export interface SetResult { reps?: number; weight?: number | ''; effort?: 'easy' | 'good' | 'hard'; skipped?: boolean }
export interface ExerciseItem { id: string; sets: SetResult[] }
export interface PlanItem { id: string; fam: string; sets: number; target: number; rest: number; reason: string; temp?: boolean; custom?: boolean; tired?: boolean; weight: number | '' }
export interface Move { id: string; name: string; anim: string; sec: number; tip: string; sides?: boolean }
export interface Session { title: string; focus: string; place: 'home' | 'gym'; minutes?: number; index?: number; items: PlanItem[]; warm: Move[]; cool: Move[]; notes: string[]; message?: string; blocked?: boolean; planned?: boolean }
export interface DayPlan { type: string; ids?: string[]; wid?: string }
export interface TrainingProfile {
  age: number; height: number; weight: number; sex: string; activity: string; goal: string; experience: string;
  place: 'home' | 'gym' | 'both'; equipment: string[]; injuries: string[]; health: string[]; cleared: boolean;
  days: number[]; gymDays: number[]; minutes: number; since: string;
  test: {pushType?: string; pushups?: number; squats?: number; plank?: number};
  dayPlans?: Record<number, DayPlan>;
  myWorkouts?: {id: string; name: string; ids: string[]}[];
}
export interface Draft {
  date: string; session: Session; i: number; s: number; w: number;
  phase: 'warm' | 'work' | 'effort' | 'rest' | 'cool' | 'summary';
  results: {sets: SetResult[]}[]; startedAt: number; restEndsAt?: number;
  beforeTired?: PlanItem[];
}
export interface TrainingState {
  profile: TrainingProfile;
  plan: any; // planner state: levels, weights, easy week
  draft: Draft | null;
  body: {date: string; kg: number}[];
  voice: boolean;
  today?: {date: string; items: PlanItem[]} | null; // today's list after hand changes
}
