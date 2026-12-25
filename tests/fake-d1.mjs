// Cloudflare D1's interface over Node's own SQLite, so saving can be tested without the internet.
import { DatabaseSync } from 'node:sqlite';

export function fakeD1() {
  const file = new DatabaseSync(':memory:');
  const run = ({ sql, args }) => {
    const statement = file.prepare(sql), reads = statement.columns().length > 0;
    if (reads) return { results: statement.all(...args), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(statement.run(...args).changes) } };
  };
  const prepare = (sql, args = []) => {
    if (args.length > 100) throw new Error('D1 allows 100 values per statement.');
    if (args.some(value => value === undefined || typeof value === 'boolean' || (typeof value === 'object' && value !== null))) throw new Error(`D1 cannot store this value in: ${sql.slice(0, 80)}`);
    return { sql, args, bind: (...values) => prepare(sql, values), all: async () => run({ sql, args }), run: async () => run({ sql, args }), first: async () => run({ sql, args }).results[0] ?? null };
  };
  const db = {
    batches: [], beforeBatch: null,
    prepare: sql => prepare(sql),
    async batch(statements) {
      await db.beforeBatch?.(statements);
      if (statements.length > 1000) throw new Error('The free plan allows 1,000 queries per request.');
      db.batches.push(statements.length);
      file.exec('BEGIN');
      try { const replies = statements.map(run); file.exec('COMMIT'); return replies; } catch (error) { file.exec('ROLLBACK'); throw error; }
    }
  };
  return db;
}
