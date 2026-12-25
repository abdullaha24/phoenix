'use strict';

var PHOENIX = Object.freeze({
  APP_NAME: 'Phoenix', SCHEMA_VERSION: '3', PROGRAM_VERSION: 'Recomp ABC 1', PROGRAM_REVISION: 'Recomp ABC 1.1 leg curls', BEHAVIOR_VERSION: 'flexible-1', CACHE_SECONDS: 120,
  PROPERTY_SPREADSHEET_ID: 'PHOENIX_SPREADSHEET_ID', ROTATION_KEY: 'rotationIndex', ROTATION_VERSION_KEY:'rotationVersion', APP_REVISION_KEY: 'appRevision', ACTIVE_SESSION_KEY: 'activeSessionId',
  SHEETS: Object.freeze({ META: 'Meta', SETTINGS: 'Settings', EXERCISES: 'Exercises', TEMPLATES: 'Templates', ROTATION: 'RotationEntries', SESSIONS: 'Sessions', SETS: 'SetLogs', STATE: 'ExerciseState', CARDIO: 'CardioLogs', AUDIT: 'Audit', IDEMPOTENCY: 'Idempotency' }),
  HEADERS: Object.freeze({
    Meta: ['key','value'], Settings: ['key','valueJson','updatedAt'],
    Exercises: ['id','name','kind','equipment','barWeight','increment','progressionFrequency','restSeconds','active','substituteId','updatedAt','movementFamily','muscleTagsJson','searchTagsJson','measureUnit','laterality','weightConvention','archivedAt','version'],
    Templates: ['id','name','kind','sequence','itemsJson','updatedAt','version','archivedAt'],
    RotationEntries: ['id','workoutId','position','active','version','updatedAt'],
    Sessions: ['id','templateId','templateName','kind','status','startedAt','completedAt','rotationIndex','revision','symptomJson','prescriptionJson','finalizeKey','finalizeResultJson','updatedAt','rotationCursorJson','deletedAt','deletedBy','deleteReason','draftJson','draftVersion','entityVersion'],
    SetLogs: ['sessionId','exerciseId','exerciseName','setIndex','plannedWeight','plannedReps','actualWeight','actualReps','rir','status','orderIndex','substitutionFor','createdAt','updatedAt','sessionExerciseId','slotId','role','policy','measureUnit','weightConvention','exposureClass','recommendationCode','plannedValue','actualValue','attemptStatus','targetStatus'],
    ExerciseState: ['exerciseId','phase','calibrationStep','workingWeight','repTarget','successStreak','lastSessionId','safetyHold','hingeLevel','updatedAt','stateKey','role','policy','setCount','repMin','repMax','stableExposures','underperformanceStreak','upperConfirmations','recommendationCode','recommendationInputsJson','heldForExposure','managedDoseJson','setTargetsJson','introExposureCount'],
    CardioLogs: ['sessionId','activity','durationMinutes','effort','createdAt'], Audit: ['id','entityType','entityId','action','beforeJson','afterJson','at'], Idempotency: ['key','resultJson','createdAt','clientId','entityType','entityId','baseVersion','status']
  }),
  TRAINING: Object.freeze({ PRIMARY_CALIBRATION_SETS:2, PRIMARY_CALIBRATION_REPS:5, PRIMARY_GRADUATION_EXPOSURES:2, PRIMARY_WORK_SETS:3, PRIMARY_REP_MIN:4, PRIMARY_REP_MAX:6, SECONDARY_RETURN_SETS:2, SECONDARY_WORK_SETS:3, SECONDARY_REP_MIN:8, SECONDARY_REP_MAX:12, ACCESSORY_SETS:2, ACCESSORY_REP_MIN:10, ACCESSORY_REP_MAX:15, MIN_RIR:2, RESET_AFTER_UNDERPERFORMANCES:2, RESET_PERCENT:0.10, LARGE_JUMP_KG:5, LARGE_JUMP_CONFIRMATIONS:2 })
});

function nowIso_() { return new Date().toISOString(); }
function uuid_() { return typeof Utilities !== 'undefined' && Utilities.getUuid ? Utilities.getUuid() : 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2); }
function json_(value) { return JSON.stringify(value === undefined ? null : value); }
function parseJson_(value, fallback) { if (value === '' || value === null || value === undefined) return fallback; try { return JSON.parse(String(value)); } catch (error) { return fallback; } }
function assert_(condition, message, code) { if (!condition) { var error = new Error(message); error.code = code || 'VALIDATION_ERROR'; throw error; } }
