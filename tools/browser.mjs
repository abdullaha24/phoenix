// Chromium for the local and live checks. Cloud sessions ship Playwright; on another
// computer: npm install -g playwright && npx playwright install chromium
import { createRequire } from 'node:module';

export async function launchBrowser({ online = false } = {}) {
  let playwright;
  try { playwright = createRequire(import.meta.url)('playwright'); } catch {
    throw new Error('Playwright is not installed. See tools/browser.mjs for the one-time install.');
  }
  const proxy = online && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined;
  return playwright.chromium.launch({ headless: true, proxy });
}
