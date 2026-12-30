// Drives the app in Chromium at phone and desktop size, on an in-memory copy of the
// server with sample data. Never touches Google. Screenshots: .artifacts/browser-check/
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './browser.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
execFileSync(process.execPath,[path.join(root,'tools/preview-server.mjs')],{env:{...process.env,PHOENIX_BUILD_ONLY:'1'}});
const html=fs.readFileSync(path.join(root,'.preview/index.html'),'utf8');
const artifacts=path.join(root,'.artifacts/browser-check');fs.mkdirSync(artifacts,{recursive:true});
const browser=await launchBrowser();
const results=[];
// Every screen must fit its width, keep 44px touch targets and never cut a button's label.
const layoutProblems=()=>{const root=document.querySelector('dialog[open]')||document,found=[];
 if(document.documentElement.scrollWidth>innerWidth+1)found.push(`page is ${document.documentElement.scrollWidth}px wide`);
 for(const node of root.querySelectorAll('button,summary,input,select')){if(!node.checkVisibility())continue;const box=node.getBoundingClientRect(),name=node.id||node.getAttribute('aria-label')||node.textContent.trim().slice(0,30)||node.outerHTML.slice(0,60);if(!box.width)continue;
  if(box.width<43.5||box.height<43.5)found.push(`${name} is ${Math.round(box.width)}x${Math.round(box.height)}`);
  if((box.right>innerWidth+1||box.left<-1)&&!node.closest('.tabs'))found.push(`${name} is off screen`);
  if(node.tagName==='BUTTON'&&node.scrollWidth>node.clientWidth+1&&getComputedStyle(node).overflow!=='hidden')found.push(`${name} label is cut`);
  if(node.matches('.button,.chip-button,.row-actions button')){const text=document.createRange(),style=getComputedStyle(node);text.selectNodeContents(node);if(text.getBoundingClientRect().width>node.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)+1)found.push(`${name} label is squeezed`);}}
 return found;};
async function checkLayout(width,theme){
 const context=await browser.newContext({viewport:{width,height:width<700?760:800},reducedMotion:'reduce'}),page=await context.newPage(),errors=[],problems=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>route.request().url().startsWith('http://phoenix.test/')?route.fulfill({contentType:'text/html',body:html}):route.abort());
 await page.addInitScript(value=>localStorage.setItem('phoenix:theme',value),theme);await page.goto('http://phoenix.test/');await page.locator('#today-action').waitFor();
 const look=async name=>{await page.evaluate(()=>Promise.all(document.getAnimations().filter(motion=>motion.effect.getComputedTiming().iterations!==Infinity).map(motion=>motion.finished.catch(()=>{}))));(await page.evaluate(layoutProblems)).forEach(problem=>problems.push(`${name}: ${problem}`));if([390,1440].includes(width))await page.screenshot({path:path.join(artifacts,`${name.replaceAll(' ','-')}-${width}-${theme}.png`)});},nav=name=>page.locator(`.bottom-nav [data-nav="${name}"]`).click(),close=async()=>{await page.locator('#sheet-dialog [data-sheet-close]').click();await page.waitForFunction(()=>!history.state?.phoenixSheet);};
 assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),theme);await look('today');
 await nav('plan');for(const tab of ['rotation','workouts','library']){await page.locator(`[data-plan-tab="${tab}"]`).click();await look(tab);}
 await page.locator('[data-plan-tab="workouts"]').click();await page.locator('[data-workout-edit]').first().click();await look('workout editor');await close();
 await page.locator('#settings-button').click();await look('settings');await nav('today');await page.locator('#today-action').click();await page.locator('#finish-workout').waitFor();
 // One hit, one miss, and the weight editor open: the widest and the narrowest rows together.
 const bench=page.locator('[data-ex="0"]');await bench.locator('[data-log-set]').first().click();assert.equal(await page.locator('.timer').getAttribute('data-state'),'running');
 await bench.locator('[data-set="1"] [data-reps-step="-1"]').click();await bench.locator('[data-set="1"] [data-log-set]').click();assert.equal((await bench.locator('.set-row.below .set-result').textContent()),'20 kg × 4');
 await bench.locator('[data-weight-open]').click();for(let i=0;i<17;i++)await bench.locator('[data-weight-step="1"]').click();assert.equal(await bench.locator('[data-weight-open]').textContent(),'105 kg');
 assert.equal(await page.locator('.bottom-nav').isVisible(),width>=1024,'the menu makes room for the timer on a phone');
 await page.evaluate(()=>toast('Test message',true));const boxes=await page.evaluate(()=>['.toast','.workout-head h1','.timer'].map(selector=>{const {top,bottom,left,right}=document.querySelector(selector).getBoundingClientRect();return {top,bottom,left,right};}));for(const other of boxes.slice(1))assert.ok(boxes[0].bottom<=other.top||boxes[0].top>=other.bottom||boxes[0].right<=other.left||boxes[0].left>=other.right,'a message covers the title or the timer');
 await page.evaluate(()=>{const n=document.getElementById('toast');n.classList.remove('show');n.hidePopover?.();});await look('workout');
 await page.locator('[data-ex-menu]').first().click();await look('exercise menu');await close();
 await page.locator('.wordmark').click();assert.equal(await page.locator('#today-action').textContent(),'Resume');await page.locator('#today-action').click();
 await page.locator('#finish-workout').click();await page.locator('.add-cardio summary').click();await look('finish');await page.locator('#save-workout-finish').click();await page.waitForFunction(()=>document.querySelector('[data-next]')?.textContent);await look('summary');await page.locator('.dialog-actions [data-close]').click();await page.locator('#today-action').waitFor();await page.waitForFunction(()=>App.sync.state==='saved'&&!App.data.activeSession&&!history.state?.phoenixSheet);
 await nav('progress');await look('sessions');await page.locator('[data-view-session]').first().click();await look('session');for(const id of ['#edit-session','#delete-session'])await page.locator(id).click({trial:true});await close();await page.locator('[data-progress-tab="trends"]').click();await look('trends');
 assert.deepEqual(errors,[]);assert.deepEqual(problems,[],`layout at ${width}px, ${theme}`);await context.close();return {width,theme,layout:'passed'};
}
try{
 for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
  const context=await browser.newContext({viewport}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
  await page.route('**/*',route=>route.request().url().startsWith('http://phoenix.test/')?route.fulfill({contentType:'text/html',body:html}):route.abort());
  await page.goto('http://phoenix.test/');await page.locator('#today-action').waitFor();
  const workouts=async()=>{await page.locator('[data-nav="plan"]').click();await page.locator('[data-plan-tab="workouts"]').click();};
  await workouts();const before=await page.locator('[data-workout-edit]').count();
  await page.locator('#create-workout').click();await page.locator('#workout-name').fill('Cancelled draft');await page.locator('#sheet-dialog [data-close]').click();await page.locator('#sheet-dialog').waitFor({state:'hidden'});await page.waitForFunction(()=>!history.state?.phoenixSheet);await page.reload();await page.locator('#today-action').waitFor();await workouts();assert.equal(await page.locator('[data-workout-edit]').count(),before);
  await page.locator('#create-workout').click();await page.locator('#workout-name').fill('QA gym test 23 Sep');await page.locator('#save-workout').click();assert.match(await page.locator('#workout-editor-error').textContent(),/Add at least one exercise/);await page.locator('#add-slot').click();
  const slot=page.locator('#slot-editor [data-workout-slot]').first();await slot.locator('[data-exercise]').selectOption({label:'Dumbbell curl (each)'});await slot.locator('[data-sets]').fill('2');await slot.locator('[data-min]').fill('8');await slot.locator('[data-max]').fill('10');await slot.locator('.slot-more summary').click();await slot.locator('[data-rest]').fill('60');await slot.locator('[data-start]').fill('5');assert.equal(await slot.locator('[data-step]').inputValue(),'2');await slot.locator('[data-step]').fill('1');
  await page.locator('#save-workout').click();await page.getByText('Saved · workout version 1',{exact:true}).waitFor({timeout:20000});assert.match(await page.locator('#sheet-content').textContent(),/QA gym test 23 Sep/);assert.match(await page.locator('#sheet-content').textContent(),/not in your rotation/);await page.screenshot({path:path.join(artifacts,`saved-${viewport.width}.png`)});await page.locator('#sheet-dialog [data-close]').click();await page.waitForFunction(()=>!history.state?.phoenixSheet);
  await page.reload();await page.locator('#today-action').waitFor();await workouts();const card=page.getByRole('button',{name:'QA gym test 23 Sep',exact:true});assert.equal(await page.locator('[data-workout-edit]').count(),before+1);await card.click();assert.equal(await page.locator('[data-start]').inputValue(),'5');assert.equal(await page.locator('[data-step]').inputValue(),'1');assert.equal(await page.locator('[data-min]').inputValue(),'8');await page.locator('#workout-name').fill('QA renamed');
  // Lose the connection during a save: Phoenix must say so at once, then save on retry.
  await page.evaluate(()=>{window.__originalApply=window.__PHOENIX_MOCK__.applyMutations;window.__PHOENIX_MOCK__.applyMutations=()=>{throw new Error('Simulated offline save');};});await context.setOffline(true);
  await page.locator('#save-workout').click();await page.getByText('Save not confirmed',{exact:true}).waitFor({timeout:20000});assert.match(await page.locator('#sheet-content').textContent(),/queued in this browser/);await page.evaluate(()=>{window.__PHOENIX_MOCK__.applyMutations=window.__originalApply;});await context.setOffline(false);await page.locator('#retry-workout-preview').click();await page.getByText('Saved · workout version 2',{exact:true}).waitFor({timeout:20000});await page.locator('#sheet-dialog [data-close]').click();await page.waitForFunction(()=>!history.state?.phoenixSheet);
  await page.reload();await page.locator('#today-action').waitFor();await workouts();await page.getByRole('button',{name:'QA renamed',exact:true}).waitFor();
  // Use rotation UI to make the isolated QA workout next; original fixtures are retained.
  await page.locator('[data-plan-tab="rotation"]').click();await page.locator('#rotation-add').click();await page.locator('[data-add-workout]').filter({hasText:'QA renamed'}).click();await page.waitForFunction(()=>App.sync.state==='saved'&&!App.sync.queue.length);
  for(let i=0;i<3;i++){await page.locator('[data-remove-rotation]').first().click();await page.waitForFunction(()=>App.sync.state==='saved'&&!App.sync.queue.length);}
  await page.reload();await page.locator('#today-action').waitFor();assert.match(await page.locator('#today-content').textContent(),/QA renamed/);const planned=await page.locator('#today-content .dose-value').textContent();await page.locator('#today-action').click();await page.locator('#finish-workout').waitFor();assert.match(await page.locator('#workout-content').textContent(),/Dumbbell curl/);assert.ok(planned.includes('8'));
  // A fresh one-slot workout may have only one introductory set. Use the full
  // seeded Day A fixture in a separate storage context for the 2/11-style guard.
  await page.screenshot({path:path.join(artifacts,`started-${viewport.width}.png`)});assert.deepEqual(errors,[]);results.push({width:viewport.width,createCancel:'passed',emptyValidation:'passed',saveReloadRenameRetry:'passed',newSession:'passed'});await context.close();
 }
// One workout from start to summary on a phone, the way he does it, with reloads and lost signal.
 const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true}),page=await context.newPage(),errors=[],asked=[];page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>{asked.push(dialog.message());dialog.accept();});await page.route('**/*',route=>route.request().url().startsWith('http://phoenix.test/')?route.fulfill({contentType:'text/html',body:html}):route.abort());await page.goto('http://phoenix.test/');
 const plan=async()=>{await page.locator('[data-nav="plan"]').last().click();await page.locator('[data-plan-tab="workouts"]').click();await page.locator('[data-workout-edit]').first().click();},closed=()=>page.waitForFunction(()=>!document.querySelector('dialog[open]')&&!history.state?.phoenixSheet),saved=()=>page.waitForFunction(()=>App.sync.state==='saved'&&!Sync.pending());
 await page.locator('#today-action').click();const ex=n=>page.locator(`[data-ex="${n}"]`),row=(n,j)=>ex(n).locator(`[data-set="${j}"]`);
 // Nothing logged: Finish offers to skip, and Keep logging changes nothing.
 await page.locator('#finish-workout').click();await page.getByText('Nothing logged. Skip Day A?').waitFor();await page.locator('#sheet-dialog [data-close]').click();await closed();
 // A typed number, then straight to Log without closing the keyboard first.
 await row(0,0).locator('[data-reps]').fill('6');await row(0,0).locator('[data-log-set]').click();assert.equal(await row(0,0).locator('.set-result').textContent(),'20 kg × 6');
 await row(0,0).locator('[data-log-set]').click();assert.equal(await row(0,0).locator('[data-reps]').inputValue(),'6','undo keeps the number');await row(0,0).locator('[data-reps-step="-1"]').click();await row(0,0).locator('[data-log-set]').click();
 await row(0,1).locator('[data-reps-step="-1"]').click();await ex(1).locator('[data-too-hard]').check();await saved();
 // Reload: the picked number, Too hard and the running timer are still there.
 await page.reload();await page.locator('#today-action').click();assert.equal(await row(0,1).locator('[data-reps]').inputValue(),'4');assert.ok(await ex(1).locator('[data-too-hard]').isChecked());assert.equal(await page.locator('.timer').getAttribute('data-state'),'running');
 await page.locator('#timer-toggle').click();assert.equal(await page.locator('.timer').getAttribute('data-state'),'paused');
 // Back to the target; a new weight in Plan reaches the sets that are left, not the logged one.
 await row(0,1).locator('[data-reps-step="1"]').click();await row(0,1).locator('[data-weight-open]').click();await row(0,1).locator('[data-weight-step="1"]').click();await page.locator('.wordmark').click();await plan();await page.locator('[data-start]').first().fill('30');await page.locator('#save-workout').click();await page.getByText('Saved · workout version 2',{exact:true}).waitFor();await page.locator('.sheet-scroll-body [data-close]').click();await closed();
 await page.locator('.wordmark').click();await page.locator('#today-action').click();assert.equal(await row(0,0).locator('.set-result').textContent(),'20 kg × 5');assert.deepEqual(await ex(0).locator('[data-weight-open]').allTextContents(),['30 kg','30 kg']);
 // Change targets wins over a weight stepped to earlier.
 await ex(2).locator('[data-weight-open]').first().click();await ex(2).locator('[data-weight-step="1"]').click();await ex(2).locator('[data-ex-menu]').click();await page.locator('[data-action=adjust]').click();await page.locator('#adjust-weight').fill('17');await page.locator('#apply-adjust').click();await closed();assert.deepEqual(await ex(2).locator('[data-weight-open]').allTextContents(),['17 kg','17 kg','17 kg']);assert.match(await ex(2).locator('.too-hard').textContent(),/keep 17 kg next time/);
 // Strong pain on the fourth exercise, then log everything that is left.
 await ex(3).locator('[data-ex-menu]').click();await page.locator('[data-action=pain]').click();await page.locator('#pain-during').fill('6');await page.locator('#save-pain').click();await closed();
 while(await page.locator('.set-log').count())await page.locator('.set-log').first().click();
 // Finish with no signal: the summary shows at once, Done works, nothing can discard the workout.
 await saved();await page.evaluate(()=>{window.__finish=window.__PHOENIX_MOCK__.completeSession;window.__PHOENIX_MOCK__.completeSession=()=>{throw new Error('No connection');};});
 await page.locator('#finish-workout').click();await page.getByText('16 of 16 sets logged').waitFor();await page.locator('.add-cardio summary').click();await page.locator('#post-duration').fill('10');await page.locator('#save-workout-finish').click();await page.getByText('Choose the cardio activity').waitFor();await page.locator('#post-activity').selectOption('Cycle');await page.locator('#save-workout-finish').click();
 await page.getByText('Workout done',{exact:true}).waitFor();await page.waitForFunction(()=>/Saved on this device/.test(document.querySelector('#summary-status').textContent));await page.locator('.dialog-actions [data-close]').click();await closed();assert.match(await page.locator('#today-content').textContent(),/Finished/);assert.equal(await page.locator('#discard-action').count(),0);
 await page.reload();await page.locator('#today-action').waitFor();await page.waitForFunction(()=>App.sync.state==='saved'&&!App.data.activeSession,null,{timeout:20000});assert.match(await page.locator('#today-content').textContent(),/Day B/);
 // Progress groups the sets; Settings restarts the exercise that hurt; the finished workout can be deleted.
 await page.locator('.bottom-nav [data-nav="progress"]').click();await page.locator('[data-view-session]').click();const session=await page.locator('#sheet-content').textContent();assert.match(session,/20 kg × 5 · 30 kg × 5, 5/);assert.match(session,/Cycle10 min/);await page.locator('#edit-session').click();await page.locator('#save-edits').waitFor();await page.locator('#sheet-dialog [data-close]').click();await closed();
 await page.locator('#settings-button').click();assert.equal(await page.locator('[data-paused]').count(),1);await page.screenshot({path:path.join(artifacts,'settings-paused-390-dark.png')});await page.locator('[data-restart]').click();await page.getByText('Nothing is paused.').waitFor();
 await page.locator('.bottom-nav [data-nav="progress"]').click();await page.locator('[data-progress-tab="trends"]').click();await page.getByText('Latest logged set',{exact:true}).first().waitFor();await page.locator('.trend-history summary').first().click();assert.match(await page.locator('.trend').first().textContent(),/Day A/);await page.screenshot({path:path.join(artifacts,'trends.png')});
 // With signal, the summary gives the next targets, and they are the ones the next workout uses.
 await page.locator('.bottom-nav [data-nav="today"]').click();await page.locator('#today-action').click();while(await page.locator('.set-log').count())await page.locator('.set-log').first().click();await page.locator('#finish-workout').click();await page.locator('#save-workout-finish').click();await page.getByText('20 → 25 kg').first().waitFor();const next=await page.evaluate(()=>window.__PHOENIX_MOCK__.previewWorkout({workoutId:'recomp-b'}).prescription[0].sets[0].plannedWeight);assert.equal(next,25);await page.locator('.dialog-actions [data-close]').click();await closed();
 // Skip the next day: the rotation moves on.
 await page.locator('#today-action').click();await page.locator('#finish-workout').click();await page.locator('#save-workout-finish').click();await closed();await page.waitForFunction(()=>App.sync.state==='saved'&&App.data.nextSession.name==='Day A');
 assert.deepEqual(errors,[]);assert.deepEqual(asked,[],'no popup claims unsaved changes');results.push({phoneWorkout:'passed',reload:'passed',lostSignalFinish:'passed',summary:'passed',skipDay:'passed',restartAfterPain:'passed'});await context.close();
 const layouts=[320,390,768,1024,1440].flatMap(width=>['dark','light'].map(theme=>[width,theme]));while(layouts.length)results.push(...await Promise.all(layouts.splice(0,4).map(job=>checkLayout(...job))));
 fs.writeFileSync(path.join(artifacts,'results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify({passed:true,results,artifacts},null,2));
}finally{await browser.close();}
