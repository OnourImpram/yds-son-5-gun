// Practice judgments, plans and repairs stay separate from scored question attempts.
// No storage or DOM access. Only an explicit correction note persists as free text
// on a question. Typed answers and spoken responses are never retained here.
import {
  TYPES, ERROR_CODES, attemptObservations, isWordId, recordReview, studyTimestamp
} from './engine.js';

const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const validType = type => typeof type === 'string' && Object.hasOwn(TYPES,type);
const attempted = method => method === 'typed' || method === 'spoken';
const validMethod = method => attempted(method) || method === 'miss';
const validDirection = direction => direction === 'en-tr' || direction === 'tr-en';
const boundedText = (text,limit) => typeof text === 'string' ? [...text.trim()].slice(0,limit).join('') : '';
const iso = ms => new Date(ms).toISOString();
const learningOf = state => ({intention:null,lessons:{},pendingWords:{},...state.learning});
const confidenceLabels = ['Düşük','Orta','Yüksek'];

// These are ordered confidence labels, not probabilities. Determine first exposure
// before filtering by help, confidence, model answers, or membership of today's bank.
export function confidenceSummary(state, now = Date.now(), bank) {
  const questions = bank == null ? null : new Map(bank.map(q=>[q.id,q]));
  const groups = confidenceLabels.map((label,i)=>({level:i+1,label,total:0,correct:0,accuracy:null}));
  const highWrongAttempts = [], lowCorrectAttempts = [];
  let total = 0;
  for (const {a,first} of attemptObservations(state,now)) {
    if (!first || (a.first !== undefined && a.first !== true) || a.mode === 'review' ||
        a.hinted || a.assisted || a.viewed === false || a.submitted === false ||
        ![1,2,3].includes(a.confidence) || typeof a.correct !== 'boolean' ||
        !validType(a.type) || typeof a.questionId !== 'string' || !a.questionId.trim() ||
        !Number.isInteger(a.choice) || a.choice < 0 || a.choice >= 5) continue;
    const q = questions?.get(a.questionId);
    if (questions && (!q || q.type !== a.type || a.choice >= q.options.length ||
        a.correct !== (q.answer === a.choice))) continue;
    const group = groups[a.confidence-1];
    total++;
    group.total++;
    if (a.correct) group.correct++;
    if (a.confidence === 3 && !a.correct) highWrongAttempts.push(a);
    if (a.confidence === 1 && a.correct) lowCorrectAttempts.push(a);
  }
  for (const group of groups) if (group.total) group.accuracy = group.correct/group.total;
  return {total,groups,highWrong:highWrongAttempts.length,lowCorrect:lowCorrectAttempts.length,
    highWrongIds:highWrongAttempts.map(a=>a.questionId),lowCorrectIds:lowCorrectAttempts.map(a=>a.questionId),
    highWrongAttempts,lowCorrectAttempts};
}

// These strategies respond only to a reason the learner selected. A question's
// type or the legacy errorCode suggestion cannot establish why it was missed.
const recipes = {
  K:{title:'Kalıbı cümlede dene',action:'Boşluğu kendi sözcüğünle doldur. Sonra iki adayı da cümleye yerleştir.',
    check:'Hangisi yanındaki sözcükle doğal bir kalıp kuruyor?'},
  Y:{title:'Ana cümleyi bul',action:'Ara sözleri kapat. Ana özneyle yüklemi eşleştir.',
    check:'Eylemi kim, ne zaman yapıyor?'},
  B:{title:'İki yargıyı karşılaştır',action:'Her yargıyı birkaç sözcükle özetle.',
    check:'İkinci yargı ilkini açıklıyor mu, ondan sonuç mu çıkarıyor, yoksa beklentiyi mi bozuyor?'},
  A:{title:'Anlamın sınırını kontrol et',action:'Miktar, olumsuzluk ve kesinlik bildiren ifadeleri bul.',
    check:'Seçtiğin şık bunlardan hangisini değiştirdi?'},
  G:{title:'Cümleleri birbirine bağla',action:'Zamirin yerine gönderme yaptığı ifadeyi koy.',
    check:'Önceki ve sonraki cümle hâlâ birbirine bağlanıyor mu?'},
  O:{title:'Metindeki kanıtı göster',action:'Yanıtını destekleyen en kısa ifadeyi metinde bul.',
    check:'Seçtiğin şık bu ifadenin ötesinde ne söylüyor?'},
  Z:{title:'Takıldığın adımı belirle',action:'İki seçenek arasında kalırsan ayırıcı kanıtı ara. Bulamazsan soruyu işaretleyip geç.',
    check:'Geri döndüğünde hangi ifadeyi kontrol edeceksin?'},
  D:{title:'İşaretlediğin seçeneği doğrula',action:'Soru kökünün ne istediğini kendi sözlerinle söyle.',
    check:'Seçtiğin yanıtla işaretlediğin harf eşleşiyor mu?'}
};
export function repairRecipe(reportedError) {
  return typeof reportedError === 'string' && Object.hasOwn(ERROR_CODES,reportedError)
    ? {...recipes[reportedError]} : null;
}

export function setRepairNote(state,attemptId,text,questionId) {
  if (typeof attemptId !== 'string' || !attemptId.trim() || typeof text !== 'string') return state;
  // IDs are unique per question in the backup format. Never change an ambiguous row.
  const matches = state.attempts.filter(a=>a.id === attemptId && (questionId == null || a.questionId === questionId));
  if (matches.length !== 1) return state;
  const note = boundedText(text,500);
  const row = matches[0];
  if ((row.repairNote || '') === note) return state;
  const updated = {...row};
  if (note) updated.repairNote = note;
  else delete updated.repairNote;
  return {...state,attempts:state.attempts.map(a=>a === row ? updated : a)};
}

function readIntention(raw) {
  const cue = boundedText(raw?.cue,120), response = boundedText(raw?.response,160);
  return cue && response ? {cue,response} : null;
}
export function setIntention(state,plan) {
  const intention = readIntention(plan);
  if (!intention && plan !== null) return state;
  return {...state,learning:{...learningOf(state),intention}};
}

// A reveal commits the mode of recall before feedback. Changing pages, direction,
// or reloading cannot turn an unanswered reveal into independent retrieval.
export function beginWordRetrieval(state,id,{method,direction,at=Date.now()}={}) {
  const learning = learningOf(state);
  if (typeof id !== 'string' || !isWordId(id) || learning.pendingWords[id] ||
      !Number.isFinite(studyTimestamp(at)) || studyTimestamp(at) < studyTimestamp(state.reviews?.[id]?.lastAt)) return state;
  const pending = {method:attempted(method)?method:'miss',direction:validDirection(direction)?direction:'en-tr'};
  return {...state,learning:{...learning,pendingWords:{...learning.pendingWords,[id]:pending}}};
}

export function recordWordRetrieval(state,id,grade,{method,direction,at=Date.now()}={}) {
  if (typeof id !== 'string' || !isWordId(id) || ![0,1,2,3].includes(grade)) return state;
  const learning = learningOf(state), pending = learning.pendingWords[id];
  const evidence = pending || {method,direction};
  const mode = attempted(evidence.method) ? evidence.method : 'miss';
  const next = recordReview(state,id,mode === 'miss' ? 0 : grade,{at});
  if (next === state) return state;
  const pendingWords = {...learning.pendingWords};
  delete pendingWords[id];
  const review = {...next.reviews[id],method:mode,direction:validDirection(evidence.direction)?evidence.direction:'en-tr'};
  return {...next,reviews:{...next.reviews,[id]:review},learning:{...learning,pendingWords}};
}

// These are scheduling heuristics, not estimated forgetting rates. A miss gives
// another try on the same prompt in 10 minutes. A partial response retries in a
// day. An unaided self-rating rotates to the next prompt after 1, 7 or 21 days.
// Once all three prompts are familiar, further cycles are retrieval practice.
const day = 86400000, retry = 10*60000, intervals = [day,7*day,21*day];
const promptCount = 3;
const checkId = (type,index) => type+'-'+(index+1);

// Replay the short log rather than trusting stored counts, due dates or stages.
// A prompt earns first-try credit at most once, even after the rotation wraps.
// A pending reveal is resumable but earns no credit until explicitly rated.
function readLesson(type,raw,now,rejected) {
  const attempts = [], seen = new Set();
  let pending = null, index = 0, due = null, stage = 0, distinct = 0, future = false;
  function reject(value) {
    rejected?.push({kind:'lessonCheck',type,value});
  }
  function readEvent(event,graded) {
    const time = studyTimestamp(event?.at);
    if (!object(event) || event.id !== checkId(type,index) || !validMethod(event.method) ||
        !Number.isFinite(time) || (due !== null && time < due) ||
        (graded && ![0,1,2].includes(event.grade))) {
      reject(event);
      return null;
    }
    if (time > now) { future = true; return null; }
    const normalized = {id:event.id,at:iso(time),method:event.method};
    if (graded) {
      normalized.grade = attempted(event.method) ? event.grade : 0;
      if (normalized.grade !== event.grade) reject(event);
    }
    return normalized;
  }
  if (raw != null && !object(raw)) reject(raw);
  if (raw?.attempts != null && !Array.isArray(raw.attempts)) reject(raw.attempts);
  for (const entry of Array.isArray(raw?.attempts) ? raw.attempts : []) {
    const event = readEvent(entry,true);
    if (future) break;
    if (!event) continue;
    attempts.push(event);
    const unaided = event.grade === 2;
    if (unaided && !seen.has(event.id)) distinct++;
    seen.add(event.id);
    if (unaided) index = (index+1)%promptCount;
    stage = unaided ? Math.min(stage+1,intervals.length) : 0;
    due = Date.parse(event.at) + (event.grade === 0 ? retry : event.grade === 1 ? day : intervals[stage-1]);
  }
  if (!future && raw?.pending != null) pending = readEvent(raw.pending,false);
  const id = checkId(type,index);
  return {row:{attempts,pending},id,due,stage,distinct,seen:seen.size,repeated:seen.has(id),future};
}

export function lessonStatus(state,type,checks,now=Date.now()) {
  const time = studyTimestamp(now);
  const raw = validType(type) ? state.learning?.lessons?.[type] : null;
  const {row,id,due,stage,distinct,seen,repeated,future} = readLesson(type,raw,time);
  const check = validType(type) && Array.isArray(checks) ? checks.find(c=>c?.id===id) || null : null;
  const ready = !!check && !future && Number.isFinite(time) && (due === null || time >= due);
  return {check,ready,stage,distinct,seen,repeated,due:due === null ? null : iso(due),
    attempts:row.attempts.length,lastGrade:row.attempts.at(-1)?.grade ?? null,pendingMethod:row.pending?.method ?? null};
}

// A never-started lesson has no outstanding debt. Only show actual due dates.
export function dueLessons(state,lessons,now=Date.now()) {
  return Object.keys(TYPES).map(type=>({type,...lessonStatus(state,type,lessons?.[type]?.transferChecks,now)}))
    .filter(item=>item.ready && item.due).sort((a,b)=>a.due.localeCompare(b.due)).map(item=>item.type);
}

function updateCheck(state,type,checks,{id,method,at=Date.now(),grade},reveal) {
  const status = lessonStatus(state,type,checks,at);
  if (!status.ready || status.check.id !== id || (reveal && status.pendingMethod) ||
      (!reveal && ![0,1,2].includes(grade))) return state;
  const learning = learningOf(state), attempts = learning.lessons[type]?.attempts || [];
  const mode = status.pendingMethod || (attempted(method) ? method : 'miss');
  const event = {id,method:mode,at:iso(studyTimestamp(at))};
  const row = reveal ? {attempts,pending:event}
    : {attempts:[...attempts,{...event,grade:mode === 'miss' ? 0 : grade}],pending:null};
  return {...state,learning:{...learning,lessons:{...learning.lessons,[type]:row}}};
}
export function beginLessonCheck(state,type,checks,response={}) {
  return updateCheck(state,type,checks,response,true);
}
export function recordLessonCheck(state,type,checks,response={}) {
  return updateCheck(state,type,checks,response,false);
}

// Older study files have no learning section. Preserve valid scored history
// even if an optional note, self-rating, or ungraded reveal is unreadable.
export function restoreLearning(state) {
  const raw = state.learning, rejected = [];
  const learning = {intention:readIntention(raw?.intention),lessons:{},pendingWords:{}};
  if (raw != null && !object(raw)) rejected.push({kind:'learning',value:raw});
  if (raw?.intention != null && !learning.intention) rejected.push({kind:'intention',value:raw.intention});
  if (raw?.lessons != null && !object(raw.lessons)) rejected.push({kind:'lessonChecks',value:raw.lessons});
  for (const [type,data] of Object.entries(object(raw?.lessons) ? raw.lessons : {})) {
    if (!validType(type)) { rejected.push({kind:'lessonChecks',type,value:data}); continue; }
    const {row} = readLesson(type,data,Infinity,rejected);
    if (row.attempts.length || row.pending) learning.lessons[type] = row;
  }
  if (raw?.pendingWords != null && !object(raw.pendingWords)) rejected.push({kind:'pendingWords',value:raw.pendingWords});
  for (const [id,pending] of Object.entries(object(raw?.pendingWords) ? raw.pendingWords : {})) {
    if (isWordId(id) && validDirection(pending?.direction) && validMethod(pending?.method)) {
      learning.pendingWords[id] = {method:pending.method,direction:pending.direction};
    } else rejected.push({kind:'pendingWord',id,value:pending});
  }
  const attempts = state.attempts.map((a,index)=>{
    const row = {...a};
    if (a.repairNote != null) {
      const text = boundedText(a.repairNote,500);
      if (text) row.repairNote = text;
      else delete row.repairNote;
      if (typeof a.repairNote !== 'string') rejected.push({kind:'repairNote',index,value:a.repairNote});
    }
    if (a.reportedError != null && !repairRecipe(a.reportedError)) {
      rejected.push({kind:'reportedError',index,value:a.reportedError});
      delete row.reportedError;
    }
    return row;
  });
  const reviews = Object.fromEntries(Object.entries(state.reviews).map(([id,review])=>{
    if (!isWordId(id)) return [id,review];
    const row = {...review};
    // A v6 review has no method and keeps its original date. Only an explicit
    // "miss" contradicting its saved grade or interval needs correction.
    if (row.method === 'miss') {
      const due = row.lastAt == null ? row.due : iso(studyTimestamp(row.lastAt)+retry);
      if (row.grade !== 0 || row.stage !== 0 || due !== row.due) {
        rejected.push({kind:'wordReview',id,value:review});
        Object.assign(row,{grade:0,stage:0,due});
      }
    }
    for (const [key,valid] of [['method',validMethod],['direction',validDirection]]) {
      if (row[key] != null && !valid(row[key])) {
        rejected.push({kind:'wordReview',id,field:key,value:row[key]});
        delete row[key];
      }
    }
    return [id,row];
  }));
  const out = {...state,learning,attempts,reviews};
  if (rejected.length) out.unreadableHistory = [
    ...(Array.isArray(state.unreadableHistory) ? state.unreadableHistory : []), ...rejected
  ];
  return out;
}
