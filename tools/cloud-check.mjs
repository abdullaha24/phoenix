// Drives the Cloudflare version in Chromium against Cloudflare's local runtime: sign-in, a workout,
// lost signal, opening offline, and two devices. Pictures go to .artifacts/cloud-check/.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './browser.mjs';
import { dev } from './cloud-dev.mjs';

const pictures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.artifacts/cloud-check');
fs.mkdirSync(pictures, { recursive: true });
const site = await dev({ port: 8790 }), browser = await launchBrowser(), problems = [];

async function device(credentials) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } }), page = await context.newPage();
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) problems.push(message.text()); });
  const chrome = await context.newCDPSession(page);
  await chrome.send('WebAuthn.enable');
  const { authenticatorId } = await chrome.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  for (const credential of credentials || []) await chrome.send('WebAuthn.addCredential', { authenticatorId, credential });
  const confirms = ok => chrome.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: ok });
  return { context, page, confirms, passkeys: async () => (await chrome.send('WebAuthn.getCredentials', { authenticatorId })).credentials };
}
const ready = page => page.waitForFunction(() => typeof App !== 'undefined' && App.data && document.querySelector('#today-action') && !document.querySelector('#sign-in'), null, { timeout: 15_000 });
const saved = page => page.waitForFunction(() => App.sync.state === 'saved' && !Sync.pending() && !Device.opening && document.querySelector('#sync-status').textContent.trim() === 'Saved', null, { timeout: 20_000 });
const step = text => console.log(`ok - ${text}`);

try {
  const phone = await device(), { page } = phone;
  await page.goto(site.url);
  await page.locator('#sign-in button', { hasText: 'Sign in' }).waitFor();
  assert.equal(await page.evaluate(() => App.data), null);
  assert.equal(await page.evaluate(async () => (await fetch('/api/call/getLog', { method: 'POST', body: '{}' })).status), 401);
  await page.waitForTimeout(300); await page.screenshot({ path: `${pictures}/sign-in-390-dark.png` });
  step('a stranger sees only the sign-in button and gets no data');

  await page.goto(`${site.url}/#setup=wrong-code`); await page.reload();
  await page.locator('#sign-in button').click();
  await page.getByText('already used or has expired').waitFor();
  await page.goto(`${site.url}/#setup=dev`); await page.reload();
  await page.locator('#sign-in button', { hasText: 'Set up' }).click();
  await ready(page); assert.equal(new URL(page.url()).hash, '');
  step('the setup link works, a wrong one does not');

  const passkeys = await phone.passkeys();
  const thief = await device(); await thief.page.goto(`${site.url}/#setup=dev`); await thief.page.locator('#sign-in button').click();
  await thief.page.getByText('already used or has expired').waitFor(); await thief.context.close();
  step('the setup link works only once');

  await page.locator('#today-action').click();
  await page.locator('#view-workout.active').waitFor();
  const sets = await page.locator('[data-log-set]').count();
  await page.locator('[data-log-set]').first().click(); await saved(page);
  await phone.context.setOffline(true);
  await page.locator('[data-log-set].primary').first().click(); await page.locator('[data-log-set].primary').first().click();
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => Sync.pending()), true);
  await page.reload(); await ready(page);
  assert.equal(await page.evaluate(() => App.workout.exercises.flatMap(ex => ex.sets).filter(set => set.attemptStatus === 'logged').length), 3);
  step('with no signal Phoenix still opens, with every logged set');
  await phone.context.setOffline(false); await page.evaluate(() => Sync.retry()); await saved(page);
  step('sets logged without signal are saved when it returns');

  // Reopen mid-workout from the copy and log at once, while the first check is still running.
  await page.reload(); await ready(page); await page.evaluate(() => navigate('workout'));
  await page.locator('[data-log-set].primary').first().click(); await page.waitForTimeout(1200); await saved(page);
  assert.equal(await page.evaluate(() => App.sync.state), 'saved');
  step('logging straight after reopening saves without a conflict');

  const laptop = await device(passkeys), other = laptop.page;
  await other.goto(site.url); await laptop.confirms(false);
  await other.locator('#sign-in button').click(); await other.getByText(/cancelled|did not confirm/).waitFor({ timeout: 70_000 });
  await laptop.confirms(true); await other.locator('#sign-in button').click(); await ready(other);
  assert.equal(await other.evaluate(() => App.workout.exercises.flatMap(ex => ex.sets).filter(set => set.attemptStatus === 'logged').length), 4);
  step('a second device signs in with the passkey and sees the same workout');

  while (await page.locator('.set-log').count()) await page.locator('.set-log').first().click();
  assert.equal(await page.locator('.set-undo').count(), sets);
  await page.locator('#finish-workout').click(); await page.locator('#save-workout-finish').click();
  await page.getByText('20 → 25 kg').first().waitFor({ timeout: 15_000 });
  step('the summary shows the next targets the server worked out');
  await page.locator('.dialog-actions [data-close]').click();
  await page.waitForFunction(() => !App.data.activeSession && !App.sync.finish, null, { timeout: 15_000 }); await saved(page);
  await page.waitForFunction(() => App.data.recentHistory.length === 1, null, { timeout: 10_000 });
  const next = await page.evaluate(() => App.data.nextSession.name);
  await other.evaluate(() => { Device.checkedAt = 0; document.dispatchEvent(new Event('visibilitychange')); });
  await other.waitForFunction(name => !App.data.activeSession && App.data.nextSession.name === name && App.data.recentHistory.length === 1, next, { timeout: 10_000 });
  assert.equal(await other.locator('#view-workout.active').count(), 0);
  step('finishing on one device updates the other when it is opened again');

  // His gym, 29 December 2026: the phone says it is online, but Phoenix cannot be reached.
  const blocked = route => route.abort('connectionfailed'), logged = () => page.evaluate(() => App.workout.exercises.flatMap(ex => ex.sets).filter(set => set.attemptStatus === 'logged').length);
  await page.reload(); await ready(page); await saved(page); await page.waitForFunction(() => App.data.nextPrescription);
  await page.route('**/api/**', blocked); await page.reload(); await ready(page);
  const pressed = Date.now(); await page.locator('#today-action').click(); await page.locator('#view-workout.active .set-log').first().waitFor();
  step(`a workout starts without a connection, in ${Date.now() - pressed} ms`);
  await page.locator('.set-log').first().click(); await page.waitForTimeout(1200); await page.screenshot({ path: `${pictures}/started-offline-390-dark.png` });
  await page.reload(); await ready(page); assert.equal(await page.locator('#today-action').textContent(), 'Resume'); await page.locator('#today-action').click(); assert.equal(await logged(), 1);
  await page.locator('#workout-menu').click(); await page.locator('#sheet-discard').click(); await page.locator('#confirm-action').click();
  await page.waitForFunction(() => !App.data.activeSession && !Sync.pending()); await page.reload(); await ready(page); assert.equal(await page.evaluate(() => App.data.activeSession), null);
  step('it survives closing the app, and can be discarded');
  await page.locator('#today-action').click(); await page.locator('.set-log').first().waitFor();
  while (await page.locator('.set-log').count()) await page.locator('.set-log').first().click();
  await page.locator('#finish-workout').click(); await page.locator('#save-workout-finish').click(); await page.waitForTimeout(500);
  await page.reload(); await ready(page); await page.getByText('Saved on this device').waitFor();
  await page.unroute('**/api/**', blocked); await page.evaluate(() => Sync.retry());
  await page.waitForFunction(() => App.data.recentHistory.length === 2 && !App.data.activeSession, null, { timeout: 20_000 }); await saved(page);
  assert.ok(await page.evaluate(() => App.data.recentHistory[0].sets.length > 0 && App.data.recentHistory[0].sets.every(set => set.status === 'complete')));
  step('a whole workout done without a connection is saved when it returns');

  // Both devices start one. The phone, which logged a set without a connection, is asked which to keep.
  await other.evaluate(() => { Device.checkedAt = 0; document.dispatchEvent(new Event('visibilitychange')); }); await other.waitForFunction(() => App.data.recentHistory.length === 2);
  await page.route('**/api/**', blocked); await page.locator('#today-action').click(); await page.locator('.set-log').first().click(); await page.waitForTimeout(1000);
  await other.locator('.bottom-nav [data-nav="today"]').click(); await other.locator('#today-action').click(); await other.locator('.set-log').first().click(); await other.waitForTimeout(1200); await saved(other);
  await page.unroute('**/api/**', blocked); await page.evaluate(() => Sync.retry());
  await page.waitForFunction(() => App.sync.state === 'conflict', null, { timeout: 20_000 }); await page.locator('#sync-status').click(); await page.locator('#conflict-keep').click(); await saved(page);
  assert.equal(await logged(), 1); const kept = await page.evaluate(() => App.data.activeSession.id);
  await page.reload(); await ready(page); await page.waitForFunction(() => !Device.opening); assert.equal(await page.evaluate(() => App.data.activeSession.id), kept);
  await page.locator('#today-action').click(); await page.locator('#workout-menu').click(); await page.locator('#sheet-discard').click(); await page.locator('#confirm-action').click(); await page.waitForFunction(() => !App.data.activeSession); await saved(page);
  step('two workouts started at once: he chooses, and the choice is kept');

  // The laptop opens from an old copy after the phone changed something.
  await other.goto('about:blank');
  await page.locator('.bottom-nav [data-nav="plan"]').click(); await page.locator('[data-plan-tab="workouts"]').click(); await page.locator('[data-workout-edit]').first().click();
  await page.locator('[data-start]').first().fill('42.5'); await page.locator('#save-workout').click(); await page.getByText('Saved · workout version').waitFor({ timeout: 15_000 }); await saved(page);
  await page.locator('.sheet-scroll-body [data-close]').click();
  await other.goto(site.url); await other.waitForFunction(() => typeof App !== 'undefined' && App.data && slotWorkingLoad(App.data.rotation[0].items[0]) === 42.5, null, { timeout: 10_000 });
  step('a device with an old copy catches up by itself');

  // The laptop gets the plan, but the signal drops before the history arrives.
  const corrected = () => App.data.progress.strength.some(trend => trend.points.some(point => point.weight === 77)), lost = route => route.abort('connectionfailed');
  await other.waitForFunction(() => !Device.opening); await other.waitForTimeout(500);
  await page.evaluate(async () => { const old = App.data.recentHistory[0]; await Server.call('correctSession', { sessionId: old.id, idempotencyKey: 'fix-old', expectedRevision: App.data.revision, sets: old.sets.map((set, i) => (i ? set : { ...set, actualWeight: 77 })) }); });
  await other.route('**/api/call/getLog', lost); await other.reload(); await ready(other); await other.waitForFunction(() => !Device.opening); await other.waitForTimeout(800);
  assert.equal(await other.evaluate(corrected), false);
  await other.unroute('**/api/call/getLog', lost); await other.reload(); await ready(other); await other.waitForFunction(corrected, null, { timeout: 10_000 });
  step('a corrected old workout reaches the trends, even after a lost connection');

  const opening = [];
  for (let i = 0; i < 5; i++) { await page.reload(); await ready(page); opening.push(await page.evaluate(() => Math.round(performance.now()))); }
  step(`opens in about ${opening.sort((a, b) => a - b)[2]} ms from the copy on the device`);

  for (const theme of ['dark', 'light']) for (const [width, height] of [[390, 844], [1440, 900]]) {
    await page.setViewportSize({ width, height }); await page.evaluate(name => applyTheme(name), theme);
    for (const name of ['today', 'plan', 'progress', 'settings']) { await page.evaluate(view => navigate(view), name); await page.waitForTimeout(350); await page.screenshot({ path: `${pictures}/${name}-${width}-${theme}.png` }); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `${name} scrolls sideways at ${width}`); }
  }
  assert.ok(await page.evaluate(() => document.fonts.check('600 16px Inter') && [...document.fonts].some(font => font.family === 'Inter' && font.status === 'loaded')));
  await page.evaluate(() => fetch('/api/logout', { method: 'POST', body: '{}' })); await page.evaluate(() => { Device.key = 'x'; }); await page.reload();
  await page.locator('#sign-in').waitFor();
  step('signing out closes Phoenix on that device');
  assert.deepEqual(problems, []);
  console.log('Cloud browser check passed.');
} catch (error) { console.error(error, problems, site.log().slice(-1500)); process.exitCode = 1; } finally { await browser.close(); site.stop(); }
process.exit();
