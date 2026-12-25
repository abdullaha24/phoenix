import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const source = fs.readFileSync(path.join(root, 'Client.html'), 'utf8').trim();
const script = source.replace(/^<script>\s*/, '').replace(/\s*<\/script>$/, '');

function functionSource(name) {
  const start = script.indexOf(`function ${name}`);
  assert.notEqual(start, -1, `missing function ${name}`);
  const next = script.indexOf('\nfunction ', start + 10);
  return script.slice(start, next < 0 ? script.length : next);
}

test('v3 client compiles and persists a serialized mutation queue', () => {
  assert.doesNotThrow(() => new vm.Script(script));
  assert.match(script, /phoenix:sync:v3/);
  assert.match(script, /Server\.call\('applyMutations'/);
  assert.match(script, /Connection timed out/);
  assert.match(script, /60000/);
  for (const label of ['Saved', 'Saving…', 'On device · retrying', 'Review conflict']) assert.ok(script.includes(label));
});

test('set row logs what it shows and separates target achievement', () => {
  const row = functionSource('attemptMarkup');
  assert.match(row, /data-log-set/); assert.match(row, /data-reps-step/); assert.match(row, /data-weight-open/);
  assert.doesNotMatch(row, /<details|Log target|Target met|Below target|Not logged|reps left/);
  assert.ok(script.includes('attemptStatus')); assert.ok(script.includes('targetStatus'));
  assert.doesNotMatch(script, /data-field="status"/);
});

test('modal sheets expose a persistent close control and contain browser Back', () => {
  const open = functionSource('openSheet');
  const close = functionSource('closeSheet');
  const shell = functionSource('bindShell');
  assert.match(open, /data-sheet-close/);
  assert.match(open, /history\.pushState/);
  assert.match(open, /dialog\.oncancel/);
  assert.match(shell, /popstate/);
  assert.match(close, /history\.back/);
  assert.match(close, /Discard unsaved workout changes/);
});

test('workout editing keeps focused set fields clear of floating controls', () => {
  const binding = functionSource('bindWorkout');
  const focus = functionSource('focusWorkoutField');
  assert.match(binding, /focusWorkoutField/);
  assert.match(binding, /key==='Enter'/);
  assert.match(fs.readFileSync(path.join(root,'Styles.html'),'utf8'), /\.workout-editing \.timer\{display:none\}/);
  assert.match(focus, /workout-editing/);
  assert.match(focus, /scrollIntoView/);
});

test('exercise-library empty state explains recovery and clears filters', () => {
  const library = functionSource('renderLibraryRows');
  assert.match(library, /No exercises match/);
  assert.match(library, /clear-library-filters/);
  assert.match(library, /Clear filters/);
});

test('idle timer follows selection while a started timer stays with its set', () => {
  assert.match(functionSource('selectTimerExercise'), /timerPinned\(\)/);
  assert.match(functionSource('selectTimerExercise'), /sessionExerciseId/);
  assert.match(functionSource('timerPinned'), /!=='idle'/);
  assert.match(functionSource('toggleSet'), /selectTimerExercise\(i\)/);
  assert.match(script, /deadline=Date\.now\(\)\+App\.timer\.remaining\*1000/);
});

test('touching an exercise or its fields selects exactly that exercise',()=>{
  const binding=functionSource('bindWorkout'),selection=functionSource('selectTimerExercise');
  assert.match(binding,/addEventListener\('focusin',\(\)=>selectTimerExercise\(i\)\)/);
  assert.match(functionSource('focusWorkoutField'),/selectTimerExercise\(i\)/);
  assert.doesNotMatch(selection,/nextTimerExercise/);
  assert.match(selection,/bindTimerExercise\(ex\.sessionExerciseId\)/);
});

test('idle selection immediately patches the visible timer while running selection stays pinned',()=>{
  const label={textContent:'Box squat'},display={textContent:'2:30'};
  const storage=new Map([['phoenix:timer:session',JSON.stringify({state:'idle',recommended:150,remaining:150,deadline:987654,handle:null,sessionExerciseId:'squat',label:'Box squat'})]]);
  const localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,String(value))};
  const context=vm.createContext({
    App:{workout:{sessionId:'session',exercises:[{sessionExerciseId:'squat',name:'Box squat',restSeconds:150},{sessionExerciseId:'bench',name:'Bench press',restSeconds:120}]},selectedExerciseId:'squat',timer:{state:'idle',recommended:90,remaining:90,deadline:0,handle:null,sessionExerciseId:'',label:''},timerKey:id=>`phoenix:timer:${id}`},
    document:{querySelector:selector=>selector==='.timer-label'?label:null,getElementById:id=>id==='timer-display'?display:null},
    localStorage,Number,JSON,Object,setInterval:()=>1
  });
  context.nextTimerExercise=()=>context.App.workout.exercises[0];
  context.parse=value=>JSON.parse(value);
  context.formatTimer=value=>`${Math.floor(value/60)}:${String(value%60).padStart(2,'0')}`;
  for(const name of ['timerText','timerLabel','timerAction','patchTimerUI','timerPinned','persistTimer','restoreTimer','setTimerExercise','bindTimerExercise','selectTimerExercise'])vm.runInContext(functionSource(name),context);
  context.restoreTimer('session');
  assert.equal(context.App.timer.remaining,150);
  assert.equal(context.App.timer.deadline,987654);
  context.selectTimerExercise(1);
  assert.equal(context.App.timer.sessionExerciseId,'bench');
  assert.equal(context.App.timer.recommended,120);
  assert.equal(context.App.timer.remaining,120);
  assert.equal(context.App.timer.deadline,0);
  assert.equal(label.textContent,'Rest · Bench press');
  assert.equal(display.textContent,'2:00');
  const persisted=JSON.parse(storage.get('phoenix:timer:session'));
  assert.equal(persisted.sessionExerciseId,'bench');
  assert.equal(persisted.recommended,120);
  assert.equal(persisted.remaining,120);
  assert.equal(persisted.deadline,0);
  context.App.timer.state='running';
  context.selectTimerExercise(0);
  assert.equal(context.App.timer.sessionExerciseId,'bench');
  assert.equal(label.textContent,'Rest · Bench press');
  assert.equal(display.textContent,'2:00');
});

test('replacement sheet searches the full exercise bank and always has a close action', () => {
  const replacement = functionSource('openReplacement');
  assert.match(replacement, /type="search"/);
  assert.match(replacement, /data-close/);
  assert.match(replacement, /filter\(x=>x\.active&&x\.id!==current\.exerciseId&&/);
  assert.doesNotMatch(replacement, /filter\(x=>[^)]*x\.movementFamily===base\.movementFamily/);
  assert.match(script, /Add exercise/);
});

test('incompatible replacements require an explicit check of the targets', () => {
  const activeReview = functionSource('applyReplacement');
  for (const field of ['replacement-load', 'replacement-sets', 'replacement-min', 'replacement-max', 'replacement-rest']) {
    assert.ok(activeReview.includes(field), `active replacement review is missing ${field}`);
  }
  assert.match(activeReview, /New exercise/);
  assert.match(activeReview, /data-close/);
  // The permanent swap lives in the Plan editor: similar exercises first, and a visible note.
  assert.match(functionSource('slotMarkup'), /Closest matches/);
  assert.match(functionSource('changeSlotExercise'), /sets, reps and weight are reset/);
  assert.match(functionSource('changeSlotExercise'), /note\.hidden=false/);
});

test('Program supports complete workout lifecycle and insertion reordering', () => {
  for (const type of ['WORKOUT_CREATE', 'WORKOUT_UPDATE', 'WORKOUT_DUPLICATE', 'WORKOUT_ARCHIVE', 'ROTATION_REPLACE']) {
    assert.ok(script.includes(type), `client does not enqueue ${type}`);
  }
  assert.match(script, /pointerdown|PointerEvent/);
  assert.match(script, /insertBefore|splice/);
});

test('session finalization drains pending session mutations first', () => {
  const saveDraft = functionSource('saveDraft');
  assert.match(script, /ACTIVE_DRAFT_CHECKPOINT/);
  assert.match(saveDraft, /setTimeout|queueMicrotask|schedule/);
  assert.match(functionSource('finishStrength'), /Sync\.finish\(/);
  assert.match(functionSource('finishCardio'), /Sync\.finish\(/);
});

test('draft checkpoint updates never mutate an in-flight operation',()=>{
  assert.match(script,/inFlight:new Set/);
  assert.match(functionSource('scheduleDraftCheckpoint'),/!App\.sync\.inFlight\.has\(op\.opId\)/);
  assert.match(functionSource('loadWorkout'),/_durableDraftVersion/);
});

test('rotation and conflicts use durable versions and explicit recovery',()=>{
  assert.match(functionSource('replaceRotation'),/App\.data\.rotationVersion/);
  assert.match(script,/openConflictResolution/);
  assert.match(functionSource('resolveConflict'),/Keep|keepLocal/);
});

test('starting-weight patches synchronize the slot and progression state',()=>{
  const patches=functionSource('applyPatches'),local=functionSource('applyStartingWeightLocal');
  assert.match(patches,/applyStartingWeightLocal\(p\.workoutId,p\.slotId,p\.weight,p\.state\)/);
  assert.match(local,/slot\.startWeight=Number\(weight\)/);
  assert.match(local,/next\.workingWeight=Number\(weight\)/);
});

test('320px workout layout wraps set actions without shrinking buttons',()=>{
  const css=fs.readFileSync(path.join(root,'Styles.html'),'utf8');
  assert.match(css,/button\{min-width:44px;min-height:44px\}/);
  assert.match(css,/\.sync-status\{min-height:44px\}/);
  assert.match(css,/@media\(max-width:350px\)[\s\S]*?\.set-log\{order:1;grid-column:2\/-1/);
  assert.match(css,/\.stepper button\{width:44px;height:48px/);
  assert.match(css,/\.inline-check input\{width:44px;height:44px;min-width:44px;min-height:44px/);
});
