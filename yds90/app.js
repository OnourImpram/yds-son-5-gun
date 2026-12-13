import * as engine from './engine.js';
import * as learning from './learning-psychology.js';
import * as api from './api.js';
import {EXAM_CALENDAR} from './config.js';
import {icon,studyMark} from './icons.js';
import {getOfflineState,requestOfflineUpdate} from './offline.js';
import {
  modes as quizModes, timerText, answerFor, blankAnswer, normalizeStudy,
  parseBackup, validDocument, runCounts, nextInRun, finalizeRun, captureRun,
  clockValue as remainingTime
} from './study-session.js';

const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const letters = 'ABCDE';
const routes = {
 bugun:['Bugün','home'],plan:['Çalışma planı','calendar'],pratik:['Soru atölyesi','pen'],
 kelime:['Kelime kartları','cards'],dersler:['Dersler','book'],ilerleme:['İlerlemem','chart'],
 ayarlar:['Profil ve ayarlar','settings'],hesap:['Hesap','user'],yonetim:['Yönetim','shield']
};
const daysBetween = (a,b) => Math.round((Date.parse(`${b}T12:00:00Z`)-Date.parse(`${a}T12:00:00Z`))/86400000);
const pct = n => n == null ? '—' : `%${Math.round(n*100)}`;
const minutes = n => `${Math.round(Number(n)||0)} dk`;
const storageKey='yds90.guest.study.v1';
let route='bugun', profile={}, state, identity=null, bank=[], vocabulary=[], lessons={}, questionMap=new Map(), ready=false;
let profileRev=0,progressRev=0,serial=Promise.resolve(),storageProblem='',cloudBlocked=false,authMode='login';
let dayPicked=0,phasePicked=-1,lessonPicked='',analyticsTab='overview',wordFilter='all',wordId='',wordDone=false,wordDraft='';
let authMessage='',authBusy=false,actionBusy=false,adminRows=null,adminDetail=null,adminError='',adminLoading=false;
let direction='en-tr',gradedWords=new Set(),guestSnapshot=null,guestConflict=false;
let selectedType='',practiceCount=10,examForm='A',enduranceMinutes=30,elapsedStart=0,toastTimer=0,dialogFocus=null;
let pendingImport=null,wordSearch='',accountLoadFailure=false,accountEpoch=0;
const readJSON = async path => {const r=await fetch(path);if(!r.ok)throw Error(`İçerik açılamadı (${r.status})`);return r.json();};
function toast(t) {clearTimeout(toastTimer);$('notice').textContent=t;$('notice').classList.add('visible');toastTimer=setTimeout(()=>$('notice').classList.remove('visible'),4200);}
const dayDate = (start,day) => new Date(Date.parse(`${start}T09:00:00Z`)+(day-1)*86400000);
const localDay = (d = Date.now()) => engine.studyDate(d);
const dateText = (value,options) => new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',...options}).format(new Date(value));
const dateValid = value => typeof value==='string' && engine.isStudyDate(value);
const defaults = () => ({startDate:localDay(),dailyMinutes:45,target:90,examDate:EXAM_CALENDAR.date});
const fallbackState = () => engine.createProgress(defaults());
const studyContext = () => ({defaults:defaults(),questions:questionMap,bank});
const normalizeState = (data,preferences={}) => normalizeStudy(data,preferences,studyContext());
let pendingWrites=0,queuedSave=null,blockedCode='',guestUnsaved=false,guestCorrupt=false;
let readSequence=0,adminRequest=0,restoreUnavailable=false,renderedDay='';
let historyType='',historyCause='',historyWindow='all',historyConfidence=false,historyGroup='';
let lessonDraft='',lessonDirty=false,lessonCheckDraft='',wordSessionGoal=0,nextCheckAt=Infinity;
let pendingRepair=null;
const unsaved = () => ready && (identity ? pendingWrites>0 || cloudBlocked : guestUnsaved);
const guestConflictText = 'Kayıt başka bir sekmede değişti. Bu sekmedeki çalışmanı yedekleyip güncel cihaz kaydını açabilirsin.';

function currentDay(){return Math.max(1,Math.min(90,daysBetween(state.config.startDate,localDay())+1));}
function dayLabel(n){return `${n}. gün`;}
function summary(){return engine.summarize(state,bank);}
function readGuest(){
  storageProblem='';guestConflict=guestUnsaved=guestCorrupt=false;guestSnapshot=null;
  state=fallbackState();profile={};
  try {
    guestSnapshot=localStorage.getItem(storageKey);
    if(guestSnapshot===null)return;
    const saved=JSON.parse(guestSnapshot);
    if(!validDocument(saved?.profile||{}) || !validDocument(saved?.progress))throw Error();
    profile=saved.profile||{};
    state=normalizeState(saved.progress,profile);
  } catch {
    guestCorrupt=guestSnapshot!==null;
    storageProblem=guestCorrupt
      ? 'Cihazdaki eski kayıt okunamadı. Üzerine yazılmadı. Eski dosyayı saklayabilir veya geçerli bir yedek seçebilirsin.'
      : 'Tarayıcı cihaz kaydını açamadı. Çalışmaların bu sekmede kalabilir. Kapatmadan önce yedek indir.';
  }
}

// Serialize saves per account and discard stale asynchronous callbacks.
function storeGuest(nextProfile,nextState,replaceCorrupt=false){
  try {
    if(guestConflict||localStorage.getItem(storageKey)!==guestSnapshot){
      guestConflict=true;storageProblem=guestConflictText;
    } else if(!guestCorrupt || replaceCorrupt) {
      const snapshot=JSON.stringify({profile:nextProfile,progress:nextState});
      localStorage.setItem(storageKey,snapshot);
      guestSnapshot=snapshot;guestCorrupt=false;guestUnsaved=false;storageProblem='';
      return true;
    }
  } catch {storageProblem='Bu tarayıcı ilerlemeyi saklayamıyor. Ayarlardan bir yedek indir.';}
  return false;
}
function cloudProblem(error){
  cloudBlocked=true;blockedCode=error.code||'UNAVAILABLE';
  storageProblem=blockedCode==='CONFLICT'
    ?'Diğer oturumda daha yeni bir kayıt var. Bu sekmenin yedeğini indirip hesap kaydını yeniden yükleyebilirsin.'
    :blockedCode==='VALIDATION'
    ?'Hesap kaydı kabul edilmedi. Değişikliklerin bu sekmede. Yedek indirip bilgilerini kontrol et.'
    :'Hesaba kayıt durdu. Değişikliklerin yalnızca bu sekmede. Bağlantını kontrol edip yeniden dene veya yedek indir.';
  updateStatus();toast(storageProblem);
}
function scheduleSave(which='progress'){
  if(!ready || accountLoadFailure || restoreUnavailable || identity?.recovery)return Promise.resolve(false);
  if(!identity){
    const ok=storeGuest(profile,state);
    guestUnsaved=!ok;updateStatus();
    if(!ok)toast(storageProblem);
    return Promise.resolve(ok);
  }
  if(cloudBlocked)return Promise.resolve(false);
  // Coalesce edits still waiting to be sent. Once a write begins its revision
  // and snapshot are immutable. Each following write sees the returned revision.
  const epoch=accountEpoch;
  if(queuedSave){
    if(which==='account')queuedSave.both=true;
    return serial;
  }
  const job={both:which==='account'};queuedSave=job;pendingWrites++;updateStatus();
  serial=serial.then(async()=>{
    if(epoch!==accountEpoch)return false;
    queuedSave=null;
    try {
      if(cloudBlocked)return false;
      if(job.both){
        const result=await api.saveAccount(structuredClone(profile),structuredClone(state),profileRev,progressRev);
        if(epoch!==accountEpoch)return false;
        profileRev=result.profile.revision;progressRev=result.progress.revision;
      } else {
        const result=await api.saveProgress(structuredClone(state),progressRev);
        if(epoch!==accountEpoch)return false;
        progressRev=result.revision;
      }
      return true;
    } catch(err){
      if(epoch===accountEpoch)cloudProblem(err);
      return false;
    } finally {
      if(epoch===accountEpoch){pendingWrites--;updateStatus();}
    }
  });
  return serial;
}
function rebind(){
  accountEpoch++;readSequence++;adminRequest++;serial=Promise.resolve();pendingWrites=0;queuedSave=null;
  cloudBlocked=accountLoadFailure=restoreUnavailable=false;storageProblem=blockedCode='';
  guestConflict=guestUnsaved=guestCorrupt=false;guestSnapshot=null;
  profileRev=progressRev=0;resetView();
}
function resetView(){
  closeModal();$('overlay').replaceChildren();dialogFocus=null;activeAudio?.pause();activeAudio=null;
  dayPicked=0;phasePicked=-1;wordId='';wordDone=false;wordDraft='';lessonPicked='';
  wordSearch='';wordFilter='all';direction='en-tr';gradedWords=new Set();origin=null;resultsOpen=false;
  pendingImport=null;reviewNumber=0;adminRows=null;adminDetail=null;adminError='';adminLoading=false;elapsedStart=0;
  lessonDraft='';lessonDirty=false;wordSessionGoal=0;analyticsTab='overview';historyType=historyCause='';
  historyWindow='all';historyConfidence=false;historyGroup='';historyLimit=40;quizSummaryTab='all';
  lessonCheckDraft='';nextCheckAt=Infinity;pendingRepair=null;
  quizSetup='adaptive';practiceCount=10;examForm='A';enduranceMinutes=30;selectedType='';renderedDay='';authMessage='';restoreBusy=false;examPending=null;
}
async function openAccount(user){
  const epoch=accountEpoch;
  const [p,s]=await Promise.all([api.loadProfile(),api.loadProgress()]);
  if(epoch!==accountEpoch)return false;
  if(!validDocument(p?.data)||!validDocument(s?.data)||
      !Number.isSafeInteger(p.revision)||!Number.isSafeInteger(s.revision))throw Error('Hesap kaydı doğrulanamadı.');
  const loaded=normalizeState(s.data,p.data);
  rebind();identity=user;profile=p.data;profileRev=p.revision;progressRev=s.revision;state=loaded;
  authMode=user.recovery?'recovery':'login';authMessage='';
  return true;
}

let restoreBusy=false,examPending=null;
const available = () => ready && !accountLoadFailure && !restoreUnavailable && !identity?.recovery;
function saveLabel() {
  if(!available())return 'Kayıt açılmadı';
  if(identity){
    if(cloudBlocked)return 'Kaydedilmedi';
    if(pendingWrites)return 'Kaydediliyor…';
    return getOfflineState().online?'Hesap kaydı':'Çevrimdışısın';
  }
  if(guestConflict)return 'Kayıt değişti';
  if(guestCorrupt||guestUnsaved||storageProblem)return 'Yalnız bu sekmede';
  return 'Bu cihazda';
}
function offlinePanel(){
  const {ready:cached,supported,online,reason,updateAvailable}=getOfflineState();
  return `<div class="section-head"><h2>Ders paketi</h2>${tag(online?'Çevrimiçi':'Çevrimdışı',online?'':'warn')}</div>
    <p class="form-hint"><strong>${cached?'Çevrimdışı kullanım için hazır.':supported?'Çevrimdışı paket henüz hazır değil.':'Tarayıcın çevrimdışı paketi desteklemiyor.'}</strong>
    ${!cached&&reason?esc(reason):''} Yalnızca ortak çalışma içeriği önbelleğe alınır. Hesap kayıtlarına erişmek ve değişikliklerini kaydetmek için internet gerekir.</p>
    ${updateAvailable?`<p class="form-hint">Yeni sürüm hazır. Açık soru oturumunu tamamladıktan ve kaydın bittikten sonra güncelleyebilirsin.</p>
    <div class="actions">${button('Şimdi güncelle','update-app','btn subtle','repeat',unsaved()||state.run?'disabled':'')}</div>`:''}`;
}
function saveBanner(){
  if(!available())return '';
  if(!storageProblem && !(identity&&!getOfflineState().online))return '';
  const retry=identity?!['CONFLICT','VALIDATION'].includes(blockedCode)&&cloudBlocked:guestUnsaved&&!guestConflict&&!guestCorrupt;
  return `<div class="save-alert" role="status"><span>${esc(storageProblem||'Çevrimdışısın. Hesap değişiklikleri bu sekmede kalır. Kapatmadan önce yeniden bağlanıp kaydı kontrol et.')}</span>
    ${retry?button('Yeniden kaydet','retry-save','btn small','repeat'):''}
    ${guestCorrupt?button('Eski kaydı indir','raw-guest','btn small','download'):''}
    ${button('Yedeği indir','export','btn small','download')}
    ${identity&&cloudBlocked?button('Hesap kaydını yükle','reload-prompt','btn small','repeat'):guestConflict?button('Cihaz kaydını aç','guest-reload-prompt','btn small','repeat'):''}</div>`;
}
function updateStatus(){
  const status=$('save-status'),banner=$('save-banner'),panel=$('offline-panel');
  if(status){
    const label=saveLabel();
    if(status.textContent!==label)status.textContent=label;
    status.classList.toggle('warn',Boolean(storageProblem)||!getOfflineState().online);
  }
  if(banner)banner.innerHTML=saveBanner();
  if(panel)panel.innerHTML=offlinePanel();
}
function button(label,action,klass='btn',sym='',attrs=''){
 return `<button type="button" class="${klass}" data-action="${action}" ${attrs}>${sym?icon(sym,17):''}${esc(label)}</button>`;
}
function link(label,to,sym,cls='textlink'){return `<a class="${cls}" href="#${to}">${sym?icon(sym,17):''}${esc(label)}</a>`;}
function tag(text,kind=''){return `<span class="tag ${kind}">${esc(text)}</span>`;}
function heading(title,desc,aside=''){return `<div class="page-heading"><div><h1>${esc(title)}</h1>${desc?`<p>${esc(desc)}</p>`:''}</div>${aside}</div>`;}
function empty(sym,title,desc,action=''){return `<div class="empty">${icon(sym,27)}<h3>${esc(title)}</h3><p>${esc(desc)}</p>${action}</div>`;}
function meter(value,max=100){const n=Math.min(100,Math.max(0,100*(Number(value)||0)/(max||1)));return `<div class="meter" role="presentation"><i style="width:${n}%"></i></div>`;}
function brand(){return `<a href="#bugun" class="brand" aria-label="YDS 90 ana sayfa"><span class="brandmark" aria-hidden="true"><i></i><i></i><i></i></span><span>YDS<span class="brandnumber">90</span></span></a>`;}
function navLinks(keys){return keys.map(k=>`<a href="#${k}" class="navlink ${route===k?'active':''}" ${route===k?'aria-current="page"':''}>${icon(routes[k][1])}<span>${routes[k][0]}</span></a>`).join('');}
function navContent(){
 return `${brand()}<nav class="side-nav" aria-label="Çalışma menüsü"><div class="navlabel">Çalışma alanı</div>${navLinks(['bugun','plan','pratik','kelime','dersler','ilerleme'])}<div class="nav-rule"></div>${navLinks(['ayarlar',...(identity?.isAdmin?['yonetim']:[])])}<a class="navlink" href="../kitap.html">${icon('book')}<span>Çalışma kitabı</span>${icon('external',14)}</a></nav><div class="side-foot">${icon(identity?'shield':'lock',17)}<div><strong>${identity?'Kişisel hesap':'Bu cihazda çalışma'}</strong><small>${identity?'Hesaba bağlı ilerleme':'Tarayıcıya bağlı ilerleme'}</small></div></div>`;
}
function renderShell(){
 $('sidebar').innerHTML=navContent();
 const name=profile.displayName || 'Hesabım';
 $('topbar').innerHTML=`<div class="crumb"><span>Çalışma alanı</span>${icon('right',13)}<strong>${routes[route]?.[0]||'Bugün'}</strong></div><div class="mobile-brand">${brand()}</div><div class="top-actions"><span class="save-status ${storageProblem||!getOfflineState().online?'warn':''}" id="save-status" role="status" aria-live="polite">${esc(saveLabel())}</span><span class="topdate">${icon('calendar',16)} ${esc(dateText(new Date(),{day:'numeric',month:'long',year:'numeric'}))}</span><a class="account-chip" href="#hesap">${icon('user',17)}<span>${esc(identity?name:'Giriş yap')}</span></a></div>`;
 $('mobile-nav').innerHTML=[['bugun','Bugün'],['plan','Plan'],['pratik','Sorular'],['kelime','Kelime']].map(([k,l])=>`<a href="#${k}" ${route===k?'aria-current="page"':''} class="${route===k?'active':''}">${icon(routes[k][1])}<span>${l}</span></a>`).join('')+`<button data-action="menu" class="${!['bugun','plan','pratik','kelime'].includes(route)?'active':''}">${icon('menu')}<span>Menü</span></button>`;
}
function tasksOf(day){return engine.dayPlan(day,state,bank);}
function isDone(day,id){
 const d=state.completed?.[day];
 if(Array.isArray(d))return d.includes(id);
 if(d&&Object.hasOwn(d,id))return Boolean(d[id]);
 return Boolean(state.completed?.[`${day}:${id}`]);
}
function completeActivity(kind) {
 if(localDay()<state.config.startDate)return;
 const d=currentDay(),plan=tasksOf(d);
 const candidates=plan.tasks.filter(t=>activityKind(t.kind)===kind);
 const t=candidates.find(t=>!isDone(d,t.id));
 if(t) state=engine.completeTask(state,d,t.id,true);
}
function activityKind(kind){
 if(/vocab|word|review|kart|kelime/i.test(kind))return 'vocab';
 if(kind==='reflect')return 'reflect';
 if(kind==='simulation')return 'simulation';
 if(/lesson|read|ders/i.test(kind))return 'lesson';
 return 'quiz';
}
function agenda(day,compact=false){
 const p=tasksOf(day),done=p.tasks.filter(t=>isDone(day,t.id)).length;
 return `<section class="panel agenda"><div class="section-head"><div><div class="eyebrow">${dayLabel(day)} · ${minutes(p.tasks.reduce((a,t)=>a+Number(t.minutes||0),0))}</div><h2>${compact?'Bugünün akışı':'Günün çalışmaları'}</h2></div><span class="fraction">${done}/${p.tasks.length}</span></div>${!compact&&p.reason?`<p class="form-hint">${esc(p.reason)}</p>`:''}<div class="task-list">${p.tasks.map((t,i)=>{
 const kind=activityKind(t.kind),checked=isDone(day,t.id);
 const short={vocab:'Kelime tekrarı',lesson:engine.TYPES[t.type]+' dersi',quiz:'Soru pratiği',reflect:'Çalışma notu',simulation:'Tam deneme · Form '+t.form}[kind];
 return `<div class="task-row ${checked?'done':''}"><span class="task-symbol">${icon(checked?'check':({vocab:'cards',lesson:'book',quiz:'pen',reflect:'bookmark',simulation:'clock'}[kind]),17)}</span><button data-action="task" data-day="${day}" data-index="${i}" class="task-name" title="${esc(t.label)}"><strong>${esc(compact?short:t.label)}</strong><small>${minutes(t.minutes)}${checked?' · Tamamlandı':''}</small></button>${icon('right',14)}</div>`;
 }).join('')}</div></section>`;
}


function onboarding(){
  const c=state.config;
  return heading('YDS çalışma alanın','Hedefini ve bugün ayırabileceğin süreyi seç. İkisini de ayarlardan değiştirebilirsin.')+
    `<div class="dashboard-top welcome">
      <section class="feature">${studyMark}<div class="feature-content">
        <div class="feature-kicker"><span></span>90 GÜN <i></i> ${Object.keys(engine.TYPES).length} SORU TÜRÜ</div>
        <h2>Kendi hızında başla</h2>
        <p>Önce kısa bir taramayla hangi konulara ağırlık vereceğini gör. Dilersen doğrudan beş soruluk bir setle başla.</p>
        <div class="welcome-stats"><span>${bank.length} soru</span><span>${engine.simulationForms(bank).length} tam deneme</span><span>${vocabulary.length} kart</span></div>
      </div></section>
      <form id="start-form" class="panel">
        <div class="section-head"><h2>İlk çalışman</h2>${icon('target')}</div>
        <div class="fields">
          <label>Günlük dakika<input required name="dailyMinutes" type="number" inputmode="numeric" min="10" max="240" step="1" value="${esc(c.dailyMinutes)}"></label>
          <label>Hedef puan<input required name="target" type="number" inputmode="numeric" min="0" max="100" step="1" value="${esc(c.target)}"></label>
        </div>
        <p class="form-hint">Tarama dil bilgisi ağırlıklıdır. En çok 20 soru çözersin. Kısa bir setten sonra kaldığın yerden devam edebilirsin.</p>
        <div class="start-actions">
          <button type="submit" class="btn primary" value="diagnostic">${icon('play',17)}Taramayı başlat</button>
          <button type="submit" class="btn subtle" value="adaptive">5 soruyla başla</button>
          <button type="submit" class="linkbtn" value="plan">Önce planı incele ${icon('arrow',15)}</button>
        </div>
      </form>
    </div>
    <section class="panel privacy-note">${icon(identity?'shield':'lock',23)}
      <div><h2>${identity?'Kişisel hesabın açık':'Şu anda bu tarayıcıda çalışıyorsun'}</h2>
      <p>${identity?'İlerlemen internet bağlantısıyla hesabına kaydedilir. Kaydedilmemiş değişiklikler sekmeyi kapattığında kaybolabilir.':'Tüm dersler ve sorular açık. Cihazdaki ilerlemeyi bu tarayıcıyı kullananlar görebilir. Tarayıcı verisi silinirse ilerleme kaybolabilir. Cihaz kaydı hesabına kendiliğinden aktarılmaz.'}</p></div>
      ${link(identity?'Kayıt ayarları':'Giriş yap',identity?'ayarlar':'hesap',identity?'settings':'user','btn subtle')}
    </section>`;
}
function needsStart(){
  return !state.config.started && !state.run && !state.lastRun && !state.attempts.length &&
    !Object.keys(state.reviews).length && !Object.keys(state.completed).length &&
    !state.lessonsRead?.length && !Object.keys(state.learning?.lessons||{}).length &&
    !Object.keys(state.learning?.pendingWords||{}).length && profile.baselineCorrect==null && !profile.displayName && !profile.startDate;
}
function intentionContent(){
  const plan=state.learning?.intention;
  return `${plan?`<p><b>${esc(plan.cue)}</b> ${icon('arrow',15)} ${esc(plan.response)}</p>`:''}
    ${button(plan?'Başlama planımı düzenle':'Kendime bir başlama planı yaz','edit-intention','linkbtn','calendar','aria-haspopup="dialog"')}`;
}
function editIntention(){
  const plan=state.learning?.intention;
  modal('Çalışmaya nasıl başlayacağım?',`<form id="intention-form">
    <p class="form-hint">Günlük hayatından bir an ve o anda atabileceğin küçük bir adım seç. Planını Bugün sayfasında görürsün. Bildirim gönderilmez.</p>
    <div class="fields">
      <label class="wide">Ne zaman?<input name="cue" maxlength="120" required autocomplete="off" value="${esc(plan?.cue)}" placeholder="Kahvaltıdan sonra masayı topladığımda"></label>
      <label class="wide">İlk ne yapacağım?<input name="response" maxlength="160" required autocomplete="off" value="${esc(plan?.response)}" placeholder="Üç kelime kartını yanıtlayacağım."></label>
    </div>
    <div class="actions"><button class="btn primary" type="submit">Planı kaydet</button>
    ${plan?button('Planı kaldır','clear-intention','btn subtle'):button('Vazgeç','dismiss','btn subtle')}</div>
  </form>`);
}
function saveIntention(form){
  const data=form&&new FormData(form);
  const plan=data?{cue:String(data.get('cue')||'').trim(),response:String(data.get('response')||'').trim()}:null;
  if(plan&&(!plan.cue||!plan.response)){
    const field=form.elements?.namedItem(!plan.cue?'cue':'response');
    field?.setCustomValidity('Başlama anını ve ilk adımını yaz.');
    field?.reportValidity();return;
  }
  state=learning.setIntention(state,plan);closeModal();
  // Keep any unfinished edits in the separate profile form intact.
  const box=$('intention-card');
  if(box){box.innerHTML=intentionContent();box.querySelector('button')?.focus({preventScroll:true});}
  const epoch=accountEpoch;
  scheduleSave().then(saved=>{if(saved&&epoch===accountEpoch)toast(plan?'Başlama planın kaydedildi.':'Başlama planın kaldırıldı.');});
}
function weekCard(w,detail=false){
  const max=Math.max(1,...w.days.map(d=>d.total)),rec=w.recommendation;
  const series=w.days.map(d=>{
    const date=dayDate(d.date,1);
    const label=dateText(date,{day:'numeric',month:'long'});
    return `<li aria-label="${esc(label)} · ${d.total} yanıt, ${d.firstTotal} bağımsız ilk yanıt">
      <b>${d.total}</b><div class="bar-space"><i style="height:${Math.round(d.total/max*100)}%"></i></div>
      <span>${esc(dateText(date,{weekday:'short'}))}</span></li>`;
  }).join('');
  return `<div class="week-layout">
    <section class="panel week-panel">
      <div class="section-head"><div><div class="eyebrow">Son 7 gün · Türkiye saati</div><h2>${w.activeDays} gün soru çözdün</h2></div>${tag(`${w.total} yanıt`)}</div>
      <ol class="week-bars" aria-label="Günlük yanıt sayısı">${series}</ol>
      <p class="form-hint">${w.firstTotal?`İpucusuz ilk yanıtlarda ${w.firstCorrect} / ${w.firstTotal} doğru · ${pct(w.firstAccuracy)}`:'Bu hafta henüz bağımsız bir ilk yanıtın yok.'}</p>
      ${detail?`<dl class="facts"><dt>Tekrar</dt><dd>${w.repeatTotal}</dd><dt>İpucuyla</dt><dd>${w.assistedTotal}</dd><dt>Boş bırakılan</dt><dd>${w.blankTotal}</dd><dt>Emin olduğun yanlışlar</dt><dd>${w.highConfidenceErrors}</dd></dl>`:''}
    </section>
    <section class="panel next-panel">
      <div class="eyebrow">Sıradaki öneri</div><h2>${esc(rec.title)}</h2>
      <p>${esc(rec.reason)}</p>
      <div class="actions">${button(state.run?'Oturuma dön':rec.action,'recommend','btn primary','arrow')}
       ${w.highConfidenceErrors?button('Emin olduğum yanlışlar','confident-errors','btn subtle','list'):''}</div>
      <div class="due-summary">${button(`${w.dueQuestions} soru tekrarı`,'due-questions','linkbtn','repeat',w.dueQuestions?'':'disabled')}${button(`${w.dueWords} kart tekrarı`,'due-words','linkbtn','cards',w.dueWords?'':'disabled')}${lessonDueLink()}</div>
    </section></div>`;
}
function nextTask(plan){
  for(const kind of ['simulation','practice','review','lesson','reflect']){
    const index=plan.tasks.findIndex(t=>t.kind===kind&&!isDone(plan.day,t.id));
    if(index>=0)return index;
  }
  return -1;
}
function dashboard(){
  if(needsStart())return onboarding();
  const cal=engine.calendarSummary(state,bank),d=cal.day,plan=tasksOf(d),s=summary(),w=engine.weeklySummary(state,bank);
  const bridge=engine.bridgePlan(localDay(),state),r=state.run;
  const ix=cal.status==='active'?nextTask(plan):-1,t=plan.tasks[ix];
  const lead=t&&({
    practice:[`${t.count} soruluk setin hazır`,plan.reason||t.label,'Sorulara başla'],
    simulation:[`Form ${t.form} için hazır mısın?`,'80 soruyu 180 dakikada çöz. Başladığında süre durmaz.','Denemeyi hazırla'],
    review:['Sıra kelime kartlarında',t.label,'Kartlara geç'],
    lesson:[`${engine.TYPES[t.type]} dersi`,t.label,'Dersi aç'],
    reflect:['Bugünü bir notla tamamla',t.label,'Notumu yaz']
  }[t.kind]);
  const [title,copy,action]=r?['Çalışmana devam et',`${quizModes[r.mode]} · ${runCounts(r).answered} / ${r.ids.length} soru yanıtlandı. ${r.mode==='simulation'?'Deneme süren işlemeye devam ediyor.':'Kaldığın sorudan devam edebilirsin.'}`,'Oturuma dön']:
    lead||[cal.status==='active'?'Bugünü tamamladın':w.recommendation.title,w.recommendation.reason,w.recommendation.action];
  const learned=vocabulary.filter(v=>state.reviews[v.id]).length;
  const notice=bridge?`<p class="message">${esc(bridge.title)} · ${esc(bridge.focus)}</p>`:
    cal.status==='before'?`<p class="message">Planın ${esc(dateText(dayDate(state.config.startDate,1),{day:'numeric',month:'long',year:'numeric'}))} tarihinde başlıyor. Şimdiden hazırlık yapabilirsin.</p>`:
    cal.status==='after'?'<p class="message">90 gün doldu. Takvimden eksiklerini tamamlayabilir, tekrarlarla çalışmayı sürdürebilirsin.</p>':'';
  return heading(profile.displayName?`Merhaba, ${profile.displayName}`:'Bugünkü çalışmam',
    `Günlük hedefin ${minutes(state.config.dailyMinutes)} · Hedef puanın ${state.config.target}`,link('Planı aç','plan','calendar','btn subtle'))+notice+
    `<div class="dashboard-top"><section class="feature">${studyMark}<div class="feature-content">
       <div class="feature-kicker"><span></span>${d}. GÜN <i></i> ${esc(plan.phase?.name||plan.phase||'Çalışma planı')}</div>
       <h2>${esc(title)}</h2><p>${esc(copy)}</p>${button(action,'quick-start','btn hero-btn','play')}</div></section>${agenda(d,cal.status==='active')}</div>
    <div id="intention-card" class="intention">${intentionContent()}</div>
    <div class="section-title"><h2>Bu hafta</h2>${link('İlerlememi gör','ilerleme','arrow')}</div>
    ${weekCard(w)}
    <div class="section-title"><h2>Başlangıçtan bugüne</h2>${link('Soru atölyesi','pratik','arrow')}</div>
    <div class="metrics">${metric('pen','Bağımsız ilk yanıt',s.firstTotal,'soru','teal')}${metric('target','İlk yanıtta doğruluk',pct(s.firstAccuracy),'','gold')}${metric('cards','Çalışılan kelime',learned,`/ ${vocabulary.length}`,'violet')}</div>
    ${baselineCard(profile,state.config)}
    <div class="panel path-card"><div><div class="eyebrow">90 günlük plan</div>
      <h3>${cal.completeDays} günü tamamladın</h3>
      ${cal.resumeDay?button(`${cal.resumeDay}. güne dön`,'resume-day','linkbtn','history',`data-day="${cal.resumeDay}"`):link('Takvime bak','plan','calendar')}</div>
      <div class="path-meter"><div><span>En az bir görev bitirdiğin gün</span><strong>${cal.startedDays} / 90</strong></div>${meter(cal.startedDays,90)}</div></div>`;
}
function baselineCard(p,c){
 if(!Number.isInteger(p.baselineCorrect)||!Number.isInteger(p.baselineTotal)||!p.baselineTotal)return '';
 const score=Number.isFinite(p.baselineScore)?new Intl.NumberFormat('tr-TR',{maximumFractionDigits:2}).format(p.baselineScore):'';
 const when=dateValid(p.baselineDate)?dateText(dayDate(p.baselineDate,1),{day:'numeric',month:'long',year:'numeric'}):'Kişisel sınav kaydı';
 return `<section class="panel baseline-card"><div class="section-head"><div><div class="eyebrow">Önceki sınavım</div><h2>${esc(when)}</h2></div>${link('Ayrıntılar','ayarlar','arrow')}</div><div class="baseline-strip"><div><strong>${esc(p.baselineCorrect)} / ${esc(p.baselineTotal)}</strong><small>Doğru yanıt</small></div>${score?`<div><strong>${esc(score)}</strong><small>Doğru oranından hesaplanan karşılık*</small></div>`:''}<div><strong>${esc(c.target)}</strong><small>Hedef puan</small></div></div><p class="form-hint">* Bu değer, doğru sayısının 100 üzerinden oranıdır; resmî ÖSYM sonuç belgesi veya doğrulanmış YDS puanı değildir.</p></section>`;
}
function metric(sym,title,value,unit,color){return `<article class="metric"><span class="metric-icon ${color}">${icon(sym,19)}</span><div><div class="metric-label">${esc(title)}</div><strong>${esc(value)}</strong> <small>${esc(unit)}</small></div></article>`;}
function planPage(){
 const d=dayPicked||currentDay(),x=tasksOf(d),phase=phasePicked<0?Math.floor((d-1)/30):phasePicked;
 const cal=engine.calendarSummary(state,bank),mockDays=engine.mockSchedule(state,bank);
 const days=Array.from({length:30},(_,i)=>phase*30+i+1);
 const end=dayDate(state.config.startDate,90);
 const examDate=state.config.examDate,bridge=dateValid(examDate)?daysBetween(localDay(end),examDate)-1:-1;
 return heading('Çalışma planım','Bir gün seçerek o güne ayrılan çalışmaları inceleyebilirsin.',link('Plan ayarları','ayarlar','settings','btn subtle'))+
 `<div class="plan-layout"><section class="panel"><div class="section-head"><div><div class="eyebrow">90 günlük program</div><h2>Çalışma takvimi</h2></div><span class="symbol teal">${icon('calendar')}</span></div><div class="tabs" aria-label="Takvim bölümü">${[0,1,2].map(i=>button(`${i*30+1}–${i*30+30}. gün`,'phase',`tab ${phase===i?'on':''}`,'',`data-i="${i}" aria-pressed="${phase===i}"`)).join('')}</div><div class="day-grid">${days.map(n=>{
 const complete=cal.statuses[n]==='complete',partial=cal.statuses[n]==='partial',today=n===cal.day&&cal.status==='active',mock=mockDays.get(n);
 return `<button class="daycell ${n===d?'picked':''} ${today?'today':''} ${complete?'complete':partial?'partial':''}" data-action="pick-day" data-day="${n}" aria-pressed="${n===d}" aria-label="${n}. gün${mock?', Form '+esc(mock):''}${partial?', kısmen tamamlandı':''}${complete?', tamamlandı':''}${today?', bugün':''}">${n}${mock?`<small class="mock-label">${esc(mock)}</small>`:complete?icon('check',12):''}</button>`;
 }).join('')}</div><div class="calendar-key"><span><i></i>Seçili gün</span><span><i></i>Tamamlandı</span><span>Harfler deneme formunu gösterir</span></div><p class="form-hint">${cal.completeDays} gün tamamlandı. ${cal.missedDays?`Önceki günlerden ${cal.missedDays} eksik.`:""} ${cal.resumeDay?button(`${cal.resumeDay}. güne dön`,"resume-day","linkbtn","history",`data-day="${cal.resumeDay}"`):""}</p></section><div>${agenda(d)}<div class="day-context"><strong>${esc(dateText(dayDate(state.config.startDate,d),{day:'numeric',month:'long',weekday:'long'}))}</strong><p>${esc(x.title||x.focus)}</p>${d<currentDay()?'<p>Bu güne geri dönüp eksik çalışmanı tamamlayabilirsin.</p>':''}</div></div></div><section class="panel plan-dates"><div class="section-head"><div><div class="eyebrow">Takvim</div><h2>Program tarihleri</h2></div>${icon('map',22)}</div><p>${esc(dateText(dayDate(state.config.startDate,1),{day:'numeric',month:'long',year:'numeric'}))} – ${esc(dateText(end,{day:'numeric',month:'long',year:'numeric'}))}</p>${examDate===EXAM_CALENDAR.date?`<p><a class="linkbtn" href="${esc(EXAM_CALENDAR.source)}" target="_blank" rel="noopener noreferrer">ÖSYM sınav takvimi ${icon('external',13)}</a></p>`:''}${bridge>=0?`<p>${esc(dateText(dayDate(examDate,1),{day:'numeric',month:'long',year:'numeric'}))} tarihli hedef sınava kadar ${bridge} tam gün kalıyor. Bu aralıkta hata defterindeki sorulara, bekleyen kartlara ve deneme analizine dönebilirsin.</p>`:''}</section>`;
}

let origin=null,quizSetup='adaptive',resultsOpen=false,reviewNumber=0,quizSummaryTab='all';
const gradeLabels=['Yanlıştı','Kısmen / yardımla','Kendim buldum','Kolayca buldum'];

function practicePage(){
 if(state.run)return quizPage();
 if(resultsOpen&&state.lastRun)return resultPage();
 const forms=engine.simulationForms(bank),w=engine.weeklySummary(state,bank),dx=w.diagnostic;
 if(!forms.includes(examForm))examForm=forms[0]||'';
 const copy={adaptive:'Yeni sorular ve yeniden çalışılacak beceriler önceliklendirilir. Seti durdurup geri dönebilirsin.',diagnostic:`Dil bilgisi ağırlıklı tarama · ${dx.completed} / ${dx.total} tamamlandı. ${dx.completed===dx.total?'Yeniden çözersen yanıtların tekrar sayılır.':'Daha önce yanıtlamadığın sorularla devam edersin.'}`,endurance:'Süreyi ihtiyacına göre seç. Ara vermek için oturumu duraklatabilirsin.',simulation:'Süre oturumu başlattığında işler ve sekmeyi kapatsan da devam eder. Cevap anahtarı deneme bitince açılır.'};
 const modes=Object.entries(quizModes).filter(([k])=>k!=='review').map(([k,l])=>`<button data-action="mode" data-mode="${k}" class="mode-card ${quizSetup===k?'selected':''}" aria-pressed="${quizSetup===k}">${icon(({adaptive:'layers',diagnostic:'target',endurance:'clock',simulation:'calendar'})[k],22)}<strong>${l}</strong><small>${({adaptive:'Yanıt geçmişine göre',diagnostic:'İlk ölçüm için',endurance:'Kademeli süre çalışması',simulation:'80 soru · 180 dakika'})[k]}</small></button>`).join('');
 const controls=[];
 if(['adaptive','endurance'].includes(quizSetup))controls.push(`<label>Soru türü<select name="type">${typeOptions(selectedType,true)}</select></label>`);
 if(quizSetup==='adaptive')controls.push(`<label>Soru sayısı<select name="count">${[5,10,15,20,30,40].map(n=>`<option ${n===practiceCount?'selected':''}>${n}</option>`).join('')}</select></label>`);
 if(quizSetup==='endurance')controls.push(`<label>Oturum süresi<select name="duration">${[10,20,30,45,60,90,120].map(n=>`<option value="${n}" ${n===enduranceMinutes?'selected':''}>${n} dakika</option>`).join('')}</select></label>`);
 if(quizSetup==='simulation')controls.push(`<label>Deneme formu<select name="form">${forms.map(f=>`<option value="${esc(f)}" ${examForm===f?'selected':''}>Form ${esc(f)} · ${engine.buildSimulation(bank,state,{form:f}).seenCount} soru görüldü</option>`).join('')}</select></label>`);
 if(quizSetup==='diagnostic')controls.push(`<label>Tarama uzunluğu<select name="count"><option value="5">5 soru</option><option value="10">10 soru</option><option value="20" selected>Kalan tüm sorular</option></select></label>`);
 const recent=state.lastRun?`<div class="last-run"><strong>${esc(quizModes[state.lastRun.mode])}</strong><p>${esc(dateText(state.lastRun.endedAt,{day:'numeric',month:'long'}))} · ${state.lastRun.correct} doğru / ${state.lastRun.ids.length} soru</p>${button('Yanıtları incele','last-result','btn subtle','list')}</div>`:empty('history','Henüz tamamlanan oturum yok','İlk oturumunu bitirdiğinde yanıtlarını burada yeniden inceleyebilirsin.');
 return heading('Soru atölyesi','Soru türünü ve çalışma biçimini seçerek oturumunu başlat.')+
 `<div class="practice-layout"><section class="panel"><div class="section-head"><div><div class="eyebrow">${bank.length} özgün soru · ${forms.length} deneme</div><h2>Bir oturum oluştur</h2></div><span class="symbol teal">${icon('pen')}</span></div><div class="mode-grid">${modes}</div>
 <form id="quiz-config" class="setup-form">${controls.join('')}<p class="form-hint wide">${copy[quizSetup]}</p><button class="btn primary" type="submit">${icon('play',16)}${quizSetup==='simulation'?'Denemeyi hazırla':'Oturumu başlat'}</button></form></section><aside class="panel quiet-panel"><div class="eyebrow">Çalışma kaydı</div><h2>Son oturum</h2>${recent}<div class="review-slot"><h3>Vadesi gelen sorular</h3><p class="form-hint">${w.dueQuestions} soru tekrar için bekliyor.</p>${button('Tekrar setini aç','due-questions','btn subtle','repeat',w.dueQuestions?'':'disabled')}</div></aside></div>`;
}
function typeOptions(selected,all=false){return `${all?'<option value="">Karma</option>':''}${Object.entries(engine.TYPES).map(([k,l])=>`<option value="${k}" ${selected===k?'selected':''}>${esc(l)}</option>`).join('')}`;}

function recommend(){
  if(state.run){go('pratik');return;}
  const rec=engine.weeklySummary(state,bank).recommendation;
  beginQuiz(rec.mode,{count:rec.count,focusType:rec.type,strategy:rec.type?'focus':'mixed'});
}
function confirmExam(form,task=null){
  if(state.run){go('pratik');return;}
  if(!engine.simulationForms(bank).includes(form)){toast('Bu form kullanılamıyor.');return;}
  const sim=engine.buildSimulation(bank,state,{form});
  examPending={form,origin:task};
  modal(`Form ${form} · Tam deneme`,`<p>80 soru için 180 dakika. Başlattıktan sonra süreyi durduramazsın. Sekmeyi kapatsan da süre işlemeye devam eder.</p>
    <p class="form-hint">${sim.seenCount?`Bu formdaki ${sim.seenCount} soruyu daha önce gördün. Sonucu değerlendirirken tekrar etkisini dikkate al.`:'Bu formda daha önce gördüğün soru bulunmuyor.'} Boşlar sonuca dâhil edilir. Sonuçlar ve açıklamalar denemeyi bitirince açılır.</p>
    <div class="actions">${button('Vazgeç','dismiss','btn subtle')}${button('Denemeyi başlat','start-exam','btn primary','play')}</div>`);
}
function beginQuiz(mode,opts={}){
  if(state.run){go('pratik');toast('Açık oturumuna dönebilirsin.');return;}
  let questions=[],seen=0;
  const exam=mode==='simulation',timed=mode==='endurance';
  if(exam){
    if(!engine.simulationForms(bank).includes(opts.form))return;
    const sim=engine.buildSimulation(bank,state,{form:opts.form});
    questions=sim.questions;seen=sim.seenCount;
  } else if(mode==='review')questions=opts.ids?opts.ids.map(id=>questionMap.get(id)).filter(Boolean):engine.reviewQuestions(bank,state,{count:opts.count||20});
  else if(mode==='diagnostic')questions=engine.selectDiagnostic(bank,state,{count:opts.count||20});
  else questions=engine.selectPractice(bank,state,{count:opts.count||10,type:opts.type||undefined,
    focusType:opts.focusType||undefined,strategy:opts.strategy,newLimit:opts.newLimit,seed:Date.now()});
  if(!questions.length){toast('Bu seçim için soru bulunamadı. Başka bir tür seçebilirsin.');return;}
  const now=Date.now();
  state.config.started=true;
  state.run={mode,ids:questions.map(q=>q.id),index:0,answers:{},startedAt:new Date(now).toISOString(),seen,origin:opts.origin||null,
    viewed:{[questions[0].id]:true},form:exam?opts.form:'',limitMinutes:exam?180:timed?opts.duration||30:0,
    deadline:exam?now+180*60000:null,activeMs:0,paused:false};
  elapsedStart=0;origin=null;resultsOpen=false;quizSummaryTab='all';scheduleSave();go('pratik');
}
function captureTime(){
  captureRun(state?.run,elapsedStart);
  elapsedStart=0;
}
function startClock(){
  if(available()&&state.run&&!state.run.paused&&!elapsedStart&&!document.hidden&&route==='pratik')elapsedStart=Date.now();
}
function clockValue(){return remainingTime(state?.run,elapsedStart);}
function expired(){
  if(!available()||restoreBusy||!state?.run?.limitMinutes||clockValue()>0)return false;
  finishRun(true);return true;
}
function passage(q){
  if(!q.passage)return '';
  let content=esc(q.passage);
  if(q.type==='cloze'){
    const marker=q.stem.match(/\(\d{1,3}\)/)?.[0];
    if(marker)content=content.replace(marker,`<mark>${marker}</mark>`);
  }
  return `<div class="passage"><div class="eyebrow">${q.type==='cloze'?'Boşluk doldurma':'Okuma metni'}</div><p lang="en">${content}</p></div>`;
}
function quizPage(){
  const r=state.run,q=questionMap.get(r.ids[r.index]);
  if(r.paused)return heading('Oturum duraklatıldı',`${quizModes[r.mode]} · ${r.index+1}. sorudasın.`)+
    `<section class="panel pause-screen">${empty('pause','Hazır olduğunda devam et','Duraklatma sırasında çalışma süren ilerlemez.',button('Oturuma devam et','resume-run','btn primary','play'))}</section>`;
  r.viewed[q.id]=true;
  const a=answerFor(r,q.id),exam=r.mode==='simulation',issued=a.submitted&&!exam;
  const n=runCounts(r),last=r.index===r.ids.length-1;
  const choices=q.options.map((o,i)=>`<button data-action="choice" data-choice="${i}" aria-pressed="${a.choice===i}"
    class="option ${a.choice===i?'chosen':''} ${issued&&q.answer===i?'correct':''} ${issued&&a.choice===i&&i!==q.answer?'wrong':''}" ${issued?'disabled':''}>
    <b>${letters[i]}</b><span lang="${q.direction==='en-tr'?'tr':q.type==='irrelevant'?'tr':'en'}">${esc(o)}</span>${issued&&q.answer===i?icon('check',18):''}</button>`).join('');
  const confidence=['Düşük','Orta','Yüksek'].map((v,i)=>button(v,'confidence',`chip ${a.confidence===i+1?'selected':''}`,'',`data-n="${i+1}" aria-pressed="${a.confidence===i+1}"`)).join('');
  const clue=q.hint||lessons[q.type]?.steps?.[0];
  const hint=!exam&&!issued&&clue?(a.hinted?`<p class="hint-box"><strong>Çözüm ipucu</strong> · ${esc(clue)}<br><small>Bu yanıt ipucuyla kaydedilir.</small></p>`:button('İpucu al','hint','linkbtn','info')+'<small class="hint-note">Bu yanıt yardımlı sayılır.</small>'):'';
  const nav=r.ids.map((id,i)=>{
    const row=r.answers[id];
    return `<button aria-label="${i+1}. soru${row?.flag?', işaretli':''}${row?.choice!=null?', yanıtlandı':', boş'}"
      aria-pressed="${i===r.index}" class="${i===r.index?'here':''} ${row?.choice!=null?'answered':''} ${row?.flag?'flagged':''}"
      data-action="jump" data-i="${i}">${i+1}</button>`;
  }).join('');
  const navButtons=`<div class="run-filters">${button(`Boşlara git · ${n.empty}`,'jump-empty','linkbtn','circle',n.empty?'':'disabled')}${button(`İşaretliler · ${n.flagged}`,'jump-flag','linkbtn','flag',n.flagged?'':'disabled')}</div>`;
  const clockLabel=r.limitMinutes?'Kalan süre':'Çalışma süresi';
  return heading(quizModes[r.mode],`${r.form?'Form '+r.form+' · ':''}${r.ids.length} soru${r.seen?` · ${r.seen} soru daha önce görüldü`:''}`)+
  `<div class="run-toolbar"><div class="clock-face">${icon('clock',17)} <span>${clockLabel}</span><strong id="run-clock" role="timer" aria-label="${clockLabel}">${timerText(clockValue(),!!r.limitMinutes)}</strong></div>
    <div class="run-tools">${exam?'':button('Duraklat','pause-run','btn small','pause')}${button('Bitir','finish-prompt','btn small','check')}</div></div>
  <div class="runner-layout">
    <section class="panel runner">
      <div class="run-top"><span class="eyebrow">Soru ${r.index+1} / ${r.ids.length}</span><div>${button(a.flag?'İşaretli':'İşaretle','flag',`btn small ${a.flag?'marked':''}`,'flag',`aria-pressed="${a.flag}"`)}</div></div>
      ${meter(r.index+1,r.ids.length)}
      <div class="q-tags">${tag(q.label||engine.TYPES[q.type])}${q.difficulty?tag(q.difficulty,'neutral'):''}</div>
      ${q.instruction?`<p class="question-direction">${esc(q.instruction)}</p>`:''}
      ${passage(q)}
      <h2 class="qstem" tabindex="-1" lang="${q.direction==='tr-en'?'tr':'en'}">${esc(q.stem)}</h2>
      ${hint}
      <div class="options" role="group" aria-label="Yanıt seçenekleri">${choices}</div>
      ${!issued?`<div class="selection-tools">${button('Seçimi temizle','clear-choice','linkbtn','close',a.choice==null?'disabled':'')}</div>
        <div class="confidence"><span>Yanıtına güvenin <small>(isteğe bağlı)</small></span><div>${confidence}</div></div>`:feedback(q,a)}
      <div class="run-footer">
        ${button('Önceki','prev','btn subtle','',r.index===0?'disabled':'')}
        ${!issued&&!exam&&!last?button(a.choice==null?'Geç':'Sonra kontrol et','next','btn subtle'):''}
        ${!exam&&!issued&&(!last||a.choice!=null)?button('Yanıtı kontrol et','check-answer','btn primary','check',a.choice==null?'disabled':''):button(last?'Oturumu bitir':a.choice==null?'Geç':'Sonraki soru',last?'finish-prompt':'next','btn primary','arrow')}
      </div>
      <p class="shortcut-help">A–E ile seçenek belirle. Ok tuşlarıyla soru değiştir. Ctrl + Enter ile yanıtını kontrol et veya ilerle.</p>
    </section>
    <aside class="panel navigator"><div class="section-head"><h2>Yanıtlar</h2>${tag(`${n.answered} / ${r.ids.length}`)}</div>
      ${navButtons}<div class="question-map">${nav}</div>${button('Oturumu bitir','finish-prompt','btn subtle full')}</aside>
  </div>`;
}
function repairContent(code){
  const recipe=learning.repairRecipe(code);
  return recipe?`<strong>${esc(recipe.title)}</strong><p>${esc(recipe.action)}</p><p>${esc(recipe.check)}</p>`:'';
}
function causeSelector(q,a){
  if(a.choice===q.answer||!a.attemptId)return '';
  const attempt=state.attempts.find(x=>x.id===a.attemptId&&x.questionId===q.id);
  if(!attempt)return '';
  const selected=attempt.reportedError;
  return `<div class="attempt-review">
    <label class="classify">${a.choice==null?'Bu soruyu neden boş bıraktın?':'Bu soruda seni ne yanılttı?'}
      <select data-question="${esc(q.id)}" data-error-attempt="${esc(attempt.id)}">
        <option value="">Bir neden seç (isteğe bağlı)</option>
        ${Object.entries(engine.ERROR_CODES).map(([code,label])=>`<option value="${code}" ${selected===code?'selected':''}>${esc(label)}</option>`).join('')}
      </select>
    </label>
    <div class="repair-recipe" aria-live="polite">${repairContent(selected)}</div>
    <label class="repair-reflection">Hangi kanıt kararımı değiştirdi? <small>(isteğe bağlı)</small>
      <textarea rows="2" maxlength="500" data-repair-note="${esc(attempt.id)}" data-question="${esc(q.id)}" placeholder="Örneğin ‘only’ sözcüğü ifadenin kapsamını daraltıyor.">${esc(attempt.repairNote)}</textarea>
      <small>Bu yanıta ait not, yazı alanından çıkınca kaydedilir.</small>
    </label>
  </div>`;
}
function persistRepair(){
  if(!pendingRepair||!available())return;
  const {id,question,text}=pendingRepair;
  pendingRepair=null;
  state=learning.setRepairNote(state,id,text,question);
  scheduleSave();
}
function solutionChoices(q,a){
  return `<ol class="explanation-list">${q.options.map((o,i)=>`<li class="${i===q.answer?'key':i===a.choice?'miss':''}"><b>${letters[i]} · ${esc(o)}</b>
    ${i===q.answer?tag('Doğru'):''}${i===a.choice?tag('Seçimin','neutral'):''}
    <p>${esc(q.explanations?.[i])}</p></li>`).join('')}</ol>`;
}
function feedback(q,a){
  const correct=a.choice===q.answer;
  return `<div class="feedback ${correct?'ok':'incorrect'}" tabindex="-1">
    <strong>${icon(correct?'check':'info',18)}${correct?'Doğru yanıt':'Doğru yanıt '+letters[q.answer]}</strong>
    <p>${esc(q.explanations?.[q.answer]||q.rationale)}</p>
    ${!correct?`<p><b>Seçtiğin ${letters[a.choice]} şıkkı</b> · ${esc(q.explanations?.[a.choice])}</p>`:''}
    ${q.rationale&&q.explanations?.[q.answer]&&q.rationale!==q.explanations[q.answer]?`<p>${esc(q.rationale)}</p>`:''}
    ${causeSelector(q,a)}
    <details><summary>Tüm seçenekleri karşılaştır</summary>${solutionChoices(q,a)}</details>
  </div>`;
}
function record(q,a,r){
 a.attemptId=a.attemptId||q.id+'/'+r.startedAt;
 state=engine.recordAttempt(state,q,{attemptId:a.attemptId,viewed:r.viewed?.[q.id]??Boolean(a.choice!=null||a.flag||a.ms),choice:a.choice,confidence:a.confidence,hinted:!!a.hinted,timeSpent:Math.round((a.ms||0)/1000),elapsedMs:a.ms||0,mode:r.mode,at:new Date().toISOString()});
}
function finishPrompt(){
  const r=state.run,n=runCounts(r),exam=r.mode==='simulation';
  modal('Oturumu bitir',`<p>${r.ids.length} soruda ${n.answered} yanıtın, ${n.empty} boşun ve ${n.flagged} işaretli sorun var.</p>
    <p class="form-hint">${exam?'Boşlar deneme sonucunda sayılır.':`${n.pending?`Kontrol etmediğin ${n.pending} seçimin de değerlendirilir. `:''}Boş bıraktığın sorular ilk yanıt doğruluğuna eklenmez.`}</p>
    <div class="actions">${button('Çalışmaya dön','dismiss','btn subtle')}
    ${n.empty?button('Boşa git','jump-empty','btn subtle','circle'):''}
    ${button('Bitir ve sonuçları gör','finish','btn primary','check')}</div>`);
}
function finishRun(auto=false){
  if(!state.run||restoreBusy)return;
  captureTime();
  const r=state.run,exam=r.mode==='simulation';
  const finished=finalizeRun(r,questionMap,record);
  for(const id of r.ids){
    const a=finished.answers[id];
    if(a?.hinted&&a.choice==null&&!a.submitted&&!(state.exposed?.[id])){
      (state.exposed||={})[id]=finished.endedAt;
    }
  }
  state.lastRun=finished;state.run=null;resultsOpen=true;quizSummaryTab='all';
  if(finished.answered>0 && (exam?(auto||r.ids.every(id=>r.viewed[id])):finished.answered===r.ids.length)){
    if(r.origin)creditOrigin(r.origin);
    else if(exam&&tasksOf(currentDay()).tasks.some(t=>t.kind==='simulation'&&t.form===r.form))completeActivity('simulation');
  }
  scheduleSave();
  if(route==='pratik'){closeModal();render();window.scrollTo(0,0);}
  else if(route==='bugun'&&!$('dialog')?.open)render();
  if(auto)toast('Süre doldu. Yanıtlarını Soru atölyesinde inceleyebilirsin.');
}
function creditOrigin(o){if(o)state=engine.completeTask(state,o.day,o.taskId,true);}
function wrongIds(r){
  return r.ids.filter(id=>r.answers[id]?.choice!==questionMap.get(id).answer);
}
function resultPage(){
  const r=state.lastRun,missed=wrongIds(r),exam=r.mode==='simulation';
  const shown=r.ids.filter(id=>{
    const a=r.answers[id];
    return quizSummaryTab==='all'||(quizSummaryTab==='flag'?a?.flag:quizSummaryTab==='blank'?a?.choice==null:missed.includes(id));
  });
  const rows=shown.map(id=>{
    const q=questionMap.get(id),a=r.answers[id]||blankAnswer(),n=r.ids.indexOf(id)+1;
    return `<details class="result-item" data-solution="${esc(id)}">
      <summary><b>${n}</b><span>${esc(q.label||engine.TYPES[q.type])}${a.flag?' · İşaretli':''}</span><small>${a.choice==null?'Boş':a.choice===q.answer?'Doğru':'Yanlış'}</small>${icon('down',15)}</summary>
      ${passage(q)}<p class="result-stem">${esc(q.stem)}</p>
      <p class="form-hint">${a.choice==null?'Boş bıraktın':`Seçimin ${letters[a.choice]}`} · Doğru yanıt ${letters[q.answer]} · ${timerText(a.ms)}${a.hinted?' · İpucuyla':''}</p>
      ${q.rationale?`<p>${esc(q.rationale)}</p>`:''}${solutionChoices(q,a)}
      ${causeSelector(q,a)}${button('İlgili dersi aç','pick-lesson','linkbtn','book',`data-id="${esc(q.type)}"`)}
    </details>`;
  }).join('');
  const score=exam?new Intl.NumberFormat('tr-TR',{maximumFractionDigits:2}).format(r.correct*100/r.ids.length):'';
  return heading('Oturum özeti',`${quizModes[r.mode]}${r.form?' · Form '+r.form:''} · ${timerText(r.activeMs)} etkin süre`,button('Yeni oturum','new-session','btn primary','pen'))+
    `<div class="metrics">${metric('check','Doğru',r.correct,'soru','teal')}${metric('pen','Yanlış',r.answered-r.correct,'soru','gold')}${metric('circle','Boş',r.ids.length-r.answered,'soru','violet')}</div>
    <section class="panel results-panel">
      <div class="section-head"><h2>Yanıt incelemesi</h2>${missed.length?button(`${missed.length} soruyu yeniden çöz`,'retry-missed','btn subtle','repeat'):tag('Tümü doğru')}</div>
      <p class="form-hint">${exam?`Deneme karşılığı ${score} / 100. Yalnızca bu forma ait çalışma sonucudur. ${r.seen?`${r.seen} soru daha önce görülmüştü.`:''}`:'Boş bıraktığın bir sorunun çözümünü açarsan sonraki yanıtın tekrar sayılır.'}</p>
      <div class="tabs">${[['all','Tümü'],['wrong','Yanlış ve boş'],['blank','Boş'],['flag','İşaretli']].map(([k,l])=>button(l,'result-filter',`tab ${quizSummaryTab===k?'on':''}`,'',`data-k="${k}" aria-pressed="${quizSummaryTab===k}"`)).join('')}</div>
      ${rows||'<p class="muted">Bu seçimde incelenecek soru yok.</p>'}
    </section>`;
}



function wordExtras(w){
  return `${w.collocations?.length?`<div class="word-phrases">${w.collocations.map(x=>tag(x,'neutral')).join('')}</div>`:''}
    ${w.recall_prompt?`<details><summary>Hafızanı sına</summary><p>${esc(w.recall_prompt)}</p><details><summary>Yanıtı karşılaştır</summary><p>${esc(w.recall_answer)}</p></details></details>`:''}
    ${w.transfer_example?`<details><summary>Başka bir bağlamda</summary><p lang="en">${esc(w.transfer_example)}</p><p>${esc(w.transfer_translation)}</p></details>`:''}`;
}
function wordQueue(){
  const due=new Set(engine.dueReviews(state)),seen=new Set(Object.keys(state.reviews));
  const waiting=id=>!!state.learning?.pendingWords?.[id];
  const resumeFirst=cards=>[...cards.filter(w=>waiting(w.id)),...cards.filter(w=>!waiting(w.id))];
  const assigned=origin?.kind==='review'?origin.wordIds:[];
  const remaining=vocabulary.filter(w=>!gradedWords.has(w.id)&&!assigned.includes(w.id));
  const pending=remaining.filter(w=>due.has(w.id)),fresh=remaining.filter(w=>!seen.has(w.id));
  const planned=assigned.filter(id=>!gradedWords.has(id)).map(id=>vocabulary.find(w=>w.id===id)).filter(Boolean);
  if(wordFilter==='due')return resumeFirst(pending);
  if(wordFilter==='new')return resumeFirst(fresh);
  // A manually opened card may already have a future due date. Resume its
  // incomplete comparison without displacing the assigned cards of a plan.
  const early=remaining.filter(w=>seen.has(w.id)&&!due.has(w.id)&&(origin?.kind==='review'||waiting(w.id)));
  return [...resumeFirst(planned),...resumeFirst([...pending,...fresh,...early])];
}
function resetWords(filter='all',task=null){
  activeAudio?.pause();activeAudio=null;
  origin=task;gradedWords=new Set(task&&!isDone(task.day,task.taskId)?state.dailyVocabs?.[task.day]||[]:[]);
  wordFilter=filter;wordDone=false;wordId=wordDraft='';reviewNumber=gradedWords.size;wordSessionGoal=0;
  if(task)direction='tr-en';
}
function recallButtons(kind,draft){
  const written=!!draft.trim(),action=kind==='word'?'reveal':'lesson-reveal';
  return `<div class="recall-buttons">
    ${button('Yazdığımı karşılaştır',action,'btn primary','eye',`id="${kind}-typed" ${written?'':'hidden disabled'}`)}
    ${button('Zihnimde ya da sesli yanıtladım',kind+'-spoken','btn primary','eye',`id="${kind}-spoken" ${written?'hidden disabled':''}`)}
    ${button('Hatırlayamadım',kind+'-miss','btn subtle')}
  </div>`;
}
function updateRecallButtons(kind,draft){
  const written=!!draft.trim();
  for(const [name,hide] of [['typed',!written],['spoken',written]]){
    const control=$(kind+'-'+name);
    if(control)control.hidden=control.disabled=hide;
  }
}
function revealRecall(kind,method){
  const word=kind==='word';
  if(!['typed','spoken','miss'].includes(method)||route!==(word?'kelime':'dersler'))return;
  const draft=word?wordDraft:lessonCheckDraft;
  if(method==='typed'&&!draft.trim()){
    toast('Yanıtını yazabilir, zihninden yanıtlayabilir ya da “Hatırlayamadım”ı seçebilirsin.');return;
  }
  if(method==='spoken'&&draft.trim())return;
  // A reveal is saved before the grade. Reopening a card or reloading cannot
  // turn a disclosed solution into another independent first attempt.
  if(word){
    if(!wordId||wordDone||state.learning?.pendingWords?.[wordId]||!vocabulary.some(w=>w.id===wordId))return;
    state=learning.beginWordRetrieval(state,wordId,{method,direction});
  }else{
    const checks=lessons[lessonPicked]?.transferChecks;
    if(!checks||state.run?.mode==='simulation')return;
    const status=learning.lessonStatus(state,lessonPicked,checks);
    if(!status.ready||!status.check||status.pendingMethod)return;
    state=learning.beginLessonCheck(state,lessonPicked,checks,{id:status.check.id,method});
  }
  scheduleSave();render();
  document.querySelector(word?'.word-back':'.check-answer')?.focus();
}
function wordBack(w,reverse){
  return `<div class="word-back" tabindex="-1">
    <strong lang="${reverse?'en':'tr'}">${esc(reverse?w.word:w.meaning)}</strong>
    ${wordDraft.trim()?`<p>Yanıtın · ${esc(wordDraft)}</p>`:''}
    <p lang="en">${esc(w.example)}</p><p>${esc(w.translation)}</p>
    ${button('Cümleyi dinle','word-audio','btn small','speaker',`data-id="${esc(w.id)}" data-kind="example"`)}
    ${wordExtras(w)}
    ${w.confusion?`<details><summary>Sık karışan kullanım</summary><p>${esc(w.confusion)}</p></details>`:''}
    <details><summary>Görsel ve bellek ipucu</summary>
      <img class="word-image" src="../images/${esc(w.id)}.png" alt="${esc(w.visual_scene||w.word)}" loading="lazy">
      <p>${esc(w.mnemonic_story||w.association)}</p></details>
  </div>`;
}
function wordRating(method){
  const miss=method==='miss';
  const grades=miss?button('Tekrara ekle ve devam et','grade','btn primary grade','repeat','data-i="0"'):
    gradeLabels.map((g,i)=>button(g,'grade',`grade g${i}`,'',`data-i="${i}"`)).join('');
  return `<div class="rate"><strong>${miss?'Bu kartı yeniden çalışabilirsin.':'Yanıtın ne kadar örtüşüyor?'}</strong>
    <p class="form-hint">${miss?'Bir sonraki deneme 10 dakika sonra.':'Kendi değerlendirmen bir sonraki tekrar zamanını belirler.'}</p>
    <div>${grades}</div></div>`;
}
function wordsPage(){
 const queue=wordQueue(),current=origin?.kind==='review'?origin:null;
 const remaining=current?.wordIds.filter(id=>!gradedWords.has(id)).length||0;
 if(!wordSessionGoal)wordSessionGoal=current?Math.max(current.count,reviewNumber+remaining):Math.min(queue.length,10);
 const progress=wordSessionGoal?`<div class="word-progress"><span>${current?`${current.day}. gün · `:''}${reviewNumber} / ${wordSessionGoal} kart</span>${meter(reviewNumber,wordSessionGoal)}</div>`:'';
 const w=wordId?vocabulary.find(w=>w.id===wordId):queue[0];
 if(w&&!wordId)wordId=w.id;
 const pending=state.learning?.pendingWords?.[wordId],reverse=(pending?.direction||direction)==='tr-en';
 let card;
 if(wordDone||!w)card=empty('check',wordDone?'Kart oturumu tamamlandı':'Bu destede bekleyen kart yok',wordDone?`${reviewNumber} kartı değerlendirdin.`:'Yeni kartlarla çalışabilir veya kelime listesinden istediğin kartı açabilirsin.',wordDone?button('Desteye dön','word-continue','btn subtle','cards'):'');
 else {
   card=`<article class="flashcard">
     <div class="card-meta"><span>${esc(w.pos)}</span>
       ${!reverse||pending?`<button class="audio" data-action="word-audio" data-id="${esc(w.id)}" data-kind="word" aria-label="Sözcüğü dinle">${icon('speaker',20)}</button>`:''}
     </div>
     <div class="word-face" tabindex="-1"><div class="eyebrow">${reverse?'Türkçe anlam':'İngilizce kelime'}</div>
       <h3 class="${reverse?'reverse-word':''}" lang="${reverse?'tr':'en'}">${esc(reverse?w.meaning:w.word)}</h3>
     </div>
     ${pending?wordBack(w,reverse):`<label class="retrieval">
       ${reverse?'İngilizce karşılığını':'Türkçe anlamını'} önce söyle ya da yaz
       <input id="word-draft" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="256" placeholder="${reverse?'İngilizce kelime':'Türkçe anlam'}" value="${esc(wordDraft)}">
     </label><p class="form-hint">Yazdığın yanıt kaydedilmez. Örnekle kendin karşılaştırırsın.</p>`}
   </article>
   ${pending?wordRating(pending.method):recallButtons('word',wordDraft)}`;
 }
 return heading('Kelime kartları','Anlamı hafızandan çağır, örnek cümlede kontrol et ve sonraki tekrarı planla.')+
 `<div class="word-layout"><section class="panel word-panel"><div class="section-head"><div><div class="eyebrow">Hatırlama çalışması</div><h2>Çalışma destem</h2></div>${tag(`${queue.length} kart`,'neutral')}</div><div class="tabs">${[['all','Bugünkü deste'],['due','Tekrarı gelen'],['new','Yeni']].map(([k,l])=>button(l,'word-filter',`tab ${wordFilter===k?'on':''}`,'',`data-k="${k}"`)).join('')}</div><div class="direction"><span>${reverse?'Türkçe → İngilizce':'İngilizce → Türkçe'}</span>${pending?tag('Değerlendirme bekliyor'):button('Yönü değiştir','direction','linkbtn','repeat')}</div>${progress}${card}</section>
 <aside class="panel word-library"><div class="section-head"><div><div class="eyebrow">${vocabulary.length} kelime</div><h2>Kelime listesi</h2></div>${icon('cards',22)}</div>${w&&reverse&&!pending&&!wordDone?`<p class="form-hint">İngilizce hedefi hatırladıktan sonra kelime listesini açabilirsin.</p>`: `<label class="searchbox">${icon('search',17)}<input id="word-search" type="search" value="${esc(wordSearch)}" placeholder="Kelime ara" aria-label="Kelime ara"></label><div id="word-list" class="word-list">${wordRows()}</div>`}</aside></div>`;
}
function wordRows(){
 const q=wordSearch.toLocaleLowerCase('tr-TR').trim();return vocabulary.filter(w=>`${w.word} ${w.meaning}`.toLocaleLowerCase('tr-TR').includes(q)).map(w=>`<button data-action="pick-word" data-id="${esc(w.id)}" class="${wordId===w.id?'selected':''}"><span lang="en">${esc(w.word)}</span>${icon('right',14)}</button>`).join('')||'<p class="muted">Eşleşen kelime bulunamadı.</p>';
}
let activeAudio=null;
function playWord(id,kind){
 if(route!=='kelime'||wordDone||id!==wordId||!vocabulary.some(w=>w.id===id)||!['word','example'].includes(kind))return;
 if(!state.learning?.pendingWords?.[id]&&(direction==='tr-en'||kind==='example'))return;
 activeAudio?.pause();const player=activeAudio=new Audio(`../audio/${encodeURIComponent(id)}_${kind}.mp3`);
 player.play().catch(()=>{if(activeAudio===player)toast('Bu ses kaydı açılamadı. Bağlantını kontrol edebilirsin.');});
}
function gradeWord(index){
  const pending=state.learning?.pendingWords?.[wordId];
  if(route!=='kelime'||wordDone||!pending||!Number.isInteger(index)||index<0||index>3||pending.method==='miss'&&index!==0)return;
  const next=learning.recordWordRetrieval(state,wordId,index,pending);
  if(next===state||next.learning?.pendingWords?.[wordId])return;
  state=next;
  gradedWords.add(wordId);reviewNumber=gradedWords.size;
  const current=origin?.kind==='review'?origin:null;
  if(current)state.dailyVocabs={...state.dailyVocabs,[current.day]:[...gradedWords]};
  if(current&&reviewNumber>=current.count&&current.wordIds.every(id=>gradedWords.has(id))){
    creditOrigin(current);wordDone=true;origin=null;
  }else if(!current){
    const task=tasksOf(currentDay()).tasks.find(t=>t.kind==='review');
    if(task&&reviewNumber>=task.count&&task.wordIds.every(id=>gradedWords.has(id)))completeActivity('vocab');
    if(reviewNumber>=wordSessionGoal||!wordQueue().length)wordDone=true;
  }
  activeAudio?.pause();activeAudio=null;wordId=wordDraft='';scheduleSave();render();
  document.querySelector('.word-face, .word-panel .empty button')?.focus();
}
function persistLesson(){
  if(!lessonDirty||!lessonPicked||!available())return false;
  const note=lessonDraft.trim();
  state.lessonNotes={...state.lessonNotes,[lessonPicked]:note};
  lessonDirty=false;scheduleSave();return true;
}
function pickLesson(key,task=null){
  if(key&&!Object.hasOwn(lessons,key))return;
  persistLesson();if(lessonPicked!==key)lessonCheckDraft='';
  lessonPicked=key;lessonDraft=state.lessonNotes?.[key]||'';lessonDirty=false;origin=task;
  go('dersler');
}
function workedExample(ex,title){
  if(!ex?.stem)return '';
  return `<section class="lesson-example"><div class="eyebrow">${esc(title)}</div><p>${esc(ex.stem)}</p>
    <details><summary>Çözümü göster</summary><p><strong>${esc(ex.answer)}</strong></p><p>${esc(ex.explanation)}</p></details></section>`;
}
function checkStatus(type){
  const status=learning.lessonStatus(state,type,lessons[type].transferChecks);
  if(!status.ready&&status.due)nextCheckAt=Math.min(nextCheckAt,Date.parse(status.due));
  return status;
}
function checkTime(due){
  const date=dateText(due,{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'});
  return `<time datetime="${esc(due)}">${esc(date)}</time>`;
}
function lessonDueLink(){
  if(state.run?.mode==='simulation')return '';
  const due=learning.dueLessons(state,lessons);
  const started=Object.keys(lessons).filter(k=>state.learning?.lessons?.[k]);
  const pending=started.filter(k=>checkStatus(k).pendingMethod);
  if(pending.length)return button('Ders yanıtını değerlendir','pick-lesson','linkbtn','book',`data-id="${esc(pending[0])}"`);
  if(due.length)return button(`${due.length} ders alıştırması hazır`,'pick-lesson','linkbtn','book',`data-id="${esc(due[0])}"`);
  return '';
}
function lessonRecall(status){
  const {check,ready,due,pendingMethod,attempts,seen,repeated}=status;
  const total=lessons[lessonPicked].transferChecks.length;
  const report=attempts?`<p class="form-hint">${seen} / ${total} farklı örnek · ${attempts} değerlendirme</p>`:'';
  if(!ready||!check){
    return due?`<section class="lesson-recall check-due" tabindex="-1">
      <div class="eyebrow">Hatırlama alıştırması</div>
      <h2>Sonraki alıştırma ${checkTime(due)}</h2>${report}
      <p>${status.lastGrade===2?'Bir sonraki örnekte de yanıtına dayanak göster.':'Aynı örneğe tekrar döneceksin. O zamana kadar başka bir konuda çalışabilirsin.'}</p>
      <small>Türkiye saati · Kendi değerlendirmen soru puanını etkilemez.</small>
    </section>`:'';
  }
  const miss=pendingMethod==='miss';
  const answer=`<div class="check-answer" tabindex="-1">
    ${lessonCheckDraft.trim()?`<p class="check-draft"><b>Yanıtın</b> · ${esc(lessonCheckDraft)}</p>`:''}
    <h3>Örnek yanıt</h3><p>${esc(check.answer)}</p>
    <h3>${esc(check.focus)}</h3><p>${esc(check.explanation)}</p>
    <p class="form-hint">${miss?'Yanıtı gözden geçir. Aynı örneği 10 dakika sonra yeniden deneyebilirsin.':'Yanıtını ve gerekçeni karşılaştır. Farklı sözcüklerle aynı anlamı verebilirsin.'}</p>
    <div class="recall-buttons">
      ${(miss?['Tekrara ekle']:['Yeniden deneyeceğim','Kısmen / yardımla','Gerekçesiyle yardımsız buldum'])
        .map((label,i)=>button(label,'lesson-grade',i===2||miss?'btn primary':'btn subtle','',`data-i="${i}"`)).join('')}
    </div>
  </div>`;
  return `<section class="lesson-recall" tabindex="-1">
    <div class="eyebrow">Hatırlama alıştırması · ${repeated?'Aynı örneği yeniden dene':'Yeni örnek'}</div>
    <h2>Kararını hangi ifade destekliyor?</h2>
    <p class="check-prompt">${esc(check.prompt)}</p>
    ${pendingMethod?answer:`<label class="retrieval">Yanıtını ve gerekçeni önce söyle ya da yaz
      <textarea id="lesson-check-draft" rows="2" maxlength="800" autocomplete="off" spellcheck="false" placeholder="İstersen buraya yazabilirsin.">${esc(lessonCheckDraft)}</textarea>
    </label>${recallButtons('lesson',lessonCheckDraft)}`}
    <small>Yazdığın yanıt kaydedilmez. Değerlendirmen sıradaki örneği ve tekrar zamanını belirler. Soru puanın değişmez.</small>
    ${report}
  </section>`;
}
function gradeLesson(grade){
  const checks=lessons[lessonPicked]?.transferChecks;
  if(route!=='dersler'||!checks||state.run?.mode==='simulation'||![0,1,2].includes(grade))return;
  const {pendingMethod,check,ready}=checkStatus(lessonPicked);
  if(!ready||!pendingMethod||!check||pendingMethod==='miss'&&grade!==0)return;
  const next=learning.recordLessonCheck(state,lessonPicked,checks,{id:check.id,grade,method:pendingMethod});
  if(next===state)return;
  state=next;lessonCheckDraft='';scheduleSave();render();
  document.querySelector('.lesson-recall')?.focus();
}
function lessonCard(k,l,i){
  const status=checkStatus(k),read=state.lessonsRead?.includes(k);
  const review=status.pendingMethod?'Yanıtını değerlendir':
    status.ready&&status.attempts?'Alıştırma zamanı geldi':status.due?`Sonraki alıştırma · ${checkTime(status.due)}`:'İlk alıştırmayı dene';
  return `<button class="lesson-card" data-action="pick-lesson" data-id="${esc(k)}">
    <div><span class="symbol ${['teal','gold','violet'][i%3]}">${icon(['book','pen','layers','map','cards'][i%5])}</span>${read?tag('Okundu'):''}</div>
    <small>${esc(engine.TYPES[k])}</small><h2>${esc(l.title)}</h2><p>${esc(l.objective)}</p>
    <span class="lesson-open">${review} ${icon('arrow',15)}</span>
  </button>`;
}
function lessonsPage(){
  if(state.run?.mode==='simulation')return heading('Dersler','Deneme sürerken ders alıştırmaları ve çözümler kapalı.')+
    `<section class="panel">${link('Denemeye dön','pratik','arrow','btn primary')}</section>`;
  const keys=Object.keys(lessons),completed=state.lessonsRead||[],n=keys.indexOf(lessonPicked);
  if(n>=0){
    const l=lessons[lessonPicked],read=completed.includes(lessonPicked);
    const adjacent=(position,text)=>keys[position]?button(text,'pick-lesson','linkbtn','',`data-id="${esc(keys[position])}"`):'';
    const status=checkStatus(lessonPicked),recall=lessonRecall(status);
    const review=status.attempts>0||!!status.pendingMethod;
    const material=`<h2>Çözüm adımları</h2><ol class="steps">${(l.steps||[]).map(t=>`<li>${esc(t)}</li>`).join('')}</ol>
        ${workedExample(l.example,'Çözümlü örnek')}
        ${l.trap?`<h3>Sık karşılaşılan tuzak</h3><p>${esc(l.trap)}</p>`:''}
        ${workedExample(l.transfer,'Şimdi sen dene')}
        ${l.practice?`<h3>Uygulama</h3><p>${esc(l.practice)}</p>`:''}`;
    return heading(l.title,l.objective,button('Tüm dersler','lesson-list','btn subtle','book'))+
      `<article class="panel lesson-body">
        <div class="lesson-nav">${adjacent(n-1,'‹ Önceki ders')}<span class="eyebrow">${n+1} / ${keys.length} · ${esc(engine.TYPES[lessonPicked])}</span>${adjacent(n+1,'Sonraki ders ›')}</div>
        ${review?`${recall}<details class="lesson-material"><summary>Ders anlatımı ve çözümlü örnekler</summary>${material}</details>`:material+recall}
        <label class="lesson-note">Bu dersten aklımda kalan <small>(isteğe bağlı)</small>
          <textarea id="lesson-note" rows="3" maxlength="3000" placeholder="Bir sonraki soruda hangi ipucuna bakacağım?">${esc(lessonDraft)}</textarea></label>
        <div class="actions">${button('Notumu kaydet','lesson-save','linkbtn','bookmark')}
        ${button(read?'Okundu · Plana işle':'Dersi okudum','lesson-done','btn subtle','check')}
        ${button('Bu türde soru çöz','lesson-quiz','btn primary','pen')}</div>
      </article>`;
  }
  const next=keys.find(k=>!completed.includes(k)),due=lessonDueLink();
  return heading('Dersler','Dersi okuyabilir, bir örneği kendi başına deneyebilir ve sonra tekrar edebilirsin. Okuma ve alıştırma ayrı kaydedilir.')+
    `<section class="panel lesson-progress"><div><h2>${completed.length} / ${keys.length} ders okundu</h2>${meter(completed.length,keys.length)}</div>
      ${due||(next?button(`${engine.TYPES[next]} dersini aç`,'pick-lesson','btn subtle','book',`data-id="${esc(next)}"`):link('Soru atölyesi','pratik','arrow','btn subtle'))}</section>`+
    `<div class="lesson-grid">${Object.entries(lessons).map(([k,l],i)=>lessonCard(k,l,i)).join('')}</div>`;
}
function confidencePanel(){
  const c=learning.confidenceSummary(state,Date.now(),bank);
  return `<section class="confidence-panel">
    <h2>Güvenim ve doğruluğum</h2>
    <p class="form-hint">${c.total?'Güven düzeyi belirttiğin ilk, ipucusuz yanıtlar. Boşlar ve tekrarlar hariç. Az sayıda yanıtla oranlar hızla değişebilir.':'Bir soru çözerken güven düzeyini seçersen ilk, ipucusuz yanıtlarını burada karşılaştırabilirsin.'}</p>
    <table class="confidence-table">
      <caption>Güven düzeyine göre doğru yanıtlar · Tüm zamanlar</caption>
      <thead><tr><th scope="col">Güven</th><th scope="col">Doğru / Yanıt</th><th scope="col">Doğruluk</th></tr></thead>
      <tbody>${c.groups.map(g=>`<tr><th scope="row">${esc(g.label)}</th>
        <td>${g.correct} / ${g.total}</td><td>${pct(g.accuracy)}</td></tr>`).join('')}</tbody>
    </table>
    ${c.highWrong||c.lowCorrect?`<div class="confidence-actions">
      ${c.highWrong?button(`Emin olduğum ${c.highWrong} yanlışı incele`,'first-confident-errors','linkbtn','list'):''}
      ${c.lowCorrect?button(`Emin olmadan verdiğim ${c.lowCorrect} doğruyu incele`,'first-uncertain-correct','linkbtn','check'):''}
    </div>`:''}
  </section>`;
}
function historyRows(){
  const week=historyWindow==='week'?engine.weeklySummary(state,bank):null;
  const hidden=new Set(state.run?.mode==='simulation'?state.run.ids:[]);
  const first=historyGroup?new Set(learning.confidenceSummary(state,Date.now(),bank)[historyGroup]):null;
  return state.attempts.slice().reverse().filter(a=>
    questionMap.has(a.questionId)&&!hidden.has(a.questionId)&&
    (analyticsTab!=='errors'||!a.correct)&&(!historyType||a.type===historyType)&&
    (!historyCause||a.reportedError===historyCause)&&(!historyConfidence||(!a.correct&&a.confidence===3&&!a.assisted&&!a.hinted&&a.choice!=null))&&
    (!first||first.has(a))&&
    (!week||localDay(a.at)>=week.startDate&&localDay(a.at)<=week.endDate));
}
function errorNotebook(){
  const errors=analyticsTab==='errors',rows=historyRows();
  const controls=`<div class="history-filters"><label>Soru türü<select id="history-type">${typeOptions(historyType,true).replace('Karma','Tümü')}</select></label>
    <label>Dönem<select id="history-window"><option value="all">Tüm zamanlar</option><option value="week" ${historyWindow==='week'?'selected':''}>Son 7 gün</option></select></label>
    <label>Belirttiğim neden<select id="history-cause"><option value="">Tümü</option>${Object.entries(engine.ERROR_CODES).map(([k,v])=>`<option value="${k}" ${historyCause===k?'selected':''}>${esc(v)}</option>`).join('')}</select></label>
    ${historyGroup?`<div class="history-group">
      <p>${historyGroup==='lowCorrectAttempts'?'Yalnızca güveninin düşük olduğu doğru ilk yanıtlar. Kararını hangi ifade destekledi?':'Yalnızca güveninin yüksek olduğu yanlış ilk yanıtlar.'} İpucu kullandığın yanıtlar ve tekrarlar hariç.</p>
      ${button('Güven filtresini kaldır','clear-confidence-filter','linkbtn','close')}</div>`:
      `<label class="checkline"><input type="checkbox" id="history-confidence" ${historyConfidence?'checked':''}> Emin olduğum yanlışlar</label>`}</div>`;
  const body=rows.slice(0,historyLimit).map(a=>{
    const q=questionMap.get(a.questionId);
    return `<details class="error-item" ${a.choice==null?`data-history-solution="${esc(q.id)}"`:''}><summary><div><strong>${esc(q.label||engine.TYPES[q.type])}</strong>
      <small>${esc(q.skill||q.id)} · ${esc(dateText(a.at,{day:'numeric',month:'short',year:'numeric'}))}</small></div>
      ${tag(a.choice==null?'Boş':a.correct?'Doğru':'Yanlış',a.correct?'':'warm')}${icon('down',15)}</summary>
      ${passage(q)}<p class="result-stem">${esc(q.stem)}</p>
      ${a.choice!=null?`<p>Seçimin ${letters[a.choice]} · ${esc(q.options[a.choice])}</p>`:''}
      <p><strong>Doğru cevap ${letters[q.answer]}</strong> · ${esc(q.options[q.answer])}</p>
      <p>${esc(q.explanations?.[q.answer]||q.rationale)}</p>
      ${a.choice!=null&&!a.correct?`<p>${esc(q.explanations?.[a.choice])}</p>`:''}
      ${a.assisted?' <small>İpucuyla yanıtlandı</small>':''}
      ${causeSelector(q,{choice:a.choice,attemptId:a.id})}
      <div class="actions">${button('Dersi aç','pick-lesson','btn small','book',`data-id="${esc(q.type)}"`)}
      ${button('Yeniden çöz','retry-one','btn small','repeat',`data-id="${esc(q.id)}"`)}</div>
    </details>`;
  }).join('');
  return controls+`<div class="section-head"><h2>${errors?'Yanlış ve boş yanıtlar':'Yanıt geçmişi'} · ${rows.length}</h2>
    ${errors&&rows.length?button('Bu hataları çalış','retry-history','btn subtle','repeat'):''}</div>
    ${state.run?.mode==='simulation'?'<p class="form-hint">Açık denemendeki sorular bitirene kadar gizli.</p>':''}
    ${body||empty('history','Bu seçimde yanıt yok','Filtreleri değiştirebilir veya yeni bir soru seti çözebilirsin.',link('Soru atölyesine git','pratik','arrow','btn subtle'))}
    ${rows.length>historyLimit?button('Daha fazla göster','more-history','btn subtle','down'):''}`;
}
function studyProfile(s,w){
  const dx=w.diagnostic,rows=Object.entries(engine.TYPES).sort(([a],[b])=>(s.byType[b]?.priority||0)-(s.byType[a]?.priority||0));
  return `<div class="section-head"><div><h2>Soru türlerine göre ilk yanıtlar</h2><p>İlk karşılaşmada ipucu kullanmadan verdiğin yanıtlar ve deneme boşları hesaba katılır. Az sayıda yanıt geçici bir izlenim verir.</p></div></div>
    <div class="skill-list">${rows.map(([k,l])=>{
      const t=s.byType[k]||{};
      return `<div class="skill-row"><div><strong>${esc(l)}</strong><small>${t.total?`${t.correct} / ${t.total} doğru`:'Henüz ölçülmedi'}</small></div>
       ${meter((t.accuracy||0)*100)}<b>${pct(t.accuracy)}</b>
       <div class="skill-actions">${button('Ders','pick-lesson','linkbtn','book',`data-id="${k}" aria-label="${esc(l)} dersi"`)}${button('5 soru','skill-practice','linkbtn','pen',`data-id="${k}" aria-label="${esc(l)} · 5 soru"`)}</div></div>`;
    }).join('')}</div>
    <section class="diagnostic-note"><h3>Tarama · ${dx.completed} / ${dx.total} soru tamamlandı</h3>
      <p class="form-hint">Bu tarama dil bilgisi ağırlıklıdır. Her türü eşit ölçmez. Bankada ${w.remainingNew} yeni rutin soru kaldı.</p>
      ${button(dx.completed===dx.total?'Taramayı tekrar et':'Taramaya devam et','diagnostic','btn subtle','target')}</section>`;
}
function analyticsPage(){
  const s=summary(),w=engine.weeklySummary(state,bank),tabs=[['overview','Beceri profili'],['errors','Hata defteri'],['history','Geçmiş']];
  return heading('İlerlemem','İpucusuz ilk yanıtlarını, tekrarlarını ve yanlışlarının nedenlerini ayrı incele.')+
    `<div class="metrics">${metric('target','İlk yanıtta doğruluk',pct(s.firstAccuracy),`${s.firstCorrect} / ${s.firstTotal} doğru`,'teal')}${metric('repeat','Tekrar yanıtları',s.repeatTotal,'yanıt','gold')}${metric('cards','Tekrarı gelen',s.dueCount,'kayıt','violet')}</div>
    ${analyticsTab==='overview'?weekCard(w,true):''}
    <section class="panel analysis"><div class="tabs">${tabs.map(([k,l])=>button(l,'analysis-tab',`tab ${analyticsTab===k?'on':''}`,'',`data-k="${k}" aria-pressed="${analyticsTab===k}"`)).join('')}</div>
    ${analyticsTab==='overview'?confidencePanel()+studyProfile(s,w):errorNotebook()}</section>`;
}
let historyLimit=40;
function settingsPage(){
 const c=state.config,p=profile,t=p.baselineTotal,v=p.baselineCorrect;
 return heading('Profil ve ayarlar','Çalışma süreni, sınav hedefini ve kişisel başlangıç bilgilerini düzenle.')+
 `<div class="settings-layout"><section class="panel"><div class="section-head"><h2>Çalışma profilim</h2>${icon('settings')}</div><form id="profile-form"><div class="fields">
 <label class="wide">Görünen ad<input name="displayName" maxlength="80" autocomplete="nickname" value="${esc(p.displayName||'')}"></label>
 <label>Hedef puan<input type="number" name="target" min="0" max="100" required value="${esc(c.target)}"></label>
 <label>Günlük süre (dakika)<input type="number" name="dailyMinutes" min="10" max="240" required value="${esc(c.dailyMinutes)}"></label>
 <label>Plan başlangıcı<input type="date" name="startDate" required value="${esc(c.startDate)}"></label>
 <label>Sınav tarihi<input type="date" name="examDate" value="${esc(c.examDate||'')}"></label>
 <label>Önceki doğru sayısı<input type="number" name="baselineCorrect" min="0" max="80" value="${esc(v??'')}" placeholder="İsteğe bağlı"></label>
 <label>Önceki toplam soru<input type="number" name="baselineTotal" min="1" max="80" value="${esc(t??'')}" placeholder="Örn. 80"></label>
 <label class="wide">Sınav deneyimi<textarea name="examExperience" rows="3" maxlength="10000" placeholder="Süre, zorlandığın türler veya çalışma notun">${esc(typeof p.examExperience==='string'?p.examExperience:'')}</textarea></label></div>
 <div class="actions"><button class="btn primary" type="submit">${icon('check',17)}Ayarları kaydet</button></div></form>
 ${profileExtras(p)}</section><div class="stack"><section class="panel"><h2>Başlama planım</h2><div id="intention-card" class="intention">${intentionContent()}</div></section><section class="panel" id="offline-panel">${offlinePanel()}</section><section class="panel backup"><div class="section-head"><h2>Çalışma yedeği</h2>${icon('download')}</div><p class="form-hint">Yedek, profilini ve bu çalışma alanındaki ilerlemeni içerir. Dosyada sınav bilgilerin ve kişisel notların olabilir. Güvenli bir yerde sakla. İçe aktarmadan önce dosyanın özeti gösterilir.</p><div class="actions">${button('Yedeği indir','export','btn subtle','download')}${button('İçe aktar','import','btn subtle','upload')}</div>${state.unreadableHistory?.length?`<p class="form-hint">${state.unreadableHistory.length} eski kayıt istatistik dışında tutuldu. İndirdiğin yedekte özgün değerler korunur.</p>`:''}<input id="backup-input" type="file" accept="application/json,.json"></section><section class="panel"><div class="section-head"><h2>${identity?'Hesap kaydı':'Cihaz kaydı'}</h2>${icon('lock')}</div><p class="form-hint">${identity?'Değişiklikler internet üzerinden hesabına kaydedilir. Bu cihaza ayrı bir ilerleme kopyası yazılmaz.':'Bu tarayıcıdaki kayıt aynı cihazı kullanan kişilerce görülebilir. Kendi özel çalışma alanın için giriş yapabilirsin.'}</p><div class="actions">${link(identity?'Hesabı aç':'Hesaba giriş yap','hesap','user','btn subtle')}</div></section></div></div>`;
}
const fieldNames={baselineDate:'Sınav tarihi',baselineScore:'Doğru oranından hesaplanan karşılık (resmî puan değil)',baselineWrong:'Yanlış sayısı',baselineBlank:'Boş sayısı',preparationNotes:'Hazırlık notları',baselineMapping:'Tür eşlemesinin dayanağı',baselineBreakdown:'Soru türlerine göre önceki sonuç',baselineByType:'Başlangıç düzeyi',basis:'Dayanak',notes:'Notlar',correct:'Doğru',total:'Toplam',wrong:'Yanlış',confidence:'Güven',source:'Kaynak',inferred:'Çıkarım',questionRange:'Soru aralığı',label:'Soru türü',accuracy:'Doğruluk',examExperience:'Sınav deneyimi',baselineCorrect:'Doğru sayısı',baselineTotal:'Toplam soru'};
function dataView(value,level=0){
 if(value===null||value===undefined)return '—';
 if(typeof value==='boolean')return value?'Evet':'Hayır';
 if(typeof value!=='object')return esc(value);
 if(level>5)return '';
 if(Array.isArray(value))return `<ul>${value.map(x=>`<li>${dataView(x,level+1)}</li>`).join('')}</ul>`;
 return `<dl class="facts">${Object.entries(value).map(([k,v])=>`<dt>${esc(fieldNames[k]||engine.TYPES[k]||k)}</dt><dd>${dataView(v,level+1)}</dd>`).join('')}</dl>`;
}
function profileExtras(p){
 const pairs=Object.entries(p.baselineByType||{}).filter(([k,v])=>Object.hasOwn(engine.TYPES,k)&&v&&Number.isInteger(v.correct)&&Number.isInteger(v.total));
 const stats=Object.fromEntries(['baselineDate','baselineScore','baselineWrong','baselineBlank'].filter(k=>p[k]!=null).map(k=>[k,k==='baselineScore'&&Number.isFinite(p[k])?new Intl.NumberFormat('tr-TR').format(p[k]):k==='baselineDate'&&dateValid(p[k])?dateText(dayDate(p[k],1),{day:'numeric',month:'long',year:'numeric'}):p[k]]));
 const legacy=p.baselineBreakdown?dataView(p.baselineBreakdown):'';
 const mapping=p.baselineMapping||'Soru aralıklarından çıkarılan tür dağılımı yaklaşık bir başlangıç bilgisidir.';
 const sheet=p.answerSheet&&typeof p.answerSheet.key==='string'&&typeof p.answerSheet.answers==='string'?p.answerSheet:null;
 const answerRows=sheet?Array.from({length:Math.min(80,sheet.key.length,sheet.answers.length)},(_,i)=>({n:i+1,key:sheet.key[i],answer:sheet.answers[i],ok:sheet.key[i]===sheet.answers[i]})):[];
 const answerView=answerRows.length?`<details class="answer-sheet"><summary>${answerRows.length} soruluk cevap kâğıdı karşılaştırması · ${answerRows.filter(x=>x.ok).length}/${answerRows.length} doğru</summary><p class="form-hint">ÖSYM ekranındaki cevap anahtarı ile işaretlediğin yanıtlar yan yana gösterilir. ${identity?'Kişisel profil kaydındaki karşılaştırmadır.':'Cihaz kaydı bu tarayıcıdaki diğer kişilerce görülebilir.'}</p><div class="table-scroll"><table class="baseline-table"><thead><tr><th scope="col">Soru</th><th scope="col">Anahtar</th><th scope="col">Yanıtın</th><th scope="col">Durum</th></tr></thead><tbody>${answerRows.map(x=>`<tr><th scope="row">${x.n}</th><td>${esc(x.key)}</td><td>${esc(x.answer)}</td><td>${x.ok?'<span class="tag" style="background:#e5f4e9;color:#286547">Doğru</span>':'<span class="tag" style="background:#ffebe7;color:#98473c">Yanlış</span>'}</td></tr>`).join('')}</tbody></table></div>${sheet.source?`<p class="form-hint">${esc(sheet.source)}</p>`:''}</details>`:'';
 if(!pairs.length&&!Object.keys(stats).length&&!legacy&&!p.preparationNotes&&!p.previousBaseline&&!answerView)return '';
 return `<div class="profile-meta"><h3>Önceki sınav kaydı</h3>${dataView(stats)}${pairs.length?`<h3>Soru türlerine göre sonuç</h3><p class="form-hint">${esc(mapping)}</p><table class="baseline-table"><thead><tr><th scope="col">Soru türü</th><th scope="col">Doğru</th><th scope="col">Soru</th></tr></thead><tbody>${pairs.map(([k,v])=>`<tr><th scope="row">${esc(engine.TYPES[k])}</th><td>${esc(v.correct)}</td><td>${esc(v.total)}</td></tr>`).join('')}</tbody></table>`:''}${answerView}${legacy}${p.preparationNotes?`<h3>Hazırlık notları</h3><div class="detail-copy">${dataView(p.preparationNotes)}</div>`:''}${p.previousBaseline?`<details><summary>Önceki kayıt ayrıntıları</summary>${dataView(p.previousBaseline)}</details>`:''}</div>`;
}
function accountPage(){
 if(restoreUnavailable)return heading('Oturum kontrol edilemedi','Hesabındaki çalışmaların için bağlantını kontrol et. Cihaz kaydını ayrı olarak açabilirsin.')+
   `<section class="panel auth-panel">${authMessage?`<p class="message" role="status">${esc(authMessage)}</p>`:""}<p class="form-hint">Cihazdaki kayıt hesabına otomatik aktarılmaz. Bu cihazı paylaşan kişiler tarayıcı kaydını görebilir.</p>
   <div class="actions">${button('Yeniden dene','reload-account','btn primary','repeat')}${button('Cihazda devam et','open-guest','btn subtle','user')}</div></section>`;
 const msg=authMessage?`<p class="message" role="status">${esc(authMessage)}</p>`:'';
 if(identity&&!identity.recovery&&!accountLoadFailure)return heading('Hesabım','Kişisel çalışma kaydını ve oturumunu yönet.')+`<section class="panel auth-panel"><div class="section-head"><h2>${esc(profile.displayName||'Hesap bilgileri')}</h2>${tag(identity.isAdmin?'Yönetici':'Üye')}</div><p class="account-meta">${esc(identity.email)}</p>${msg}<div class="actions">${link('Profil ayarları','ayarlar','settings','btn subtle')}${identity.isAdmin?link('Yönetim','yonetim','shield','btn subtle'):''}${button('Çıkış yap','logout','btn subtle','user')}</div></section>`;
 if(accountLoadFailure)return heading('Hesap kaydı açılamadı','Oturumun açık. Özel kaydına erişmek için bağlantıyı yeniden dene.')+`<section class="panel auth-panel">${msg}<div class="actions">${button('Yeniden dene','reload-account','btn primary','repeat')}${button('Çıkış yap','logout','btn subtle','user')}</div></section>`;
 const recovery=identity?.recovery||authMode==='recovery',forgot=authMode==='forgot',reg=authMode==='register';
 const title=recovery?'Yeni parola belirle':forgot?'Parolamı unuttum':reg?'Hesap oluştur':'Giriş yap';
 return heading('Kişisel çalışma alanım','Hesabına giriş yaparak aynı ilerlemeyi farklı cihazlarda açabilirsin.')+`<section class="panel auth-panel"><div class="section-head"><h2>${title}</h2><span class="symbol teal">${icon('lock')}</span></div>
 ${recovery||forgot?'':`<div class="tabs">${button('Giriş yap','auth-mode',`tab ${!reg?'on':''}`,'','data-mode="login"')}${button('Kayıt ol','auth-mode',`tab ${reg?'on':''}`,'','data-mode="register"')}</div>`}${msg}
 ${reg||forgot?'<p class="form-hint">Doğrulama ve parola yenileme e-postaları için teslimat henüz doğrulanmadı. Bu sırada tüm derslere cihaz kaydıyla erişebilirsin.</p>':''}
 <form class="auth-form" id="auth-form">${recovery?'':'<label>E-posta adresi<input name="email" type="email" autocomplete="email" required maxlength="254" placeholder="ornek@adres.com"></label>'}
 ${forgot?'':`<label>${recovery?'Yeni parola':'Parola'}<input id="account-password" name="password" type="password" autocomplete="${reg||recovery?'new-password':'current-password'}" minlength="${reg||recovery?8:1}" required ${reg||recovery?'placeholder="En az 8 karakter"':''}></label>`}
 ${forgot?'':button('Parolayı göster','password-view','linkbtn','eye','aria-controls="account-password" aria-pressed="false"')}
 <button class="btn primary" type="submit" ${authBusy?'disabled':''}>${authBusy?'İşlem sürüyor…':forgot?'Yenileme bağlantısı iste':title}</button></form>
 ${!reg&&!recovery&&!forgot?button('Parolamı unuttum','auth-mode','linkbtn','','data-mode="forgot"'):forgot?button('Girişe dön','auth-mode','linkbtn','','data-mode="login"'):''}
 ${recovery?button('Oturumu kapat','logout','linkbtn','user'):`<p class="form-hint">Cihaz ve hesap kayıtları ayrıdır. Çalışmanı taşımak için ayarlardan önce yedek indir. İçe aktarma hedef kaydı değiştirir.</p>${link('Cihazda devam et','bugun','arrow')}`}</section>`;
}
function adminPage(){
 if(!identity?.isAdmin)return heading('Yönetim','Bu alan yetkili yönetici hesabıyla açılır.')+`<section class="panel">${empty('shield','Yönetici yetkisi gerekiyor','Hesabını kontrol etmek için oturum ekranını açabilirsin.',link('Hesabı aç','hesap','user','btn subtle'))}</section>`;
 const p=adminDetail?.profile?.data||{},s=adminDetail&&engine.summarize(normalizeState(adminDetail.progress?.data),bank);
 return heading('Yönetim','Kayıtlı üyelerin profilini ve çalışma ilerlemesini incele.',button('Listeyi yenile','admin-reload','btn subtle','repeat'))+
 `<div class="admin-layout"><section class="panel"><h2>Üyeler</h2>${adminError?`<p class="message">${esc(adminError)}</p>`:''}<div class="admin-users">${adminRows===null?'<p class="muted">Üyeler yükleniyor…</p>':adminRows.map(u=>`<button data-action="admin-user" data-id="${esc(u.id)}"><strong>${esc(u.displayName||'Ad belirtilmemiş')}</strong><small>${esc(u.email||u.id)}</small></button>`).join('')||'<p class="muted">Gösterilecek üye yok.</p>'}</div></section><section class="panel"><h2>Üye ayrıntısı</h2>${adminDetail?`<dl class="facts"><dt>Görünen ad</dt><dd>${esc(p.displayName||'—')}</dd><dt>Hedef puan</dt><dd>${esc(p.target??adminDetail.progress?.data?.config?.target??'—')}</dd><dt>Başlangıç sonucu</dt><dd>${esc(p.baselineCorrect??'—')} / ${esc(p.baselineTotal??'—')}</dd><dt>İlk yanıtlar</dt><dd>${s.firstCorrect} / ${s.firstTotal}</dd><dt>Tekrar yanıtı</dt><dd>${s.repeatTotal}</dd></dl>${typeof p.examExperience==='string'?`<h3>Sınav deneyimi</h3><p class="detail-copy">${esc(p.examExperience||'—')}</p>`:''}${profileExtras(p)}`:'<p class="muted">İncelemek istediğin üyeyi seç.</p>'}</section></div>`;
}
async function loadAdmin(){
  if(!identity?.isAdmin||adminLoading)return;
  adminLoading=true;
  const epoch=accountEpoch,request=++adminRequest;
  try{
    const rows=await api.adminList();
    if(epoch===accountEpoch&&request===adminRequest){adminRows=rows;adminError='';}
  }catch(err){
    if(epoch===accountEpoch&&request===adminRequest){adminError=err.message;adminRows=[];}
  }finally{
    if(epoch===accountEpoch){adminLoading=false;if(route==='yonetim')render();}
  }
}
const pages={bugun:dashboard,plan:planPage,pratik:practicePage,kelime:wordsPage,dersler:lessonsPage,ilerleme:analyticsPage,ayarlar:settingsPage,hesap:accountPage,yonetim:adminPage};
function render(){
  if(!ready)return;
  if(!available())route='hesap';
  const focused=document.activeElement;
  const restore=focused?.closest('main')&&focused.tagName==='BUTTON'?Array.from(focused.attributes)
    .filter(a=>a.name.startsWith('data-')).map(a=>`[${a.name}="${CSS.escape(a.value)}"]`).join(''):'';
  renderShell();
  renderedDay=localDay();nextCheckAt=Infinity;
  $('main').innerHTML=`<div id="save-banner">${saveBanner()}</div>`+pages[route]();
  if(restore){
    const next=$('main').querySelector(restore);
    if(next&&!next.disabled)next.focus({preventScroll:true});
  }
  document.title=`${routes[route][0]} · YDS 90`;
  startClock();
  if(route==='yonetim'&&adminRows===null&&!adminLoading&&identity?.isAdmin)loadAdmin();
}
function go(key){
  if(!Object.hasOwn(routes,key))return;
  if(location.hash===`#${key}`){routeChange();return;}
  location.hash=key;
}
function routeChange(){
  if(!ready||restoreBusy)return;
  if(location.hash==='#main'){$('main').focus();return;}
  const key=location.hash.slice(1);
  persistRepair();
  if(route==='dersler')persistLesson();
  if(route==='kelime'){activeAudio?.pause();activeAudio=null;}
  captureTime();
  if(state.run&&route==='pratik')scheduleSave();
  if(route==='yonetim'&&key!=='yonetim'){adminRequest++;adminDetail=null;adminRows=null;adminError='';}
  route=available()&&Object.hasOwn(routes,key)?key:available()?'bugun':'hesap';
  closeModal();pendingImport=null;examPending=null;
  expired();render();
  window.scrollTo(0,0);$('main').focus({preventScroll:true});
}
function modal(title,content){
  closeModal();
  const opener=document.activeElement;
  $('overlay').innerHTML=`<dialog id="dialog" class="modal" aria-labelledby="dialog-title"><div class="modal-head"><h2 id="dialog-title">${esc(title)}</h2><button type="button" data-action="dismiss" aria-label="Kapat">${icon('close',18)}</button></div>${content}</dialog>`;
  const d=$('dialog');
  d.addEventListener('cancel',e=>{if(restoreBusy)e.preventDefault();});
  d.addEventListener('close',()=>{
    if(!d.isConnected)return;
    d.remove();pendingImport=null;examPending=null;
    if(opener?.isConnected)opener.focus({preventScroll:true});
  },{once:true});
  d.showModal();
}
function closeModal(){const d=$('dialog');if(d?.open)d.close();}
function download(text,name){
  const file=new Blob([text],{type:'application/json'}),u=URL.createObjectURL(file),a=document.createElement('a');
  a.href=u;a.download=`yds90-${name}-${localDay()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);
}
function exportBackup(){
  if(!available())return;
  persistRepair();persistLesson();captureTime();startClock();
  download(JSON.stringify({format:'yds90-backup',version:1,exportedAt:new Date().toISOString(),profile,progress:state},null,2),'yedek');
}
async function readBackup(file){
  if(!file||!available()||restoreBusy)return;
  const epoch=accountEpoch,seq=++readSequence;
  pendingImport=null;
  try{
    if(file.size>10*1024*1024)throw Error();
    const input=await file.text();
    if(epoch!==accountEpoch||seq!==readSequence||route!=='ayarlar'||!available()||restoreBusy)return;
    const data=parseBackup(JSON.parse(input),studyContext(),Boolean(identity));
    if(!data)throw Error();
    const p=data.progress;
    pendingImport={...data,epoch,seq};
    modal('Yedeği geri yükle',`<p>Dosyada ${p.attempts.length} soru yanıtı, ${Object.keys(p.reviews).length} tekrar kaydı${p.run?' ve açık bir oturum':''} var.</p>
      <p class="form-hint">Onayladığında ${identity?'bu hesaptaki':'bu tarayıcıdaki'} profil ve ilerleme dosyanın içeriğiyle değiştirilir. ${state.run?'Mevcut açık oturum da değiştirilir.':''} Önce şimdiki kaydını indirebilirsin.</p>
      <div class="actions">${button('Vazgeç','dismiss','btn subtle')}${button('Yedeği indir','export','btn subtle','download')}${button('Yedeği geri yükle','confirm-import','btn primary','upload')}</div>`);
  }catch{
    if(epoch===accountEpoch&&seq===readSequence)toast('Yedek okunamadı. Dosyayı, boyutunu ve kayıtların geçerliliğini kontrol et. Mevcut kaydın değişmedi.');
  }
}
async function restoreBackup(){
  const data=pendingImport;
  if(!data||data.epoch!==accountEpoch||data.seq!==readSequence||!available()||restoreBusy||route!=='ayarlar')return;
  if(identity&&cloudBlocked||!identity&&guestConflict){closeModal();toast('Önce bu sekmedeki kayıt sorununu çöz.');return;}
  const {epoch,seq}=data;
  restoreBusy=true;
  $('dialog')?.querySelectorAll('button').forEach(b=>b.disabled=true);
  try{
    await serial;
    if(epoch!==accountEpoch||seq!==readSequence||cloudBlocked||!available())return;
    if(identity){
      pendingWrites++;updateStatus();
      const saved=await api.saveAccount(data.profile,data.progress,profileRev,progressRev);
      if(epoch!==accountEpoch)return;
      profileRev=saved.profile.revision;progressRev=saved.progress.revision;
    }else if(!storeGuest(data.profile,data.progress,true)){
      toast(storageProblem);return;
    }
    // Swap the open document only after storage confirms the whole replacement.
    profile=data.profile;state=data.progress;resetView();readSequence++;adminRequest++;
    toast('Çalışma yedeği geri yüklendi.');
  }catch(err){
    if(epoch===accountEpoch)cloudProblem(err);
  }finally{
    if(epoch===accountEpoch){
      pendingWrites=0;restoreBusy=false;pendingImport=null;closeModal();routeChange();
    }
  }
}

function taskAction(d,index){
 const t=tasksOf(d).tasks[index];if(!t)return;
 if(t.kind==='reflect'){
 modal('Çalışma notu',`<form id="reflection-form" class="reflection" data-day="${d}" data-task="${esc(t.id)}"><label>${esc(t.label)}<textarea name="note" rows="5" maxlength="3000" required>${esc(state.notes?.[`${d}:${t.id}`]||'')}</textarea></label><div class="actions"><button class="btn primary" type="submit">Notu kaydet</button></div></form>`);return;
 }
 if(t.kind==='practice'||t.kind==='simulation'){
   if(state.run){go('pratik');toast('Önce açık oturumunu tamamlayabilirsin.');return;}
   const task={day:d,taskId:t.id,kind:t.kind};
   if(t.kind==='simulation')confirmExam(t.form,task);
   else beginQuiz('adaptive',{count:t.count,focusType:t.focusType,strategy:t.strategy,newLimit:t.newLimit,origin:task});
   return;
 }
 const task={day:d,taskId:t.id,kind:t.kind,type:t.type,count:t.count||1,wordIds:t.wordIds||[]};
 if(t.kind==='lesson')pickLesson(t.type,task);
 if(t.kind==='review'){resetWords('all',task);go('kelime');}
}
function jumpTo(i){
  const r=state.run;
  if(!r||!Number.isInteger(i)||i<0||i>=r.ids.length||expired())return;
  captureTime();r.index=i;r.viewed[r.ids[i]]=true;scheduleSave();render();
  document.querySelector('.qstem')?.focus({preventScroll:true});window.scrollTo(0,0);
}
function useGuest(message=''){
  rebind();identity=null;readGuest();authMode='login';authMessage=message;
}
function failedAccount(user,err){
  rebind();identity=user;accountLoadFailure=true;
  state=fallbackState();profile={};authMessage=err.message;
}
async function signOut(force=false){
  if(actionBusy||authBusy)return;
  actionBusy=true;
  const epoch=accountEpoch;
  try{
    captureTime();
    if(state.run&&available())await scheduleSave();
    await serial;
    if(epoch!==accountEpoch)return;
    if(cloudBlocked&&!force){confirmUnsavedLogout();return;}
    await api.logout();
    if(epoch!==accountEpoch)return;
    useGuest('Çıkış yapıldı. Bu cihazdaki çalışma alanı açık.');
    go('hesap');render();
  }catch(err){
    if(epoch===accountEpoch){toast(err.message);startClock();}
  }finally{actionBusy=false;}
}
function confirmUnsavedLogout(){
 modal('Çıkış yap',`<p>Bu sekmede henüz kaydedilmemiş değişiklikler var. Çıkıştan önce yedeğini indirebilirsin.</p><div class="actions">${button('Yedeği indir','export','btn subtle','download')}${button('Çıkış yap','force-logout','btn primary')}</div>`);
}
async function reloadAccount(){
  if(actionBusy||authBusy)return;
  closeModal();actionBusy=true;
  const epoch=accountEpoch;
  try{
    await serial;
    if(epoch!==accountEpoch)return;
    const current=await api.getSession();
    if(epoch!==accountEpoch)return;
    if(current){
      if(identity&&current.id!==identity.id){clearPrivateView();return;}
      if(!await openAccount(current))return;
      toast('Hesaptaki güncel kayıt yüklendi.');
      go(current.recovery?'hesap':'bugun');
    }else{
      useGuest('Oturum bulunamadı. Çalışman cihaz kaydında devam ediyor.');
      go('hesap');
    }
    render();
  }catch(err){if(epoch===accountEpoch){authMessage=err.message;toast(err.message);render();}}
  finally{actionBusy=false;}
}
async function submitAuth(f){
  if(authBusy||actionBusy)return;
  const data=new FormData(f),email=String(data.get('email')||'').trim(),pw=String(data.get('password')||'');
  const mode=identity?.recovery?'recovery':authMode,epoch=accountEpoch;
  if(guestUnsaved&&['login','register'].includes(mode)&&!f.dataset.confirmed){
    modal('Bu sekmede kaydedilmemiş değişiklikler var',`<p>Girişte cihaz kaydı otomatik aktarılmaz. Devam etmeden önce değişikliklerinin yedeğini indirebilirsin.</p>
      <div class="actions">${button('Yedeği indir','export','btn subtle','download')}${button('Girişe devam et','auth-continue','btn primary')}</div>`);
    return;
  }
  delete f.dataset.confirmed;
  authBusy=true;authMessage='';
  const submit=f.querySelector('[type=submit]');submit.disabled=true;submit.textContent='İşlem sürüyor…';
  try{
    if(mode==='forgot'){
      await api.resetPassword(email);
      if(epoch!==accountEpoch)return;
      authMode='login';authMessage='Talep alındı. Adresin kayıtlıysa gelen kutunu ve istenmeyen postaları kontrol et.';
    }else if(mode==='recovery'){
      await api.updatePassword(pw);
      if(epoch!==accountEpoch)return;
      if(identity)identity.recovery=false;
      authMode='login';authMessage='Yeni parolan kaydedildi.';
    }else{
      const user=await (mode==='register'?api.register:api.login)(email,pw);
      if(epoch!==accountEpoch)return;
      if(!user){
        authMode='login';authMessage='Doğrulama e-postası ulaşırsa bağlantıyı bu tarayıcıda aç.';
      }else{
        try{
          if(await openAccount(user))go(user.recovery?'hesap':'bugun');
        }catch(err){if(epoch===accountEpoch)failedAccount(user,err);}
      }
    }
  }catch(err){if(epoch===accountEpoch)authMessage=err.message||'Hesap işlemi tamamlanamadı.';}
  finally{authBusy=false;render();}
}
function validGoal(d){
  const time=Number(d.get('dailyMinutes')),target=Number(d.get('target'));
  return !!d.get('target')&&Number.isInteger(time)&&time>=10&&time<=240&&Number.isInteger(target)&&target>=0&&target<=100;
}
function startStudy(form,mode){
  const fields=new FormData(form);
  if(!validGoal(fields)){toast('Süreyi 10–240 dakika, hedef puanı 0–100 arasında seç.');return;}
  const dailyMinutes=Number(fields.get('dailyMinutes')),target=Number(fields.get('target'));
  state.config={...state.config,dailyMinutes,target,started:true};
  profile={...profile,dailyMinutes,target};scheduleSave('account');
  if(mode==='plan'){go('plan');return;}
  if(mode==='adaptive'){beginQuiz('adaptive',{count:5});return;}
  beginQuiz('diagnostic',{count:Math.min(20,Math.max(3,Math.floor(dailyMinutes/2.25)))});
}
async function saveSettings(f){
 const d=new FormData(f),base=d.get('baselineCorrect'),total=d.get('baselineTotal'),date=d.get('startDate'),exam=d.get('examDate');
 if(!validGoal(d)||!dateValid(date)||(exam&&!dateValid(exam))||
    (base!==''&&(!Number.isInteger(+base)||Number(base)<0||!Number.isInteger(+total)||Number(total)>80||Number(total)<1))){
   toast('Tarihleri, doğru sayısını ve günlük hedefini kontrol et.');return;
 }
 if((base==='')!==(total==='')||(base!==''&&Number(base)>Number(total))){toast('Başlangıç sonucu için doğru ve toplam sayısını birlikte gir. Doğru sayısı toplamı aşamaz.');return;}
 if(exam&&exam<date){toast('Sınav tarihi, plan başlangıcından önce olamaz.');return;}
 const previousCorrect=profile.baselineCorrect??null, previousTotal=profile.baselineTotal??null;
 const newCorrect=base===''?null:Number(base),newTotal=total===''?null:Number(total);
 if((previousCorrect!==newCorrect||previousTotal!==newTotal)&&(profile.baselineByType||profile.answerSheet||profile.baselineDate||profile.baselineScore!=null)){
  const fields=['baselineDate','baselineScore','baselineCorrect','baselineWrong','baselineBlank','baselineTotal','baselineByType','baselineMapping','baselineBreakdown','answerSheet'];
  profile.previousBaseline=Object.fromEntries(fields.filter(k=>profile[k]!=null).map(k=>[k,profile[k]]));
  for(const key of fields)delete profile[key];
  delete state.config.baselineByType;
 }
 profile={...profile,startDate:date,examDate:exam,dailyMinutes:Number(d.get('dailyMinutes')),displayName:String(d.get('displayName')).trim(),baselineCorrect:base===''?null:Number(base),baselineTotal:total===''?null:Number(total),target:Number(d.get('target')),timelineDays:90};
 const exp=String(d.get('examExperience')||'').trim();if(exp||typeof profile.examExperience!=='object')profile.examExperience=exp;
 state={...state,config:{...state.config,started:true,startDate:date,examDate:exam,target:Number(d.get('target')),dailyMinutes:Number(d.get('dailyMinutes'))}};
 const epoch=accountEpoch;
 dayPicked=0;phasePicked=-1;
 const saved=await scheduleSave('account');
 if(epoch!==accountEpoch)return;
 if(saved)toast('Çalışma ayarların kaydedildi.');
 render();
}

async function clicked(e){
  const b=e.target.closest('[data-action]');
  if(!b||b.disabled||!ready||restoreBusy||actionBusy)return;
  const act=b.dataset.action;
  if(authBusy&&!['dismiss','password-view'].includes(act))return;
  if(!available()&&!['menu','dismiss','open-guest','reload-account','logout','password-view','force-logout'].includes(act))return;
  if(expired()&&route==='pratik')return;
  const r=state.run,q=r&&questionMap.get(r.ids[r.index]);
  const a=r&&route==='pratik'?answerFor(r,q.id):null;
  switch(act){
    case 'menu':modal('Menü',navContent());return;
    case 'dismiss':closeModal();return;
    case 'edit-intention':editIntention();return;
    case 'clear-intention':saveIntention(null);return;
    case 'update-app':
      if(unsaved()||state.run){toast('Önce oturumunu ve kaydı tamamla.');return;}
      if(!await requestOfflineUpdate())toast('Hazır bir güncelleme bulunamadı.');
      return;
    case 'due-questions':beginQuiz('review');return;
    case 'due-words':resetWords('due');go('kelime');return;
    case 'recommend':recommend();return;
    case 'quick-start':{
      if(r){go('pratik');return;}
      const cal=engine.calendarSummary(state,bank),plan=tasksOf(cal.day),i=nextTask(plan);
      if(cal.status==='active'&&i>=0)taskAction(cal.day,i);else recommend();
      return;
    }
    case 'resume-day':dayPicked=Number(b.dataset.day);phasePicked=Math.floor((dayPicked-1)/30);go('plan');return;
    case 'phase':phasePicked=Number(b.dataset.i);dayPicked=phasePicked*30+1;break;
    case 'pick-day':dayPicked=Number(b.dataset.day);break;
    case 'task':taskAction(Number(b.dataset.day),Number(b.dataset.index));return;
    case 'start-exam':{
      const exam=examPending;if(!exam)return;
      examPending=null;closeModal();beginQuiz('simulation',exam);return;
    }
    case 'mode':quizSetup=b.dataset.mode;break;
    case 'last-result':resultsOpen=true;quizSummaryTab='all';break;
    case 'result-filter':quizSummaryTab=b.dataset.k;break;
    case 'new-session':resultsOpen=false;origin=null;break;
    case 'retry-missed':if(state.lastRun)beginQuiz('review',{ids:wrongIds(state.lastRun)});return;
    case 'retry-one':beginQuiz('review',{ids:[b.dataset.id]});return;
    case 'retry-history':beginQuiz('review',{ids:[...new Set(historyRows().map(a=>a.questionId))].slice(0,20)});return;
    case 'skill-practice':beginQuiz('adaptive',{type:b.dataset.id,count:5});return;
    case 'diagnostic':beginQuiz('diagnostic',{count:20});return;
    case 'choice':if(!a||a.submitted||r.paused)return;a.choice=Number(b.dataset.choice);scheduleSave();break;
    case 'clear-choice':if(!a||a.submitted||r.paused)return;a.choice=null;a.confidence=null;scheduleSave();break;
    case 'hint':if(!a||a.submitted||r.mode==='simulation')return;a.hinted=true;scheduleSave();break;
    case 'confidence':if(!a||a.submitted)return;a.confidence=a.confidence===Number(b.dataset.n)?null:Number(b.dataset.n);scheduleSave();break;
    case 'flag':if(!a)return;a.flag=!a.flag;scheduleSave();break;
    case 'check-answer':
      if(!a||a.submitted||a.choice==null||r.mode==='simulation'||r.paused)return;
      captureTime();a.submitted=true;record(q,a,r);scheduleSave();render();
      document.querySelector('.feedback')?.focus();return;
    case 'next':jumpTo(r.index+1);return;
    case 'prev':jumpTo(r.index-1);return;
    case 'jump':jumpTo(Number(b.dataset.i));return;
    case 'jump-empty':case 'jump-flag':closeModal();if(r)jumpTo(nextInRun(r,act==='jump-flag'?'flag':'empty'));return;
    case 'pause-run':if(!r||r.mode==='simulation')return;captureTime();r.paused=true;scheduleSave();break;
    case 'resume-run':if(!r)return;r.paused=false;scheduleSave();break;
    case 'finish-prompt':if(r)finishPrompt();return;
    case 'finish':finishRun();return;
    case 'direction':
      if(state.learning?.pendingWords?.[wordId])return;
      activeAudio?.pause();activeAudio=null;
      direction=direction==='en-tr'?'tr-en':'en-tr';wordDraft='';break;
    case 'word-filter':resetWords(b.dataset.k);break;
    case 'pick-word':
      if(!vocabulary.some(w=>w.id===b.dataset.id))return;
      activeAudio?.pause();activeAudio=null;wordId=b.dataset.id;wordDone=false;wordDraft='';break;
    case 'word-continue':resetWords();break;
    case 'word-audio':playWord(b.dataset.id,b.dataset.kind);return;
    case 'reveal':revealRecall('word','typed');return;
    case 'word-spoken':revealRecall('word','spoken');return;
    case 'word-miss':revealRecall('word','miss');return;
    case 'grade':gradeWord(Number(b.dataset.i));return;
    case 'pick-lesson':pickLesson(b.dataset.id);return;
    case 'lesson-list':pickLesson('');return;
    case 'lesson-reveal':revealRecall('lesson','typed');return;
    case 'lesson-spoken':revealRecall('lesson','spoken');return;
    case 'lesson-miss':revealRecall('lesson','miss');return;
    case 'lesson-grade':gradeLesson(Number(b.dataset.i));return;
    case 'lesson-save':persistLesson();toast('Notun dersine eklendi.');return;
    case 'lesson-done':
      if(route!=='dersler'||!lessonPicked||r?.mode==='simulation')return;
      persistLesson();state.lessonsRead=[...new Set([...(state.lessonsRead||[]),lessonPicked])];
      if(origin?.kind==='lesson'&&origin.type===lessonPicked){creditOrigin(origin);origin=null;}
      else if(tasksOf(currentDay()).type===lessonPicked)completeActivity('lesson');
      scheduleSave();toast('Ders okundu olarak işaretlendi.');break;
    case 'lesson-quiz':persistLesson();beginQuiz('adaptive',{type:lessonPicked,count:5});return;
    case 'analysis-tab':analyticsTab=b.dataset.k;historyGroup='';historyLimit=40;break;
    case 'clear-confidence-filter':historyGroup='';historyLimit=40;break;
    case 'first-uncertain-correct':case 'first-confident-errors':case 'confident-errors':
      historyGroup=act==='first-uncertain-correct'?'lowCorrectAttempts':act==='first-confident-errors'?'highWrongAttempts':'';
      analyticsTab=historyGroup==='lowCorrectAttempts'?'history':'errors';
      historyWindow=historyGroup?'all':'week';historyCause=historyType='';historyConfidence=!historyGroup;historyLimit=40;
      go('ilerleme');return;
    case 'more-history':historyLimit+=40;break;
    case 'export':exportBackup();return;
    case 'raw-guest':if(!identity&&guestCorrupt&&guestSnapshot!==null)download(guestSnapshot,'eski-kayit');return;
    case 'import':$('backup-input').click();return;
    case 'confirm-import':await restoreBackup();return;
    case 'retry-save':{
      if(identity&&['CONFLICT','VALIDATION'].includes(blockedCode))return;
      if(!identity&&(guestConflict||guestCorrupt))return;
      cloudBlocked=false;storageProblem=blockedCode='';
      const epoch=accountEpoch;
      const saved=await scheduleSave('account');
      if(saved&&epoch===accountEpoch)toast('Değişikliklerin kaydedildi.');
      return;
    }
    case 'password-view':{
      const p=$('account-password'),show=p.type==='password';p.type=show?'text':'password';
      b.setAttribute('aria-pressed',String(show));b.textContent=show?'Parolayı gizle':'Parolayı göster';return;
    }
    case 'auth-mode':authMode=b.dataset.mode;authMessage='';break;
    case 'auth-continue':{
      const form=$('auth-form');if(!form)return;
      closeModal();form.dataset.confirmed='true';await submitAuth(form);return;
    }
    case 'logout':await signOut();return;
    case 'force-logout':closeModal();await signOut(true);return;
    case 'open-guest':if(restoreUnavailable){useGuest();go('bugun');}return;
 case 'guest-reload-prompt':modal('Cihaz kaydını yeniden aç',`<p>Diğer sekmedeki kayıt bu sekmenin yerini alır. Önce buradaki çalışmanı dışa aktarabilirsin.</p><div class="actions">${button('Yedeği indir','export','btn subtle','download')}${button('Cihaz kaydını aç','guest-reload','btn primary')}</div>`);return;
 case 'guest-reload':if(!identity){useGuest();routeChange();}return;
 case 'reload-prompt':modal('Hesap kaydını yükle',`<p>Sunucudaki kayıt bu sekmedeki ilerlemenin yerini alır. Mevcut çalışmanı saklamak için önce bir yedek indirebilirsin.</p><div class="actions">${button('Yedeği indir','export','btn subtle','download')}${button('Hesap kaydını yükle','reload-account','btn primary')}</div>`);return;
 case 'reload-account':await reloadAccount();return;
    case 'admin-reload':
      if(identity?.isAdmin&&!adminLoading){adminRows=null;adminDetail=null;await loadAdmin();}return;
    case 'admin-user':{
      if(!identity?.isAdmin||adminLoading)return;
      const epoch=accountEpoch,request=++adminRequest;
      try{
        const info=await api.adminGet(b.dataset.id);
        if(epoch!==accountEpoch||request!==adminRequest||route!=='yonetim')return;
        adminDetail=info;adminError='';
      }catch(err){
        if(epoch!==accountEpoch||request!==adminRequest||route!=='yonetim')return;
        adminDetail=null;adminError=err.message;
      }
      break;
    }
    default:return;
  }
  render();
}
function actionError(){
  toast('İşlem tamamlanamadı. Yeniden deneyebilirsin.');
}
document.addEventListener('click',e=>{
  if(e.target.closest('#dialog a[href^="#"]'))closeModal();
  clicked(e).catch(actionError);
});
document.addEventListener('submit',e=>{
  const f=e.target;e.preventDefault();
  if(!ready||restoreBusy||actionBusy||authBusy)return;
  if(f.id==='auth-form'){submitAuth(f).catch(actionError);return;}
  if(!available())return;
  if(f.id==='start-form')startStudy(f,e.submitter?.value||'diagnostic');
  else if(f.id==='intention-form')saveIntention(f);
  else if(f.id==='quiz-config'){
    const d=new FormData(f);selectedType=d.get('type')||'';
    practiceCount=Number(d.get('count')||practiceCount);enduranceMinutes=Number(d.get('duration')||enduranceMinutes);examForm=d.get('form')||examForm;
    if(quizSetup==='simulation')confirmExam(examForm);
    else beginQuiz(quizSetup,{type:selectedType,count:quizSetup==='endurance'?Math.ceil(enduranceMinutes/2.25):practiceCount,duration:enduranceMinutes});
  }
  else if(f.id==='profile-form')saveSettings(f).catch(actionError);
  else if(f.id==='reflection-form'){
    const d=Number(f.dataset.day),id=f.dataset.task,note=String(new FormData(f).get('note')||'').trim();
    if(!note){toast('Kaydetmek için bir çalışma notu yaz.');return;}
    state.notes={...state.notes,[`${d}:${id}`]:note};creditOrigin({day:d,taskId:id});
    closeModal();scheduleSave();render();toast('Çalışma notun plana eklendi.');
  }
});
document.addEventListener('input',e=>{
  if(!available()||restoreBusy)return;
  const target=e.target;
  if(target.id==='word-search'){wordSearch=target.value;$('word-list').innerHTML=wordRows();}
  else if(target.id==='word-draft'){wordDraft=target.value;updateRecallButtons('word',wordDraft);}
  else if(target.id==='lesson-check-draft'){lessonCheckDraft=target.value;updateRecallButtons('lesson',lessonCheckDraft);}
  else if(target.dataset?.repairNote){
    pendingRepair={id:target.dataset.repairNote,question:target.dataset.question,text:target.value};
  }
  else if(target.form?.id==='intention-form')target.setCustomValidity('');
  else if(target.id==='lesson-note'){lessonDraft=target.value;lessonDirty=true;}
});
document.addEventListener('change',e=>{
  if(!available()||restoreBusy)return;
  const t=e.target,id=t.id;
  if(t.matches('[data-error-attempt]')){
    const code=t.value;if(code&&!Object.hasOwn(engine.ERROR_CODES,code))return;
    const {errorAttempt,question}=t.dataset;
    state.attempts=state.attempts.map(a=>a.id===errorAttempt&&a.questionId===question?{...a,reportedError:code||null}:a);
    const recipe=t.closest?.('.attempt-review')?.querySelector('.repair-recipe');
    if(recipe)recipe.innerHTML=repairContent(code);
    scheduleSave();
  }else if(t.dataset?.repairNote){
    pendingRepair={id:t.dataset.repairNote,question:t.dataset.question,text:t.value};
    persistRepair();
  }else if(id==='backup-input'){readBackup(t.files[0]);t.value='';}
  else if(id==='lesson-note'){persistLesson();}
  else if(['history-type','history-window','history-cause','history-confidence'].includes(id)){
    if(id==='history-type')historyType=t.value;
    if(id==='history-window')historyWindow=t.value;
    if(id==='history-cause')historyCause=t.value;
    if(id==='history-confidence')historyConfidence=t.checked;
    historyGroup='';
    historyLimit=40;render();$(id)?.focus({preventScroll:true});
  }
});
// Native details elements dispatch a non-bubbling toggle event. Only opening a
// solution discloses a skipped response. Merely viewing the result list does not.
document.addEventListener('toggle',e=>{
  const historyId=e.target.dataset?.historySolution,id=historyId||e.target.dataset?.solution,r=state?.lastRun;
  if(!available()||restoreBusy||!id||!e.target.open||!e.target.isConnected||state.exposed?.[id])return;
  if(historyId){
    if(!state.attempts.some(a=>a.questionId===id&&a.choice==null))return;
  }else if(!r?.ids.includes(id)||r.answers[id]?.choice!=null)return;
  state.exposed={...state.exposed,[id]:new Date().toISOString()};scheduleSave();
},true);
document.addEventListener('keydown',e=>{
  if(!available()||e.repeat||e.defaultPrevented||e.isComposing||$('dialog')?.open||e.altKey||e.metaKey||restoreBusy)return;
  if(e.target.id==='word-draft'&&e.key==='Enter'){e.preventDefault();revealRecall('word','typed');return;}
  if(e.target.id==='lesson-check-draft'&&e.ctrlKey&&e.key==='Enter'){e.preventDefault();revealRecall('lesson','typed');return;}
  if(e.target.closest?.('input,textarea,select,[contenteditable],a,summary'))return;
  const r=state.run;
  if(!r||route!=='pratik'||r.paused||expired())return;
  let selector='';
  if(e.ctrlKey&&e.key==='Enter')selector='.run-footer .primary';
  else if(!e.ctrlKey&&/^[a-e]$/i.test(e.key))selector=`.option[data-choice="${letters.indexOf(e.key.toUpperCase())}"]`;
  else if(!e.ctrlKey&&['ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault();jumpTo(r.index+(e.key==='ArrowRight'?1:-1));return;
  }
  const target=selector&&document.querySelector(selector);
  if(target&&!target.disabled){e.preventDefault();target.focus({preventScroll:true});target.click();}
});

function clearPrivateView(){
  // A different account may be opening in another tab. Remove all private
  // content and invalidate outstanding requests before reloading the document.
  ready=false;rebind();identity=null;profile={};state=fallbackState();
  for(const id of ['sidebar','main','mobile-nav','topbar','overlay','notice'])$(id)?.replaceChildren();
  location.reload();
}
window.addEventListener('hashchange',routeChange);
window.addEventListener('pageshow',e=>{if(e.persisted)clearPrivateView();});
window.addEventListener('storage',e=>{
  if(available()&&!identity&&(e.key===storageKey||e.key===null)&&e.newValue!==guestSnapshot){
    guestConflict=true;storageProblem=guestConflictText;updateStatus();
  }
});
window.addEventListener('yds-offline-state',()=>{if(ready)updateStatus();});
window.addEventListener('yds-account-changed',clearPrivateView);
window.addEventListener('yds-password-recovery',()=>{
  authMode='recovery';
  if(identity)identity.recovery=true;
  if(ready)go('hesap');
});
window.addEventListener('beforeunload',e=>{
  if(unsaved()||restoreBusy||lessonDirty||pendingRepair){e.preventDefault();e.returnValue='';}
});
document.addEventListener('visibilitychange',()=>{
  if(!available()||restoreBusy)return;
  if(document.hidden){
    persistRepair();persistLesson();
    if(state.run&&elapsedStart){captureTime();scheduleSave();}
    return;
  }
  if(expired())return;
  if(renderedDay!==localDay()&&['bugun','plan','ilerleme'].includes(route)&&!$('dialog')?.open&&!$('start-form'))render();
  startClock();
});
window.addEventListener('pagehide',()=>{
  if(!available()||restoreBusy)return;
  persistRepair();persistLesson();
  if(state.run&&elapsedStart){captureTime();if(!identity)scheduleSave();}
});
setInterval(()=>{
  if(!available()||restoreBusy)return;
  if(Date.now()>=nextCheckAt&&!$('dialog')?.open&&!document.hidden&&
    !document.activeElement?.matches('input,textarea,select,[contenteditable]'))render();
  if(!state.run||expired())return;
  const clock=$('run-clock'),v=clockValue();
  if(clock){clock.textContent=timerText(v,!!state.run.limitMinutes);clock.classList.toggle('ending',Boolean(state.run.limitMinutes)&&v<5*60000);}
  // Avoid losing a long, otherwise idle reading interval on an abrupt reload.
  if(elapsedStart&&Date.now()-elapsedStart>=60000){captureTime();startClock();scheduleSave();}
},1000);
async function init(){
 try{
 const [assessment,enrichment,added,lessonData,vocabData]=await Promise.all([readJSON('../kaynak/assessment.json'),readJSON('../kaynak/enrichment_v2.json'),readJSON('./content/questions.json'),readJSON('./content/lessons.json'),readJSON('../kaynak/vocabulary.json')]);
 bank=engine.buildBank(assessment,added,enrichment);questionMap=new Map(bank.map(q=>[q.id,q]));lessons=lessonData.lessons||lessonData;vocabulary=vocabData;
 state=fallbackState();
 const epoch=accountEpoch;
 try{
   const user=await api.getSession();
   if(epoch!==accountEpoch)return;
   if(user){
     try{if(!await openAccount(user))return;}
     catch(err){if(epoch!==accountEpoch)return;failedAccount(user,err);}
   }else readGuest();
 }catch(err){
   if(epoch!==accountEpoch)return;
   authMessage=err.message;restoreUnavailable=true;
 }
 ready=true;routeChange();
 }catch{
   $('main').innerHTML=`<section class="panel"><h1>Çalışma alanı açılamadı</h1><p class="form-hint">İçerik yüklenemedi. Bağlantını kontrol edip sayfayı yenileyebilirsin.</p>
    <div class="actions"><a class="btn subtle" href="../kitap.html">Çalışma kitabını aç</a><button class="btn primary" id="retry-load">Yeniden dene</button></div></section>`;
   $('retry-load').onclick=()=>location.reload();
 }
}
init();
