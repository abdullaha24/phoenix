// A pretend Google Sheet on top of Cloudflare D1, so src/*.gs runs here without edits.
// One request: load the rows it needs, run the ordinary code, then save every change together.

let grids = null, headers = {};
const isBlank = row => row.every(cell => cell === '');
const cell = value => (value === undefined || value === null ? '' : value);

function table(name) {
  if (!grids[name]) throw new Error(`Table ${name} was not loaded for this request.`);
  return grids[name].rows;
}
function lastRow(rows) { let last = rows.length; while (last && isBlank(rows[last - 1])) last--; return last; }

const sheet = name => ({
  getDataRange: () => ({ getValues: () => { const rows = table(name); return [headers[name].slice(), ...rows.slice(0, lastRow(rows)).map(row => row.slice())]; } }),
  getLastRow: () => lastRow(table(name)) + 1,
  getRange(top, left, height, width) {
    const each = change => {
      const rows = table(name);
      for (let r = 0; r < height; r++) {
        const at = top - 2 + r;
        if (at < 0) continue; // the heading row never changes
        while (rows.length <= at) rows.push(headers[name].map(() => ''));
        for (let c = 0; c < width; c++) rows[at][left - 1 + c] = change(r, c);
      }
    };
    return { setValues: values => each((r, c) => cell(values[r][c])), clearContent: () => each(() => '') };
  }
});
const spreadsheet = { getSheetByName: name => (headers[name] ? sheet(name) : null) };

// The Google services that src/*.gs mentions.
export const SpreadsheetApp = { openById: () => spreadsheet, flush() {} };
export const PropertiesService = { getScriptProperties: () => ({ getProperty: () => 'd1' }) };
export const LockService = { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) };
export const CacheService = { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) };
export const Utilities = { getUuid: () => crypto.randomUUID() };

const quote = name => `"${name}"`;
// Google Sheets keeps true and false as real values. SQLite cannot, so they are stored as words.
const YES_NO = new Set(['active', 'safetyHold', 'heldForExposure']);
const toDb = value => (typeof value === 'boolean' ? String(value) : value);
const fromDb = (name, value) => (YES_NO.has(name) && (value === 'true' || value === 'false') ? value === 'true' : cell(value));

export function schemaSql(tables) {
  const index = (name, column) => `CREATE INDEX IF NOT EXISTS ${name}_${column} ON ${name}(${column})`;
  return [
    ...Object.entries(tables).map(([name, columns]) => `CREATE TABLE IF NOT EXISTS ${name} (_row INTEGER PRIMARY KEY, ${columns.map(quote).join(', ')})`),
    index('Sessions', 'id'), index('Sessions', 'status'), index('SetLogs', 'sessionId'), index('CardioLogs', 'sessionId'), index('Idempotency', 'key'), index('Audit', 'action'),
    // seq goes up with every save, log with every change to finished workouts.
    'CREATE TABLE IF NOT EXISTS _state (id INTEGER PRIMARY KEY CHECK (id = 1), seq INTEGER NOT NULL, log INTEGER NOT NULL)',
    'INSERT OR IGNORE INTO _state VALUES (1, 1, 1)',
    'CREATE TABLE IF NOT EXISTS _passkeys (id TEXT PRIMARY KEY, publicKey TEXT NOT NULL, algorithm INTEGER NOT NULL, createdAt TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS _setup (codeHash TEXT PRIMARY KEY, expiresAt INTEGER NOT NULL)'
  ];
}

export function insertStatement(db, name, columns, values) {
  return db.prepare(`INSERT INTO ${name} (${columns.map(quote).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`).bind(...values.map(value => toDb(cell(value))));
}

// queries: { TableName: { sql, args } }. `sql` starts after SELECT and must include _row and every column it wants kept.
export async function load(db, tables, queries) {
  const names = Object.keys(queries);
  const replies = await db.batch([
    db.prepare('SELECT seq, log FROM _state WHERE id = 1'),
    ...names.map(name => db.prepare(queries[name].sql).bind(...(queries[name].args || [])))
  ]);
  const loaded = {};
  names.forEach((name, index) => {
    const found = replies[index + 1].results;
    const rows = found.map(record => tables[name].map(column => fromDb(column, record[column])));
    loaded[name] = { rows, before: rows.map(row => row.slice()), ids: found.map(record => record._row) };
  });
  return { ...replies[0].results[0], grids: loaded };
}

// The code in src/*.gs never waits for anything, so nothing else can run between these lines.
export function runOnSheet(tables, loaded, work) {
  headers = tables; grids = loaded.grids;
  try { return work(); } finally { grids = null; }
}

const same = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);

export function changes(db, tables, loaded) {
  const statements = [];
  let logChanged = false;
  for (const [name, { rows, before, ids }] of Object.entries(loaded.grids)) {
    const columns = tables[name], status = columns.indexOf('status');
    // Rows that only moved are not rewritten: match equal rows first, then pair what is left in order.
    const freeOld = new Map(), changed = [];
    before.forEach((row, index) => { if (!rows[index] || !same(row, rows[index])) freeOld.set(index, row); });
    rows.forEach((row, index) => { if ((!before[index] || !same(row, before[index])) && !isBlank(row)) changed.push(row); });
    if (!freeOld.size && !changed.length) continue;
    const byText = new Map();
    for (const [index, row] of freeOld) { const text = JSON.stringify(row); if (byText.has(text)) byText.get(text).push(index); else byText.set(text, [index]); }
    const edited = changed.filter(row => { const match = byText.get(JSON.stringify(row))?.shift(); if (match === undefined) return true; freeOld.delete(match); return false; });
    const spare = [...freeOld.keys()];
    const touched = [];
    for (const row of edited) {
      const index = spare.shift();
      touched.push(row);
      if (index === undefined) { statements.push(insertStatement(db, name, columns, row)); continue; }
      touched.push(before[index]);
      const cells = columns.map((_, c) => c).filter(c => row[c] !== before[index][c]);
      statements.push(db.prepare(`UPDATE ${name} SET ${cells.map(c => `${quote(columns[c])} = ?`).join(', ')} WHERE _row = ?`).bind(...cells.map(c => toDb(row[c])), ids[index]));
    }
    for (const index of spare) { touched.push(before[index]); statements.push(db.prepare(`DELETE FROM ${name} WHERE _row = ?`).bind(ids[index])); }
    if (name === 'SetLogs' || name === 'CardioLogs' || (name === 'Sessions' && touched.some(row => row[status] !== 'active'))) logChanged = true;
  }
  return { statements, logChanged };
}

// All or nothing. If another device saved since `load`, seq no longer matches, the database refuses NULL
// and the whole batch is undone. Returns false so the caller can load again and retry.
export async function save(db, loaded, { statements, logChanged }) {
  if (!statements.length) return true;
  const guard = db.prepare('UPDATE _state SET seq = CASE WHEN seq = ? THEN seq + 1 END, log = log + ? WHERE id = 1').bind(loaded.seq, logChanged ? 1 : 0);
  try { await db.batch([guard, ...statements]); } catch (error) {
    if (/NOT NULL constraint failed: _state\.seq/.test(String(error?.message))) return false;
    throw error;
  }
  loaded.seq += 1; if (logChanged) loaded.log += 1;
  return true;
}
