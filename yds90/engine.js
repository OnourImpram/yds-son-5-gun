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
function iso(value = Date.now()) {
  const date = new Date(value);
  if (Number.isNaN(+date)) throw new RangeError('Geçersiz tarih veya saat.');
  return date.toISOString();
}
const istanbulDate = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'});
function dateKey(value) { return istanbulDate.format(new Date(value)); }
function civil(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return NaN;
  const ms = Date.parse(value + 'T12:00:00.000Z');
  return Number.isFinite(ms) && iso(ms).slice(0,10) === value ? ms : NaN;
}
function bounded(value, fallback, min, max) {
  return Number.isFinite(Number(value)) && value !== null && value !== '' ? Math.max(min,Math.min(max,Math.round(Number(value)))) : fallback;
}
export function createProgress(config = {}) {
  const startDate = Number.isFinite(civil(config.startDate)) ? config.startDate : dateKey(Date.now());
  return {config:{...config,startDate,dailyMinutes:bounded(config.dailyMinutes,60,10,240),target:bounded(config.target,90,0,100)},attempts:[],reviews:{},completed:{}};
}

// Bozuk eski satırlar çalışma istatistiğine katılmaz; ham değerleri kişisel yedekte kalır.
export function restoreHistory(state) {
  const rejected = [];
  const validTime = value => (typeof value === 'string' || typeof value === 'number')
    && Number.isFinite(+new Date(value));
  const attempts = state.attempts.filter((row,index) => {
    if (row && typeof row.questionId === 'string' && row.questionId.length
      && typeof row.type === 'string' && Object.hasOwn(TYPES,row.type)
      && validTime(row.at) && typeof row.correct === 'boolean'
      && (row.choice === null || (Number.isInteger(row.choice) && row.choice >= 0))) return true;
    rejected.push({kind:'attempt',index,value:row});
    return false;
  });
  const reviews = [];
  let convertedDate = false;
  for (const [id,row] of Object.entries(state.reviews)) {
    if (!row || !validTime(row.due) || (row.lastAt != null && !validTime(row.lastAt))
      || (row.stage != null && (!Number.isInteger(row.stage) || row.stage < 0))) {
      rejected.push({kind:'review',id,value:row});
      continue;
    }
    if (typeof row.due === 'number') {
      reviews.push([id,{...row,due:iso(row.due)}]);
      convertedDate = true;
    } else {
      reviews.push([id,row]);
    }
  }
  if (!rejected.length && !convertedDate) return state;
  const result = {...state,attempts,reviews:Object.fromEntries(reviews)};
  if (rejected.length) result.unreadableHistory = [
    ...(Array.isArray(state.unreadableHistory) ? state.unreadableHistory : []), ...rejected
  ];
  return result;
}

export function buildBank(assessment, extra = {}, enrichment = {}) {
  const bank = [], ids = new Set();
  function add(item, source, form = null, passage = '', groupId = null) {
    const type = TYPES[item.type] ? item.type : SOURCE_TYPES[item.type] || (/^(vocabulary|phrasal)/.test(item.skill) ? 'vocab' : 'grammar');
    if (ids.has(item.id)) throw new Error('Yinelenen soru kimliği: ' + item.id);
    if (!item.options?.length || !Number.isInteger(item.answer) || !item.options[item.answer] || item.explanations?.length !== item.options.length) throw new Error('Eksik soru: ' + item.id);
    ids.add(item.id);
    bank.push({...item,type,label:TYPES[type],instruction:INSTRUCTIONS[type],source,form,passage:passage || '',groupId:passage ? groupId : null});
  }
  for (const item of assessment.diagnostic) add(item,'diagnostic');
  for (const daily of Object.values(assessment.daily)) for (const item of daily) add(item,'daily');
  for (const group of assessment.simulation.groups) for (const item of group.questions) add(item,'simulation','A',group.passage,group.id);
  for (const item of extra.questions || []) add(item,item.form ? 'simulation' : 'practice',item.form || null,extra.passages?.[item.groupId],item.groupId);
  for (const item of enrichment.confusions || []) add({...item,type:'vocab'},'confusion');
  return bank;
}
export function dueReviews(state, now = Date.now()) {
  const time = +new Date(now);
  return Object.entries(state.reviews || {}).filter(([,v]) => +new Date(v.due) <= time)
    .sort((a,b) => a[1].due.localeCompare(b[1].due) || a[0].localeCompare(b[0])).map(([id]) => id);
}
/** Grade: 0 failed, 1 effortful/assisted, 2 independent, 3 easy independent. */
export function recordReview(state,id,grade,{at = Date.now(),hinted = false} = {}) {
  if (!id || !Number.isInteger(grade) || grade < 0 || grade > 3) throw new RangeError('Kart ve 0–3 arası değerlendirme gerekli.');
  const previous = state.reviews?.[id] || {};
  const when = iso(at), delta = +new Date(when) - +new Date(previous.lastAt || 0);
  if (delta < 0) return state;
  const effective = hinted ? Math.min(1,grade) : grade;
  const intervals = [1,3,7,14,30,60,90];
  let stage = previous.stage || 0;
  let minutes;
  if (effective === 0) { stage = 0; minutes = 10; }
  else if (effective === 1) { stage = 0; minutes = hinted ? 30 : 1440; }
  else {
    // Same-session replays can schedule retrieval but cannot manufacture interval growth.
    const eligible = !previous.lastAt || +new Date(when) >= +new Date(previous.due);
    if (eligible) {
      stage = Math.min(intervals.length,stage+1);
      minutes = intervals[stage-1]*1440*(effective === 3 ? 1.25 : 1);
    } else {
      minutes = (+new Date(previous.due)-+new Date(when))/60000;
    }
  }
  const due = iso(+new Date(when) + minutes * 60000);
  return {...state,reviews:{...state.reviews,[id]:{stage,grade:effective,lastAt:when,due,count:(previous.count || 0)+1}}};
}
/** Retries with the same attemptId are idempotent. Null choice records a blank. */
export function recordAttempt(state, question, response = {}) {
  const {choice,hinted = false,mode = 'practice',at = Date.now(),attemptId} = response;
  if (choice !== null && (!Number.isInteger(choice) || choice < 0 || choice >= question.options.length)) throw new RangeError('Seçenek geçersiz.');
  const previous = state.attempts || [];
  if (attemptId && previous.some(a => a.id === attemptId)) return state;
  const when = iso(at), correct = choice === question.answer, assisted = Boolean(hinted || response.assisted);
  const confidence = [0,1,2,3].includes(response.confidence) ? response.confidence : null;
  const elapsedMs = Math.max(0,Number(response.elapsedMs ?? Number(response.timeSpent || 0)*1000)||0);
  const errorCode = correct ? null : Object.hasOwn(ERROR_CODES,response.errorCode) ? response.errorCode : choice === null ? 'Z' : DEFAULT_ERROR[question.type];
  const attempt = {id:attemptId || question.id + '/' + when + '/' + previous.length,questionId:question.id,type:question.type,choice,
    correct,viewed:response.viewed !== false,first:!previous.some(a => a.questionId === question.id),assisted,hinted:assisted,mode,at:when,confidence,elapsedMs,errorCode};
  const grade = !correct ? 0 : assisted || confidence === 0 || confidence === 1 ? 1 : confidence === 3 ? 3 : 2;
  return recordReview({...state,attempts:[...previous,attempt]},question.id,grade,{at:when,hinted:assisted});
}
export function summarize(state, bank = [], now = Date.now()) {
  const byType = Object.fromEntries(Object.keys(TYPES).map(type => [type,{total:0,correct:0,accuracy:null,priority:0,available:0}]));
  for (const q of bank) if (byType[q.type]) byType[q.type].available++;
  let firstTotal=0,firstCorrect=0,repeatTotal=0,assistedTotal=0;
  const seen = new Set(), recent = Object.fromEntries(Object.keys(TYPES).map(t => [t,0]));
  for (const a of state.attempts || []) {
    const first = !seen.has(a.questionId);
    seen.add(a.questionId);
    if (a.assisted || a.hinted) assistedTotal++;
    if (!first) repeatTotal++;
    if (first && !a.assisted && !a.hinted && byType[a.type]) {
      firstTotal++; byType[a.type].total++;
      if (a.correct) {firstCorrect++; byType[a.type].correct++;}
    }
    const age = (+new Date(now)-+new Date(a.at))/DAY;
    if (!a.correct && age >= 0 && age < 8 && byType[a.type]) {
      recent[a.type] += (a.confidence === 3 ? 1.5 : 1)/(1+age);
    }
  }
  for (const [type,s] of Object.entries(byType)) {
    s.accuracy = s.total ? s.correct / s.total : null;
    // Smoothed error plus uncertainty and bounded recent errors: a scheduling rule, not a score model.
    const prior = state.config?.baselineByType?.[type];
    const validPrior = Number.isInteger(prior?.total) && prior.total > 0 && Number.isInteger(prior.correct) && prior.correct >= 0 && prior.correct <= prior.total;
    const priorWeight = validPrior ? Math.min(3,prior.total*0.25) : 0;
    const priorErrors = validPrior ? priorWeight*(1-prior.correct/prior.total) : 0;
    const errorEstimate = (s.total-s.correct+1+priorErrors)/(s.total+2+priorWeight);
    const targetGap = Math.max(0,(state.config?.target ?? 90)/100 - (1-errorEstimate));
    s.priority = errorEstimate + 0.34/Math.sqrt(s.total+1) + Math.min(0.25,recent[type]*0.05) + targetGap*0.18;
  }
  return {firstTotal,firstCorrect,firstAccuracy:firstTotal ? firstCorrect/firstTotal : null,repeatTotal,assistedTotal,byType,dueCount:dueReviews(state,now).length};
}
function tie(seed,id) {
  let h = 2166136261;
  for (const c of String(seed) + '/' + id) h = Math.imul(h ^ c.charCodeAt(0),16777619);
  return ((h ^ h >>> 16) >>> 0)/4294967296;
}
/** Keep diagnostic and simulation items reserved even when the selected practice pool is empty. */
export function selectPractice(bank,state,{count=10,type,now=Date.now(),seed=dateKey(now)} = {}) {
  const scope = bank.filter(q => !type || q.type === type);
  const pool = scope.filter(q => !q.form && q.source !== 'diagnostic');
  const n = bounded(count,10,0,pool.length);
  const stats = summarize(state,bank,now).byType, due = new Set(dueReviews(state,now)), last = new Map();
  const exposures = new Map();
  for (const a of state.attempts || []) {
    last.set(a.questionId,a);
    exposures.set(a.questionId,(exposures.get(a.questionId) || 0)+1);
  }
  const selected = [], usedTypes = {}, reserved = new Set();
  // Alternate due retrieval with independent evidence, leaving room for broad skill coverage.
  for (let i=0;i<n;i++) {
    let best=null, highest=-Infinity;
    for (const q of pool) {
      if (reserved.has(q.id)) continue;
      const previous = last.get(q.id), isDue = due.has(q.id);
      const exposure = i%3 === 0 && isDue ? 5 : !previous ? 3 : isDue ? 1.2 : -1;
      const recency = previous && !previous.correct ? 0.16 : 0;
      const repeatPenalty = Math.min(0.45,Math.log1p(exposures.get(q.id) || 0)*0.12);
      const rank = exposure + stats[q.type].priority - 0.65*(usedTypes[q.type] || 0) + recency - repeatPenalty + tie(seed,q.id)*0.3;
      if (rank > highest) {best=q; highest=rank;}
    }
    if (!best) break;
    selected.push(best); reserved.add(best.id); usedTypes[best.type]=(usedTypes[best.type] || 0)+1;
  }
  // Keep selected questions from the same passage contiguous and in the original order.
  const emitted = new Set();
  return selected.flatMap(q => {
    if (!q.groupId) return [q];
    if (emitted.has(q.groupId)) return [];
    emitted.add(q.groupId);
    return pool.filter(candidate => candidate.groupId === q.groupId && reserved.has(candidate.id));
  });
}
export function buildSimulation(bank,state,{form='B'} = {}) {
  const questions = bank.filter(q => q.form === form);
  if (questions.length !== 80) throw new RangeError('80 soruluk eksiksiz deneme formu bulunamadı.');
  const seen = new Set((state.attempts || []).filter(a => a.viewed !== false).map(a => a.questionId));
  return {form,durationMinutes:180,questions:questions.map(q => ({...q,seen:seen.has(q.id)})),seenCount:questions.filter(q => seen.has(q.id)).length};
}
export function completeTask(state,day,taskId,done=true) {
  if (!Number.isInteger(Number(day)) || Number(day)<1 || Number(day)>90 || !taskId) throw new RangeError('Gün veya görev geçersiz.');
  return {...state,completed:{...state.completed,[day]:{...state.completed?.[day],[taskId]:Boolean(done)}}};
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
function weakestEligible(state,bank,date,offset) {
  const before = (state.attempts || []).filter(a => dateKey(a.at) < date);
  const stats = summarize({...state,attempts:before},bank,civil(date)).byType;
  return Object.keys(TYPES).sort((a,b) => stats[b].priority - stats[a].priority ||
    ((EMPHASIS.indexOf(a)+10-offset)%10)-((EMPHASIS.indexOf(b)+10-offset)%10))[0];
}
/** Day 1..90. An optional private baseline affects scheduling only; it never counts as a first attempt. */
export function dayPlan(day,state,bank=[]) {
  day=Number(day);
  if (!Number.isInteger(day) || day<1 || day>90) throw new RangeError('Gün 1–90 arasında olmalı.');
  const cfg = createProgress(state.config).config, date = iso(civil(cfg.startDate)+(day-1)*DAY).slice(0,10);
  const phase = PHASES.find(p => day<=p.end);
  const offset = (day-1)%EMPHASIS.length;
  const adaptive = day%4===0 || day===1 || day===89;
  const type = adaptive ? weakestEligible(state,bank,date,offset) : EMPHASIS[(offset+Math.floor((day-1)/10)*3)%EMPHASIS.length];
  const minutes=cfg.dailyMinutes;
  const task = (id,kind,label,duration,extra={}) => ({id,kind,label,minutes:duration,type,...extra,done:Boolean(state.completed?.[day]?.[id])});
  const isSimulation = day===45 || day===80;
  const form = day===45 ? 'A' : 'B';
  // Distribute the original 176 word cards across the 88 non-simulation days.
  const cardDay = day - (day>45 ? 1 : 0) - (day>80 ? 1 : 0);
  const wordIds = isSimulation ? [] : [2*cardDay-1,2*cardDay].map(n => 'V'+String(n).padStart(3,'0'));
  let tasks;
  if (isSimulation) {
    tasks=[task('simulation','simulation','Form '+form+' · 80 soruyu tek oturumda çöz. Süreyi başlatmadan önce 180 dakika ayır.',180,{form,count:80})];
  } else {
    const r=Math.max(2,Math.round(minutes*0.16)), l=Math.max(2,Math.round(minutes*(day<29 ? 0.26 : 0.18))), f=Math.max(1,Math.round(minutes*0.11)), p=minutes-r-l-f;
    tasks = [
      task('review','review','Vadesi gelen kartları hatırla. Ardından '+wordIds.join(' ve ')+' için İngilizce hedefi üret ve örnek cümleyle karşılaştır.',r,{wordIds,count:Math.max(2,Math.floor(r/1.5))}),
      task('lesson','lesson',TYPES[type]+' dersindeki örneği çöz ve gerekçeni örnek çözümle karşılaştır.',l),
      task('practice','practice',PRACTICE[type],p,{count:Math.min(20,Math.max(1,Math.floor(p/(type==='reading' ? 3 : 2))))}),
      task('reflect','reflect',REFLECT[(day-1)%7],f)
    ];
    if (day===46 || day===81) tasks[3].label='Dünkü denemede ilk kez görülen maddelerde yaptığın iki hatayı seç. Her hata için kaçırdığın kanıtı yaz.';
  }
  return {day,date,wordIds,phase:phase.name,phaseStart:phase.start,phaseEnd:phase.end,focus:phase.goal,type,lesson:type,title:isSimulation?'Tam deneme · Form '+form:TYPES[type]+' · '+phase.name,adaptive,isSimulation,minutes:tasks.reduce((s,t)=>s+t.minutes,0),tasks};
}
export function bridgePlan(date,state) {
  const config=state.config || {}, today=civil(date), end=civil(config.startDate)+89*DAY, exam=civil(config.examDate);
  if (!(end < today && today < exam)) return null;
  const daysToExam=Math.round((exam-today)/DAY);
  return {date,day:Math.round((today-end)/DAY),daysToExam,title:'Sınava kadar pekiştirme',
    focus:daysToExam<=2?'Kısa geri çağırma: daha önce yanıldığın beş sözcük veya anlam ayrımını gözden geçir.':'Vadesi gelen kartları hatırla ve hata günlüğünden iki maddede gerekçeyi yeniden kur.'};
}
