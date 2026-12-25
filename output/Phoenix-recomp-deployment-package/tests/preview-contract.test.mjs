import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('preview mock exposes the v3 mutation envelope and all required operation types', () => {
  const source = fs.readFileSync(path.join(root, 'tools', 'preview-server.mjs'), 'utf8');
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
  const source = fs.readFileSync(path.join(root, 'tools', 'preview-server.mjs'), 'utf8');
  for (const endpoint of ['bootstrapApp', 'startSession', 'completeSession', 'completeCardio']) {
    assert.match(source, new RegExp(`${endpoint}:`));
  }
});

function previewApi(storage = new Map()) {
  const source = fs.readFileSync(path.join(root, 'tools', 'preview-server.mjs'), 'utf8');
  const start = source.indexOf('window.__PHOENIX_MOCK__');
  const end = source.lastIndexOf('})();') + '})();'.length;
  assert.ok(start >= 0 && end > start, 'preview mock source could not be extracted');
  const localStorage = { getItem: key => storage.has(key) ? storage.get(key) : null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) };
  const context = vm.createContext({ window: { localStorage }, Map, Date, Number, String, Array, Object, JSON, Error, structuredClone });
  for(const file of ['Config.gs','Domain.gs','Setup.gs'])vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),context,{filename:file});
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
  assert.equal(reloaded.activeSession.prescription[0].sets[0].plannedWeight, 20, 'active snapshot stays immutable');

  api.discardSession();
  const next = api.startSession().session;
  assert.equal(next.prescription[0].exerciseId, 'bench-press', 'preview prescription keeps stable exercise identity');
  assert.equal(next.prescription[0].sets[0].plannedWeight, 30, 'new session uses canonical progression state');
});

test('twelve completed preview sessions automatically introduce volume, bridge reps and increase load',()=>{
  const storage=new Map();let api=previewApi(storage);
  for(let index=0;index<12;index++){
    const session=api.startSession().session;
    assert.equal(session.templateId,['recomp-a','recomp-b','recomp-c'][index%3]);
    if(index===0)assert.equal(session.prescription[0].sets.length,2);
    if(index===6){assert.equal(session.prescription[0].sets.length,3);assert.equal(session.prescription[0].sets[0].plannedWeight,20);}
    if(index===9){assert.equal(session.prescription[0].sets[0].plannedReps,6);assert.equal(session.prescription[0].sets[0].plannedWeight,20);}
    session.prescription.forEach(ex=>ex.sets.forEach(s=>Object.assign(s,{actualReps:s.plannedReps,actualValue:s.plannedValue,actualWeight:s.plannedWeight,rir:3,status:'complete'})));
    api.completeSession({status:'complete',exercises:session.prescription});
    api=previewApi(storage);
  }
  const next=api.startSession().session;
  assert.equal(next.templateId,'recomp-a');assert.equal(next.prescription[0].sets.length,3);assert.equal(next.prescription[0].sets[0].plannedWeight,30);assert.equal(next.prescription[0].sets[0].plannedReps,5);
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
