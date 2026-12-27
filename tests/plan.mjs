import assert from 'node:assert/strict';
import * as P from '../src/training/planner.js';
import {BYID} from '../src/training/data.js';
const base={age:30,height:175,weight:74,goal:'muscle',experience:'some',place:'home',equipment:['chair'],injuries:[],health:[],activity:'some',days:[0,2,4],gymDays:[],minutes:30,test:{}};
// own day list: kept exactly, repeats weekly, only reps move
const p={...base,dayPlans:{0:{type:'custom',ids:['sitStand','wallPush','calfRaise']},2:{type:'push'},4:{type:'auto'}}};
let st=P.startState(p),hist=[];
for(let w=0;w<8;w++)for(const [i,d] of [0,2,4].entries()){
  const date=P.addDays('2027-01-04',w*7+d),s=P.buildSession(p,st,hist,date,{index:i});
  assert.ok(s.items.length,'empty session');
  if(d===0)assert.deepEqual(s.items.map(x=>x.id),['sitStand','wallPush','calfRaise']);
  if(d===2)assert.equal(s.focus,'push');
  const r=P.applyResults(p,st,s,s.items.map(it=>({sets:Array.from({length:it.sets},()=>({reps:it.target,effort:'good'}))})),date);
  st=r.state;hist.push({...r.record,date,planned:true});
}
const a=P.buildSession(p,st,hist,'2027-03-01',{index:0});
assert.ok(a.items[0].target>BYID.sitStand.range[0],'custom reps did not progress');
assert.ok(P.targetMinutes(p,st)>30&&P.targetMinutes(p,st)<=60,'minutes did not grow');
// a custom day never includes something the person cannot do
assert.deepEqual(P.buildSession({...p,injuries:['knee'],dayPlans:{0:{type:'custom',ids:['splitSquat','wallPush']}}},st,[],'2027-03-01',{index:0}).items.map(x=>x.id),['wallPush']);
// missed day
const q={...base,since:'2027-01-01'};
assert.equal(P.missedDay(q,[],'2027-01-05'),'2027-01-04');
assert.equal(P.missedDay(q,[{date:'2027-01-04'}],'2027-01-05'),null);
assert.equal(P.missedDay(q,[],'2027-01-01'),null);
console.log('plan checks OK; minutes now',P.targetMinutes(p,st));
