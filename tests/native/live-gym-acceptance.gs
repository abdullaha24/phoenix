// Temporary acceptance runner. Uses a separate synthetic Sheet, never the training Sheet.
function runGymSaveAcceptance() {
  var testSheet=SpreadsheetApp.create('Phoenix save acceptance 2026-09-30');
  phoenixSpreadsheetHandle_=testSheet;
  Object.keys(PHOENIX.HEADERS).forEach(function(name){ensureSheet_(testSheet,name,PHOENIX.HEADERS[name]);});
  installRecompProgram_(testSheet);
  setMeta_(PHOENIX.APP_REVISION_KEY,1);setMeta_(PHOENIX.ACTIVE_SESSION_KEY,'');setMeta_(PHOENIX.ROTATION_KEY,0);
  var old=[];for(var i=0;i<6;i++)old.push({id:'synthetic-'+i,status:'complete',kind:'strength',templateId:'recomp-'+['a','b','c'][i%3],prescriptionJson:json_([{programVersion:PHOENIX.PROGRAM_VERSION}]),completedAt:nowIso_()});
  appendRecords_(PHOENIX.SHEETS.SESSIONS,old);
  var before=buildBootstrap_();assert_(before.nextPrescription[0].sets.length===3,'Full volume did not unlock.','TEST_VOLUME');
  var start=startSession({expectedRevision:before.revision,idempotencyKey:'qa-start'}),session=start.session;
  var draft={sessionId:session.id,exercises:session.prescription};draft.exercises[0].sets[0].status='complete';draft.exercises[0].sets[0].actualReps=5;draft.exercises[0].sets[0].actualValue=5;
  var checkpoint={opId:'qa-draft',type:'ACTIVE_DRAFT_CHECKPOINT',entityType:'session',entityId:session.id,baseVersion:session.entityVersion,payload:{sessionId:session.id,draft:draft}};
  var saved=applyMutations({clientId:'qa',operations:[checkpoint]});assert_(saved.ackedOpIds.length===1,'Draft did not save.','TEST_DRAFT');
  var adjusted=adjustActivePrescription({sessionId:session.id,sessionExerciseId:session.prescription[1].sessionExerciseId,setCount:2,reps:8,weight:0,expectedRevision:saved.revision});
  assert_(adjusted.session.entityVersion===3,'Adjustment did not version the session.','TEST_VERSION');
  var payload={sessionId:session.id,status:'complete',idempotencyKey:'qa-finish',expectedEntityVersion:adjusted.session.entityVersion,exercises:adjusted.session.prescription};
  payload.exercises.forEach(function(ex){ex.sets.forEach(function(set){set.actualReps=set.plannedReps;set.actualValue=set.plannedValue===undefined?set.plannedReps:set.plannedValue;set.actualWeight=set.plannedWeight;set.rir=3;set.status='complete';set.attemptStatus='logged';});});
  var finished=completeSession(payload),next=Number(metaMap_()[PHOENIX.ROTATION_KEY]);
  assert_(finished.status==='complete'&&next===1,'Finish failed or did not advance once.','TEST_FINISH');
  var replay=completeSession(payload);assert_(replay.revision===finished.revision&&Number(metaMap_()[PHOENIX.ROTATION_KEY])===next,'Lost-response retry finalized twice.','TEST_REPLAY');
  checkpoint.opId='qa-obsolete';var stale=applyMutations({clientId:'qa',operations:[checkpoint]});assert_(stale.ackedOpIds.length===1&&stale.results[0].obsolete,'Obsolete draft blocked saving.','TEST_OBSOLETE');
  var fresh=buildBootstrap_();assert_(!fresh.activeSession&&fresh.nextSession.id==='recomp-b','Finished workout came back as active.','TEST_BOOTSTRAP');
  var finalSession=records_(PHOENIX.SHEETS.SESSIONS).find(function(row){return row.id===session.id;});assert_(finalSession.status==='complete','Workout not durable.','TEST_DURABLE');
  console.log('PASS: full volume; draft save; adjusted prescription; complete workout; lost-response retry; obsolete checkpoint; durable next workout. Test Sheet: '+testSheet.getUrl());
}
