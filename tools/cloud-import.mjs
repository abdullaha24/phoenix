// Copies an Excel download of the Phoenix Sheet into the online database, then proves nothing changed.
// The Sheet is only read. How to get the file: docs/CLOUD.md
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const use = file => import(pathToFileURL(path.join(root, file)));
const READ_EXCEL = `
import sys, json, openpyxl
book = openpyxl.load_workbook(sys.argv[1], data_only=True, read_only=True)
print(json.dumps({s.title: [list(r) for r in s.iter_rows(values_only=True)] for s in book}))`;

export function readSheet(file, tables) {
  const book = JSON.parse(execFileSync('python3', ['-c', READ_EXCEL, file], { encoding: 'utf8', maxBuffer: 256e6 }));
  return Object.fromEntries(Object.entries(tables).map(([name, columns]) => {
    const [heading, ...rows] = book[name] || [];
    if (!heading) throw new Error(`The file has no ${name} tab.`);
    if (columns.some((column, i) => heading[i] !== column)) throw new Error(`${name} does not have the expected columns.`);
    const kept = rows.map(row => columns.map((_, i) => row[i] ?? '')).filter(row => row.some(value => value !== ''));
    // Excel files cut text at 32,767 characters. Phoenix data stays far below that; stop if it ever does not.
    for (const row of kept) for (const value of row) if (typeof value === 'string' && value.length > 32_000) throw new Error(`A ${name} entry is too long for an Excel copy.`);
    return [name, kept];
  }));
}

export const missingWorkouts = (online, copy) => { const kept = new Set(copy.map(String)); return online.filter(id => !kept.has(String(id))).length; };

const literal = value => (typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`);

export async function importSheet(file, { account, database, query, wrangler, config, prepareTables, build, say, stop }) {
  if (!file || !fs.existsSync(file)) stop('Give the Excel copy: npm run cloud -- import <file.xlsx>');
  build();
  const id = account(), db = database(id) || stop('Deploy first.'), tables = await prepareTables(id, db), rows = readSheet(file, tables);
  const [{ results: [state] }] = query(id, db, "SELECT (SELECT COUNT(*) FROM Sessions) AS sessions, seq, log FROM _state");
  if (state.sessions && !process.argv.includes('--replace')) stop('The online database already has data. Add --replace only if nothing was logged there that must be kept.');
  const lost = missingWorkouts(query(id, db, 'SELECT id FROM Sessions')[0].results.map(row => row.id), rows.Sessions.map(row => row[tables.Sessions.indexOf('id')]));
  if (lost) stop(`${lost} workout${lost === 1 ? '' : 's'} logged in the new app would be erased. Nothing was changed.`);
  const sql = [];
  for (const [name, list] of Object.entries(rows)) {
    sql.push(`DELETE FROM ${name};`);
    for (const row of list) sql.push(`INSERT INTO ${name} (${tables[name].map(column => `"${column}"`).join(', ')}) VALUES (${row.map(literal).join(', ')});`);
  }
  // Devices notice the new data because both numbers change.
  sql.push('UPDATE _state SET seq = seq + 1000, log = log + 1000 WHERE id = 1;');
  const script = path.join(fs.mkdtempSync(path.join(root, '.cloud/import-')), 'data.sql');
  try { fs.writeFileSync(script, sql.join('\n'), { mode: 0o600 }); wrangler(['d1', 'execute', 'phoenix', '--remote', '--yes', '--config', config(db), '--file', script], { env: { CLOUDFLARE_ACCOUNT_ID: id } }); } finally { fs.rmSync(path.dirname(script), { recursive: true, force: true }); }
  say(`Copied ${Object.entries(rows).map(([name, list]) => `${list.length} ${name}`).join(', ')}.`);
  await verify(file, { account, database, query, build, say, stop, built: true });
}

// 1. every cell online equals the Excel copy; 2. the new code gives the same screens as the live app.
export async function verify(file, { account, database, query, build, say, stop, built }) {
  if (!built) build();
  const { PHOENIX } = await use('.cloud/server.mjs'), tables = PHOENIX.HEADERS, id = account(), db = database(id), rows = readSheet(file, tables), online = {};
  for (const [name, columns] of Object.entries(tables)) {
    online[name] = [];
    for (let from = 0; ; from += 100) { const [{ results }] = query(id, db, `SELECT * FROM ${name} ORDER BY _row LIMIT 100 OFFSET ${from}`); online[name].push(...results.map(row => columns.map(column => row[column]))); if (results.length < 100) break; }
    const expected = rows[name].map(row => row.map(value => (typeof value === 'boolean' ? String(value) : value)));
    if (JSON.stringify(online[name]) !== JSON.stringify(expected)) stop(`${name} online is not identical to the copy.`);
  }
  say('Every cell online is identical to the Sheet copy.');

  const [{ checkLiveApp }, { fakeD1 }, { createCalls }, { insertStatement, schemaSql }, { appsScript }] = await Promise.all([use('tools/live-app.mjs'), use('tests/fake-d1.mjs'), use('cloud/calls.mjs'), use('cloud/sheet.mjs'), use('tools/google.mjs')]);
  const live = JSON.parse(fs.readFileSync(path.join(root, 'live.json'), 'utf8')), { scriptId } = JSON.parse(fs.readFileSync(path.join(root, '.clasp.json'), 'utf8'));
  const code = (await appsScript(scriptId).content(live.version)).find(item => item.name === 'Client').source;
  const old = await checkLiveApp({ url: `https://script.google.com/macros/s/${live.deploymentId}/exec`, clientSource: code, keepAnswers: true });
  if (old.problems.length) stop(old.problems.join('; '));
  const local = fakeD1(), { call } = createCalls(await use('.cloud/server.mjs'));
  await local.batch(schemaSql(tables).map(sql => local.prepare(sql)));
  const inserts = Object.entries(online).flatMap(([name, list]) => list.map(row => insertStatement(local, name, tables[name], row)));
  while (inserts.length) await local.batch(inserts.splice(0, 500));
  const plan = (await call(local, 'bootstrapApp')).result, log = (await call(local, 'getLog')).result, now = JSON.parse(JSON.stringify({ ...plan, ...log })), before = old.answers.boot;
  for (const part of ['recentHistory', 'deletedHistory']) for (const session of before[part]) { session.prescription = []; session.draft = null; } // no screen uses these for finished workouts
  // Ignored: the order of fields, empty fields (Google leaves them out) and the random id each preview gets.
  const ordered = value => JSON.stringify(value, (key, item) => (key === 'sessionExerciseId' ? undefined : item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).filter(([, inner]) => inner !== null).sort(([a], [b]) => (a < b ? -1 : 1))) : item));
  const different = Object.keys(before).filter(part => part !== 'programIntroCompleted' && ordered(before[part]) !== ordered(now[part]));
  if (different.length) stop(`These parts differ from the live app: ${different.join(', ')}. If he used the app after the copy was made, copy again.`);
  for (const workout of before.workouts) {
    const preview = (await call(local, 'previewWorkout', { workoutId: workout.id })).result;
    if (workout.id === before.nextSession.id && ordered(preview) !== ordered(old.answers.preview)) stop(`${workout.name}: the next targets differ.`);
  }
  say(`Same as the live app: ${before.recentHistory.length} finished workouts, ${before.recentHistory.reduce((sum, row) => sum + row.sets.length, 0)} sets, all weights, trends and the next workout's targets.`);
}
