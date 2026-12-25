'use strict';

function setupProject() {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  assert_(spreadsheet, 'Open Phoenix from a Google Sheet and run setupProject() from its bound Apps Script project.', 'NO_ACTIVE_SPREADSHEET');
  return withSetupLock_(function () {
    Object.keys(PHOENIX.HEADERS).forEach(function (name) { ensureSheet_(spreadsheet, name, PHOENIX.HEADERS[name]); });
    seedProject_(spreadsheet);
    migrateV2_(spreadsheet);
    var migration=migrateV3_(spreadsheet);
    var program = installRecompProgram_(spreadsheet);
    PropertiesService.getScriptProperties().setProperty(PHOENIX.PROPERTY_SPREADSHEET_ID, spreadsheet.getId());
    CacheService.getScriptCache().remove('bootstrap');
    return { ok: true, spreadsheetName: spreadsheet.getName(), spreadsheetId: spreadsheet.getId(), schemaVersion: PHOENIX.SCHEMA_VERSION, migration:migration, program:program, message: 'Phoenix is ready. Deploy the web app as yourself with access restricted to yourself.' };
  });
}

function migrateV3_(spreadsheet) {
  var at = nowIso_();
  var changed={Exercises:0,Templates:0,RotationEntries:0,Sessions:0}, exercises = setupRecords_(spreadsheet, PHOENIX.SHEETS.EXERCISES).map(function (row) {
    if (row.version === '' || row.version === undefined){row.version = 1;changed.Exercises++;}
    return row;
  });
  if(changed.Exercises)replaceSetupRecords_(spreadsheet, PHOENIX.SHEETS.EXERCISES, exercises);
  var templates = setupRecords_(spreadsheet, PHOENIX.SHEETS.TEMPLATES).map(function (row) {
    if (row.version === '' || row.version === undefined){row.version = 1;changed.Templates++;}
    if (row.archivedAt === undefined){row.archivedAt = '';changed.Templates++;}
    return row;
  });
  if(changed.Templates)replaceSetupRecords_(spreadsheet, PHOENIX.SHEETS.TEMPLATES, templates);
  var existingRotation = setupRecords_(spreadsheet, PHOENIX.SHEETS.ROTATION);
  var present = existingRotation.reduce(function (map, row) { map[String(row.workoutId)] = true; return map; }, {});
  templates.filter(function (row) { return !row.archivedAt; }).sort(function (a,b) { return Number(a.sequence)-Number(b.sequence); }).forEach(function (row) {
    if (!present[String(row.id)]){existingRotation.push({ id:'rotation-' + row.id, workoutId:row.id, position:existingRotation.length, active:true, version:1, updatedAt:at });changed.RotationEntries++;}
  });
  if(changed.RotationEntries)replaceSetupRecords_(spreadsheet, PHOENIX.SHEETS.ROTATION, existingRotation);
  var sessions = setupRecords_(spreadsheet, PHOENIX.SHEETS.SESSIONS).map(function (row) {
    if (row.draftJson === undefined){row.draftJson = '';changed.Sessions++;}
    if (row.draftVersion === '' || row.draftVersion === undefined){row.draftVersion = 0;changed.Sessions++;}
    if (row.entityVersion === '' || row.entityVersion === undefined){row.entityVersion = Number(row.revision || 1);changed.Sessions++;}
    return row;
  });
  if(changed.Sessions)replaceSetupRecords_(spreadsheet, PHOENIX.SHEETS.SESSIONS, sessions);
  upsertSetupMeta_(spreadsheet, 'schemaVersion', PHOENIX.SCHEMA_VERSION);
  return{changed:changed,rowCounts:{Exercises:exercises.length,Templates:templates.length,RotationEntries:existingRotation.length,Sessions:sessions.length},historyChecksum:setupChecksum_(sessions.map(function(row){return[row.id,row.prescriptionJson,row.deletedAt];}))};
}

function setupChecksum_(value){var text=json_(value),hash=0;for(var i=0;i<text.length;i++)hash=((hash<<5)-hash+text.charCodeAt(i))|0;return String(hash>>>0);}

function replaceSetupRecords_(spreadsheet, name, rows) {
  var headers = PHOENIX.HEADERS[name], target = spreadsheet.getSheetByName(name), oldRows = Math.max(0, target.getLastRow() - 1);
  if (oldRows) target.getRange(2, 1, oldRows, headers.length).clearContent();
  if (rows.length) target.getRange(2, 1, rows.length, headers.length).setValues(rows.map(function (row) { return headers.map(function (header) { return row[header] === undefined ? '' : row[header]; }); }));
}

function migrateV2_(spreadsheet) {
  var seeds = seedExercises_().reduce(function (map, row) { map[row.id] = row; return map; }, {});
  var existingExercises=setupRecords_(spreadsheet, PHOENIX.SHEETS.EXERCISES), exercises = existingExercises.map(function (row) {
    var seed = seeds[row.id] || {}, next = Object.assign({}, row);
    ['movementFamily','muscleTagsJson','searchTagsJson','measureUnit','laterality','weightConvention','archivedAt'].forEach(function (key) { if (next[key] === '' || next[key] === undefined) next[key] = seed[key] === undefined ? '' : seed[key]; });
    if (!next.movementFamily) next.movementFamily = next.kind;
    if (!next.measureUnit) next.measureUnit = 'reps';
    if (!next.laterality) next.laterality = 'bilateral';
    return next;
  });
  if(json_(existingExercises)!==json_(exercises))replaceSetupRecords_(spreadsheet, PHOENIX.SHEETS.EXERCISES, exercises);
  var existingTemplates=setupRecords_(spreadsheet, PHOENIX.SHEETS.TEMPLATES), templates = existingTemplates.map(function (row) {
    var next = Object.assign({}, row), items = parseJson_(row.itemsJson, []);
    next.itemsJson = json_(items.map(function (item, index) {
      if (item.slotId && item.role && item.repMin !== undefined && item.repMax !== undefined) return item;
      var role = item.role || (index === 0 ? 'primary' : index < 3 ? 'secondary' : 'accessory'), defaults = roleDefaults_(role, item.calibration === false ? 'build' : 'calibration');
      return Object.assign({}, item, { slotId:item.slotId || row.id + '-' + (index + 1), role:role, policy:item.policy || 'double-progression', repMin:Number(item.repMin || item.reps || defaults.repMin), repMax:Number(item.repMax || item.reps || defaults.repMax), restSeconds:Number(item.restSeconds || defaults.restSeconds) });
    })); return next;
  });
  if(json_(existingTemplates)!==json_(templates))replaceSetupRecords_(spreadsheet, PHOENIX.SHEETS.TEMPLATES, templates);
  var firstItems={};templates.forEach(function(row){parseJson_(row.itemsJson,[]).forEach(function(item){if(!firstItems[item.exerciseId])firstItems[item.exerciseId]=item;});});
  var existingStates=setupRecords_(spreadsheet,PHOENIX.SHEETS.STATE),states=existingStates.map(function(row){var next=Object.assign({},row),item=firstItems[row.exerciseId]||{role:'accessory',policy:'double-progression'},phase=row.phase||'calibration',defaults=roleDefaults_(item.role,phase);if(!next.stateKey)next.stateKey=progressionStateKey_(row.exerciseId,item.role,item.policy);if(!next.role)next.role=item.role;if(!next.policy)next.policy=item.policy;if(!next.setCount)next.setCount=Number(item.sets||defaults.sets);if(!next.repMin)next.repMin=Number(item.repMin||item.reps||defaults.repMin);if(!next.repMax)next.repMax=Number(item.repMax||item.reps||defaults.repMax);if(next.stableExposures==='')next.stableExposures=Number(row.calibrationStep||0);if(next.underperformanceStreak==='')next.underperformanceStreak=0;if(next.upperConfirmations==='')next.upperConfirmations=0;if(next.introExposureCount==='')next.introExposureCount=0;if(!next.recommendationCode)next.recommendationCode='GETTING_STARTED';if(!next.recommendationInputsJson)next.recommendationInputsJson='{}';return next;});
  if(json_(existingStates)!==json_(states))replaceSetupRecords_(spreadsheet,PHOENIX.SHEETS.STATE,states);
  upsertSetupMeta_(spreadsheet, 'schemaVersion', PHOENIX.SCHEMA_VERSION);
}

function withSetupLock_(callback) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var result = callback();
    SpreadsheetApp.flush();
    return result;
  } finally { lock.releaseLock(); }
}

function ensureSheet_(spreadsheet, name, headers) {
  var target = spreadsheet.getSheetByName(name) || spreadsheet.insertSheet(name);
  var lastColumn = target.getLastColumn();
  var existing = lastColumn ? target.getRange(1, 1, 1, lastColumn).getValues()[0].map(String) : [];
  var incompatible = existing.some(function (header, index) { return header && headers[index] !== header; });
  if (incompatible && target.getLastRow() > 1) throw new Error('Sheet "' + name + '" has reordered or unknown columns. Phoenix will not overwrite it. Restore the Phoenix columns, then rerun setupProject().');
  // Schema upgrades are append-only. Existing values and historical snapshots are never rewritten.
  target.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#1e232b').setFontColor('#ffffff');
  target.setFrozenRows(1);
}

function setupRecords_(spreadsheet, name) {
  var values = spreadsheet.getSheetByName(name).getDataRange().getValues();
  if (values.length < 2) return [];
  var headers = values[0].map(String);
  return values.slice(1).filter(function (row) { return row.some(function (value) { return value !== ''; }); }).map(function (row) {
    return headers.reduce(function (record, header, index) { record[header] = row[index]; return record; }, {});
  });
}

function setupAppend_(spreadsheet, name, rows) {
  if (!rows.length) return;
  var headers = PHOENIX.HEADERS[name];
  var target = spreadsheet.getSheetByName(name);
  target.getRange(target.getLastRow() + 1, 1, rows.length, headers.length).setValues(rows.map(function (row) { return headers.map(function (header) { return row[header] === undefined ? '' : row[header]; }); }));
}

function missingSeedRows_(existing, seeds, keyField) {
  var present = (existing || []).reduce(function (map, row) { map[String(row[keyField])] = true; return map; }, {});
  return (seeds || []).filter(function (row) { return !present[String(row[keyField])]; });
}

function ensureSeedRows_(spreadsheet, name, keyField, seeds) {
  var missing = missingSeedRows_(setupRecords_(spreadsheet, name), seeds, keyField);
  setupAppend_(spreadsheet, name, missing);
  return missing.length;
}

function seedProject_(spreadsheet) {
  ensureSeedRows_(spreadsheet, PHOENIX.SHEETS.META, 'key', [
    { key: 'schemaVersion', value: PHOENIX.SCHEMA_VERSION },
    { key: PHOENIX.ROTATION_KEY, value: '0' },
    { key: PHOENIX.ROTATION_VERSION_KEY, value: '1' },
    { key: PHOENIX.APP_REVISION_KEY, value: '1' },
    { key: PHOENIX.ACTIVE_SESSION_KEY, value: '' }
  ]);
  ensureSeedRows_(spreadsheet, PHOENIX.SHEETS.SETTINGS, 'key', [
    { key: 'theme', valueJson: json_('dark'), updatedAt: nowIso_() },
    { key: 'barbellWeight', valueJson: '20', updatedAt: nowIso_() },
    { key: 'smallestPlate', valueJson: '5', updatedAt: nowIso_() },
    { key: 'programVersion', valueJson: json_(PHOENIX.PROGRAM_VERSION), updatedAt: nowIso_() }
  ]);
  ensureSeedRows_(spreadsheet, PHOENIX.SHEETS.EXERCISES, 'id', seedExercises_());
  ensureSeedRows_(spreadsheet, PHOENIX.SHEETS.TEMPLATES, 'id', seedTemplates_());
  upsertSetupMeta_(spreadsheet, 'schemaVersion', PHOENIX.SCHEMA_VERSION);

  // Apps Script may defer range writes; flush before reading newly seeded rows back.
  SpreadsheetApp.flush();
  var exerciseMap = setupRecords_(spreadsheet, PHOENIX.SHEETS.EXERCISES).reduce(function (map, ex) { map[String(ex.id)] = ex; return map; }, {});
  var firstItems = {};
  setupRecords_(spreadsheet, PHOENIX.SHEETS.TEMPLATES).forEach(function (template) { parseJson_(template.itemsJson, []).forEach(function (item) { if (item.exerciseId && !firstItems[item.exerciseId]) firstItems[item.exerciseId] = item; }); });
  var stateSeeds = Object.keys(firstItems).map(function (id) {
    assert_(exerciseMap[id], 'Template references missing exercise "' + id + '". Rerun setupProject() after pushing all Phoenix files.', 'SETUP_EXERCISE_MISSING');
    var state = defaultExerciseState_(exerciseMap[id], firstItems[id]);
    state.updatedAt = nowIso_();
    return state;
  });
  ensureSeedRows_(spreadsheet, PHOENIX.SHEETS.STATE, 'exerciseId', stateSeeds);
}

function upsertSetupMeta_(spreadsheet, key, value) {
  var rows = setupRecords_(spreadsheet, PHOENIX.SHEETS.META), found = false, changed=false;
  rows.forEach(function (row) { if (String(row.key) === String(key)) { if(String(row.value)!==String(value)){row.value = String(value);changed=true;} found = true; } });
  if (!found){rows.push({ key:key, value:String(value) });changed=true;}
  if(!changed)return false;
  var sheet = spreadsheet.getSheetByName(PHOENIX.SHEETS.META), headers = PHOENIX.HEADERS.Meta;
  if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).clearContent();
  if (rows.length) sheet.getRange(2, 1, rows.length, headers.length).setValues(rows.map(function (row) { return headers.map(function (header) { return row[header] === undefined ? '' : row[header]; }); }));
  return true;
}

function seedExercises_() {
  var at = nowIso_();
  function ex(id, name, family, equipment, barWeight, increment, rest, laterality, weightConvention, muscles) { return { id:id, name:name, kind:family, equipment:equipment, barWeight:barWeight, increment:increment, progressionFrequency:1, restSeconds:rest, active:true, substituteId:'', updatedAt:at, movementFamily:family, muscleTagsJson:json_(muscles || []), searchTagsJson:'[]', measureUnit:name.indexOf('seconds') >= 0 || name.indexOf('carry') >= 0 ? 'seconds' : 'reps', laterality:laterality || 'bilateral', weightConvention:weightConvention || (equipment === 'barbell' ? 'barbell-total' : equipment === 'dumbbell' ? 'dumbbell-each' : 'external-total'), archivedAt:'' }; }
  return [
    ex('box-squat','Box squat','squat-knee-dominant','barbell',20,5,150,'bilateral','barbell-total',['quadriceps','glutes']), ex('back-squat','Back squat — controlled depth','squat-knee-dominant','barbell',20,5,180,'bilateral','barbell-total',['quadriceps','glutes']),
    ex('bench-press','Bench press','horizontal-push','barbell',20,5,150,'bilateral','barbell-total',['chest','triceps']), ex('incline-db-press','Incline dumbbell press (each)','horizontal-push','dumbbell',0,2,120,'bilateral','dumbbell-each',['chest','triceps']), ex('db-overhead-press','Seated dumbbell overhead press (each)','vertical-push','dumbbell',0,2,120,'bilateral','dumbbell-each',['shoulders','triceps']),
    ex('cable-row','Seated cable row','horizontal-pull','cable',0,5,120,'bilateral','stack-total',['back','biceps']), ex('one-arm-db-row','One-arm dumbbell row','horizontal-pull','dumbbell',0,2,120,'unilateral','dumbbell-each',['back','biceps']), ex('lat-pulldown','Lat pulldown','vertical-pull','cable',0,5,120,'bilateral','stack-total',['lats','biceps']),
    ex('supported-split-squat','Supported split squat','squat-knee-dominant','bodyweight',0,2,120,'unilateral','added-load',['quadriceps','glutes']), ex('glute-bridge','Glute bridge','hinge','bodyweight',0,5,90,'bilateral','added-load',['glutes']), ex('wall-hinge','Wall hip-hinge drill','hinge','bodyweight',0,5,60,'bilateral','bodyweight',['glutes']),
    ex('suitcase-carry','Suitcase carry (each side)','carry','dumbbell',0,2,90,'unilateral','dumbbell-each',['trunk','grip']), ex('bird-dog','Bird dog (each side)','trunk-control','bodyweight',0,1,60,'unilateral','bodyweight',['trunk']), ex('side-plank','Side plank regression (seconds)','trunk-control','bodyweight',0,5,60,'unilateral','bodyweight',['trunk']), ex('calf-raise','Standing dumbbell calf raise','calf','dumbbell',0,2,75,'bilateral','dumbbell-each',['calves']),
    ex('barbell-overhead-press','Standing barbell overhead press','vertical-push','barbell',20,10,210,'bilateral','barbell-total',['shoulders','triceps']),
    ex('incline-barbell-bench','Barbell incline bench press','horizontal-push','barbell',20,10,120,'bilateral','barbell-total',['chest','triceps']),
    ex('lateral-raise','Dumbbell lateral raise (each)','shoulder-abduction','dumbbell',0,2,75,'bilateral','dumbbell-each',['shoulders']),
    ex('db-curl','Dumbbell curl (each)','arm-flexion','dumbbell',0,2,75,'bilateral','dumbbell-each',['biceps']),
    ex('triceps-pressdown','Cable triceps pressdown','arm-extension','cable',0,5,75,'bilateral','stack-total',['triceps']),
    ex('seated-leg-curl','Seated leg curl','knee-flexion','machine',0,5,120,'bilateral','stack-total',['hamstrings']),
    ex('lying-leg-curl','Lying leg curl','knee-flexion','machine',0,5,120,'bilateral','stack-total',['hamstrings']),
    ex('single-leg-seated-curl','Single-leg seated leg curl','knee-flexion','machine',0,5,120,'unilateral','stack-total',['hamstrings']),
    ex('standing-machine-leg-curl','Standing machine leg curl','knee-flexion','machine',0,5,120,'bilateral','stack-total',['hamstrings'])
  ].map(function(row){ var substitutes={'seated-leg-curl':'lying-leg-curl','lying-leg-curl':'single-leg-seated-curl','single-leg-seated-curl':'standing-machine-leg-curl','standing-machine-leg-curl':'seated-leg-curl'};if(row.weightConvention==='barbell-total'){row.barWeight=20;row.increment=10;}row.substituteId=substitutes[row.id]||row.substituteId;return row; });
}

function seedTemplates_() {
  var at = nowIso_();
  function item(slotId, exerciseId, role, sets, repMin, repMax, startWeight, restSeconds) { return { slotId:slotId, exerciseId:exerciseId, role:role, sets:sets, repMin:repMin, repMax:repMax, startWeight:startWeight, restSeconds:restSeconds, policy:role==='primary'?'strength-linear':'double-progression', calibration:true, managed:true, programVersion:PHOENIX.PROGRAM_VERSION }; }
  function legCurl(slotId) { return Object.assign(item(slotId,'seated-leg-curl','accessory',3,8,12,10,120),{introSetStages:[1,1,1,2,2,2]}); }
  function strength(id, name, sequence, items) { return { id: id, name: name, kind: 'strength', sequence: sequence, itemsJson: json_(items), updatedAt: at }; }
  function cardio(id, name, sequence, duration, activity, recovery) { return { id: id, name: name, kind: recovery ? 'recovery' : 'cardio', sequence: sequence, itemsJson: json_([{ activity: activity, durationMinutes: duration, effort: 'easy' }]), updatedAt: at }; }
  return [
    strength('recomp-a','Day A',0,[item('recomp-a-1','bench-press','primary',3,5,5,20,210),item('recomp-a-2','supported-split-squat','secondary',3,8,12,0,120),legCurl('recomp-a-leg-curl'),item('recomp-a-3','cable-row','secondary',3,8,12,10,120),item('recomp-a-4','lateral-raise','accessory',2,12,20,2,75),item('recomp-a-5','triceps-pressdown','accessory',2,10,15,5,75)]),
    strength('recomp-b','Day B',1,[item('recomp-b-1','barbell-overhead-press','primary',3,5,5,20,210),item('recomp-b-2','back-squat','secondary',3,8,12,20,120),legCurl('recomp-b-leg-curl'),item('recomp-b-3','lat-pulldown','secondary',3,8,12,10,120),item('recomp-b-4','incline-barbell-bench','secondary',3,8,12,20,120),item('recomp-b-5','db-curl','accessory',2,10,15,2,75)]),
    strength('recomp-c','Day C',2,[item('recomp-c-1','lat-pulldown','primary',3,5,5,10,210),item('recomp-c-2','supported-split-squat','secondary',3,8,12,0,120),item('recomp-c-3','incline-barbell-bench','secondary',3,8,12,20,120),item('recomp-c-4','cable-row','secondary',2,8,12,10,120),item('recomp-c-5','lateral-raise','accessory',2,12,20,2,75),item('recomp-c-6','db-curl','accessory',2,10,15,2,75),item('recomp-c-7','triceps-pressdown','accessory',2,10,15,5,75)])
  ];
}

// One-time replacement. Archive old workouts; never erase history or the library.
function installRecompProgram_(spreadsheet) {
  var meta=setupRecords_(spreadsheet,PHOENIX.SHEETS.META);
  var revision=PHOENIX.PROGRAM_REVISION||PHOENIX.PROGRAM_VERSION;
  if(meta.some(function(row){return row.key==='installedProgramRevision'&&String(row.value)===revision;}))return {changed:false};
  var upgradingSameProgram=meta.some(function(row){return row.key==='installedProgram'&&String(row.value)===PHOENIX.PROGRAM_VERSION;});
  var at=nowIso_(), templates=setupRecords_(spreadsheet,PHOENIX.SHEETS.TEMPLATES), rotation=setupRecords_(spreadsheet,PHOENIX.SHEETS.ROTATION), states=setupRecords_(spreadsheet,PHOENIX.SHEETS.STATE), settings=setupRecords_(spreadsheet,PHOENIX.SHEETS.SETTINGS), exercises=setupRecords_(spreadsheet,PHOENIX.SHEETS.EXERCISES);
  var backup={templates:templates,rotation:rotation,states:states,settings:settings,exercises:exercises},backupText=json_(backup),backupId=uuid_(),parts=Math.ceil(backupText.length/10000);
  // Small JSON chunks also stay below the Sheet cell limit when characters need escaping.
  for(var part=0;part<parts;part++)setupAppend_(spreadsheet,PHOENIX.SHEETS.AUDIT,[{id:uuid_(),entityType:'program',entityId:PHOENIX.PROGRAM_VERSION,action:'replace-program-backup',beforeJson:json_({backupId:backupId,part:part,parts:parts,data:backupText.slice(part*10000,(part+1)*10000)}),afterJson:'{}',at:at}]);
  var seeds=seedTemplates_(), ids=seeds.map(function(row){return row.id;});
  templates.forEach(function(row){if(ids.indexOf(row.id)<0&&!row.archivedAt){row.archivedAt=at;row.updatedAt=at;row.version=Number(row.version||1)+1;}});
  seeds.forEach(function(seed){var row=templates.find(function(x){return x.id===seed.id;});if(row)Object.assign(row,seed,{archivedAt:'',version:Number(row.version||1)+1});else templates.push(Object.assign({},seed,{archivedAt:'',version:1}));});
  rotation.forEach(function(row){row.active=false;row.updatedAt=at;row.version=Number(row.version||1)+1;});
  seeds.forEach(function(seed,index){var id='rotation-'+seed.id,row=rotation.find(function(x){return x.id===id;});if(row)Object.assign(row,{workoutId:seed.id,position:index,active:true,updatedAt:at});else rotation.push({id:id,workoutId:seed.id,position:index,active:true,version:1,updatedAt:at});});
  var librarySeeds=seedExercises_();librarySeeds.forEach(function(seed){if(!exercises.some(function(x){return x.id===seed.id;}))exercises.push(seed);});
  exercises.forEach(function(row){if(row.weightConvention==='barbell-total'){row.barWeight=20;row.increment=10;row.version=Number(row.version||1)+1;}});
  var map=exercises.reduce(function(result,row){result[row.id]=row;return result;},{}), newKeys={};
  seeds.forEach(function(seed){parseJson_(seed.itemsJson,[]).forEach(function(item){var key=progressionStateKey_(item.exerciseId,item.role,item.policy);if(newKeys[key])return;newKeys[key]=true;var next=defaultExerciseState_(map[item.exerciseId],item);next.updatedAt=at;var index=states.findIndex(function(row){return String(row.stateKey||row.exerciseId)===key;}),before=index>=0?Object.assign({},states[index]):null;if(index>=0&&upgradingSameProgram)return;if(index>=0)states[index]=next;else states.push(next);setupAppend_(spreadsheet,PHOENIX.SHEETS.AUDIT,[{id:uuid_(),entityType:'progression-state',entityId:key,action:index>=0?'program-state-reset':'program-state-created',beforeJson:json_(before),afterJson:json_({state:next,exercise:map[item.exerciseId]}),at:at}]);});});
  [{key:'barbellWeight',value:20},{key:'smallestPlate',value:5},{key:'programVersion',value:PHOENIX.PROGRAM_VERSION}].forEach(function(change){var row=settings.find(function(x){return x.key===change.key;});if(row){row.valueJson=json_(change.value);row.updatedAt=at;}else settings.push({key:change.key,valueJson:json_(change.value),updatedAt:at});});
  replaceSetupRecords_(spreadsheet,PHOENIX.SHEETS.TEMPLATES,templates);replaceSetupRecords_(spreadsheet,PHOENIX.SHEETS.ROTATION,rotation);replaceSetupRecords_(spreadsheet,PHOENIX.SHEETS.EXERCISES,exercises);replaceSetupRecords_(spreadsheet,PHOENIX.SHEETS.STATE,states);replaceSetupRecords_(spreadsheet,PHOENIX.SHEETS.SETTINGS,settings);
  var activeId=(meta.find(function(row){return row.key===PHOENIX.ACTIVE_SESSION_KEY;})||{}).value;
  if(activeId){var sessions=setupRecords_(spreadsheet,PHOENIX.SHEETS.SESSIONS),active=sessions.find(function(row){return row.id===activeId&&row.status==='active';});if(active){var cursor=parseJson_(active.rotationCursorJson,{});cursor.nextAfterRemovalId='rotation-recomp-a';active.rotationCursorJson=json_(cursor);replaceSetupRecords_(spreadsheet,PHOENIX.SHEETS.SESSIONS,sessions);}}
  upsertSetupMeta_(spreadsheet,PHOENIX.ROTATION_KEY,'0');upsertSetupMeta_(spreadsheet,PHOENIX.ROTATION_VERSION_KEY,String(Number((meta.find(function(row){return row.key===PHOENIX.ROTATION_VERSION_KEY;})||{}).value||1)+1));upsertSetupMeta_(spreadsheet,PHOENIX.APP_REVISION_KEY,String(Number((meta.find(function(row){return row.key===PHOENIX.APP_REVISION_KEY;})||{}).value||1)+1));
  // Marker last: rerunning setup after completion leaves all subsequent edits alone.
  upsertSetupMeta_(spreadsheet,'installedProgram',PHOENIX.PROGRAM_VERSION);upsertSetupMeta_(spreadsheet,'installedProgramRevision',revision);
  return {changed:true,program:PHOENIX.PROGRAM_VERSION,archivedWorkouts:templates.filter(function(row){return row.archivedAt;}).length};
}
