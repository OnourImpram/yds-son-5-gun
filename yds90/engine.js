/** YDS learning rules. Functions return new state objects and never access storage. */
export const TYPES = Object.freeze({
  vocab: 'Kelime', grammar: 'Dil bilgisi', cloze: 'Cloze test', sentence: 'Cümle tamamlama',
  translation: 'Çeviri', reading: 'Okuma', dialogue: 'Diyalog', restatement: 'Yakın anlam',
  paragraph: 'Paragraf tamamlama', irrelevant: 'Anlam bütünlüğünü bozan cümle'
});
const INSTRUCTIONS = {
  vocab:'Bağlamdaki anlama en uygun seçeneği işaretle.',
  grammar:'Cümleyi hem yapı hem anlam bakımından en iyi tamamlayan seçeneği işaretle.',
  cloze:'Parçayı bütünüyle oku ve belirtilen boşluk için uygun seçeneği işaretle.',
  sentence:'Verilen cümleyi anlam ve yapı bakımından en uygun biçimde tamamla.',
  translation:'Kaynak cümlenin anlamını diğer dilde en iyi koruyan seçeneği işaretle.',
  reading:'Yanıtını pasajdaki bilgi ve çıkarımlara dayandır.',
  dialogue:'Boşluğu her iki konuşma sırasına uygun biçimde tamamla.',
  restatement:'Verilen cümleyle anlamca en yakın seçeneği işaretle.',
  paragraph:'Boşluğa paragrafın anlam akışını sağlayan cümleyi getir.',
  irrelevant:'Çıkarıldığında paragrafın anlam bütünlüğünü sağlayan cümlenin numarasını seç.'
};
const SOURCE_TYPES = {
  kelime: 'vocab', 'dil bilgisi': 'grammar', cloze: 'cloze', 'cümle tamamlama': 'sentence',
  çeviri: 'translation', okuma: 'reading', diyalog: 'dialogue', 'yakın anlam': 'restatement',
  'paragraf tamamlama': 'paragraph', 'anlam bütünlüğünü bozan cümle': 'irrelevant', 'anlam bütünlüğü': 'irrelevant'
};
export const ERROR_CODES = Object.freeze({
  K: 'Kelime ve kalıp', Y: 'Dil bilgisi ve yapı', B: 'Bağlaç ve mantık', A: 'Anlam kapsamı',
  G: 'Gönderim ve akış', O: 'Metinde kanıt', Z: 'Süre yönetimi', D: 'Dikkat veya işaretleme'
});
const DEFAULT_ERROR = {vocab:'K',grammar:'Y',cloze:'B',sentence:'B',translation:'A',reading:'O',dialogue:'G',restatement:'A',paragraph:'G',irrelevant:'G'};
const DAY = 86400000;
const MINUTE = 60000;
const INTERVALS = [1,3,7,14,30,60,90];
const zone = 'Europe/Istanbul';
const istanbulDate = new Intl.DateTimeFormat('sv-SE', {timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
const istanbulTime = new Intl.DateTimeFormat('sv-SE', {timeZone:zone,hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
const own = (obj,key) => obj != null && Object.hasOwn(obj,key);
const identifier = id => typeof id === 'string' && !!id.trim() && !['__proto__','constructor','prototype'].includes(id);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function iso(value = Date.now()) {
  const date = new Date(value);
  if (Number.isNaN(+date)) throw new RangeError('Geçersiz tarih veya saat.');
  return date.toISOString();
}
function civil(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const ms = Date.parse(value + 'T12:00:00.000Z');
  return Number.isFinite(ms) && iso(ms).slice(0,10) === value ? ms : NaN;
}
export const isStudyDate = value => Number.isFinite(civil(value));
export const studyDate = (value = Date.now()) => istanbulDate.format(new Date(value));
const shiftDate = (date,days) => iso(civil(date) + days*DAY).slice(0,10);
function dayStart(date) {
  // Istanbul is east of UTC. Read its offset on the requested date, independent of the browser zone.
  const utc = civil(date) - DAY/2;
  const [hours,minutes] = istanbulTime.format(utc).split(':').map(Number);
  return utc - (hours*60+minutes)*MINUTE;
}
// Numeric backups must round-trip through the same four-digit ISO years as
// string backups. Otherwise a legitimate Date limit can overflow on scheduling.
const earliestStudyTime = Date.parse('0000-01-01T00:00:00Z'), latestStudyTime = Date.parse('9999-12-31T23:59:59.999Z');
const studyTime = ms => ms >= earliestStudyTime && ms <= latestStudyTime ? ms : NaN;
function timestamp(value) {
  if (typeof value === 'number' || value instanceof Date) return studyTime(+new Date(value));
  if (typeof value !== 'string' || !isStudyDate(value.slice(0,10))) return NaN;
  if (value.length === 10) return studyTime(dayStart(value));
  if (!/^T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)$/i.test(value.slice(10))) return NaN;
  return studyTime(Date.parse(value));
}
export {timestamp as studyTimestamp};
function bounded(value, fallback, min, max) {
  const numeric = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '');
  const n = numeric && Number.isFinite(Number(value)) ? Math.round(Number(value)) : fallback;
  return Math.max(min,Math.min(max,n));
}
// Keep legacy dates/word assignments when any work already refers to the original calendar.
export function planVersion(state) {
  const version = state?.config?.planVersion;
  if (version === 1 || version === 2) return version;
  if (state?.run?.origin || state?.lastRun?.origin) return 1;
  return [state?.completed,state?.notes,state?.dailyVocabs].some(rows => Object.keys(rows || {}).length) ? 1 : 2;
}
export function createProgress(config = {}) {
  const startDate = isStudyDate(config.startDate) ? config.startDate : studyDate();
  return {config:{...config,planVersion:planVersion({config}),startDate,
    dailyMinutes:bounded(config.dailyMinutes,60,10,240),target:bounded(config.target,90,0,100)},
    attempts:[],reviews:{},completed:{},learning:{intention:null,lessons:{},pendingWords:{}}};
}

// Invalid entries remain available in the private backup. Unknown historical question IDs are allowed.
export function restoreHistory(state,bank = []) {
  const questions = new Map(bank.map(q=>[q.id,q])), rejected = [], unique = new Set();
  const attempts = [], reviews = [];
  let changed = false;
  if (!Array.isArray(state.attempts)) rejected.push({kind:'attempts',value:state.attempts});
  if (!isRecord(state.reviews)) rejected.push({kind:'reviews',value:state.reviews});
  for (const [index,row] of (Array.isArray(state.attempts) ? state.attempts : []).entries()) {
    const q = questions.get(row?.questionId), at = timestamp(row?.at);
    const key = row?.id == null ? null : JSON.stringify([row.questionId,row.id]);
    if (!isRecord(row) || !identifier(row.questionId) || !own(TYPES,row.type)
      || (key && (!identifier(row.id) || unique.has(key))) || !Number.isFinite(at)
      || typeof row.correct !== 'boolean' || (row.choice === null ? row.correct :
        !Number.isInteger(row.choice) || row.choice < 0 || row.choice >= (q?.options.length ?? 5))
      || (q && (q.type !== row.type || row.correct !== (row.choice === q.answer)))
      || ['hinted','assisted','viewed'].some(k=>row[k]!=null && typeof row[k] !== 'boolean')
      || (row.confidence != null && ![0,1,2,3].includes(row.confidence))
      || (row.elapsedMs != null && (!Number.isFinite(row.elapsedMs) || row.elapsedMs < 0))) {
      rejected.push({kind:'attempt',index,value:row});
      continue;
    }
    if (key) unique.add(key);
    const when = iso(at);
    if (row.at !== when) changed = true;
    attempts.push(row.at === when ? row : {...row,at:when});
  }
  for (const [id,row] of Object.entries(isRecord(state.reviews) ? state.reviews : {})) {
    const due = timestamp(row?.due), last = timestamp(row?.lastAt);
    if (!identifier(id) || !isRecord(row) || !Number.isFinite(due)
      || (row.lastAt != null && (!Number.isFinite(last) || last > due))
      || (row.stage != null && (!Number.isInteger(row.stage) || row.stage < 0 || row.stage > INTERVALS.length))
      || (row.grade != null && ![0,1,2,3].includes(row.grade))
      || (row.count != null && (!Number.isSafeInteger(row.count) || row.count < 0))) {
      rejected.push({kind:'review',id,value:row});
      continue;
    }
    const normalized = {...row,due:iso(due)};
    if (row.lastAt != null) normalized.lastAt=iso(last);
    if (normalized.due !== row.due || normalized.lastAt !== row.lastAt) changed = true;
    reviews.push([id,normalized]);
  }
  if (!rejected.length && !changed) return state;
  const result = {...state,attempts,reviews:Object.fromEntries(reviews)};
  if (rejected.length) result.unreadableHistory = [
    ...(Array.isArray(state.unreadableHistory) ? state.unreadableHistory : []), ...rejected
  ];
  return result;
}

export function buildBank(assessment, extra = {}, enrichment = {}) {
  const bank = [], ids = new Set();
  function add(item, source, form = null, passage = '', groupId = null) {
    let type = own(TYPES,item.type) ? item.type : SOURCE_TYPES[item.type];
    if (item.type==='kelime ve dil bilgisi') type=/^(vocabulary|phrasal)/.test(item.skill) ? 'vocab' : 'grammar';
    if (ids.has(item.id)) throw new Error('Yinelenen soru kimliği: ' + item.id);
    if (!identifier(item.id) || !own(TYPES,type) || !Array.isArray(item.options) || !Number.isInteger(item.answer)
      || !item.options[item.answer] || item.explanations?.length !== item.options.length) throw new Error('Eksik soru: ' + item.id);
    if (groupId && (typeof passage!=='string' || !passage.trim())) throw new Error('Eksik pasaj: ' + groupId);
    ids.add(item.id);
    const instruction = type==='grammar' && item.stem.split('----').length===3 ?
      'İlk boşluğa eğik çizgiden önceki, ikinci boşluğa sonraki ifadeyi yerleştir. İki boşluğa da uyan seçeneği işaretle.' : INSTRUCTIONS[type];
    bank.push({...item,type,label:TYPES[type],instruction,source,form,passage:passage || '',groupId:passage ? groupId : null});
  }
  for (const item of assessment.diagnostic) add(item,'diagnostic');
  for (const daily of Object.values(assessment.daily)) for (const item of daily) add(item,'daily');
  for (const group of assessment.simulation.groups) for (const item of group.questions) {
    add(item,'simulation','A',group.passage,(group.passage || ['cloze','okuma'].includes(item.type)) ? group.id : null);
  }
  for (const item of extra.questions || []) add(item,item.form ? 'simulation' : 'practice',item.form || null,extra.passages?.[item.groupId],item.groupId);
  for (const item of enrichment.confusions || []) add({...item,type:'vocab'},'confusion');
  return bank;
}
export function simulationForms(bank=[]) {
  const counts = new Map();
  for (const q of bank) if (q.form) counts.set(q.form,1+(counts.get(q.form) || 0));
  return [...counts.keys()].filter(form=>counts.get(form)===80).sort();
}
export function dueReviews(state, now = Date.now()) {
  const time = +new Date(now);
  return Object.entries(state.reviews || {}).map(([id,row])=>[id,timestamp(row?.due)])
    .filter(([,due])=>due<=time).sort(([a,x],[b,y])=>x-y || a.localeCompare(b)).map(([id])=>id);
}
/** Grade: 0 failed, 1 effortful/assisted, 2 independent, 3 easy independent. */
export function recordReview(state,id,grade,{at = Date.now(),hinted = false} = {}) {
  if (!identifier(id) || !Number.isInteger(grade) || grade<0 || grade>3) throw new RangeError('Kart ve 0–3 arası değerlendirme gerekli.');
  const previous = state.reviews?.[id] || {};
  const time = timestamp(at), scheduled = timestamp(previous.due);
  const when = iso(time);
  if (time < timestamp(previous.lastAt)) return state;
  const effective = hinted ? Math.min(1,grade) : grade;
  let stage = bounded(previous.stage,0,0,INTERVALS.length), due = scheduled;
  if (effective===0) {stage=0; due=time+10*MINUTE;}
  else if (effective===1) {stage=0; due=time+(hinted ? 30*MINUTE : DAY);}
  else if (!(time<scheduled)) {
    stage = Math.min(INTERVALS.length,stage+1);
    due = time + INTERVALS[stage-1]*DAY*(effective===3 ? 1.25 : 1);
  }
  // An early retry cannot move a pending retrieval later or count as another interval.
  if (effective>0 && time<scheduled) due=Math.min(scheduled,due);
  return {...state,reviews:{...state.reviews,[id]:{stage,grade:effective,lastAt:when,due:iso(due),count:(previous.count || 0)+1}}};
}
const elapsed = ms => Number.isFinite(ms) && ms>=0 ? Math.round(ms) : 0;
const assisted = a => Boolean(a.hinted || a.assisted);
function hasReview(state,id,now) {
  const row = state.reviews?.[id];
  return !!row && (row.lastAt==null || timestamp(row.lastAt)<=now);
}
const routine = q => !q.form && q.source!=='diagnostic' && q.source!=='simulation';
function exposedBefore(state,id,time,blank=false) {
  const when = timestamp(state.exposed?.[id]);
  return when<time || (!blank && when===time);
}
/** Retries with the same attemptId are idempotent. An explicit null is a submitted blank. */
export function recordAttempt(state, question, response = {}) {
  const {choice,hinted = false,mode = 'practice',at = Date.now(),attemptId} = response;
  if (response.submitted === false) return state;
  if (choice !== null && (!Number.isInteger(choice) || choice < 0 || choice >= question.options.length)) throw new RangeError('Seçenek geçersiz.');
  const previous = state.attempts || [];
  if (attemptId && previous.some(a => a.id === attemptId && a.questionId===question.id)) return state;
  const when = iso(timestamp(at)), correct = choice === question.answer, helped = Boolean(hinted || response.assisted);
  const confidence = choice !== null && [0,1,2,3].includes(response.confidence) ? response.confidence : null;
  const elapsedMs = elapsed(Number(response.elapsedMs ?? Number(response.timeSpent || 0)*1000));
  // Preserve v6 suggestions for compatibility. Only reportedError records a learner's attribution.
  const errorCode = correct ? null : own(ERROR_CODES,response.errorCode) ? response.errorCode : choice === null ? 'Z' : DEFAULT_ERROR[question.type];
  const first = !previous.some(a=>a.questionId===question.id) && !exposedBefore(state,question.id,Date.parse(when),choice===null);
  const attempt = {id:attemptId || question.id + '/' + when + '/' + previous.length,questionId:question.id,type:question.type,choice,
    correct,viewed:choice !== null || response.viewed !== false,first,assisted:helped,hinted:helped,mode,at:when,confidence,elapsedMs,errorCode};
  const next = {...state,attempts:[...previous,attempt]};
  // A never-opened mock item is a miss in the denominator, not a failed recall.
  if (!attempt.viewed) return next;
  const grade = !correct ? 0 : helped || confidence === 0 || confidence === 1 ? 1 : confidence === 3 ? 3 : 2;
  return recordReview(next,question.id,grade,{at:when,hinted:helped});
}

// Rebuild first exposure in chronological order even for imported, out-of-order histories.
// Restrict only after identifying firsts, so last week's items do not look new this week.
function observations(state,now) {
  const end = +new Date(now), seen = new Set();
  const rows = (Array.isArray(state.attempts) ? state.attempts : [])
    .map(a=>({a,time:timestamp(a?.at)})).filter(r=>r.time<=end);
  rows.sort((x,y)=>x.time-y.time);
  for (const row of rows) {
    const {a,time} = row;
    row.first = !seen.has(a.questionId) && !exposedBefore(state,a.questionId,time,a.choice===null);
    seen.add(a.questionId);
  }
  return rows;
}
export {observations as attemptObservations};
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a,b)=>a-b), mid = Math.floor(sorted.length/2);
  return (sorted[mid]+sorted[(sorted.length-1)-mid])/2;
}
function priorFor(state,type) {
  const row = state.config?.baselineByType?.[type];
  if (!Number.isSafeInteger(row?.total) || row.total<=0 || !Number.isSafeInteger(row.correct)
    || row.correct<0 || row.correct>row.total) return {weight:0,errors:0};
  const weight = Math.min(3,row.total*0.25);
  return {weight,errors:weight*(1-row.correct/row.total)};
}
function statistics(state,bank,now,rows) {
  const byType = Object.fromEntries(Object.keys(TYPES).map(type => [type,{
    total:0,correct:0,accuracy:null,priority:0,available:0,observed:0,blanks:0,remainingNew:0,medianMs:null
  }]));
  const periods = new Map(Object.keys(TYPES).map(type=>[type,[]]));
  const end = +new Date(now), history = new Map();
  let firstTotal=0,firstCorrect=0,repeatTotal=0,assistedTotal=0,blankTotal=0,remainingNew=0;
  for (const {a,time,first} of rows) {
    const skill = byType[a.type];
    if (!skill) continue;
    history.set(a.questionId,{a,time});
    if (assisted(a)) assistedTotal++;
    if (!first) repeatTotal++;
    if (a.choice === null) blankTotal++;
    if (!first || assisted(a)) continue;
    firstTotal++; skill.total++;
    if (a.correct) {firstCorrect++; skill.correct++;}
    if (a.choice === null) {skill.blanks++; continue;}
    skill.observed++;
    if (a.elapsedMs>=1000 && a.elapsedMs<=15*MINUTE) periods.get(a.type).push(a.elapsedMs);
  }
  for (const q of bank) {
    const skill = byType[q.type];
    if (!skill) continue;
    skill.available++;
    if (routine(q) && !hasReview(state,q.id,end) && !history.has(q.id) && !exposedBefore(state,q.id,end)) {
      skill.remainingNew++; remainingNew++;
    }
  }
  // Count each recent unresolved error once. Blank submissions do not diagnose a skill.
  const recent = {};
  for (const {a,time} of history.values()) {
    const age = (end-time)/DAY;
    if (!a.correct && a.choice!==null && age<8) {
      recent[a.type] = (recent[a.type] || 0) + (a.confidence===3 && !assisted(a) ? 1.5 : 1)/(1+age);
    }
  }
  for (const [type,s] of Object.entries(byType)) {
    s.recentMiss = !!recent[type];
    s.accuracy = s.total ? s.correct/s.total : null;
    const times = periods.get(type).slice(-12);
    if (times.length>=3) s.medianMs = median(times);
    const prior = priorFor(state,type);
    const errorEstimate = (s.observed-s.correct+1+prior.errors)/(s.observed+2+prior.weight);
    const targetGap = Math.max(0,bounded(state.config?.target,90,0,100)/100 - (1-errorEstimate));
    s.priority = errorEstimate + 0.16/Math.sqrt(s.observed+1) + Math.min(0.25,(recent[type] || 0)*0.05) + targetGap*0.18;
  }
  return {firstTotal,firstCorrect,firstAccuracy:firstTotal ? firstCorrect/firstTotal : null,repeatTotal,
    assistedTotal,blankTotal,remainingNew,byType};
}
export function summarize(state,bank=[],now=Date.now()) {
  return {...statistics(state,bank,now,observations(state,now)),dueCount:dueReviews(state,now).length};
}
function tie(seed,id) {
  let h = 2166136261;
  for (const c of String(seed) + '/' + id) h = Math.imul(h ^ c.charCodeAt(0),16777619);
  h = Math.imul(h ^ (h >>> 16),0x7feb352d);
  h = Math.imul(h ^ (h >>> 15),0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0)/4294967296;
}
// Return selected items from each passage contiguously and in source order.
function passageOrder(bank,selected) {
  const ids = new Set(selected.map(q=>q.id)), groups = new Map();
  for (const q of bank) if (q.groupId && ids.has(q.id)) {
    if (!groups.has(q.groupId)) groups.set(q.groupId,[]);
    groups.get(q.groupId).push(q);
  }
  return selected.flatMap(q=>{
    if (!q.groupId) return [q];
    const group = groups.get(q.groupId) || [];
    groups.delete(q.groupId);
    return group;
  });
}
function reviewPriority(a) {
  if (!a) return 0;
  if (!a.correct && a.choice!==null && a.confidence===3 && !assisted(a)) return 4;
  if (!a.correct) return 3;
  if (assisted(a) || a.confidence===0 || a.confidence===1) return 2;
  return 1;
}
function latestById(rows) {
  return new Map(rows.map(({a})=>[a.questionId,a]));
}
function orderedReviews(bank,state,now,latest) {
  const questions = new Map(bank.map(q=>[q.id,q]));
  return dueReviews(state,now).filter(id=>questions.has(id) && latest.get(id)?.viewed!==false
    && (routine(questions.get(id)) || latest.has(id)))
    .sort((a,b)=>reviewPriority(latest.get(b))-reviewPriority(latest.get(a))).map(id=>questions.get(id));
}
/** Only an explicit review may return previously answered items from a protected set. */
export function reviewQuestions(bank,state,{count=20,now=Date.now()}={}) {
  const rows = observations(state,now);
  const due = orderedReviews(bank,state,now,latestById(rows));
  return passageOrder(bank,due.slice(0,bounded(count,20,0,due.length)));
}
export function selectDiagnostic(bank,state,{count=20,now=Date.now()}={}) {
  const items = bank.filter(q=>q.source==='diagnostic');
  const answered = new Map();
  for (const {a} of observations(state,now)) if (a.choice!==null) answered.set(a.questionId,(answered.get(a.questionId) || 0)+1);
  const pending = items.filter(q=>!answered.has(q.id));
  const pool = pending.length ? pending : items;
  const n = bounded(count,20,0,pool.length);
  if (n===pool.length) return pool;
  // Short initial sessions should not consist almost entirely of the grammar section.
  const used = {}, selected = [];
  for (let i=0;i<n;i++) {
    const next = pool.filter(q=>!selected.includes(q)).sort((a,b)=>
      (used[a.type] || 0)-(used[b.type] || 0) || (answered.get(a.id) || 0)-(answered.get(b.id) || 0))[0];
    selected.push(next);
    used[next.type]=(used[next.type] || 0)+1;
  }
  return selected;
}
/**
 * A type is a hard filter for manual drills. A focus is a soft quota in a mixed plan.
 * Prefer scheduled retrieval to early repetition and spread new items over remaining days.
 */
export function selectPractice(bank,state,{count=10,type,focusType,strategy='mixed',newLimit,now=Date.now(),seed=studyDate(now)}={}) {
  const pool = bank.filter(q=>routine(q) && (!type || q.type===type));
  const n = bounded(count,10,0,pool.length);
  if (!n) return [];
  const rows = observations(state,now), latest = latestById(rows);
  const stats = statistics(state,[],now,rows).byType, due = new Set(dueReviews(state,now));
  const exposureCounts = new Map(), end = +new Date(now);
  for (const {a} of rows) exposureCounts.set(a.questionId,(exposureCounts.get(a.questionId) || 0)+1);
  const buckets = {fresh:[],due:[],early:[]};
  for (const q of pool) {
    const last = latest.get(q.id);
    const bucket = due.has(q.id) ? 'due' : !last && !hasReview(state,q.id,end) && !exposedBefore(state,q.id,end) ? 'fresh' : 'early';
    const age = last ? Math.min(1,Math.max(0,(end-new Date(last.at))/(14*DAY))) : 0;
    const urgency = bucket==='due' ? reviewPriority(last)*0.55 + Math.min(0.5,(end-new Date(state.reviews[q.id].due))/(7*DAY)) : 0;
    const score = stats[q.type].priority + urgency + age*0.5 + tie(seed,q.id)*0.34
      - Math.log1p(exposureCounts.get(q.id) || 0)*0.13;
    buckets[bucket].push({q,score});
  }
  const planned = newLimit != null;
  const dayIndex = Math.round((civil(studyDate(now))-civil(state.config?.startDate))/DAY)+1;
  if (newLimit == null && !type && dayIndex>=1 && dayIndex<=90) {
    const daysLeft = 91-dayIndex-[...mockSchedule(state,bank).keys()].filter(d=>d>dayIndex).length;
    newLimit = Math.ceil(buckets.fresh.length/daysLeft);
  }
  let budget = bounded(newLimit,Math.ceil(n*0.6),0,n);
  if ((n>1 || !planned) && buckets.due.some(({q})=>reviewPriority(latest.get(q.id))>=2)) budget=Math.min(budget,n-1);
  // A budget is a soft cap. Do not fill an under-supplied first session with early repeats.
  const freshCount = Math.min(buckets.fresh.length,Math.max(budget,n-buckets.due.length));
  const dueCount = Math.min(buckets.due.length,n-freshCount);
  const target = !type && own(TYPES,focusType) ? Math.ceil(n*(strategy==='focus' ? 0.55 : 0.25)) : 0;
  const selected = [], used = {}, passages = new Set();
  for (let i=0;i<n;i++) {
    const needDue = Math.ceil((i+1)*dueCount/n) > Math.ceil(i*dueCount/n);
    const bucket = needDue ? buckets.due : i-Math.ceil(i*dueCount/n)<freshCount ? buckets.fresh : buckets.early;
    let best = -1, highest = -Infinity;
    for (let j=0;j<bucket.length;j++) {
      const {q,score} = bucket[j], taken = used[q.type] || 0;
      const focus = q.type===focusType && taken<target;
      const urgent = i===0 && needDue && reviewPriority(latest.get(q.id))>=3;
      const rank = score + (urgent ? 5 : 0) + (focus ? 3 : -0.75*taken) + (q.groupId && passages.has(q.groupId) ? 0.45 : 0);
      if (rank>highest) {highest=rank; best=j;}
    }
    if (best<0) break;
    const [{q}] = bucket.splice(best,1);
    selected.push(q);
    if (q.groupId) passages.add(q.groupId);
    used[q.type]=(used[q.type] || 0)+1;
  }
  return passageOrder(pool,selected);
}
export function buildSimulation(bank,state,{form='B'} = {}) {
  const questions = bank.filter(q => q.form === form);
  if (!form || questions.length !== 80) throw new RangeError('80 soruluk eksiksiz deneme formu bulunamadı.');
  const seen = new Set((state.attempts || []).filter(a => a.viewed !== false).map(a => a.questionId));
  for (const [id,at] of Object.entries(state.exposed || {})) if (Number.isFinite(timestamp(at))) seen.add(id);
  return {form,durationMinutes:180,questions:questions.map(q => ({...q,seen:seen.has(q.id)})),seenCount:questions.filter(q => seen.has(q.id)).length};
}
function taskDone(state,day,taskId) {
  const entry = state.completed?.[day];
  if (Array.isArray(entry)) return entry.includes(taskId);
  if (own(entry,taskId)) return Boolean(entry[taskId]);
  return Boolean(state.completed?.[day+':'+taskId]);
}

export function completeTask(state,day,taskId,done=true) {
  if (!Number.isInteger(Number(day)) || Number(day)<1 || Number(day)>90 || !identifier(taskId)) throw new RangeError('Gün veya görev geçersiz.');
  const old = state.completed?.[day];
  const entries = Array.isArray(old) ? Object.fromEntries(old.map(id=>[id,true])) : old;
  return {...state,completed:{...state.completed,[day]:{...entries,[taskId]:Boolean(done)}}};
}
const PHASES = [
  {start:1,end:10,name:'Tanılama ve temel',goal:'Kararını belirleyen sözcüğü, yapıyı veya metin kanıtını göster.'},
  {start:11,end:28,name:'Yapı ve anlam',goal:'Seçimden önce cümlenin iskeletini ve mantık bağını kur.'},
  {start:29,end:48,name:'Çıkarım ve aktarım',goal:'Aynı kuralı farklı bir metin veya soru türünde yeniden uygula.'},
  {start:49,end:68,name:'Karışık ve süreli çalışma',goal:'İki yakın seçenek arasında karar vermek için metinden gerekçe getir.'},
  {start:69,end:84,name:'Deneme ve hata onarımı',goal:'İlk yanıtları, süreyi ve önce görülen maddeleri ayrı incele.'},
  {start:85,end:90,name:'Son pekiştirme',goal:'Tekrarlayan hata örüntüsüne kısa, bağımsız geri çağırmayla dön.'}
];
const EMPHASIS = ['vocab','grammar','translation','restatement','reading','cloze','sentence','dialogue','paragraph','irrelevant'];
const PRACTICE = {
  vocab:'Sözcüğü görmeden boşluğa bir anlam öner. İki seçenek arasındaki eşdizim farkını yaz.',
  grammar:'Çekimli yüklemleri işaretle. Özne-yüklem ve zaman ilişkisini seçenekleri açmadan kur.',
  cloze:'Tüm parçayı bir kez oku. Boşluktan önce ve sonra ilişkiyi belirleyen iki ipucunu bul.',
  sentence:'İlk parçanın mantık yönünü adlandır. Seçtiğin ikinci parçayla tek bir cümle oku.',
  translation:'İki dilde özne, zaman, olumsuzluk ve kiplik eşleşmesini sırayla denetle.',
  reading:'Sorunun istediği bilgiyi bir satırda yaz. Yanıtı destekleyen cümleyi pasajda göster.',
  dialogue:'Boşluktan sonraki tepkinin neyi varsaydığını yaz. Önceki konuşmacıya geri dön.',
  restatement:'Ana önermeyi özne, koşul ve kapsam bileşenlerine ayır. Bunları koruyan ifadeyi seç.',
  paragraph:'Boşluktan önce ve sonra ortak gönderimi bul. Seçeneği yerine koyarak iki geçişi oku.',
  irrelevant:'Her cümleyi üç sözcükle özetle. Birini çıkarınca komşuların nasıl bağlandığını denetle.'
};
const REFLECT = [
  'Bugün bir çeldiriciyi inandırıcı yapan sözcüğü ve onu eleyen kanıtı yan yana yaz.',
  'Yanlış bir seçeneği tek değişiklikle doğru hâle getir ve hangi anlamın değiştiğini yaz.',
  'Dünkü bir yanlışın açıklamasını kapat. Doğru gerekçeyi bir cümlede yeniden kur.',
  'En uzun süren maddede takıldığın kararı ve sonraki denemede arayacağın ipucunu yaz.',
  'Bir maddede ilk tahmininle son kararını karşılaştır. Fikri değiştiren metin parçasını yaz.',
  'Bir kuralı kendi özgün örneğine uygula. Örneğin koşulunu veya kipliğini değiştirip tekrar oku.',
  'Bu hafta yinelenen tek hatayı seç. Gelecek soruda uygulayacağın kontrolü tek cümlede yaz.'
];
const dailyTasks = ['review','lesson','practice','reflect'];
export function mockSchedule(state,bank) {
  const forms = simulationForms(bank);
  if (planVersion(state)===1) return new Map([[45,'A'],[80,'B']].filter(([,f])=>forms.includes(f)));
  const days = [[],[45],[45,80],[28,56,80],[24,45,64,80]][forms.length]
    || forms.map((_,i)=>Math.round(80*(i+1)/forms.length));
  return new Map(forms.map((f,i)=>[days[i],f]));
}
const wordId = id => /^V\d{3}$/.test(id) && Number(id.slice(1))>=1 && Number(id.slice(1))<=176;
export {wordId as isWordId};
function assignedWords(day,mocks) {
  if (mocks.has(day)) return [];
  const index = day-[...mocks.keys()].filter(d=>d<day).length, regular = 90-mocks.size;
  const through = n => Math.floor(n*176/regular);
  return Array.from({length:through(index)-through(index-1)},(_,i)=>'V'+String(through(index-1)+i+1).padStart(3,'0'));
}
export function calendarSummary(state,bank=[],now=Date.now()) {
  const date = studyDate(now), start = createProgress(state.config).config.startDate;
  const index = 1+Math.round((civil(date)-civil(start))/DAY), day = bounded(index,1,1,90);
  const status = index<1 ? 'before' : index>90 ? 'after' : 'active';
  const mocks = mockSchedule(state,bank);
  const statuses = {};
  let completeDays=0,startedDays=0,missedDays=0,partial=null,latest=null;
  for (let d=1;d<=90;d++) {
    const ids = mocks.has(d) ? ['simulation'] : dailyTasks;
    const done = ids.filter(id=>taskDone(state,d,id)).length;
    statuses[d] = done===ids.length ? 'complete' : done ? 'partial' : 'pending';
    if (done) startedDays++;
    if (done===ids.length) completeDays++;
    else if (d<index) {
      missedDays++; latest=d;
      if (done) partial=d;
    }
  }
  return {date,day,status,statuses,completeDays,startedDays,missedDays,resumeDay:partial || latest};
}
function focusFor(state,stats,rotation,available) {
  const ordered = [...EMPHASIS.slice(rotation),...EMPHASIS.slice(0,rotation)];
  const types = ordered.filter(type=>!available.size || available.has(type));
  const ranked = types.slice().sort((a,b)=>stats[b].priority-stats[a].priority);
  const target = bounded(state.config?.target,90,0,100)/100;
  const weak = ranked.find(type=>{
    const s=stats[type];
    return s.observed>s.correct && (s.recentMiss || (s.observed>=3 && s.correct/s.observed<target));
  });
  if (weak) {
    const s=stats[weak];
    return {type:weak,reason:TYPES[weak]+' türünde ipucusuz ilk seçimlerinden '+s.correct+' / '+s.observed+' tanesi doğru. Boş bırakılan sorular bu karşılaştırmaya girmiyor.'};
  }
  const baseline = ranked.find(type=>!stats[type].observed && priorFor(state,type).errors>0);
  if (baseline) return {type:baseline,reason:'Önceki sınav kaydın '+TYPES[baseline].toLocaleLowerCase('tr')+' çalışmasına öncelik veriyor. Yeni sorularla bu türü yeniden ölç.'};
  const type = types.find(t=>!stats[t].observed) || types[0] || ordered[0];
  return {type,reason:stats[type].observed ?
    'Farklı soru türlerine düzenli dönmek için bu sette '+TYPES[type].toLocaleLowerCase('tr')+' çalış.' :
    'Bu türde henüz bağımsız bir seçim kaydın yok. İlk soruyu ipucu açmadan dene.'};
}
function practiceMinutesPerItem(type,stats) {
  const typical = stats[type].medianMs;
  if (!typical) return type==='reading' ? 3 : 2.25;
  return Math.max(1.5,Math.min(4,typical/MINUTE));
}
/** Day 1..90. Use past answers plus today's diagnostic, keeping a started lesson stable. */
export function dayPlan(day,state,bank=[],now=Date.now()) {
  day=Number(day);
  if (!Number.isInteger(day) || day<1 || day>90) throw new RangeError('Gün 1–90 arasında olmalı.');
  const cfg = createProgress(state.config).config, date = shiftDate(cfg.startDate,day-1);
  const phase = PHASES.find(p => day<=p.end), mocks = mockSchedule(state,bank);
  const form = mocks.get(day), isSimulation = !!form, wordIds = assignedWords(day,mocks);
  const start = dayStart(date), cutoff = Math.min(+new Date(now),dayStart(shiftDate(date,1))-1);
  const diagnosticIds = new Set(bank.filter(q=>q.source==='diagnostic').map(q=>q.id));
  const pool = bank.filter(routine), available = new Set(pool.map(q=>q.type));
  const history = observations(state,cutoff);
  const eligible = history.filter(({a,time})=>time<start || diagnosticIds.has(a.questionId));
  const stats = statistics(state,bank,cutoff,eligible);
  const remaining = history.length===eligible.length ? stats.remainingNew : statistics(state,bank,cutoff,history).remainingNew;
  const legacy = planVersion(state)===1, offset=(day-1)%EMPHASIS.length;
  const adaptive = !isSimulation && (legacy ? day%4===0 || day===1 || day===89 : day%2===1);
  const rotation = legacy ? (offset+Math.floor((day-1)/10)*3)%EMPHASIS.length :
    (1+Math.floor((day-1)/2)-[...mocks.keys()].filter(d=>d<day && d%2===0).length)%EMPHASIS.length;
  const focus = focusFor(state,stats.byType,offset,available);
  const type = adaptive ? focus.type : EMPHASIS[rotation];
  const strategy = adaptive ? 'focus' : 'mixed';
  const reason = isSimulation ? 'Süreyi ve boş bıraktığın soruları, doğru sayından ayrı değerlendir.' : adaptive ? focus.reason :
    'Bugün '+TYPES[type].toLocaleLowerCase('tr')+' dersinden sonra farklı soru türlerini bir arada çöz.';
  const minutes=cfg.dailyMinutes;
  const task = (id,kind,label,duration,extra={}) => ({id,kind,label,minutes:duration,type,...extra,done:taskDone(state,day,id)});
  let tasks;
  if (isSimulation) {
    tasks=[task('simulation','simulation','Form '+form+' · 80 soruyu tek oturumda çöz. Süreyi başlatmadan önce 180 dakika ayır.',180,{form,count:80})];
  } else {
    const r=Math.max(wordIds.length,2,Math.round(minutes*0.16)), l=Math.max(2,Math.round(minutes*(day<29 ? 0.26 : 0.18)));
    const f=Math.max(1,Math.round(minutes*0.11)), p=minutes-r-l-f;
    const remainingDays = 91-day-[...mocks.keys()].filter(d=>d>=day).length;
    const due = new Set(dueReviews(state,cutoff));
    const dueCount = pool.filter(q=>due.has(q.id)).length;
    const demand = Math.min(80,pool.length || 80,Math.max(1,Math.floor(p/practiceMinutesPerItem(type,stats.byType))));
    // Leave fresh material for later days, including when dailyMinutes is very large.
    const reserve = Math.min(2,Math.floor(remaining/remainingDays))*(remainingDays-1);
    const count = Math.min(demand,Math.max(1,dueCount+remaining-reserve));
    const share = count===1 ? (day%3===0 ? 0 : 1) : Math.min(count-1,Math.ceil(count*0.65));
    const newLimit = Math.min(share,Math.ceil(remaining/remainingDays));
    const graded = state.dailyVocabs?.[day];
    const cards = new Set([...wordIds,...due,...(Array.isArray(graded) ? graded : [])].filter(wordId));
    const cardCount = Math.max(wordIds.length,Math.min(cards.size,Math.floor(r/1.25)));
    let practice = adaptive ? PRACTICE[type] : 'Karma sette her sorunun türünü belirle. Önce kararını ver, sonra açıklamadaki kanıtla karşılaştır.';
    if (count<demand) practice+=' Kalan sürede çeldiricileri tek tek ele ve iki soruyu kendi cümlelerinle yeniden kur.';
    tasks = [
      task('review','review',wordIds.join(', ')+' için İngilizce karşılıkları hatırla. Kalan sürede vadesi gelen kartlara dön.',r,{wordIds,count:cardCount}),
      task('lesson','lesson',TYPES[type]+' dersindeki örneği çöz ve gerekçeni örnek çözümle karşılaştır.',l),
      task('practice','practice',practice,p,{count,strategy,focusType:type,newLimit}),
      task('reflect','reflect',REFLECT[(day-1)%7],f)
    ];
    if (mocks.has(day-1)) tasks[3].label='Form '+mocks.get(day-1)+' üzerinde iki zor soruya dön. Yanıtını değiştirecek kanıtı ve süreyi nasıl kullandığını yaz.';
  }
  return {day,date,wordIds,phase:phase.name,phaseStart:phase.start,phaseEnd:phase.end,focus:phase.goal,type,lesson:type,
    title:isSimulation?'Tam deneme · Form '+form:TYPES[type]+' · '+phase.name,adaptive,isSimulation,strategy,reason,
    minutes:tasks.reduce((s,t)=>s+t.minutes,0),tasks};
}
function diagnosticResult(bank,rows) {
  const ids = new Set(bank.filter(q=>q.source==='diagnostic').map(q=>q.id)), done = new Set();
  let independent=0,correct=0;
  for (const {a,first} of rows) {
    if (!ids.has(a.questionId) || a.choice===null || done.has(a.questionId)) continue;
    done.add(a.questionId);
    if (!first || assisted(a)) continue;
    independent++;
    if (a.correct) correct++;
  }
  return {total:ids.size,completed:done.size,independent,correct};
}
function nextSet(state,bank,stats,diagnostic,due,latest,now) {
  const minutes = createProgress(state.config).config.dailyMinutes;
  const maxCount = bounded(Math.floor(minutes/2.25),5,1,20);
  const repair = due.filter(q=>reviewPriority(latest.get(q.id))>=2);
  if (repair.length) {
    const count = Math.min(repair.length,maxCount);
    const high = repair.filter(q=>reviewPriority(latest.get(q.id))===4).length;
    return {mode:'review',type:null,count,title:'Önce zorlandığın sorulara dön',
      reason:high ? 'Yüksek güvenle yanlış yanıtladığın '+high+' sorunun tekrar zamanı geldi. Çeldiriciyi eleyen kanıtı ara.' :
        repair.length+' soruda yanıldın, boş bıraktın, ipucu aldın ya da düşük güven bildirdin. Açıklamayı görmeden yeniden çöz.',
      action:count+' soruyu tekrarla'};
  }
  const pending = diagnostic.total-diagnostic.completed;
  const observed = Object.values(stats.byType).reduce((sum,s)=>sum+s.observed,0);
  if (pending && (diagnostic.completed || observed<8)) {
    const count = Math.min(pending,maxCount);
    return {mode:'diagnostic',type:null,count,title:diagnostic.completed?'Taramaya devam et':'Düzeyini yokla',
      reason:diagnostic.completed ? diagnostic.total+' tarama sorusundan '+pending+' tanesi bekliyor. İlk seçimlerini ipucu açmadan yap.' :
        'Farklı türlerde sorular çöz. Sonuçların bugünkü dersin ve soru setinin seçimine yön verir.',
      action:count+' tarama sorusu çöz'};
  }
  const pool = bank.filter(routine), available = new Set(pool.map(q=>q.type));
  const day = calendarSummary(state,bank,now).day;
  const {type,reason} = focusFor(state,stats.byType,(day-1)%EMPHASIS.length,available);
  const count = Math.min(pool.length,maxCount,Math.max(1,Math.floor(minutes*0.55/practiceMinutesPerItem(type,stats.byType))));
  return {mode:'adaptive',type,count,title:TYPES[type]+' odaklı pratik',reason,action:count+' soruluk seti aç'};
}
/** Seven Istanbul calendar days, inclusive of today. First credit is determined over all history. */
export function weeklySummary(state,bank=[],now=Date.now()) {
  const endDate = studyDate(now), startDate = shiftDate(endDate,-6), start = dayStart(startDate);
  const days = Array.from({length:7},(_,i)=>({date:shiftDate(startDate,i),total:0,firstTotal:0,firstCorrect:0}));
  const byDate = new Map(days.map(day=>[day.date,day]));
  const rows = observations(state,now), latest = latestById(rows);
  const stats = statistics(state,bank,now,rows), diagnostic = diagnosticResult(bank,rows);
  const due = orderedReviews(bank,state,now,latest);
  const dueWords = dueReviews(state,now).filter(wordId).length;
  let total=0,firstTotal=0,firstCorrect=0,repeatTotal=0,assistedTotal=0,blankTotal=0,highConfidenceErrors=0,elapsedMs=0;
  for (const {a,first,time} of rows) {
    if (time<start) continue;
    const day = byDate.get(studyDate(time));
    if (!day) continue;
    total++; day.total++;
    elapsedMs+=elapsed(a.elapsedMs);
    if (a.choice===null) blankTotal++;
    if (!first) repeatTotal++;
    if (assisted(a)) {assistedTotal++; continue;}
    if (a.choice!==null && !a.correct && a.confidence===3) highConfidenceErrors++;
    if (!first) continue;
    firstTotal++; day.firstTotal++;
    if (a.correct) {firstCorrect++; day.firstCorrect++;}
  }
  return {startDate,endDate,days,total,activeDays:days.filter(day=>day.total).length,firstTotal,firstCorrect,
    firstAccuracy:firstTotal ? firstCorrect/firstTotal : null,repeatTotal,assistedTotal,blankTotal,
    highConfidenceErrors,elapsedMs,dueQuestions:due.length,dueWords,remainingNew:stats.remainingNew,diagnostic,
    recommendation:nextSet(state,bank,stats,diagnostic,due,latest,now)};
}

export function bridgePlan(date,state) {
  const config=state.config || {}, today=civil(date), end=civil(config.startDate)+89*DAY, exam=civil(config.examDate);
  if (!(end < today && today < exam)) return null;
  const daysToExam=Math.round((exam-today)/DAY);
  return {date,day:Math.round((today-end)/DAY),daysToExam,title:'Sınava kadar pekiştirme',
    focus:daysToExam<=2?'Kısa bir tekrar yap. Daha önce yanıldığın beş sözcüğü veya anlam ayrımını gözden geçir.':'Vadesi gelen kartları hatırla ve hata günlüğünden iki maddede gerekçeyi yeniden kur.'};
}
