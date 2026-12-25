// The streamlined workout: set rows, Too hard, the self-starting timer, one Finish, setup in Plan.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=name=>fs.readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
const plain=value=>JSON.parse(JSON.stringify(value));
function client(){
 const disk=new Map(),c=vm.createContext({console,structuredClone,Date,Math,Number,String,Boolean,Array,Object,JSON,Map,Set,crypto:{randomUUID:()=>'id'},navigator:{onLine:true},setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},document:{addEventListener(){},getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[]},localStorage:{getItem:k=>disk.get(k)||null,setItem:(k,v)=>disk.set(k,v),removeItem:k=>disk.delete(k)}});
 vm.runInContext(read('Client.html').replace(/^<script>/,'').replace(/<\/script>\s*$/,''),c);
 const set=(weight,reps,extra)=>({plannedWeight:weight,plannedReps:reps,plannedValue:reps,actualWeight:weight,actualReps:'',actualValue:'',rir:'',status:'pending',attemptStatus:'unlogged',...extra});
 c.fixture={sessionId:'s',kind:'strength',postCardio:{confirmed:false},exercises:[
  {sessionExerciseId:'bench-1',exerciseId:'bench',name:'Bench press',role:'primary',policy:'strength-linear',measureUnit:'reps',weightConvention:'barbell-total',restSeconds:210,sets:[set(20,5),set(20,5),set(20,5)]},
  {sessionExerciseId:'plank-1',exerciseId:'plank',name:'Side plank',role:'accessory',policy:'timed',measureUnit:'seconds',weightConvention:'bodyweight',restSeconds:60,sets:[set(0,30),set(0,30)]}]};
 vm.runInContext(`App.workout=fixture;App.data={revision:1,exercises:[{id:'bench',name:'Bench press',increment:5,weightConvention:'barbell-total',states:[{stateKey:'bench|primary|strength-linear',workingWeight:20}]},{id:'plank',name:'Side plank',weightConvention:'bodyweight',measureUnit:'seconds'}],activeSession:{id:'s',kind:'strength',templateName:'Day A',prescription:[],entityVersion:1},nextSession:{name:'Day A',kind:'strength',items:[]},workouts:[],rotation:[]};renderWorkout=()=>{};`,c);
 c.disk=disk;c.app=vm.runInContext('App',c);c.html=[];c.openSheet=html=>c.html.push(html);return c;
}
function server(){const c=vm.createContext({console,Date,JSON,Math,Number,String,Boolean,Array,Object,Error,Utilities:{getUuid:()=>'id'}});for(const f of ['Config.gs','Domain.gs','Setup.gs','Storage.gs','App.gs'])vm.runInContext(read(f),c);return c;}

test('one rep short is minus, then Log; undo keeps the number',()=>{
 const c=client(),[bench]=c.fixture.exercises;
 c.toggleSet(0,0);assert.equal(bench.sets[0].actualReps,5);assert.equal(bench.sets[0].targetStatus,'met');
 c.stepReps(0,1,-1);assert.equal(bench.sets[1].attemptStatus,'unlogged','stepping does not log');assert.equal(bench.sets[1].actualReps,'','an unlogged set has no result');
 c.toggleSet(0,1);assert.equal(bench.sets[1].actualValue,4);assert.equal(bench.sets[1].actualReps,4);assert.equal(bench.sets[1].targetStatus,'below');
 assert.match(c.attemptMarkup(bench,bench.sets[1],1),/class="set-row logged below"[\s\S]*20 kg × 4/);assert.match(c.attemptMarkup(bench,bench.sets[0],0),/class="set-row logged met"/);
 c.toggleSet(0,1);assert.equal(bench.sets[1].status,'pending');assert.equal(bench.sets[1].actualReps,'');assert.match(c.attemptMarkup(bench,bench.sets[1],1),/data-reps type="number"[^>]*value="4"/);
 for(let i=0;i<9;i++)c.stepReps(0,2,-1);assert.equal(c.shownReps(bench.sets[2]),0,'never below zero');
 for(let i=0;i<8;i++)c.stepReps(0,2,1);assert.equal(c.shownReps(bench.sets[2]),8,'above the target is allowed');
});
test('a new weight steps by the exercise step and carries on to later sets that are not logged',()=>{
 const c=client(),[bench,plank]=c.fixture.exercises;c.toggleSet(0,0);
 c.stepWeight(0,1,1);assert.deepEqual(bench.sets.map(c.shownWeight),[20,25,25]);assert.equal(bench.sets[1].plannedWeight,20,'the target stays history');
 c.toggleSet(0,2);c.stepWeight(0,1,-1);assert.deepEqual(bench.sets.map(c.shownWeight),[20,20,25],'logged sets never change');
 c.toggleWeightEditor(0,1);assert.match(c.attemptMarkup(bench,bench.sets[1],1),/data-weight-step="1"/);assert.equal(JSON.parse(c.disk.get('phoenix:draft:s')).openWeight,'bench-1:1','survives a redraw and a reload');
 const row=c.attemptMarkup(plank,plank.sets[0],0);assert.doesNotMatch(row,/kg|data-weight/);assert.match(row,/data-reps-step="-5"/);
});
test('typing replaces the number, ignores nonsense, and does not redraw under a tap on Log',()=>{
 const c=client(),[bench]=c.fixture.exercises;let redraws=0;c.renderWorkout=()=>redraws++;const input=(kind,value)=>({value,matches:s=>s===kind});
 c.typeSetValue(0,0,input('[data-reps]','3'));c.typeSetValue(0,0,input('[data-reps]',''));c.typeSetValue(0,0,input('[data-reps]','-2'));assert.equal(c.shownReps(bench.sets[0]),3);
 c.typeSetValue(0,0,input('[data-weight]','22.5'));assert.deepEqual(bench.sets.map(c.shownWeight),[22.5,22.5,22.5]);assert.equal(redraws,0);
 c.toggleSet(0,0);assert.equal(bench.sets[0].actualWeight,22.5);assert.equal(bench.sets[0].actualReps,3);
});
test('the card is a name, one line, the sets and Too hard',()=>{
 const c=client(),[bench,plank]=c.fixture.exercises;bench.reason={code:'BUILD_REPS',message:'Keep the weight.'};
 assert.equal(c.doseLine(bench),'3 × 5 · 20 kg · rest 3:30');assert.equal(c.doseLine(plank),'2 × 30 sec · rest 1:00');
 const card=c.exerciseMarkup(bench,0);assert.doesNotMatch(card,/primary<|Planned|Why|Keep the weight|reps left/i);assert.match(card,/Too hard, keep 20 kg next time/);assert.doesNotMatch(card,/data-too-hard checked/);
 bench.holdProgression=true;assert.match(c.exerciseMarkup(bench,0),/data-too-hard checked/);assert.match(c.exerciseMarkup(plank,1),/Too hard, keep the same target next time/);
 c.stepWeight(0,0,-1);assert.match(c.exerciseMarkup(bench,0),/Too hard, keep 20 kg next time/,'it keeps the plan, not a lighter weight used today');
 bench.safetyHold=true;assert.match(c.exerciseMarkup(bench,0),/Paused after pain/);
 c.document.querySelector=()=>({});c.openExerciseMenu(0);assert.deepEqual([...c.html.at(-1).matchAll(/data-action="(\w+)"/g)].map(m=>m[1]),['replace','adjust','pain']);
});
test('a change of targets from the server keeps his Too hard',()=>{
 const c=client(),[bench]=c.fixture.exercises;bench.holdProgression=true;const session={id:'s',draftVersion:2,prescription:[{...plain(bench),holdProgression:false}]};c.applyActiveTargetPatch({session,changed:['bench-1']});assert.equal(c.app.workout.exercises[0].holdProgression,true);
});
test('logging starts the rest of that exercise, undo does not, and it waits as Rest complete',()=>{
 const c=client(),timer=c.app.timer;c.toggleSet(1,0);assert.equal(timer.state,'running');assert.equal(timer.remaining,60);assert.equal(timer.label,'Side plank');assert.equal(JSON.parse(c.disk.get('phoenix:timer:s')).state,'running','survives a reload');
 c.toggleTimer();assert.equal(timer.state,'paused');c.toggleSet(1,0);assert.equal(timer.state,'paused','undo leaves the timer alone');c.toggleTimer();assert.equal(timer.state,'running');
 c.toggleSet(0,0);assert.equal(timer.remaining,210);timer.deadline=Date.now()-1;c.tickTimer();assert.equal(timer.state,'complete');c.selectTimerExercise(1);assert.match(c.timerMarkup(),/Rest complete/);
 assert.deepEqual([...c.timerMarkup().matchAll(/<button id="([\w-]+)"/g)].map(m=>m[1]),['timer-toggle','timer-minus','timer-plus']);
 c.adjustTimer(15);assert.equal(timer.state,'running');assert.equal(timer.remaining,15);
});
test('finishing with no signal: summary at once, one queued save, and Today cannot discard it',()=>{
 const c=client();c.navigator.onLine=false;c.navigate=view=>{c.view=view;};const nodes={toast:{classList:{toggle(){},add(){}}},'summary-status':{},'today-content':{classList:{remove(){}}},'today-action':{}};c.document.getElementById=id=>nodes[id]||null;c.toggleSet(0,0);c.document.querySelector=()=>({});
 c.fixture.postCardio={confirmed:true,activity:'Cycle',durationMinutes:10,effort:'easy'};c.finishStrength('complete');
 const finish=c.app.sync.finish;assert.equal(finish.method,'completeSession');assert.equal(finish.payload.status,'complete');assert.equal(finish.payload.earlyFinishConfirmed,true);assert.equal(finish.payload.postCardio.durationMinutes,10);assert.equal(finish.payload.exercises.length,2);
 assert.match(c.html.at(-1),/1 of 5 sets logged/);assert.match(c.html.at(-1),/20 kg × 5 · 2 not logged/);assert.match(c.html.at(-1),/>Done</);assert.match(nodes['summary-status'].textContent,/Saved on this device/);assert.equal(c.view,'today');
 assert.match(nodes['today-content'].innerHTML,/Finished/);assert.doesNotMatch(nodes['today-content'].innerHTML,/Discard|Resume/);
});
test('nothing logged asks to skip the day, and cardio needs an activity',()=>{
 const c=client();c.document.getElementById=()=>({});c.openFinish();assert.match(c.html.at(-1),/Nothing logged\. Skip Day A\?/);assert.match(c.html.at(-1),/Skip this day/);
 assert.equal(c.cardioError({activity:'',durationMinutes:0}),'');assert.match(c.cardioError({activity:'',durationMinutes:10}),/Choose the cardio activity/);assert.match(c.cardioError({activity:'Walk',durationMinutes:400}),/from 1 to 300/);
});
test('the summary words come from the outcome',()=>{
 const c=client(),bench={measureUnit:'reps',weightConvention:'barbell-total'},say=(from,to,ex=bench,paused)=>c.outcomeText({from:{weight:from[0],reps:from[1]},to:{weight:to[0],reps:to[1]},paused},ex);
 assert.equal(say([20,[5,5]],[25,[5,5]]),'20 → 25 kg');assert.equal(say([10,[8,8]],[10,[9,9]]),'8 → 9 reps');assert.equal(say([10,[12,12]],[12.5,[8,8]]),'10 → 12.5 kg, 8 reps');assert.equal(say([10,[8,8]],[10,[8,8]]),'same');assert.equal(say([0,[8]],[0,[8]],bench,true),'paused after pain');
});
test('session view shows one line per exercise',()=>{
 const c=client(),done=(weight,reps,extra)=>({exerciseId:'bench',exerciseName:'Bench press',orderIndex:0,status:'complete',actualWeight:weight,actualReps:reps,actualValue:reps,measureUnit:'reps',...extra});
 assert.equal(c.setsLine([done(20,5),done(20,5),done(20,4)],done(0,0)),'20 kg × 5, 5, 4');assert.equal(c.setsLine([done(20,5),done(17.5,6),done(20,'')],done(0,0)),'20 kg × 5 · 17.5 kg × 6 · 1 not logged');assert.equal(c.sessionExercises([done(20,5),done(20,5),done(5,10,{orderIndex:1,exerciseId:'curl'})]).length,2);
});
test('correcting an old result keeps the reps left it was saved with',()=>{
 const c=client();assert.equal(c.correctionValues({status:'complete',rir:1},'20','6').rir,1);assert.equal(c.correctionValues({status:'complete',rir:''},'20','6').rir,'');
 c.document.getElementById=()=>({});c.document.querySelector=()=>({});c.editSession({templateName:'Day A',sets:[{exerciseName:'Bench press',setIndex:1,rir:1,measureUnit:'reps',actualWeight:20,actualReps:5}]});assert.doesNotMatch(c.html.at(-1),/reps left/i);
});
test('Plan can put a weight back to where the plan started, which used to need Settings',()=>{
 const c=client(),old={slotId:'a',exerciseId:'bench',role:'primary',policy:'strength-linear',startWeight:20},node=start=>({dataset:{slotId:'a'},querySelector:q=>q==='[data-start]'?{value:start,dataset:{loadBaseline:'40'}}:{value:{exercise:'bench',role:'primary',policy:'strength-linear'}[q.slice(6,-1)]||'3'}});
 assert.deepEqual(plain(c.resetWeights({id:'w',items:[old]},[node('20')])),[{workoutId:'w',slotId:'a',weight:20}]);assert.deepEqual(plain(c.resetWeights({id:'w',items:[old]},[node('40')])),[]);assert.deepEqual(plain(c.resetWeights({id:'w',items:[old]},[node('45')])),[],'other weights go with the workout itself');
});
test('Settings holds equipment and paused exercises only; Plan is the one place to edit',()=>{
 const c=client(),root={};c.document.getElementById=()=>root;const item={slotId:'a',exerciseId:'bench',role:'primary',policy:'strength-linear'},w={id:'w',kind:'strength',items:[item]};c.app.data.workouts=[w,{...w,id:'w2'}];c.renderSettings();assert.match(root.innerHTML,/Gym equipment/);assert.match(root.innerHTML,/Nothing is paused/);assert.doesNotMatch(root.innerHTML,/Manage workout|Swap|library<\/button>|Appearance|<select/);
 c.app.data.exercises[0].states[0].safetyHold=true;c.renderSettings();assert.equal(root.innerHTML.match(/data-restart>/g).length,1,'one row, however many days use it');assert.match(root.innerHTML,/only when it no longer hurts/);
 const slot=c.slotMarkup({...item,sets:3,repMin:5,repMax:5,restSeconds:210,startWeight:20},0),[front,folded]=slot.split('<details');assert.match(front,/data-sets[\s\S]*data-min[\s\S]*data-max[\s\S]*data-start/);assert.match(front,/Paused after pain/);assert.doesNotMatch(front,/data-role|data-rest\b|data-policy/);assert.match(folded,/data-role[\s\S]*data-rest[\s\S]*data-policy[\s\S]*Restore recommended/);
});
test('delete and restore in Progress call the server',async()=>{
 const c=client(),calls=[];c.refresh=async()=>{};c.toast=()=>{};vm.runInContext('Server.call=async(m,p)=>record(m,p)',Object.assign(c,{record:(m,p)=>calls.push([m,p.sessionId])}));await c.deleteSession('x');await c.restoreSession('x');assert.deepEqual(calls,[['softDeleteSession','x'],['restoreSession','x']]);
});
test('no jargon on the screens',()=>{
 const c=client(),words=['barbell-total','dumbbell-each','stack-total','added-load'].map(c.weightConventionLabel).join('|');assert.equal(words,'kg, bar + plates|kg, each hand|kg, stack|kg, added weight');
 const text=read('Client.html').replace(/\$\{[^{}]*\}/g,'').match(/>[^<>`$]*[a-z][^<>`$]*</gi).join('\n');for(const word of ['exposure','prescription','discomfort','symptom-modified','reps left','working load'])assert.doesNotMatch(text,new RegExp(word,'i'));
 assert.doesNotMatch(text,/Build your rotation|Work that compounds|Quick setup/);
});
test('outcomes sent back after a workout are the next targets the plan really gives',()=>{
 const c=server(),template=c.seedTemplates_()[0],items=JSON.parse(template.itemsJson),exercises=c.seedExercises_(),byId=Object.fromEntries(exercises.map(ex=>[ex.id,ex]));let states=items.map(item=>c.defaultExerciseState_(byId[item.exerciseId],item));
 c.allExercises_=()=>exercises;c.states_=()=>states;c.replaceRecords_=(_,rows)=>{states=rows;};const plan=()=>c.buildPrescription_({id:template.id,items},byId,Object.fromEntries(states.map(s=>[s.stateKey,s])),{});
 const today=plan().map((ex,i)=>({...ex,sessionExerciseId:'e'+i}));today.forEach((ex,i)=>ex.sets.forEach(s=>Object.assign(s,{status:'complete',actualReps:s.plannedReps-(i===3?1:0),actualValue:s.plannedReps-(i===3?1:0)})));today[2].holdProgression=true;today[1].symptomResponse={during:7};
 const outcomes=c.updateStatesFromResult_({sessionId:'s',exercises:today},'now'),next=plan();assert.equal(outcomes.length,today.length);
 outcomes.forEach((o,i)=>{assert.equal(o.id,'e'+i);assert.equal(o.from.weight,today[i].sets[0].plannedWeight);assert.deepEqual(plain(o.to),{weight:next[i].sets[0].plannedWeight,reps:plain(next[i].sets.map(s=>s.plannedReps))});});
 assert.equal(outcomes[0].to.weight,outcomes[0].from.weight+5);assert.equal(outcomes[1].paused,true);assert.deepEqual(plain(outcomes[2].to),plain(outcomes[2].from),'Too hard keeps weight and reps');assert.deepEqual(plain(outcomes[3].to),plain(outcomes[3].from),'a miss repeats');
});
