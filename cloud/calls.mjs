// Which rows each app call needs. Loading only these keeps Phoenix inside Cloudflare's free limit
// of 10 ms of processing per request, however many workouts are on record.
import { load, runOnSheet, changes, save } from './sheet.mjs';

export function createCalls(server) {
  const { PHOENIX, functions } = server;
  const tables = PHOENIX.HEADERS;
  const all = name => ({ sql: `SELECT * FROM ${name} ORDER BY _row` });
  const none = name => ({ sql: `SELECT * FROM ${name} WHERE 0` });
  const marks = list => list.map(() => '?').join(', ');
  // Leave out big columns by name. An untouched blank is never written back.
  const without = (name, blank) => ['_row', ...tables[name].map(column => (blank.includes(column) ? `'' AS "${column}"` : `"${column}"`))].join(', ');

  const PLAN = { Meta: all('Meta'), Settings: all('Settings'), Exercises: all('Exercises'), Templates: all('Templates'), RotationEntries: all('RotationEntries'), ExerciseState: all('ExerciseState') };
  const requests = keys => ({ sql: `SELECT * FROM Idempotency WHERE key IN (${marks(keys)}) ORDER BY _row`, args: keys });
  const sessions = ids => ({ sql: `SELECT * FROM Sessions WHERE status = 'active' OR id IN (${marks(ids)}) ORDER BY _row`, args: ids });
  const ofSession = (name, id) => ({ sql: `SELECT * FROM ${name} WHERE sessionId = ? ORDER BY _row`, args: [id] });
  const text = value => String(value ?? '');

  const reading = () => ({ ...PLAN, Sessions: sessions([]), SetLogs: none('SetLogs'), CardioLogs: none('CardioLogs'), Audit: none('Audit') });
  const planning = payload => ({ ...PLAN, Sessions: sessions([]), SetLogs: none('SetLogs'), Audit: none('Audit'), Idempotency: requests([text(payload?.idempotencyKey)]) });
  const oneSession = payload => ({ ...planning(payload), Sessions: sessions([text(payload?.sessionId)]), SetLogs: ofSession('SetLogs', text(payload?.sessionId)), CardioLogs: ofSession('CardioLogs', text(payload?.sessionId)) });
  // Correcting, deleting and restoring replay the whole record, so they need all of it.
  const wholeRecord = payload => ({
    ...planning(payload), SetLogs: all('SetLogs'),
    Sessions: { sql: `SELECT ${without('Sessions', ['draftJson', 'finalizeResultJson'])}, CASE WHEN id = ? THEN draftJson ELSE '' END AS "draftJson" FROM Sessions ORDER BY _row`, args: [text(payload?.sessionId)] },
    Audit: { sql: "SELECT * FROM Audit WHERE action IN ('update-settings', 'exercise_update', 'reset-starting-weight', 'program-state-reset') ORDER BY _row" }
  });
  const mutations = payload => {
    const operations = Array.isArray(payload?.operations) ? payload.operations.slice(0, 50) : [];
    const ids = operations.filter(op => op?.entityType === 'session').flatMap(op => [text(op.entityId), text(op.payload?.sessionId)]);
    return { ...planning(), Sessions: sessions([...new Set(ids)]), Idempotency: requests(operations.map(op => text(op?.opId))) };
  };

  const NEEDS = {
    bootstrapApp: reading, previewWorkout: reading, startSession: planning,
    applyMutations: mutations, adjustActivePrescription: payload => ({ ...planning(payload), Idempotency: requests([text(payload?.idempotencyKey)]) }),
    completeSession: oneSession, completeCardio: oneSession, discardSession: oneSession,
    correctSession: wholeRecord, softDeleteSession: wholeRecord, restoreSession: wholeRecord,
    updateSettings: planning, updateExerciseSettings: planning, saveStartingWeights: planning, savePermanentSwap: planning,
    saveRotation: planning, saveWorkout: planning, saveExercise: planning, archiveExercise: planning
  };

  async function call(db, method, payload) {
    if (method === 'getLog') return getLog(db);
    if (!Object.hasOwn(NEEDS, method)) throw Object.assign(new Error('Phoenix does not know that request.'), { status: 404 });
    for (let attempt = 0; attempt < 4; attempt++) {
      const loaded = await load(db, tables, NEEDS[method](payload));
      const input = payload === undefined || payload === null ? undefined : structuredClone(payload);
      const result = runOnSheet(tables, loaded, () => functions[method](input));
      if (await save(db, loaded, changes(db, tables, loaded))) {
        if (method === 'bootstrapApp') for (const part of ['recentHistory', 'deletedHistory', 'progress', 'programIntroCompleted']) delete result[part]; // see getLog
        return { result, seq: loaded.seq, log: loaded.log };
      }
    }
    throw Object.assign(new Error('Phoenix is busy saving another change. Wait a moment and try again.'), { status: 503 });
  }

  // Finished workouts and trends. Sent only when they changed, because they are the bulk of the data.
  async function getLog(db) {
    const light = without('Sessions', ['prescriptionJson', 'draftJson', 'finalizeResultJson', 'finalizeKey']);
    const recent = "SELECT id FROM Sessions WHERE status <> 'active' AND deletedAt = '' ORDER BY completedAt DESC LIMIT 50";
    const deleted = "SELECT id FROM Sessions WHERE deletedAt <> '' ORDER BY deletedAt DESC LIMIT 20";
    const shown = `(SELECT * FROM (${recent}) UNION SELECT * FROM (${deleted}))`;
    const loaded = await load(db, tables, {
      Sessions: { sql: `SELECT ${light} FROM Sessions WHERE id IN ${shown} ORDER BY _row` },
      SetLogs: { sql: `SELECT * FROM SetLogs WHERE sessionId IN ${shown} ORDER BY _row` },
      CardioLogs: { sql: `SELECT * FROM CardioLogs WHERE sessionId IN ${shown} ORDER BY _row` }
    });
    // The last 16 logged sets of each exercise and role, with exercises in the order they were first logged.
    const trends = await load(db, tables, {
      Sessions: { sql: `SELECT ${without('Sessions', tables.Sessions.filter(column => !['id', 'templateName', 'completedAt'].includes(column)))} FROM Sessions WHERE deletedAt = '' ORDER BY _row` },
      SetLogs: { sql: `WITH logged AS (SELECT s.*, x.completedAt AS doneAt, MIN(s._row) OVER (PARTITION BY s.exerciseId, s.role, s.policy) AS firstRow
          FROM SetLogs s JOIN Sessions x ON x.id = s.sessionId WHERE s.status = 'complete' AND x.deletedAt = ''
            AND CASE WHEN s.actualValue = '' AND s.attemptStatus = '' THEN s.actualReps ELSE s.actualValue END <> ''),
        ranked AS (SELECT *, ROW_NUMBER() OVER (PARTITION BY exerciseId, role, policy ORDER BY doneAt DESC, sessionId DESC, setIndex DESC) AS place FROM logged)
        SELECT * FROM ranked WHERE place <= 16 ORDER BY firstRow, _row` },
      CardioLogs: { sql: 'SELECT * FROM (SELECT * FROM CardioLogs ORDER BY createdAt DESC LIMIT 200) ORDER BY _row' }
    });
    const history = runOnSheet(tables, loaded, () => { const context = functions.requestContext_(); return { recentHistory: functions.history_(50, context), deletedHistory: functions.deletedHistory_(20, context) }; });
    const progress = runOnSheet(tables, trends, () => functions.progressSummary_(functions.requestContext_()));
    return { result: { ...history, progress }, seq: loaded.seq, log: loaded.log };
  }

  return { call, methods: [...Object.keys(NEEDS), 'getLog'] };
}
