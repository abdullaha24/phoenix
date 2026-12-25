import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');

function runtime() {
  const warnings = [];
  const context = vm.createContext({
    JSON,
    String,
    PHOENIX: { CACHE_SECONDS: 120 },
    Utilities: {
      newBlob(value) {
        return { getBytes: () => ({ length: Buffer.byteLength(value, 'utf8') }) };
      }
    },
    console: { warn: message => warnings.push(message) }
  });
  vm.runInContext(fs.readFileSync(path.join(root, 'App.gs'), 'utf8'), context, { filename: 'App.gs' });
  return { context, warnings };
}

test('oversized bootstrap bypasses the optional Apps Script cache', () => {
  const { context } = runtime();
  let writes = 0;
  const cache = { put: () => { writes += 1; } };
  const result = { settings: { programVersion: 'test' }, history: 'x'.repeat(101 * 1024) };

  assert.equal(context.cacheBootstrap_(cache, result), false);
  assert.equal(writes, 0);
});

test('small bootstrap is cached normally', () => {
  const { context } = runtime();
  let write;
  const cache = { put: (...args) => { write = args; } };
  const result = { settings: { programVersion: 'test' } };

  assert.equal(context.cacheBootstrap_(cache, result), true);
  assert.deepEqual(write, ['bootstrap', JSON.stringify(result), 120]);
});

test('cache service failure cannot prevent Phoenix from opening', () => {
  const { context, warnings } = runtime();
  const cache = { put: () => { throw new Error('cache unavailable'); } };

  assert.equal(context.cacheBootstrap_(cache, { settings: {} }), false);
  assert.match(warnings[0], /cache unavailable/);
});
