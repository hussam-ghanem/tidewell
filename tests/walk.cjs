// Walks through the merged app at phone size. Needs: npx vite preview --port 4173
const {chromium}=require('playwright');
const out=process.env.SHOTS||'/tmp';
(async()=>{
  const b=await chromium.launch(),pg=await b.newPage({viewport:{width:393,height:873},serviceWorkers:'block'});
  const errors=[];pg.on('pageerror',e=>errors.push(e.message));pg.on('console',m=>m.type()==='error'&&errors.push(m.text()));
  let n=0;const shot=async name=>{await pg.waitForTimeout(500);await pg.screenshot({path:`${out}/${String(++n).padStart(2,'0')}-${name}.png`})};
  const tap=async t=>{await pg.getByRole('button',{name:t,exact:typeof t==='string'}).first().click();await pg.waitForTimeout(280)};
  const state=()=>pg.evaluate(()=>JSON.parse(localStorage.getItem('tidewell_wellness_snapshot_v2')));
  const ok=(c,m)=>console.log(c?'ok  ':'FAIL',m);
  await pg.addInitScript(()=>{if(!localStorage.getItem('tidewell_wellness_snapshot_v2'))localStorage.setItem('tidewell_wellness_snapshot_v2',JSON.stringify({profile:{onboardingComplete:true,sex:'male',femaleModifier:'none',weight:74,weightUnit:'kg',volumeUnit:'ml',wakeTime:'07:00',bedTime:'23:15',baselineActivity:'moderate',autoLinkWorkoutSweat:true,autoWeatherEnabled:false,fallbackClimate:'moderate',preSleepCutoffMin:60}}))});
  await pg.goto('http://localhost:4173/?tab=workouts');
  await shot('welcome');await tap(/Start/);await shot('safety');await tap('Next');
  const num=pg.locator('input[type=number]');await num.nth(0).fill('30');await num.nth(1).fill('175');await shot('about');await tap('Next');
  await tap('Build muscle');await tap('Next');await tap('Sturdy chair');await tap('Next');
  for(const d of ['Tue','Thu','Sat','Sun']){} await shot('days');await tap('Next');await tap('Next');await shot('reminder');await tap('Make my plan');
  let s=await state();ok(s.training?.profile.age===30,'plan saved');ok(s.reminders.workoutReminderEnabled,'reminder on');
  await shot('today');
  if(await pg.getByRole('button',{name:'Train anyway'}).count())await tap('Train anyway');
  await shot('today-plan');
  await tap('Start workout');await shot('warmup');await tap('Skip all');await shot('set');
  for(let k=0;k<60;k++){
    if(await pg.getByRole('button',{name:'Done ✓'}).count())await tap('Done ✓');
    else if(await pg.getByRole('button',{name:'Skip rest'}).count()){if(k<3)await shot('rest');await tap('Skip rest')}
    else if(await pg.getByRole('button',{name:/^Good/}).count()){await shot('effort');await tap(/^Good/)}
    else break;
  }
  if(await pg.getByRole('button',{name:'Skip all'}).count())await tap('Skip all');
  await shot('summary');await tap('Save workout');await shot('saved');await tap('Close');
  s=await state();ok(s.workouts.length===1&&s.workouts[0].items.length>2,'workout saved with sets');ok(!s.training.draft,'draft cleared');ok(s.workouts[0].sweatBoostMl>0,'water boost set');
  await shot('done');
  await tap('Change my answers').catch(()=>{});
  await pg.getByRole('tab',{name:'My week'}).click();await shot('week');
  await tap('Change my answers');await tap('Where I train, equipment, gym');await shot('edit-place');await tap('At the gym');await tap('Save');
  s=await state();ok(s.training.profile.place==='gym'&&s.training.profile.age===30,'gym added without repeating questions');await shot('week-gym');
  await pg.locator('button:has-text("Monday")').click();await tap('My own');await shot('own-day');await tap('Done');
  s=await state();ok(s.training.profile.dayPlans['0'].type==='custom'&&s.training.profile.dayPlans['0'].ids.length>2,'own day saved');
  await pg.getByRole('tab',{name:'Exercises'}).click();await shot('exercises');await tap(/^Add /);await tap(/Start 1 exercise/);
  await tap('Done ✓');ok(await pg.getByRole('button',{name:'Skip rest'}).count()===1,'free workout runs');await tap('Pause or stop');await tap('Pause, I’ll come back');
  await pg.reload();await pg.getByRole('navigation',{name:'Mobile Navigation'}).getByRole('button',{name:'Workout'}).click();ok(await pg.getByRole('button',{name:'Resume'}).count()===1,'resume after reload');await tap('Discard it');
  await pg.getByRole('tab',{name:'History'}).click();await shot('history');await pg.getByRole('button',{name:/^Edit /}).first().click();await shot('edit-sets');
  await pg.keyboard.press('Escape');await pg.reload();
  await pg.getByRole('navigation',{name:'Mobile Navigation'}).getByRole('button',{name:'Stats'}).click();
  await pg.getByText('Personal bests').scrollIntoViewIfNeeded();await shot('stats');
  await pg.getByRole('navigation',{name:'Mobile Navigation'}).getByRole('button',{name:'Home'}).click();await shot('home');
  console.log('errors:',errors);await b.close();
})();
