import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');

test('preview mock exposes the v3 mutation envelope and all required operation types', () => {
  const source = fs.readFileSync(path.join(root, '../tools/preview-server.mjs'), 'utf8');
  assert.match(source, /applyMutations:\s*payload\s*=>/);
  assert.match(source, /return \{revision,ackedOpIds,results,conflicts:\[\],patches:/);
  for (const type of [
    'STARTING_WEIGHT_SET',
    'WORKOUT_CREATE',
    'WORKOUT_UPDATE',
    'WORKOUT_DUPLICATE',
    'WORKOUT_ARCHIVE',
    'ROTATION_REPLACE',
    'EXERCISE_CREATE',
    'EXERCISE_UPDATE',
    'EXERCISE_ARCHIVE',
    'ACTIVE_DRAFT_CHECKPOINT'
  ]) {
    assert.ok(source.includes(`type==='${type}'`), `preview mock is missing ${type}`);
  }
});

test('preview mock retains legacy endpoints during the v3 client transition', () => {
  const source = fs.readFileSync(path.join(root, '../tools/preview-server.mjs'), 'utf8');
  for (const endpoint of ['bootstrapApp', 'startSession', 'completeSession', 'completeCardio']) {
    assert.match(source, new RegExp(`${endpoint}:`));
  }
});

function previewApi(storage = new Map()) {
  const source = fs.readFileSync(path.join(root, '../tools/preview-server.mjs'), 'utf8');
  const start = source.indexOf('window.__PHOENIX_MOCK__');
  const end = source.lastIndexOf('})();') + '})();'.length;
  assert.ok(start >= 0 && end > start, 'preview mock source could not be extracted');
  const localStorage = { getItem: key => storage.has(key) ? storage.get(key) : null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) };
  const context = vm.createContext({ window: { localStorage }, Map, Date, Number, String, Array, Object, JSON, Error, structuredClone });
  for(const file of ['Config.gs','Domain.gs','Setup.gs','Storage.gs','App.gs'])vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),context,{filename:file});
  vm.runInContext(source.slice(start, end), context, { filename: 'preview-mock.js' });
  return context.window.__PHOENIX_MOCK__;
}

test('starting weight is canonical across reload, quick setup, editor and the next prescription', () => {
  const storage = new Map();
  let api = previewApi(storage);
  const existing = api.startSession().session;
  assert.equal(existing.prescription[0].sets[0].plannedWeight, 20);
  assert.equal(existing.prescription[0].restSeconds, 210, 'Strength lift uses its workout-slot rest');

  const result = api.applyMutations({ operations: [{
    opId: 'set-bench-30', type: 'STARTING_WEIGHT_SET', entityType: 'workout', entityId: 'recomp-a', baseVersion: 1,
    payload: { workoutId: 'recomp-a', slotId: 'recomp-a-1', weight: 30 }
  }] });
  assert.equal(result.patches[0].type, 'startingWeight');
  assert.equal(result.patches[0].weight, 30);

  api = previewApi(storage);
  const reloaded = api.bootstrapApp();
  const workout = reloaded.workouts.find(row => row.id === 'recomp-a');
  const bench = reloaded.exercises.find(row => row.id === 'bench-press');
  assert.equal(workout.items[0].startWeight, 30, 'workout editor source');
  assert.equal(bench.state.workingWeight, 30, 'quick setup source');
  assert.equal(reloaded.activeSession.prescription[0].sets[0].plannedWeight, 30, 'remaining active sets use the new weight immediately');

  api.discardSession();
  const next = api.startSession().session;
  assert.equal(next.prescription[0].exerciseId, 'bench-press', 'preview prescription keeps stable exercise identity');
  assert.equal(next.prescription[0].sets[0].plannedWeight, 30, 'new session uses canonical progression state');
});

test('twelve completed preview sessions use selected volume and progress load from the first workout',()=>{
  const storage=new Map();let api=previewApi(storage);
  for(let index=0;index<12;index++){
    const session=api.startSession().session;
    assert.equal(session.templateId,['recomp-a','recomp-b','recomp-c'][index%3]);
    if(index===0)assert.equal(session.prescription[0].sets.length,3);
    if(index===6){assert.equal(session.prescription[0].sets.length,3);assert.equal(session.prescription[0].sets[0].plannedWeight,30);}
    if(index===9){assert.equal(session.prescription[0].sets[0].plannedReps,5);assert.equal(session.prescription[0].sets[0].plannedWeight,35);}
    session.prescription.forEach(ex=>ex.sets.forEach(s=>Object.assign(s,{actualReps:s.plannedReps,actualValue:s.plannedValue,actualWeight:s.plannedWeight,rir:3,status:'complete'})));
    api.completeSession({status:'complete',exercises:session.prescription});
    api=previewApi(storage);
  }
  const next=api.startSession().session;
  assert.equal(next.templateId,'recomp-a');assert.equal(next.prescription[0].sets.length,3);assert.equal(next.prescription[0].sets[0].plannedWeight,40);assert.equal(next.prescription[0].sets[0].plannedReps,5);
});

test('preview supports a custom library exercise and permanent workout replacement across reload',()=>{
  const storage=new Map();let api=previewApi(storage),data=api.bootstrapApp();
  const source=data.exercises.find(ex=>ex.id==='bench-press'),exercise={...source,id:'custom-bench',name:'Custom bench'};delete exercise.states;delete exercise.state;
  api.applyMutations({operations:[{opId:'new-ex',type:'EXERCISE_CREATE',entityType:'exercise',entityId:exercise.id,payload:exercise}]});
  const workout=structuredClone(data.workouts.find(w=>w.id==='recomp-a'));workout.items[0].exerciseId='custom-bench';workout.items[0].startWeight=30;
  api.applyMutations({operations:[{opId:'swap-ex',type:'WORKOUT_UPDATE',entityType:'workout',entityId:workout.id,payload:{name:workout.name,kind:workout.kind,items:workout.items}}]});
  api=previewApi(storage);const next=api.startSession().session;
  assert.equal(next.prescription[0].exerciseId,'custom-bench');assert.equal(next.prescription[0].sets[0].plannedWeight,30);assert.ok(api.bootstrapApp().exercises.some(ex=>ex.id==='custom-bench'));
});

test('saved replacement survives reload, preview and next start while an active snapshot stays unchanged', () => {
  const storage = new Map();
  let api = previewApi(storage);
  const active = structuredClone(api.startSession().session);
  const data = api.bootstrapApp(), workout = structuredClone(data.workouts[0]);
  const replacement = data.exercises.find(x => x.measureUnit === 'seconds');
  assert.ok(replacement);
  const old = workout.items.at(-1);
  workout.items[workout.items.length-1] = {...old, exerciseId:replacement.id, policy:'timed', sets:2, repMin:30, repMax:30, startWeight:0, calibration:true, managed:true};
  delete workout.items.at(-1).introSetStages;
  api.applyMutations({operations:[{opId:'replace-with-seconds',type:'WORKOUT_UPDATE',entityType:'workout',entityId:workout.id,baseVersion:workout.version,payload:{name:workout.name,kind:workout.kind,items:workout.items}}]});
  const saved = api.previewWorkout({workoutId:workout.id});
  assert.equal(saved.version,2);
  assert.equal(saved.prescription.at(-1).exerciseId,replacement.id);
  assert.equal(saved.prescription.at(-1).measureUnit,'seconds');
  assert.equal(saved.prescription.at(-1).sets[0].plannedValue,30);
  assert.equal(JSON.stringify(api.bootstrapApp().activeSession.prescription),JSON.stringify(active.prescription));
  api = previewApi(storage);
  assert.equal(api.previewWorkout({workoutId:workout.id}).prescription.at(-1).exerciseId,replacement.id);
  assert.equal(JSON.stringify(api.bootstrapApp().activeSession.prescription),JSON.stringify(active.prescription));
  api.discardSession();
  const started = api.startSession().session.prescription.at(-1);
  assert.equal(started.exerciseId,replacement.id);
  assert.equal(started.measureUnit,'seconds');
  assert.equal(started.sets[0].plannedValue,30);
});

test('new one-slot workout saves once, stays outside rotation until added, survives rename/reload, and starts its saved dose',()=>{
  const storage=new Map();let api=previewApi(storage),before=api.bootstrapApp();const exercise={...before.exercises.find(x=>x.measureUnit==='reps'&&x.weightConvention==='dumbbell-each'),id:'qa-dumbbell-curl',name:'QA curl'};delete exercise.states;delete exercise.state;
  api.applyMutations({operations:[{opId:'qa-library',type:'EXERCISE_CREATE',entityType:'exercise',entityId:exercise.id,payload:exercise}]});
  const item={slotId:'qa-slot',exerciseId:exercise.id,role:'accessory',policy:'double-progression',managed:true,calibration:true,sets:2,repMin:8,repMax:10,restSeconds:60,startWeight:5,order:0};
  const operation={opId:'qa-create',type:'WORKOUT_CREATE',entityType:'workout',entityId:'qa-workout',baseVersion:0,payload:{id:'qa-workout',name:'QA gym test 23 Sep',kind:'strength',items:[item]}};
  api.applyMutations({operations:[operation]});api.applyMutations({operations:[operation]});assert.equal(api.bootstrapApp().workouts.filter(w=>w.id==='qa-workout').length,1);assert.equal(api.bootstrapApp().rotation.length,before.rotation.length);const preview=api.previewWorkout({workoutId:'qa-workout'});assert.equal(preview.inRotation,false);assert.equal(preview.prescription[0].sets[0].plannedWeight,5);assert.equal(preview.prescription[0].sets[0].plannedValue,8);
  api=previewApi(storage);assert.equal(api.previewWorkout({workoutId:'qa-workout'}).name,'QA gym test 23 Sep');api.applyMutations({operations:[{opId:'qa-rename',type:'WORKOUT_UPDATE',entityType:'workout',entityId:'qa-workout',baseVersion:1,payload:{name:'QA renamed',kind:'strength',items:[item]}}]});
  api=previewApi(storage);assert.equal(api.previewWorkout({workoutId:'qa-workout'}).name,'QA renamed');api.applyMutations({operations:[{opId:'qa-rotation',type:'ROTATION_REPLACE',entityType:'rotation',entityId:'rotation',payload:{entries:[{id:'qa-entry',workoutId:'qa-workout',position:0,active:true}]}}]});
  api=previewApi(storage);const session=api.startSession().session;assert.equal(session.templateName,'QA renamed');assert.equal(session.prescription[0].exerciseId,exercise.id);assert.equal(session.prescription[0].sets[0].plannedWeight,5);assert.equal(session.prescription[0].sets[0].plannedValue,8);
});

test('preview rejects an empty save without a durable workout or rotation residue',()=>{
  const storage=new Map(),api=previewApi(storage),before=api.bootstrapApp();assert.throws(()=>api.applyMutations({operations:[{opId:'empty',type:'WORKOUT_CREATE',entityType:'workout',entityId:'empty',payload:{id:'empty',name:'Empty',kind:'strength',items:[]}}]}),/Add at least one exercise/);const reloaded=previewApi(storage).bootstrapApp();assert.equal(reloaded.workouts.length,before.workouts.length);assert.equal(reloaded.rotation.length,before.rotation.length);assert.ok(!reloaded.workouts.some(w=>w.id==='empty'));
});

test('partial completion is blocked until confirmed and keeps all unlogged set history distinct',()=>{
  const storage=new Map();let api=previewApi(storage);const session=api.startSession().session;session.prescription[0].sets[0]={...session.prescription[0].sets[0],actualValue:4,actualReps:4,actualWeight:20,rir:2,status:'complete',attemptStatus:'logged'};assert.throws(()=>api.completeSession({status:'complete',exercises:session.prescription}),/confirm Finish early/);assert.ok(api.bootstrapApp().activeSession);assert.equal(api.bootstrapApp().recentHistory.length,0);api.completeSession({status:'complete',earlyFinishConfirmed:true,exercises:session.prescription});api=previewApi(storage);const data=api.bootstrapApp(),saved=data.recentHistory[0];assert.equal(saved.sets.filter(s=>s.status==='complete').length,1);assert.ok(saved.sets.some(s=>s.actualValue===''));assert.equal(data.progress.strength.length,1);assert.equal(data.progress.strength[0].points[0].value,4);assert.equal(data.progress.strength[0].points[0].workoutName,session.templateName);
});
