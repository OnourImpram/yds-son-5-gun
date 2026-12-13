import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {
  TYPES,buildBank,createProgress,restoreHistory,summarize,recordAttempt,recordReview,dueReviews,
  selectDiagnostic,selectPractice,reviewQuestions,simulationForms,buildSimulation,weeklySummary,
  studyDate,isStudyDate,dayPlan,planVersion,calendarSummary,completeTask,mockSchedule
} from '../engine.js';

const load = async path => JSON.parse(await readFile(new URL(path,import.meta.url),'utf8'));
const [assessment,extra,enrichment] = await Promise.all([
  load('../../kaynak/assessment.json'),load('../content/questions.json'),load('../../kaynak/enrichment_v2.json')
]);
const bank=buildBank(assessment,extra,enrichment);
const pool=bank.filter(q=>!q.form && q.source!=='diagnostic');
const fresh=(dailyMinutes=45)=>createProgress({startDate:'2030-01-01',target:90,dailyMinutes});
const at=(day=1,minute=0)=>Date.UTC(2030,0,day,8,minute);
const miss=q=>(q.answer+1)%q.options.length;
const submit=(s,q,opt={})=>recordAttempt(s,q,{choice:q.answer,at:at(),...opt});
const practice=plan=>plan.tasks.find(t=>t.id==='practice');

test('calendar tracks Istanbul midnight, leap days and both outer boundaries regardless of host zone',()=>{
  assert.equal(isStudyDate('2030-02-29'),false);
  assert.equal(isStudyDate('2028-02-29'),true);
  assert.equal(isStudyDate('2030-1-2'),false);
  const midnight=Date.parse('2029-12-31T21:00:00Z'),s=fresh();
  assert.equal(studyDate(midnight-1),'2029-12-31');
  assert.equal(calendarSummary(s,bank,midnight-1).status,'before');
  assert.equal(calendarSummary(s,bank,midnight).status,'active');
  assert.equal(calendarSummary(s,bank,midnight+90*86400000-1).day,90);
  const finished=calendarSummary(s,bank,midnight+90*86400000);
  assert.deepEqual([finished.status,finished.missedDays,finished.resumeDay],['after',90,90]);
  assert.equal(dayPlan(2,createProgress({startDate:'2028-02-28'}),bank).date,'2028-02-29');
  assert.equal(createProgress({dailyMinutes:null}).config.dailyMinutes,60);
  assert.equal(createProgress({dailyMinutes:999}).config.dailyMinutes,240);
});

test('legacy dates stay pinned for past or future work and v2 includes only complete forms',()=>{
  const state=fresh();
  const legacy={...state,config:{startDate:state.config.startDate}};
  assert.equal(planVersion(legacy),2);
  assert.equal(planVersion({...legacy,attempts:[{questionId:'T01'}],reviews:{V001:{}}}),2);
  for (const work of [{completed:{87:['lesson']}},{notes:{1:'Bir metin'}},{dailyVocabs:{1:['V001']}},
      {run:{origin:{day:80}}},{lastRun:{origin:{day:24}}}]) {
    const s={...legacy,...work};
    assert.equal(planVersion(s),1);
    assert.deepEqual([...mockSchedule(s,bank)],[[45,'A'],[80,'B']]);
    assert.deepEqual(dayPlan(24,s,bank).wordIds,['V047','V048']);
    assert.deepEqual(dayPlan(90,s,bank).wordIds,['V175','V176']);
    assert.equal(buildSimulation(bank,s,{form:'C'}).questions.length,80);
  }
  assert.equal(planVersion(completeTask(state,1,'lesson')),2);
  assert.deepEqual(simulationForms(bank),['A','B','C','D']);
  const renamed=bank.filter(q=>q.id!=='D01').map(q=>q.form==='C'?{...q,form:'F'}:q);
  assert.deepEqual([...mockSchedule(state,renamed)],[[28,'A'],[56,'B'],[80,'F']]);
  assert.throws(()=>buildSimulation(renamed,state,{form:'D'}),/80/);
});

test('calendar counts partial legacy and modern days once and resumes a partial before an untouched day',()=>{
  let s={...fresh(),completed:{1:['lesson','practice','review','reflect'],'2:lesson':true,24:['simulation']}};
  const summary=calendarSummary(s,bank,at(25));
  assert.equal(Object.keys(summary.statuses).length,90);
  assert.deepEqual([summary.startedDays,summary.completeDays,summary.missedDays,summary.resumeDay],[3,2,22,2]);
  assert.deepEqual([1,2,3,24].map(d=>summary.statuses[d]),['complete','partial','pending','complete']);
  s=completeTask(s,1,'lesson',false);
  assert.equal(dayPlan(1,s,bank).tasks.filter(t=>t.done).length,3);
  s=completeTask(s,2,'lesson',false);
  assert.equal(calendarSummary(s,bank,at(25)).statuses[2],'pending');
  assert.equal(calendarSummary(s,bank,at(25)).resumeDay,1);
});

test('seven local dates preserve first-attempt history outside the window and discard future answers',()=>{
  const [old,recent,helped,blank,future]=pool;
  const start=Date.parse('2030-01-01T21:00:00Z'); // Jan 2 in Istanbul
  let s=submit(fresh(),old,{at:start-1});
  s=submit(s,old,{at:start,elapsedMs:1500});
  s=submit(s,recent,{at:at(7),choice:miss(recent),confidence:3,elapsedMs:2050});
  s=submit(s,helped,{at:at(7),hinted:true,confidence:3,elapsedMs:950});
  s=submit(s,blank,{at:at(8),choice:null,confidence:3,viewed:false});
  s=submit(s,future,{at:at(9)});
  const week=weeklySummary({...s,attempts:[...s.attempts].reverse()},bank,at(8));
  assert.deepEqual([week.startDate,week.endDate,week.total,week.activeDays],['2030-01-02','2030-01-08',4,3]);
  assert.deepEqual([week.firstTotal,week.firstCorrect,week.firstAccuracy,week.repeatTotal],[2,0,0,1]);
  assert.deepEqual([week.blankTotal,week.highConfidenceErrors,week.assistedTotal,week.elapsedMs],[1,1,1,4500]);
  assert.deepEqual(week.days.map(d=>d.total),[1,0,0,0,0,2,1]);
  assert.equal(week.remainingNew,pool.length-4);
  assert.equal(week.days[0].firstTotal,0);
  assert.equal(s.attempts.at(-2).confidence,null);
  assert.equal(s.reviews[blank.id],undefined);
});

test('opening a solution or accepting help never creates fresh independent credit on a later try',()=>{
  const [a,b,c]=pool, mock=bank.find(q=>q.form==='C');
  const s0={...fresh(),exposed:{[a.id]:new Date(at()).toISOString(),[mock.id]:new Date(at()).toISOString()}};
  assert.equal(buildSimulation(bank,s0,{form:'C'}).seenCount,1);
  assert.equal(summarize(s0,bank,at()).remainingNew,pool.length-1);
  assert.equal(submit(s0,a,{submitted:false}),s0);
  let s=submit(s0,a,{at:at(1,1)});
  s=submit(s,b,{assisted:true,confidence:3});
  s=submit(s,b,{at:at(2)});
  s=submit(s,c,{at:at(2),elapsedMs:Infinity});
  const week=weeklySummary(s,bank,at(3));
  assert.deepEqual([week.firstTotal,week.firstCorrect,week.repeatTotal,week.assistedTotal],[1,1,2,1]);
  assert.equal(s.attempts.at(-1).elapsedMs,0);
  assert.equal(s.attempts[0].first,false);
  assert.equal(s.attempts[1].hinted,true);
  const exposedBlank={...s0,exposed:{[a.id]:new Date(at()).toISOString()}};
  assert.equal(summarize(submit(exposedBlank,a,{choice:null}),bank,at()).firstTotal,1);
});

test('short diagnostics diversify, resume pending items, and direct the same day to a real weak skill',()=>{
  let s=fresh(10);
  const rec=weeklySummary(s,bank,at()).recommendation;
  assert.equal(rec.mode,'diagnostic');
  assert.equal(rec.count,4);
  const first=selectDiagnostic(bank,s,{count:rec.count,now:at()});
  assert.equal(new Set(first.map(q=>q.type)).size,4);
  const reading=bank.find(q=>q.source==='diagnostic' && q.type==='reading');
  s=submit(s,reading,{choice:miss(reading),confidence:3});
  assert.equal(dayPlan(1,s,bank,at()).type,'reading');
  const pending=selectDiagnostic(bank,s,{now:at()});
  assert.equal(pending.length,19);
  assert.ok(!pending.includes(reading));
  assert.equal(weeklySummary(s,bank,at(1,9)).recommendation.mode,'diagnostic');
  assert.equal(weeklySummary(s,bank,at(1,10)).recommendation.mode,'review');
  for(const q of pending) s=submit(s,q,{hinted:q===pending[0]});
  const report=weeklySummary(s,bank,at(1,1));
  assert.deepEqual(report.diagnostic,{completed:20,independent:19,total:20,correct:18});
  assert.deepEqual([report.recommendation.mode,report.recommendation.type],['adaptive','reading']);
  assert.equal(selectDiagnostic(bank,s,{now:at()}).length,20);
});

test('due mistakes with high confidence take precedence, protected forms never leak through a review row alone',()=>{
  const [a,b]=pool, [answered,reserved,unvisited]=bank.filter(q=>q.form==='B');
  let s=submit(fresh(),a,{choice:miss(a),confidence:1});
  s=submit(s,b,{hinted:true});
  s=submit(s,answered,{choice:miss(answered),at:at(1,1),confidence:3});
  s=submit(s,unvisited,{choice:null,viewed:false});
  for (const id of [reserved.id,unvisited.id,'V000','V001','V177']) s=recordReview(s,id,0,{at:at()});
  assert.deepEqual(reviewQuestions(bank,s,{now:at(1,10)}).map(q=>q.id),[a.id]);
  assert.deepEqual(reviewQuestions(bank,s,{now:at(1,30)}).map(q=>q.id),[answered.id,a.id,b.id]);
  const rec=weeklySummary(s,bank,at(1,30));
  assert.deepEqual([rec.dueQuestions,rec.dueWords,rec.recommendation.count],[3,1,3]);
  assert.match(rec.recommendation.reason,/Yüksek güvenle/);
  assert.equal(selectPractice(bank,s,{now:at(1,30),count:1})[0].id,a.id);
});

test('an early retry cannot postpone a scheduled retrieval, even when it is assisted',()=>{
  let s=recordReview(fresh(),'V001',0,{at:at()});
  for (const [minute,grade,hinted] of [[1,1,false],[2,2,true],[3,3,false]]) {
    s=recordReview(s,'V001',grade,{at:at(1,minute),hinted});
    assert.equal(Date.parse(s.reviews.V001.due),at(1,10));
    assert.equal(s.reviews.V001.stage,0);
  }
  assert.deepEqual(dueReviews(s,at(1,10)),['V001']);
  assert.throws(()=>recordReview(s,'V001',2,{at:'2030-02-30T00:00:00Z'}),/Geçersiz/);
  assert.throws(()=>submit(s,pool[0],{at:'2030-01-01T08:00:00'}),/Geçersiz/);
});

test('known key mismatches and malformed review intervals are quarantined without losing valid archives',()=>{
  const q=pool[0], saved=submit(fresh(),q,{attemptId:'run'}), good=saved.attempts[0];
  const archive={...good,questionId:'retired-item',at:at()};
  const bad=[
    {...good,id:'mismatch',correct:false},{...good,id:'type',type:q.type==='vocab'?'reading':'vocab'},
    {...good,id:'blank',choice:null},{...good,id:'range',choice:q.options.length},
    {...good,id:'flag',hinted:'false'},{...good,id:'time',elapsedMs:-4},
    {...good,id:'rollover',at:'2030-02-30T11:00:00+03:00'},{...good,id:'trust',confidence:4},good
  ];
  const legacy={...saved,attempts:[good,archive,...bad],unreadableHistory:[{kind:'legacy'}],
    reviews:{V001:{due:at(),stage:8},V002:{due:at(),lastAt:at(2)},V003:{due:at(),count:-1},V004:{due:at()}}};
  const s=restoreHistory(legacy,bank);
  assert.equal(s.attempts.length,2);
  assert.deepEqual(s.attempts.map(a=>a.at),[good.at,good.at]);
  assert.deepEqual(dueReviews(s,at()),['V004']);
  assert.equal(s.unreadableHistory.length,1+bad.length+3);
  assert.deepEqual(s.unreadableHistory[1].value,bad[0]);
  assert.equal(restoreHistory(s,bank),s);
  assert.equal(legacy.attempts.length,2+bad.length);
});

test('independent pace changes future workload, same-day ordinary answers do not reshuffle a lesson',()=>{
  const reading=pool.filter(q=>q.type==='reading');
  function learner(ms) {
    let s=fresh();
    for(const [i,q] of reading.slice(0,5).entries()) s=submit(s,q,{
      choice:i===0 ? miss(q) : q.answer,elapsedMs:i===3 ? 900 : i===4 ? 1000000 : ms
    });
    return submit(s,reading[0],{elapsedMs:5000,choice:miss(reading[0])});
  }
  const fast=learner(64000),slow=learner(240000);
  assert.equal(summarize(fast,bank,at()).byType.reading.medianMs,64000);
  assert.equal(dayPlan(1,fast,bank,at()).type,dayPlan(1,fresh(),bank,at()).type);
  const early=dayPlan(3,fast,bank,at(3)),late=dayPlan(3,slow,bank,at(3));
  assert.equal(early.type,'reading');
  assert.equal(late.type,'reading');
  assert.ok(practice(early).count>practice(late).count);
  assert.equal(early.minutes,late.minutes);
  const before=dayPlan(1,fresh(),bank,at()),after=dayPlan(1,slow,bank,at());
  assert.ok(practice(after).newLimit<=practice(before).newLimit);
});

test('an isolated corrected error stops dominating focus without rewriting first-attempt accuracy',()=>{
  const q=pool.find(q=>q.type==='reading');
  let s=submit(fresh(),q,{choice:miss(q),confidence:3});
  assert.equal(dayPlan(3,s,bank,at(3)).type,'reading');
  s=submit(s,q,{at:at(2)});
  assert.notEqual(dayPlan(3,s,bank,at(3)).type,'reading');
  const skill=summarize(s,bank,at(3)).byType.reading;
  assert.deepEqual([skill.observed,skill.correct,skill.accuracy,skill.recentMiss],[1,0,0,false]);
  const blank=submit(fresh(),q,{choice:null});
  assert.equal(summarize(blank,bank,at()).byType.reading.observed,0);
  assert.notEqual(dayPlan(3,blank,bank,at(3)).type,'reading');
});

test('focus is a soft quota, manual selection is strict and repeated passage fragments keep source order',()=>{
  const s=fresh(), now=at();
  const focus=selectPractice(bank,s,{now,count:12,focusType:'reading',strategy:'focus'});
  const mixed=selectPractice(bank,s,{now,count:12,focusType:'reading',strategy:'mixed'});
  const count=qs=>qs.filter(q=>q.type==='reading').length;
  assert.ok(count(focus)>count(mixed));
  assert.ok(count(focus)<12);
  assert.equal(count(selectPractice(bank,s,{now,count:12,type:'reading'})),12);
  const group=pool.filter(q=>q.groupId==='R-c1');
  let seen=s;
  for(const q of [group[3],group[0],group[4]]) seen=submit(seen,q,{choice:miss(q)});
  const reviews=reviewQuestions(bank,seen,{now:at(1,11)});
  assert.deepEqual(reviews.map(q=>q.id),[group[0].id,group[3].id,group[4].id]);
  const oldQ=pool.find(q=>q.id==='G1-18');
  assert.match(oldQ.instruction,/eğik çizgi/);
  const missing={...extra,passages:{...extra.passages,'R-c1':''}};
  assert.throws(()=>buildBank(assessment,missing,enrichment),/pasaj/);
});

test('partial word reviews survive reload without reducing the daily target or counting unrelated ids',()=>{
  let s=fresh();
  for(const id of ['V009','V000','V1000','retired']) s=recordReview(s,id,0,{at:at()});
  const target=state=>dayPlan(1,state,bank,at(1,12)).tasks.find(t=>t.id==='review').count;
  assert.equal(target(s),3);
  s=recordReview(s,'V009',2,{at:at(1,11)});
  s={...s,dailyVocabs:{1:['V009','V009','V001','V000']}};
  assert.equal(target(restoreHistory(JSON.parse(JSON.stringify(s)),bank)),3);
});

test('a learner missing every short item still receives new evidence and scheduled retries',()=>{
  let s=fresh(10);
  const seen=new Set();
  let retries=0;
  for (let d=1;d<=15;d++) {
    const now=at(d),{count,focusType,strategy,newLimit}=practice(dayPlan(d,s,bank,now));
    const qs=selectPractice(bank,s,{count,focusType,strategy,newLimit,now});
    assert.equal(qs.length,count);
    for (const q of qs) {
      if (seen.has(q.id)) retries++;
      seen.add(q.id);
      s=submit(s,q,{choice:miss(q),at:now});
    }
  }
  assert.ok(seen.size>=8);
  assert.ok(retries>=3);
});

test('90-day workloads sustain fresh material, use scheduled reviews and preserve all protected items',()=>{
  for (const minutes of [10,45,240]) {
    let s=fresh(minutes);
    const seen=new Set(),lessons=new Set();
    let freshDays=0,reviews=0;
    for (let d=1;d<=90;d++) {
      const now=at(d),plan=dayPlan(d,s,bank,now);
      if (plan.isSimulation) {
        assert.equal(plan.minutes,180);
        continue;
      }
      if (plan.strategy==='mixed') lessons.add(plan.type);
      assert.equal(plan.tasks.reduce((sum,t)=>sum+t.minutes,0),minutes);
      assert.ok(plan.tasks.every(t=>t.minutes>=1));
      const {count,focusType,strategy,newLimit}=practice(plan);
      const qs=selectPractice(bank,s,{now,count,focusType,strategy,newLimit});
      const due=new Set(dueReviews(s,now));
      assert.equal(qs.length,count);
      assert.equal(new Set(qs.map(q=>q.id)).size,count);
      if (qs.some(q=>!seen.has(q.id))) freshDays++;
      for (const q of qs) {
        assert.ok(!q.form && q.source!=='diagnostic');
        if (seen.has(q.id)) {
          reviews++;
          assert.ok(due.has(q.id),'Early repeat '+q.id+' on day '+d);
        }
        seen.add(q.id);
        s=submit(s,q,{at:now});
      }
    }
    assert.deepEqual(lessons,new Set(Object.keys(TYPES)));
    assert.ok(reviews>0);
    if (minutes>=45) {
      assert.equal(freshDays,86);
      assert.equal(seen.size,pool.length);
    } else {
      assert.ok(freshDays>=60 && seen.size<pool.length);
    }
  }
});
