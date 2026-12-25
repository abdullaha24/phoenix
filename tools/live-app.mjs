// Opens the real deployed Phoenix at phone size with the saved Google login and reads it.
// It cannot change training data: any server call that is not a known read is blocked.
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser } from './browser.mjs';
import { accessToken } from './google.mjs';
import { calledFunction, dataSnapshot, isReadOnlyCall, missingClientLines } from './release-lib.mjs';

const GOOGLE_APP = 'https://script.google.com';

export async function checkLiveApp({ url, clientSource, screenshotDir, keepAnswers }) {
  await accessToken();
  const browser = await launchBrowser({ online: true });
  const problems = [];
  try {
    const context = await browser.newContext({ viewport: { width: 412, height: 891 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    page.on('pageerror', error => problems.push(`script error: ${error.message}`));
    await page.route(target => target.origin === GOOGLE_APP, async route => {
      const request = route.request();
      if (new URL(request.url()).pathname.endsWith('/callback') && !isReadOnlyCall(request.postData())) {
        problems.push(`blocked a write during the check: ${calledFunction(request.postData())}`);
        return route.abort();
      }
      try {
        // The login goes to script.google.com only; redirects are never followed with it.
        const response = await route.fetch({ maxRedirects: 0, headers: { ...request.headers(), authorization: `Bearer ${await accessToken()}` } });
        await route.fulfill({ response });
      } catch { await route.abort().catch(() => {}); }
    });

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    const app = await findApp(page);
    const result = await app.evaluate(async () => {
      const boot = await Server.call('bootstrapApp');
      const history = await Server.call('getHistory', { limit: 100 });
      const preview = await Server.call('previewWorkout', { workoutId: boot.nextSession.id });
      return { boot, history, preview, served: [...document.scripts].map(script => script.textContent).join('\n') };
    });
    if (missingClientLines(clientSource, result.served).length) problems.push('the page served by Google is not this version of the app');

    if (screenshotDir) fs.mkdirSync(screenshotDir, { recursive: true });
    for (const [name, button, view] of [
      ['today', '.bottom-nav [data-nav="today"]', '#view-today'], ['plan', '.bottom-nav [data-nav="plan"]', '#view-plan'],
      ['progress', '.bottom-nav [data-nav="progress"]', '#view-progress'], ['settings', '#settings-button', '#view-settings']
    ]) {
      await app.locator(button).click();
      await app.locator(`${view}.active`).waitFor({ timeout: 10_000 });
      await page.waitForTimeout(600); // let the screen's fade-in finish
      if ((await app.locator(view).innerText()).trim().length < 20) problems.push(`the ${name} screen is empty`);
      if (await app.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) problems.push(`the ${name} screen scrolls sideways`);
      if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, `${name}.png`) });
    }
    return { problems, data: dataSnapshot(result.boot, result.history), ...(keepAnswers ? { answers: { boot: result.boot, preview: result.preview } } : {}) };
  } finally { await browser.close(); }
}

async function findApp(page) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      if (await frame.evaluate(() => typeof App !== 'undefined' && Boolean(App.data) && Boolean(document.querySelector('#today-action'))).catch(() => false)) return frame;
    }
    await page.waitForTimeout(500);
  }
  throw new Error('Phoenix did not finish loading within 60 seconds.');
}
