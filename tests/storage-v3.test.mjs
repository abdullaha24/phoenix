import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');

function runtime() {
  const context = vm.createContext({ console, Date, JSON, Math, Number, String, Boolean, Array, Object, Error });
  for (const file of ['Config.gs', 'Storage.gs']) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
  }
  return context;
}

test('request context reads each table at most once', () => {
  const context = runtime();
  let reads = 0;
  const spreadsheet = {
    getSheetByName(name) {
      assert.equal(name, context.PHOENIX.SHEETS.EXERCISES);
      return {
        getDataRange() {
          reads++;
          return { getValues: () => [['id', 'name'], ['bench', 'Bench press']] };
        }
      };
    }
  };
  const request = { spreadsheet, tables: {}, meta: null };
  const first = context.contextRecords_(request, context.PHOENIX.SHEETS.EXERCISES);
  const second = context.contextRecords_(request, context.PHOENIX.SHEETS.EXERCISES);
  assert.equal(reads, 1);
  assert.equal(first, second);
  assert.equal(first[0].id, 'bench');
  assert.equal(first[0].__rowNumber, 2);
});

test('cleanRecord removes request-local row metadata before returning patches', () => {
  const context = runtime();
  const clean = context.cleanRecord_({ id: 'bench', version: 2, __rowNumber: 7 });
  assert.equal(clean.id, 'bench');
  assert.equal(clean.version, 2);
  assert.equal(Object.hasOwn(clean, '__rowNumber'), false);
});
