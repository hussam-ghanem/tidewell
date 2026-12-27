// 12-week simulation of example people. Run: node tests/sim.mjs
import * as P from '../src/training/planner.js';
import {BYID,MUSCLES} from '../src/training/data.js';
const base={sex:'',activity:'some',goal:'muscle',experience:'new',place:'home',equipment:['chair','backpack'],injuries:[],health:[],minutes:30,days:[0,2,4],test:{}};
const who=(name,o,sim={})=>({name,p:{...base,age:30,height:175,weight:75,...o},sim:{level:1.6,growth:.09,miss:.1,...sim}});
const PEOPLE=[
 who('A new, no equipment',{equipment:[],age:25},{level:1.4}),
 who('B chair+table+bag',{equipment:['chair','table','backpack'],experience:'some',test:{pushType:'full',pushups:8,squats:18,plank:30}},{level:2.4}),
 who('C 68 yrs, bp, knee',{age:68,injuries:['knee'],health:['bp'],goal:'fitness',days:[1,4],minutes:20,equipment:['chair']},{level:1.1,growth:.05}),
 who('D bad lower back',{injuries:['back'],goal:'fatloss',weight:104,days:[0,1,3,4]},{level:1.5}),
 who('E shoulder+wrist',{injuries:['shoulder','wrist'],experience:'some',equipment:['chair','bands']},{level:2}),
 who('F dumbbells, strong',{equipment:['chair','dumbbells','pullupbar'],experience:'regular',goal:'strength',days:[0,1,3,4],minutes:45,test:{pushType:'full',pushups:30,squats:30,plank:60}},{level:4,growth:.07}),
 who('G 15 minutes only',{minutes:15,goal:'fitness'},{level:1.7,miss:.25}),
 who('H misses a lot + long break',{experience:'some'},{miss:.45,level:2,breakWeeks:[6,7,8]}),
 who('I always tired',{days:[0,2,4]},{level:2,tired:[5,6]}),
 who('J 6 days',{days:[0,1,2,3,4,5],experience:'regular',minutes:30,equipment:['chair','table','backpack','dumbbells']},{level:3}),
 who('K gym beginner',{place:'gym',equipment:[],minutes:60},{level:1.5}),
 who('L gym regular',{place:'gym',equipment:[],experience:'regular',goal:'strength',days:[0,1,3,4],minutes:60},{level:3}),
 who('M home and gym',{place:'both',gymDays:[5],days:[1,3,5],experience:'some',minutes:45,equipment:['chair','table']},{level:2.2}),
 who('N only 2 days in a row',{days:[5,6]},{level:2}),
];
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const issues=[],flag=(n,m)=>issues.push(`${n}: ${m}`);
console.log('person | layout | done/planned | exercises first → last | sets per muscle per week (main = 1, helper = 0.5)');
for(const {name,p,sim} of PEOPLE){
  seed=7+name.length*31;
  let state=P.startState(p),history=[],planned=0,first={},last={},vol={},ability={},strength={},switches={},deloads=0,breakMsg=0,changes=0;
  const start='2027-01-04';
  for(let d=0;d<84;d++){
    const date=P.addDays(start,d),week=Math.floor(d/7)+1;
    if(!p.days.includes(P.dow(date)))continue;planned++;
    if(sim.breakWeeks?.includes(week))continue;
    if(rnd()<sim.miss)continue;
    if(P.tiredCheck(history,state,date)){state.easyUntil=P.addDays(date,6);deloads++}
    const s=P.buildSession(p,state,history,date);
    if(JSON.stringify(s)!==JSON.stringify(P.buildSession(p,state,history,date)))flag(name,'not deterministic');
    if(s.blocked){flag(name,'blocked');break}
    if(s.notes.some(n=>n.includes('restart')))breakMsg++;
    if(s.items.length<(s.focus==='light'?1:3)&&!p.injuries.length)flag(name,`${date} only ${s.items.length} exercises (${s.focus})`);
    if(!s.items.length)flag(name,`${date} empty session`);
    if(s.minutes>P.targetMinutes(p,state)+3)flag(name,`${date} too long ${s.minutes}>${P.targetMinutes(p,state)}`);
    const y=history.at(-1);
    const results=s.items.map(it=>{
      const e=BYID[it.id];
      if(e.avoid.some(a=>p.injuries.includes(a)))flag(name,`injury violation ${it.id}`);
      const own=new Set([...p.equipment,...(s.place==='gym'?['gym']:[])]);
      if(!e.need.every(n=>own.has(n)))flag(name,`equipment violation ${it.id} at ${s.place}`);
      if(it.target<e.range[0]||it.target>e.range[1])flag(name,`${it.id} target ${it.target} out of range`);
      if(!it.temp&&!e.gentle&&y&&P.gap(y.date,date)===1&&e.pri.some(m=>!['core','calves'].includes(m)&&y.muscles.includes(m)))flag(name,`${date} back-to-back ${it.id} (${s.focus}) after ${y.focus}`);
      first[it.fam]??=`${it.id} ${it.target}`;last[it.fam]=`${it.id} ${it.target}${e.load&&it.weight?' @'+it.weight+'kg':''}`;
      if(switches[it.fam]?.at(-1)!==it.id)(switches[it.fam]??=[]).push(it.id);
      e.pri.forEach(m=>vol[m]=(vol[m]||0)+it.sets);e.sec.forEach(m=>vol[m]=(vol[m]||0)+it.sets/2);
      ability[it.fam]??=sim.level;
      const tiredNow=sim.tired?.includes(week);
      const[lo,hi]=e.range,step=e.mode==='time'?5:1;
      let cap=lo+(ability[it.fam]-e.rank+.6)*(hi-lo)*.6,weight='';
      if(e.load&&e.need.includes('gym')){
        strength[it.id]??=20*ability[it.fam];weight=+it.weight||Math.max(2,Math.round(strength[it.id]*.7));
        cap=(strength[it.id]/weight-1)*30; strength[it.id]*=1+sim.growth*.12;
      }else if(e.load)weight=it.weight||(e.need.includes('dumbbells')?8:5);
      cap=Math.max(step,tiredNow?cap*.6:cap);
      const sets=Array.from({length:it.sets},(_,k)=>{const can=Math.floor((cap-k*.5)/step)*step;const reps=Math.max(1,Math.min(it.target,can));
        return{reps,weight,effort:can>=it.target+3*step?'easy':can>=it.target+step?'good':'hard'}});
      ability[it.fam]+=sim.growth*(tiredNow?0:1);
      return{sets};
    });
    const r=P.applyResults(p,state,s,results,date);state=r.state;changes+=r.changes.length;history.push({...r.record,planned:true});
  }
  // coverage of the weekly layout
  const lay=P.weekLayout(p.days);
  const weeks=12,per=MUSCLES.map(m=>`${m.slice(0,4)} ${(vol[m]/weeks||0).toFixed(1)}`).join(', ');
  console.log(`\n${name} | ${lay.map(x=>P.DAY[x.day].slice(0,2)+':'+x.focus).join(' ')} | ${history.length}/${planned}`);
  console.log('  '+Object.keys(first).map(f=>`${f}: ${first[f]} → ${last[f]}`).join('; '));
  console.log('  sets/week: '+per);
  console.log(`  version changes ${changes}, easy weeks ${deloads}, restart notices ${breakMsg}`);
  for(const[f,list]of Object.entries(switches))if(list.length>7)flag(name,`${f} flips a lot (${list.length}): ${list.join('>')}`);
}
console.log(`\nISSUES (${issues.length})`);const count={};issues.forEach(i=>{const k=i.replace(/\d{4}-\d\d-\d\d /,'');count[k]=(count[k]||0)+1});
Object.entries(count).slice(0,40).forEach(([k,n])=>console.log(` ${n}x ${k}`));
