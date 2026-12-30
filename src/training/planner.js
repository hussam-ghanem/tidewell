// Rule-based planner. No randomness: the same inputs always give the same plan.
import {EX,BYID,WARM,COOL} from './data.js';

export const DAY=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const parse=s=>{const[y,m,d]=s.split('-').map(Number);return Date.UTC(y,m-1,d)};
export const addDays=(s,n)=>new Date(parse(s)+n*864e5).toISOString().slice(0,10);
export const gap=(a,b)=>Math.round((parse(b)-parse(a))/864e5);
export const dow=s=>(new Date(parse(s)).getUTCDay()+6)%7; // Monday = 0
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

// ---------- safety ----------
export function screen(p){
  const h=p.health||[],urgent=h.some(k=>['chest','dizzy','heart','pregnant','doctor'].includes(k));
  const blocked=urgent&&!p.cleared;
  const careful=h.length>0||p.age>=65;
  return{blocked,careful,message:blocked?'Please see a doctor before training. One of your answers needs a medical check first. Come back and tick "a doctor cleared me" once you have been checked.':careful?'Your plan starts gently. Ask a health professional if you are unsure whether exercise is safe for you.':''};
}

// ---------- which exercises this person can do ----------
export function allowed(p,fam){
  const own=new Set(p.equipment||[]),inj=p.injuries||[];
  if(p.place!=='home')own.add('gym');
  return EX.filter(e=>e.fam===fam&&e.need.every(n=>own.has(n))&&!e.avoid.some(a=>inj.includes(a))).sort((a,b)=>a.rank-b.rank);
}
const nearest=(list,rank)=>list.filter(e=>e.rank<=rank).pop()||list[0];

export function startState(p){
  const t=p.test||{},exp=p.experience,older=p.age>=60,gentle=older||(p.health||[]).length>0||p.activity==='low';
  const bmi=p.weight/((p.height/100)**2);
  const reg=exp==='regular'&&!gentle;
  let push=2;
  if(t.pushType==='full')push=t.pushups>=25?5:t.pushups>=5?4:3;
  else if(t.pushType==='knees')push=t.pushups>=10?4:3;
  else if(t.pushType==='wall')push=t.pushups>=15?2:1;
  else push=reg?4:gentle?1:2;
  if(gentle)push=Math.min(push,3);
  const sq=t.squats??(reg?20:gentle?9:14);
  const rank={push,squat:sq<10?1:sq<25?2:3,lunge:gentle||bmi>=32||sq<15?1:reg&&sq>=20?3:2,bridge:1,
    pull:reg?4:gentle?1:2,press:reg&&push>=4?4:gentle?1:2,backext:1,calf:1,deadbug:gentle||exp==='new'?1:2,plank:(t.plank??(reg?40:20))<15?1:2};
  const own=p.equipment||[];
  if(own.includes('dumbbells')){if(!gentle){rank.squat=Math.max(rank.squat,sq>=15?4:rank.squat);rank.pull=Math.max(rank.pull,3);rank.press=3;rank.calf=3;if(reg)rank.lunge=4}}
  const fam={};
  for(const f of Object.keys(rank)){
    const list=allowed(p,f);if(!list.length)continue;
    const e=nearest(list,rank[f]);let reps=e.range[0];
    if(f==='plank'&&t.plank)reps=clamp(Math.round(t.plank*.7/5)*5,...e.range);
    else if(reg)reps=Math.round((e.range[0]+e.range[1])/2-1);
    fam[f]={id:e.id,reps,good:0};
  }
  if(p.place!=='home')for(const f of Object.keys(GFAMS)){
    const list=allowed(p,f);if(!list.length)continue;
    const e=nearest(list,reg?3:gentle?1:p.experience==='new'?1:2);
    fam[f]={id:e.id,reps:e.range[0],good:0};
  }
  return{fam,weights:{},easyUntil:null,declinedOn:null};
}

// ---------- weekly layout ----------
const FOCUS={full:['quads','glutes','hams','chest','back','shoulders','arms'],upper:['chest','back','shoulders','arms'],lower:['quads','glutes','hams'],light:[]};
const overlap=(a,b)=>FOCUS[a].filter(m=>FOCUS[b].includes(m)).length;
export function weekLayout(days){
  const d=[...days].sort((a,b)=>a-b),names=Object.keys(FOCUS);let best,score=Infinity;
  for(let n=0;n<names.length**d.length;n++){
    let v=n;const f=d.map(()=>{const k=names[v%names.length];v=Math.floor(v/names.length);return k});
    let s=0;
    d.forEach((day,i)=>{const j=(i+1)%d.length;if(j!==i&&(d[j]-day+7)%7===1)s+=1000*overlap(f[i],f[j])});
    const count=m=>f.filter(x=>FOCUS[x].includes(m)).length;
    for(const m of['quads','chest','back'])s+=100*Math.max(0,Math.min(2,d.length)-count(m));
    f.forEach(x=>s+=x==='light'?30:x==='full'?0:2);
    s+=Math.abs(f.filter(x=>x==='upper').length-f.filter(x=>x==='lower').length);
    if(s<score){score=s;best=f}
  }
  const seen={};
  return d.map((day,i)=>{const focus=best[i];seen[focus]=(seen[focus]||0)+1;return{day,focus,variant:(seen[focus]-1)%2}});
}
export const TITLES={full:'Full body',upper:'Upper body',lower:'Legs and hips',push:'Push: chest and shoulders',pull:'Pull: back and arms',core:'Core and balance',light:'Light day: core and mobility',custom:'My own workout'};
const SLOTS={
  full:[['squat','push','pull','plank','bridge','press','calf','deadbug','lunge','backext'],['lunge','press','pull','bridge','push','deadbug','squat','calf','plank','backext']],
  upper:[['push','pull','press','plank','deadbug','backext'],['press','pull','push','deadbug','backext','plank']],
  lower:[['squat','bridge','lunge','deadbug','calf','plank'],['lunge','squat','bridge','plank','calf','deadbug']],
  light:[['deadbug','bridge','plank','calf'],['plank','bridge','deadbug','calf']],
  push:[['push','press','plank','deadbug'],['press','push','deadbug','plank']],
  pull:[['pull','backext','deadbug','plank'],['backext','pull','plank','deadbug']],
  core:[['plank','deadbug','backext','bridge'],['deadbug','plank','bridge','backext']],
};
const GSLOTS={
  full:[['gQuad','gChest','gRow','gHinge','gPress','gCore','gCalf','gBi','gTri'],['gHinge','gPull','gIncline','gQuad','gSide','gCore','gLegCurl','gTri','gBi']],
  upper:[['gChest','gRow','gPress','gPull','gBi','gTri','gCore'],['gIncline','gPull','gSide','gRow','gTri','gBi','gCore']],
  lower:[['gQuad','gHinge','gLegCurl','gCalf','gCore','gLegExt'],['gHinge','gQuad','gLegExt','gCalf','gCore','gLegCurl']],
  light:[['gCore','gCalf'],['gCore','gCalf']],
  push:[['gChest','gPress','gIncline','gSide','gTri','gCore'],['gIncline','gSide','gChest','gPress','gTri','gCore']],
  pull:[['gRow','gPull','gBi','gCore'],['gPull','gRow','gBi','gCore']],
  core:[['gCore','plank','deadbug'],['plank','gCore','deadbug']],
};
const GFAMS=Object.fromEntries([...new Set(Object.values(GSLOTS).flat(2))].map(f=>[f,1]));
export const SORE={legs:['squat','lunge','calf','bridge','gQuad','gHinge','gLegExt','gLegCurl','gCalf'],upper:['push','press','pull','gChest','gIncline','gRow','gPull','gPress','gSide','gBi','gTri'],back:['pull','backext','bridge','gHinge','gRow','gPull'],core:['plank','deadbug','gCore']};
export const atGym=(p,date)=>p.place==='gym'||(p.place==='both'&&(p.gymDays||[]).includes(dow(date)));

export const restFor=(p,e)=>{let r={strength:120,muscle:90,fitness:60,fatloss:45}[p.goal]||60;if(['core','calves'].includes(e.pri[0])||e.fam==='plank'||e.fam==='deadbug')r=Math.min(r,45);if(e.gentle||(e.rank<=2&&!e.load))r=Math.min(r,60);return r};
const workSec=(e,reps)=>(e.mode==='time'?reps:reps*(e.slow?5:3))*(e.side?2:1);
export const estimate=(items,warm,cool)=>Math.round((warm.concat(cool).reduce((s,w)=>s+w.sec+10,0)+items.reduce((s,i)=>s+i.sets*(workSec(BYID[i.id],i.target)+i.rest+8)+15,0))/60);

// every exercise this person can do, whatever the family
export const usableExercises=p=>[...new Set(EX.map(e=>e.fam))].flatMap(f=>allowed(p,f));
// minutes grow slowly as workouts are completed without feeling hard
export const targetMinutes=(p,state)=>Math.min(Math.max(60,p.minutes),p.minutes+(state?.bonus||0));

// ---------- one workout ----------
export function buildSession(p,state,history,date,opts={}){
  const layout=weekLayout(p.days),sc=screen(p);
  if(sc.blocked)return{blocked:true,message:sc.message,items:[]};
  const inj=p.injuries||[],older=p.age>=65;
  const done=history.filter(h=>h.date<=date),last=done[done.length-1];
  // Rotation: the next workout in the plan. Missed days are never stacked up.
  let idx=opts.index??(done.filter(h=>h.planned!==false).length%layout.length);
  const notes=[];
  const hard=h=>h&&gap(h.date,date)===1?new Set(h.muscles||[]):new Set();
  const yesterday=hard(last);
  const clash=f=>FOCUS[f].filter(m=>yesterday.has(m)).length;
  let focus=layout[idx].focus,variant=layout[idx].variant;
  let chosen=p.dayPlans?.[layout[idx].day];
  const saved=chosen?.type==='saved'?(p.myWorkouts||[]).find(w=>w.id===chosen.wid):null;
  if(chosen?.type==='saved'&&!saved?.ids.length)chosen=undefined;
  const own=saved?.ids.length?saved.ids:chosen?.type==='custom'&&chosen.ids?.length?chosen.ids:null;
  if(chosen&&chosen.type!=='auto'){focus=chosen.type==='saved'?'custom':chosen.type==='custom'&&!own?focus:chosen.type;variant=0}
  if(yesterday.size&&FOCUS[focus]&&clash(focus)&&(!chosen||chosen.type==='auto')){
    const alt=['upper','lower','light'].find(f=>!clash(f));
    notes.push(`You trained those muscles yesterday, so today is "${TITLES[alt]}" instead.`);focus=alt;variant=0;
  }
  const away=last?gap(last.date,date):0,long=away>=14,veryLong=away>=28;
  if(long)notes.push(`${away} days since your last workout, so we restart ${veryLong?'with easier versions and ':''}fewer reps.`);
  else if(last&&away>=5)notes.push('You missed some days. Your week simply carries on: nothing is crammed in.');
  const easy=state.easyUntil&&date<=state.easyUntil;
  if(easy)notes.push('Easier week: fewer sets and reps so you can recover.');
  const full=targetMinutes(p,state),minutes=opts.minutes||full,sore=opts.sore||[];
  if(minutes<full)notes.push(`Shortened to about ${minutes} minutes: the most important exercises come first.`);
  const soreFams=new Set(sore.flatMap(s=>SORE[s]||[]));
  if(sore.length)notes.push('Sore areas get one easy set. Sharp or joint pain is different: stop and get it checked.');

  const usable=w=>!w.avoid.some(a=>inj.includes(a))&&(!w.older||older);
  let warm=WARM.filter(usable),cool=COOL.filter(usable);
  if(minutes<=20){warm=warm.slice(0,2);cool=cool.slice(1,2)}

  const make=f=>{
    const list=allowed(p,f),st=state.fam[f];if(!list.length||!st)return null;
    let e=list.find(x=>x.id===st.id)||nearest(list,BYID[st.id].rank),reps=st.id===e.id?st.reps:e.range[0];
    let reason=state.fam[f].why||'';
    let temp=false,sets=2;
    if(long){if(veryLong){const lower=list.filter(x=>x.rank<e.rank).pop();if(lower)e=lower;reps=Math.round((e.range[0]+e.range[1])/2)}
      reps=Math.max(e.range[0],Math.round(reps*.75));sets=2;reason='Easing back in after a break.'}
    if(easy){reps=Math.max(e.range[0],reps-2);sets=Math.max(1,sets-1);temp=true;reason='Lighter for your easier week.'}
    if(soreFams.has(f)){e=list[0];reps=e.range[0];sets=1;temp=true;reason='Gentle version because you are sore.'}
    reps=clamp(reps,...e.range);
    return{id:e.id,fam:f,sets,target:reps,rest:restFor(p,e),reason,temp,weight:e.load?state.weights[e.id]??'':''};
  };
  const items=[];
  const gym=opts.place?opts.place==='gym':atGym(p,date);
  if(gym)notes.push('Do one or two light warm-up sets before your first heavy set.');
  for(const id of own||[]){
    const e=BYID[id];if(!e)continue;
    const st=state.ex?.[id]||(state.fam[e.fam]?.id===id?state.fam[e.fam]:null);
    let reps=clamp(st?.reps??e.range[0],...e.range),sets=p.experience==='new'?2:3,temp=false,reason=st?.why||'';
    if(long){reps=Math.max(e.range[0],Math.round(reps*.75));sets=2}
    if(easy){reps=Math.max(e.range[0],reps-2);sets=Math.max(1,sets-1);temp=true}
    if(soreFams.has(e.fam)){reps=e.range[0];sets=1;temp=true;reason='Easy set because you are sore.'}
    items.push({id,fam:e.fam,sets,target:reps,rest:restFor(p,e),reason,temp,custom:true,weight:e.load?state.weights[id]??'':''});
  }
  for(const f of own?[]:(gym?GSLOTS:SLOTS)[focus]?.[variant]||[]){
    const it=make(f);if(!it)continue;
    if(focus==='light')it.sets=Math.min(it.sets,2);
    const min=minutes<=20?3:4;
    if(items.length<min||estimate([...items,it],warm,cool)<=minutes)items.push(it);
  }
  // fit short sessions, then use spare time for an extra set on the first exercises
  while(!own&&estimate(items,warm,cool)>minutes+2){const i=items.map(x=>x.sets).lastIndexOf(Math.max(...items.map(x=>x.sets)));if(items[i].sets>1)items[i].sets--;else if(items.length>3)items.pop();else break}
  const max=p.experience==='regular'?4:3;
  if(!own&&!easy&&!long&&focus!=='light')for(let round=2;round<max;round++)for(const it of items){if(it.temp||it.sets!==round)continue;it.sets++;if(estimate(items,warm,cool)>minutes){it.sets--;break}}
  // longer sessions: add more exercises (then sets) until close to the chosen time
  if(!own&&!easy&&!long&&!sore.length&&focus!=='light'){
    const table=(gym?GSLOTS:SLOTS)[focus]||[],fams=[...new Set(table.flat())];
    while(estimate(items,warm,cool)<minutes-4){
      const used=new Set(items.map(x=>x.id));let next=null;
      for(const f of fams){
        const cur=BYID[state.fam[f]?.id];if(!cur)continue;
        const e=allowed(p,f).filter(x=>x.rank<=cur.rank&&!used.has(x.id)).pop();if(!e)continue;
        const item={id:e.id,fam:f,sets:2,target:clamp(state.ex?.[e.id]?.reps??e.range[0],...e.range),rest:restFor(p,e),reason:'',custom:true,weight:e.load?state.weights[e.id]??'':''};
        if(estimate([...items,item],warm,cool)<=minutes+2){next=item;break}
      }
      if(next){items.push(next);continue}
      const it=items.filter(x=>x.sets<max+1&&estimate(items.map(y=>y===x?{...x,sets:x.sets+1}:y),warm,cool)<=minutes+2).sort((a,b)=>a.sets-b.sets)[0];
      if(!it)break;
      it.sets++;
    }
  }
  return{date,index:idx,focus,title:saved?saved.name:TITLES[focus],place:gym?'gym':'home',items,warm,cool,notes,minutes:estimate(items,warm,cool),message:sc.message};
}

export function swapOptions(p,item,session){
  const e=BYID[item.id],used=new Set(session.items.map(i=>i.id));
  const fam=allowed(p,item.fam).filter(x=>x.id!==item.id&&(item.fam!=='lib'||x.pri[0]===e.pri[0]));
  const gym=e.need.includes('gym');
  const near=EX.filter(x=>x.fam!==item.fam&&x.need.includes('gym')===gym&&x.pri[0]===e.pri[0]&&allowed(p,x.fam).includes(x));
  return[...fam,...near].filter(x=>!used.has(x.id));
}
export function swapItem(p,item,newId){
  const e=BYID[newId],old=BYID[item.id];
  return{...item,id:newId,fam:e.fam,target:e.range[0]+(e.rank<old.rank?2:0),rest:restFor(p,e),temp:true,weight:'',reason:'Swapped by you for today.'};
}

// ---------- learning from a finished workout ----------
// results[i] = {sets:[{reps,effort:'easy'|'good'|'hard', skipped}]}
export function applyResults(p,state,session,results,date){
  const s=structuredClone(state),changes=[],muscles=new Set();let hardCount=0,counted=0;
  session.items.forEach((it,i)=>{
    const sets=(results[i]?.sets||[]),did=sets.filter(x=>!x.skipped);if(!did.length)return;
    const e=BYID[it.id],effort=did.some(x=>x.effort==='hard')?'hard':did.every(x=>x.effort==='easy')?'easy':'good';
    counted++;if(effort==='hard')hardCount++;
    if(!it.temp&&!e.gentle)e.pri.forEach(m=>{if(!['core','calves'].includes(m))muscles.add(m)});
    const w=did[did.length-1].weight,kg=e.load&&w!==''&&w!=null&&+w>0?+w:0,inc=e.inc||2;
    if(kg)s.weights[e.id]=kg;
    if(it.temp||it.tired)return;
    // in your own list the exercise never changes, only reps and weight
    const list=it.custom?[e]:allowed(p,it.fam),pos=list.findIndex(x=>x.id===e.id),harder=list[pos+1],easier=list[pos-1];
    const [lo,hi]=e.range,unit=e.mode==='time'?'seconds':'reps',step=e.mode==='time'?5:1;
    const met=did.length>=sets.length&&did.length>=it.sets&&did.every(x=>x.reps>=it.target);
    const short=!did.every(x=>x.reps>=it.target);
    const prior=it.custom?s.ex?.[e.id]:s.fam[it.fam];
    let id=e.id,reps=it.target,good=prior?.good||0,hold=Math.max(0,(prior?.hold||0)-1),why;
    const up=(n)=>{if(reps<hi){const to=Math.min(hi,reps+n);why=`${to-reps} more ${to-reps===1?unit.slice(0,-1):unit} because last time felt ${effort} and you did them all.`;reps=to}
      else if(e.load){reps=lo;
        if(e.id.startsWith('pack'))why='You reached the top. Add a book or bottle to the backpack, with fewer reps.';
        else if(kg){s.weights[e.id]=kg+inc;why=`+${inc} kg because you reached ${hi} reps. Reps restart at ${lo}.`}
        else why='You reached the top. Try a slightly heavier weight, with fewer reps.'}
      else if(harder&&!hold){id=harder.id;reps=harder.range[0];why=`Harder version (${harder.name}) because you reached ${hi} ${unit}.`}
      else why='You are at the top of this exercise. Slow it down to keep it challenging.'};
    if(short){
      const avg=Math.floor(did.reduce((a,x)=>a+x.reps,0)/did.length/step)*step;
      good=0;
      if(it.target<=lo&&kg>inc){s.weights[e.id]=kg-inc;reps=lo;why=`${inc} kg lighter because reps were missed.`}
      else if(it.target<=lo&&easier){id=easier.id;reps=Math.round((easier.range[0]+easier.range[1])/2);why=`Easier version (${easier.name}) because last time was too much.`}
      else{reps=clamp(Math.min(avg,it.target-step),lo,hi);why=`Lower target (${reps} ${unit}) because some ${unit} were missed.`}
    }else if(effort==='hard'){
      good=0;
      if(it.target<=lo&&kg>inc){s.weights[e.id]=kg-inc;why=`${inc} kg lighter because it felt too hard.`;reps=lo}
      else if(it.target<=lo&&easier){id=easier.id;reps=Math.round((easier.range[0]+easier.range[1])/2);why=`Easier version (${easier.name}) because it felt too hard.`}
      else{reps=Math.max(lo,it.target-step*(it.target>lo?1:0));why=reps<it.target?`A little less because it felt hard.`:'Same again because it felt hard.'}
    }else if(!met){why='Same target: finish all your sets first.'}
    else if(effort==='easy'){good=0;up(2*step)}
    else{good++;if(reps<hi)up(step);else if(good>=2){up(step);good=0}else why='Same again once more before moving up.'}
    if(easier&&id===easier.id)hold=8;
    if(it.custom)(s.ex??={})[e.id]={reps,good,hold,why};else s.fam[it.fam]={id,reps,good,hold,why};
    changes.push(`${BYID[id].name}: ${why}`);
  });
  const record={date,focus:session.focus,muscles:[...muscles],hard:counted>0&&hardCount*2>=counted};
  if(counted&&session.focus){
    s.fine=record.hard?0:(s.fine||0)+1;
    if(s.fine>=6&&(s.bonus||0)<15&&targetMinutes(p,s)<60){s.offer=true;s.fine=0;changes.push('Six workouts in a row went well. The Today screen will ask if you want 5 more minutes.')}
  }
  return{state:s,record,changes};
}

export function tiredCheck(history,state,date){
  if(state.easyUntil&&date<=state.easyUntil)return false;
  const since=[state.declinedOn,state.easyUntil].filter(Boolean).sort().pop();
  const h=history.filter(x=>!since||x.date>since).slice(-3);
  return h.length===3&&h.every(x=>x.hard);
}

// ---------- what to show on the home screen ----------
export function today(p,history,date){
  const trained=history.some(h=>h.date===date),planned=p.days.includes(dow(date));
  const monday=addDays(date,-dow(date));
  const thisWeek=history.filter(h=>h.date>=monday&&h.date<=date).length;
  return{trained,planned,thisWeek,target:p.days.length,monday};
}

// the latest planned day (up to 3 days back) that passed without a workout
export function missedDay(p,history,date){
  if(history.some(h=>h.date===date))return null;
  for(let i=1;i<=3;i++){
    const d=addDays(date,-i);
    if((p.since&&d<p.since)||history.some(h=>h.date===d))return null;
    if(p.days.includes(dow(d)))return d;
  }
  return null;
}
