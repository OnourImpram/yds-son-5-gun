import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {
  ERROR_CODES, TYPES, createProgress, recordAttempt, recordReview, summarize, weeklySummary
} from '../engine.js';
import {
  confidenceSummary, repairRecipe, setIntention, setRepairNote,
  beginWordRetrieval, recordWordRetrieval, beginLessonCheck, recordLessonCheck, lessonStatus, dueLessons
} from '../learning-psychology.js';
import {normalizeStudy, parseBackup} from '../study-session.js';

const lessons = JSON.parse(await readFile(new URL('../content/lessons.json',import.meta.url),'utf8'));
const type = 'grammar', checks = lessons[type].transferChecks;
const now = Date.parse('2030-01-03T20:57:00Z'), day = 86400000, minute = 60000;
const iso = time=>new Date(time).toISOString();
const defaults = {startDate:'2030-01-01',target:90,dailyMinutes:45};
const fresh = ()=>createProgress(defaults);
const bank = Array.from({length:16},(_,i)=>({id:'q'+i,type,options:['a','b','c','d','e'],answer:1,source:'practice'}));
const context = {defaults,bank,questions:new Map(bank.map(q=>[q.id,q]))};
const backup = progress=>({format:'yds90-backup',version:1,profile:{},progress});
const recover = state=>parseBackup(JSON.parse(JSON.stringify(backup(state))),context,true).progress;
const status = (state,at=now)=>lessonStatus(state,type,checks,at);
const grade = (state,id,score,at=now,method='typed')=>recordLessonCheck(state,type,checks,{id,grade:score,at,method});

test('Confidence counts the first encounter before filtering, without converting ordinal labels into probabilities',()=>{
  let s = createProgress({...defaults,baselineByType:{grammar:{total:60,correct:58}}});
  function answer(index,choice,confidence,extra={}) {
    s = recordAttempt(s,bank[index],{at:now,choice,confidence,...extra});
  }
  answer(0,1,1); answer(1,0,1); answer(2,1,2); answer(3,0,3); answer(4,1,3);
  answer(3,1,1,{at:now+minute}); // A correction cannot erase an earlier confident error.
  answer(5,1,1,{hinted:true}); answer(5,0,3,{at:now+minute});
  answer(6,null,3,{viewed:false}); answer(6,0,3,{at:now+minute});
  answer(7,1,null); answer(7,1,1,{at:now+minute});
  answer(8,1,0); answer(8,0,3,{at:now+minute});
  answer(9,1,1); answer(10,0,3); answer(11,0,3,{at:now+2*minute});
  answer(12,0,3,{mode:'review'}); answer(13,1,1,{assisted:true});
  s.exposed = {q9:iso(now),q10:iso(now-1),q0:iso(now+1)};
  const low = s.attempts[0], high = s.attempts[3];
  const bad = [{...high,questionId:'q14',first:false},{...low,questionId:'q15',correct:false},
    {...high,questionId:'retired'},{...high,questionId:'q12',at:'2030-02-30T00:00:00Z'},null];
  // Reversing the stored list and a forged "first" flag cannot revive a repeat.
  s.attempts = [...s.attempts.map(a=>a.at===iso(now+minute)?{...a,first:true}:a),...bad].reverse();
  const original = structuredClone(s);
  const summary = confidenceSummary(s,now+minute,bank);
  assert.deepEqual(summary.groups,[
    {level:1,label:'Düşük',total:2,correct:1,accuracy:0.5},
    {level:2,label:'Orta',total:1,correct:1,accuracy:1},
    {level:3,label:'Yüksek',total:2,correct:1,accuracy:0.5}
  ]);
  assert.deepEqual([summary.total,summary.highWrong,summary.lowCorrect],[5,1,1]);
  assert.deepEqual(summary.highWrongIds,['q3']);
  assert.deepEqual(summary.lowCorrectIds,['q0']);
  assert.equal(summary.highWrongAttempts[0],high);
  assert.equal(summary.lowCorrectAttempts[0],low);
  assert.deepEqual(s,original);
  assert.deepEqual(confidenceSummary(fresh()).groups.map(g=>g.accuracy),[null,null,null]);
});

test('Missing legacy attempt IDs retain exact row identity in confidence filters',()=>{
  const a = {at:iso(now),questionId:'q0',type,choice:0,correct:false,confidence:3};
  const b = {...a,choice:1,correct:true,confidence:1,at:iso(now+1)};
  const s = {...fresh(),attempts:[b,a]};
  const result = confidenceSummary(s,now+1,bank);
  assert.equal(result.highWrongAttempts[0],a);
  assert.equal(result.lowCorrect,0);
  assert.equal(confidenceSummary(s,now-1,bank).total,0);
  assert.equal(confidenceSummary({...s,attempts:[{...a,viewed:false},b]},now+1,bank).total,0);
});

test('Only selected reasons get repair steps and per-question notes survive duplicate legacy attempt IDs',()=>{
  const titles = new Set();
  for (const code of Object.keys(ERROR_CODES)) {
    const recipe = repairRecipe(code);
    assert.ok(recipe.action.trim() && recipe.check.endsWith('?'));
    titles.add(recipe.title);
  }
  assert.equal(titles.size,Object.keys(ERROR_CODES).length);
  const a = recordAttempt(fresh(),bank[0],{at:now,choice:0,attemptId:'shared'});
  const s = recordAttempt(a,bank[1],{at:now,choice:0,attemptId:'shared'});
  assert.equal(s.attempts[0].errorCode,'Y');
  for (const code of [s.attempts[0].reportedError,'grammar','unknown','toString',['K'],null]) {
    assert.equal(repairRecipe(code),null);
  }
  assert.equal(setRepairNote(s,'shared','ambiguous'),s);
  assert.equal(setRepairNote(s,undefined,'ignored'),s);
  const noted = setRepairNote(s,'shared','  '+ 'ğ'.repeat(550)+'  ','q1');
  assert.equal(s.attempts[1].repairNote,undefined);
  assert.equal(noted.attempts[0].repairNote,undefined);
  assert.equal(recover(noted).attempts[1].repairNote,'ğ'.repeat(500));
  assert.deepEqual(setRepairNote(noted,'shared','   ','q1').attempts,s.attempts);
  assert.deepEqual(summarize(noted,bank,now),summarize(s,bank,now));
});

test('An optional cue and response are bounded, may be cleared, and leave legacy schedules untouched',()=>{
  const old = {...fresh(),config:defaults,completed:{1:['lesson']},notes:{1:'okuma'}};
  delete old.learning;
  const s = recover(old);
  assert.equal(s.config.planVersion,1);
  assert.deepEqual(s.learning,{intention:null,lessons:{},pendingWords:{}});
  const p = setIntention(s,{cue:'  Kahvaltıdan sonra  ',response:'  İki kartı sözlü yanıtlayacağım. '});
  assert.deepEqual(recover(p).learning.intention,{cue:'Kahvaltıdan sonra',response:'İki kartı sözlü yanıtlayacağım.'});
  assert.equal(setIntention(p,{cue:' ',response:'Bir soru'}),p);
  const bounded = setIntention(p,{cue:'ç'.repeat(150),response:'ı'.repeat(200)});
  assert.deepEqual(bounded.learning.intention,{cue:'ç'.repeat(120),response:'ı'.repeat(160)});
  assert.deepEqual(setIntention(p,null),s);
});

test('Revealing a word without an answer locks the miss across a filter change, direction change and backup',()=>{
  const s = fresh();
  let pending = beginWordRetrieval(s,'V001',{method:'miss',direction:'tr-en',at:now});
  pending = beginWordRetrieval(pending,'V002',{method:'spoken',direction:'en-tr',at:now});
  assert.deepEqual(s.learning.pendingWords,{});
  assert.equal(beginWordRetrieval(pending,'V001',{method:'typed',direction:'en-tr',at:now}),pending);
  const saved = recover(pending);
  assert.deepEqual(saved.reviews,{});
  assert.deepEqual(saved.learning.pendingWords.V001,{method:'miss',direction:'tr-en'});
  const graded = recordWordRetrieval(saved,'V001',3,{at:now,method:'typed',direction:'en-tr'});
  assert.deepEqual(graded.reviews.V001,{
    grade:0,stage:0,count:1,lastAt:iso(now),due:iso(now+10*minute),method:'miss',direction:'tr-en'
  });
  assert.deepEqual(graded.learning.pendingWords,{V002:{method:'spoken',direction:'en-tr'}});
  const spoken = recordWordRetrieval(graded,'V002',2,{at:now});
  assert.deepEqual([spoken.reviews.V002.grade,spoken.reviews.V002.method,spoken.reviews.V002.due],[2,'spoken',iso(now+day)]);
  assert.deepEqual(spoken.learning.pendingWords,{});
  assert.equal(spoken.attempts.length,0);
  assert.deepEqual(recover(spoken).reviews,spoken.reviews);
});

test('Card evidence keeps the original scheduler and cannot postpone a retry or grant credit by omission',()=>{
  let current = fresh(), reference = fresh();
  for (const [offset,score,mode] of [[0,3,undefined],[minute,3,'typed'],[10*minute,2,'spoken'],
      [day+10*minute,3,'typed'],[2*day,1,'spoken'],[3*day,2,'typed']]) {
    current = recordWordRetrieval(current,'V176',score,{at:now+offset,method:mode});
    reference = recordReview(reference,'V176',mode ? score : 0,{at:now+offset});
    const {method,direction,...review} = current.reviews.V176;
    assert.equal(direction,'en-tr');
    assert.equal(method,mode || 'miss');
    assert.deepEqual(review,reference.reviews.V176);
  }
  assert.equal(recordWordRetrieval(current,'V176',3,{at:now,method:'typed'}),current);
  for (const id of ['V000','V177','q0','constructor',null]) {
    assert.equal(beginWordRetrieval(current,id,{method:'typed'}),current);
    assert.equal(recordWordRetrieval(current,id,3,{method:'typed'}),current);
  }
});

test('All 30 authored prompts rotate after 1, 7 and 21 days without changing scored practice or exam results',()=>{
  const ids = new Set(), prompts = new Set(), baseline = fresh();
  let s = baseline;
  assert.deepEqual(dueLessons(s,lessons,now),[]);
  for (const key of Object.keys(TYPES)) {
    const items = lessons[key].transferChecks;
    assert.equal(items.length,3,key);
    for (const [i,check] of items.entries()) {
      assert.equal(check.id,key+'-'+(i+1));
      for (const field of ['prompt','answer','explanation','focus']) {
        assert.ok(typeof check[field] === 'string' && check[field].trim(),check.id+'/'+field);
      }
      assert.notEqual(check.prompt,lessons[key].transfer.stem);
      assert.notEqual(check.answer,check.explanation);
      ids.add(check.id); prompts.add(check.prompt);
      const at = now+[0,1,8][i]*day, due = now+[1,8,29][i]*day;
      const before = lessonStatus(s,key,items,at);
      assert.equal(before.check,check);
      assert.ok(before.ready && !before.repeated);
      assert.deepEqual([before.attempts,before.seen,before.distinct,before.stage],[i,i,i,i]);
      s = recordLessonCheck(s,key,items,{id:check.id,method:'spoken',at,grade:2});
      const next = lessonStatus(s,key,items,due-1);
      assert.deepEqual([next.ready,next.due,next.lastGrade],[false,iso(due),2]);
      assert.equal(recordLessonCheck(s,key,items,{id:next.check.id,method:'typed',at:due-1,grade:2}),s);
    }
    const again = lessonStatus(s,key,items,now+29*day);
    assert.ok(again.ready && again.repeated);
    assert.equal(again.check.id,key+'-1');
    assert.deepEqual([again.attempts,again.seen,again.distinct,again.stage],[3,3,3,3]);
  }
  assert.equal(ids.size,30);
  assert.equal(prompts.size,30);
  assert.deepEqual(dueLessons(s,lessons,now+29*day-1),[]);
  assert.deepEqual(dueLessons(s,lessons,now+29*day),Object.keys(TYPES));
  const repeated = grade(recover(s),type+'-1',2,now+29*day);
  const after = status(repeated,now+29*day);
  assert.deepEqual([after.attempts,after.seen,after.distinct,after.stage,after.due],[4,3,3,3,iso(now+50*day)]);
  assert.deepEqual(repeated.attempts,[]);
  assert.deepEqual(repeated.reviews,{});
  assert.deepEqual(repeated.lessonsRead,[]);
  assert.deepEqual(repeated.completed,{});
  assert.deepEqual(weeklySummary(repeated,bank,now+29*day),weeklySummary(baseline,bank,now+29*day));
  assert.equal(confidenceSummary(repeated,now+29*day,bank).total,0);
});

test('Lesson reveals resume without saving the answer, adding credit, or permitting a retroactive method change',()=>{
  const id = checks[0].id, s = fresh();
  const pending = beginLessonCheck(s,type,checks,{id,at:now,method:'miss',draft:'private answer'});
  assert.deepEqual(s.learning.lessons,{});
  assert.deepEqual(pending.learning.lessons.grammar,{attempts:[],pending:{id,at:iso(now),method:'miss'}});
  const restored = recover(pending), visible = status(restored);
  assert.equal(visible.pendingMethod,'miss');
  assert.ok(visible.ready && !visible.repeated);
  assert.equal(visible.attempts,0);
  assert.deepEqual(dueLessons(restored,lessons,now),[]);
  assert.equal(beginLessonCheck(restored,type,checks,{id,at:now,method:'typed'}),restored);
  assert.equal(grade(restored,id,2,now-1),restored);
  assert.equal(grade(restored,checks[1].id,2),restored);
  const missed = grade(restored,id,2,now,'spoken');
  assert.deepEqual(missed.learning.lessons.grammar,{pending:null,attempts:[{id,at:iso(now),method:'miss',grade:0}]});
  assert.equal(grade(missed,id,2,now),missed);
  assert.equal(status(missed).distinct,0);
  assert.equal(status(missed).pendingMethod,null);
  assert.equal(status(missed).due,iso(now+10*minute));
  assert.equal(status(missed,now-1).attempts,0);
  assert.equal(status(missed,now-1).ready,false);
  assert.equal(status(missed,now+10*minute-1).ready,false);
  assert.deepEqual(dueLessons(missed,lessons,now+10*minute),[type]);
  const retry = beginLessonCheck(missed,type,checks,{id,at:now+10*minute,method:'spoken'});
  const passed = recordLessonCheck(recover(retry),type,checks,{id,grade:2,at:now+10*minute});
  const next = status(passed,now+10*minute);
  assert.equal(next.check.id,checks[1].id);
  assert.deepEqual([next.attempts,next.seen,next.distinct,next.due],[2,1,0,iso(now+10*minute+day)]);
  assert.equal(passed.learning.lessons.grammar.attempts[1].method,'spoken');
});

test('A partial response repeats its prompt after a full day and cannot become a new first try',()=>{
  const first = checks[0].id, second = checks[1].id, third = checks[2].id;
  const partial = grade(fresh(),first,1);
  assert.equal(status(partial).due,iso(now+day));
  assert.equal(status(partial).repeated,true);
  assert.equal(grade(partial,first,2,now+day-1),partial);
  assert.equal(grade(partial,second,2,now+day),partial);
  let s = grade(partial,first,2,now+day);
  s = grade(s,second,2,now+2*day);
  s = grade(s,third,2,now+9*day);
  s = grade(s,first,2,now+30*day);
  const last = status(s,now+30*day);
  assert.deepEqual([last.attempts,last.seen,last.distinct,last.stage],[5,3,2,3]);
  assert.equal(grade(s,second,3,now+51*day),s);
  assert.equal(grade(s,second,2,'2030-02-30T00:00:00Z'),s);
  assert.equal(recordLessonCheck(s,'constructor',checks,{id:second,grade:2,method:'typed'}),s);
  assert.equal(lessonStatus(s,type,[],now+51*day).ready,false);
  assert.equal(lessonStatus(s,'unknown',checks,now).check,null);
});

test('Restore recomputes spacing, quarantines corrupt optional data, and preserves valid progress on every path',()=>{
  const original = recordAttempt(fresh(),bank[0],{at:now,choice:0,confidence:3});
  const state = structuredClone(grade(original,checks[0].id,2));
  const valid = structuredClone(state.learning.lessons.grammar.attempts[0]);
  state.attempts[0].repairNote = {value:'invalid'};
  state.attempts[0].reportedError = ['B'];
  state.reviews.V001 = {due:now,method:'unsupported',direction:'other'};
  state.reviews.V002 = {lastAt:iso(now),due:iso(now+90*day),grade:3,stage:7,count:9,method:'miss',direction:'tr-en'};
  state.reviews.V003 = {lastAt:iso(now),due:iso(now+90*day),grade:3,stage:7,count:9};
  state.learning.intention = {cue:'   ',response:'incomplete'};
  state.learning.pendingWords = {V176:{direction:'tr-en',method:'typed'},V177:{direction:'tr-en',method:'typed'},V002:null};
  state.learning.lessons.grammar = {attempts:[
    valid,valid,{...valid,id:checks[1].id,at:iso(now+minute)},
    {...valid,id:checks[1].id,at:iso(now+day),grade:3},null,
    {...valid,id:checks[1].id,at:iso(now+day),grade:2,method:'miss',draft:'discard'}
  ],pending:{id:checks[2].id,at:iso(now+2*day),method:'spoken'},stage:999,distinct:3,due:now};
  state.learning.lessons.retired = {attempts:[valid]};
  state.learning.lessons.reading = {attempts:'unreadable'};
  const before = structuredClone(state);
  const local = normalizeStudy(state,null,context), imported = recover(state);
  assert.deepEqual(local,imported);
  assert.deepEqual(state,before);
  assert.deepEqual(imported.learning.pendingWords,{V176:{direction:'tr-en',method:'typed'}});
  assert.deepEqual(imported.learning.lessons,{grammar:{attempts:[
    valid,{id:checks[1].id,at:iso(now+day),method:'miss',grade:0}
  ],pending:null}});
  assert.equal(imported.learning.intention,null);
  const seen = status(imported,now+day);
  assert.deepEqual([seen.distinct,seen.seen,seen.attempts,seen.stage,seen.due],[1,2,2,0,iso(now+day+10*minute)]);
  assert.deepEqual(imported.attempts,original.attempts);
  assert.deepEqual(imported.reviews.V001,{due:iso(now)});
  assert.deepEqual(imported.reviews.V002,{...state.reviews.V002,due:iso(now+10*minute),stage:0,grade:0});
  assert.deepEqual(imported.reviews.V003,state.reviews.V003);
  assert.ok(imported.unreadableHistory.some(r=>r.id==='V002' && r.value?.grade===3));
  assert.equal(confidenceSummary(imported,now,bank).highWrong,1);
  for (const kind of ['intention','lessonCheck','lessonChecks','pendingWord','wordReview','repairNote','reportedError']) {
    assert.ok(imported.unreadableHistory.some(row=>row.kind===kind),kind);
  }
  assert.deepEqual(recover(imported),imported);
  for (const bad of [42,'bad',[],{lessons:true,pendingWords:'bad'}]) {
    const clean = recover({...original,learning:bad});
    assert.deepEqual(clean.learning,fresh().learning);
    assert.deepEqual(clean.attempts,original.attempts);
  }
  const limit = 8640000000000000;
  const edge = normalizeStudy({...original,reviews:{V001:{lastAt:limit,due:limit,grade:3,method:'miss'}},
    learning:{lessons:{grammar:{attempts:[{...valid,at:limit}]}}}},null,context);
  assert.equal(edge.reviews.V001,undefined);
  assert.equal(status(edge).attempts,0);
  assert.equal(edge.unreadableHistory.length,2);
  assert.deepEqual(edge.attempts,original.attempts);
});

test('A cloud backup must still fit the account size limit after preserving unreadable entries',()=>{
  const s = {...fresh(),notes:{1:''}};
  s.learning.lessons.grammar = {attempts:[false,false,false]};
  s.notes[1] = 'x'.repeat(4194304-Buffer.byteLength(JSON.stringify(s))-1);
  assert.ok(Buffer.byteLength(JSON.stringify(s))<4194304);
  assert.equal(parseBackup(backup(s),context,true),null);
  assert.equal(parseBackup(backup(s),context,false).progress.unreadableHistory.length,3);
});
