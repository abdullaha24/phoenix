import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const client=fs.readFileSync(new URL('../src/Client.html',import.meta.url),'utf8').replace(/^<script>\s*/,'').replace(/\s*<\/script>\s*$/,'');
function harness(saved){
 const disk=new Map(saved?[['phoenix:sync:v3',JSON.stringify(saved)]]:[]),timers=[],events={},calls=[],node={dataset:{}};
 const c=vm.createContext({console,structuredClone,crypto:{randomUUID:()=> 'phone'},navigator:{onLine:true},setTimeout:(f,ms)=>{timers.push({f,ms});return timers.length;},clearTimeout:()=>{},clearInterval:()=>{},window:{addEventListener:(n,f)=>events[n]=f},document:{visibilityState:'visible',addEventListener:(n,f)=>events[n]=f,getElementById:()=>node,querySelectorAll:()=>[]},localStorage:{getItem:k=>disk.get(k)||null,setItem:(k,v)=>disk.set(k,v),removeItem:k=>disk.delete(k)}});
 vm.runInContext(client,c);vm.runInContext(`App.data={revision:1,activeSession:{id:'s',entityVersion:1}};renderAll=()=>{};navigate=()=>{};toast=()=>{};applyPatches=()=>{};`,c);
 c.calls=calls;c.disk=disk;c.events=events;c.timers=timers;
 c.server=async(method,payload)=>{calls.push({method,payload});if(method==='applyMutations')return{revision:2,ackedOpIds:payload.operations.map(x=>x.opId),results:payload.operations.map(x=>({opId:x.opId,entityVersion:2})),patches:[]};if(method==='completeSession')return{revision:3,status:'complete'};return{revision:3,activeSession:null};};
 vm.runInContext('Server.call=(m,p)=>server(m,p)',c);return c;
}
function state(c){return vm.runInContext('App.sync',c);}
function sync(c){return vm.runInContext('Sync',c);}
const op={opId:'draft-1',type:'ACTIVE_DRAFT_CHECKPOINT',entityType:'session',entityId:'s',baseVersion:1,payload:{draft:{sessionId:'s',exercises:[]}}};
test('offline logging keeps its exact operation locally and resumes on connection',async()=>{
 const c=harness({clientId:'phone',queue:[op]});sync(c).init();c.navigator.onLine=false;await sync(c).flush();assert.equal(c.calls.length,0);assert.equal(state(c).state,'retry');assert.equal(JSON.parse(c.disk.get('phoenix:sync:v3')).queue[0].opId,op.opId);
 c.navigator.onLine=true;await sync(c).flush();assert.equal(state(c).queue.length,0);assert.equal(state(c).state,'saved');assert.equal(c.calls[0].payload.operations[0].opId,op.opId);
});
test('lost response retries the same operation id without dropping the draft',async()=>{
 const c=harness({clientId:'phone',queue:[op]});sync(c).init();let first=true;const original=c.server;c.server=async(m,p)=>{if(first){first=false;throw Error('Network connection lost');}return original(m,p);};await sync(c).flush();assert.equal(state(c).queue.length,1);assert.equal(state(c).state,'retry');assert.ok(c.timers.some(t=>t.ms>=2000));await sync(c).flush();assert.equal(c.calls[0].payload.operations[0].opId,'draft-1');assert.equal(state(c).queue.length,0);
});
test('new logging during an in-flight save is queued with the acknowledged version',async()=>{
 const c=harness({clientId:'phone',queue:[op]});sync(c).init();let resolve;const original=c.server;c.server=(m,p)=>m==='applyMutations'?new Promise(r=>resolve=r):original(m,p);const pending=sync(c).flush();sync(c).enqueue('ACTIVE_DRAFT_CHECKPOINT','session','s',1,{draft:{new:true}});resolve({revision:2,ackedOpIds:['draft-1'],results:[{opId:'draft-1',entityVersion:2}]});await pending;assert.equal(state(c).queue.length,1);assert.equal(state(c).queue[0].baseVersion,2);assert.equal(state(c).queue[0].payload.draft.new,true);
});
test('saved Finish survives a browser restart, waits for drafts, and finalizes exactly once',async()=>{
 const finish={method:'completeSession',payload:{sessionId:'s',status:'complete',idempotencyKey:'finish-1',exercises:[]}};const c=harness({clientId:'phone',queue:[op],finish});sync(c).init();await sync(c).flush();assert.deepEqual(c.calls.map(x=>x.method),['applyMutations','completeSession','bootstrapApp']);assert.equal(c.calls[1].payload.idempotencyKey,'finish-1');assert.equal(state(c).finish,null);assert.equal(JSON.parse(c.disk.get('phoenix:sync:v3')).finish,null);await sync(c).flush();assert.equal(c.calls.filter(x=>x.method==='completeSession').length,1);
});
test('failed view refresh cannot change a confirmed workout save into save failure',async()=>{
 const c=harness({clientId:'phone',queue:[],finish:{method:'completeSession',payload:{sessionId:'s',idempotencyKey:'finish'}}});sync(c).init();const original=c.server;c.server=(m,p)=>m==='bootstrapApp'?Promise.reject(Error('Offline')):original(m,p);await sync(c).flush();assert.equal(state(c).state,'saved');assert.equal(state(c).finish,null);
});
test('a server conflict keeps the queue and halts automatic retries',async()=>{
 const c=harness({clientId:'phone',queue:[op]});sync(c).init();c.server=async()=>({conflicts:[{opId:'draft-1'}]});await sync(c).flush();assert.equal(state(c).state,'conflict');assert.equal(state(c).queue.length,1);assert.equal(c.timers.length,0);
});
function domain(){const c=vm.createContext({console,Utilities:{getUuid:()=> 'id'}});for(const file of ['Config.gs','Domain.gs','Setup.gs','Storage.gs','App.gs'])vm.runInContext(fs.readFileSync(new URL('../src/'+file,import.meta.url),'utf8'),c);return c;}
test('selected volume survives resets and optional RIR does not prevent earned progression',()=>{
 const c=domain(),template=c.seedTemplates_()[0],item=JSON.parse(template.itemsJson)[0],ex=c.seedExercises_().find(e=>e.id===item.exerciseId),st=c.defaultExerciseState_(ex,item),key=c.progressionStateKey_(ex.id,item.role,item.policy);const p=c.managedPrescription_(template,item,ex,{[key]:st},0,{introStage:2,exposureCounts:{[key]:2}});assert.equal(p.sets.length,3);p.sets.forEach(s=>Object.assign(s,{status:'complete',actualReps:5,rir:''}));const next=c.progressExerciseState_(st,ex,p,{});assert.equal(next.workingWeight,st.workingWeight+5);assert.equal(next.phase,'build');
});
test('curl volume counts logged exposures even when load progression is held',()=>{
 const c=domain(),template=c.seedTemplates_()[0],item=JSON.parse(template.itemsJson).find(x=>x.exerciseId==='seated-leg-curl'),ex=c.seedExercises_().find(e=>e.id===item.exerciseId),st=c.defaultExerciseState_(ex,item),key=c.progressionStateKey_(ex.id,item.role,item.policy);assert.equal(c.managedPrescription_(template,item,ex,{[key]:st},0,{introStage:2,exposureCounts:{[key]:3}}).sets.length,3);assert.equal(c.managedPrescription_(template,item,ex,{[key]:st},0,{introStage:2,exposureCounts:{[key]:6}}).sets.length,3);
});
test('obsolete checkpoint is acknowledged without altering a completed workout or blocking another operation',()=>{
 const c=domain(),closed={id:'old',status:'complete',entityVersion:5,draftJson:'keep'},tables={Sessions:[closed]},touches=[];c.contextRecords_=(_,n)=>tables[n]||[];const r=c.applyMutationOperation_({}, {type:'ACTIVE_DRAFT_CHECKPOINT',entityId:'old',baseVersion:1,payload:{draft:{overwrite:true}}},(...x)=>touches.push(x),()=>{throw Error('must not version-conflict obsolete draft');},[]);assert.equal(r.obsolete,true);assert.equal(r.changed,false);assert.equal(closed.draftJson,'keep');assert.equal(touches.length,0);
});
test('volume exposures count each logged exercise once and exclude incomplete and deleted sessions',()=>{
 const c=domain(),exercise={exerciseId:'bench',role:'primary',policy:'strength-linear',sets:[{status:'complete',actualReps:5,rir:''}]},row={status:'complete',draftJson:JSON.stringify({exercises:[exercise,exercise]})},key=c.progressionStateKey_('bench','primary','strength-linear');const counts=c.completedExerciseExposures_([row,{...row,status:'incomplete'},{...row,deletedAt:'gone'},{...row,draftJson:JSON.stringify({exercises:[{...exercise,sets:[{status:'pending',actualReps:''}]}]})}]);assert.equal(counts[key],1);
});
test('programme volume finishes its six-workout ramp even when a load reset cleared lastSessionId',()=>{
 const c=domain(),template=c.seedTemplates_()[0],item=JSON.parse(template.itemsJson)[0],ex=c.seedExercises_().find(e=>e.id===item.exerciseId),st=c.defaultExerciseState_(ex,item),key=c.progressionStateKey_(ex.id,item.role,item.policy);const p=c.managedPrescription_(template,item,ex,{[key]:st},0,{introStage:2,programExercises:c.originalProgramExerciseKeys_(),exposureCounts:{[key]:1}});assert.equal(p.sets.length,3);assert.equal(p.sets[0].plannedWeight,st.workingWeight);assert.equal(st.phase,'build');
});
test('finalized SetLogs, rather than stale draft values, determine volume exposures',()=>{
 const c=domain(),session={id:'s',status:'complete',draftJson:JSON.stringify({exercises:[]})},logs=[{sessionId:'s',exerciseId:'bench',role:'primary',policy:'strength-linear',status:'complete',actualReps:5,actualValue:5},{sessionId:'s',exerciseId:'bench',role:'primary',policy:'strength-linear',status:'complete',actualReps:5,actualValue:5}],key=c.progressionStateKey_('bench','primary','strength-linear');assert.equal(c.completedExerciseExposures_([session],logs)[key],1);
});
