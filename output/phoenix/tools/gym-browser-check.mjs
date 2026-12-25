// Run against disposable local fixtures only. Set PHOENIX_PLAYWRIGHT_MODULE if
// Playwright is supplied by a bundled runtime rather than this project.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PHOENIX_PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const mock=fs.readFileSync(path.join(root,'tools/preview-server.mjs'),'utf8');
const mockCode=mock.slice(mock.indexOf('window.__PHOENIX_MOCK__'),mock.lastIndexOf('})();')+5);
const html=fs.readFileSync(path.join(root,'Index.html'),'utf8').replace("<?!= include_('Styles'); ?>",fs.readFileSync(path.join(root,'Styles.html'),'utf8')).replace("<?!= include_('Client'); ?>",`<script>${['Config.gs','Domain.gs','Setup.gs'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n')}\n${mockCode}</script>${fs.readFileSync(path.join(root,'Client.html'),'utf8')}`);
const artifacts=path.resolve(root,'../playwright/gym-save-regression');fs.mkdirSync(artifacts,{recursive:true});
const browser=await chromium.launch({channel:process.env.PHOENIX_BROWSER_CHANNEL||'chrome',headless:true});
const results=[];
try{
 for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
  const context=await browser.newContext({viewport}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
  await page.route('**/*',route=>route.request().url().startsWith('http://phoenix.test/')?route.fulfill({contentType:'text/html',body:html}):route.abort());
  await page.goto('http://phoenix.test/');await page.locator('#today-action').waitFor();
  const workouts=async()=>{await page.locator('[data-nav="plan"]').click();await page.locator('[data-plan-tab="workouts"]').click();};
  await workouts();const before=await page.locator('[data-workout-edit]').count();
  await page.locator('#create-workout').click();await page.locator('#workout-name').fill('Cancelled draft');await page.locator('#sheet-dialog [data-close]').click();await page.locator('#sheet-dialog').waitFor({state:'hidden'});await page.reload();await page.locator('#today-action').waitFor();await workouts();assert.equal(await page.locator('[data-workout-edit]').count(),before);
  await page.locator('#create-workout').click();await page.locator('#workout-name').fill('QA gym test 23 Sep');await page.locator('#save-workout').click();assert.match(await page.locator('#workout-editor-error').textContent(),/Add at least one exercise/);await page.locator('#add-slot').click();
  const slot=page.locator('#slot-editor [data-workout-slot]').first();await slot.locator('[data-exercise]').selectOption({label:'Dumbbell curl (each)'});await slot.locator('[data-sets]').fill('2');await slot.locator('[data-min]').fill('8');await slot.locator('[data-max]').fill('10');await slot.locator('[data-rest]').fill('60');await slot.locator('[data-start]').fill('5');
  assert.ok(await page.locator('#settings-content [data-slot]').count()>0,'hidden Settings controls reproduce the original collision');
  await page.locator('#save-workout').click();await page.getByText('Saved · workout version 1',{exact:true}).waitFor({timeout:20000});assert.match(await page.locator('#sheet-content').textContent(),/QA gym test 23 Sep/);assert.match(await page.locator('#sheet-content').textContent(),/not in your rotation/);await page.screenshot({path:path.join(artifacts,`saved-${viewport.width}.png`)});await page.locator('#sheet-dialog [data-close]').click();await page.waitForFunction(()=>!history.state?.phoenixSheet);
  await page.reload();await page.locator('#today-action').waitFor();await workouts();const card=page.getByRole('button',{name:'QA gym test 23 Sep',exact:true});assert.equal(await page.locator('[data-workout-edit]').count(),before+1);await card.click();assert.equal(await page.locator('[data-start]').inputValue(),'5');assert.equal(await page.locator('[data-min]').inputValue(),'8');await page.locator('#workout-name').fill('QA renamed');
  // Simulate a failed server save only in this in-memory preview API.
  await page.evaluate(()=>{window.__originalApply=window.__PHOENIX_MOCK__.applyMutations;window.__PHOENIX_MOCK__.applyMutations=()=>{throw new Error('Simulated offline save');};});
  await page.locator('#save-workout').click();await page.getByText('Save not confirmed',{exact:true}).waitFor({timeout:20000});assert.match(await page.locator('#sheet-content').textContent(),/queued in this browser/);await page.evaluate(()=>{window.__PHOENIX_MOCK__.applyMutations=window.__originalApply;});await page.locator('#retry-workout-preview').click();await page.getByText('Saved · workout version 2',{exact:true}).waitFor({timeout:20000});await page.locator('#sheet-dialog [data-close]').click();await page.waitForFunction(()=>!history.state?.phoenixSheet);
  await page.reload();await page.locator('#today-action').waitFor();await workouts();await page.getByRole('button',{name:'QA renamed',exact:true}).waitFor();
  // Use rotation UI to make the isolated QA workout next; original fixtures are retained.
  await page.locator('[data-plan-tab="rotation"]').click();await page.locator('#rotation-add').click();await page.locator('[data-add-workout]').filter({hasText:'QA renamed'}).click();await page.waitForFunction(()=>App.sync.state==='saved'&&!App.sync.queue.length);
  for(let i=0;i<3;i++){await page.locator('[data-remove-rotation]').first().click();await page.waitForFunction(()=>App.sync.state==='saved'&&!App.sync.queue.length);}
  await page.reload();await page.locator('#today-action').waitFor();assert.match(await page.locator('#today-content').textContent(),/QA renamed/);const planned=await page.locator('#today-content .dose-value').textContent();await page.locator('#today-action').click();await page.locator('#finish-complete').waitFor();assert.match(await page.locator('#workout-content').textContent(),/Dumbbell curl/);assert.ok(planned.includes('8'));
  // A fresh one-slot workout may have only one introductory set. Use the full
  // seeded Day A fixture in a separate storage context for the 2/11-style guard.
  await page.screenshot({path:path.join(artifacts,`started-${viewport.width}.png`)});assert.deepEqual(errors,[]);results.push({width:viewport.width,createCancel:'passed',emptyValidation:'passed',saveReloadRenameRetry:'passed',newSession:'passed'});await context.close();
 }
 const context=await browser.newContext(),page=await context.newPage();await page.route('**/*',route=>route.request().url().startsWith('http://phoenix.test/')?route.fulfill({contentType:'text/html',body:html}):route.abort());await page.goto('http://phoenix.test/');await page.locator('#today-action').click();await page.locator('[data-log-target]').first().click();await page.locator('#finish-complete').click();await page.getByText('Finish this workout early?',{exact:true}).waitFor();assert.match(await page.locator('#sheet-content').textContent(),/not logged/);await page.locator('#sheet-dialog [data-close]').click();assert.equal(await page.evaluate(()=>window.__PHOENIX_MOCK__.bootstrapApp().recentHistory.length),0);await page.locator('#finish-complete').click();await page.locator('#confirm-early-finish').click();await page.locator('#today-action').waitFor();await page.locator('[data-nav="progress"]').click();await page.locator('[data-progress-tab="trends"]').click();await page.getByText('Latest logged set',{exact:true}).waitFor();await page.locator('.trend-history summary').first().click();assert.match(await page.locator('.trend').first().textContent(),/Day A/);await page.screenshot({path:path.join(artifacts,'trends.png')});results.push({partialFinishReview:'passed',keepLogging:'passed',intentionalEarlyFinish:'passed',trendContext:'passed'});await context.close();
 fs.writeFileSync(path.join(artifacts,'results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify({passed:true,results,artifacts},null,2));
}finally{await browser.close();}
