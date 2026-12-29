import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PHOENIX_PREVIEW_PORT || 4173);
const html = fs.readFileSync(path.join(root, 'src/Index.html'), 'utf8')
  .replace("<?!= include_('Styles'); ?>", fs.readFileSync(path.join(root, 'src/Styles.html'), 'utf8'))
  .replace("<?!= include_('Client'); ?>", `<script>${['Config.gs','Domain.gs','Setup.gs','Storage.gs','App.gs'].map(file=>fs.readFileSync(path.join(root,'src',file),'utf8')).join('\n')}\n${mockSource()}</script>\n${fs.readFileSync(path.join(root, 'src/Client.html'), 'utf8')}`);

const previewDir = path.join(root, '.preview');
fs.mkdirSync(previewDir, { recursive: true });
// Write then rename, so a check running at the same time never reads half a page.
const partial = path.join(previewDir, `index.${process.pid}.tmp`);
fs.writeFileSync(partial, html);
fs.renameSync(partial, path.join(previewDir, 'index.html'));

if (process.env.PHOENIX_BUILD_ONLY === '1') {
  console.log(`Phoenix static preview: ${path.join(previewDir, 'index.html')}`);
  process.exit(0);
}

const server = http.createServer((request, response) => {
  if (request.url === '/' || request.url === '/index.html') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    response.end(html); return;
  }
  response.writeHead(404); response.end('Not found');
});
server.listen(port, '127.0.0.1', () => console.log(`Phoenix preview: http://127.0.0.1:${port}`));

function mockSource() { return String.raw`
window.__PHOENIX_MOCK__ = (() => {
  let revision = 1, activeSession = null;
  const operationResults = new Map();
  let durablePreview = null, legacyPreview = null;
  try { durablePreview = JSON.parse(window.localStorage?.getItem('phoenix:preview:server') || 'null');if(durablePreview && durablePreview.fixtureVersion!==3){legacyPreview=durablePreview;window.localStorage.setItem('phoenix:preview:before-recomp',JSON.stringify(durablePreview));durablePreview=null;} } catch (_) {}
  const exercises = seedExercises_().map(ex=>({...ex,version:1,states:[],state:null}));
  const rotation = seedTemplates_().map(w=>({...w,items:JSON.parse(w.itemsJson),version:1,archivedAt:''}));
  let nextSession = rotation[0], history = legacyPreview?.history || [];
  (legacyPreview?.exercises||[]).forEach(ex=>{if(!exercises.some(x=>x.id===ex.id))exercises.push({...ex,states:ex.states||[],state:null});});
  rotation.forEach(w=>w.items.forEach(item=>{const ex=exercises.find(x=>x.id===item.exerciseId),key=progressionStateKey_(ex.id,item.role,item.policy);if(!ex.states.some(s=>s.stateKey===key))ex.states.push(defaultExerciseState_(ex,item));ex.state=ex.states[0];}));
  const prescription = workout => {const count=history.filter(s=>s.status==='complete'&&!s.deletedAt&&s.prescription?.some(p=>p.programVersion===PHOENIX.PROGRAM_VERSION)).length;return buildPrescription_(workout,Object.fromEntries(exercises.map(ex=>[ex.id,ex])),Object.fromEntries(exercises.flatMap(ex=>ex.states||[]).map(s=>[s.stateKey,s])),{introStage:count<3?0:count<6?1:2});};
  rotation.forEach((workout,index)=>{workout.rotationEntry={id:'rotation-'+workout.id,workoutId:workout.id,position:index,active:true,version:1};});
  if(durablePreview){revision=Number(durablePreview.revision||revision);activeSession=durablePreview.activeSession||null;history=durablePreview.history||[];(durablePreview.exercises||[]).forEach(saved=>{const ex=exercises.find(x=>x.id===saved.id);if(ex)Object.assign(ex,saved);else exercises.push(saved);});(durablePreview.rotation||[]).forEach(saved=>{const workout=rotation.find(x=>x.id===saved.id);if(workout)Object.assign(workout,saved);else rotation.push(saved);});nextSession=rotation.find(x=>x.id===durablePreview.nextSessionId)||rotation[0];}
  const activeRotation = () => rotation.filter(w=>!w.archivedAt&&w.rotationEntry&&w.rotationEntry.active!==false).sort((a,b)=>a.rotationEntry.position-b.rotationEntry.position);
  const progress = () => {const groups={};history.filter(session=>!session.deletedAt).forEach(session=>(session.sets||[]).filter(set=>set.status==='complete'&&(set.actualValue??set.actualReps)!==''&&(set.actualValue??set.actualReps)!==undefined).forEach(set=>{const key=[set.exerciseId,set.role||'',set.policy||''].join('|');groups[key] ||= {id:set.exerciseId,name:set.exerciseName,role:set.role||'',policy:set.policy||'',measureUnit:set.measureUnit||'reps',weightConvention:set.weightConvention||'',points:[]};groups[key].points.push({date:session.completedAt,sessionId:session.id,workoutName:session.templateName,setIndex:set.setIndex,weight:Number(set.actualWeight||0),reps:Number(set.actualReps||0),value:Number(set.actualValue??set.actualReps)});}));return {strength:Object.values(groups).map(group=>({...group,points:group.points.sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.sessionId).localeCompare(String(b.sessionId))||a.setIndex-b.setIndex).slice(-16)})),cardioWeeks:[]};};
  const data = () => ({programIntroCompleted:history.filter(s=>s.status==='complete'&&!s.deletedAt&&s.prescription?.some(p=>p.programVersion===PHOENIX.PROGRAM_VERSION)).length,appName:'Phoenix',revision,settings:{theme:'dark',programVersion:PHOENIX.PROGRAM_VERSION,barbellWeight:20,smallestPlate:2.5},nextSession,nextPrescription:nextSession.kind==='strength'?prescription(nextSession):nextSession.items,rotation:activeRotation(),workouts:rotation,rotationEntries:activeRotation().map(x=>({...x.rotationEntry})),rotationIndex:activeRotation().indexOf(nextSession),rotationVersion:1,activeSession,exercises,progress:progress(),recentHistory:history,deletedHistory:[]});
  const persist = () => { try { window.localStorage?.setItem('phoenix:preview:server', JSON.stringify({fixtureVersion:3,revision,activeSession,history,nextSessionId:nextSession.id,exercises,rotation})); } catch (_) {} };
  // Target editing exercises the production domain and mutation handler in memory.
  const nativeOperation = operation => {
    const tables={Templates:rotation.map(w=>({...w,itemsJson:JSON.stringify(w.items)})),Exercises:exercises,ExerciseState:exercises.flatMap(ex=>ex.states||[]),Sessions:activeSession?[{...activeSession,prescriptionJson:JSON.stringify(activeSession.prescription),draftJson:activeSession.draft?JSON.stringify(activeSession.draft):'',entityVersion:activeSession.entityVersion||1,draftVersion:activeSession.draftVersion||0}]:[],Audit:[],Meta:[],RotationEntries:activeRotation().map(w=>w.rotationEntry)},context={tables};
    const result=applyMutationOperation_(context,operation,()=>{},()=>false,[]);
    tables.Templates.forEach(row=>{const w=rotation.find(x=>x.id===row.id);const value={...row,items:JSON.parse(row.itemsJson)};if(w)Object.assign(w,value);else rotation.push({...value,rotationEntry:null});});
    exercises.forEach(ex=>{ex.states=tables.ExerciseState.filter(state=>state.exerciseId===ex.id);ex.state=ex.states[0]||null;});
    if(operation.type==='SESSION_START')activeSession=publicSession_(tables.Sessions.at(-1));
    else if(activeSession&&tables.Sessions[0])activeSession=publicSession_(tables.Sessions[0]);
    return result;
  };
  const applyOperation = operation => {
    const payload=operation.payload||{}, type=operation.type;
    if(['ACTIVE_PRESCRIPTION_SET','SESSION_START'].includes(type)||['STARTING_WEIGHT_SET','WORKOUT_UPDATE','WORKOUT_CREATE'].includes(type))return nativeOperation(operation);
    if(type==='STARTING_WEIGHT_SET'){
      const workout=rotation.find(x=>x.id===payload.workoutId), item=workout&&workout.items.find(x=>x.slotId===payload.slotId);
      if(!item)throw new Error('Workout slot was not found.');
      const exercise=exercises.find(x=>x.id===item.exerciseId),weight=normalizeStartingLoad_(exercise,payload.weight),key=progressionStateKey_(exercise.id,item.role,item.policy),prior=exercise.states.find(s=>s.stateKey===key);
      if(Number(item.startWeight||0)===weight&&Number(prior?.workingWeight||0)===weight&&!prior?.safetyHold)return {changed:false,entityVersion:workout.version,patch:{type:'startingWeight',workoutId:workout.id,slotId:item.slotId,weight,version:workout.version,state:structuredClone(prior)}};
      item.startWeight=weight;const state=defaultExerciseState_(exercise,{...item,startWeight:weight}),index=exercise.states.findIndex(s=>s.stateKey===state.stateKey);if(index<0)exercise.states.push(state);else exercise.states[index]=state;exercise.state=exercise.states[0];workout.version++;return {changed:true,entityVersion:workout.version,patch:{type:'startingWeight',workoutId:workout.id,slotId:item.slotId,weight,version:workout.version,state:structuredClone(state)}};
    }
    if(type==='WORKOUT_CREATE'){
      const value=payload.workout||payload,workout={...value,id:value.id||'preview-workout-'+Date.now(),version:1,archivedAt:'',rotationEntry:null};
      if(!workout.items?.length)throw new Error('Add at least one exercise before saving this workout.');
      if(rotation.some(w=>w.id===workout.id))throw new Error('Workout id already exists.');
      if(workout.kind==='strength')workout.items.forEach(item=>{const ex=exercises.find(x=>x.id===item.exerciseId),key=progressionStateKey_(item.exerciseId,item.role,item.policy);if(!ex.states.some(state=>state.stateKey===key))ex.states.push(defaultExerciseState_(ex,item));ex.state=ex.states[0];});
      rotation.push(workout);return {changed:true,entityVersion:1,patch:{type:'workout',workout}};
    }
    if(type==='WORKOUT_UPDATE'){
      const workout=rotation.find(x=>x.id===operation.entityId||x.id===payload.workout?.id);if(!workout)throw new Error('Workout was not found.');
      const next=payload.workout||payload;if(next.items&&!next.items.length)throw new Error('Add at least one exercise before saving this workout.');if(JSON.stringify({...workout,version:0})===JSON.stringify({...workout,...next,version:0}))return {changed:false,entityVersion:workout.version,patch:null};
      (next.items||[]).forEach(item=>{const old=workout.items.find(x=>x.slotId===item.slotId),ex=exercises.find(x=>x.id===item.exerciseId),key=progressionStateKey_(item.exerciseId,item.role,item.policy);if(ex&&!ex.states.some(s=>s.stateKey===key))ex.states.push(defaultExerciseState_(ex,item));else if(old&&old.exerciseId===item.exerciseId&&Number(old.startWeight)!==Number(item.startWeight)){const index=ex.states.findIndex(s=>s.stateKey===key);ex.states[index]=defaultExerciseState_(ex,item);}if(ex)ex.state=ex.states[0];});Object.assign(workout,next);workout.version++;return {changed:true,entityVersion:workout.version,patch:{type:'workout',workout:{...workout}}};
    }
    if(type==='WORKOUT_DUPLICATE'){
      const source=rotation.find(x=>x.id===payload.workoutId||x.id===operation.entityId);if(!source)throw new Error('Workout was not found.');
      const workout={...structuredClone(source),id:payload.newId||source.id+'-copy',name:payload.name||source.name+' copy',version:1,rotationEntry:null};
      workout.items=(source.items||[]).map((item,index)=>({...item,slotId:workout.id+'-'+(index+1)}));rotation.push(workout);return {changed:true,entityVersion:1,patch:{type:'workout',workout}};
    }
    if(type==='WORKOUT_ARCHIVE'){
      const workout=rotation.find(x=>x.id===operation.entityId||x.id===payload.workoutId);if(!workout)throw new Error('Workout was not found.');
      workout.archivedAt=workout.archivedAt?'':new Date().toISOString();workout.version++;return {changed:true,entityVersion:workout.version,patch:{type:'workout',workout:{...workout}}};
    }
    if(type==='ROTATION_REPLACE'){
      const ids=payload.workoutIds||payload.entries?.map(x=>x.workoutId)||[];
      rotation.forEach(workout=>{if(workout.rotationEntry)workout.rotationEntry.active=ids.includes(workout.id);});
      ids.forEach((id,index)=>{const workout=rotation.find(x=>x.id===id);if(workout){workout.rotationEntry={...(workout.rotationEntry||{id:'rotation-'+id,workoutId:id,version:0}),position:index,active:true,version:Number(workout.rotationEntry?.version||0)+1};}});
      if(!ids.includes(nextSession.id))nextSession=rotation.find(x=>x.id===ids[0]);
      return {changed:true,entityVersion:revision+1,patch:{type:'rotation',entries:ids.map(id=>rotation.find(x=>x.id===id)?.rotationEntry).filter(Boolean),rotationIndex:activeRotation().indexOf(nextSession),version:revision+1}};
    }
    if(type==='EXERCISE_CREATE'){
      const value=payload.exercise||payload,exercise={...value,id:value.id||'preview-exercise-'+Date.now(),active:true,version:1,states:[],state:null};exercises.push(exercise);return {changed:true,entityVersion:1,patch:{type:'exercise',exercise}};
    }
    if(type==='EXERCISE_UPDATE'){
      const exercise=exercises.find(x=>x.id===operation.entityId||x.id===payload.exercise?.id);if(!exercise)throw new Error('Exercise was not found.');Object.assign(exercise,payload.exercise||payload);exercise.version++;return {changed:true,entityVersion:exercise.version,patch:{type:'exercise',exercise:{...exercise}}};
    }
    if(type==='EXERCISE_ARCHIVE'){
      const exercise=exercises.find(x=>x.id===operation.entityId||x.id===payload.exerciseId);if(!exercise)throw new Error('Exercise was not found.');exercise.active=false;exercise.archivedAt=new Date().toISOString();exercise.version++;return {changed:true,entityVersion:exercise.version,patch:{exercise:{...exercise}}};
    }
    if(type==='ACTIVE_DRAFT_CHECKPOINT'){
      if(!activeSession||activeSession.id!==(operation.entityId||payload.sessionId))throw new Error('Active workout was not found.');activeSession.draft=structuredClone(payload.draft);activeSession.draftVersion=Number(activeSession.draftVersion||0)+1;activeSession.entityVersion=Number(activeSession.entityVersion||1)+1;return {changed:true,entityVersion:activeSession.entityVersion,patch:{type:'activeDraft',sessionId:activeSession.id,draftVersion:activeSession.draftVersion,entityVersion:activeSession.entityVersion}};
    }
    throw new Error('Unsupported preview operation: '+type);
  };
  return {
    bootstrapApp: data,
    previewWorkout: payload => {const workout=rotation.find(x=>x.id===payload.workoutId&&!x.archivedAt);if(!workout)throw new Error('Workout was not found.');return {id:workout.id,name:workout.name,kind:workout.kind,version:workout.version,inRotation:activeRotation().some(w=>w.id===workout.id),prescription:workout.kind==='strength'?prescription(workout):workout.items};},
    applyMutations: payload => {
      const results=[],ackedOpIds=[];
      (payload.operations||[]).forEach(operation=>{
        if(operationResults.has(operation.opId)){results.push(operationResults.get(operation.opId));ackedOpIds.push(operation.opId);return;}
        const result={opId:operation.opId,...applyOperation(operation)};operationResults.set(operation.opId,result);results.push(result);ackedOpIds.push(operation.opId);
      });
      if(results.some(x=>x.changed))revision++;
      persist();
      return {revision,ackedOpIds,results,conflicts:[],patches:results.map(result=>result.patch).filter(Boolean)};
    },
    startSession: () => { if(activeSession)return {ok:true,resumed:true,session:activeSession,revision,safety:{level:'CLEAR'}};activeSession={id:'preview-session-'+Date.now(),templateId:nextSession.id,templateName:nextSession.name,kind:nextSession.kind,status:'active',startedAt:new Date().toISOString(),prescription:nextSession.kind==='strength'?prescription(nextSession):structuredClone(nextSession.items)}; revision++;persist(); return {ok:true,resumed:false,session:activeSession,revision,safety:{level:'CLEAR'}}; },
    completeSession: payload => {if(payload.status==='complete'&&!payload.earlyFinishConfirmed&&payload.exercises.some(ex=>ex.sets.some(set=>set.status!=='complete')))throw new Error('Review unlogged sets and confirm Finish early before completing this workout.');const outcomes=[];payload.exercises.forEach(result=>{const ex=exercises.find(x=>x.id===result.exerciseId),key=progressionStateKey_(result.exerciseId,result.role,result.policy),i=ex.states.findIndex(s=>s.stateKey===key),state=progressExerciseState_(ex.states[i],ex,result,result.symptomResponse||{});state.lastSessionId=activeSession.id;outcomes.push(exerciseOutcome_(ex.states[i],state,ex,result));if(i<0)ex.states.push(state);else ex.states[i]=state;ex.state=ex.states[0];});const ordered=activeRotation(),nextIndex=(ordered.indexOf(nextSession)+1)%ordered.length;history.unshift({...activeSession,status:payload.status,completedAt:new Date().toISOString(),sets:payload.exercises.flatMap((ex,orderIndex)=>ex.sets.map((set,i)=>({...set,sessionId:activeSession.id,exerciseId:ex.exerciseId,exerciseName:ex.name,role:ex.role,policy:ex.policy,measureUnit:ex.measureUnit,weightConvention:ex.weightConvention,setIndex:i+1,orderIndex}))),cardio:payload.postCardio||null}); activeSession=null; nextSession=ordered[nextIndex]; revision++;persist(); return {ok:true,status:payload.status,revision,nextSession,outcomes}; },
    completeCardio: payload => { history.unshift({...activeSession,status:payload.status,completedAt:new Date().toISOString(),sets:[],cardio:payload}); activeSession=null; nextSession=rotation[2]; revision++;persist(); return {ok:true,status:payload.status,revision,nextSession}; },
    updateSettings: payload => ({ok:true,theme:payload.theme,revision:++revision}),
    updateExerciseSettings: payload => { const ex=exercises.find(x=>x.id===payload.exerciseId); Object.assign(ex,{increment:payload.increment,progressionFrequency:payload.progressionFrequency,restSeconds:payload.restSeconds}); ex.state.workingWeight=payload.workingWeight; return {ok:true,revision:++revision}; },
    saveStartingWeights: payload => { payload.weights.forEach(change=>{const w=rotation.find(x=>x.id===change.workoutId),item=w.items.find(x=>x.slotId===change.slotId),ex=exercises.find(x=>x.id===item.exerciseId);item.startWeight=change.weight;ex.state.workingWeight=change.weight;});return {ok:true,revision:++revision,activeSnapshotUnchanged:!!activeSession}; },
    savePermanentSwap: payload => { const w=rotation.find(x=>x.id===payload.workoutId),item=w.items.find(x=>x.slotId===payload.slotId);item.exerciseId=payload.replacementId;return {ok:true,revision:++revision,activeSnapshotUnchanged:!!activeSession}; },
    discardSession: () => { activeSession=null; revision++;persist(); return {ok:true,revision}; },
    adjustActivePrescription: payload => { const ex=activeSession.prescription.find(x=>x.sessionExerciseId===payload.sessionExerciseId); ex.sessionOnlyAdjustment=true;ex.sets=Array.from({length:payload.setCount},(_,i)=>({index:i+1,plannedWeight:payload.weight,plannedReps:payload.reps,actualWeight:payload.weight,actualReps:'',rir:'',status:'pending'})); return {ok:true,revision:++revision,session:activeSession}; },
    saveRotation: payload => { rotation.sort((a,b)=>payload.workoutIds.indexOf(a.id)-payload.workoutIds.indexOf(b.id)); rotation.forEach((x,i)=>x.sequence=i); nextSession=rotation[0]; return {ok:true,revision:++revision}; },
    saveWorkout: payload => { const w=rotation.find(x=>x.id===payload.workout.id); Object.assign(w,payload.workout); return {ok:true,revision:++revision,activeSnapshotUnchanged:!!activeSession}; },
    saveExercise: payload => { const ex={...payload.exercise,id:payload.exercise.id||'preview-custom',active:true}; exercises.push(ex); return {ok:true,id:ex.id,revision:++revision}; },
    archiveExercise: payload => { exercises.find(x=>x.id===payload.exerciseId).active=false; return {ok:true,revision:++revision}; },
    softDeleteSession: payload => { history=history.filter(x=>x.id!==payload.sessionId); return {ok:true,revision:++revision,nextRecommendations:[]}; },
    restoreSession: () => ({ok:true,revision:++revision,nextRecommendations:[]}),
    correctSession: () => ({ok:true,revision:++revision}),
    getHistory: () => history
  };
})();` }
