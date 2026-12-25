'use strict';

// This handle lives for one Apps Script execution, never across requests.
var phoenixSpreadsheetHandle_;
function getSpreadsheet_() {
  if(phoenixSpreadsheetHandle_)return phoenixSpreadsheetHandle_;
  var id = PropertiesService.getScriptProperties().getProperty(PHOENIX.PROPERTY_SPREADSHEET_ID);
  assert_(id, 'Phoenix is not set up. Open the bound spreadsheet and run setupProject() once.', 'NOT_SETUP');
  try { phoenixSpreadsheetHandle_=SpreadsheetApp.openById(id);return phoenixSpreadsheetHandle_; }
  catch (error) { throw new Error('Phoenix cannot open its spreadsheet. Confirm ownership and rerun setupProject(). Details: ' + error.message); }
}

function withWriteLock_(callback) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('Phoenix is busy saving another change. Wait a moment and try again.');
  try {
    var result = callback();
    SpreadsheetApp.flush();
    return result;
  } finally { lock.releaseLock(); }
}

function sheet_(name) {
  var sheet = getSpreadsheet_().getSheetByName(name);
  assert_(sheet, 'Required sheet is missing: ' + name + '. Run setupProject() to repair the schema.', 'SCHEMA_MISSING');
  return sheet;
}

function records_(name) {
  var sheet = sheet_(name);
  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  var headers = values[0].map(String);
  return values.slice(1).filter(function (row) { return row.some(function (value) { return value !== ''; }); }).map(function (row) {
    return headers.reduce(function (record, header, index) { record[header] = row[index]; return record; }, {});
  });
}

// Apps Script globals are not durable. This cache is deliberately scoped to one RPC.
function requestContext_() { return { spreadsheet:getSpreadsheet_(), tables:{}, meta:null }; }

function contextRecords_(context, name) {
  if (!context) return records_(name);
  if (context.tables[name]) return context.tables[name];
  var target = context.spreadsheet.getSheetByName(name);
  assert_(target, 'Required sheet is missing: ' + name + '. Run setupProject() to repair the schema.', 'SCHEMA_MISSING');
  var values = target.getDataRange().getValues(), headers = values.length ? values[0].map(String) : PHOENIX.HEADERS[name];
  context.tables[name] = values.slice(1).map(function (row, index) {
    var record = headers.reduce(function (result, header, column) { result[header] = row[column]; return result; }, {});
    record.__rowNumber = index + 2;
    return record;
  }).filter(function (row) { return Object.keys(row).some(function (key) { return key !== '__rowNumber' && row[key] !== ''; }); });
  return context.tables[name];
}

function cleanRecord_(row) { var copy=Object.assign({},row); delete copy.__rowNumber; return copy; }

function writeChangedRows_(context, name, rows) {
  if (!rows || !rows.length) return;
  var headers=PHOENIX.HEADERS[name], target=context.spreadsheet.getSheetByName(name), appends=[];
  rows.forEach(function(row){
    var values=headers.map(function(header){return row[header]===undefined?'':row[header];});
    if(row.__rowNumber) target.getRange(row.__rowNumber,1,1,headers.length).setValues([values]); else appends.push(values);
  });
  if(appends.length) target.getRange(target.getLastRow()+1,1,appends.length,headers.length).setValues(appends);
  delete context.tables[name]; context.meta=null;
}

function contextMeta_(context) {
  if (context.meta) return context.meta;
  context.meta=contextRecords_(context,PHOENIX.SHEETS.META).reduce(function(map,row){map[String(row.key)]=String(row.value);return map;},{});
  return context.meta;
}

function setContextMeta_(context,key,value) {
  var rows=contextRecords_(context,PHOENIX.SHEETS.META), row=rows.find(function(item){return String(item.key)===String(key);});
  if(row) row.value=String(value); else {row={key:key,value:String(value)}; rows.push(row);}
  writeChangedRows_(context,PHOENIX.SHEETS.META,[row]);
}

function bumpContextRevision_(context) {
  var next=Number(contextMeta_(context)[PHOENIX.APP_REVISION_KEY]||1)+1;
  setContextMeta_(context,PHOENIX.APP_REVISION_KEY,next); CacheService.getScriptCache().remove('bootstrap'); return next;
}

function appendRecords_(name, rows) {
  if (!rows || !rows.length) return;
  var headers = PHOENIX.HEADERS[name];
  assert_(headers, 'Unknown table: ' + name, 'TABLE_UNKNOWN');
  var values = rows.map(function (row) { return headers.map(function (header) { return row[header] === undefined ? '' : row[header]; }); });
  var target = sheet_(name);
  target.getRange(target.getLastRow() + 1, 1, values.length, headers.length).setValues(values);
}

function replaceRecords_(name, rows) {
  var headers = PHOENIX.HEADERS[name];
  var target = sheet_(name);
  var oldRows = Math.max(0, target.getLastRow() - 1);
  if (oldRows) target.getRange(2, 1, oldRows, headers.length).clearContent();
  if (rows.length) target.getRange(2, 1, rows.length, headers.length).setValues(rows.map(function (row) {
    return headers.map(function (header) { return row[header] === undefined ? '' : row[header]; });
  }));
}

function replaceSessionRecords_(name, sessionId, rows) {
  var retained = records_(name).filter(function (row) { return String(row.sessionId) !== String(sessionId); });
  replaceRecords_(name, retained.concat(rows || []));
}

function upsertRecord_(name, keyField, row) {
  var all = records_(name);
  var found = false;
  all = all.map(function (current) {
    if (String(current[keyField]) !== String(row[keyField])) return current;
    found = true;
    return Object.assign({}, current, row);
  });
  if (!found) all.push(row);
  replaceRecords_(name, all);
  return row;
}

function metaMap_() {
  return records_(PHOENIX.SHEETS.META).reduce(function (map, row) { map[String(row.key)] = String(row.value); return map; }, {});
}

function setMeta_(key, value) { upsertRecord_(PHOENIX.SHEETS.META, 'key', { key: key, value: String(value) }); }
function appRevision_() { return Number(metaMap_()[PHOENIX.APP_REVISION_KEY] || 1); }
function bumpRevision_() { var next = appRevision_() + 1; setMeta_(PHOENIX.APP_REVISION_KEY, next); CacheService.getScriptCache().remove('bootstrap'); return next; }

function ensureRevision_(expected) {
  if (expected === undefined || expected === null || expected === '') return;
  var actual = appRevision_();
  assert_(Number(expected) === actual, 'Phoenix changed in another tab. Refresh before saving so no data is overwritten.', 'REVISION_CONFLICT');
}

function findIdempotent_(key) {
  if (!key) return null;
  var match = records_(PHOENIX.SHEETS.IDEMPOTENCY).find(function (row) { return String(row.key) === String(key); });
  return match ? parseJson_(match.resultJson, null) : null;
}

function rememberIdempotent_(key, result) {
  appendRecords_(PHOENIX.SHEETS.IDEMPOTENCY, [{ key: key, resultJson: json_(result), createdAt: nowIso_() }]);
}

function allExercises_() {
  return records_(PHOENIX.SHEETS.EXERCISES).map(function (row) { return Object.assign({}, row, { barWeight:Number(row.barWeight || 0), increment:Number(row.increment || 1), progressionFrequency:Math.max(1, Number(row.progressionFrequency || 1)), restSeconds:Number(row.restSeconds || 90), active:String(row.active).toLowerCase() !== 'false' && !row.archivedAt, movementFamily:row.movementFamily || row.kind, muscleTags:parseJson_(row.muscleTagsJson, []), searchTags:parseJson_(row.searchTagsJson, []), measureUnit:row.measureUnit || 'reps', laterality:row.laterality || 'bilateral', weightConvention:row.weightConvention || '' }); });
}
function exercises_() { return allExercises_().filter(function (row) { return row.active; }); }

function templates_() {
  return records_(PHOENIX.SHEETS.TEMPLATES).map(function (row) {
    return Object.assign({}, row, { sequence: Number(row.sequence), items: parseJson_(row.itemsJson, []) });
  }).sort(function (a, b) { return a.sequence - b.sequence; });
}

function rotationTemplates_() {
  var templates=templates_().filter(function(row){return !row.archivedAt;}), map=templates.reduce(function(result,row){result[row.id]=row;return result;},{});
  var entries=records_(PHOENIX.SHEETS.ROTATION).filter(function(row){return String(row.active).toLowerCase()!=='false'&&map[row.workoutId];}).sort(function(a,b){return Number(a.position)-Number(b.position);});
  return entries.length?entries.map(function(entry){return Object.assign({},map[entry.workoutId],{rotationEntryId:entry.id});}):templates;
}

function states_() {
  return records_(PHOENIX.SHEETS.STATE).map(function (row) {
    return Object.assign({}, row, { stateKey:row.stateKey || row.exerciseId, calibrationStep:Number(row.calibrationStep || 0), workingWeight:Number(row.workingWeight || 0), repTarget:Number(row.repTarget || 8), setCount:Number(row.setCount || 0), repMin:Number(row.repMin || row.repTarget || 0), repMax:Number(row.repMax || row.repTarget || 0), stableExposures:Number(row.stableExposures || row.calibrationStep || 0), underperformanceStreak:Number(row.underperformanceStreak || 0), upperConfirmations:Number(row.upperConfirmations || 0), successStreak:Number(row.successStreak || 0), introExposureCount:Number(row.introExposureCount || 0), safetyHold:String(row.safetyHold).toLowerCase() === 'true', heldForExposure:String(row.heldForExposure).toLowerCase() === 'true', hingeLevel:Number(row.hingeLevel || 0) });
  });
}

function settings_() {
  return records_(PHOENIX.SHEETS.SETTINGS).reduce(function (map, row) { map[row.key] = parseJson_(row.valueJson, row.valueJson); return map; }, {});
}

function audit_(entityType, entityId, action, before, after) {
  appendRecords_(PHOENIX.SHEETS.AUDIT, [{ id: uuid_(), entityType: entityType, entityId: entityId, action: action, beforeJson: json_(before), afterJson: json_(after), at: nowIso_() }]);
}
