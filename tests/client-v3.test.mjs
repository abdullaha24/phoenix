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

test('minimal set row logs attempts and separates target achievement', () => {
  assert.ok(script.includes('Log target'));
  assert.ok(script.includes('attemptStatus'));
  assert.ok(script.includes('targetStatus'));
  assert.match(script, /function commitAttempt/);
  assert.doesNotMatch(script, /class="done-toggle"/);
  assert.doesNotMatch(script, /data-field="status"/);
  assert.match(functionSource('attemptMarkup'), /<details class="set-details">/);
  assert.match(functionSource('attemptMarkup'), /Actual/);
  assert.match(functionSource('attemptMarkup'), /actualWeight\?\?set\.plannedWeight/);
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
  assert.match(focus, /workout-editing/);
  assert.match(focus, /scrollIntoView/);
});

test('exercise-library empty state explains recovery and clears filters', () => {
  const library = functionSource('renderLibraryRows');
  assert.match(library, /No exercises match/);
  assert.match(library, /clear-library-filters/);
  assert.match(library, /Clear filters/);
});

test('idle timer follows selection while running timer stays pinned', () => {
  const selection = functionSource('selectTimerExercise');
  assert.match(selection, /timerPinned\(\)|App\.timer\.state\s*!==\s*['"]idle['"]/);
  assert.match(selection, /sessionExerciseId/);
  assert.match(functionSource('updateSet'), /selectTimerExercise\(i\)/);
  assert.match(functionSource('commitAttempt'), /selectTimerExercise\(i\)/);
  assert.match(script, /deadline=Date\.now\(\)\+App\.timer\.remaining\*1000/);
});

test('set details and actual inputs bind their exact exercise unless the timer is running or paused',()=>{
  const binding=functionSource('bindWorkout'),pinned=functionSource('timerPinned'),selection=functionSource('selectTimerExercise');
  assert.match(binding,/\.set-details/);
  assert.match(binding,/addEventListener\('toggle'/);
  assert.match(binding,/\[data-field\]/);
  assert.match(binding,/addEventListener\('focus'/);
  assert.match(binding,/addEventListener\('pointerdown'/);
  assert.match(pinned,/running/);
  assert.match(pinned,/paused/);
  assert.doesNotMatch(pinned,/complete/);
  assert.doesNotMatch(selection,/nextTimerExercise/);
  assert.match(selection,/bindTimerExercise\(ex\.sessionExerciseId\)/);
});

test('idle selection immediately patches the visible timer while running selection stays pinned',()=>{
  const label={textContent:'Box squat'},display={textContent:'2:30'},start={textContent:'Start'};
  const storage=new Map([['phoenix:timer:session',JSON.stringify({state:'idle',recommended:150,remaining:150,deadline:987654,handle:null,sessionExerciseId:'squat',label:'Box squat'})]]);
  const localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,String(value))};
  const context=vm.createContext({
    App:{workout:{sessionId:'session',exercises:[{sessionExerciseId:'squat',name:'Box squat',restSeconds:150},{sessionExerciseId:'bench',name:'Bench press',restSeconds:120}]},selectedExerciseId:'squat',timer:{state:'idle',recommended:90,remaining:90,deadline:0,handle:null,sessionExerciseId:'',label:''},timerKey:id=>`phoenix:timer:${id}`},
    document:{querySelector:selector=>selector==='.timer-label'?label:null,getElementById:id=>id==='timer-display'?display:id==='timer-start'?start:null},
    localStorage,Number,JSON,Object,setInterval:()=>1
  });
  context.nextTimerExercise=()=>context.App.workout.exercises[0];
  context.parse=value=>JSON.parse(value);
  context.formatTimer=value=>`${Math.floor(value/60)}:${String(value%60).padStart(2,'0')}`;
  for(const name of ['patchTimerUI','timerPinned','persistTimer','restoreTimer','bindTimerExercise','selectTimerExercise'])vm.runInContext(functionSource(name),context);
  context.restoreTimer('session');
  assert.equal(context.App.timer.remaining,150);
  assert.equal(context.App.timer.deadline,987654);
  context.selectTimerExercise(1);
  assert.equal(context.App.timer.sessionExerciseId,'bench');
  assert.equal(context.App.timer.recommended,120);
  assert.equal(context.App.timer.remaining,120);
  assert.equal(context.App.timer.deadline,0);
  assert.equal(label.textContent,'Bench press');
  assert.equal(display.textContent,'2:00');
  const persisted=JSON.parse(storage.get('phoenix:timer:session'));
  assert.equal(persisted.sessionExerciseId,'bench');
  assert.equal(persisted.recommended,120);
  assert.equal(persisted.remaining,120);
  assert.equal(persisted.deadline,0);
  context.App.timer.state='running';
  context.selectTimerExercise(0);
  assert.equal(context.App.timer.sessionExerciseId,'bench');
  assert.equal(label.textContent,'Bench press');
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

test('incompatible replacements require an explicit dose and calibration review', () => {
  const activeReview = functionSource('applyReplacement');
  const permanentChoice = functionSource('openQuickSwapChoices');
  const permanentReview = functionSource('reviewPermanentReplacement');
  for (const field of ['replacement-load', 'replacement-sets', 'replacement-min', 'replacement-max', 'replacement-rest']) {
    assert.ok(activeReview.includes(field), `active replacement review is missing ${field}`);
  }
  assert.match(activeReview, /New exercise/);
  assert.match(activeReview, /Apply replacement/);
  assert.match(activeReview, /data-close/);
  assert.match(permanentChoice, /reviewPermanentReplacement/);
  assert.doesNotMatch(permanentChoice, /item\.exerciseId=replacement\.id/);
  for (const field of ['permanent-replacement-load', 'permanent-replacement-sets', 'permanent-replacement-min', 'permanent-replacement-max', 'permanent-replacement-rest']) {
    assert.ok(permanentReview.includes(field), `permanent replacement review is missing ${field}`);
  }
  assert.match(permanentReview, /New exercise/);
  assert.match(permanentReview, /Apply replacement/);
  assert.match(permanentReview, /data-close/);
});

test('Program supports complete workout lifecycle and insertion reordering', () => {
  for (const type of ['WORKOUT_CREATE', 'WORKOUT_UPDATE', 'WORKOUT_DUPLICATE', 'WORKOUT_ARCHIVE', 'ROTATION_REPLACE']) {
    assert.ok(script.includes(type), `client does not enqueue ${type}`);
  }
  assert.match(script, /pointerdown|PointerEvent/);
  assert.match(script, /insertBefore|splice/);
});

test('starting-weight save diffs against its rendered baseline', () => {
  const markup = functionSource('quickWeightWorkout');
  const save = functionSource('saveQuickWeights');
  assert.match(markup, /data-(?:original|baseline)/);
  assert.match(save, /filter\(/);
  assert.match(save, /STARTING_WEIGHT_SET/);
  assert.doesNotMatch(save, /Server\.call\('saveStartingWeights'/);
  assert.doesNotMatch(save, /await refresh\(\)/);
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
  const patches=functionSource('applyPatches'),local=functionSource('applyStartingWeightLocal'),save=functionSource('saveQuickWeights');
  assert.match(patches,/applyStartingWeightLocal\(p\.workoutId,p\.slotId,p\.weight,p\.state\)/);
  assert.match(local,/slot\.startWeight=Number\(weight\)/);
  assert.match(local,/next\.workingWeight=Number\(weight\)/);
  assert.match(save,/applyStartingWeightLocal\(change\.workoutId,change\.slotId,change\.weight\)/);
});

test('320px workout layout reflows timer and set actions without shrinking buttons',()=>{
  const css=fs.readFileSync(path.join(root,'Styles.html'),'utf8');
  assert.match(css,/button\{min-width:44px;min-height:44px\}/);
  assert.match(css,/\.sync-status\{min-height:44px\}/);
  assert.match(css,/@media\(max-width:390px\)[\s\S]*?\.timer\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(css,/\.timer-actions\{display:grid;grid-template-columns:repeat\(5,minmax\(44px,1fr\)\)/);
  assert.match(css,/\.attempt-row>\[data-log-target\]\{grid-column:2;width:100%\}/);
  assert.match(css,/\.reason details summary\{min-height:44px;display:flex;align-items:center\}/);
  assert.match(css,/\.inline-check input\{width:44px;height:44px;min-width:44px;min-height:44px/);
});
