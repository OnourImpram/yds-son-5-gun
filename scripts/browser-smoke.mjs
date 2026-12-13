// Run against the deployed teaching bundle in clean, anonymous Chromium contexts.
// Browser state, backup files and raw console output are never included in reports.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {ASSET_REVISION} from '../yds90/offline-manifest.js';
import {PUBLIC_ASSETS,cacheNamespace} from '../yds90/cache-policy.js';

const base=new URL(process.env.BASE_URL||'https://onourimpram.github.io/yds-son-5-gun/yds90/');
assert.ok(base.protocol==='https:'||base.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(base.hostname),'HTTPS or loopback required');
assert.ok(!base.username&&!base.password&&!base.search&&!base.hash,'Use a clean app URL without account or query data');
base.pathname=base.pathname.replace(/index\.html$/,'').replace(/\/?$/,'/');
const output='browser-results',storageKey='yds90.guest.study.v1';
await mkdir(output,{recursive:true});
const report={startedAt:new Date().toISOString(),expectedRevision:ASSET_REVISION,steps:[],screenshots:[],errors:[],ok:false};
let browser,desktop,mobile,current,stepName='launch';
const l=selector=>current.locator(selector);
const action=(name,scope='#main')=>l(`${scope} [data-action="${name}"]`);
const visible=async selector=>l(selector).first().waitFor({state:'visible'});
const guest=()=>current.evaluate(key=>JSON.parse(localStorage.getItem(key))?.progress??null,storageKey);
const waitGuest=async (id)=>current.waitForFunction(({key,id})=>Boolean(JSON.parse(localStorage.getItem(key))?.progress?.exposed?.[id]),{key:storageKey,id});
const sidebar=async key=>l(`#sidebar a.navlink[href="#${key}"]`).click();
const textOf=async selector=>(await l(selector).innerText()).trim();
const noOverflow=async()=>{
  const [width,doc]=await current.evaluate(()=>[innerWidth,document.documentElement.scrollWidth]);
  assert.ok(doc<=width,`Document width ${doc} exceeds viewport ${width}`);
  return width;
};
async function step(name,operation){
  stepName=name;
  const start=Date.now(),entry={name,ok:false};
  report.steps.push(entry);
  let timer;
  try{
    const detail=await Promise.race([operation(),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new Error('Step exceeded 85 seconds')),85000);
    })]);
    entry.ok=true;entry.detail=detail||{};
  }finally{
    clearTimeout(timer);entry.ms=Date.now()-start;
    console.log('YDS90_STEP '+JSON.stringify(entry).slice(0,1200));
  }
}
async function picture(name,preview=false){
  await current.screenshot({path:join(output,name+'.png'),animations:'disabled',timeout:12000});
  report.screenshots.push(name+'.png');
  if(!preview||process.env.BROWSER_PREVIEWS==='0')return;
  const data=(await current.screenshot({type:'jpeg',quality:61,animations:'disabled',timeout:12000})).toString('base64');
  const size=11000,parts=Math.ceil(data.length/size);
  if(parts>30)return;
  for(let i=0;i<parts;i++)console.log(`YDS90_SCREENSHOT ${name} ${i+1}/${parts} ${data.slice(i*size,(i+1)*size)}`);
}
async function openPage(isMobile=false,clock=false){
  const context=await browser.newContext({
    viewport:isMobile?{width:390,height:844}:{width:1440,height:960},
    isMobile,hasTouch:isMobile,deviceScaleFactor:1,locale:'tr-TR',timezoneId:'Europe/Istanbul',
    reducedMotion:'reduce',serviceWorkers:'allow',acceptDownloads:true
  });
  const page=await context.newPage();
  current=page;
  if(clock)await page.clock.install();
  page.setDefaultTimeout(12000);page.setDefaultNavigationTimeout(30000);
  page.on('pageerror',err=>report.errors.push({step:stepName,kind:'pageerror',name:err.name||'Error'}));
  page.on('dialog',async dialog=>{
    // Native dialogs are unexpected for a healthy guest session. Record only
    // their kind, then dismiss without accepting any destructive action.
    report.errors.push({step:stepName,kind:dialog.type()});
    await dialog.dismiss().catch(()=>{});
  });
  const response=await page.goto(base.href,{waitUntil:'domcontentloaded'});
  assert.ok(response?.ok(),'Live entry did not open');
  assert.equal(new URL(page.url()).origin,base.origin);
  await visible('#start-form');
  assert.equal(await guest(),null,'Context already had guest progress');
  assert.deepEqual(await l('.welcome-stats span').allTextContents(),['717 soru','4 tam deneme','176 kart']);
  assert.equal(await l('#start-form button[type="submit"]').count(),3);
  assert.match(await textOf('.privacy-note'),/tarayıcıda/);
  return page;
}
async function finish(){
  await action('finish-prompt','.run-tools').click();
  await visible('#dialog[open] [data-action="finish"]');
  await action('finish','#dialog').click();
  await visible('.results-panel');assert.equal(await textOf('#main h1'),'Oturum özeti');
}
async function desktopFlow(){
  await step('fresh-desktop',async()=>{
    desktop=await openPage();
    const revision=await current.evaluate(async()=>(
      await import(new URL('./offline-manifest.js',location.href).href)).ASSET_REVISION);
    assert.equal(revision,ASSET_REVISION,'The live revision differs from this checkout');
    assert.equal(await noOverflow(),1440);
    await picture('desktop',true);
    return {revision,questions:717,forms:4,cards:176,width:1440};
  });
  await step('diagnostic-pause-and-reload',async()=>{
    await l('#start-form [name="dailyMinutes"]').fill('10');
    await l('#start-form [name="target"]').fill('88');
    await l('#start-form [value="diagnostic"]').click();
    await visible('.runner .option');
    assert.equal(await textOf('#main h1'),'Düzey taraması');
    assert.equal(await l('.question-map button').count(),4);
    let state=await guest();
    assert.equal(state.config.dailyMinutes,10);assert.equal(state.config.target,88);
    assert.equal(state.run.ids.length,4);assert.equal(state.run.mode,'diagnostic');
    await l('.option[data-choice="0"]').click();
    await action('check-answer').click();await visible('.feedback');
    await action('next').click();await visible('.question-map [data-i="1"].here');
    await current.keyboard.press('c');
    await visible('.option.chosen[data-choice="2"]');
    await action('pause-run').click();await visible('.pause-screen');
    state=await guest();
    const [first,second]=state.run.ids;
    assert.ok(state.run.paused);assert.ok(state.run.answers[first].submitted);
    assert.equal(state.run.answers[second].choice,2);
    assert.equal(state.run.answers[second].submitted,false);
    assert.equal(state.attempts.length,1);
    const elapsed=state.run.activeMs;
    await current.reload({waitUntil:'domcontentloaded'});await visible('.pause-screen');
    const resumed=await guest();
    assert.equal(resumed.run.index,1);assert.equal(resumed.run.activeMs,elapsed);
    await action('resume-run').click();await visible('.option.chosen[data-choice="2"]');
    assert.equal(await l('.feedback').count(),0);
    await finish();
    state=await guest();
    assert.equal(state.run,null);assert.equal(state.lastRun.answered,2);
    assert.equal(state.attempts.length,2);
    assert.ok(state.attempts.some(a=>a.questionId===first&&a.choice===0));
    assert.ok(state.attempts.some(a=>a.questionId===second&&a.choice===2));
    assert.equal(await l('.result-item').count(),4);
    await l('[data-action="result-filter"][data-k="blank"]').click();
    assert.equal(await l('.result-item').count(),2);
    return {minutes:10,questions:4,pausedReload:true,checked:1,previouslyUnchecked:1,skips:2};
  });
  await step('download-and-restore-guest-backup',async()=>{
    await sidebar('ayarlar');await visible('#profile-form');
    const [download]=await Promise.all([
      current.waitForEvent('download'),action('export','.backup').click()
    ]);
    assert.equal(await download.failure(),null);
    const data=JSON.parse(await readFile(await download.path(),'utf8'));
    await download.delete();
    assert.equal(data.format,'yds90-backup');assert.equal(data.version,1);
    assert.equal(data.progress.attempts.length,2);assert.equal(data.progress.config.target,88);
    const upload=async payload=>l('#backup-input').setInputFiles({
      name:'synthetic-guest.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))
    });
    await upload({...data,version:99});
    await current.waitForFunction(()=>document.getElementById('notice')?.textContent.includes('Yedek okunamadı'));
    assert.equal(await l('#dialog[open]').count(),0);assert.equal((await guest()).config.target,88);
    data.profile.target=84;data.progress.config.target=84;
    await upload(data);await visible('#dialog[open] [data-action="confirm-import"]');
    assert.equal((await guest()).config.target,88,'The preview applied a change before confirmation');
    await action('confirm-import','#dialog').click();
    await current.waitForFunction(()=>document.querySelector('#profile-form [name="target"]')?.value==='84');
    assert.equal((await guest()).config.target,84);
    await current.reload({waitUntil:'domcontentloaded'});await visible('#profile-form');
    assert.equal(await l('#profile-form [name="target"]').inputValue(),'84');
    assert.equal((await guest()).attempts.length,2);
    await sidebar('bugun');await visible('.week-bars');
    assert.equal(await l('.week-bars>li').count(),7);await noOverflow();
    await picture('desktop-dashboard');
    return {download:true,rejectedInvalidVersion:true,confirmRequired:true,persistedAfterReload:true,retainedAttempts:2};
  });
  await step('mock-D-timing-and-blank-disclosure',async()=>{
    await sidebar('pratik');await visible('#quiz-config');
    await l('[data-action="mode"][data-mode="simulation"]').click();
    const forms=l('#quiz-config select[name="form"]');
    assert.deepEqual(await forms.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value)),['A','B','C','D']);
    await forms.selectOption('D');await l('#quiz-config button[type="submit"]').click();
    await visible('#dialog[open] [data-action="start-exam"]');
    assert.equal((await guest()).run,null);
    await action('start-exam','#dialog').click();await visible('.runner');
    const exam=(await guest()).run;
    assert.equal(exam.mode,'simulation');assert.equal(exam.form,'D');
    assert.deepEqual(exam.ids,Array.from({length:80},(_,i)=>'D'+String(i+1).padStart(2,'0')));
    assert.equal(exam.limitMinutes,180);
    assert.equal(exam.deadline-Date.parse(exam.startedAt),180*60000);
    assert.equal(await l('.question-map button').count(),80);
    assert.equal(await l('[data-action="hint"],[data-action="pause-run"],[data-action="check-answer"],.feedback').count(),0);
    const firstClock=await textOf('#run-clock');
    assert.match(firstClock,/^(?:3:00:00|2:59:\d\d)$/);
    await current.waitForFunction(initial=>document.getElementById('run-clock')?.textContent!==initial,firstClock);
    await action('flag').click();
    await current.reload({waitUntil:'domcontentloaded'});await visible('.runner');
    assert.equal((await guest()).run.deadline,exam.deadline);
    assert.equal(await action('flag').getAttribute('aria-pressed'),'true');
    await finish();
    const result=await guest(),attempts=result.attempts.filter(a=>a.mode==='simulation');
    assert.equal(result.lastRun.answered,0);assert.equal(result.lastRun.correct,0);
    assert.deepEqual(attempts.map(a=>a.questionId),exam.ids);assert.ok(attempts.every(a=>a.choice===null&&!a.correct));
    assert.equal(await l('.result-item').count(),80);
    const stats=await current.evaluate(async key=>{
      const engine=await import(new URL('./engine.js',location.href).href);
      const progress=JSON.parse(localStorage.getItem(key)).progress;
      const attempts=progress.attempts.filter(a=>a.mode==='simulation');
      const summary=engine.summarize({...progress,attempts});
      return {denominator:summary.firstTotal,blanks:summary.blankTotal,
        skillMisses:Object.values(summary.byType).filter(row=>row.recentMiss||row.observed).length};
    },storageKey);
    assert.deepEqual(stats,{denominator:80,blanks:80,skillMisses:0});
    const hidden=exam.ids[1];
    assert.equal(attempts.find(a=>a.questionId===hidden)?.viewed,false);
    assert.equal(result.exposed?.[hidden],undefined);
    const row=l('.result-item').nth(1);
    await row.locator('summary').click();await waitGuest(hidden);
    assert.equal(await row.locator('.explanation-list li').count(),5);
    assert.equal((await guest()).exposed?.[exam.ids[2]],undefined);
    await action('new-session').click();await visible('#quiz-config');
    await l('[data-action="mode"][data-mode="simulation"]').click();
    assert.match(await l('#quiz-config [name="form"] option[value="D"]').textContent(),/^Form D · 2 soru görüldü$/);
    return {form:'D',questions:80,deadlineMinutes:180,clockAdvanced:true,deadlineSurvivedReload:true,
      hints:0,...stats,seenAfterOpeningOneUnvisitedSolution:2};
  });
  await step('lessons-cards-and-progress',async()=>{
    await sidebar('dersler');await visible('.lesson-grid');
    assert.equal(await l('.lesson-card').count(),10);
    await l('.lesson-card[data-id="grammar"]').click();await visible('.lesson-body');
    assert.equal(await l('.lesson-example').count(),2);
    const transfer=l('.lesson-example').nth(1);
    assert.equal(await transfer.locator('.eyebrow').textContent(),'Şimdi sen dene');
    assert.equal(await transfer.locator('details').getAttribute('open'),null);
    await transfer.locator('summary').click();
    assert.ok(await transfer.locator('details strong').isVisible());
    await l('#lesson-note').fill('Bağlamı kontrol et.');
    await action('lesson-done').click();
    assert.ok((await guest()).lessonsRead.includes('grammar'));
    assert.equal((await guest()).lessonNotes.grammar,'Bağlamı kontrol et.');
    await sidebar('kelime');await visible('.flashcard');
    assert.equal(await l('#word-list button').count(),176);
    const card=await l('.card-meta .audio').getAttribute('data-id');
    assert.match(card,/^V\d{3}$/);
    await l('#word-draft').fill('test');await action('reveal').click();
    await visible('.word-back');assert.equal(await l('.grade').count(),4);
    await l('[data-action="grade"][data-i="2"]').click();
    const review=(await guest()).reviews[card];
    assert.equal(review.grade,2);assert.equal(review.count,1);
    assert.ok(Date.parse(review.due)>Date.parse(review.lastAt));
    await sidebar('ilerleme');await visible('.skill-list');
    assert.equal(await l('.skill-row').count(),10);
    await l('[data-action="analysis-tab"][data-k="errors"]').click();
    await visible('.history-filters');assert.ok(await l('.error-item').count()>0);
    return {lessonCount:10,transfer:true,reflection:true,gradedCards:1,skills:10};
  });
}
async function expiryFlow(){
  await step('isolated-180-minute-auto-submit',async()=>{
    // Install the clock before loading the application in a fresh context.
    // One choice should survive a simulated laptop sleep past the deadline.
    const timed=await openPage(false,true);
    await sidebar('pratik');await visible('#quiz-config');
    await l('[data-action="mode"][data-mode="simulation"]').click();
    await l('#quiz-config [name="form"]').selectOption('D');
    await l('#quiz-config button[type="submit"]').click();
    await action('start-exam','#dialog').click();await visible('.runner');
    await l('.option[data-choice="1"]').click();
    const r=(await guest()).run;
    assert.equal(r.answers[r.ids[0]].choice,1);
    await timed.clock.fastForward(179*60000);
    assert.equal((await guest()).run?.deadline,r.deadline);
    await timed.clock.fastForward(65000);
    await visible('.results-panel');
    const state=await guest();
    assert.equal(state.run,null);assert.equal(state.attempts.length,80);
    assert.equal(state.lastRun.answered,1);assert.equal(state.lastRun.form,'D');
    assert.equal(state.attempts.filter(a=>a.choice===null).length,79);
    assert.equal(state.attempts.find(a=>a.questionId===r.ids[0])?.choice,1);
    assert.ok(Date.parse(state.lastRun.endedAt)>=r.deadline);
    return {simulatedClock:true,openAtMinute179:true,automaticSubmission:true,selected:1,blanks:79};
  });
}
async function psychologyFlow(){
  const {buildBank}=await import('../yds90/engine.js');
  const data=await Promise.all(['../kaynak/assessment.json','../yds90/content/questions.json','../kaynak/enrichment_v2.json']
    .map(path=>readFile(new URL(path,import.meta.url),'utf8').then(JSON.parse)));
  const questions=new Map(buildBank(...data).map(q=>[q.id,q]));
  let study;
  const openLesson=async()=>{
    await sidebar('dersler');
    await visible('.lesson-grid, .lesson-body');
    if(await action('lesson-list').count())await action('lesson-list').click();
    await visible('.lesson-grid');
    await l('.lesson-card[data-id="grammar"]').click();await visible('.lesson-recall');
  };
  await step('retrieval-effort-and-start-plan',async()=>{
    study=await openPage(false,true);
    await l('#start-form [value="plan"]').click();
    await sidebar('bugun');await visible('.week-bars');
    await action('edit-intention').click();await visible('#intention-form');
    await l('#intention-form [name="cue"]').fill('Kahvaltıdan sonra');
    await l('#intention-form [name="response"]').fill('Üç kartı yardımsız yanıtlayacağım.');
    await l('#intention-form button[type="submit"]').click();
    assert.equal((await guest()).learning.intention.cue,'Kahvaltıdan sonra');
    await current.reload({waitUntil:'domcontentloaded'});await visible('.week-bars');
    assert.equal((await guest()).learning.intention.response,'Üç kartı yardımsız yanıtlayacağım.');
    await sidebar('kelime');await visible('.flashcard');
    const missed=await l('.card-meta .audio').getAttribute('data-id');
    assert.ok(await action('reveal').isDisabled());
    await action('word-miss').click();await visible('.word-back');
    assert.equal(await l('.grade[data-i="2"]').count(),0);
    assert.equal((await guest()).learning.pendingWords[missed].method,'miss');
    await current.reload({waitUntil:'domcontentloaded'});await visible('.word-back');
    assert.equal(await l('.grade[data-i="2"]').count(),0,'Reload must not turn a missed recall into independent credit');
    await l('[data-action="grade"][data-i="0"]').click();await visible('.flashcard');
    assert.equal((await guest()).reviews[missed].grade,0);
    assert.equal((await guest()).reviews[missed].method,'miss');
    const spoken=await l('.card-meta .audio').getAttribute('data-id');
    assert.notEqual(spoken,missed);
    await action('word-spoken').click();await visible('.word-back');
    await l('[data-action="grade"][data-i="2"]').click();
    assert.equal((await guest()).reviews[spoken].method,'spoken');
    assert.equal((await guest()).reviews[spoken].grade,2);
    const typed=await l('.card-meta .audio').getAttribute('data-id');
    await l('#word-draft').fill('Hatırladığım yanıt');await action('reveal').click();
    await l('[data-action="grade"][data-i="2"]').click();
    assert.equal((await guest()).reviews[typed].method,'typed');
    await noOverflow();await picture('retrieval-cards');
    return {startPlanPersisted:true,failedRecallCannotEarnIndependentCredit:true,pendingRevealSurvivedReload:true,
      retrievalMethods:['miss','spoken','typed']};
  });
  await step('lesson-retrieval-and-delayed-return',async()=>{
    await openLesson();
    assert.ok(await action('lesson-reveal').isDisabled());
    await action('lesson-miss').click();
    assert.equal(await l('[data-action="lesson-grade"][data-i="2"]').count(),0);
    const first=(await guest()).learning.lessons.grammar.pending;
    assert.equal(first.method,'miss');
    await current.reload({waitUntil:'domcontentloaded'});await openLesson();
    assert.equal((await guest()).learning.lessons.grammar.pending.id,first.id);
    assert.equal(await l('[data-action="lesson-grade"][data-i="2"]').count(),0);
    await l('[data-action="lesson-grade"][data-i="0"]').click();await visible('.check-due');
    assert.equal((await guest()).learning.lessons.grammar.attempts.length,1);
    await study.clock.fastForward(10*60000+1000);
    await openLesson();await action('lesson-spoken').click();
    assert.equal((await guest()).learning.lessons.grammar.pending.id,first.id,'Failed recall should revisit the same prompt');
    await l('[data-action="lesson-grade"][data-i="2"]').click();await visible('.check-due');
    await study.clock.fastForward(24*60*60000+1000);
    await sidebar('bugun');await visible('.week-bars');
    assert.ok(await l('[data-action="pick-lesson"][data-id="grammar"]').count()>0,'Due lesson must be actionable from Today');
    await l('[data-action="pick-lesson"][data-id="grammar"]').first().click();
    await visible('#lesson-check-draft');
    await l('#lesson-check-draft').fill('Kuralı yeni cümlede uyguladım.');
    await action('lesson-reveal').click();
    const second=(await guest()).learning.lessons.grammar.pending;
    assert.notEqual(second.id,first.id,'A spaced independent response should rotate to a distinct application');
    await l('[data-action="lesson-grade"][data-i="2"]').click();await visible('.check-due');
    const rows=(await guest()).learning.lessons.grammar.attempts;
    assert.equal(rows.length,3);assert.deepEqual(rows.map(r=>r.grade),[0,2,2]);
    assert.equal(new Set(rows.map(r=>r.id)).size,2);
    await noOverflow();await picture('lesson-retrieval',true);
    return {selfRatedChecks:3,distinctPrompts:2,retryDelayMinutes:10,spacedReturnHours:24,
      clockAdvanced:true,pendingRevealSurvivedReload:true,separateFromScoredAnswers:(await guest()).attempts.length===0};
  });
  await step('confidence-feedback-and-repair-note',async()=>{
    await sidebar('pratik');await visible('#quiz-config');
    await l('#quiz-config [name="type"]').selectOption('grammar');
    await l('#quiz-config [name="count"]').selectOption('5');
    await l('#quiz-config button[type="submit"]').click();await visible('.runner');
    let wrongId;
    for(let i=0;i<3;i++){
      const state=await guest(),id=state.run.ids[state.run.index],q=questions.get(id);
      assert.ok(q);
      const choice=i===2?(q.answer+1)%q.options.length:q.answer;
      await l(`.option[data-choice="${choice}"]`).click();
      await l(`[data-action="confidence"][data-n="${i+1}"]`).click();
      await action('check-answer').click();await visible('.feedback');
      assert.equal((await guest()).attempts.at(-1).confidence,i+1);
      if(i<2)await action('next').click();
      else{
        wrongId=id;
        await l('.feedback [data-error-attempt]').selectOption('Y');await visible('.feedback .repair-recipe');
        await l('.feedback [data-repair-note]').fill('Ana özneyi yan cümledeki isimden ayıracağım.');
        await l('.feedback [data-repair-note]').press('Tab');
        assert.equal((await guest()).attempts.at(-1).repairNote,'Ana özneyi yan cümledeki isimden ayıracağım.');
      }
    }
    await finish();await sidebar('ilerleme');await visible('.confidence-table');
    const totals=await current.evaluate(async()=>{
      const {confidenceSummary}=await import(new URL('./learning-psychology.js',location.href).href);
      return confidenceSummary(JSON.parse(localStorage.getItem('yds90.guest.study.v1')).progress);
    });
    assert.equal(totals.total,3);assert.equal(totals.highWrong,1);assert.equal(totals.lowCorrect,1);
    assert.deepEqual(totals.groups.map(g=>[g.total,g.correct]),[[1,1],[1,1],[1,0]]);
    await picture('confidence-calibration',true);
    await action('first-confident-errors').click();await visible('.history-filters');
    assert.equal(await l('.error-item').count(),1);
    await l('.error-item summary').click();await visible('.error-item .repair-recipe');
    assert.equal(await l('.error-item [data-repair-note]').inputValue(),'Ana özneyi yan cümledeki isimden ayıracağım.');
    await l(`.error-item [data-action="retry-one"][data-id="${wrongId}"]`).click();await visible('.runner');
    await l(`.option[data-choice="${questions.get(wrongId).answer}"]`).click();
    await l('[data-action="confidence"][data-n="3"]').click();
    await action('check-answer').click();await finish();
    await sidebar('ilerleme');await l('[data-action="analysis-tab"][data-k="overview"]').click();
    await visible('.confidence-table');
    const after=await current.evaluate(async()=>{
      const {confidenceSummary}=await import(new URL('./learning-psychology.js',location.href).href);
      return confidenceSummary(JSON.parse(localStorage.getItem('yds90.guest.study.v1')).progress);
    });
    assert.equal(after.total,3,'Correcting a repeated item must not inflate first-answer confidence accuracy');
    assert.equal(after.highWrong,1);
    await action('first-uncertain-correct').click();await visible('.history-filters');
    assert.equal(await l('.error-item').count(),1,'Only the fresh low-confidence correct answer should be selected');
    await l('.error-item summary').click();
    assert.ok((await textOf('.error-item')).includes('Doğru cevap'));
    return {independentFirstAnswers:3,confidenceGroups:3,highConfidenceErrors:1,lowConfidenceCorrect:1,
      privateRepairNotePersisted:true,repeatedCorrectionExcluded:true,lowConfidenceCorrectFeedbackAccessible:true};
  });
  await step('psychology-backup-and-offline-state',async()=>{
    await sidebar('ayarlar');await visible('.backup');
    const [download]=await Promise.all([current.waitForEvent('download'),action('export','.backup').click()]);
    const backup=JSON.parse(await readFile(await download.path(),'utf8'));await download.delete();
    assert.equal(backup.progress.learning.lessons.grammar.attempts.length,3);
    assert.ok(backup.progress.learning.intention.cue);
    assert.ok(backup.progress.attempts.some(a=>a.repairNote));
    await l('#backup-input').setInputFiles({name:'synthetic-learning-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
    await visible('#dialog[open] [data-action="confirm-import"]');await action('confirm-import','#dialog').click();
    await visible('#profile-form');
    await current.waitForFunction(()=>navigator.serviceWorker?.controller?.state==='activated',null,{timeout:40000});
    await current.waitForFunction(()=>document.getElementById('offline-panel')?.innerText.includes('Çevrimdışı kullanım için hazır'));
    await sidebar('bugun');await visible('.week-bars');
    await study.context().setOffline(true);
    try{
      await current.reload({waitUntil:'domcontentloaded'});await visible('.week-bars');
      const saved=await guest();
      assert.deepEqual(saved.learning,backup.progress.learning);
      assert.equal(saved.attempts.find(a=>a.repairNote)?.repairNote,backup.progress.attempts.find(a=>a.repairNote)?.repairNote);
      await openLesson();await visible('.check-due');await noOverflow();
    }finally{await study.context().setOffline(false);}
    return {actualDownloadedBackup:true,confirmedImport:true,offlineReloadPreservedLearning:true,privateReflectionPreserved:true};
  });
}
async function mobileFlow(){
  await step('mobile-390-onboarding-and-touch',async()=>{
    mobile=await openPage(true);
    assert.equal(await noOverflow(),390);
    assert.ok(await l('#mobile-nav').isVisible());
    await picture('mobile',true);
    await l('#start-form [value="adaptive"]').tap();await visible('.runner');
    assert.equal(await l('.question-map button').count(),5);
    assert.equal(await noOverflow(),390);
    const option=l('.option').first(),box=await option.boundingBox();
    assert.ok(box&&box.height>=44,'Touch answer target is too small');
    await picture('mobile-quiz');
    await option.tap();
    assert.equal(await option.getAttribute('aria-pressed'),'true');
    await action('check-answer').tap();await visible('.feedback');
    assert.equal(await noOverflow(),390);
    await finish();assert.equal(await noOverflow(),390);
    await l('#mobile-nav a[href="#plan"]').tap();await visible('.day-grid');
    assert.equal(await l('.day-grid button').count(),30);
    assert.equal(await noOverflow(),390);
    await l('#mobile-nav a[href="#bugun"]').tap();await visible('.week-bars');
    assert.equal(await noOverflow(),390);
    await picture('mobile-dashboard');
    return {width:390,overflowPx:0,answerTargetHeight:Math.round(box.height),
      screens:['onboarding','question','feedback','result','plan','dashboard']};
  });
  await step('mobile-learning-psychology',async()=>{
    await l('#mobile-nav [data-action="menu"]').tap();
    await l('#dialog[open] a[href="#dersler"]').tap();await visible('.lesson-grid');
    await l('.lesson-card[data-id="reading"]').tap();await visible('.lesson-recall');
    assert.equal(await noOverflow(),390);
    const recall=action('lesson-spoken'),target=await recall.boundingBox();
    assert.ok(target&&target.height>=44);
    await recall.tap();await visible('.check-answer');
    assert.equal(await noOverflow(),390);
    await l('[data-action="lesson-grade"][data-i="1"]').tap();await visible('.check-due');
    assert.equal((await guest()).learning.lessons.reading.attempts[0].grade,1);
    await picture('mobile-lesson',true);
    await l('#mobile-nav [data-action="menu"]').tap();
    await l('#dialog[open] a[href="#ilerleme"]').tap();await visible('.confidence-table');
    assert.equal(await noOverflow(),390);
    await l('#mobile-nav a[href="#kelime"]').tap();await visible('.flashcard');
    await action('word-miss').tap();await visible('.word-back');
    assert.equal(await l('[data-action="grade"]').count(),1);
    assert.equal(await noOverflow(),390);
    await l('[data-action="grade"][data-i="0"]').tap();
    return {width:390,overflowPx:0,recallTouchTargetHeight:Math.round(target.height),
      screens:['lesson-recall','model-answer','scheduled-return','confidence','word-feedback']};
  });
}
async function offlineFlow(){
  current=desktop;
  await step('verified-public-bundle',async()=>{
    await sidebar('ayarlar');await visible('#offline-panel');
    await current.waitForFunction(()=>navigator.serviceWorker?.controller?.state==='activated',null,{timeout:40000});
    await current.waitForFunction(()=>document.getElementById('offline-panel')?.innerText.includes('Çevrimdışı kullanım için hazır'));
    const namespace=cacheNamespace(new URL('./sw.js',base).href);
    const cache=await current.evaluate(async prefix=>{
      const registration=await navigator.serviceWorker.ready;
      const names=(await caches.keys()).filter(n=>n.startsWith(prefix));
      const worker=navigator.serviceWorker.controller;
      const result=await new Promise((resolve,reject)=>{
        const channel=new MessageChannel();
        const timer=setTimeout(()=>reject(new Error('Offline status timeout')),12000);
        channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data);};
        worker.postMessage({type:'YDS_OFFLINE_STATUS'},[channel.port2]);
      });
      const entries=names.length===1?await (await caches.open(names[0])).keys():[];
      return {names,urls:entries.map(r=>r.url).sort(),revision:result.revision,ready:result.ready,
        active:registration.active?.state,scope:registration.scope};
    },namespace);
    assert.deepEqual(cache.names,[namespace+ASSET_REVISION]);
    assert.equal(cache.scope,base.href);assert.equal(cache.active,'activated');
    assert.equal(cache.revision,ASSET_REVISION);assert.equal(cache.ready,true);
    assert.equal(cache.urls.length,PUBLIC_ASSETS.length);
    assert.deepEqual(cache.urls,PUBLIC_ASSETS.map(p=>new URL(p,base).href).sort());
    return {ready:true,revision:cache.revision,publicAssets:cache.urls.length};
  });
  await step('offline-directory-and-index-reloads',async()=>{
    const context=desktop.context();
    const before=await guest(),paths=[];
    await sidebar('bugun');await visible('.week-bars');
    await context.setOffline(true);
    try{
      await current.waitForFunction(()=>!navigator.onLine);
      for(const target of [base,new URL('./index.html',base)]){
        if(new URL(current.url()).pathname!==target.pathname){
          await current.goto(target.href,{waitUntil:'domcontentloaded',timeout:15000});
        }
        const response=await current.reload({waitUntil:'domcontentloaded',timeout:15000});
        assert.ok(response?.ok(),'Offline navigation did not return a document');
        assert.ok(response.fromServiceWorker(),'Offline document was not served by the service worker');
        assert.equal(new URL(current.url()).pathname,target.pathname);
        await visible('.week-bars');
        assert.equal(await current.evaluate(()=>navigator.onLine),false);
        const after=await guest();
        assert.equal(after.attempts.length,before.attempts.length);
        assert.equal(after.config.target,84);
        assert.ok(after.lessonsRead.includes('grammar'));
        assert.ok(Object.keys(after.reviews).some(k=>/^V\d{3}$/.test(k)));
        await sidebar('pratik');await visible('#quiz-config');
        assert.equal(await l('.practice-layout .panel:first-child .eyebrow').textContent(),'717 özgün soru · 4 deneme');
        paths.push(target.pathname.endsWith('index.html')?'index.html':'directory');
      }
      await picture('offline');
    }finally{await context.setOffline(false);}
    return {paths,fromServiceWorker:true,preservedAttempts:before.attempts.length,online:false};
  });
}

try{
  browser=await chromium.launch({headless:true,timeout:30000,
    ...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}:{})});
  report.chromium=browser.version();
  await desktopFlow();
  await psychologyFlow();
  await mobileFlow();
  await offlineFlow();
  await expiryFlow();
  stepName='page-health';
  assert.equal(report.errors.length,0,'Unexpected page errors or native dialogs');
  report.ok=true;
}catch(error){
  // Omit Playwright call logs and DOM excerpts, which can contain input values.
  report.failure={step:stepName,kind:error.name,detail:String(error.message||'Unknown failure').split('\n')[0].slice(0,240)};
  console.error('YDS90_FAILURE '+JSON.stringify(report.failure));
  if(current&&!current.isClosed())await picture('failure',true).catch(()=>{});
  process.exitCode=1;
}finally{
  report.finishedAt=new Date().toISOString();
  await writeFile(join(output,'report.json'),JSON.stringify(report,null,2)+'\n');
  await browser?.close();
  console.log('YDS90_RESULT '+JSON.stringify({ok:report.ok,steps:report.steps.length,errors:report.errors.length,revision:ASSET_REVISION}));
}
