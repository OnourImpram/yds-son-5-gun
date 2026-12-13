// Controller and markup integration tests. The DOM, browser APIs and account
// transport are doubles. All view functions, session rules and content are real.
import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import * as engine from '../engine.js';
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
  const sandbox={...bindings,engine,icon,studyMark,api:account,localStorage,window,location,document,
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
