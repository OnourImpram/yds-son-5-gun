// Session rules shared by the screen, local restores, cloud loads and JSON imports.
// No storage, DOM or network access in this module.
import * as engine from './engine.js';
import {restoreLearning} from './learning-psychology.js';

const minute = 60000;
export const modes = Object.freeze({
  review:'Soru tekrarı', adaptive:'Uyarlamalı set', diagnostic:'Düzey taraması',
  endurance:'Süreli pratik', simulation:'Tam deneme'
});
const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const validTime = value => (typeof value === 'string' || typeof value === 'number') &&
  Number.isFinite(+new Date(value));
const nonnegative = value => Number.isFinite(value) && value >= 0;
const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
const forbidden = new Set(['__proto__','constructor','prototype','toString','valueOf']);
const privateKeys = ['role','roles','isAdmin','is_admin','user_id','owner_id'];

export function validDocument(value) {
  // The RPC accepts profile/progress objects only. Reject malformed input before
  // opening the confirmation dialog or substituting it for the current document.
  function safe(v, depth = 0) {
    if (depth > 30) return false;
    if (typeof v === 'number') return Number.isFinite(v);
    if (!v || typeof v !== 'object') return true;
    return Object.entries(v).every(([key,item]) => !forbidden.has(key) && safe(item,depth+1));
  }
  return object(value) && privateKeys.every(k => !Object.hasOwn(value,k)) && safe(value);
}

export function blankAnswer() {
  return {choice:null,confidence:null,flag:false,hinted:false,submitted:false,ms:0};
}

export function answerFor(run, id) {
  return run.answers[id] || (run.answers[id] = blankAnswer());
}

export function timerText(ms, countdown = false) {
  const s = Math.max(0, (countdown ? Math.ceil : Math.floor)((Number(ms) || 0)/1000));
  const pad = n => String(n).padStart(2,'0');
  return s >= 3600 ? `${Math.floor(s/3600)}:${pad(Math.floor(s/60)%60)}:${pad(s%60)}`
    : `${Math.floor(s/60)}:${pad(s%60)}`;
}

export function clockValue(run, since = 0, now = Date.now()) {
  if (!run) return 0;
  // A simulation has one absolute deadline including time outside the app.
  if (run.mode === 'simulation') return Math.max(0,run.deadline-now);
  const used = run.activeMs + (since && !run.paused ? Math.max(0,now-since) : 0);
  return run.mode === 'endurance' ? Math.max(0,run.limitMinutes*minute-used) : used;
}

export function captureRun(run, since, now = Date.now()) {
  if (!run || !since || run.paused) return;
  const remaining = run.limitMinutes ? clockValue(run,0,since) : Infinity;
  const delta = Math.min(remaining,Math.max(0,now-since));
  run.activeMs += delta;
  const answer = answerFor(run,run.ids[run.index]);
  // Reading the explanation must never lengthen the recorded answer time.
  if (!answer.submitted) answer.ms += delta;
}

export function runCounts(run) {
  const counts = {answered:0,checked:0,flagged:0,pending:0,empty:0};
  for (const id of run.ids) {
    const a = run.answers[id];
    if (a?.flag) counts.flagged++;
    if (a?.choice == null) { counts.empty++; continue; }
    counts.answered++;
    if (a.submitted) counts.checked++;
    else counts.pending++;
  }
  return counts;
}

export function nextInRun(run, filter = 'empty') {
  for (let step=1; step<=run.ids.length; step++) {
    const i = (run.index + step) % run.ids.length;
    const a = run.answers[run.ids[i]];
    if (filter === 'flag' ? a?.flag : a?.choice == null) return i;
  }
  return -1;
}

export function finalizeRun(run, questions, record, now = Date.now()) {
  let correct = 0, answered = 0;
  for (const id of run.ids) {
    const a = answerFor(run,id), q = questions.get(id);
    // A choice left on the screen at timeout is still the learner's answer.
    // Practice skips stay outside first-answer accuracy. A mock counts all blanks.
    if (!a.submitted && (a.choice != null || run.mode === 'simulation')) {
      record(q,a,run);
      a.submitted = true;
    }
    if (a.submitted && a.choice != null) {
      answered++;
      if (a.choice === q.answer) correct++;
    }
  }
  return {...run,correct,answered,endedAt:new Date(now).toISOString()};
}

export function restoreRun(source, questions, finished = false) {
  if (!source) return null;
  const r = source;
  if (!object(r) || typeof r.mode !== 'string' || !Object.hasOwn(modes,r.mode) || !Array.isArray(r.ids)
      || !integer(r.ids.length,1,80) || new Set(r.ids).size !== r.ids.length
      || !r.ids.every(id => questions.has(id)) || !integer(r.index,0,r.ids.length-1)
      || !object(r.answers) || !validTime(r.startedAt) || (finished && !validTime(r.endedAt))) return null;
  const exam = r.mode === 'simulation', timed = r.mode === 'endurance';
  if (exam && (r.ids.length !== 80 || typeof r.form !== 'string' || !r.form
      || r.ids.some(id => questions.get(id).form !== r.form))) return null;
  if (timed && !integer(r.limitMinutes,1,240)) return null;
  if (Object.keys(r.answers).some(id => !r.ids.includes(id))) return null;
  if (r.mode === 'diagnostic' && r.ids.some(id => questions.get(id).source !== 'diagnostic')) return null;
  if (['adaptive','endurance'].includes(r.mode) &&
      r.ids.some(id => questions.get(id).form || questions.get(id).source === 'diagnostic')) return null;
  const answers = {}, viewed = {};
  let correct = 0, answered = 0;
  for (const id of r.ids) {
    const raw = r.answers[id];
    if (raw != null) {
      const q = questions.get(id);
      if (!object(raw) || !(raw.choice === null || integer(raw.choice,0,q.options.length-1))
          || (raw.submitted && !finished && (exam || raw.choice === null))) return null;
      const a = {...blankAnswer(),choice:raw.choice,submitted:raw.submitted === true,
        flag:raw.flag === true, hinted:!exam && raw.hinted === true,
        confidence:integer(raw.confidence,1,3) ? raw.confidence : null,
        ms:nonnegative(raw.ms) ? raw.ms : 0};
      if (typeof raw.attemptId === 'string' && a.submitted) a.attemptId = raw.attemptId;
      if (a.submitted && a.choice != null) {
        answered++;
        if (a.choice === q.answer) correct++;
      }
      answers[id] = a;
    }
    if (r.viewed?.[id] === true || raw?.choice != null || raw?.flag || raw?.ms) viewed[id] = true;
  }
  const startedAt = new Date(r.startedAt).toISOString();
  const fixedDeadline = Date.parse(startedAt) + 180*minute;
  const deadline = exam ? (Number.isFinite(r.deadline) ? Math.min(r.deadline,fixedDeadline) : fixedDeadline) : null;
  const origin = integer(r.origin?.day,1,90) && r.origin?.taskId === (exam ? 'simulation' : 'practice')
    ? {day:r.origin.day,taskId:r.origin.taskId,kind:r.origin.taskId} : null;
  return {mode:r.mode,ids:r.ids.slice(),index:r.index,answers,viewed,origin,startedAt,
    activeMs:nonnegative(r.activeMs) ? r.activeMs : 0,paused:!exam && r.paused === true,
    limitMinutes:exam ? 180 : timed ? r.limitMinutes : 0,deadline,form:exam ? r.form : '',
    seen:integer(r.seen,0,r.ids.length) ? r.seen : 0,
    ...(finished ? {endedAt:new Date(r.endedAt).toISOString(),correct,answered} : {})};
}

function normalizeCompleted(raw) {
  const result = {};
  if (!object(raw)) return result;
  function mark(day, task) {
    if (integer(Number(day),1,90) && ['practice','simulation','lesson','reflect','review'].includes(task)) {
      (result[day] ||= {})[task] = true;
    }
  }
  for (const [key,tasks] of Object.entries(raw)) {
    if (Array.isArray(tasks)) tasks.forEach(task => mark(key,task));
    else if (object(tasks)) {
      for (const [task,done] of Object.entries(tasks)) if (done === true) mark(key,task);
    } else if (tasks === true) {
      const [day,task] = key.split(':');
      // A current day entry wins over a v4 flat key, even when set to false.
      if (!Array.isArray(raw[day]) && !(object(raw[day]) && Object.hasOwn(raw[day],task))) mark(day,task);
    }
  }
  return result;
}

export function normalizeStudy(data, profile, {defaults,questions,bank}) {
  const raw = object(data) ? data : {};
  const config = {...defaults};
  const saved = object(raw.config) ? raw.config : {};
  for (const source of [profile || {},saved]) {
    if (engine.isStudyDate(source.startDate)) config.startDate = source.startDate;
    if (source.examDate === '' || engine.isStudyDate(source.examDate)) config.examDate = source.examDate;
    if (integer(source.dailyMinutes,10,240)) config.dailyMinutes = source.dailyMinutes;
    if (integer(source.target,0,100)) config.target = source.target;
    if (object(source.baselineByType)) config.baselineByType = source.baselineByType;
  }
  // Existing 88-day card schedules must not move when additional forms are released.
  config.planVersion = engine.planVersion(raw);
  const base = engine.createProgress({...saved,...config});
  const out = {...base,...raw,config:base.config,completed:normalizeCompleted(raw.completed)};
  const rejected = [];
  if (!Array.isArray(raw.attempts)) {
    if (raw.attempts != null) rejected.push({kind:'attempts',value:raw.attempts});
    out.attempts = [];
  }
  if (!object(raw.reviews)) {
    if (raw.reviews != null) rejected.push({kind:'reviews',value:raw.reviews});
    out.reviews = {};
  }
  out.lessonsRead = [...new Set((Array.isArray(raw.lessonsRead) ? raw.lessonsRead : [])
    .filter(type => typeof type === 'string' && Object.hasOwn(engine.TYPES,type)))];
  out.dailyVocabs = Object.fromEntries(Object.entries(object(raw.dailyVocabs) ? raw.dailyVocabs : {})
    .filter(([day,ids]) => integer(+day,1,90) && Array.isArray(ids))
    .map(([day,ids]) => [day,[...new Set(ids.filter(id => typeof id === 'string' && /^V\d{3}$/.test(id)))]]));
  for (const key of ['notes','lessonNotes']) out[key] = Object.fromEntries(
    Object.entries(object(raw[key]) ? raw[key] : {}).filter(([,note]) => typeof note === 'string'));
  out.exposed = Object.fromEntries(Object.entries(object(raw.exposed) ? raw.exposed : {})
    .filter(([id,time]) => questions.has(id) && validTime(time))
    .map(([id,time]) => [id,new Date(time).toISOString()]));
  for (const key of ['run','lastRun']) {
    out[key] = restoreRun(raw[key],questions,key === 'lastRun');
    if (raw[key] && !out[key]) rejected.push({kind:key,value:raw[key]});
  }
  if (rejected.length) out.unreadableHistory = [
    ...(Array.isArray(raw.unreadableHistory) ? raw.unreadableHistory : []), ...rejected
  ];
  return restoreLearning(engine.restoreHistory(out,bank));
}

export function parseBackup(x, context, cloud = false) {
  if (!x || x.format !== 'yds90-backup' || x.version !== 1 ||
      !validDocument(x.profile) || !validDocument(x.progress)) return null;
  const p = x.progress, c = p.config;
  if (!object(c) || !engine.isStudyDate(c.startDate) ||
      (c.examDate && !engine.isStudyDate(c.examDate)) ||
      (c.dailyMinutes != null && !integer(c.dailyMinutes,10,240)) ||
      (c.target != null && !integer(c.target,0,100)) ||
      !Array.isArray(p.attempts) || !object(p.reviews) || !object(p.completed) ||
      (Object.hasOwn(x.profile,'displayName') && (typeof x.profile.displayName !== 'string' ||
        [...x.profile.displayName].length > 120))) return null;
  const bytes = value => new TextEncoder().encode(JSON.stringify(value)).length;
  if (cloud && (bytes(x.profile) > 32768 || bytes(p) > 4194304)) return null;
  const progress = normalizeStudy(p,x.profile,context);
  // Legacy reviews may have just a due date and no lastAt. The engine validates
  // those records using the same rules on all three restore paths.
  if (progress.attempts.length !== p.attempts.length ||
      Object.keys(progress.reviews).length !== Object.keys(p.reviews).length ||
      (p.run && !progress.run) || (p.lastRun && !progress.lastRun) ||
      (cloud && bytes(progress) > 4194304)) return null;
  return {profile:x.profile,progress};
}
