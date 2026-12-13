// Controller and markup integration tests. The DOM, browser APIs and account
// transport are doubles. All view functions, session rules and content are real.
import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import * as engine from '../engine.js';
import * as learning from '../learning-psychology.js';
import * as sessions from '../study-session.js';
import {icon,studyMark} from '../icons.js';

const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const source = read('app.js').replace(/^import\s[^;]+;\s*/gm,'').replace(/\binit\(\);\s*$/,'');
const files = new Map(['../kaynak/assessment.json','../kaynak/enrichment_v2.json',
  './content/questions.json','./content/lessons.json','../kaynak/vocabulary.json']
  .map(path=>[path,JSON.parse(read(path))]));
const key = 'yds90.guest.study.v1';
function deferred(){
  let resolve,reject;
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
  return {promise,resolve,reject};
}
const member = {id:'sample-member',email:'sample@example.invalid',isAdmin:false,recovery:false};
const sample = label=>({format:'yds90-backup',version:1,profile:{displayName:label},
  progress:engine.createProgress({startDate:'2026-09-14',dailyMinutes:60,target:85})});
const file = data=>({size:4096,text:async()=>JSON.stringify(data)});

async function setup({api={},guest}={}){
  const handlers={},nodes={},storage=new Map(),actions=[];
  if(guest!==undefined)storage.set(key,guest);
  const localStorage={
    getItem:k=>storage.get(k)??null,
    setItem(k,value){storage.set(k,value);actions.push(k);}
  };
  const node=id=>({id,innerHTML:'',textContent:'',classList:{add(){},remove(){},toggle(){}},
    open:false,showModal(){this.open=true;},close(){this.open=false;},
    replaceChildren(){this.innerHTML='';},addEventListener(){},focus(){},
    querySelector(){return null;},querySelectorAll(){return [];}});
  const document={
    getElementById(id){return nodes[id]??(nodes[id]=node(id));},
    querySelector(){return null;},addEventListener(e,fn){handlers[e]=fn;},hidden:false
  };
  const window={addEventListener(e,fn){handlers[e]=fn;},scrollTo(){}};
  const location={hash:'#bugun',reload(){actions.push('reload');}};
  const account={
    getSession:async()=>null,loadProfile:async()=>({revision:4,data:{displayName:'Test member'}}),
    loadProgress:async()=>({revision:9,data:sample('unused').progress}),...api
  };
  const bindings={...sessions,remainingTime:sessions.clockValue,quizModes:sessions.modes};
  delete bindings.clockValue;
  const sandbox={...bindings,engine,learning,icon,studyMark,api:account,localStorage,window,location,document,
    structuredClone,TextEncoder,EXAM_CALENDAR:{date:'2027-01-03',source:'https://example.invalid'},
    fetch:async path=>({ok:files.has(path),json:async()=>files.get(path)}),
    setInterval(){},setTimeout(){},clearTimeout(){},
    FormData:class {constructor(f){this.f=f;}get(k){return this.f[k]??null;}},
    getOfflineState:()=>({online:true,supported:true,ready:true}),requestOfflineUpdate:async()=>false
  };
  // Keep controller internals private in production. Expose a narrow test driver
  // only in this isolated VM, after replacing the browser's ESM imports above.
  const ui=runInNewContext('"use strict";\n'+source+`
    ({
      init,routeChange,beginQuiz,confirmExam,startStudy,clicked,readBackup,restoreBackup,
      scheduleSave,openAccount,rebind,readGuest,signOut,unsaved,isDone,
      get state(){return state;},get bank(){return bank;},get profile(){return profile;},
      get ready(){return ready;},get progressRev(){return progressRev;},get profileRev(){return profileRev;},
      get blocked(){return cloudBlocked;},get pending(){return pendingWrites;},
      get pendingImport(){return pendingImport;},get corrupt(){return guestCorrupt;},
      get conflict(){return guestConflict;},get serial(){return serial;},
      get identity(){return identity;},get restoreBusy(){return restoreBusy;},
      get available(){return available();},get loadFailed(){return accountLoadFailure;},
      set day(value){dayPicked=value;},set authMode(value){authMode=value;},
      set lesson(value){lessonPicked=value;},set analytics(value){analyticsTab=value;},
      set quiz(value){quizSetup=value;}
    })
  `,sandbox,{filename:'yds90/app.js'});
  await ui.init();
  assert.ok(ui.ready,'the UI loaded the real corpus');
  const views=[];
  function page(name){
    location.hash='#'+name;ui.routeChange();
    const html=nodes.main.innerHTML;
    assert.ok(html.length>100,name);
    assert.equal(/undefined|\[object Object\]|NaN/.test(html),false,name+' contains an unresolved value');
    views.push(name);return html;
  }
  async function hit(action,data={}){
    const before=location.hash;
    await ui.clicked({target:{closest(){return {dataset:{action,...data},disabled:false};}}});
    if(before!==location.hash){
      location.hash='#'+location.hash.replace(/^#/,'');ui.routeChange();
    }
  }
  return {ui,views,page,hit,handlers,nodes,storage,actions,location,account};
}

test('Real corpus renders all routes, all ten lessons, four forms and 326 scored attempts',async()=>{
  const {ui,views,page,hit}=await setup();
  assert.equal(ui.bank.length,717);
  assert.match(page('bugun'),/start-form/);
  const routes=['bugun','plan','pratik','kelime','dersler','ilerleme','ayarlar','hesap','yonetim'];
  for(const k of routes)page(k);
  for(const mode of ['login','register','recovery','forgot']){ui.authMode=mode;page('hesap');}
  ui.authMode='login';ui.startStudy({dailyMinutes:'45',target:'90'},'plan');
  for(const k of routes)page(k);
  for(const day of [1,24,45,64,80,90]){ui.day=day;page('plan');}
  for(const type of Object.keys(engine.TYPES)){
    ui.lesson=type;assert.match(page('dersler'),/Şimdi sen dene/);
  }
  for(const mode of ['adaptive','endurance','diagnostic','simulation']){
    ui.quiz=mode;page('pratik');
  }
  assert.deepEqual(engine.simulationForms(ui.bank),['A','B','C','D']);
  for(const mode of ['adaptive','endurance','diagnostic']){
    ui.beginQuiz(mode,{count:5,duration:5});page('pratik');
    await hit('choice',{choice:'0'});await hit('flag');await hit('next');await hit('hint');
    await hit('choice',{choice:'1'});await hit('check-answer');await hit('pause-run');
    assert.match(page('pratik'),/Oturum duraklatıldı/);
    await hit('resume-run');await hit('finish-prompt');await hit('finish');
    assert.equal(ui.state.lastRun.answered,2);page('pratik');
  }
  for(const form of engine.simulationForms(ui.bank)){
    ui.confirmExam(form);await hit('start-exam');page('pratik');
    assert.equal(ui.state.run.mode,'simulation');assert.equal(ui.state.run.form,form);
    await hit('choice',{choice:'1'});await hit('jump',{i:'16'});page('pratik');
    await hit('finish');assert.equal(ui.state.lastRun.answered,1);page('pratik');
  }
  for(const tab of ['overview','history','errors']){ui.analytics=tab;page('ilerleme');}
  page('bugun');assert.equal(ui.state.attempts.length,326);assert.equal(views.length,68);
  const context={defaults:ui.state.config,bank:ui.bank,questions:new Map(ui.bank.map(q=>[q.id,q]))};
  const restored=sessions.parseBackup({...sample('Ada'),progress:ui.state},context);
  assert.equal(restored.progress.attempts.length,326);
});

test('Hints and blank disclosures count as exposure without credit for a fresh solution',async()=>{
  const {ui,page,hit,handlers}=await setup();
  ui.beginQuiz('adaptive',{count:3});page('pratik');
  const [hinted,skipped,untouched]=ui.state.run.ids;
  await hit('hint');await hit('finish');
  assert.equal(ui.state.attempts.length,0);
  assert.equal(ui.state.exposed[hinted],ui.state.lastRun.endedAt);
  assert.equal(ui.state.exposed[skipped],undefined);
  const disclose=(dataset,open=true)=>handlers.toggle({target:{open,isConnected:true,dataset}});
  disclose({solution:skipped},false);
  assert.equal(ui.state.exposed[skipped],undefined);
  disclose({solution:skipped});
  assert.ok(Date.parse(ui.state.exposed[skipped]));
  assert.equal(ui.state.exposed[untouched],undefined);
  await hit('retry-missed');await hit('choice',{choice:'0'});await hit('finish');
  assert.equal(engine.summarize(ui.state,ui.bank).firstTotal,0);

  ui.confirmExam('D');await hit('start-exam');page('pratik');
  const [,resultBlank,historyBlank]=ui.state.run.ids;
  await hit('finish');
  const seen=()=>engine.buildSimulation(ui.bank,ui.state,{form:'D'}).seenCount;
  assert.equal(ui.state.lastRun.answers[resultBlank].submitted,true);
  assert.equal(seen(),1);
  disclose({solution:resultBlank});assert.equal(seen(),2);
  disclose({solution:resultBlank});assert.equal(seen(),2);
  ui.analytics='history';assert.match(page('ilerleme'),/data-history-solution/);
  disclose({historySolution:historyBlank});assert.equal(seen(),3);
  assert.equal(ui.state.attempts.filter(a=>a.mode==='simulation').length,80);
});

const input=(handlers,id,value)=>handlers.input({target:{id,value}});
function enter(handlers,id,ctrlKey=false){
  let consumed=false;
  handlers.keydown({target:{id},key:'Enter',ctrlKey,preventDefault(){consumed=true;}});
  assert.ok(consumed);
}
const firstWord=html=>html.match(/class="audio" data-action="word-audio" data-id="(V\d{3})"/)?.[1];
const occurrences=(html,needle)=>html.split(needle).length-1;

test('Word attempts require text or an explicit declaration, including Enter and reverse cards',async()=>{
  const {ui,page,hit,handlers,nodes,storage}=await setup();
  const id=firstWord(page('kelime'));
  assert.ok(id);
  await hit('grade',{i:'2'});await hit('reveal');
  input(handlers,'word-draft','  ');enter(handlers,'word-draft');
  assert.doesNotMatch(nodes.main.innerHTML,/class="word-back"/);
  assert.equal(ui.state.learning?.pendingWords?.[id],undefined);
  assert.equal(ui.state.reviews[id],undefined);
  await hit('direction');
  assert.doesNotMatch(nodes.main.innerHTML,/data-action="word-audio"|id="word-list"/);
  input(handlers,'word-draft','draft <not-saved>');
  assert.equal(nodes['word-typed'].disabled,false);
  await hit('word-spoken');assert.equal(ui.state.learning?.pendingWords?.[id],undefined);
  enter(handlers,'word-draft');
  assert.match(nodes.main.innerHTML,/draft &lt;not-saved&gt;/);
  assert.doesNotMatch(storage.get(key),/not-saved/);
  assert.equal(ui.state.learning.pendingWords[id].direction,'tr-en');
  assert.equal(ui.state.learning.pendingWords[id].method,'typed');
  await hit('grade',{i:'2'});await hit('grade',{i:'3'});
  assert.equal(ui.state.reviews[id].count,1);
  assert.equal(ui.state.reviews[id].grade,2);
  assert.equal(ui.state.reviews[id].direction,'tr-en');
  assert.equal(ui.state.learning.pendingWords[id],undefined);
  await hit('word-spoken');
  const next=Object.keys(ui.state.learning.pendingWords)[0];
  assert.notEqual(next,id);
  await hit('grade',{i:'3'});
  assert.equal(ui.state.reviews[next].method,'spoken');
  assert.equal(ui.state.reviews[next].grade,3);
  assert.equal(ui.state.attempts.length,0);
});

test('A missed comparison resumes even for a manually selected non-first card, without credit after a filter change or reload',async()=>{
  const {ui,page,hit,nodes,storage}=await setup();
  const id='V050';
  assert.notEqual(firstWord(page('kelime')),id);
  await hit('pick-word',{id});await hit('word-miss');
  assert.equal(ui.state.learning.pendingWords[id].method,'miss');
  assert.equal(occurrences(nodes.main.innerHTML,'data-action="grade"'),1);
  await hit('grade',{i:'2'});await hit('direction');await hit('word-spoken');
  assert.equal(ui.state.reviews[id],undefined);
  await hit('word-filter',{k:'new'});
  assert.equal(firstWord(nodes.main.innerHTML),id);
  assert.equal(ui.state.learning.pendingWords[id].method,'miss');
  const resumed=await setup({guest:storage.get(key)});
  const html=resumed.page('kelime');
  assert.equal(firstWord(html),id);
  assert.match(html,/class="word-back"/);
  assert.doesNotMatch(html,/data-action="grade"[^>]+data-i="2"/);
  await resumed.hit('grade',{i:'0'});
  const row=resumed.ui.state.reviews[id];
  assert.equal(row.grade,0);assert.equal(row.method,'miss');
  assert.equal(Date.parse(row.due)-Date.parse(row.lastAt),600000);
  assert.equal(resumed.ui.state.learning.pendingWords[id],undefined);
});

test('Reading stays distinct from self-ratings. An unfinished check resumes, repeats at its due time, then rotates',async()=>{
  const {ui,page,hit,handlers,nodes,storage}=await setup();
  const type='grammar',checks=files.get('./content/lessons.json')[type].transferChecks;
  page('dersler');await hit('pick-lesson',{id:type});
  assert.ok(nodes.main.innerHTML.includes(checks[0].prompt));
  assert.ok(!nodes.main.innerHTML.includes(checks[0].answer));
  await hit('lesson-done');
  assert.ok(ui.state.lessonsRead.includes(type));
  await hit('lesson-reveal');await hit('lesson-grade',{i:'2'});
  input(handlers,'lesson-check-draft','   ');enter(handlers,'lesson-check-draft',true);
  assert.equal(ui.state.learning?.lessons?.[type],undefined);
  await hit('lesson-miss');
  assert.equal(ui.state.learning.lessons[type].pending.method,'miss');
  assert.ok(nodes.main.innerHTML.includes(checks[0].answer));
  assert.equal(occurrences(nodes.main.innerHTML,'data-action="lesson-grade"'),1);
  const after=await setup({guest:storage.get(key)});
  assert.match(after.page('bugun'),/Ders yanıtını değerlendir/);
  await after.hit('pick-lesson',{id:type});
  assert.equal(after.ui.state.learning.lessons[type].attempts.length,0);
  await after.hit('lesson-grade',{i:'2'});
  assert.equal(after.ui.state.learning.lessons[type].attempts.length,0);
  await after.hit('lesson-grade',{i:'0'});
  assert.match(after.nodes.main.innerHTML,/class="lesson-recall check-due"/);
  assert.ok(!after.nodes.main.innerHTML.includes(checks[0].prompt));
  await after.hit('lesson-spoken');await after.hit('lesson-grade',{i:'2'});
  assert.equal(after.ui.state.learning.lessons[type].attempts.length,1);
  // Keep the original delay semantics without sleeping or replacing the engine clock.
  const rows=()=>after.ui.state.learning.lessons[type].attempts;
  rows()[0].at=new Date(Date.now()-2*86400000).toISOString();
  assert.match(after.page('bugun'),/ders alıştırması hazır/);
  await after.hit('lesson-list');
  assert.match(after.nodes.main.innerHTML,/Alıştırma zamanı geldi/);
  await after.hit('pick-lesson',{id:type});
  assert.match(after.nodes.main.innerHTML,/Aynı örneği yeniden dene/);
  await after.hit('lesson-spoken');await after.hit('lesson-grade',{i:'2'});
  assert.equal(rows()[1].id,checks[0].id);
  rows()[1].at=new Date(Date.now()-25*3600000).toISOString();
  const next=after.page('dersler');
  assert.match(next,/Yeni örnek/);assert.ok(next.includes(checks[1].prompt));
  assert.ok(!next.includes(checks[1].answer));
  input(after.handlers,'lesson-check-draft','<secret-response>');enter(after.handlers,'lesson-check-draft',true);
  assert.match(after.nodes.main.innerHTML,/&lt;secret-response&gt;/);
  await after.hit('lesson-grade',{i:'2'});
  assert.equal(rows()[2].id,checks[1].id);
  assert.equal(rows()[2].method,'typed');
  assert.doesNotMatch(after.storage.get(key),/secret-response/);
  assert.equal(after.ui.state.attempts.length,0);
  assert.equal(Object.keys(after.ui.state.reviews).length,0);
});

test('Lesson checks alone do not mark readings. The active mock hides solutions and ignores stale lesson actions',async()=>{
  const {ui,page,hit,nodes}=await setup();
  page('dersler');await hit('pick-lesson',{id:'reading'});
  await hit('lesson-spoken');
  ui.beginQuiz('simulation',{form:'B'});
  const html=page('dersler');
  assert.match(html,/Denemeye dön/);
  assert.doesNotMatch(html,/lesson-example|lesson-check-draft|check-answer|lesson-grade/);
  await hit('lesson-grade',{i:'2'});await hit('lesson-done');
  assert.equal(ui.state.learning.lessons.reading.attempts.length,0);
  assert.equal(ui.state.lessonsRead?.length||0,0);
  assert.equal(ui.state.attempts.length,0);
  page('pratik');await hit('finish');
  page('dersler');await hit('lesson-grade',{i:'2'});
  assert.match(nodes.main.innerHTML,/check-due/);
  assert.equal(ui.state.learning.lessons.reading.attempts.length,1);
  assert.equal(ui.state.lessonsRead?.length||0,0);
  assert.equal(ui.state.attempts.length,80);
});

test('Confidence groups lead to exact first-answer rows and release the filter without counting hinted answers or repeats',async()=>{
  const {ui,page,hit,nodes,handlers}=await setup();
  ui.beginQuiz('adaptive',{count:4});page('pratik');
  const ids=[...ui.state.run.ids],questions=ids.map(id=>ui.bank.find(q=>q.id===id));
  for(let i=0;i<4;i++){
    if(i===3)await hit('hint');
    const q=questions[i];
    await hit('choice',{choice:String(i<2?q.answer:(q.answer+1)%5)});
    await hit('confidence',{n:String(Math.min(3,i+1))});
    await hit('check-answer');
    if(i<3)await hit('next');
  }
  await hit('finish');
  ui.beginQuiz('review',{ids:[ids[2],ids[0]]});page('pratik');
  await hit('choice',{choice:String((questions[2].answer+1)%5)});
  await hit('confidence',{n:'3'});await hit('check-answer');await hit('next');
  await hit('choice',{choice:String(questions[0].answer)});
  await hit('confidence',{n:'1'});await hit('finish');
  const html=page('ilerleme');
  assert.match(html,/class="confidence-table"/);
  assert.equal(occurrences(html,'<td>1 / 1</td><td>%100</td>'),2);
  assert.equal(occurrences(html,'<td>0 / 1</td><td>%0</td>'),1);
  await hit('first-confident-errors');
  assert.equal(occurrences(nodes.main.innerHTML,'class="error-item"'),1);
  assert.ok(nodes.main.innerHTML.includes(ui.state.attempts[2].id));
  assert.ok(!nodes.main.innerHTML.includes(ui.state.attempts[4].id));
  await hit('clear-confidence-filter');
  assert.equal(occurrences(nodes.main.innerHTML,'class="error-item"'),3);
  await hit('analysis-tab',{k:'overview'});await hit('first-uncertain-correct');
  assert.match(nodes.main.innerHTML,/Yanıt geçmişi · 1/);
  assert.match(nodes.main.innerHTML,/güveninin düşük olduğu/);
  assert.equal(occurrences(nodes.main.innerHTML,'class="error-item"'),1);
  assert.ok(nodes.main.innerHTML.includes(`data-action="retry-one" data-id="${ids[0]}"`));
  handlers.change({target:{id:'history-window',value:'all',matches:()=>false}});
  assert.doesNotMatch(nodes.main.innerHTML,/class="history-group"/);
  assert.match(nodes.main.innerHTML,/Yanıt geçmişi · 6/);
});

test('Only an explicit cause supplies a repair action. Notes follow one wrong attempt and can be edited or removed',async()=>{
  const {ui,page,hit,handlers,nodes,storage}=await setup();
  ui.beginQuiz('adaptive',{count:2});page('pratik');
  const q=ui.bank.find(q=>q.id===ui.state.run.ids[0]);
  await hit('choice',{choice:String((q.answer+1)%5)});await hit('check-answer');
  const id=ui.state.attempts[0].id;
  assert.match(nodes.main.innerHTML,/Hangi kanıt kararımı değiştirdi/);
  assert.match(nodes.main.innerHTML,/class="repair-recipe" aria-live="polite"><\/div>/);
  const recipe={innerHTML:''};
  const report=value=>handlers.change({target:{value,dataset:{errorAttempt:id,question:q.id},
    matches:s=>s==='[data-error-attempt]',closest:()=>({querySelector:()=>recipe})}});
  report('Y');
  assert.equal(ui.state.attempts[0].reportedError,'Y');
  assert.ok(recipe.innerHTML.includes(learning.repairRecipe('Y').action));
  const note=value=>({value,dataset:{repairNote:id,question:q.id},matches:()=>false});
  handlers.input({target:note(' <ana özne> ')});
  handlers.pagehide();
  assert.equal(JSON.parse(storage.get(key)).progress.attempts[0].repairNote,'<ana özne>');
  assert.match(page('pratik'),/&lt;ana özne&gt;/);
  await hit('finish');
  assert.ok(nodes.main.innerHTML.includes(learning.repairRecipe('Y').check));
  page('ilerleme');await hit('analysis-tab',{k:'errors'});
  assert.ok(nodes.main.innerHTML.includes(learning.repairRecipe('Y').action));
  assert.match(nodes.main.innerHTML,/&lt;ana özne&gt;/);
  report('K');assert.ok(recipe.innerHTML.includes(learning.repairRecipe('K').check));
  report('');assert.equal(recipe.innerHTML,'');
  handlers.change({target:note('')});
  assert.equal(ui.state.attempts[0].repairNote,undefined);
  assert.equal(ui.state.attempts[0].reportedError,null);
});

test('The optional cue and first step survive reloads and are cleared on request or account switch',async()=>{
  const {ui,hit,page,nodes,handlers,storage}=await setup();
  ui.startStudy({dailyMinutes:'35',target:'86'},'plan');
  page('bugun');await hit('edit-intention');
  assert.match(nodes.overlay.innerHTML,/id="intention-form"/);
  const submit=(cue,response)=>handlers.submit({target:{id:'intention-form',cue,response},preventDefault(){}});
  submit('  ','Bir kart açacağım');
  assert.equal(ui.state.learning?.intention??null,null);
  submit('Kahveden sonra','<ilk adım>');
  assert.equal(ui.state.learning.intention.cue,'Kahveden sonra');
  assert.match(page('bugun'),/&lt;ilk adım&gt;/);
  const reopened=await setup({guest:storage.get(key)});
  assert.match(reopened.page('ayarlar'),/Kahveden sonra/);
  await reopened.hit('edit-intention');await reopened.hit('clear-intention');
  assert.equal(reopened.ui.state.learning.intention,null);
  assert.doesNotMatch(reopened.page('bugun'),/Kahveden sonra/);
  await ui.openAccount({...member});
  assert.doesNotMatch(page('bugun'),/Kahveden sonra/);
  assert.equal(ui.state.learning.intention,null);
});

test('A damaged device snapshot cannot be silently replaced and a competing tab wins over stale writes',async()=>{
  const broken='{"profile":{"displayName":';
  const {ui,page,storage,handlers}=await setup({guest:broken});
  assert.equal(ui.corrupt,true);
  assert.equal(await ui.scheduleSave(),false);
  assert.equal(storage.get(key),broken);
  page('ayarlar');await ui.readBackup(file(sample('Recovered')));
  assert.ok(ui.pendingImport);
  await ui.restoreBackup();
  assert.equal(ui.corrupt,false);
  assert.equal(JSON.parse(storage.get(key)).profile.displayName,'Recovered');
  const other=JSON.stringify({profile:{displayName:'Elsewhere'},progress:sample('Other').progress});
  storage.set(key,other);
  handlers.storage({key,newValue:other});
  assert.equal(ui.conflict,true);
  ui.profile.displayName='My changes';
  assert.equal(await ui.scheduleSave('account'),false);
  assert.equal(ui.unsaved(),true);
  assert.equal(storage.get(key),other);
  assert.equal(ui.profile.displayName,'My changes');
});

test('An older file read cannot replace a newer selection or survive an account change',async()=>{
  const {ui,page}=await setup();
  page('ayarlar');
  const late=deferred(),first=ui.readBackup({size:90,text:()=>late.promise});
  await ui.readBackup(file(sample('New file')));
  late.resolve(JSON.stringify(sample('Stale file')));await first;
  assert.equal(ui.pendingImport.profile.displayName,'New file');
  const invalid=sample('Damaged');invalid.progress.reviews={V001:{due:'invalid'}};
  await ui.readBackup(file(invalid));assert.equal(ui.pendingImport,null);
  const switched=deferred(),pending=ui.readBackup({size:90,text:()=>switched.promise});
  await ui.openAccount({...member});
  switched.resolve(JSON.stringify(sample('Other account')));await pending;
  assert.equal(ui.pendingImport,null);
  assert.equal(ui.profile.displayName,'Test member');
});

async function until(check){
  for(let i=0;i<25;i++){
    if(check())return;
    await Promise.resolve();
  }
  assert.fail('expected asynchronous operation to start');
}

test('Cloud edits coalesce before sending, serialize revisions and never touch guest storage',async()=>{
  const writes=[],first=deferred();
  const {ui,actions,storage,handlers}=await setup({api:{
    getSession:async()=>({...member}),
    saveProgress:(state,revision)=>{writes.push({state,revision});return first.promise;},
    saveAccount:async(profile,state,pr,sr)=>{
      writes.push({profile,state,pr,sr});
      return {profile:{revision:pr+1},progress:{revision:sr+1}};
    }
  }});
  assert.equal(ui.unsaved(),false);
  ui.state.notes={1:'first'};const initial=ui.scheduleSave();
  ui.state.notes[1]='coalesced';ui.scheduleSave();
  await until(()=>writes.length===1);
  assert.equal(writes[0].state.notes[1],'coalesced');assert.equal(writes[0].revision,9);
  ui.state.notes[1]='next';ui.scheduleSave();
  ui.profile.displayName='Edited';const second=ui.scheduleSave('account');
  assert.equal(writes.length,1);assert.equal(ui.pending,2);
  let prompts=0;const unload={preventDefault(){prompts++;}};
  handlers.beforeunload(unload);assert.equal(prompts,1);
  first.resolve({revision:10});await initial;await second;
  assert.equal(writes.length,2);assert.equal(writes[0].state.notes[1],'coalesced');
  assert.equal(writes[1].state.notes[1],'next');assert.equal(writes[1].profile.displayName,'Edited');
  assert.equal(writes[1].pr,4);assert.equal(writes[1].sr,10);
  assert.equal(ui.progressRev,11);assert.equal(ui.profileRev,5);
  assert.equal(ui.pending,0);assert.equal(ui.unsaved(),false);
  handlers.beforeunload(unload);assert.equal(prompts,1);
  assert.equal(actions.length,0);assert.equal(storage.has(key),false);
});

test('Confirming a cloud restore waits for one atomic save and leaves the previous document on rejection',async()=>{
  for(const accepted of [true,false]){
    const result=deferred(),writes=[];
    const {ui,page,actions,hit}=await setup({api:{
      getSession:async()=>({...member}),
      saveAccount:(profile,progress,pr,sr)=>{
        writes.push({profile,progress,pr,sr});return result.promise;
      }
    }});
    page('ayarlar');const original=ui.state;
    await ui.readBackup(file(sample('Restored member')));
    const restore=hit('confirm-import');
    await until(()=>writes.length===1);
    assert.equal(ui.restoreBusy,true);assert.equal(ui.profile.displayName,'Test member');
    assert.equal(writes[0].pr,4);assert.equal(writes[0].sr,9);assert.equal(ui.state,original);
    if(accepted)result.resolve({profile:{revision:5},progress:{revision:10}});
    else result.reject(Object.assign(new Error('Conflict'),{code:'CONFLICT'}));
    await restore;
    assert.equal(ui.restoreBusy,false);
    if(accepted){
      assert.notEqual(ui.state,original);assert.equal(ui.profile.displayName,'Restored member');
      assert.equal(ui.progressRev,10);assert.equal(ui.profileRev,5);
    }else{
      assert.equal(ui.state,original);assert.equal(ui.profile.displayName,'Test member');
      assert.equal(ui.blocked,true);assert.equal(ui.progressRev,9);
      await hit('retry-save');assert.equal(writes.length,1);
    }
    assert.equal(actions.length,0);
  }
});

test('Cross-tab logout removes private markup before a delayed write completes',async()=>{
  const result=deferred();
  let sent=false;
  const {ui,page,nodes,actions,storage,handlers}=await setup({api:{
    getSession:async()=>({...member}),saveProgress:()=>{sent=true;return result.promise;}
  }});
  assert.match(page('hesap'),/Test member/);
  const saving=ui.scheduleSave();await until(()=>sent);
  handlers['yds-account-changed']();
  assert.equal(nodes.main.innerHTML,'');assert.equal(nodes.sidebar.innerHTML,'');
  assert.equal(nodes.topbar.innerHTML,'');assert.equal(nodes.overlay.innerHTML,'');
  result.resolve({revision:10});await saving;
  assert.equal(ui.identity,null);assert.equal(ui.profile.displayName,undefined);
  assert.equal(ui.progressRev,0);assert.equal(ui.pending,0);
  assert.equal(storage.has(key),false);assert.deepEqual(actions,['reload']);
});
