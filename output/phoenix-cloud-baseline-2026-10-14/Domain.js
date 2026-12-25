'use strict';

function roundToIncrement_(weight, increment) { var step = Number(increment) > 0 ? Number(increment) : 1; return Math.max(0, Math.round(Number(weight || 0) / step) * step); }
function progressionStateKey_(exerciseId, role, policy) { return [exerciseId, role || 'accessory', policy || 'double-progression'].join('|'); }
function movementFamily_(exercise) { return String(exercise.movementFamily || exercise.kind || '').toLowerCase(); }

function roleDefaults_(role, phase) {
  var t = PHOENIX.TRAINING, calibration = phase === 'calibration';
  if (role === 'primary') return calibration ? { sets:t.PRIMARY_CALIBRATION_SETS, repMin:t.PRIMARY_CALIBRATION_REPS, repMax:t.PRIMARY_CALIBRATION_REPS, restSeconds:150, policy:'double-progression' } : { sets:t.PRIMARY_WORK_SETS, repMin:t.PRIMARY_REP_MIN, repMax:t.PRIMARY_REP_MAX, restSeconds:150, policy:'double-progression' };
  if (role === 'secondary') return { sets:calibration ? t.SECONDARY_RETURN_SETS : t.SECONDARY_WORK_SETS, repMin:t.SECONDARY_REP_MIN, repMax:t.SECONDARY_REP_MAX, restSeconds:120, policy:'double-progression' };
  return { sets:t.ACCESSORY_SETS, repMin:t.ACCESSORY_REP_MIN, repMax:t.ACCESSORY_REP_MAX, restSeconds:75, policy:'double-progression' };
}

var RECOMMENDATION_COPY_ = Object.freeze({
  GETTING_STARTED:'Use a comfortable load and repeat it before adding work.',
  BUILD_VOLUME:'Your recent sets were controlled. Add a third set at the same weight.',
  BUILD_REPS:'Keep the weight and build toward the top of the range in each set.',
  ADD_LOAD:'You reached the top of the range with reps left. Add the smallest available load and rebuild from the lower range.',
  LARGE_JUMP_CONFIRM:'The next available increase is large. Repeat the upper range before increasing.',
  ONE_LOWER_HOLD:'One lower result does not change the plan.',
  RESET_LOAD:'Two comparable attempts were below target. Reduce the load and rebuild.',
  EXCLUDED:'This exposure does not count as a failed attempt.',
  MISSING_RIR:'Reps left was not recorded, so the prescription stays the same.',
  HELD:'Progression is held for this exposure.',
  CALIBRATE_SUBSTITUTION:'This variation starts its own calibration before load progresses.'
  ,STRENGTH_BRIDGE:'The next weight jump is large. Keep this load and build to six reps per set before increasing.'
  ,SAFETY_HOLD:'Progression is held after reported discomfort. Modify or replace this exercise before continuing.'
  ,MINIMUM_LOAD:'Already at the minimum available load. Keep it light or choose an easier variation; do not force the target.'
});
function recommendation_(code, inputs) { return { code:code, message:RECOMMENDATION_COPY_[code] || RECOMMENDATION_COPY_.BUILD_REPS, inputs:inputs || {} }; }

function defaultExerciseState_(exercise, item) {
  item = item || {}; var role = item.role || (item.warmup ? 'primary' : 'accessory'); var phase = item.calibration === false ? 'build' : 'calibration'; var d = roleDefaults_(role, phase); var policy = item.policy || d.policy;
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
  var requiresRir=(result.measureUnit||'reps')==='reps'&&result.policy!=='timed';if (requiresRir&&sets.some(function (set) { return set.rir === '' || set.rir === null || set.rir === undefined; })) return 'held/unassessed';
  var minimum = Number(result.repMin || (sets[0] && sets[0].plannedReps) || 0); return sets.every(function (set) { return Number(set.actualReps) >= minimum; }) ? 'comparable success' : 'legitimate underperformance';
}
function allSetsAtLeast_(sets, target) { return sets.length > 0 && sets.every(function (set) { return set.status === 'complete' && Number(set.actualReps) >= Number(target); }); }
function allSetsRirAtLeast_(sets, target) { return sets.length > 0 && sets.every(function (set) { return set.rir !== '' && set.rir !== null && set.rir !== undefined && Number(set.rir) >= Number(target); }); }

function progressExerciseState_(state, exercise, result, symptomResponse) {
  if((state&&state.managedDoseJson)||(result&&result.managed)||(result&&result.policy==='strength-linear'))return progressManagedState_(state,exercise,result||{},symptomResponse||{});
  result = result || {}; var next = Object.assign({}, state || defaultExerciseState_(exercise, result)); var sets = Array.isArray(result.sets) ? result.sets : [];
  var worsened = symptomResponse && (symptomResponse.sharpOrElectric || symptomResponse.radiating || Number(symptomResponse.during || 0) >= 5 || Number(symptomResponse.after || 0) >= 5 || Number(symptomResponse.nextMorning || 0) >= 5);
  if (worsened) result = Object.assign({}, result, { exposureClass:'symptom-modified' });
  var classification = classifyExposure_(result); var inputs = { classification:classification, priorWeight:Number(next.workingWeight || 0), repMin:Number(next.repMin || result.repMin || 0), repMax:Number(next.repMax || result.repMax || 0), previousSessionId:next.lastSessionId || '' };
  if (classification === 'held/unassessed') { var missing = (result.measureUnit||'reps')==='reps'&&sets.some(function (set) { return set.status === 'complete' && (set.rir === '' || set.rir === null || set.rir === undefined); }); next.recommendationCode = missing ? 'MISSING_RIR' : 'HELD'; next.recommendationInputsJson = json_(inputs); next.heldForExposure = false; return next; }
  if (['incomplete','interrupted','equipment-limited','symptom-modified'].indexOf(classification) >= 0) { if (worsened) next.safetyHold = true; next.recommendationCode = 'EXCLUDED'; next.recommendationInputsJson = json_(inputs); next.heldForExposure = false; return next; }
  var performedWeight = Number((sets[sets.length - 1] || {}).actualWeight || next.workingWeight || 0); if (!result.sessionOnlyWeight) next.workingWeight = roundToIncrement_(performedWeight, exercise.increment);
  if (classification === 'legitimate underperformance') { next.underperformanceStreak = Number(next.underperformanceStreak || 0) + 1; next.upperConfirmations = 0; if (next.underperformanceStreak >= PHOENIX.TRAINING.RESET_AFTER_UNDERPERFORMANCES) { next.workingWeight = roundToIncrement_(Number(next.workingWeight || performedWeight) * (1 - PHOENIX.TRAINING.RESET_PERCENT), exercise.increment); next.repTarget = Number(next.repMin || 1); next.underperformanceStreak = 0; next.recommendationCode = 'RESET_LOAD'; } else next.recommendationCode = 'ONE_LOWER_HOLD'; next.recommendationInputsJson = json_(inputs); return next; }
  next.underperformanceStreak = 0; var adequateRir = (result.measureUnit||'reps')!=='reps'||result.policy==='timed'||allSetsRirAtLeast_(sets, PHOENIX.TRAINING.MIN_RIR); var atUpper = allSetsAtLeast_(sets, Number(next.repMax || result.repMax || next.repTarget || 0));
  if (next.phase === 'calibration') { if (!adequateRir) { next.recommendationCode = 'GETTING_STARTED'; next.recommendationInputsJson = json_(inputs); return next; } next.stableExposures = Number(next.stableExposures || next.calibrationStep || 0) + 1; next.calibrationStep = next.stableExposures; if (next.stableExposures >= PHOENIX.TRAINING.PRIMARY_GRADUATION_EXPOSURES) { var d = roleDefaults_(next.role, 'build'); next.phase = 'build'; next.setCount = d.sets; next.repMin = d.repMin; next.repMax = d.repMax; next.repTarget = d.repMin; next.recommendationCode = 'BUILD_VOLUME'; } else next.recommendationCode = 'GETTING_STARTED'; next.recommendationInputsJson = json_(inputs); return next; }
  if (!adequateRir || !atUpper) { if (adequateRir && allSetsAtLeast_(sets, next.repTarget)) next.repTarget = Math.min(Number(next.repMax), Number(next.repTarget) + 1); next.recommendationCode = 'BUILD_REPS'; next.recommendationInputsJson = json_(inputs); return next; }
  var large = Number(exercise.increment || 0) >= PHOENIX.TRAINING.LARGE_JUMP_KG; next.upperConfirmations = Number(next.upperConfirmations || 0) + 1; if (large && next.upperConfirmations < PHOENIX.TRAINING.LARGE_JUMP_CONFIRMATIONS) { next.recommendationCode = 'LARGE_JUMP_CONFIRM'; next.recommendationInputsJson = json_(inputs); return next; }
  next.workingWeight = roundToIncrement_(Number(next.workingWeight || performedWeight) + Number(exercise.increment || 1), exercise.increment); next.repTarget = Number(next.repMin || 1); next.upperConfirmations = 0; next.recommendationCode = 'ADD_LOAD'; next.recommendationInputsJson = json_(inputs); return next;
}

function buildPrescription_(template, exercisesById, statesById, options) {
  assert_(template && Array.isArray(template.items), 'Workout template is invalid.', 'TEMPLATE_INVALID');
  return template.items.map(function (item, orderIndex) { var exercise = exercisesById[item.exerciseId]; assert_(exercise, 'Exercise not found: ' + item.exerciseId, 'EXERCISE_NOT_FOUND');
    if(item.managed||item.policy==='strength-linear')return managedPrescription_(template,item,exercise,statesById,orderIndex,options||{});
    var role = item.role || (item.warmup ? 'primary' : 'accessory'), policy = item.policy || 'double-progression'; var state = statesById[progressionStateKey_(exercise.id, role, policy)] || statesById[exercise.id] || defaultExerciseState_(exercise, item); var d = roleDefaults_(role, state.phase), count = Number(item.sets || state.setCount || d.sets), repMin = Number(item.repMin || state.repMin || d.repMin), repMax = Number(item.repMax || state.repMax || d.repMax), target = Number(state.repTarget || repMin), weight = Number(state.workingWeight || item.startWeight || 0); return { sessionExerciseId:uuid_(), slotId:item.slotId || template.id + '-' + (orderIndex + 1), exerciseId:exercise.id, substitutionFor:'', name:exercise.name, movementFamily:movementFamily_(exercise), equipment:exercise.equipment, measureUnit:exercise.measureUnit || 'reps', weightConvention:exercise.weightConvention || '', role:role, policy:policy, orderIndex:orderIndex, restSeconds:Number(item.restSeconds || d.restSeconds), phase:state.phase, repMin:repMin, repMax:repMax, reason:recommendation_(state.recommendationCode || 'GETTING_STARTED', parseJson_(state.recommendationInputsJson, {})), sets:Array.from({length:count}, function (_, index) { return { index:index + 1, plannedWeight:weight, plannedReps:target, actualWeight:weight, actualReps:'', rir:'', status:'pending' }; }) }; });
}

function normalizeStartingLoad_(exercise,value) {
  var weight=Number(value);assert_(isFinite(weight)&&weight>=0&&weight<=1000,'Starting weight must be from 0 to 1000 kg.','WEIGHT_INVALID');
  if(exercise.weightConvention==='barbell-total') {
    var bar=Number(exercise.barWeight||20), step=Number(exercise.increment||10);
    assert_(weight>=bar,'Barbell weight includes the bar and must be at least '+bar+' kg.','BAR_WEIGHT_MINIMUM');
    assert_(Math.abs((weight-bar)/step-Math.round((weight-bar)/step))<0.000001,'Barbell totals must be '+bar+' kg plus '+step+' kg steps.','LOAD_NOT_AVAILABLE');
  }
  return weight;
}

function managedPrescription_(template,item,exercise,states,orderIndex,options) {
  var role=item.role||'accessory',policy=item.policy||'double-progression',key=progressionStateKey_(exercise.id,role,policy),state=states[key]||defaultExerciseState_(exercise,item), stage=options.introStage===undefined?2:Number(options.introStage),count=Number(item.sets||2),min=Number(item.repMin||1),max=Number(item.repMax||min),introSetStages=Array.isArray(item.introSetStages)?item.introSetStages:[],introExposureCount=Math.max(Number(state.introExposureCount||0),Number(options.exposureCounts&&options.exposureCounts[key]||0));
  if(introSetStages.length)stage=introExposureCount<3?0:introExposureCount<6?1:2;
  // New exercises begin gently. Completed exposures, including held loads,
  // must not restart the program's completed volume introduction.
  if(!introSetStages.length&&stage===2&&state.phase==='calibration'&&!(options.programExercises&&options.programExercises[key])&&(options.exposureCounts?Number(options.exposureCounts[key]||0)<2:!state.lastSessionId))stage=Math.min(2,Number(state.stableExposures||0));
  if(introSetStages.length&&introExposureCount<introSetStages.length)count=Math.min(count,Number(introSetStages[introExposureCount]||count));else if(stage===0)count=role==='primary'?Math.min(count,2):1;else if(stage===1)count=Math.min(count,2);
  var targets=parseJson_(state.setTargetsJson,[]),weight=Number(state.workingWeight===undefined?item.startWeight||0:state.workingWeight),reason=state.safetyHold?{code:'SAFETY_HOLD',message:'Progression is held after reported discomfort. Modify or replace this exercise; use Settings to restart only when appropriate.',inputs:{}}:stage<2?{code:'INTRODUCTION',message:introSetStages.length?'Introduction: use the current set ramp at 8 reps with about 2 good reps left. Loads stay the same.':stage===0?'Introduction: keep about 4 good reps left. Loads stay the same.':'Introduction: keep about 3 good reps left. Loads stay the same.',inputs:{introStage:stage,introExposureCount:introExposureCount}}:recommendation_(state.recommendationCode||'BUILD_REPS',parseJson_(state.recommendationInputsJson,{}));
  return {sessionExerciseId:uuid_(),slotId:item.slotId,exerciseId:exercise.id,substitutionFor:'',name:exercise.name,movementFamily:movementFamily_(exercise),equipment:exercise.equipment,measureUnit:exercise.measureUnit||'reps',weightConvention:exercise.weightConvention||'',role:role,policy:policy,orderIndex:orderIndex,restSeconds:Number(item.restSeconds||90),phase:stage<2?'calibration':'build',repMin:min,repMax:policy==='strength-linear'?Math.max(max,Number(state.repTarget||min)):max,managed:true,introStage:stage,introSetStages:introSetStages,introExposureCount:introExposureCount,programVersion:item.programVersion||'',configuredSets:Number(item.sets||2),safetyHold:Boolean(state.safetyHold),reason:reason,
    sets:Array.from({length:count},function(_,index){var target=stage<2?min:policy==='strength-linear'?Number(state.repTarget||min):Math.max(min,Math.min(max,Number(targets[index]||min)));return {index:index+1,plannedWeight:weight,plannedReps:target,plannedValue:target,actualWeight:weight,actualReps:'',actualValue:'',rir:'',status:state.safetyHold?'skipped':'pending'};})};
}

function progressManagedState_(state,exercise,result,response) {
  var sets=result.sets||[],next=Object.assign({},state&&state.managedDoseJson?state:defaultExerciseState_(exercise,Object.assign({},result,{managed:true,sets:result.configuredSets||sets.length||1,startWeight:sets[0]&&sets[0].plannedWeight||0}))),inputs={previousSessionId:next.lastSessionId||''};
  function finish(code){next.recommendationCode=code;next.recommendationInputsJson=json_(inputs);return next;}
  if(response.sharpOrElectric||response.radiating||Number(response.during||0)>=5||Number(response.after||0)>=5||Number(response.nextMorning||0)>=5){next.safetyHold=true;return finish('EXCLUDED');}
  if(next.safetyHold)return finish('SAFETY_HOLD');
  var classification=classifyExposure_(result);inputs.classification=classification;
  if(Array.isArray(result.introSetStages)&&result.introSetStages.length&&['comparable success','legitimate underperformance'].indexOf(classification)>=0)next.introExposureCount=Number(next.introExposureCount||0)+1;
  if(classification==='held/unassessed')return finish(result.holdProgression?'HELD':'MISSING_RIR');
  if(['incomplete','interrupted','equipment-limited','symptom-modified'].indexOf(classification)>=0)return finish('EXCLUDED');
  // Calibration requires controlled work; an incomplete/under-target exposure cannot graduate.
  var adequate=(exercise.measureUnit||'reps')!=='reps'||allSetsRirAtLeast_(sets,2);
  if(result.introStage<2||next.phase==='calibration') {
    if(classification!=='comparable success'||!adequate)return finish('GETTING_STARTED');
    next.stableExposures=Number(next.stableExposures||0)+1;next.calibrationStep=next.stableExposures;
    if(next.stableExposures>=2)next.phase='build';return finish(next.phase==='build'?'BUILD_VOLUME':'GETTING_STARTED');
  }
  var planned=Number(sets[0]&&sets[0].plannedWeight||0),weights=sets.map(function(set){return Number(set.actualWeight);});
  if(result.sessionOnlyAdjustment||result.sessionOnlyDose||result.sessionOnlyWeight||weights.some(function(weight){return !isFinite(weight)||weight!==planned;})||Math.abs(planned-Number(next.workingWeight))>0.000001)return finish('HELD');
  var hitTarget=sets.every(function(set){return Number(set.actualReps)>=Number(set.plannedValue===undefined?set.plannedReps:set.plannedValue);});
  var dose=parseJson_(next.managedDoseJson,{}),min=Number(result.repMin||dose.repMin),max=Number(result.repMax||dose.repMax),step=Number(exercise.increment||1);
  if(!hitTarget||!adequate) {
    next.underperformanceStreak=Number(next.underperformanceStreak||0)+1;
    if(next.underperformanceStreak<2)return finish('ONE_LOWER_HOLD');
    var floor=exercise.weightConvention==='barbell-total'?Number(exercise.barWeight||20):exercise.weightConvention==='dumbbell-each'?(Number(dose.startWeight||0)%step||step):Math.max(0,Number(dose.startWeight||0)%step),reduced=floor+Math.floor((Number(next.workingWeight)*0.9-floor+0.000001)/step)*step;
    reduced=Math.max(floor,Math.min(Number(next.workingWeight)-step,reduced));next.underperformanceStreak=0;next.upperConfirmations=0;
    if(reduced>=Number(next.workingWeight))return finish('MINIMUM_LOAD');
    next.workingWeight=reduced;next.repTarget=Number(dose.repMin||min);next.setTargetsJson=json_(Array.from({length:Math.max(Number(next.setCount||0),sets.length)},function(){return min;}));return finish('RESET_LOAD');
  }
  next.underperformanceStreak=0;
  if(result.policy==='fixed')return finish('HELD');
  if(result.policy==='strength-linear') {
    var base=Number(dose.repMin||5),bridge=base+1;
    if(step/Math.max(1,Number(next.workingWeight))>0.05&&Number(next.repTarget)<bridge){next.repTarget=bridge;next.upperConfirmations=0;return finish('STRENGTH_BRIDGE');}
    next.upperConfirmations=Number(next.upperConfirmations||0)+1;
    if(next.upperConfirmations<Math.max(1,Number(exercise.progressionFrequency||1)))return finish('LARGE_JUMP_CONFIRM');
    next.upperConfirmations=0;
    next.workingWeight=Math.round((Number(next.workingWeight)+step)*1000)/1000;next.repTarget=base;return finish('ADD_LOAD');
  }
  var targets=parseJson_(next.setTargetsJson,[]), count=Math.max(Number(next.setCount||0),Number(result.configuredSets||0),sets.length);
  while(targets.length<count)targets.push(min);
  // Each set advances independently; fewer-set slots cannot credit an unperformed set.
  var mastered=sets.every(function(set){return Number(set.actualReps)>=max;})&&targets.slice(sets.length,count).every(function(target){return Number(target)>=max;});
  if(mastered) {
    next.upperConfirmations=Number(next.upperConfirmations||0)+1;
    if(next.upperConfirmations<Math.max(1,Number(exercise.progressionFrequency||1)))return finish('LARGE_JUMP_CONFIRM');
    next.workingWeight=Math.round((Number(next.workingWeight)+step)*1000)/1000;next.upperConfirmations=0;next.setTargetsJson=json_(Array.from({length:count},function(){return min;}));next.repTarget=min;return finish('ADD_LOAD');
  }
  sets.forEach(function(set,index){targets[index]=Math.min(max,Math.max(min,Number(targets[index]||min))+1);});next.setTargetsJson=json_(targets);next.repTarget=targets[0];return finish('BUILD_REPS');
}

function validateWorkoutPayload_(payload) { assert_(payload && payload.sessionId, 'Session id is required.', 'SESSION_ID_REQUIRED'); assert_(payload.idempotencyKey, 'Idempotency key is required.', 'IDEMPOTENCY_REQUIRED'); assert_(Array.isArray(payload.exercises), 'Exercises must be supplied.', 'EXERCISES_REQUIRED'); payload.exercises.forEach(function (exercise) { assert_(exercise.exerciseId && Array.isArray(exercise.sets), 'Every exercise requires an id and sets.', 'SETS_REQUIRED'); exercise.sets.forEach(function (set) { if (set.status !== 'complete') return; assert_(set.actualWeight !== '' && set.actualWeight !== null && set.actualWeight !== undefined, 'Enter the weight for every completed set.', 'WEIGHT_REQUIRED'); assert_(set.actualReps !== '' && set.actualReps !== null && set.actualReps !== undefined, 'Enter reps for every completed set.', 'REPS_REQUIRED'); assert_(Number(set.actualWeight) >= 0, 'Completed set weight must be zero or greater.', 'WEIGHT_INVALID'); assert_(Number(set.actualReps) >= 0 && Number(set.actualReps) <= 1000, 'Completed work must be from 0 to 1000.', 'REPS_INVALID'); if (set.rir !== '' && set.rir !== null && set.rir !== undefined) assert_(Number(set.rir) >= 0 && Number(set.rir) <= 10, 'Reps left must be from 0 to 10.', 'RIR_INVALID'); }); }); return payload; }
function validateSessionResults_(payload, prescription) { validateWorkoutPayload_(payload); assert_(['complete','incomplete'].indexOf(payload.status) >= 0, 'Workout status must be complete or incomplete.', 'STATUS_INVALID'); var allowed = prescription.reduce(function (m,x) { m[x.sessionExerciseId || x.exerciseId] = x; return m; }, {}),seen={}; payload.exercises.forEach(function (x) { var identity=x.sessionExerciseId || x.exerciseId,p=allowed[identity],substituted=String(x.exerciseId)!==String(p.exerciseId); assert_(p, 'Submitted exercise is not part of this prescription.', 'EXERCISE_INJECTED'); assert_(!seen[identity], 'A prescribed exercise cannot appear twice.', 'EXERCISE_DUPLICATE');seen[identity]=true;if(substituted)assert_(String(x.substitutionFor)===String(p.exerciseId),'A replacement must reference the prescribed exercise.','SUBSTITUTION_INVALID'); assert_(x.sets.length === p.sets.length, 'Every prescribed set must be retained.', 'SET_COUNT_MISMATCH'); x.sets.forEach(function (set,i) { if(substituted){assert_(Number(set.plannedWeight)>=0&&Number(set.plannedReps)>=0&&Number(set.plannedReps)<=10000,'Replacement prescription is invalid.','PRESCRIPTION_MUTATED');}else assert_(Number(set.plannedWeight) === Number(p.sets[i].plannedWeight) && Number(set.plannedReps) === Number(p.sets[i].plannedReps), 'Planned prescription cannot be rewritten.', 'PRESCRIPTION_MUTATED'); }); }); return payload; }
function nextRotationIndex_(current, total) { assert_(Number(total) > 0, 'Rotation has no sessions.', 'EMPTY_ROTATION'); return (Number(current || 0) + 1) % Number(total); }
function validateCardioPayload_(payload, allowZero) { assert_(payload && payload.sessionId && payload.idempotencyKey, 'Session and request key are required.', 'CARDIO_INVALID'); assert_(['Treadmill','Cycle','Elliptical','Walk','Other'].indexOf(payload.activity) >= 0, 'Choose an available cardio activity.', 'ACTIVITY_INVALID'); var duration = Number(payload.durationMinutes); assert_((allowZero && duration === 0) || (duration >= 1 && duration <= 300), allowZero ? 'Duration must be from 0 to 300 minutes.' : 'Duration must be from 1 to 300 minutes.', 'DURATION_INVALID'); assert_(['easy','moderate'].indexOf(payload.effort) >= 0, 'Effort must be easy or moderate.', 'EFFORT_INVALID'); return payload; }
function validateSymptomResponse_(value) { value = value || {}; ['during','after','nextMorning'].forEach(function (key) { if (value[key] === '' || value[key] === undefined) return; assert_(Number(value[key]) >= 0 && Number(value[key]) <= 10, 'Discomfort ratings must be from 0 to 10.', 'SYMPTOM_INVALID'); }); return value; }
function applyExerciseSettingsSnapshot_(state, exercise, snapshot) { var s=Object.assign({},state), e=Object.assign({},exercise); Object.keys(snapshot||{}).forEach(function(k){ if(Object.prototype.hasOwnProperty.call(s,k))s[k]=snapshot[k]; if(Object.prototype.hasOwnProperty.call(e,k))e[k]=snapshot[k]; }); return {state:s,exercise:e}; }
function warmupGuidance_() { return []; }
function hingeProgressionDecision_(state) { return Object.assign({}, state); }
