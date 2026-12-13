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
