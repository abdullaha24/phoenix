'use strict';

function doGet() {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle(PHOENIX.APP_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

function include_(filename) { return HtmlService.createHtmlOutputFromFile(filename).getContent(); }

function bootstrapApp() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('bootstrap');
  if (cached && JSON.parse(cached).behaviorVersion===PHOENIX.BEHAVIOR_VERSION) return JSON.parse(cached);
  ensureRecompInstallation_();
  ensureFlexibleInstallation_();
  var result = buildBootstrap_();
  cacheBootstrap_(cache, result);
  return result;
}

function cacheBootstrap_(cache, result) {
  try {
    var serialized = JSON.stringify(result);
    // Apps Script limits one cache value to 100 KB. Keep headroom for
    // encoding differences and treat this cache as the optional optimization
    // it is: an oversized bootstrap must still be returned to the client.
    if (Utilities.newBlob(serialized).getBytes().length > 95 * 1024) return false;
    cache.put('bootstrap', serialized, PHOENIX.CACHE_SECONDS);
    return true;
  } catch (error) {
    console.warn('Phoenix bootstrap cache skipped: ' + (error && error.message ? error.message : String(error)));
    return false;
  }
}

function ensureRecompInstallation_() {
  var spreadsheet=getSpreadsheet_();
  var revision=PHOENIX.PROGRAM_REVISION||PHOENIX.PROGRAM_VERSION;
  if(setupRecords_(spreadsheet,PHOENIX.SHEETS.META).some(function(row){return row.key==='installedProgramRevision'&&String(row.value)===revision;}))return;
  withWriteLock_(function(){Object.keys(PHOENIX.HEADERS).forEach(function(name){ensureSheet_(spreadsheet,name,PHOENIX.HEADERS[name]);});installRecompProgram_(spreadsheet);});
}

function programIntroCount_(sessions) {
  return sessions.filter(function(row){return row.status==='complete'&&!row.deletedAt&&parseJson_(row.prescriptionJson,[]).some(function(item){return item.programVersion===PHOENIX.PROGRAM_VERSION;});}).length;
}

function originalProgramExerciseKeys_() {
  var keys={};seedTemplates_().forEach(function(template){parseJson_(template.itemsJson,[]).forEach(function(item){keys[progressionStateKey_(item.exerciseId,item.role,item.policy)]=true;});});return keys;
}

// Volume exposure counts are separate from load-calibration evidence and survive load resets.
function completedExerciseExposures_(sessions,setLogs) {
  var counts={};sessions.filter(function(row){return row.status==='complete'&&!row.deletedAt;}).forEach(function(row){
    var draft=parseJson_(row.draftJson,null),items=Array.isArray(setLogs)?setLogs.filter(function(set){return String(set.sessionId)===String(row.id);}):draft&&Array.isArray(draft.exercises)?draft.exercises:parseJson_(row.prescriptionJson,[]),seen={};
    items.forEach(function(item){var key=progressionStateKey_(item.exerciseId,item.role,item.policy);if(seen[key])return;
      var work=Array.isArray(setLogs)?[item]:item.sets||[];
      if((Array.isArray(setLogs)||draft)&&!work.some(function(set){var value=set.actualValue===undefined?set.actualReps:set.actualValue;return(set.status==='complete'||set.attemptStatus==='logged')&&value!==''&&value!==null&&value!==undefined;}))return;
      seen[key]=true;counts[key]=Number(counts[key]||0)+1;
    });
  });return counts;
}

function programIntroStage_(sessions) {
  var count=programIntroCount_(sessions);
  return 2;
}

function buildBootstrap_() {
  var context=requestContext_(), meta=contextMeta_(context);
  var templates = contextRecords_(context,PHOENIX.SHEETS.TEMPLATES).map(function(row){return Object.assign(cleanRecord_(row),{sequence:Number(row.sequence),version:Number(row.version||1),items:parseJson_(row.itemsJson,[])});}).filter(function(row){return !row.archivedAt;});
  var templateMap=templates.reduce(function(map,row){map[row.id]=row;return map;},{});
  var rotationEntries=contextRecords_(context,PHOENIX.SHEETS.ROTATION).map(function(row){return Object.assign(cleanRecord_(row),{position:Number(row.position),version:Number(row.version||1),active:String(row.active).toLowerCase()!=='false'});}).filter(function(row){return row.active&&templateMap[row.workoutId];}).sort(function(a,b){return a.position-b.position;});
  if(!rotationEntries.length) rotationEntries=templates.sort(function(a,b){return a.sequence-b.sequence;}).map(function(row,index){return{id:'legacy-'+row.id,workoutId:row.id,position:index,active:true,version:1};});
  assert_(templates.length, 'No rotation templates exist. Run setupProject().', 'NO_TEMPLATES');
  var rotationIndex = Number(meta[PHOENIX.ROTATION_KEY] || 0) % rotationEntries.length;
  var activeId = meta[PHOENIX.ACTIVE_SESSION_KEY] || '';
  var active = activeId ? contextRecords_(context,PHOENIX.SHEETS.SESSIONS).find(function (row) { return String(row.id) === activeId && row.status === 'active'; }) : null;
  var stateRows=contextRecords_(context,PHOENIX.SHEETS.STATE).map(function(row){return cleanRecord_(row);});
  var stateMap = stateRows.reduce(function (map, row) { map[row.stateKey || row.exerciseId] = row; if (!map[row.exerciseId]) map[row.exerciseId] = row; return map; }, {});
  var exercises=contextRecords_(context,PHOENIX.SHEETS.EXERCISES).map(function(row){var clean=cleanRecord_(row);return Object.assign({},clean,{version:Number(clean.version||1),barWeight:Number(clean.barWeight||0),increment:Number(clean.increment||1),active:String(clean.active).toLowerCase()!=='false'&&!clean.archivedAt,muscleTags:parseJson_(clean.muscleTagsJson,[]),searchTags:parseJson_(clean.searchTagsJson,[]),measureUnit:clean.measureUnit||'reps',laterality:clean.laterality||'bilateral',weightConvention:clean.weightConvention||''});});
  var rotation=rotationEntries.map(function(entry){var template=templateMap[entry.workoutId];return Object.assign(publicTemplate_(template),{rotationEntryId:entry.id,rotationVersion:entry.version,position:entry.position});});
  return {
    appName: PHOENIX.APP_NAME,
    behaviorVersion:PHOENIX.BEHAVIOR_VERSION,
    programIntroCompleted:programIntroCount_(contextRecords_(context,PHOENIX.SHEETS.SESSIONS)),
    revision: Number(meta[PHOENIX.APP_REVISION_KEY]||1),
    settings: contextRecords_(context,PHOENIX.SHEETS.SETTINGS).reduce(function(map,row){map[row.key]=parseJson_(row.valueJson,row.valueJson);return map;},{}),
    nextSession: rotation[rotationIndex],
    nextPrescription: rotation[rotationIndex].kind==='strength'?buildPrescription_(rotation[rotationIndex],exercises.reduce(function(map,ex){map[ex.id]=ex;return map;},{}),stateMap,{introStage:programIntroStage_(contextRecords_(context,PHOENIX.SHEETS.SESSIONS)),programExercises:originalProgramExerciseKeys_(),exposureCounts:completedExerciseExposures_(contextRecords_(context,PHOENIX.SHEETS.SESSIONS),contextRecords_(context,PHOENIX.SHEETS.SETS))}):rotation[rotationIndex].items,
    rotation: rotation,
    workouts: templates.map(publicTemplate_),
    rotationEntries: rotationEntries,
    rotationIndex:rotationIndex,
    rotationVersion:Number(meta[PHOENIX.ROTATION_VERSION_KEY]||1),
    rotationCursor:rotationEntries[rotationIndex]?rotationEntries[rotationIndex].id:'',
    activeSession: active ? publicSession_(active) : null,
    exercises: exercises.map(function (exercise) { return Object.assign({}, exercise, { states:stateRows.filter(function (s) { return s.exerciseId === exercise.id; }), state:stateMap[exercise.id] || null }); }),
    progress: progressSummary_(context),
    recentHistory: history_(50,context),
    deletedHistory: deletedHistory_(20,context)
  };
}

function publicTemplate_(template) {
  return { id: template.id, name: template.name, kind: template.kind, sequence: template.sequence, version:Number(template.version||1), archivedAt:template.archivedAt||'', items: template.items||parseJson_(template.itemsJson,[]) };
}

function publicSession_(row) {
  return {
    id: row.id,
    templateId: row.templateId,
    templateName: row.templateName,
    kind: row.kind,
    status: row.status,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    revision: Number(row.revision || 1),
    deletedAt: row.deletedAt || '', symptoms: parseJson_(row.symptomJson, {}),
    prescription: parseJson_(row.prescriptionJson, []), draft:parseJson_(row.draftJson,null), draftVersion:Number(row.draftVersion||0), entityVersion:Number(row.entityVersion||row.revision||1)
  };
}

function startSession(request) {
  request = request || {};
  assert_(request.idempotencyKey, 'A start request key is required.', 'IDEMPOTENCY_REQUIRED');
  return withWriteLock_(function () {
    var duplicate = findIdempotent_(request.idempotencyKey);
    if (duplicate) return duplicate;
    ensureRevision_(request.expectedRevision);
    var meta = metaMap_();
    var activeId = meta[PHOENIX.ACTIVE_SESSION_KEY] || '';
    if (activeId) {
      var existing = records_(PHOENIX.SHEETS.SESSIONS).find(function (row) { return String(row.id) === activeId && row.status === 'active'; });
      if (existing) {
        var existingResult = { ok: true, resumed: true, session: publicSession_(existing), revision: appRevision_() };
        rememberIdempotent_(request.idempotencyKey, existingResult);
        return existingResult;
      }
    }
    var templates = templates_().filter(function(row){return !row.archivedAt;});
    var templateMap=templates.reduce(function(map,row){map[row.id]=row;return map;},{}), rotationRows=records_(PHOENIX.SHEETS.ROTATION).filter(function(row){return String(row.active).toLowerCase()!=='false'&&templateMap[row.workoutId];}).sort(function(a,b){return Number(a.position)-Number(b.position);});
    if(!rotationRows.length)rotationRows=templates.map(function(row,index){return{id:'legacy-'+row.id,workoutId:row.id,position:index};});
    var rotationIndex = Number(meta[PHOENIX.ROTATION_KEY] || 0) % rotationRows.length;
    var rotationEntry=rotationRows[rotationIndex], template = templateMap[rotationEntry.workoutId];
    var exerciseMap = allExercises_().reduce(function (map, row) { map[row.id] = row; return map; }, {});
    var stateMap = states_().reduce(function (map, row) { map[row.stateKey || row.exerciseId] = row; if (!map[row.exerciseId]) map[row.exerciseId] = row; return map; }, {});
    var prescription = template.kind === 'strength' ? buildPrescription_(template, exerciseMap, stateMap, {introStage:programIntroStage_(records_(PHOENIX.SHEETS.SESSIONS)),programExercises:originalProgramExerciseKeys_(),exposureCounts:completedExerciseExposures_(records_(PHOENIX.SHEETS.SESSIONS),records_(PHOENIX.SHEETS.SETS))}) : template.items;
    var at = nowIso_();
    var session = {
      id: uuid_(), templateId: template.id, templateName: template.name, kind: template.kind,
      status: 'active', startedAt: at, completedAt: '', rotationIndex: rotationIndex, revision: 1,
      symptomJson: '{}', prescriptionJson: json_(prescription), finalizeKey: '', finalizeResultJson: '', updatedAt: at, rotationCursorJson:json_({ rotationEntryId:rotationEntry.id, workoutId:template.id, sequence:rotationIndex }), deletedAt:'', deletedBy:'', deleteReason:'', draftJson:'', draftVersion:0, entityVersion:1
    };
    appendRecords_(PHOENIX.SHEETS.SESSIONS, [session]);
    setMeta_(PHOENIX.ACTIVE_SESSION_KEY, session.id);
    var revision = bumpRevision_();
    var result = { ok: true, resumed: false, session: publicSession_(session), revision: revision };
    rememberIdempotent_(request.idempotencyKey, result);
    return result;
  });
}

function requireEarlyFinishReview_(payload) {
  if(payload.status!=='complete')return;
  var unfinished=payload.exercises.some(function(ex){return ex.sets.some(function(set){var value=set.actualValue===undefined||set.actualValue===null?set.actualReps:set.actualValue;return set.status!=='complete'||value===''||value===null||value===undefined;});});
  assert_(!unfinished||payload.earlyFinishConfirmed===true,'Review unlogged sets and confirm Finish early before completing this workout.','EARLY_FINISH_REVIEW_REQUIRED');
}

function completeSession(payload) {
  validateWorkoutPayload_(payload);
  return withWriteLock_(function () {
    var duplicate = findIdempotent_(payload.idempotencyKey);
    if (duplicate) return duplicate;
    var sessions = records_(PHOENIX.SHEETS.SESSIONS);
    var index = sessions.findIndex(function (row) { return String(row.id) === String(payload.sessionId); });
    assert_(index >= 0, 'Workout session was not found.', 'SESSION_NOT_FOUND');
    var before = Object.assign({}, sessions[index]);
    if (before.status !== 'active' && String(before.finalizeKey) === String(payload.idempotencyKey)) return recoverStrengthFinalization_(sessions, index, payload);
    if (before.finalizeKey) assert_(String(before.finalizeKey) === String(payload.idempotencyKey), 'This workout is already being saved. Refresh before trying again.', 'FINALIZATION_IN_PROGRESS');
    if (!before.finalizeKey) { if(payload.expectedEntityVersion!==undefined)assert_(Number(payload.expectedEntityVersion)===Number(before.entityVersion||before.revision||1),'This workout changed on another device. Review before finishing.','SESSION_VERSION_CONFLICT');else ensureRevision_(payload.expectedRevision); }
    assert_(before.status === 'active', 'This workout is already finalized.', 'SESSION_FINALIZED');
    assert_(String(metaMap_()[PHOENIX.ACTIVE_SESSION_KEY] || '') === String(payload.sessionId), 'This is not the current active session.', 'SESSION_NOT_ACTIVE');
    assert_(before.kind === 'strength', 'This endpoint can only finalize strength sessions.', 'SESSION_KIND_MISMATCH');
    var exerciseMap = allExercises_().reduce(function (map, row) { map[row.id] = row; return map; }, {});
    validateSessionResults_(payload, parseJson_(before.prescriptionJson, []), exerciseMap);
    requireEarlyFinishReview_(payload);
    var authoritativePrescription=parseJson_(before.prescriptionJson,[]);
    payload.exercises.forEach(function(result){var prescribed=authoritativePrescription.find(function(item){return item.sessionExerciseId===result.sessionExerciseId;});if(prescribed){result.introStage=prescribed.introStage;result.introSetStages=prescribed.introSetStages;result.introExposureCount=prescribed.introExposureCount;result.managed=prescribed.managed;result.configuredSets=prescribed.exerciseId===result.exerciseId?prescribed.configuredSets:result.sets.length;result.increment=prescribed.exerciseId===result.exerciseId?prescribed.increment:0;result.programVersion=prescribed.programVersion;result.sessionOnlyAdjustment=prescribed.sessionOnlyAdjustment;result.baselineAfterLogged=prescribed.baselineAfterLogged;}});
    if (payload.postCardio && Number(payload.postCardio.durationMinutes || 0) > 0) validateCardioPayload_({ sessionId: payload.sessionId, idempotencyKey: payload.idempotencyKey, activity: payload.postCardio.activity, durationMinutes: payload.postCardio.durationMinutes, effort: payload.postCardio.effort });
    if (!before.finalizeKey) {
      sessions[index].finalizeKey = payload.idempotencyKey;
      sessions[index].updatedAt = nowIso_();
      replaceRecords_(PHOENIX.SHEETS.SESSIONS, sessions);
      before = Object.assign({}, sessions[index]);
    }
    var at = nowIso_();
    var setRows = [];
    payload.exercises.forEach(function (result, orderIndex) {
      (result.sets || []).forEach(function (set, setIndex) {
        setRows.push({
          sessionId: payload.sessionId, exerciseId: result.exerciseId, exerciseName: exerciseMap[result.exerciseId].name, setIndex: setIndex + 1,
          plannedWeight: Number(set.plannedWeight || 0), plannedReps: Number(set.plannedReps || 0), actualWeight: set.actualWeight === '' ? '' : Number(set.actualWeight),
          actualReps: set.actualReps === '' ? '' : Number(set.actualReps), rir: set.rir === '' ? '' : Number(set.rir), status: set.status || 'skipped',
          orderIndex:orderIndex, substitutionFor:result.substitutionFor || '', createdAt:at, updatedAt:at, sessionExerciseId:result.sessionExerciseId || '', slotId:result.slotId || '', role:result.role || '', policy:result.policy || '', measureUnit:result.measureUnit || 'reps', weightConvention:result.weightConvention || '', exposureClass:classifyExposure_(result), recommendationCode:result.reason && result.reason.code || '', plannedValue:Number(set.plannedValue===undefined?set.plannedReps:set.plannedValue||0), actualValue:set.actualValue===undefined?(set.actualReps===''?'':Number(set.actualReps)):set.actualValue, attemptStatus:set.attemptStatus||(set.status==='complete'?'logged':'unlogged'), targetStatus:set.targetStatus||''
        });
      });
      if (result.makePermanent && result.substitutionFor) setPermanentSubstitution_(before.templateId, result.slotId, result.substitutionFor, result.exerciseId, result);
    });
    replaceSessionRecords_(PHOENIX.SHEETS.SETS, payload.sessionId, setRows);
    replaceSessionRecords_(PHOENIX.SHEETS.CARDIO, payload.sessionId, payload.postCardio && Number(payload.postCardio.durationMinutes || 0) > 0 ? [{ sessionId: payload.sessionId, activity: payload.postCardio.activity, durationMinutes: Number(payload.postCardio.durationMinutes), effort: payload.postCardio.effort, createdAt: at }] : []);
    var status = payload.status === 'complete' ? 'complete' : 'incomplete';
    sessions[index] = Object.assign({}, before, { status: status, completedAt: at, revision: Number(before.revision || 1) + 1, symptomJson: json_({ preSession: parseJson_(before.symptomJson, {}), perExercise: payload.exercises.reduce(function (map, item) { map[item.exerciseId] = validateSymptomResponse_(item.symptomResponse); return map; }, {}) }), finalizeKey: payload.idempotencyKey, updatedAt: at });
    replaceRecords_(PHOENIX.SHEETS.SESSIONS, sessions);
    var outcomes = updateStatesFromResult_(payload, at);
    audit_('session', payload.sessionId, 'finalize-' + status, publicSession_(before), publicSession_(sessions[index]));
    var templates = rotationTemplates_();
    var nextIndex=nextRotationPosition_(before,templates);setMeta_(PHOENIX.ROTATION_KEY, nextIndex);
    setMeta_(PHOENIX.ACTIVE_SESSION_KEY, '');
    var revision = bumpRevision_();
    var result = { ok: true, status: status, revision: revision, nextSession: publicTemplate_(templates[nextIndex]), outcomes: outcomes };
    sessions = records_(PHOENIX.SHEETS.SESSIONS);
    index = sessions.findIndex(function (row) { return String(row.id) === String(payload.sessionId); });
    sessions[index].finalizeResultJson = json_(result);
    replaceRecords_(PHOENIX.SHEETS.SESSIONS, sessions);
    rememberIdempotent_(payload.idempotencyKey, result);
    return result;
  });
}

function recoverStrengthFinalization_(sessions, index, payload) {
  var session = sessions[index];
  updateStatesFromResult_(payload, nowIso_());
  return repairFinalizationResult_(sessions, index, session.status);
}

function repairFinalizationResult_(sessions, index, status) {
  var session = sessions[index];
  var stored = parseJson_(session.finalizeResultJson, null);
  var templates = rotationTemplates_();
  var next = nextRotationPosition_(session,templates);
  var meta = metaMap_();
  var revision = appRevision_();
  if (String(meta[PHOENIX.ACTIVE_SESSION_KEY] || '') === String(session.id)) {
    setMeta_(PHOENIX.ROTATION_KEY, next);
    setMeta_(PHOENIX.ACTIVE_SESSION_KEY, '');
    revision = bumpRevision_();
  }
  var result = stored || { ok: true, status: status, revision: revision, nextSession: publicTemplate_(templates[next]), recovered: true };
  if (!stored) {
    sessions = records_(PHOENIX.SHEETS.SESSIONS);
    index = sessions.findIndex(function (row) { return String(row.id) === String(session.id); });
    sessions[index].finalizeResultJson = json_(result);
    replaceRecords_(PHOENIX.SHEETS.SESSIONS, sessions);
  }
  if (!findIdempotent_(session.finalizeKey)) rememberIdempotent_(session.finalizeKey, result);
  return result;
}

function completeCardio(payload) {
  payload = payload || {};
  assert_(['complete', 'incomplete'].indexOf(payload.status) >= 0, 'Cardio status must be complete or incomplete.', 'STATUS_INVALID');
  validateCardioPayload_(payload, payload.status === 'incomplete');
  return withWriteLock_(function () {
    var duplicate = findIdempotent_(payload.idempotencyKey);
    if (duplicate) return duplicate;
    var sessions = records_(PHOENIX.SHEETS.SESSIONS);
    var index = sessions.findIndex(function (row) { return String(row.id) === String(payload.sessionId); });
    assert_(index >= 0, 'Cardio session was not found.', 'SESSION_NOT_FOUND');
    if (sessions[index].status !== 'active' && String(sessions[index].finalizeKey) === String(payload.idempotencyKey)) return repairFinalizationResult_(sessions, index, sessions[index].status);
    if (sessions[index].finalizeKey) assert_(String(sessions[index].finalizeKey) === String(payload.idempotencyKey), 'This cardio session is already being saved. Refresh before trying again.', 'FINALIZATION_IN_PROGRESS');
    if (!sessions[index].finalizeKey) ensureRevision_(payload.expectedRevision);
    assert_(String(metaMap_()[PHOENIX.ACTIVE_SESSION_KEY] || '') === String(payload.sessionId), 'This is not the current active session.', 'SESSION_NOT_ACTIVE');
    assert_(sessions[index].status === 'active' && (sessions[index].kind === 'cardio' || sessions[index].kind === 'recovery'), 'Active cardio session was not found.', 'SESSION_KIND_MISMATCH');
    var prescribedCardio = parseJson_(sessions[index].prescriptionJson, [])[0] || {};
    assert_(!prescribedCardio.activity || ['Treadmill', 'Cycle', 'Elliptical'].indexOf(payload.activity) >= 0, 'Cardio activity is not supported.', 'ACTIVITY_INVALID');
    var before = Object.assign({}, sessions[index]);
    if (!before.finalizeKey) {
      sessions[index].finalizeKey = payload.idempotencyKey;
      sessions[index].updatedAt = nowIso_();
      replaceRecords_(PHOENIX.SHEETS.SESSIONS, sessions);
      before = Object.assign({}, sessions[index]);
    }
    replaceSessionRecords_(PHOENIX.SHEETS.CARDIO, payload.sessionId, Number(payload.durationMinutes) > 0 ? [{ sessionId: payload.sessionId, activity: payload.activity, durationMinutes: Number(payload.durationMinutes), effort: payload.effort, createdAt: nowIso_() }] : []);
    sessions[index] = Object.assign({}, before, { status: payload.status === 'incomplete' ? 'incomplete' : 'complete', completedAt: nowIso_(), updatedAt: nowIso_(), revision: Number(before.revision || 1) + 1, finalizeKey: payload.idempotencyKey });
    replaceRecords_(PHOENIX.SHEETS.SESSIONS, sessions);
    audit_('session', payload.sessionId, 'finalize-cardio', publicSession_(before), publicSession_(sessions[index]));
    var templates = rotationTemplates_();
    var next = nextRotationPosition_(before,templates);
    setMeta_(PHOENIX.ROTATION_KEY, next);
    setMeta_(PHOENIX.ACTIVE_SESSION_KEY, '');
    var revision = bumpRevision_();
    var result = { ok: true, revision: revision, nextSession: publicTemplate_(templates[next]) };
    sessions = records_(PHOENIX.SHEETS.SESSIONS);
    index = sessions.findIndex(function (row) { return String(row.id) === String(payload.sessionId); });
    sessions[index].finalizeResultJson = json_(result);
    replaceRecords_(PHOENIX.SHEETS.SESSIONS, sessions);
    rememberIdempotent_(payload.idempotencyKey, result);
    return result;
  });
}

function updateStatesFromResult_(payload, at) {
  var exerciseMap = allExercises_().reduce(function (map, row) { map[row.id] = row; return map; }, {});
  var stateMap = states_().reduce(function (map, row) { map[row.stateKey || row.exerciseId] = row; return map; }, {});
  var outcomes = [];
  payload.exercises.forEach(function (result) {
    var exercise = exerciseMap[result.exerciseId];
    if (!exercise) return;
    var key = progressionStateKey_(result.exerciseId,result.role,result.policy);
    // An old active snapshot remains usable, but cannot overwrite a newly reset program state.
    if(stateMap[key]&&stateMap[key].managedDoseJson&&!result.managed&&result.policy!=='strength-linear')return;
    if (stateMap[key] && String(stateMap[key].lastSessionId || '') === String(payload.sessionId)) return;
    var response = validateSymptomResponse_(result.symptomResponse);
    var next = progressExerciseState_(stateMap[key], exercise, result, response);
    next.lastSessionId = payload.sessionId;
    next.updatedAt = at;
    outcomes.push(exerciseOutcome_(stateMap[key], next, exercise, result));
    stateMap[key] = next;
  });
  replaceRecords_(PHOENIX.SHEETS.STATE, Object.keys(stateMap).map(function (key) { return stateMap[key]; }));
  return outcomes;
}

// What this workout changed for one exercise: the targets it would have had, and the ones it has now.
function exerciseOutcome_(before, after, exercise, result) {
  var first = result.sets[0] || {}, key = progressionStateKey_(result.exerciseId, result.role, result.policy);
  var item = { slotId:result.slotId, exerciseId:result.exerciseId, role:result.role, policy:result.policy, sets:result.configuredSets || result.sets.length, repMin:result.repMin, repMax:result.repMax, startWeight:first.plannedWeight };
  function targets(state) {
    var states = {}; if (state) states[key] = state;
    var sets = managedPrescription_({}, item, exercise, states, 0, {}).sets;
    return { weight:sets[0].plannedWeight, reps:sets.map(function (set) { return set.plannedValue; }) };
  }
  return { id:result.sessionExerciseId, from:targets(before), to:targets(after), paused:Boolean(after.safetyHold) };
}

function setPermanentSubstitution_(templateId, slotId, sourceId, replacementId, reviewedDose) {
  var all = records_(PHOENIX.SHEETS.EXERCISES);
  var source = all.find(function (row) { return String(row.id) === String(sourceId); });
  assert_(source, 'Original exercise was not found.', 'EXERCISE_NOT_FOUND');
  var replacement = all.find(function (row) { return String(row.id) === String(replacementId); });
  assert_(replacement, 'Replacement exercise was not found.', 'REPLACEMENT_NOT_FOUND');
  var templates=records_(PHOENIX.SHEETS.TEMPLATES), template=templates.find(function(row){return String(row.id)===String(templateId);});assert_(template,'Workout was not found.','WORKOUT_NOT_FOUND');var items=parseJson_(template.itemsJson,[]), slot=items.find(function(item){return String(item.slotId)===String(slotId);});assert_(slot&&String(slot.exerciseId)===String(sourceId),'Workout slot changed before replacement was saved.','SLOT_CHANGED');var compatible=replacementCompatible_(source,replacement);slot.exerciseId=replacementId;delete slot.increment;if(!compatible){var first=reviewedDose&&reviewedDose.sets&&reviewedDose.sets[0]||{};slot.startWeight=Number(first.plannedWeight||0);slot.repMin=Number(reviewedDose&&reviewedDose.repMin||first.plannedValue||first.plannedReps||1);slot.repMax=Number(reviewedDose&&reviewedDose.repMax||slot.repMin);slot.restSeconds=Number(reviewedDose&&reviewedDose.restSeconds||replacement.restSeconds||90);slot.calibration=true;}if(reviewedDose){var reviewedFirst=reviewedDose.sets&&reviewedDose.sets[0]||{};slot.managed=true;slot.policy=reviewedDose.policy||slot.policy;slot.sets=reviewedDose.sets.length;slot.startWeight=normalizeStartingLoad_(replacement,Number(reviewedFirst.plannedWeight||0));slot.repMin=Number(reviewedDose.repMin||reviewedFirst.plannedReps||1);slot.repMax=Number(reviewedDose.repMax||slot.repMin);slot.restSeconds=Number(reviewedDose.restSeconds||90);slot.calibration=true;}template.itemsJson=json_(items);template.updatedAt=nowIso_();template.version=Number(template.version||1)+1;replaceRecords_(PHOENIX.SHEETS.TEMPLATES,templates);
  audit_('template', templateId, 'slot-replacement', { slotId:slotId, exerciseId:sourceId }, { slotId:slotId, exerciseId:replacementId });
}

function replacementCompatible_(source,replacement){return movementFamily_(source)===movementFamily_(replacement)&&String(source.measureUnit||'reps')===String(replacement.measureUnit||'reps')&&String(source.laterality||'bilateral')===String(replacement.laterality||'bilateral')&&String(source.weightConvention||'')===String(replacement.weightConvention||'');}

function history_(limit,context) {
  var sessions = contextRecords_(context,PHOENIX.SHEETS.SESSIONS).filter(function (row) { return row.status !== 'active' && !row.deletedAt; }).sort(function (a, b) { return String(b.completedAt).localeCompare(String(a.completedAt)); }).slice(0, limit || 30);
  var sets = contextRecords_(context,PHOENIX.SHEETS.SETS);
  var cardio = contextRecords_(context,PHOENIX.SHEETS.CARDIO);
  return sessions.map(function (session) {
    var foundCardio=cardio.find(function (row) { return String(row.sessionId) === String(session.id); });
    return Object.assign(publicSession_(session), {
      sets: sets.filter(function (row) { return String(row.sessionId) === String(session.id); }).map(cleanRecord_),
      cardio: foundCardio?cleanRecord_(foundCardio):null
    });
  });
}

function getHistory(request) { return history_(Math.min(100, Number(request && request.limit || 30))); }
function deletedHistory_(limit,context) { var sets=contextRecords_(context,PHOENIX.SHEETS.SETS),cardio=contextRecords_(context,PHOENIX.SHEETS.CARDIO);return contextRecords_(context,PHOENIX.SHEETS.SESSIONS).filter(function(row){return row.deletedAt;}).sort(function(a,b){return String(b.deletedAt).localeCompare(String(a.deletedAt));}).slice(0,limit||20).map(function(session){var found=cardio.find(function(row){return String(row.sessionId)===String(session.id);});return Object.assign(publicSession_(session),{sets:sets.filter(function(row){return String(row.sessionId)===String(session.id);}).map(cleanRecord_),cardio:found?cleanRecord_(found):null});}); }

function correctedSetValues_(original,submitted) {
  var raw=submitted.actualValue===undefined?submitted.actualReps:submitted.actualValue,logged=raw!==''&&raw!==null&&raw!==undefined;
  var actualWeight=submitted.actualWeight===''?'':Number(submitted.actualWeight),actualValue=logged?Number(raw):'',rir=submitted.rir===''||submitted.rir===undefined?'':Number(submitted.rir);
  assert_((actualWeight===''||isFinite(actualWeight)&&actualWeight>=0)&&(!logged||isFinite(actualValue)&&actualValue>=0&&actualValue<=10000),'Corrected set values are invalid.','CORRECTION_INVALID');
  assert_(!logged||actualWeight!==''||original.weightConvention==='bodyweight','Enter the load for a logged set.','CORRECTION_INVALID');
  assert_(rir===''||isFinite(rir)&&rir>=0&&rir<=10,'Corrected RIR must be from 0 to 10.','CORRECTION_INVALID');
  var planned=Number(original.plannedValue||original.plannedReps||0);
  return Object.assign({},original,{actualWeight:actualWeight,actualReps:actualValue,actualValue:actualValue,rir:logged?rir:'',status:logged?'complete':original.status==='skipped'?'skipped':'pending',attemptStatus:logged?'logged':'unlogged',targetStatus:logged?(actualValue>=planned?'met':'below'):'',updatedAt:nowIso_()});
}

function previewWorkout(payload) {
  var context=requestContext_(),template=contextRecords_(context,PHOENIX.SHEETS.TEMPLATES).find(function(row){return row.id===String(payload&&payload.workoutId)&&!row.archivedAt;});
  assert_(template,'Workout was not found.','WORKOUT_NOT_FOUND');
  var workout=publicTemplate_(template),exercises=contextRecords_(context,PHOENIX.SHEETS.EXERCISES).reduce(function(map,row){map[row.id]=row;return map;},{}),states=contextRecords_(context,PHOENIX.SHEETS.STATE).reduce(function(map,row){map[row.stateKey||row.exerciseId]=row;if(!map[row.exerciseId])map[row.exerciseId]=row;return map;},{});
  var entries=contextRecords_(context,PHOENIX.SHEETS.ROTATION);
  return {id:workout.id,name:workout.name,kind:workout.kind,version:workout.version,inRotation:entries.length?entries.some(function(entry){return entry.workoutId===workout.id&&String(entry.active).toLowerCase()!=='false';}):true,prescription:workout.kind==='strength'?buildPrescription_(workout,exercises,states,{introStage:programIntroStage_(contextRecords_(context,PHOENIX.SHEETS.SESSIONS)),programExercises:originalProgramExerciseKeys_(),exposureCounts:completedExerciseExposures_(contextRecords_(context,PHOENIX.SHEETS.SESSIONS),contextRecords_(context,PHOENIX.SHEETS.SETS))}):workout.items};
}

function correctSession(payload) {
  payload = payload || {};
  assert_(payload.sessionId && payload.idempotencyKey, 'Session id and request key are required.', 'CORRECTION_INVALID');
  assert_(Array.isArray(payload.sets), 'Corrected sets are required.', 'SETS_REQUIRED');
  return withWriteLock_(function () {
    var duplicate = findIdempotent_(payload.idempotencyKey);
    if (duplicate) return duplicate;
    ensureRevision_(payload.expectedRevision);
    var sessions = records_(PHOENIX.SHEETS.SESSIONS);
    var session = sessions.find(function (row) { return String(row.id) === String(payload.sessionId); });
    assert_(session && session.status !== 'active' && session.kind === 'strength', 'Only a finalized strength session can be corrected.', 'SESSION_NOT_CORRECTABLE');
    var allSets = records_(PHOENIX.SHEETS.SETS);
    var before = allSets.filter(function (row) { return String(row.sessionId) === String(payload.sessionId); });
    assert_(before.length, 'No set log exists for this workout.', 'SET_LOG_NOT_FOUND');
    assert_(payload.sets.length === before.length, 'Correction must include every original set.', 'SET_COUNT_MISMATCH');
    var corrected = before.map(function (original) {
      var submitted = payload.sets.find(function (row) { return String(row.sessionExerciseId||row.exerciseId) === String(original.sessionExerciseId||original.exerciseId) && Number(row.setIndex) === Number(original.setIndex); });
      assert_(submitted, 'Correction is missing an original set.', 'CORRECTION_MISMATCH');
      return correctedSetValues_(original,submitted);
    });
    replaceRecords_(PHOENIX.SHEETS.SETS, allSets.filter(function (row) { return String(row.sessionId) !== String(payload.sessionId); }).concat(corrected));
    audit_('session', payload.sessionId, 'correct-history', before, corrected);
    rebuildExerciseStates_();
    var revision = bumpRevision_();
    var result = { ok: true, revision: revision };
    rememberIdempotent_(payload.idempotencyKey, result);
    return result;
  });
}

function rebuildExerciseStates_() {
  var currentExerciseMap = allExercises_().reduce(function (map, row) { map[row.id] = row; return map; }, {});
  var exerciseMap = seedExercises_().reduce(function (map, row) { map[row.id] = row; return map; }, {});
  Object.keys(currentExerciseMap).forEach(function (id) { if (!exerciseMap[id]) exerciseMap[id] = currentExerciseMap[id]; });
  var templates = templates_();
  var initialItems = {};
  templates.forEach(function (template) { template.items.forEach(function (item) { var key=progressionStateKey_(item.exerciseId,item.role,item.policy); if (item.exerciseId && !initialItems[key]) initialItems[key] = item; }); });
  var stateMap = {};
  Object.keys(initialItems).forEach(function (key) { var item=initialItems[key]; if (exerciseMap[item.exerciseId]) stateMap[key] = defaultExerciseState_(exerciseMap[item.exerciseId], item); });
  var setRows = records_(PHOENIX.SHEETS.SETS);
  var sessions = records_(PHOENIX.SHEETS.SESSIONS).filter(function (row) { return row.status !== 'active' && !row.deletedAt; });
    var settingsEvents = records_(PHOENIX.SHEETS.AUDIT).filter(function (row) { return ['update-settings','exercise_update','reset-starting-weight','program-state-reset'].indexOf(row.action)>=0; });
  var events = sessions.map(function (session) { return { type: 'session', at: session.completedAt, session: session }; })
    .concat(settingsEvents.map(function (row) { return { type: ['update-settings','exercise_update'].indexOf(row.action)>=0?'settings':'reset', at: row.at, exerciseId: row.entityId, snapshot: parseJson_(row.afterJson, {}) }; }))
    .sort(function (a, b) { return String(a.at).localeCompare(String(b.at)) || (a.type==='session'?-1:b.type==='session'?1:0); });
  events.forEach(function (event) {
    if(event.type==='reset'){var reset=event.snapshot.state||event.snapshot;if(reset&&reset.stateKey){stateMap[reset.stateKey]=Object.assign({},reset);var current=event.snapshot.exercise||currentExerciseMap[reset.exerciseId];if(current)exerciseMap[reset.exerciseId]=current;}return;}
    if (event.type === 'settings') {
      if (!exerciseMap[event.exerciseId]) return;
      Object.keys(stateMap).filter(function(key){return stateMap[key].exerciseId===event.exerciseId;}).forEach(function(key){var applied=applyExerciseSettingsSnapshot_(stateMap[key],exerciseMap[event.exerciseId],event.snapshot);stateMap[key]=applied.state;exerciseMap[event.exerciseId]=applied.exercise;});
      return;
    }
    var session = event.session;
    var snapshot = parseJson_(session.prescriptionJson, []);
    var grouped = {};
    setRows.filter(function (row) { return String(row.sessionId) === String(session.id); }).forEach(function (row) {
      var prescribed=snapshot.find(function(p){return row.sessionExerciseId&&String(p.sessionExerciseId)===String(row.sessionExerciseId);})||snapshot.find(function(p){return String(p.exerciseId)===String(row.exerciseId);})||{};
      var role=row.role||prescribed.role||'accessory',policy=row.policy||prescribed.policy||'double-progression',key=progressionStateKey_(row.exerciseId,role,policy); if (!grouped[key]) grouped[key] = { exerciseId:row.exerciseId, slotId:row.slotId||prescribed.slotId, role:role, policy:policy, managed:prescribed.managed,introStage:prescribed.introStage,configuredSets:prescribed.configuredSets,increment:String(prescribed.exerciseId)===String(row.exerciseId)?prescribed.increment:0,sessionOnlyAdjustment:prescribed.sessionOnlyAdjustment,baselineAfterLogged:prescribed.baselineAfterLogged,repMin:Number(prescribed.repMin || row.plannedReps || 0), repMax:Number(prescribed.repMax || row.plannedReps || 0), exposureClass:row.exposureClass, sets:[] };
      grouped[key].sets.push({ plannedWeight:Number(row.plannedWeight || 0), plannedReps:Number(row.plannedReps || 0), actualWeight:row.actualWeight === '' ? '' : Number(row.actualWeight), actualReps:row.actualReps === '' ? '' : Number(row.actualReps), rir:row.rir === '' ? '' : Number(row.rir), status:row.status });
    });
    Object.keys(grouped).forEach(function (key) {
      if(stateMap[key]&&stateMap[key].managedDoseJson&&!grouped[key].managed&&grouped[key].policy!=='strength-linear')return;
      var id=grouped[key].exerciseId; if (!exerciseMap[id]) return; if(!stateMap[key])stateMap[key]=defaultExerciseState_(exerciseMap[id],grouped[key]);
      var storedSymptoms = parseJson_(session.symptomJson, {});
      var exerciseSymptoms = storedSymptoms.perExercise ? storedSymptoms.perExercise[id] : storedSymptoms;
      stateMap[key] = progressExerciseState_(stateMap[key], exerciseMap[id], grouped[key], exerciseSymptoms || {});
      stateMap[key].lastSessionId = session.id;
    });
  });
  replaceRecords_(PHOENIX.SHEETS.STATE, Object.keys(stateMap).map(function (key) { stateMap[key].updatedAt = nowIso_(); return stateMap[key]; }));
}

function updateSettings(payload) {
  payload = payload || {};
  assert_(['dark', 'light'].indexOf(payload.theme) >= 0, 'Theme must be dark or light.', 'THEME_INVALID');
  return withWriteLock_(function () {
    ensureRevision_(payload.expectedRevision);
    upsertRecord_(PHOENIX.SHEETS.SETTINGS, 'key', { key: 'theme', valueJson: json_(payload.theme), updatedAt: nowIso_() });
    return { ok: true, revision: bumpRevision_(), theme: payload.theme };
  });
}

function updateExerciseSettings(payload) {
  payload = payload || {};
  assert_(payload.exerciseId && payload.idempotencyKey, 'Exercise and request key are required.', 'SETTINGS_INVALID');
  var workingWeight = Number(payload.workingWeight), increment = Number(payload.increment), frequency = Number(payload.progressionFrequency), rest = Number(payload.restSeconds);
  assert_(workingWeight >= 0 && workingWeight <= 1000, 'Starting weight must be from 0 to 1000 kg.', 'WEIGHT_INVALID');
  assert_(increment > 0 && increment <= 50, 'Increment must be greater than 0 and no more than 50 kg.', 'INCREMENT_INVALID');
  assert_(Number.isInteger(frequency) && frequency >= 1 && frequency <= 10, 'Progression frequency must be from 1 to 10 successful exposures.', 'FREQUENCY_INVALID');
  assert_(Number.isInteger(rest) && rest >= 30 && rest <= 600, 'Rest must be from 30 to 600 seconds.', 'REST_INVALID');
  return withWriteLock_(function () {
    var duplicate = findIdempotent_(payload.idempotencyKey); if (duplicate) return duplicate;
    ensureRevision_(payload.expectedRevision);
    var exercises = records_(PHOENIX.SHEETS.EXERCISES), exercise = exercises.find(function (row) { return String(row.id) === String(payload.exerciseId); });
    assert_(exercise, 'Exercise was not found.', 'EXERCISE_NOT_FOUND');
    var beforeExercise = Object.assign({}, exercise);
    exercise.increment = increment; exercise.progressionFrequency = frequency; exercise.restSeconds = rest; exercise.updatedAt = nowIso_();
    replaceRecords_(PHOENIX.SHEETS.EXERCISES, exercises);
    var states = states_(), state = states.find(function (row) { return String(row.exerciseId) === String(payload.exerciseId); });
    assert_(state, 'Exercise progression state was not found.', 'STATE_NOT_FOUND');
    var beforeState = Object.assign({}, state);
    state.workingWeight = roundToIncrement_(workingWeight, increment); state.phase = payload.resetCalibration ? 'calibration' : state.phase; state.calibrationStep = payload.resetCalibration ? 0 : state.calibrationStep; state.safetyHold = payload.clearSafetyHold ? false : state.safetyHold; state.updatedAt = nowIso_();
    replaceRecords_(PHOENIX.SHEETS.STATE, states);
    audit_('exercise', payload.exerciseId, 'update-settings', {
      workingWeight: beforeState.workingWeight, phase: beforeState.phase, calibrationStep: beforeState.calibrationStep, safetyHold: beforeState.safetyHold,
      increment: beforeExercise.increment, progressionFrequency: beforeExercise.progressionFrequency, restSeconds: beforeExercise.restSeconds
    }, {
      workingWeight: state.workingWeight, phase: state.phase, calibrationStep: state.calibrationStep, safetyHold: state.safetyHold,
      increment: increment, progressionFrequency: frequency, restSeconds: rest
    });
    var result = { ok: true, revision: bumpRevision_() }; rememberIdempotent_(payload.idempotencyKey, result); return result;
  });
}

function saveStartingWeights(payload) {
  payload = payload || {};
  assert_(Array.isArray(payload.weights) && payload.weights.length, 'Choose at least one starting weight.', 'WEIGHTS_REQUIRED');
  return withWriteLock_(function () {
    var duplicate = findIdempotent_(payload.idempotencyKey); if (duplicate) return duplicate;
    ensureRevision_(payload.expectedRevision);
    var templates = records_(PHOENIX.SHEETS.TEMPLATES), exercises = allExercises_(), states = states_();
    var exerciseMap = exercises.reduce(function(map, row){ map[row.id] = row; return map; }, {});
    var templateMap = templates.reduce(function(map, row){ map[row.id] = row; return map; }, {});
    var stateMap = states.reduce(function(map, row){ map[row.stateKey || row.exerciseId] = row; return map; }, {});
    var changed = [], seen = {}, at = nowIso_();
    payload.weights.forEach(function(change){
      var template = templateMap[change.workoutId];
      assert_(template && template.kind === 'strength', 'Strength workout was not found.', 'WORKOUT_NOT_FOUND');
      var items = parseJson_(template.itemsJson, []), item = items.find(function(x){ return String(x.slotId) === String(change.slotId); });
      assert_(item, 'Workout slot was not found.', 'SLOT_NOT_FOUND');
      var exercise = exerciseMap[item.exerciseId];
      assert_(exercise, 'Exercise was not found.', 'EXERCISE_NOT_FOUND');
      assert_(exercise.weightConvention !== 'bodyweight', 'Bodyweight exercises do not need a starting weight.', 'BODYWEIGHT_HAS_NO_LOAD');
      var weight = Number(change.weight), increment = Number(exercise.increment || 1);
      assert_(isFinite(weight) && weight >= 0 && weight <= 1000, 'Starting weights must be from 0 to 1000 kg.', 'WEIGHT_INVALID');
      weight = item.managed?normalizeStartingLoad_(exercise,weight):roundToIncrement_(weight, increment);
      var role = item.role || 'accessory', policy = item.policy || 'double-progression', key = progressionStateKey_(item.exerciseId, role, policy);
      assert_(!seen[key] || seen[key] === weight, 'The same exercise and role cannot have two different starting weights.', 'WEIGHT_CONFLICT');
      seen[key] = weight;
      var before = stateMap[key] ? Object.assign({}, stateMap[key]) : null;
      if (Number(item.startWeight || 0) === weight && before && Number(before.workingWeight || 0) === weight) return;
      var next = defaultExerciseState_(exercise, Object.assign({}, item, { startWeight:weight, calibration:true }));
      next.workingWeight = weight; next.updatedAt = at; stateMap[key] = next;
      item.startWeight = weight; template.itemsJson = json_(items); template.updatedAt = at;
      changed.push({workoutId:template.id,slotId:item.slotId,exerciseId:item.exerciseId,role:role,weight:weight});
      audit_('progression-state', key, 'reset-starting-weight', before, {state:next,exercise:exercise});
    });
    if(changed.length){replaceRecords_(PHOENIX.SHEETS.TEMPLATES, templates);replaceRecords_(PHOENIX.SHEETS.STATE, Object.keys(stateMap).map(function(key){ return stateMap[key]; }));}
    var result = {ok:true, revision:changed.length?bumpRevision_():appRevision_(), changed:changed, noOp:!changed.length, activeSnapshotUnchanged:Boolean(metaMap_()[PHOENIX.ACTIVE_SESSION_KEY])};
    rememberIdempotent_(payload.idempotencyKey, result); return result;
  });
}

function savePermanentSwap(payload) {
  payload = payload || {};
  assert_(payload.workoutId && payload.slotId && payload.replacementId, 'Workout slot and replacement are required.', 'SWAP_INVALID');
  return withWriteLock_(function(){
    ensureRevision_(payload.expectedRevision);
    var templates = records_(PHOENIX.SHEETS.TEMPLATES), template = templates.find(function(row){ return String(row.id) === String(payload.workoutId); });
    assert_(template && template.kind === 'strength', 'Strength workout was not found.', 'WORKOUT_NOT_FOUND');
    var items = parseJson_(template.itemsJson, []), slot = items.find(function(item){ return String(item.slotId) === String(payload.slotId); });
    assert_(slot, 'Workout slot was not found.', 'SLOT_NOT_FOUND');
    var exerciseMap = allExercises_().reduce(function(map,row){ map[row.id]=row; return map; }, {}), source = exerciseMap[slot.exerciseId], replacement = exerciseMap[payload.replacementId];
    assert_(source && replacement && replacement.active, 'Replacement exercise was not found.', 'REPLACEMENT_NOT_FOUND');
    var compatible=replacementCompatible_(source,replacement), before = Object.assign({}, slot); slot.exerciseId = replacement.id;delete slot.increment;if(!compatible){slot.startWeight=Number(payload.startWeight||0);slot.repMin=Number(payload.repMin||1);slot.repMax=Number(payload.repMax||slot.repMin);slot.restSeconds=Number(payload.restSeconds||replacement.restSeconds||90);slot.calibration=true;}
    template.itemsJson = json_(items); template.updatedAt = nowIso_(); replaceRecords_(PHOENIX.SHEETS.TEMPLATES, templates);
    audit_('template',template.id,'slot-replacement',before,Object.assign({},slot));
    return {ok:true,revision:bumpRevision_(),activeSnapshotUnchanged:Boolean(metaMap_()[PHOENIX.ACTIVE_SESSION_KEY]),stateKey:progressionStateKey_(replacement.id,slot.role,slot.policy)};
  });
}

function progressSummary_(context) {
  var sessionRows=contextRecords_(context,PHOENIX.SHEETS.SESSIONS).filter(function(row){return !row.deletedAt;});
  var sessions=sessionRows.reduce(function(map,row){map[row.id]=row;return map;},{});
  var completedSets = contextRecords_(context,PHOENIX.SHEETS.SETS).filter(function (row) { var value=row.actualValue===undefined||row.actualValue===null||(row.actualValue===''&&!row.attemptStatus)?row.actualReps:row.actualValue;return row.status === 'complete' && value!=='' && value!==null && value!==undefined && isFinite(Number(value)) && sessions[row.sessionId]; });
  var exerciseGroups = {};
  completedSets.forEach(function (row) {
    var date = sessions[row.sessionId] ? sessions[row.sessionId].completedAt : row.updatedAt;
    var key=[row.exerciseId,row.role||'',row.policy||''].join('|'),value=row.actualValue===undefined||row.actualValue===null||(row.actualValue===''&&!row.attemptStatus)?row.actualReps:row.actualValue;
    if (!exerciseGroups[key]) exerciseGroups[key] = { id: row.exerciseId, name: row.exerciseName,role:row.role||'',policy:row.policy||'',measureUnit:row.measureUnit||'reps',weightConvention:row.weightConvention||'', points: [] };
    exerciseGroups[key].points.push({ date: date,sessionId:row.sessionId,workoutName:sessions[row.sessionId].templateName||'',setIndex:Number(row.setIndex||0),weight: Number(row.actualWeight || 0), reps: Number(row.actualReps || 0),value:Number(value) });
  });
  var cardioByWeek = {};
  contextRecords_(context,PHOENIX.SHEETS.CARDIO).filter(function(row){return sessions[row.sessionId];}).forEach(function (row) {
    var date = new Date(row.createdAt);
    var key = weekKey_(date);
    cardioByWeek[key] = Number(cardioByWeek[key] || 0) + Number(row.durationMinutes || 0);
  });
  return {
    strength: Object.keys(exerciseGroups).map(function (key) {
      var group = exerciseGroups[key];
      group.points.sort(function (a, b) { return String(a.date).localeCompare(String(b.date))||String(a.sessionId).localeCompare(String(b.sessionId))||a.setIndex-b.setIndex; });
      group.points = group.points.slice(-16);
      return group;
    }),
    cardioWeeks: Object.keys(cardioByWeek).sort().slice(-8).map(function (week) { return { week: week, minutes: cardioByWeek[week] }; })
  };
}

function weekKey_(date) {
  var d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  var day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  var yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return d.getUTCFullYear() + '-W' + String(Math.ceil((((d - yearStart) / 86400000) + 1) / 7)).padStart(2, '0');
}

function discardSession(payload) {
  payload = payload || {}; assert_(payload.sessionId && payload.idempotencyKey, 'Session and request key are required.', 'DISCARD_INVALID');
  return withWriteLock_(function () { var duplicate=findIdempotent_(payload.idempotencyKey); if(duplicate)return duplicate; ensureRevision_(payload.expectedRevision); var sessions=records_(PHOENIX.SHEETS.SESSIONS), index=sessions.findIndex(function(row){return String(row.id)===String(payload.sessionId);}); assert_(index>=0 && sessions[index].status==='active','Active workout was not found.','SESSION_NOT_ACTIVE'); var before=Object.assign({},sessions[index]);sessions.splice(index,1);replaceRecords_(PHOENIX.SHEETS.SESSIONS,sessions);replaceSessionRecords_(PHOENIX.SHEETS.SETS,payload.sessionId,[]);replaceSessionRecords_(PHOENIX.SHEETS.CARDIO,payload.sessionId,[]); setMeta_(PHOENIX.ACTIVE_SESSION_KEY,''); audit_('session',payload.sessionId,'discard',publicSession_(before),null); var result={ok:true,revision:bumpRevision_()}; rememberIdempotent_(payload.idempotencyKey,result); return result; });
}

function adjustActivePrescription(payload) {
  payload=payload||{};ensureRevision_(payload.expectedRevision);
  var session=records_(PHOENIX.SHEETS.SESSIONS).find(function(row){return row.id===payload.sessionId&&row.status==='active';});assert_(session,'Active workout was not found.','SESSION_NOT_ACTIVE');
  var result=applyMutations({operations:[{opId:payload.idempotencyKey||uuid_(),type:'ACTIVE_PRESCRIPTION_SET',entityType:'session',entityId:session.id,baseVersion:Number(session.entityVersion||session.revision||1),payload:payload}]});
  assert_(!result.conflicts.length,'This workout changed on another device. Review before retrying.','SESSION_VERSION_CONFLICT');
  return {ok:true,revision:result.revision,session:result.patches[0].active.session};
}

function saveRotation(payload) {
  payload=payload||{}; assert_(Array.isArray(payload.workoutIds)&&payload.workoutIds.length,'Rotation order is required.','ROTATION_INVALID');
  return withWriteLock_(function(){ensureRevision_(payload.expectedRevision);var rows=records_(PHOENIX.SHEETS.TEMPLATES), map={};rows.forEach(function(r){map[r.id]=r;});assert_(payload.workoutIds.length===rows.length&&payload.workoutIds.every(function(id){return map[id];}),'Rotation must contain every workout exactly once.','ROTATION_INVALID');payload.workoutIds.forEach(function(id,index){map[id].sequence=index;map[id].updatedAt=nowIso_();});replaceRecords_(PHOENIX.SHEETS.TEMPLATES,payload.workoutIds.map(function(id){return map[id];}));audit_('rotation','rotation','reorder',{},payload.workoutIds);return{ok:true,revision:bumpRevision_()};});
}

function saveWorkout(payload) {
  payload=payload||{}; assert_(payload.workout&&payload.workout.id,'Workout is required.','WORKOUT_INVALID');
  return withWriteLock_(function(){ensureRevision_(payload.expectedRevision);var rows=records_(PHOENIX.SHEETS.TEMPLATES), index=rows.findIndex(function(r){return String(r.id)===String(payload.workout.id);});assert_(index>=0,'Workout was not found.','WORKOUT_NOT_FOUND');var before=Object.assign({},rows[index]), items=payload.workout.items||[];var ids={};if(rows[index].kind==='strength')items.forEach(function(item,i){assert_(item.slotId&&item.exerciseId,'Every slot needs a stable id and exercise.','SLOT_INVALID');assert_(!ids[item.slotId],'Slot ids must be unique.','SLOT_DUPLICATE');ids[item.slotId]=true;assert_(['primary','secondary','accessory'].indexOf(item.role)>=0,'Choose a role for every exercise.','ROLE_INVALID');assert_(Number(item.sets)>=1&&Number(item.sets)<=10,'Sets must be from 1 to 10.','SETS_INVALID');assert_(Number(item.repMin)>=1&&Number(item.repMax)>=Number(item.repMin),'Rep range is invalid.','REP_RANGE_INVALID');assert_(Number(item.restSeconds)>=15&&Number(item.restSeconds)<=600,'Rest must be from 15 to 600 seconds.','REST_INVALID');item.order=i;});else{assert_(items.length===1&&Number(items[0].durationMinutes)>=1&&Number(items[0].durationMinutes)<=300,'Cardio duration is invalid.','DURATION_INVALID');}rows[index].name=String(payload.workout.name||rows[index].name).trim();rows[index].itemsJson=json_(items);rows[index].updatedAt=nowIso_();replaceRecords_(PHOENIX.SHEETS.TEMPLATES,rows);audit_('template',rows[index].id,'update-workout',before,rows[index]);return{ok:true,revision:bumpRevision_(),activeSnapshotUnchanged:Boolean(metaMap_()[PHOENIX.ACTIVE_SESSION_KEY])};});
}

function saveExercise(payload) {
  payload=payload||{}; var value=payload.exercise||{}; assert_(value.name&&value.movementFamily&&value.equipment,'Name, movement family and equipment are required.','EXERCISE_INVALID');
  return withWriteLock_(function(){ensureRevision_(payload.expectedRevision);var rows=records_(PHOENIX.SHEETS.EXERCISES), index=value.id?rows.findIndex(function(r){return String(r.id)===String(value.id);}):-1;var before=index>=0?Object.assign({},rows[index]):null,id=value.id||('exercise-'+uuid_());var row=Object.assign({},index>=0?rows[index]:{id:id,barWeight:0,increment:1,progressionFrequency:1,restSeconds:90,active:true,substituteId:'',archivedAt:''},value,{id:id,kind:value.movementFamily,muscleTagsJson:json_(value.muscleTags||[]),searchTagsJson:json_(value.searchTags||[]),updatedAt:nowIso_()});if(index>=0)rows[index]=row;else rows.push(row);replaceRecords_(PHOENIX.SHEETS.EXERCISES,rows);audit_('exercise',id,index>=0?'edit':'create',before,row);return{ok:true,id:id,revision:bumpRevision_()};});
}

function archiveExercise(payload) {
  payload=payload||{}; assert_(payload.exerciseId,'Exercise is required.','EXERCISE_INVALID');
  return withWriteLock_(function(){ensureRevision_(payload.expectedRevision);var rows=records_(PHOENIX.SHEETS.EXERCISES), ex=rows.find(function(r){return String(r.id)===String(payload.exerciseId);});assert_(ex,'Exercise was not found.','EXERCISE_NOT_FOUND');var before=Object.assign({},ex);ex.active=false;ex.archivedAt=nowIso_();ex.updatedAt=nowIso_();replaceRecords_(PHOENIX.SHEETS.EXERCISES,rows);audit_('exercise',ex.id,'archive',before,ex);return{ok:true,revision:bumpRevision_()};});
}

function softDeleteSession(payload) { return setSessionDeleted_(payload,true); }
function restoreSession(payload) { return setSessionDeleted_(payload,false); }
function setSessionDeleted_(payload,deleted) {
  payload=payload||{}; assert_(payload.sessionId&&payload.idempotencyKey,'Session and request key are required.','SESSION_DELETE_INVALID');
  return withWriteLock_(function(){var duplicate=findIdempotent_(payload.idempotencyKey);if(duplicate)return duplicate;ensureRevision_(payload.expectedRevision);var rows=records_(PHOENIX.SHEETS.SESSIONS), session=rows.find(function(r){return String(r.id)===String(payload.sessionId);});assert_(session&&session.status!=='active','Only a finished session can be changed.','SESSION_DELETE_INVALID');var before=Object.assign({},session);session.deletedAt=deleted?nowIso_():'';session.deletedBy=deleted?'user':'';session.deleteReason=deleted?String(payload.reason||'user-delete'):'';session.updatedAt=nowIso_();replaceRecords_(PHOENIX.SHEETS.SESSIONS,rows);audit_('session',session.id,deleted?'soft-delete':'restore',publicSession_(before),publicSession_(session));rebuildExerciseStates_();var result={ok:true,deleted:deleted,revision:bumpRevision_(),nextRecommendations:states_().map(function(s){return{exerciseId:s.exerciseId,role:s.role,code:s.recommendationCode,message:RECOMMENDATION_COPY_[s.recommendationCode]||''};})};rememberIdempotent_(payload.idempotencyKey,result);return result;});
}

function applyMutations(payload) {
  payload=payload||{};
  assert_(Array.isArray(payload.operations)&&payload.operations.length&&payload.operations.length<=50,'One to fifty mutations are required.','MUTATIONS_INVALID');
  return withWriteLock_(function(){
    var context=requestContext_(), idempotency=contextRecords_(context,PHOENIX.SHEETS.IDEMPOTENCY), results=[], conflicts=[], touched={}, audits=[], idempotencyWrites=[], changedAny=false, initialVersions={};
    function touch(name,row){if(!touched[name])touched[name]=[];if(touched[name].indexOf(row)<0)touched[name].push(row);}
    function versionConflict(op,actual){var key=String(op.entityType||'')+'|'+String(op.entityId||'');if(initialVersions[key]===undefined)initialVersions[key]=Number(actual);actual=initialVersions[key];if(!op._recovering&&op.baseVersion!==undefined&&op.baseVersion!==null&&Number(op.baseVersion)!==Number(actual)){conflicts.push({opId:op.opId,entityType:op.entityType,entityId:op.entityId,expectedVersion:Number(op.baseVersion),actualVersion:Number(actual)});return true;}return false;}
    var pendingNew=[],newKeys={};payload.operations.forEach(function(op){assert_(op&&op.opId&&op.type,'Every mutation needs an operation id and type.','MUTATION_INVALID');if(!idempotency.some(function(row){return String(row.key)===String(op.opId);})){newKeys[op.opId]=true;pendingNew.push({key:op.opId,resultJson:json_({operation:op}),createdAt:nowIso_(),clientId:payload.clientId||'',entityType:op.entityType||'',entityId:op.entityId||'',baseVersion:op.baseVersion===undefined?'':op.baseVersion,status:'pending'});}});if(pendingNew.length){writeChangedRows_(context,PHOENIX.SHEETS.IDEMPOTENCY,pendingNew);idempotency=contextRecords_(context,PHOENIX.SHEETS.IDEMPOTENCY);}
    payload.operations.forEach(function(op){
      if(conflicts.length)return; // nothing in this batch will be saved, and later changes may depend on the refused one
      assert_(op&&op.opId&&op.type,'Every mutation needs an operation id and type.','MUTATION_INVALID');
      var prior=idempotency.find(function(row){return String(row.key)===String(op.opId);});
      if(prior&&(prior.status==='applied'||!prior.status)){results.push(parseJson_(prior.resultJson,{opId:op.opId,changed:false,replayed:true}));return;}if(prior&&prior.status==='pending'&&!newKeys[op.opId])op._recovering=true;
      var result=applyMutationOperation_(context,op,touch,versionConflict,audits);
      if(result.conflict)return;
      result.opId=op.opId; results.push(result); changedAny=changedAny||result.changed;
      prior.resultJson=json_(result);prior.status='applied';idempotencyWrites.push(prior);
    });
    if(conflicts.length){var conflictIds=conflicts.reduce(function(map,item){map[item.opId]=item;return map;},{}),conflictRows=idempotency.filter(function(row){return conflictIds[row.key];});conflictRows.forEach(function(row){row.status='conflict';row.resultJson=json_({conflict:conflictIds[row.key]});});if(conflictRows.length)writeChangedRows_(context,PHOENIX.SHEETS.IDEMPOTENCY,conflictRows);return{revision:Number(contextMeta_(context)[PHOENIX.APP_REVISION_KEY]||1),ackedOpIds:[],results:[],conflicts:conflicts};}
    Object.keys(touched).forEach(function(name){writeChangedRows_(context,name,touched[name]);});
    if(audits.length)writeChangedRows_(context,PHOENIX.SHEETS.AUDIT,audits);
    var revision=changedAny?bumpContextRevision_(context):Number(contextMeta_(context)[PHOENIX.APP_REVISION_KEY]||1);
    results.forEach(function(result){result.revision=revision;});
    idempotencyWrites.forEach(function(row){var match=results.find(function(result){return result.opId===row.key;});row.resultJson=json_(match||parseJson_(row.resultJson,{}));});
    if(idempotencyWrites.length)writeChangedRows_(context,PHOENIX.SHEETS.IDEMPOTENCY,idempotencyWrites);
    return{revision:revision,ackedOpIds:results.map(function(r){return r.opId;}),results:results,conflicts:[],patches:results.map(function(r){return r.patch;}).filter(Boolean)};
  });
}

function applyMutationOperation_(context,op,touch,versionConflict,audits) {
  var at=nowIso_(), p=op.payload||{}, rows,row,index,before,next,version;
  function audit(type,id,action,oldValue,newValue){audits.push({id:uuid_(),entityType:type,entityId:id,action:action,beforeJson:json_(oldValue),afterJson:json_(newValue),at:at});}
  if(op.type==='STARTING_WEIGHT_SET'){
    rows=contextRecords_(context,PHOENIX.SHEETS.TEMPLATES); row=rows.find(function(x){return String(x.id)===String(p.workoutId);}); assert_(row,'Workout was not found.','WORKOUT_NOT_FOUND');
    version=Number(row.version||1);
    var items=parseJson_(row.itemsJson,[]), slot=items.find(function(x){return String(x.slotId)===String(p.slotId);}); assert_(slot,'Workout slot was not found.','SLOT_NOT_FOUND');
    var exercise=contextRecords_(context,PHOENIX.SHEETS.EXERCISES).find(function(x){return String(x.id)===String(slot.exerciseId);}); assert_(exercise,'Exercise was not found.','EXERCISE_NOT_FOUND');
    var weight=normalizeStartingLoad_(exercise,p.weight); assert_(isFinite(weight)&&weight>=0&&weight<=1000,'Starting weight is invalid.','WEIGHT_INVALID');
    var key=progressionStateKey_(slot.exerciseId,slot.role,slot.policy), states=contextRecords_(context,PHOENIX.SHEETS.STATE), state=states.find(function(x){return String(x.stateKey||x.exerciseId)===String(key);});
    if(Number(slot.startWeight||0)===weight&&state&&Number(state.workingWeight||0)===weight&&!state.safetyHold)return{changed:false,entityVersion:version,patch:{type:'startingWeight',workoutId:row.id,slotId:slot.slotId,weight:weight,version:version}};if(versionConflict(op,version))return{conflict:true};
    before={slot:Object.assign({},slot),state:state?cleanRecord_(state):null}; slot.startWeight=weight; row.itemsJson=json_(items); row.updatedAt=at; row.version=version+1; touch(PHOENIX.SHEETS.TEMPLATES,row);
    if(!state){state=defaultExerciseState_(cleanRecord_(exercise),Object.assign({},slot,{startWeight:weight,calibration:true}));states.push(state);}else{var rowNumber=state.__rowNumber;next=defaultExerciseState_(cleanRecord_(exercise),Object.assign({},slot,{startWeight:weight,calibration:true}));Object.keys(next).forEach(function(k){state[k]=next[k];});state.__rowNumber=rowNumber;}
    state.workingWeight=weight;state.updatedAt=at;touch(PHOENIX.SHEETS.STATE,state);audit('progression-state',key,'reset-starting-weight',before,{slot:slot,state:cleanRecord_(state),exercise:cleanRecord_(exercise)});
    var activePatch=refreshSharedLoad_(context,slot,weight,touch);
    return{changed:true,entityVersion:row.version,patch:{type:'startingWeight',workoutId:row.id,slotId:slot.slotId,weight:weight,version:row.version,state:cleanRecord_(state),active:activePatch}};
  }
  if(op.type.indexOf('WORKOUT_')===0){
    rows=contextRecords_(context,PHOENIX.SHEETS.TEMPLATES); row=rows.find(function(x){return String(x.id)===String(op.entityId||p.id);});
    if(op.type==='WORKOUT_CREATE'){if(row&&op._recovering)return{changed:false,entityVersion:Number(row.version||1),patch:{type:'workout',workout:publicTemplate_(row)}};assert_(!row,'Workout id already exists.','WORKOUT_EXISTS');validateProgramItems_(p.kind||'strength',p.items||[]);row={id:p.id||('workout-'+uuid_()),name:String(p.name||'New workout').trim(),kind:p.kind||'strength',sequence:rows.length,itemsJson:json_(p.items||[]),updatedAt:at,version:1,archivedAt:''};rows.push(row);if(row.kind==='strength')syncWorkoutProgression_(context,[],p.items||[],touch,audits);touch(PHOENIX.SHEETS.TEMPLATES,row);audit('template',row.id,'create',null,cleanRecord_(row));return{changed:true,entityVersion:1,patch:{type:'workout',workout:publicTemplate_(row)}};}
    assert_(row,'Workout was not found.','WORKOUT_NOT_FOUND');version=Number(row.version||1);if(versionConflict(op,version))return{conflict:true};before=cleanRecord_(row);
    if(op.type==='WORKOUT_ARCHIVE'){if(row.archivedAt)return{changed:false,entityVersion:version,patch:{type:'workoutArchive',id:row.id}};var activeMembership=contextRecords_(context,PHOENIX.SHEETS.ROTATION).some(function(entry){return String(entry.workoutId)===String(row.id)&&String(entry.active).toLowerCase()!=='false';});assert_(!activeMembership,'Remove this workout from the rotation before archiving it.','WORKOUT_IN_ROTATION');row.archivedAt=at;}
    else if(op.type==='WORKOUT_DUPLICATE'){var existingDuplicate=p.newId&&rows.find(function(x){return String(x.id)===String(p.newId);});if(existingDuplicate)return{changed:false,entityVersion:Number(existingDuplicate.version||1),patch:{type:'workout',workout:publicTemplate_(existingDuplicate)}};var duplicate={id:p.newId||('workout-'+uuid_()),name:String(p.name||row.name+' copy'),kind:row.kind,sequence:rows.length,itemsJson:json_(parseJson_(row.itemsJson,[]).map(function(item){return Object.assign({},item,{slotId:'slot-'+uuid_()});})),updatedAt:at,version:1,archivedAt:''};rows.push(duplicate);touch(PHOENIX.SHEETS.TEMPLATES,duplicate);audit('template',duplicate.id,'duplicate',before,cleanRecord_(duplicate));return{changed:true,entityVersion:1,patch:{type:'workout',workout:publicTemplate_(duplicate)}};}
    else {next={name:p.name===undefined?row.name:String(p.name).trim(),kind:p.kind||row.kind,itemsJson:p.items===undefined?row.itemsJson:json_(p.items)};if(row.name===next.name&&row.kind===next.kind&&row.itemsJson===next.itemsJson)return{changed:false,entityVersion:version,patch:{type:'workout',workout:publicTemplate_(row)}};if(p.items!==undefined){validateProgramItems_(next.kind,p.items);if(next.kind==='strength'){var priorItems=parseJson_(row.itemsJson,[]);syncWorkoutProgression_(context,priorItems,p.items,touch,audits);next.itemsJson=json_(p.items);var changedItems=p.items.filter(function(item){var old=priorItems.find(function(x){return x.slotId===item.slotId;});return old&&old.exerciseId===item.exerciseId&&['sets','repMin','repMax','startWeight','restSeconds','policy','role','increment'].some(function(k){return String(old[k])!==String(item[k]);});});var workoutActivePatch=refreshActiveTargets_(context,row.id,changedItems,touch);changedItems.forEach(function(item){var old=priorItems.find(function(x){return x.slotId===item.slotId;});if(old&&Number(old.startWeight)!==Number(item.startWeight)){var shared=refreshSharedLoad_(context,item,Number(item.startWeight),touch);if(shared){if(workoutActivePatch)shared.changed=Array.from(new Set(shared.changed.concat(workoutActivePatch.changed)));workoutActivePatch=shared;}}});}}row.name=next.name;row.kind=next.kind;row.itemsJson=next.itemsJson;}
    row.updatedAt=at;row.version=version+1;touch(PHOENIX.SHEETS.TEMPLATES,row);audit('template',row.id,op.type.toLowerCase(),before,cleanRecord_(row));return{changed:true,entityVersion:row.version,patch:{type:'workout',workout:publicTemplate_(row),active:workoutActivePatch}};
  }
  if(op.type==='ROTATION_REPLACE'){
    rows=contextRecords_(context,PHOENIX.SHEETS.ROTATION);var desired=p.entries||[], workoutIds=contextRecords_(context,PHOENIX.SHEETS.TEMPLATES).reduce(function(map,x){if(!x.archivedAt)map[x.id]=true;return map;},{}),metaRows=contextRecords_(context,PHOENIX.SHEETS.META),rotationVersionRow=metaRows.find(function(x){return x.key===PHOENIX.ROTATION_VERSION_KEY;}),rotationIndexRow=metaRows.find(function(x){return x.key===PHOENIX.ROTATION_KEY;});if(!rotationVersionRow){rotationVersionRow={key:PHOENIX.ROTATION_VERSION_KEY,value:'1'};metaRows.push(rotationVersionRow);}if(!rotationIndexRow){rotationIndexRow={key:PHOENIX.ROTATION_KEY,value:'0'};metaRows.push(rotationIndexRow);}version=Number(rotationVersionRow.value||1);if(versionConflict(op,version))return{conflict:true};assert_(desired.length&&desired.every(function(x){return workoutIds[x.workoutId];}),'Rotation entries are invalid.','ROTATION_INVALID');
    var current=rows.filter(function(x){return String(x.active).toLowerCase()!=='false';}).sort(function(a,b){return Number(a.position)-Number(b.position);}),same=current.length===desired.length&&current.every(function(x,i){return String(x.id)===String(desired[i].id)&&String(x.workoutId)===String(desired[i].workoutId);});if(same)return{changed:false,entityVersion:version,patch:{type:'rotation',entries:desired,version:version,rotationIndex:Number(rotationIndexRow.value||0)}};
    var currentIndex=current.length?Number(rotationIndexRow.value||0)%current.length:0,currentCursor=current[currentIndex]&&current[currentIndex].id,activeId=contextMeta_(context)[PHOENIX.ACTIVE_SESSION_KEY],activeSession=activeId?contextRecords_(context,PHOENIX.SHEETS.SESSIONS).find(function(x){return String(x.id)===String(activeId)&&x.status==='active';}):null,activeCursor=activeSession&&parseJson_(activeSession.rotationCursorJson,{}).rotationEntryId,cursor=activeCursor||currentCursor;
    rows.forEach(function(x){x.active=false;x.version=Number(x.version||1)+1;x.updatedAt=at;touch(PHOENIX.SHEETS.ROTATION,x);});var nextEntries=desired.map(function(x,i){var existing=rows.find(function(r){return String(r.id)===String(x.id);});if(existing){existing.workoutId=x.workoutId;existing.position=i;existing.active=true;existing.updatedAt=at;touch(PHOENIX.SHEETS.ROTATION,existing);return existing;}var created={id:x.id||('rotation-'+uuid_()),workoutId:x.workoutId,position:i,active:true,version:1,updatedAt:at};rows.push(created);touch(PHOENIX.SHEETS.ROTATION,created);return created;});var remapped=nextEntries.findIndex(function(x){return String(x.id)===String(cursor);}),fallbackIndex=Math.min(currentIndex,nextEntries.length-1);rotationIndexRow.value=String(remapped>=0?remapped:fallbackIndex);if(activeSession&&activeCursor&&remapped<0){var activeCursorData=parseJson_(activeSession.rotationCursorJson,{});activeCursorData.nextAfterRemovalId=nextEntries[fallbackIndex].id;activeSession.rotationCursorJson=json_(activeCursorData);activeSession.updatedAt=at;touch(PHOENIX.SHEETS.SESSIONS,activeSession);}rotationVersionRow.value=String(version+1);touch(PHOENIX.SHEETS.META,rotationIndexRow);touch(PHOENIX.SHEETS.META,rotationVersionRow);audit('rotation','rotation','replace',current.map(cleanRecord_),nextEntries.map(cleanRecord_));return{changed:true,entityVersion:version+1,patch:{type:'rotation',entries:nextEntries.map(cleanRecord_),version:version+1,rotationIndex:Number(rotationIndexRow.value)}};
  }
  if(op.type.indexOf('EXERCISE_')===0){
    rows=contextRecords_(context,PHOENIX.SHEETS.EXERCISES);row=rows.find(function(x){return String(x.id)===String(op.entityId||p.id);});
    if(op.type==='EXERCISE_CREATE'){if(row&&op._recovering)return{changed:false,entityVersion:Number(row.version||1),patch:{type:'exercise',exercise:cleanRecord_(row)}};assert_(p.name&&p.movementFamily&&p.equipment,'Exercise fields are required.','EXERCISE_INVALID');row=Object.assign({id:p.id||('exercise-'+uuid_()),barWeight:0,increment:1,progressionFrequency:1,restSeconds:90,active:true,substituteId:'',archivedAt:'',version:1},p,{kind:p.movementFamily,muscleTagsJson:json_(p.muscleTags||[]),searchTagsJson:json_(p.searchTags||[]),updatedAt:at});validateExerciseLoading_(row);rows.push(row);touch(PHOENIX.SHEETS.EXERCISES,row);audit('exercise',row.id,'create',null,cleanRecord_(row));return{changed:true,entityVersion:1,patch:{type:'exercise',exercise:cleanRecord_(row)}};}
    assert_(row,'Exercise was not found.','EXERCISE_NOT_FOUND');version=Number(row.version||1);if(versionConflict(op,version))return{conflict:true};before=cleanRecord_(row);
    if(op.type==='EXERCISE_ARCHIVE'){if(row.archivedAt)return{changed:false,entityVersion:version,patch:{type:'exercise',exercise:cleanRecord_(row)}};var referenced=contextRecords_(context,PHOENIX.SHEETS.TEMPLATES).some(function(template){return !template.archivedAt&&parseJson_(template.itemsJson,[]).some(function(item){return String(item.exerciseId)===String(row.id);});});assert_(!referenced,'Replace or remove this exercise from future workouts before archiving it.','EXERCISE_IN_USE');row.active=false;row.archivedAt=at;}else {Object.keys(p).forEach(function(key){if(['id','version','updatedAt','__rowNumber','muscleTags','searchTags'].indexOf(key)<0)row[key]=p[key];});if(p.muscleTags)row.muscleTagsJson=json_(p.muscleTags);if(p.searchTags)row.searchTagsJson=json_(p.searchTags);}
    validateExerciseLoading_(row);var after=cleanRecord_(row);delete before.updatedAt;delete after.updatedAt;delete before.version;delete after.version;if(json_(before)===json_(after))return{changed:false,entityVersion:version,patch:{type:'exercise',exercise:cleanRecord_(row)}};row.version=version+1;row.updatedAt=at;touch(PHOENIX.SHEETS.EXERCISES,row);audit('exercise',row.id,op.type.toLowerCase(),before,cleanRecord_(row));return{changed:true,entityVersion:row.version,patch:{type:'exercise',exercise:cleanRecord_(row)}};
  }
  // A workout started on the device, possibly without signal and hours ago. What he trained from is kept as it was.
  if(op.type==='SESSION_START'){
    var begun=p.session||{};rows=contextRecords_(context,PHOENIX.SHEETS.SESSIONS);row=rows.find(function(x){return String(x.id)===String(op.entityId);});
    if(row)return{changed:false,entityVersion:Number(row.entityVersion||row.revision||1)};
    assert_(op.entityId&&begun.templateId&&['strength','cardio','recovery'].indexOf(begun.kind)>=0&&Array.isArray(begun.prescription)&&begun.prescription.length,'This workout has no exercises to start.','SESSION_START_INVALID');
    var metaRows=contextRecords_(context,PHOENIX.SHEETS.META),metaRow=function(key){var found=metaRows.find(function(x){return x.key===key;});if(!found){found={key:key,value:''};metaRows.push(found);}return found;};
    var activeRow=metaRow(PHOENIX.ACTIVE_SESSION_KEY),other=activeRow.value&&rows.find(function(x){return String(x.id)===String(activeRow.value)&&x.status==='active';});
    if(other){
      var otherDraft=parseJson_(other.draftJson,null),logged=Boolean(otherDraft&&(otherDraft.exercises||[]).some(function(ex){return(ex.sets||[]).some(function(set){return set.status==='complete'||set.attemptStatus==='logged';});}));
      if(logged&&p.replaceActive!==true){versionConflict(op,1);return{conflict:true};}
      before=publicSession_(other);other.status='incomplete';other.completedAt=at;other.updatedAt=at;other.deletedAt=at;other.deletedBy='phoenix';other.deleteReason='replaced-by-new-start';touch(PHOENIX.SHEETS.SESSIONS,other);audit('session',other.id,'replaced',before,publicSession_(other));
    }
    var templateIds=contextRecords_(context,PHOENIX.SHEETS.TEMPLATES).reduce(function(map,x){if(!x.archivedAt)map[x.id]=true;return map;},{}),entries=contextRecords_(context,PHOENIX.SHEETS.ROTATION).filter(function(x){return String(x.active).toLowerCase()!=='false'&&templateIds[x.workoutId];}).sort(function(a,b){return Number(a.position)-Number(b.position);});
    var place=entries.findIndex(function(x){return String(x.id)===String(p.rotationEntryId);});if(place<0)place=Number(metaRow(PHOENIX.ROTATION_KEY).value||0)%Math.max(1,entries.length);
    var startedAt=new Date(begun.startedAt);startedAt=isFinite(startedAt)&&startedAt<=new Date()?startedAt.toISOString():at;
    row={id:String(op.entityId),templateId:begun.templateId,templateName:String(begun.templateName||''),kind:begun.kind,status:'active',startedAt:startedAt,completedAt:'',rotationIndex:place,revision:1,symptomJson:'{}',prescriptionJson:json_(begun.prescription),finalizeKey:'',finalizeResultJson:'',updatedAt:at,rotationCursorJson:json_({rotationEntryId:p.rotationEntryId||'',workoutId:begun.templateId,sequence:place}),deletedAt:'',deletedBy:'',deleteReason:'',draftJson:'',draftVersion:0,entityVersion:1};
    rows.push(row);touch(PHOENIX.SHEETS.SESSIONS,row);activeRow.value=row.id;touch(PHOENIX.SHEETS.META,activeRow);
    return{changed:true,entityVersion:1};
  }
  if(op.type==='ACTIVE_PRESCRIPTION_SET'){
    rows=contextRecords_(context,PHOENIX.SHEETS.SESSIONS);row=rows.find(function(x){return String(x.id)===String(op.entityId)&&x.status==='active';});assert_(row,'Active workout was not found.','SESSION_NOT_ACTIVE');
    version=Number(row.entityVersion||row.revision||1);if(versionConflict(op,version))return{conflict:true};
    var prescription=parseJson_(row.prescriptionJson,[]),activeExercise=prescription.find(function(x){return x.sessionExerciseId===p.sessionExerciseId;});assert_(activeExercise,'Exercise was not found.','EXERCISE_NOT_FOUND');
    var editedItem={slotId:activeExercise.slotId,exerciseId:activeExercise.exerciseId,role:activeExercise.role,policy:activeExercise.policy,sets:Number(p.setCount),repMin:Number(p.repMin||p.reps),repMax:Number(p.repMax||p.repMin||p.reps),startWeight:Number(p.weight),restSeconds:activeExercise.restSeconds,managed:true,calibration:false};if(Number(activeExercise.increment)>0)editedItem.increment=Number(activeExercise.increment);
    validateProgramItems_('strength',[editedItem]);var libraryExercise=contextRecords_(context,PHOENIX.SHEETS.EXERCISES).find(function(x){return x.id===activeExercise.exerciseId;});normalizeStartingLoad_(libraryExercise,p.weight);
    var templateRow=contextRecords_(context,PHOENIX.SHEETS.TEMPLATES).find(function(x){return x.id===row.templateId;}),templateItems=templateRow?parseJson_(templateRow.itemsJson,[]):[],templateSlot=templateItems.find(function(x){return x.slotId===editedItem.slotId&&x.exerciseId===editedItem.exerciseId;});
    if(p.todayOnly!==true){
      syncWorkoutProgression_(context,[],[editedItem],touch,audits);
      if(templateSlot){Object.assign(templateSlot,editedItem);templateRow.itemsJson=json_(templateItems);templateRow.version=Number(templateRow.version||1)+1;templateRow.updatedAt=at;touch(PHOENIX.SHEETS.TEMPLATES,templateRow);}
    }
    var active=refreshActiveTargets_(context,row.templateId,[editedItem],touch,{sessionExerciseId:p.sessionExerciseId,todayOnly:p.todayOnly===true,forceWeight:true});
    audit('session',row.id,'adjust-active-prescription',activeExercise,editedItem);
    return{changed:true,entityVersion:row.entityVersion,patch:{type:'activePrescription',active:active,workout:templateSlot&&p.todayOnly!==true?publicTemplate_(templateRow):null}};
  }
  if(op.type==='ACTIVE_DRAFT_CHECKPOINT'){
    rows=contextRecords_(context,PHOENIX.SHEETS.SESSIONS);row=rows.find(function(x){return String(x.id)===String(op.entityId||p.sessionId);});assert_(row,'Workout session was not found.','SESSION_NOT_FOUND');if(row.status!=='active'||row.deletedAt)return{changed:false,entityVersion:Number(row.entityVersion||row.revision||1),obsolete:true};version=Number(row.entityVersion||row.revision||1);if(versionConflict(op,version))return{conflict:true};var draftJson=json_(p.draft||{});if(String(row.draftJson||'')===draftJson)return{changed:false,entityVersion:version,patch:{type:'activeDraft',sessionId:row.id,draftVersion:Number(row.draftVersion||0),entityVersion:version}};row.draftJson=draftJson;row.draftVersion=Number(row.draftVersion||0)+1;row.entityVersion=version+1;row.updatedAt=at;touch(PHOENIX.SHEETS.SESSIONS,row);return{changed:true,entityVersion:row.entityVersion,patch:{type:'activeDraft',sessionId:row.id,draftVersion:row.draftVersion,entityVersion:row.entityVersion}};
  }
  throw new Error('Unsupported mutation type: '+op.type);
}

function validateProgramItems_(kind,items){assert_(Array.isArray(items),'Workout items are required.','WORKOUT_INVALID');if(kind==='strength'){assert_(items.length>0,'Add at least one exercise before saving this workout.','WORKOUT_EMPTY');var ids={};items.forEach(function(item){assert_(item.slotId&&item.exerciseId&&!ids[item.slotId],'Every exercise needs a unique stable slot.','SLOT_INVALID');ids[item.slotId]=true;assert_(['primary','secondary','accessory'].indexOf(item.role)>=0,'Every exercise needs a valid role.','ROLE_INVALID');assert_(Number.isInteger(Number(item.sets))&&Number(item.sets)>=1&&Number(item.sets)<=10,'Sets must be whole numbers from 1 to 10.','SETS_INVALID');assert_(isFinite(Number(item.repMin))&&Number(item.repMin)>=1&&Number(item.repMax)>=Number(item.repMin)&&Number(item.repMax)<=1000,'Target range is invalid.','REP_RANGE_INVALID');assert_(Number(item.restSeconds)>=15&&Number(item.restSeconds)<=600,'Rest must be from 15 to 600 seconds.','REST_INVALID');assert_(item.increment===undefined||Number(item.increment)>0&&Number(item.increment)<=50,'Weight step must be above 0 and no more than 50 kg.','INCREMENT_INVALID');assert_(['strength-linear','double-progression','fixed','timed'].indexOf(item.policy||'double-progression')>=0,'Progression policy is invalid.','POLICY_INVALID');});}else assert_(items.length===1&&Number(items[0].durationMinutes)>=1,'Cardio duration is invalid.','DURATION_INVALID');}
function nextRotationPosition_(session,templates){assert_(templates&&templates.length,'Rotation has no sessions.','EMPTY_ROTATION');var cursorData=parseJson_(session.rotationCursorJson,{}),cursor=cursorData.rotationEntryId,index=cursor?templates.findIndex(function(row){return String(row.rotationEntryId)===String(cursor);}):-1;if(index<0&&cursorData.nextAfterRemovalId){var nextIndex=templates.findIndex(function(row){return String(row.rotationEntryId)===String(cursorData.nextAfterRemovalId);});if(nextIndex>=0)return nextIndex;}if(index<0)index=Math.min(Number(session.rotationIndex||0),templates.length-1);return nextRotationIndex_(index,templates.length);}

function validateExerciseLoading_(exercise) {
  assert_(isFinite(Number(exercise.increment))&&Number(exercise.increment)>0&&Number(exercise.increment)<=50,'Load increment must be greater than zero and at most 50 kg.','INCREMENT_INVALID');
  if(exercise.weightConvention==='barbell-total'){exercise.barWeight=20;exercise.increment=5;}
  if(exercise.progressionFrequency!==undefined)assert_(Number.isInteger(Number(exercise.progressionFrequency))&&Number(exercise.progressionFrequency)>=1&&Number(exercise.progressionFrequency)<=10,'Progression frequency must be from 1 to 10.','FREQUENCY_INVALID');
}

function syncWorkoutProgression_(context,oldItems,items,touch,audits) {
  var states=contextRecords_(context,PHOENIX.SHEETS.STATE),exercises=contextRecords_(context,PHOENIX.SHEETS.EXERCISES),at=nowIso_();
  items.forEach(function(item){
    var exercise=exercises.find(function(row){return row.id===item.exerciseId;});assert_(exercise&&!exercise.archivedAt&&String(exercise.active).toLowerCase()!=='false','Choose an active exercise from the library.','EXERCISE_NOT_FOUND');
    assert_((exercise.measureUnit||'reps')==='reps'||['timed','fixed'].indexOf(item.policy)>=0,'Use timed or fixed progression for this exercise unit.','POLICY_UNIT_INVALID');
    item.managed=true;item.calibration=false;delete item.introSetStages;item.startWeight=normalizeStartingLoad_(exercise,item.startWeight||0);
    var key=progressionStateKey_(item.exerciseId,item.role,item.policy),old=oldItems.find(function(slot){return slot.slotId===item.slotId;}),state=states.find(function(row){return String(row.stateKey||row.exerciseId)===key;}),before=state?cleanRecord_(state):null;
    if(old&&state&&state.managedDoseJson&&['exerciseId','role','policy','sets','repMin','repMax','startWeight'].every(function(k){return String(old[k])===String(item[k]);}))return;
    var reset=!old||!state||old.exerciseId!==item.exerciseId||old.role!==item.role||old.policy!==item.policy||Number(old.startWeight)!==Number(item.startWeight);
    if(reset){var fresh=defaultExerciseState_(exercise,item);if(state)Object.assign(state,fresh);else{state=fresh;states.push(state);}}
    else {
      var dose=parseJson_(state.managedDoseJson,{}),rangeChanged=Number(old.repMin)!==Number(item.repMin)||Number(old.repMax)!==Number(item.repMax);
      dose.sets=Number(item.sets);dose.repMin=Number(item.repMin);dose.repMax=Number(item.repMax);state.managedDoseJson=json_(dose);state.setCount=dose.sets;state.repMin=dose.repMin;state.repMax=dose.repMax;state.phase='build';
      var targets=parseJson_(state.setTargetsJson,[]);state.setTargetsJson=json_(Array.from({length:dose.sets},function(_,i){return rangeChanged?dose.repMin:Math.max(dose.repMin,Math.min(dose.repMax,Number(targets[i]||dose.repMin)));}));state.repTarget=JSON.parse(state.setTargetsJson)[0];
    }
    state.updatedAt=at;touch(PHOENIX.SHEETS.STATE,state);audits.push({id:uuid_(),entityType:'progression-state',entityId:key,action:'reset-starting-weight',beforeJson:json_(before),afterJson:json_({state:cleanRecord_(state),exercise:cleanRecord_(exercise)}),at:at});
  });
}

// Merge targets into an active draft without rewriting any logged result or its original target.
function refreshActiveTargets_(context,workoutId,items,touch,options) {
  options=options||{};if(!items.length)return null;
  var session=contextRecords_(context,PHOENIX.SHEETS.SESSIONS).find(function(row){return row.status==='active'&&row.templateId===workoutId;});if(!session)return null;
  var prescription=parseJson_(session.prescriptionJson,[]),draft=parseJson_(session.draftJson,null),exercises=contextRecords_(context,PHOENIX.SHEETS.EXERCISES),states=contextRecords_(context,PHOENIX.SHEETS.STATE),changed=[];
  items.forEach(function(item){var index=prescription.findIndex(function(ex){return ex.slotId===item.slotId&&ex.exerciseId===item.exerciseId&&(!options.sessionExerciseId||ex.sessionExerciseId===options.sessionExerciseId);});if(index<0)return;
    var prior=prescription[index],local=draft&&draft.exercises&&draft.exercises.find(function(ex){return ex.sessionExerciseId===prior.sessionExerciseId;}),work=local||prior,library=exercises.find(function(ex){return ex.id===item.exerciseId;}),stateMap={};states.forEach(function(state){stateMap[state.stateKey||state.exerciseId]=state;});
    var next=managedPrescription_({id:workoutId},item,library,stateMap,index,{});next.sessionExerciseId=prior.sessionExerciseId;
    if(options.forceWeight)next.sets.forEach(function(set){set.plannedWeight=Number(item.startWeight);set.actualWeight=Number(item.startWeight);});
    var lastLogged=-1;work.sets.forEach(function(set,i){if(set.status==='complete'||set.attemptStatus==='logged')lastLogged=i;});
    while(next.sets.length<=lastLogged)next.sets.push(Object.assign({},prior.sets[next.sets.length]));
    next.sets=next.sets.map(function(set,i){var old=work.sets[i];if(old&&(old.status==='complete'||old.attemptStatus==='logged'))return Object.assign({},old);return Object.assign({},set,{rir:old?old.rir:'',actualReps:old?old.actualReps:'',actualValue:old?old.actualValue:'',actualWeight:old&&old._weightEdited?old.actualWeight:set.actualWeight,attemptStatus:'unlogged'});});
    next.sessionOnlyAdjustment=options.todayOnly===true;next.baselineAfterLogged=lastLogged>=0&&next.sets.every(function(set){return set.status==='complete';});next.reason={code:'BUILD_REPS',message:options.todayOnly?'Today only: future targets stay the same.':'Targets updated. Logged sets are kept; remaining work and future progression use your changes.',inputs:{manualAdjustment:true}};
    prescription[index]=next;if(draft){var draftIndex=draft.exercises.findIndex(function(ex){return ex.sessionExerciseId===next.sessionExerciseId;});if(draftIndex>=0)draft.exercises[draftIndex]=Object.assign({},work,next);}
    changed.push(next.sessionExerciseId);
  });
  if(!changed.length)return null;session.prescriptionJson=json_(prescription);if(draft)session.draftJson=json_(draft);session.entityVersion=Number(session.entityVersion||session.revision||1)+1;session.draftVersion=Number(session.draftVersion||0)+1;session.revision=Number(session.revision||1)+1;session.updatedAt=nowIso_();touch(PHOENIX.SHEETS.SESSIONS,session);
  return {session:publicSession_(session),changed:changed};
}

// Separate behavior migration: never reinstall seed workouts or replay the user's history.
function ensureFlexibleInstallation_() {
  if(metaMap_().flexibleBehavior===PHOENIX.BEHAVIOR_VERSION)return;
  return withWriteLock_(function(){
    if(metaMap_().flexibleBehavior===PHOENIX.BEHAVIOR_VERSION)return;
    var templates=records_(PHOENIX.SHEETS.TEMPLATES),states=states_(),exercises=allExercises_(),at=nowIso_(),audits=[];
    function recordAudit(type,id,action,before,after){audits.push({id:uuid_(),entityType:type,entityId:id,action:action,beforeJson:json_(before),afterJson:json_(after),at:at});}
    templates.filter(function(row){return !row.archivedAt&&row.kind==='strength';}).forEach(function(row){
      var items=parseJson_(row.itemsJson,[]);items.forEach(function(item){
        var exercise=exercises.find(function(ex){return ex.id===item.exerciseId;});if(!exercise)return;
        var key=progressionStateKey_(item.exerciseId,item.role,item.policy),legacyKey=progressionStateKey_(item.exerciseId,item.role,item.policy),state=states.find(function(x){return x.stateKey===key;});
        if(!state){state=defaultExerciseState_(exercise,item);states.push(state);}
        state.phase='build';if(!state.managedDoseJson)state.managedDoseJson=json_({sets:item.sets,repMin:item.repMin,repMax:item.repMax,startWeight:item.startWeight});
        if(['GETTING_STARTED','BUILD_VOLUME','MISSING_RIR','INTRODUCTION'].indexOf(state.recommendationCode)>=0)state.recommendationCode='BUILD_REPS';state.updatedAt=at;
        recordAudit('progression-state',key,'program-state-reset',null,{state:state,exercise:exercise});item.managed=true;item.calibration=false;delete item.introSetStages;
      });row.itemsJson=json_(items);row.version=Number(row.version||1)+1;row.updatedAt=at;
    });
    exercises.forEach(function(ex){if(ex.weightConvention==='barbell-total'){var before=Object.assign({},ex);ex.increment=5;ex.version=Number(ex.version||1)+1;ex.updatedAt=at;recordAudit('exercise',ex.id,'exercise_update',before,{increment:5});}});
    replaceRecords_(PHOENIX.SHEETS.TEMPLATES,templates);replaceRecords_(PHOENIX.SHEETS.STATE,states);replaceRecords_(PHOENIX.SHEETS.EXERCISES,exercises);
    upsertRecord_(PHOENIX.SHEETS.SETTINGS,'key',{key:'smallestPlate',valueJson:'2.5',updatedAt:at});
    if(audits.length)appendRecords_(PHOENIX.SHEETS.AUDIT,audits);
    setMeta_('flexibleBehavior',PHOENIX.BEHAVIOR_VERSION);bumpRevision_();return {changed:true};
  });
}

function refreshSharedLoad_(context,slot,weight,touch) {
  var active=contextRecords_(context,PHOENIX.SHEETS.SESSIONS).find(function(row){return row.status==='active';});if(!active)return null;
  var template=contextRecords_(context,PHOENIX.SHEETS.TEMPLATES).find(function(row){return row.id===active.templateId;}),items=template?parseJson_(template.itemsJson,[]):[];
  var key=progressionStateKey_(slot.exerciseId,slot.role,slot.policy),matches=items.filter(function(item){return progressionStateKey_(item.exerciseId,item.role,item.policy)===key;}).map(function(item){return Object.assign({},item,{startWeight:weight});});
  return refreshActiveTargets_(context,active.templateId,matches,touch,{forceWeight:true});
}
