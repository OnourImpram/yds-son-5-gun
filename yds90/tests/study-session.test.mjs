import test from 'node:test';
import assert from 'node:assert/strict';
import {answerFor, blankAnswer, timerText, restoreRun, finalizeRun, runCounts,
  nextInRun, captureRun, clockValue, normalizeStudy, parseBackup} from '../study-session.js';

const now=Date.parse('2026-08-16T16:00:00.000Z'), minute=60000;
const iso = ms=>new Date(ms).toISOString();
const item = (id,form=null,source='practice')=>({id,form,source,type:'grammar',options:['a','b','c','d','e'],answer:1});
const mock = Array.from({length:80},(_,n)=>item('C'+String(n+1).padStart(2,'0'),'C'));
const bank = [item('P001'),item('P002'),item('P003'),item('DIA1',null,'diagnostic'),...mock];
const questions = new Map(bank.map(q=>[q.id,q]));
const defaults = {startDate:'2026-08-16',dailyMinutes:45,target:90,examDate:''};
const context = {bank,questions,defaults};
function run(mode='adaptive') {
  const exam=mode==='simulation';
  return {mode,ids:(exam?mock:bank.slice(0,3)).map(q=>q.id),index:0,startedAt:iso(now),paused:false,viewed:{},
    form:exam?'C':'',limitMinutes:exam?180:mode==='endurance'?10:0,activeMs:0,deadline:exam?now+180*minute:null,answers:{}};
}

test('Timed practice caps elapsed time at expiry, ignores pauses and excludes time reading feedback',()=>{
  const r=run('endurance'), first=answerFor(r,'P001');
  assert.deepEqual(first,blankAnswer());
  captureRun(r,now,now+2*minute);
  assert.equal(first.ms,2*minute);
  r.paused=true;
  captureRun(r,now+2*minute,now+9*minute);
  assert.equal(clockValue(r,now+2*minute,now+9*minute),8*minute);
  r.paused=false;
  first.submitted=true;
  captureRun(r,now+9*minute,now+10*minute);
  assert.equal(first.ms,2*minute);
  r.index=1;
  captureRun(r,now+10*minute,now+31*minute);
  assert.equal(answerFor(r,'P002').ms,7*minute);
  assert.equal(r.activeMs,10*minute);
  assert.equal(clockValue(r),0);
  assert.equal(timerText(1,true),'0:01');
  assert.equal(timerText(3599999,true),'1:00:00');
  assert.equal(timerText(-4000),'0:00');
});

test('A restored mock cannot pause or extend its three-hour deadline',()=>{
  const source={...run('simulation'),deadline:now+360*minute,paused:true,limitMinutes:999};
  const r=restoreRun(source,questions);
  assert.equal(r.paused,false);
  assert.equal(r.limitMinutes,180);
  assert.equal(r.deadline,now+180*minute);
  assert.equal(clockValue(r,0,now+170*minute),10*minute);
  assert.equal(clockValue(r,0,now+190*minute),0);
  captureRun(r,now+178*minute,now+185*minute);
  assert.equal(r.activeMs,2*minute);
});

test('Practice finalization records pending choices once, including on timeout, and leaves skips unscored',()=>{
  const r=run('endurance'), calls=[];
  Object.assign(answerFor(r,'P001'),{choice:2,submitted:true});
  Object.assign(answerFor(r,'P002'),{choice:1,flag:true});
  assert.deepEqual(runCounts(r),{checked:1,answered:2,pending:1,flagged:1,empty:1});
  assert.equal(nextInRun(r),2);
  assert.equal(nextInRun(r,'flag'),1);
  r.index=2;
  assert.equal(nextInRun(r,'flag'),1);
  const last=finalizeRun(r,questions,(q,a)=>calls.push([q.id,a.choice]),now+minute);
  assert.deepEqual(calls,[['P002',1]]);
  assert.equal(last.correct,1);
  assert.equal(last.answered,2);
  assert.equal(last.answers.P003.submitted,false);
  finalizeRun(last,questions,()=>assert.fail('duplicate attempt'));
  assert.equal(restoreRun({...last,correct:3,answered:3},questions,true).correct,1);
});

test('A completed form records all 80 slots including 79 unseen blanks',()=>{
  const r=run('simulation'),attempts=[];
  answerFor(r,'C01').choice=1;
  const last=finalizeRun(r,questions,(q,a,session)=>attempts.push([q.id,a.choice,session.mode]),now+180*minute);
  assert.equal(attempts.length,80);
  assert.deepEqual(attempts.at(-1),['C80',null,'simulation']);
  assert.equal(last.answered,1);
  assert.equal(last.correct,1);
  assert.equal(restoreRun(last,questions,true).answered,1);
});

test('Reject corrupt and mixed-pool sessions, retain valid review runs',()=>{
  for(const override of [{ids:['P001','P001']},{index:-1},{index:3},{mode:'unknown'},
      {ids:['DIA1']},{ids:['C05']},{ids:['missing']},{answers:{P001:{choice:5}}},
      {mode:'diagnostic'},{mode:'simulation',form:'C'},{answers:{P003:{submitted:true,choice:null}}},
      {mode:'endurance',limitMinutes:0},{answers:{C01:{choice:2}}}]) {
    assert.equal(restoreRun({...run(),...override},questions),null);
  }
  const mockRun=run('simulation');
  assert.equal(restoreRun({...mockRun,form:'D'},questions),null);
  assert.equal(restoreRun({...mockRun,answers:{C01:{choice:1,submitted:true}}},questions),null);
  assert.deepEqual(restoreRun({...run('review'),ids:['P001','C04','DIA1']},questions).ids,['P001','C04','DIA1']);
});

test('Backups accept due-only legacy reviews and reject damaged data or permission fields before replacement',()=>{
  const progress={config:{...defaults},completed:{},reviews:{V001:{due:iso(now)}},attempts:[]};
  const data={format:'yds90-backup',version:1,profile:{displayName:'Ada'},progress};
  assert.equal(parseBackup(data,context,true).progress.reviews.V001.due,iso(now));
  for (const change of [{reviews:{V001:{due:'broken'}}},{attempts:[null]},{run:{ids:[]}},
      {config:{...defaults,startDate:'2026-02-31'}},{config:{...defaults,dailyMinutes:-1}}]) {
    assert.equal(parseBackup({...data,progress:{...progress,...change}},context),null);
  }
  assert.equal(parseBackup({...data,profile:{role:'admin'}},context),null);
  assert.equal(parseBackup({...data,profile:JSON.parse('{"nested":{"__proto__":{}}}')},context),null);
  assert.equal(parseBackup({...data,profile:{note:'ç'.repeat(17000)}},context,true),null);
  assert.deepEqual(data.progress,progress);
});

test('Recovery keeps legacy schedules, notes and rejected history while correcting invalid configuration',()=>{
  const legacy={config:{startDate:'not a date',dailyMinutes:0},completed:{1:['review','practice'],2:{lesson:true,practice:false},'1:lesson':true,'2:practice':true},
    lessonsRead:['grammar','grammar','obsolete'],dailyVocabs:{1:['V001',null,'V001']},
    notes:{1:'Önce bağlacı işaretle.',2:[]},run:{mode:'invalid'},attempts:[null],reviews:{V001:{due:now}}};
  const recovered=normalizeStudy(legacy,{dailyMinutes:60},context);
  assert.equal(recovered.config.dailyMinutes,60);
  assert.equal(recovered.config.startDate,defaults.startDate);
  assert.equal(recovered.config.planVersion,1);
  assert.deepEqual(recovered.completed,{1:{review:true,practice:true},2:{lesson:true}});
  assert.deepEqual(recovered.lessonsRead,['grammar']);
  assert.deepEqual(recovered.dailyVocabs,{1:['V001']});
  assert.deepEqual(recovered.notes,{1:'Önce bağlacı işaretle.'});
  assert.equal(recovered.run,null);
  assert.equal(recovered.attempts.length,0);
  assert.equal(recovered.unreadableHistory.length,2);
  assert.equal(normalizeStudy({},null,context).config.planVersion,2);
});
