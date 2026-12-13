import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {
  TYPES,buildBank,createProgress,restoreHistory,summarize,recordAttempt,selectPractice,buildSimulation,
  recordReview,dueReviews,dayPlan,completeTask,bridgePlan
} from '../engine.js';

const load = async path => JSON.parse(await readFile(new URL(path,import.meta.url),'utf8'));
const [assessment,extra,enrichment,lessons,vocab] = await Promise.all([
  load('../../kaynak/assessment.json'),load('../content/questions.json'),
  load('../../kaynak/enrichment_v2.json'),load('../content/lessons.json'),load('../../kaynak/vocabulary.json')
]);
const bank=buildBank(assessment,extra,enrichment);
const fresh=()=>createProgress({startDate:'2030-01-01',target:90,dailyMinutes:45});
const now='2030-01-01T08:00:00.000Z', day=86400000;
const later=(days,minutes=0)=>new Date(+new Date(now)+days*day+minutes*60000).toISOString();
const pool=bank.filter(q=>!q.form && q.source!=='diagnostic');
const optionsOf=(q,correct)=>correct?q.answer:(q.answer+1)%q.options.length;

test('all original and new questions load with unique IDs, options and scoped explanations',()=>{
  assert.equal(bank.length,717);
  assert.equal(new Set(bank.map(q=>q.id)).size,717);
  assert.equal(bank.filter(q=>q.source==='diagnostic').length,20);
  assert.equal(pool.length,377);
  assert.equal(bank.filter(q=>q.source==='simulation').length,320);
  const source=assessment.diagnostic[0];
  assert.deepEqual(bank.find(q=>q.id===source.id).options,source.options);
  for(const q of bank){
    assert.ok(Object.hasOwn(TYPES,q.type));assert.equal(q.explanations.length,q.options.length,q.id);
    assert.ok(q.options[q.answer],q.id);
    assert.ok(q.explanations.every(v=>typeof v==='string' && v.trim().length>4),q.id);
    assert.equal(new Set(q.options).size,q.options.length,q.id);
    assert.equal(typeof q.passage,'string');
  }
  for(const q of extra.questions) assert.equal(q.options.length,5,q.id);
  assert.throws(()=>buildBank(assessment,{questions:[assessment.diagnostic[0]]}),/Yinelenen/);
});

test('each fixed form retains all 80 items in order and every shared passage intact',()=>{
  const expected={vocab:6,grammar:10,cloze:10,sentence:10,translation:6,reading:20,dialogue:5,restatement:4,paragraph:4,irrelevant:5};
  for(const form of ['A','B','C','D']){
    const sim=buildSimulation(bank,fresh(),{form});
    assert.equal(sim.durationMinutes,180);assert.equal(sim.seenCount,0);
    assert.deepEqual(Object.fromEntries(Object.keys(TYPES).map(t=>[t,sim.questions.filter(q=>q.type===t).length])),expected);
    assert.deepEqual(sim.questions.map(q=>q.id),Array.from({length:80},(_,i)=>(form==='A'?'S':form)+String(i+1).padStart(2,'0')));
    const groups=Map.groupBy(sim.questions.filter(q=>q.groupId),q=>q.groupId);
    assert.equal(groups.size,7);
    assert.deepEqual([...groups.values()].map(g=>g.length),[5,5,4,4,4,4,4]);
    for(const g of groups.values()){
      assert.equal(new Set(g.map(q=>q.passage)).size,1);
      assert.ok(g[0].passage.length>100);
      const indices=g.map(q=>sim.questions.indexOf(q));
      assert.equal(indices.at(-1)-indices[0],indices.length-1);
    }
  }
  for(const form of ['B','C','D']) {
    const items=buildSimulation(bank,fresh(),{form}).questions;
    assert.deepEqual([0,1,2,3,4].map(i=>items.filter(q=>q.answer===i).length),[16,16,16,16,16]);
  }
  assert.throws(()=>buildSimulation(bank,fresh(),{form:'Z'}),/80/);
});

test('attempt accounting remains immutable and distinguishes first, repeat, assisted, blank and unviewed',()=>{
  const [a,b,c,d]=bank.filter(q=>q.form==='B');
  const initial=fresh(), before=structuredClone(initial);
  let state=recordAttempt(initial,a,{choice:optionsOf(a,false),at:now,confidence:3,errorCode:'D',attemptId:'attempt-1'});
  assert.deepEqual(initial,before);
  assert.equal(state.attempts[0].errorCode,'D');assert.equal(state.attempts[0].first,true);
  assert.equal(recordAttempt(state,a,{choice:a.answer,at:later(1),attemptId:'attempt-1'}),state);
  state=recordAttempt(state,a,{choice:a.answer,at:later(1),timeSpent:49});
  state=recordAttempt(state,b,{choice:b.answer,at:now,hinted:true});
  state=recordAttempt(state,b,{choice:b.answer,at:later(2)});
  state=recordAttempt(state,c,{choice:null,at:now,mode:'simulation',viewed:false});
  state=recordAttempt(state,d,{choice:d.answer,at:now});
  const s=summarize(state,bank,later(3));
  assert.deepEqual([s.firstTotal,s.firstCorrect,s.repeatTotal,s.assistedTotal,s.firstAccuracy],[3,1,2,1,1/3]);
  assert.equal(state.attempts[1].elapsedMs,49000);assert.equal(state.attempts[4].errorCode,'Z');
  assert.equal(buildSimulation(bank,state,{form:'B'}).seenCount,3);
  assert.equal(s.byType.reading.accuracy,null);
  assert.throws(()=>recordAttempt(state,a,{choice:99,at:now}),/geçersiz/);
});

test('SRS respects due boundary, grows only after actual spacing, and resets on failure or help',()=>{
  const id='V001';
  let s=recordReview(fresh(),id,2,{at:now});
  assert.equal(s.reviews[id].due,later(1));assert.deepEqual(dueReviews(s,later(0,1439)),[]);
  s=recordReview(s,id,3,{at:later(0,3)});
  assert.equal(s.reviews[id].due,later(1));assert.equal(s.reviews[id].stage,1);
  assert.deepEqual(dueReviews(s,later(1)),[id]);
  s=recordReview(s,id,2,{at:later(1)});
  assert.equal(s.reviews[id].due,later(4));assert.equal(s.reviews[id].stage,2);
  s=recordReview(s,id,3,{at:later(4),hinted:true});
  assert.equal(s.reviews[id].due,later(4,30));assert.equal(s.reviews[id].grade,1);
  s=recordReview(s,id,0,{at:later(5)});
  assert.equal(s.reviews[id].due,later(5,10));assert.equal(s.reviews[id].stage,0);
  assert.equal(recordReview(s,id,3,{at:now}),s);
  s=recordReview(s,id,3,{at:later(5,2)});
  assert.equal(s.reviews[id].stage,0);assert.equal(s.reviews[id].due,later(5,10));
  s=recordReview(s,id,2,{at:later(5,10)});
  assert.equal(s.reviews[id].stage,1);assert.equal(s.reviews[id].due,later(6,10));
  assert.throws(()=>recordReview(s,id,4),/0–3/);
});

test('private baseline affects selection priorities but never contributes scored attempts',()=>{
  const state=createProgress({startDate:'2030-01-01',baselineByType:{grammar:{total:8,correct:8},reading:{total:8,correct:0}}});
  const s=summarize(state,bank,now);
  assert.equal(s.firstTotal,0);assert.equal(s.firstAccuracy,null);
  assert.ok(s.byType.reading.priority>s.byType.grammar.priority);
  assert.equal(s.byType.reading.total,0);
  assert.equal(dayPlan(1,state,bank).type,'reading');
  const invalid=createProgress({baselineByType:{grammar:{total:8,correct:900}}});
  assert.equal(summarize(invalid,bank,now).byType.grammar.priority,summarize(fresh(),bank,now).byType.grammar.priority);
  let updated=state;
  for(const q of pool.filter(q=>q.type==='reading').slice(0,6)) updated=recordAttempt(updated,q,{choice:q.answer,at:now});
  assert.ok(summarize(updated,bank,now).byType.reading.priority<s.byType.reading.priority);
});

test('practice mixes due errors, independent items, uncertain skills and preserved reading context',()=>{
  let state=fresh();const reviewQ=pool.find(q=>q.type==='vocab');
  state=recordAttempt(state,reviewQ,{choice:optionsOf(reviewQ,false),at:now});
  const selected=selectPractice(bank,state,{count:20,now:later(0,11),seed:14});
  assert.equal(selected.length,20);assert.equal(new Set(selected.map(q=>q.id)).size,20);
  assert.ok(selected.some(q=>q.id===reviewQ.id));
  assert.ok(selected.every(q=>!q.form && q.source!=='diagnostic'));
  assert.ok(new Set(selected.map(q=>q.type)).size>=8);
  assert.deepEqual(selectPractice(bank,state,{count:20,now:later(0,11),seed:14}),selected);
  assert.deepEqual(selectPractice(bank,state,{count:0}),[]);
  const allReading=selectPractice(bank,state,{type:'reading',count:999,now,seed:1});
  assert.ok(allReading.every(q=>q.type==='reading'));
  const pairPositions=allReading.flatMap((q,i)=>q.groupId==='P-r2'?[i]:[]);
  assert.equal(pairPositions[1],pairPositions[0]+1);
});

test('90 days include four full forms, all ten skill lessons and all 176 distinct original word cards',()=>{
  const state=fresh(),plans=Array.from({length:90},(_,i)=>dayPlan(i+1,state,bank));
  assert.equal(plans[0].date,'2030-01-01');assert.equal(plans.at(-1).date,'2030-03-31');
  assert.equal(new Set(plans.map(p=>p.date)).size,90);
  assert.equal(new Set(plans.map(p=>p.phase)).size,6);
  const simulations=plans.filter(p=>p.isSimulation);
  assert.deepEqual(simulations.map(p=>[p.day,p.minutes,p.tasks[0].form]),[[24,180,'A'],[45,180,'B'],[64,180,'C'],[80,180,'D']]);
  assert.deepEqual(new Set(plans.map(p=>p.type)),new Set(Object.keys(TYPES)));
  assert.deepEqual(new Set(plans.flatMap(p=>p.wordIds)),new Set(vocab.map(w=>w.id)));
  assert.equal(plans.flatMap(p=>p.wordIds).length,176);
  assert.deepEqual(Object.keys(lessons).sort(),Object.keys(TYPES).sort());
  for(const p of plans.filter(p=>!p.isSimulation)){
    assert.equal(p.minutes,45);assert.equal(p.tasks.reduce((sum,t)=>sum+t.minutes,0),45);
    assert.ok(p.tasks.every(t=>t.minutes>=1 && t.label.length>15));
    const l=lessons[p.type];assert.equal(l.steps.length,3);assert.ok(l.example.explanation && l.trap && l.practice);
  }
  const complete=completeTask(state,1,'lesson');
  assert.equal(dayPlan(1,complete,bank).tasks.find(t=>t.id==='lesson').done,true);
  assert.equal(state.completed[1],undefined);
  assert.equal(completeTask(complete,1,'lesson',false).completed[1].lesson,false);
  assert.throws(()=>dayPlan(91,state),/1–90/);
  const tiny=createProgress({startDate:'2030-01-01',dailyMinutes:10});
  assert.equal(dayPlan(7,tiny,bank).minutes,10);
});

test('bridge starts after day 90, stops before the exam and handles unavailable dates',()=>{
  const s=createProgress({startDate:'2026-12-12',examDate:'2027-03-28'});
  assert.equal(dayPlan(90,s).date,'2027-03-11');
  assert.equal(bridgePlan('2027-03-11',s),null);
  assert.equal(bridgePlan('2027-03-12',s).day,1);
  assert.equal(bridgePlan('2027-03-27',s).daysToExam,1);
  assert.equal(bridgePlan('2027-03-28',s),null);
  assert.equal(bridgePlan('2027-03-20',fresh()),null);
  assert.equal(bridgePlan('2030-02-30',s),null);
});

test('15 successive 10-item mixed sessions use fresh evidence daily while retaining due reviews',()=>{
  let state=fresh(),previous=new Set();
  const seen=new Set();
  for(let i=0;i<15;i++){
    const at=later(i),set=selectPractice(bank,state,{count:10,now:at,seed:i});
    assert.equal(set.length,10);
    assert.ok(set.every(q=>!q.form && q.source!=='diagnostic'));
    assert.ok(set.filter(q=>!previous.has(q.id)).length>=4);
    assert.ok(set.some(q=>!seen.has(q.id)),'day '+(i+1)+' must provide unseen work');
    for(const q of set){
      seen.add(q.id);
      state=recordAttempt(state,q,{choice:q.answer,at});
    }
    previous=new Set(set.map(q=>q.id));
  }
  assert.ok(seen.size>=80);
  const reserved=bank.filter(q=>q.form || q.source==='diagnostic');
  assert.deepEqual(selectPractice(reserved,state,{type:'cloze',count:20}),[]);
});

test('each numbered cloze blank occurs once, matches its group and reconstructs a complete passage',()=>{
  for(const form of ['A','B','C','D']){
    const groups=Map.groupBy(bank.filter(q=>q.form===form&&q.type==='cloze'),q=>q.groupId);
    for(const qs of groups.values()){
      const placeholders=[...qs[0].passage.matchAll(/\((\d+)\) ----/g)].map(m=>m[1]);
      assert.deepEqual(placeholders,qs.map(q=>q.id.slice(1)));
      let passage=qs[0].passage;
      for(const q of qs)passage=passage.replace(q.stem+' ----',q.options[q.answer]);
      assert.ok(!passage.includes('----'));
    }
  }
});


test('kayıt yükleme bozuk yanıt ve tekrar satırlarını ayırırken geçerli geçmişi ve ham yedeği korur',()=>{
  const recorded=recordAttempt(fresh(),pool[0],{choice:pool[0].answer,at:now});
  const archived={...recorded.attempts[0],questionId:'archived-item'};
  const badDate={...archived,at:'geçersiz'};
  const raw={...recorded,attempts:[null,recorded.attempts[0],badDate,archived],
    reviews:{...recorded.reviews,V001:null,V002:{due:+new Date(now)}}};
  const restored=restoreHistory(raw);
  assert.equal(restoreHistory(recorded),recorded);
  assert.equal(raw.attempts.length,4);
  assert.deepEqual(restored.attempts,[recorded.attempts[0],archived]);
  assert.equal(summarize(restored,bank,now).firstTotal,2);
  assert.deepEqual(dueReviews(restored,now),['V002']);
  assert.deepEqual(restored.unreadableHistory,[
    {kind:'attempt',index:0,value:null},{kind:'attempt',index:2,value:badDate},{kind:'review',id:'V001',value:null}
  ]);
  const reloaded=JSON.parse(JSON.stringify(restored));
  assert.equal(restoreHistory(reloaded),reloaded);
});

test('new practice passages, worked transfers and pre-answer hints have distinct roles',()=>{
  const expanded=bank.filter(q=>/^(?:[CD]\d{2}|R\d{3})$/.test(q.id));
  assert.equal(expanded.length,400);
  const routine=expanded.filter(q=>q.id.startsWith('R'));
  assert.deepEqual(new Set(routine.map(q=>q.id)),new Set(Array.from({length:240},(_,i)=>'R'+String(i+1).padStart(3,'0'))));
  assert.ok(routine.every(q=>!q.form && q.source==='practice'));
  for(const q of expanded) {
    assert.ok(q.hint?.trim() && q.rationale?.trim(),q.id);
    assert.notEqual(q.hint.trim(),q.rationale.trim(),q.id);
    assert.ok(!q.explanations.includes(q.hint),q.id);
  }
  for(const [type,count,size] of [['reading',12,4],['cloze',5,5]]) {
    const groups=Map.groupBy(routine.filter(q=>q.type===type),q=>q.groupId);
    assert.equal(groups.size,count);
    for(const [name,items] of groups){
      assert.ok(name && items[0].passage.length>100);
      assert.equal(items.length,size);
      assert.equal(new Set(items.map(q=>q.passage)).size,1);
      if(type==='cloze'){
        const markers=[...items[0].passage.matchAll(/\(\d+\)(?= ----)/g)].map(m=>m[0]);
        assert.deepEqual(markers,items.map(q=>q.stem));
        let passage=items[0].passage;
        for(const q of items) passage=passage.replace(q.stem+' ----',q.options[q.answer]);
        assert.ok(!passage.includes('----'));
      }
    }
  }
  for(const lesson of Object.values(lessons)){
    const {stem,answer,explanation}=lesson.transfer;
    assert.ok(stem.trim() && answer.trim() && explanation.trim());
    assert.notEqual(stem,lesson.example.stem);
  }
});
