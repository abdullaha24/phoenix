import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');

function runtime() {
  const context = vm.createContext({
    console, Date, JSON, Math, Number, String, Boolean, Array, Object, Error,
    Utilities: { getUuid: () => 'uuid' }
  });
  for (const file of ['Config.gs', 'Domain.gs', 'Setup.gs']) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
  }
  return context;
}

test('v3 schema is append-only and includes durable sync fields', () => {
  const context = runtime();
  assert.equal(context.PHOENIX.SCHEMA_VERSION, '3');
  assert.deepEqual(
    Array.from(context.PHOENIX.HEADERS.Templates.slice(0, 6)),
    ['id', 'name', 'kind', 'sequence', 'itemsJson', 'updatedAt']
  );
  assert.deepEqual(
    Array.from(context.PHOENIX.HEADERS.Sessions.slice(0, 20)),
    ['id','templateId','templateName','kind','status','startedAt','completedAt','rotationIndex','revision','symptomJson','prescriptionJson','finalizeKey','finalizeResultJson','updatedAt','rotationCursorJson','deletedAt','deletedBy','deleteReason','draftJson','draftVersion']
  );
  assert.deepEqual(
    Array.from(context.PHOENIX.HEADERS.RotationEntries),
    ['id', 'workoutId', 'position', 'active', 'version', 'updatedAt']
  );
  for (const field of ['plannedValue', 'actualValue', 'attemptStatus', 'targetStatus']) {
    assert.ok(context.PHOENIX.HEADERS.SetLogs.includes(field), `SetLogs is missing ${field}`);
  }
  for (const field of ['clientId', 'entityType', 'entityId', 'baseVersion', 'status']) {
    assert.ok(context.PHOENIX.HEADERS.Idempotency.includes(field), `Idempotency is missing ${field}`);
  }
});

test('v3 migration backfills blanks, preserves values and is idempotent', () => {
  const context = runtime();
  const sheets = {
    Exercises: [
      { id: 'bench', version: '', name: 'Bench' },
      { id: 'row', version: 7, name: 'Custom row' }
    ],
    Templates: [
      { id: 'a', sequence: 0, version: '', archivedAt: '' },
      { id: 'b', sequence: 1, version: 4, archivedAt: '' },
      { id: 'old', sequence: 2, version: 2, archivedAt: '2026-09-01' }
    ],
    RotationEntries: [
      { id: 'rotation-a', workoutId: 'a', position: 9, active: false, version: 3, updatedAt: 'kept' }
    ],
    Sessions: [
      { id: 'legacy', revision: 6, prescriptionJson: '[{"immutable":true}]' },
      { id: 'current', revision: 8, draftJson: '{"kept":true}', draftVersion: 3, entityVersion: 11 }
    ]
  };
  const meta = {};
  context.setupRecords_ = (_spreadsheet, name) => (sheets[name] || []).map(row => ({ ...row }));
  context.replaceSetupRecords_ = (_spreadsheet, name, rows) => {
    sheets[name] = rows.map(row => ({ ...row }));
  };
  context.upsertSetupMeta_ = (_spreadsheet, key, value) => { meta[key] = value; };

  context.migrateV3_({});
  context.migrateV3_({});

  assert.equal(sheets.Exercises[0].version, 1);
  assert.equal(sheets.Exercises[1].version, 7);
  assert.equal(sheets.Exercises[1].name, 'Custom row');
  assert.equal(sheets.Templates.find(row => row.id === 'a').version, 1);
  assert.equal(sheets.Templates.find(row => row.id === 'b').version, 4);
  assert.equal(sheets.RotationEntries.filter(row => row.workoutId === 'a').length, 1);
  assert.equal(sheets.RotationEntries.filter(row => row.workoutId === 'b').length, 1);
  assert.equal(sheets.RotationEntries.some(row => row.workoutId === 'old'), false);
  assert.equal(sheets.RotationEntries.find(row => row.workoutId === 'a').position, 9);
  assert.equal(sheets.RotationEntries.find(row => row.workoutId === 'a').active, false);
  assert.equal(sheets.Sessions[0].draftJson, '');
  assert.equal(sheets.Sessions[0].draftVersion, 0);
  assert.equal(sheets.Sessions[0].entityVersion, 6);
  assert.equal(sheets.Sessions[0].prescriptionJson, '[{"immutable":true}]');
  assert.equal(sheets.Sessions[1].draftJson, '{"kept":true}');
  assert.equal(sheets.Sessions[1].draftVersion, 3);
  assert.equal(sheets.Sessions[1].entityVersion, 11);
  assert.equal(meta.schemaVersion, '3');
});
