'use strict';

function loggedSetValue_(set) { return Number(set.actualValue===undefined||set.actualValue===''||set.actualValue===null?set.actualReps:set.actualValue); }
function roundToIncrement_(weight, increment) { var step = Number(increment) > 0 ? Number(increment) : 1; return Math.max(0, Math.round(Number(weight || 0) / step) * step); }
function progressionStateKey_(exerciseId, role, policy) { return [exerciseId,role||'accessory',policy||'double-progression'].join('|'); }
function movementFamily_(exercise) { return String(exercise.movementFamily || exercise.kind || '').toLowerCase(); }

function roleDefaults_(role, phase) {
  var t = PHOENIX.TRAINING, calibration = phase === 'calibration';
  if (role === 'primary') return calibration ? { sets:t.PRIMARY_CALIBRATION_SETS, repMin:t.PRIMARY_CALIBRATION_REPS, repMax:t.PRIMARY_CALIBRATION_REPS, restSeconds:150, policy:'double-progression' } : { sets:t.PRIMARY_WORK_SETS, repMin:t.PRIMARY_REP_MIN, repMax:t.PRIMARY_REP_MAX, restSeconds:150, policy:'double-progression' };
  if (role === 'secondary') return { sets:calibration ? t.SECONDARY_RETURN_SETS : t.SECONDARY_WORK_SETS, repMin:t.SECONDARY_REP_MIN, repMax:t.SECONDARY_REP_MAX, restSeconds:120, policy:'double-progression' };
  return { sets:t.ACCESSORY_SETS, repMin:t.ACCESSORY_REP_MIN, repMax:t.ACCESSORY_REP_MAX, restSeconds:75, policy:'double-progression' };
}

var RECOMMENDATION_COPY_ = Object.freeze({
  GETTING_STARTED:'Use your selected load and targets. Progression starts with this workout.',
  BUILD_VOLUME:'Your recent sets were controlled. Add a third set at the same weight.',
  BUILD_REPS:'Keep the weight and build toward the top of the range in each set.',
  ADD_LOAD:'You reached the top of the range with reps left. Add the smallest available load and rebuild from the lower range.',
  LARGE_JUMP_CONFIRM:'The next available increase is large. Repeat the upper range before increasing.',
  ONE_LOWER_HOLD:'One lower result does not change the plan.',
  RESET_LOAD:'Two comparable attempts were below target. Reduce the load and rebuild.',
  EXCLUDED:'This exposure does not count as a failed attempt.',
  MISSING_RIR:'Reps left was not recorded, so the prescription stays the same.',
  HELD:'Progression is held for this exposure.',
  CALIBRATE_SUBSTITUTION:'Use the reviewed load and targets for this exercise.'
  ,STRENGTH_BRIDGE:'The next weight jump is large. Keep this load and build to six reps per set before increasing.'
  ,SAFETY_HOLD:'Progression is held after reported discomfort. Modify or replace this exercise before continuing.'
  ,MINIMUM_LOAD:'Already at the minimum available load. Keep it light or choose an easier variation; do not force the target.'
});
function recommendation_(code, inputs) {
  inputs=inputs||{};var message=RECOMMENDATION_COPY_[code]||RECOMMENDATION_COPY_.BUILD_REPS;
  if(code==='ADD_LOAD'&&inputs.nextWeight!==undefined)message='Targets met. Next working load: '+inputs.nextWeight+' kg (+'+inputs.increment+' kg).'+(inputs.incrementPercent>10?' This is a large available jump; you can repeat this weight or edit the next target.':'');
  if(code==='ONE_LOWER_HOLD')message=inputs.repeatedMiss?'Targets were missed on repeated exposures. Repeat this load or adjust the targets; Phoenix will follow your choice.':'Keep this load and repeat the targets. Your logged work still counts.';
  return {code:code,message:message,inputs:inputs};
}

function defaultExerciseState_(exercise, item) {
  item = item || {}; var role = item.role || (item.warmup ? 'primary' : 'accessory'); var phase = 'build'; var d = roleDefaults_(role, phase); var policy = item.policy || d.policy;
  if(item.managed || policy==='strength-linear') {
    var dose={sets:Number(item.sets||d.sets),repMin:Number(item.repMin||d.repMin),repMax:Number(item.repMax||d.repMax),startWeight:Number(item.startWeight||0)};
    return {exerciseId:exercise.id,stateKey:progressionStateKey_(exercise.id,role,policy),role:role,policy:policy,phase:phase,calibrationStep:0,workingWeight:normalizeStartingLoad_(exercise,dose.startWeight),repTarget:dose.repMin,setCount:dose.sets,repMin:dose.repMin,repMax:dose.repMax,stableExposures:0,underperformanceStreak:0,upperConfirmations:0,successStreak:0,introExposureCount:0,lastSessionId:'',safetyHold:false,hingeLevel:0,recommendationCode:'GETTING_STARTED',recommendationInputsJson:'{}',heldForExposure:false,managedDoseJson:json_(dose),setTargetsJson:json_(Array.from({length:dose.sets},function(){return dose.repMin;}))};
  }
  return { exerciseId:exercise.id, stateKey:progressionStateKey_(exercise.id, role, policy), role:role, policy:policy, phase:phase, calibrationStep:0, workingWeight:Number(item.startWeight || 0), repTarget:Number(item.repMin || item.reps || d.repMin), setCount:Number(item.sets || d.sets), repMin:Number(item.repMin || item.reps || d.repMin), repMax:Number(item.repMax || item.reps || d.repMax), stableExposures:0, underperformanceStreak:0, upperConfirmations:0, successStreak:0, introExposureCount:0, lastSessionId:'', safetyHold:false, hingeLevel:movementFamily_(exercise) === 'hinge' ? 1 : 0, recommendationCode:'GETTING_STARTED', recommendationInputsJson:'{}', heldForExposure:false };
}

function classifyExposure_(result) {
  result = result || {}; if (result.holdProgression || result.exposureClass === 'held/unassessed') return 'held/unassessed';
  if (['incomplete','interrupted','equipment-limited','symptom-modified'].indexOf(result.exposureClass) >= 0) return result.exposureClass;
  var sets = Array.isArray(result.sets) ? result.sets : []; if (!sets.length || sets.some(function (set) { return set.status !== 'complete'; })) return 'incomplete';
  var minimum = Number(result.repMin || (sets[0] && sets[0].plannedReps) || 0); return sets.every(function (set) { return Number(set.actualReps) >= minimum; }) ? 'comparable success' : 'legitimate underperformance';
}
function allSetsAtLeast_(sets, target) { return sets.length > 0 && sets.every(function (set) { return set.status === 'complete' && Number(set.actualReps) >= Number(target); }); }
function allSetsRirAtLeast_(sets, target) { return sets.length > 0 && sets.every(function (set) { return set.rir !== '' && set.rir !== null && set.rir !== undefined && Number(set.rir) >= Number(target); }); }

function progressExerciseState_(state, exercise, result, symptomResponse) {
  return progressManagedState_(state,exercise,result||{},symptomResponse||{});
}

function buildPrescription_(template, exercisesById, statesById, options) {
  assert_(template && Array.isArray(template.items), 'Workout template is invalid.', 'TEMPLATE_INVALID');
  return template.items.map(function (item, orderIndex) { var exercise = exercisesById[item.exerciseId]; assert_(exercise, 'Exercise not found: ' + item.exerciseId, 'EXERCISE_NOT_FOUND');
    if(item.managed||item.policy==='strength-linear')return managedPrescription_(template,item,exercise,statesById,orderIndex,options||{});
    var role = item.role || (item.warmup ? 'primary' : 'accessory'), policy = item.policy || 'double-progression'; var state = statesById[progressionStateKey_(exercise.id, role, policy)] || statesById[exercise.id] || defaultExerciseState_(exercise, item); var d = roleDefaults_(role, state.phase), count = Number(item.sets || state.setCount || d.sets), repMin = Number(item.repMin || state.repMin || d.repMin), repMax = Number(item.repMax || state.repMax || d.repMax), target = Number(state.repTarget || repMin), weight = Number(state.workingWeight === undefined ? item.startWeight || 0 : state.workingWeight); return { sessionExerciseId:uuid_(), slotId:item.slotId || template.id + '-' + (orderIndex + 1), exerciseId:exercise.id, substitutionFor:'', name:exercise.name, movementFamily:movementFamily_(exercise), equipment:exercise.equipment, measureUnit:exercise.measureUnit || 'reps', weightConvention:exercise.weightConvention || '', role:role, policy:policy, orderIndex:orderIndex, restSeconds:Number(item.restSeconds || d.restSeconds), phase:state.phase, repMin:repMin, repMax:repMax, reason:recommendation_(state.recommendationCode || 'GETTING_STARTED', parseJson_(state.recommendationInputsJson, {})), sets:Array.from({length:count}, function (_, index) { return { index:index + 1, plannedWeight:weight, plannedReps:target, actualWeight:weight, actualReps:'', rir:'', status:'pending' }; }) }; });
}

function normalizeStartingLoad_(exercise,value) {
  var weight=Number(value);assert_(isFinite(weight)&&weight>=0&&weight<=1000,'Starting weight must be from 0 to 1000 kg.','WEIGHT_INVALID');
  return weight;
}

// increment is this workout's own weight step. 0 means the exercise's step from the library.
function managedPrescription_(template,item,exercise,states,orderIndex,options) {
  var role=item.role||'accessory',policy=item.policy||'double-progression',key=progressionStateKey_(exercise.id,role,policy),state=states[key]||defaultExerciseState_(exercise,item);
  var count=Number(item.sets||2),min=Number(item.repMin||1),max=Number(item.repMax||min),targets=parseJson_(state.setTargetsJson,[]),weight=Number(state.workingWeight===undefined?item.startWeight||0:state.workingWeight);
  var reason=state.safetyHold?recommendation_('SAFETY_HOLD'):recommendation_(['GETTING_STARTED','BUILD_VOLUME','INTRODUCTION'].indexOf(state.recommendationCode)>=0?'BUILD_REPS':state.recommendationCode||'BUILD_REPS',parseJson_(state.recommendationInputsJson,{}));
  return {sessionExerciseId:uuid_(),slotId:item.slotId,exerciseId:exercise.id,substitutionFor:'',name:exercise.name,movementFamily:movementFamily_(exercise),equipment:exercise.equipment,measureUnit:exercise.measureUnit||'reps',weightConvention:exercise.weightConvention||'',role:role,policy:policy,orderIndex:orderIndex,restSeconds:Number(item.restSeconds||90),increment:Number(item.increment||0),phase:'build',repMin:min,repMax:max,managed:true,programVersion:item.programVersion||'',configuredSets:count,safetyHold:Boolean(state.safetyHold),reason:reason,
    sets:Array.from({length:count},function(_,index){var target=policy==='strength-linear'?Math.max(min,Math.min(max,Number(state.repTarget||min))):Math.max(min,Math.min(max,Number(targets[index]||min)));return {index:index+1,plannedWeight:weight,plannedReps:target,plannedValue:target,actualWeight:weight,actualReps:'',actualValue:'',rir:'',status:state.safetyHold?'skipped':'pending'};})};
}

function progressManagedState_(state,exercise,result,response) {
  var sets=result.sets||[],next=Object.assign({},defaultExerciseState_(exercise,Object.assign({},result,{managed:true,sets:result.configuredSets||sets.length||1,startWeight:sets[0]?sets[0].plannedWeight:0})),state||{}),inputs={previousSessionId:next.lastSessionId||'',priorWeight:Number(next.workingWeight||0),repMin:Number(result.repMin||next.repMin||1),repMax:Number(result.repMax||next.repMax||1)};
  next.phase='build';next.heldForExposure=false;
  function finish(code){next.recommendationCode=code;next.recommendationInputsJson=json_(inputs);return next;}
  if(response.sharpOrElectric||response.radiating||Number(response.during||0)>=5||Number(response.after||0)>=5||Number(response.nextMorning||0)>=5){next.safetyHold=true;return finish('EXCLUDED');}
  if(next.safetyHold)return finish('SAFETY_HOLD');
  if(result.baselineAfterLogged)return finish('BUILD_REPS');
  var classification=classifyExposure_(result);inputs.classification=classification;
  if(classification==='held/unassessed')return finish('HELD');
  if(['incomplete','interrupted','equipment-limited','symptom-modified'].indexOf(classification)>=0)return finish('EXCLUDED');
  // A deliberate today-only change is the one exception to carrying the work forward.
  if(result.sessionOnlyAdjustment||result.sessionOnlyDose||result.sessionOnlyWeight)return finish('HELD');
  var dose=parseJson_(next.managedDoseJson,{}),min=Number(result.repMin||dose.repMin||1),max=Number(result.repMax||dose.repMax||min),step=Number(result.increment||exercise.increment||1),count=sets.length;
  var weights=sets.map(function(set){return Number(set.actualWeight);}),performed=Math.max.apply(null,weights);
  if(weights.some(function(weight){return !isFinite(weight)||weight<0;}))return finish('HELD');
  // The heaviest logged work set supplies the next load. Unequal loads remain valid history,
  // but all sets must use this load before earning an automatic load increase.
  next.workingWeight=performed;next.setCount=count;next.repMin=min;next.repMax=max;
  dose={sets:count,repMin:min,repMax:max,startWeight:performed};next.managedDoseJson=json_(dose);
  inputs.performedWeight=performed;inputs.baselineRule='heaviest logged work set';inputs.rirRecorded=sets.every(function(set){return set.rir!==''&&set.rir!=null;});
  var priorTargets=parseJson_(next.setTargetsJson,[]),newBaseline=Math.abs(performed-Number(inputs.priorWeight))>0.000001;var targets=sets.map(function(set,i){var observed=loggedSetValue_(set),prior=Number(priorTargets[i]||set.plannedValue||set.plannedReps||min);return Math.max(min,Math.min(max,newBaseline?observed:Math.max(observed,prior)));});
  next.setTargetsJson=json_(targets);next.repTarget=targets[0]||min;
  var adequate=(exercise.measureUnit||'reps')!=='reps'||sets.every(function(set){return set.rir===''||set.rir===null||set.rir===undefined||Number(set.rir)>=2;});
  var hitTarget=sets.every(function(set){return loggedSetValue_(set)>=Number(set.plannedValue===undefined?set.plannedReps:set.plannedValue);});
  if(result.policy==='fixed')return finish('HELD');
  if(!hitTarget||!adequate){next.upperConfirmations=0;next.underperformanceStreak=Number(next.underperformanceStreak||0)+1;inputs.repeatedMiss=next.underperformanceStreak>=2;return finish('ONE_LOWER_HOLD');}next.underperformanceStreak=0;
  var sameLoad=weights.every(function(weight){return weight===performed;}),mastered=sets.every(function(set){return loggedSetValue_(set)>=max;});
  if(sameLoad&&(result.policy==='strength-linear'||mastered)){
    next.upperConfirmations=Number(next.upperConfirmations||0)+1;
    if(next.upperConfirmations<Math.max(1,Number(exercise.progressionFrequency||1)))return finish('LARGE_JUMP_CONFIRM');
    inputs.nextWeight=Math.round((performed+step)*1000)/1000;inputs.increment=step;inputs.incrementPercent=performed>0?step/performed*100:0;next.workingWeight=inputs.nextWeight;next.upperConfirmations=0;next.repTarget=min;next.setTargetsJson=json_(Array.from({length:count},function(){return min;}));return finish('ADD_LOAD');
  }
  next.upperConfirmations=0;
  if(result.policy!=='strength-linear'){targets=targets.map(function(target){return Math.min(max,target+1);});next.setTargetsJson=json_(targets);next.repTarget=targets[0];}
  return finish('BUILD_REPS');
}

function validateWorkoutPayload_(payload) { assert_(payload && payload.sessionId, 'Session id is required.', 'SESSION_ID_REQUIRED'); assert_(payload.idempotencyKey, 'Idempotency key is required.', 'IDEMPOTENCY_REQUIRED'); assert_(Array.isArray(payload.exercises), 'Exercises must be supplied.', 'EXERCISES_REQUIRED'); payload.exercises.forEach(function (exercise) { assert_(exercise.exerciseId && Array.isArray(exercise.sets), 'Every exercise requires an id and sets.', 'SETS_REQUIRED'); exercise.sets.forEach(function (set) { if (set.status !== 'complete') return; assert_(set.actualWeight !== '' && set.actualWeight !== null && set.actualWeight !== undefined, 'Enter the weight for every completed set.', 'WEIGHT_REQUIRED'); assert_(set.actualReps !== '' && set.actualReps !== null && set.actualReps !== undefined, 'Enter reps for every completed set.', 'REPS_REQUIRED'); assert_(Number(set.actualWeight) >= 0, 'Completed set weight must be zero or greater.', 'WEIGHT_INVALID'); assert_(Number(set.actualReps) >= 0 && Number(set.actualReps) <= 1000, 'Completed work must be from 0 to 1000.', 'REPS_INVALID'); if (set.rir !== '' && set.rir !== null && set.rir !== undefined) assert_(Number(set.rir) >= 0 && Number(set.rir) <= 10, 'Reps left must be from 0 to 10.', 'RIR_INVALID'); }); }); return payload; }
function validateSessionResults_(payload, prescription) { validateWorkoutPayload_(payload); assert_(['complete','incomplete'].indexOf(payload.status) >= 0, 'Workout status must be complete or incomplete.', 'STATUS_INVALID'); var allowed = prescription.reduce(function (m,x) { m[x.sessionExerciseId || x.exerciseId] = x; return m; }, {}),seen={}; payload.exercises.forEach(function (x) { var identity=x.sessionExerciseId || x.exerciseId,p=allowed[identity],substituted=String(x.exerciseId)!==String(p.exerciseId); assert_(p, 'Submitted exercise is not part of this prescription.', 'EXERCISE_INJECTED'); assert_(!seen[identity], 'A prescribed exercise cannot appear twice.', 'EXERCISE_DUPLICATE');seen[identity]=true;if(substituted)assert_(String(x.substitutionFor)===String(p.exerciseId),'A replacement must reference the prescribed exercise.','SUBSTITUTION_INVALID'); assert_(x.sets.length === p.sets.length, 'Every prescribed set must be retained.', 'SET_COUNT_MISMATCH'); x.sets.forEach(function (set,i) { if(substituted){assert_(Number(set.plannedWeight)>=0&&Number(set.plannedReps)>=0&&Number(set.plannedReps)<=10000,'Replacement prescription is invalid.','PRESCRIPTION_MUTATED');}else assert_(Number(set.plannedWeight) === Number(p.sets[i].plannedWeight) && Number(set.plannedReps) === Number(p.sets[i].plannedReps), 'Planned prescription cannot be rewritten.', 'PRESCRIPTION_MUTATED'); }); }); return payload; }
function nextRotationIndex_(current, total) { assert_(Number(total) > 0, 'Rotation has no sessions.', 'EMPTY_ROTATION'); return (Number(current || 0) + 1) % Number(total); }
function validateCardioPayload_(payload, allowZero) { assert_(payload && payload.sessionId && payload.idempotencyKey, 'Session and request key are required.', 'CARDIO_INVALID'); assert_(['Treadmill','Cycle','Elliptical','Walk','Other'].indexOf(payload.activity) >= 0, 'Choose an available cardio activity.', 'ACTIVITY_INVALID'); var duration = Number(payload.durationMinutes); assert_((allowZero && duration === 0) || (duration >= 1 && duration <= 300), allowZero ? 'Duration must be from 0 to 300 minutes.' : 'Duration must be from 1 to 300 minutes.', 'DURATION_INVALID'); assert_(['easy','moderate'].indexOf(payload.effort) >= 0, 'Effort must be easy or moderate.', 'EFFORT_INVALID'); return payload; }
function validateSymptomResponse_(value) { value = value || {}; ['during','after','nextMorning'].forEach(function (key) { if (value[key] === '' || value[key] === undefined) return; assert_(Number(value[key]) >= 0 && Number(value[key]) <= 10, 'Discomfort ratings must be from 0 to 10.', 'SYMPTOM_INVALID'); }); return value; }
function applyExerciseSettingsSnapshot_(state, exercise, snapshot) { var s=Object.assign({},state), e=Object.assign({},exercise); Object.keys(snapshot||{}).forEach(function(k){ if(Object.prototype.hasOwnProperty.call(s,k))s[k]=snapshot[k]; if(Object.prototype.hasOwnProperty.call(e,k))e[k]=snapshot[k]; }); return {state:s,exercise:e}; }
function warmupGuidance_() { return []; }
function hingeProgressionDecision_(state) { return Object.assign({}, state); }
