import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');

test('Apps Script include partials are valid HTML fragments', () => {
  const index = fs.readFileSync(path.join(root, 'Index.html'), 'utf8');
  const client = fs.readFileSync(path.join(root, 'Client.html'), 'utf8').trim();
  const styles = fs.readFileSync(path.join(root, 'Styles.html'), 'utf8').trim();
  assert.ok(client.startsWith('<script>') && client.endsWith('</script>'));
  assert.ok(styles.startsWith('<style>') && styles.endsWith('</style>'));
  assert.ok(index.includes("<?!= include_('Client'); ?>"));
  assert.ok(index.includes("<?!= include_('Styles'); ?>"));
  assert.ok(!index.includes("<script><?!= include_('Client'); ?></script>"));
  assert.ok(!index.includes("<style><?!= include_('Styles'); ?></style>"));
});

test('primary navigation is Today, Plan and Progress with secondary Settings', () => {
  const index = fs.readFileSync(path.join(root, 'Index.html'), 'utf8');
  assert.match(index, /data-nav="today"/); assert.match(index, /data-nav="plan"/); assert.match(index, /data-nav="progress"/);
  assert.match(index, /id="settings-button"/); assert.doesNotMatch(index, /symptom-dialog|readiness check/i);
});

test('client script compiles and uses an absolute deadline timer', () => {
  const source = fs.readFileSync(path.join(root, 'Client.html'), 'utf8').trim().replace(/^<script>\s*/, '').replace(/\s*<\/script>$/, '');
  assert.doesNotThrow(() => new vm.Script(source));
  assert.match(source, /deadline=Date\.now\(\)\+App\.timer\.remaining\*1000/);
  assert.match(source, /sessionExerciseId/);
});
