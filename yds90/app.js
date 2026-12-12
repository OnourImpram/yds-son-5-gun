import * as engine from './engine.js';
import * as api from './api.js';
import {EXAM_CALENDAR} from './config.js';
import {icon} from './icons.js';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const letters = 'ABCDE';
const routes = {
 bugun:['Bugün','home'],plan:['Çalışma planı','calendar'],pratik:['Soru atölyesi','pen'],
 kelime:['Kelime kartları','cards'],dersler:['Dersler','book'],ilerleme:['İlerlemem','chart'],
 ayarlar:['Profil ve ayarlar','settings'],hesap:['Hesap','user'],yonetim:['Yönetim','shield']
};
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const dateText = (value,options) => new Intl.DateTimeFormat('tr-TR',options).format(new Date(value));
const dayDate = (start,day) => {const d=new Date(`${start}T12:00:00`); d.setDate(d.getDate()+day-1); return d;};
const daysBetween = (a,b) => Math.round((Date.parse(`${b}T12:00:00Z`)-Date.parse(`${a}T12:00:00Z`))/86400000);
const pct = n => n == null ? '—' : `%${Math.round(n*100)}`;
const minutes = n => `${Math.round(Number(n)||0)} dk`;
const storageKey='yds90.guest.study.v1';
let route='bugun', profile={}, state, identity=null, bank=[], vocabulary=[], lessons={}, questionMap=new Map(), ready=false;
let profileRev=0,progressRev=0,serial=Promise.resolve(),storageProblem='',cloudBlocked=false,authMode='login';
let dayPicked=0,phasePicked=-1,lessonPicked='',analyticsTab='overview',wordFilter='all',wordId='',revealed=false,wordDone=false,wordDraft='';
let authMessage='',authBusy=false,actionBusy=false,adminRows=null,adminDetail=null,adminError='',adminLoading=false;
let direction='en-tr',gradedWords=new Set(),guestSnapshot=null,guestConflict=false;
let selectedType='',practiceCount=10,examForm='A',enduranceMinutes=30,elapsedStart=0,toastTimer=0,dialogFocus=null;
let pendingImport=null,wordSearch='',accountLoadFailure=false,accountEpoch=0;
const readJSON = async path => {const r=await fetch(path);if(!r.ok)throw Error(`İçerik açılamadı (${r.status})`);return r.json();};
function toast(t) {clearTimeout(toastTimer);$('notice').textContent=t;$('notice').classList.add('visible');toastTimer=setTimeout(()=>$('notice').classList.remove('visible'),4200);}
function dateValid(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value));}
function currentDay(){return Math.max(1,Math.min(90,daysBetween(state.config.startDate,localDay())+1));}
function dayLabel(n){return `${n}. gün`;}
function summary(){return engine.summarize(state,bank);}
function fallbackState(){return engine.createProgress({startDate:localDay(),dailyMinutes:45,target:90,examDate:EXAM_CALENDAR.date});}
function normalizeState(data,preferences={}) {
 const defaults={...fallbackState().config};
 for(const key of ['target','dailyMinutes','baselineByType'])if(preferences[key]!=null)defaults[key]=preferences[key];
 for(const key of ['startDate','examDate'])if(dateValid(preferences[key]))defaults[key]=preferences[key];
 const base=engine.createProgress(defaults);
 if(!data || !Array.isArray(data.attempts) || !data.config)return base;
 const out={...base,...data,config:{...base.config,...data.config}};
 if(!dateValid(out.config.startDate))out.config.startDate=base.config.startDate;
 if(!out.completed||typeof out.completed!=='object')out.completed={};
 if(!out.reviews||typeof out.reviews!=='object')out.reviews={};
 out.lessonsRead=Array.isArray(out.lessonsRead)?out.lessonsRead.filter(t=>Object.hasOwn(engine.TYPES,t)):[];
 if(out.run&&(!Array.isArray(out.run.ids)||!out.run.ids.length||!out.run.ids.every(id=>questionMap.has(id))||!out.run.answers||!Number.isInteger(out.run.index)||out.run.index<0||out.run.index>=out.run.ids.length))out.run=null;
 return engine.restoreHistory(out);
}
function readGuest(){
 try{guestSnapshot=localStorage.getItem(storageKey);guestConflict=false;const saved=JSON.parse(guestSnapshot||'null');profile=saved?.profile||{};state=normalizeState(saved?.progress,profile);}
 catch{state=fallbackState();profile={};storageProblem='Tarayıcı bu cihazdaki kaydı açamadı. Çalışmanı ayarlardan dışa aktarabilirsin.';}
}
function scheduleSave(which='progress') {
 if(!identity){
  try{
   if(guestConflict||localStorage.getItem(storageKey)!==guestSnapshot){guestConflict=true;storageProblem='Bu cihazdaki kayıt başka bir sekmede değişti. Yedeğini indirip güncel cihaz kaydını açabilirsin.';toast(storageProblem);return Promise.resolve();}
   const snapshot=JSON.stringify({profile,progress:state});localStorage.setItem(storageKey,snapshot);guestSnapshot=snapshot;
  }catch{storageProblem='Bu tarayıcı ilerlemeyi saklayamıyor. Ayarlardan bir yedek indir.';toast(storageProblem);}
  return Promise.resolve();
 }
 if(cloudBlocked || accountLoadFailure) return Promise.resolve();
 const epoch=accountEpoch, data=structuredClone(which==='account'?{profile,progress:state}:which==='profile'?profile:state);
 serial=serial.then(async()=>{
  if(epoch!==accountEpoch||cloudBlocked)return;
  try{if(which==='account'){
        const result=await api.saveAccount(data.profile,data.progress,profileRev,progressRev);
        if(epoch!==accountEpoch)return;
        profileRev=result.profile.revision;progressRev=result.progress.revision;
      }else if(which==='profile'){const out=await api.saveProfile(data,profileRev);if(epoch===accountEpoch)profileRev=out.revision;}
      else{const out=await api.saveProgress(data,progressRev);if(epoch===accountEpoch)progressRev=out.revision;}}
  catch(e){if(epoch!==accountEpoch)return;cloudBlocked=true;storageProblem=e.code==='CONFLICT'?'Diğer oturumda daha yeni bir kayıt var. Bu sekmenin yedeğini indirip hesap kaydını yeniden yükleyebilirsin.':'Senkronizasyon durdu. Çalışman bu sekmede açık. Yedeğini indir veya hesap kaydını yeniden yükle.';toast(storageProblem);render();}
 });
 return serial;
}
function resetView(){
 dayPicked=0;phasePicked=-1;wordId='';revealed=false;wordDone=false;wordDraft='';lessonPicked='';wordSearch='';direction='en-tr';gradedWords=new Set();origin=null;resultsOpen=false;pendingImport=null;reviewNumber=0;adminRows=null;adminDetail=null;adminError='';elapsedStart=0;
}
async function openAccount(user){
 const [p,s]=await Promise.all([api.loadProfile(),api.loadProgress()]);
 resetView();identity=user;accountEpoch++;profile=p.data||{};profileRev=p.revision;progressRev=s.revision;state=normalizeState(s.data,profile);
 cloudBlocked=false;accountLoadFailure=false;storageProblem='';authMessage='';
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
 return `${brand()}<nav class="side-nav" aria-label="Çalışma menüsü"><div class="navlabel">Çalışma alanı</div>${navLinks(['bugun','plan','pratik','kelime','dersler','ilerleme'])}<div class="nav-rule"></div>${navLinks(['ayarlar',...(identity?.isAdmin?['yonetim']:[])])}<a class="navlink" href="../kitap.html">${icon('book')}<span>Çalışma kitabı</span>${icon('external',14)}</a></nav><div class="side-foot">${icon(identity?'shield':'lock',17)}<div><strong>${identity?'Kişisel hesap':'Bu cihazda çalışma'}</strong><small>${identity?'Özel çalışma kaydı':'İlerleme bu tarayıcıda saklanır'}</small></div></div>`;
}
function renderShell(){
 $('sidebar').innerHTML=navContent();
 const name=profile.displayName || 'Hesabım';
 $('topbar').innerHTML=`<div class="crumb"><span>Çalışma alanı</span>${icon('right',13)}<strong>${routes[route]?.[0]||'Bugün'}</strong></div><div class="mobile-brand">${brand()}</div><div class="top-actions"><span class="topdate">${icon('calendar',16)} ${esc(dateText(new Date(),{day:'numeric',month:'long',year:'numeric'}))}</span><a class="account-chip" href="#hesap">${icon('user',17)}<span>${esc(identity?name:'Giriş yap')}</span></a></div>`;
 $('mobile-nav').innerHTML=[['bugun','Bugün'],['plan','Plan'],['pratik','Sorular'],['kelime','Kelime']].map(([k,l])=>`<a href="#${k}" ${route===k?'aria-current="page"':''} class="${route===k?'active':''}">${icon(routes[k][1])}<span>${l}</span></a>`).join('')+`<button data-action="menu" class="${!['bugun','plan','pratik','kelime'].includes(route)?'active':''}">${icon('menu')}<span>Menü</span></button>`;
}
function tasksOf(day){return engine.dayPlan(day,state,bank);}
function isDone(day,id){
 const d=state.completed?.[day];
 if(Array.isArray(d))return d.includes(id);
 return Boolean(d?.[id] || state.completed?.[`${day}:${id}`]);
}
function completeActivity(kind) {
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
 return `<section class="panel agenda"><div class="section-head"><div><div class="eyebrow">${dayLabel(day)} · ${minutes(p.tasks.reduce((a,t)=>a+Number(t.minutes||0),0))}</div><h2>${compact?'Bugünün akışı':'Günün çalışmaları'}</h2></div><span class="fraction">${done}/${p.tasks.length}</span></div><div class="task-list">${p.tasks.map((t,i)=>{
 const kind=activityKind(t.kind),checked=isDone(day,t.id);
 const short={vocab:'Kelime tekrarı',lesson:engine.TYPES[t.type]+' dersi',quiz:'Soru pratiği',reflect:'Çalışma notu',simulation:'Tam deneme · Form '+t.form}[kind];
 return `<div class="task-row ${checked?'done':''}"><span class="task-symbol">${icon(checked?'check':({vocab:'cards',lesson:'book',quiz:'pen',reflect:'bookmark',simulation:'clock'}[kind]),17)}</span><button data-action="task" data-day="${day}" data-index="${i}" class="task-name" title="${esc(t.label)}"><strong>${esc(compact?short:t.label)}</strong><small>${minutes(t.minutes)}${checked?' · Tamamlandı':''}</small></button>${icon('right',14)}</div>`;
 }).join('')}</div></section>`;
}
function dashboard(){
 const d=currentDay(), plan=tasksOf(d),s=summary(),learned=Object.keys(state.reviews||{}).filter(id=>id.startsWith('V')).length;
 const assigned=Object.values(state.completed||{}).filter(x=>Object.values(x||{}).some(Boolean)).length;
 const bridge=engine.bridgePlan(localDay(),state),beforePlan=localDay()<state.config.startDate;
 const calendarNote=bridge?`<section class="panel bridge"><div class="eyebrow">Sınava ${bridge.daysToExam} gün</div><h2>${esc(bridge.title)}</h2><p>${esc(bridge.focus)}</p><div class="actions">${link('Tekrar kartları','kelime','cards','btn subtle')}${link('Hata defteri','ilerleme','chart','btn subtle')}</div></section>`:beforePlan?`<p class="message">Planın ${esc(dateText(dayDate(state.config.startDate,1),{day:'numeric',month:'long',year:'numeric'}))} tarihinde başlıyor. Bugünden bir hazırlık seti çözebilirsin.</p>`:'';
 const focus=state.run?'Çalışmana devam et':s.firstTotal?'Bugünkü soru setin hazır':'İlk soru setin hazır';
 return heading(profile.displayName?`Merhaba, ${profile.displayName}`:'Bugünkü çalışmam','Soru pratiğin, tekrarların ve günlük çalışma planın bir arada.')+calendarNote+
 `<div class="dashboard-top"><section class="feature"><div class="hero-art" aria-hidden="true"><div class="orbit"></div><div class="art-book"><i class="book-left"></i><i class="book-right"></i><b></b></div><span class="art-star">✦</span><span class="art-star two">✧</span></div><div class="feature-content"><div class="feature-kicker"><span></span> ${d}. GÜN <i></i> ${esc(plan.phase?.name||plan.phase||'Çalışma planı')}</div><h2>${focus}</h2><p>${state.run?`${state.run.ids.length} soruluk oturum açık. Kaldığın sorudan devam edebilirsin.`:s.firstTotal?'Önceki yanıtlarına göre seçilen sorularla bugünkü pratiğine başla.':'Kısa bir başlangıç seti çöz. Sonraki çalışmaların, verdiğin yanıtlara göre şekillensin.'}</p>${button(state.run?'Oturuma dön':'Çalışmaya başla','quick-start','btn hero-btn','play')}</div></section>${agenda(d,true)}</div>
 <div class="section-title"><h2>Çalışma özeti</h2>${link('İlerlememi gör','ilerleme','arrow')}</div>
 <div class="metrics">${metric('pen','İlk kez çözülen',s.firstTotal,'soru','teal')}${metric('target','İlk yanıtta doğruluk',pct(s.firstAccuracy),'','gold')}${metric('cards','Çalışılan kelime',learned,`/ ${vocabulary.length}`,'violet')}</div>
 ${baselineCard(profile,state.config)}<div class="section-title"><h2>90 günlük yol haritam</h2>${link('Planı aç','plan','arrow')}</div>
 <div class="panel path-card"><div><div class="eyebrow">Gün ${d} / 90</div><h3>${esc(plan.title || plan.focus)}</h3><p>${esc(plan.focus||plan.lesson?.title||'Günlük çalışmalar')}</p></div><div class="path-meter"><div><span>Çalışma yapılan gün</span><strong>${assigned} / 90</strong></div>${meter(assigned,90)}</div></div>`;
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
 const days=Array.from({length:30},(_,i)=>phase*30+i+1);
 const end=dayDate(state.config.startDate,90);
 const examDate=state.config.examDate,bridge=dateValid(examDate)?daysBetween(localDay(end),examDate)-1:-1;
 return heading('Çalışma planım','Bir gün seçerek o güne ayrılan çalışmaları inceleyebilirsin.',link('Plan ayarları','ayarlar','settings','btn subtle'))+
 `<div class="plan-layout"><section class="panel"><div class="section-head"><div><div class="eyebrow">90 günlük program</div><h2>Çalışma takvimi</h2></div><span class="symbol teal">${icon('calendar')}</span></div><div class="tabs" aria-label="Takvim bölümü">${[0,1,2].map(i=>button(`${i*30+1}–${i*30+30}. gün`,'phase',`tab ${phase===i?'on':''}`,'',`data-i="${i}" aria-pressed="${phase===i}"`)).join('')}</div><div class="day-grid">${days.map(n=>{
 const any=Object.values(state.completed[n]||{}).some(Boolean),complete=any&&tasksOf(n).tasks.every(t=>isDone(n,t.id)),partial=any&&!complete;
 return `<button class="daycell ${n===d?'picked':''} ${n===currentDay()?'today':''} ${complete?'complete':partial?'partial':''}" data-action="pick-day" data-day="${n}" aria-pressed="${n===d}" aria-label="${n}. gün${complete?', tamamlandı':''}${n===currentDay()?', bugün':''}">${n}${complete?icon('check',12):''}</button>`;
 }).join('')}</div><div class="calendar-key"><span><i></i>Seçili gün</span><span><i></i>Tamamlandı</span></div></section><div>${agenda(d)}<div class="day-context"><strong>${esc(dateText(dayDate(state.config.startDate,d),{day:'numeric',month:'long',weekday:'long'}))}</strong><p>${esc(x.title||x.focus)}</p>${d<currentDay()?'<p>Bu güne geri dönüp eksik çalışmanı tamamlayabilirsin.</p>':''}</div></div></div><section class="panel plan-dates"><div class="section-head"><div><div class="eyebrow">Takvim</div><h2>Program tarihleri</h2></div>${icon('map',22)}</div><p>${esc(dateText(dayDate(state.config.startDate,1),{day:'numeric',month:'long',year:'numeric'}))} – ${esc(dateText(end,{day:'numeric',month:'long',year:'numeric'}))}</p>${examDate===EXAM_CALENDAR.date?`<p><a class="linkbtn" href="${esc(EXAM_CALENDAR.source)}" target="_blank" rel="noopener noreferrer">ÖSYM sınav takvimi ${icon('external',13)}</a></p>`:''}${bridge>=0?`<p>${esc(dateText(dayDate(examDate,1),{day:'numeric',month:'long',year:'numeric'}))} tarihli hedef sınava kadar ${bridge} tam gün kalıyor. Bu aralıkta hata defterindeki sorulara, bekleyen kartlara ve deneme analizine dönebilirsin.</p>`:''}</section>`;
}

let origin=null,quizSetup='adaptive',resultsOpen=false,reviewNumber=0,quizSummaryTab='all';
const quizModes={review:'Soru tekrarı',adaptive:'Uyarlamalı set',diagnostic:'Düzey taraması',endurance:'Süreli pratik',simulation:'Tam deneme'};
const gradeLabels=['Hatırlamadım','Zorlandım','Hatırladım','Kolaydı'];
const timerText=ms=>{const s=Math.max(0,Math.floor(ms/1000));return s>=3600?`${Math.floor(s/3600)}:${String(Math.floor(s/60)%60).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`:`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;};
function practicePage(){
 if(state.run)return quizPage();
 if(resultsOpen&&state.lastRun)return resultPage();
 const copy={adaptive:'Yeni sorular ve yeniden çalışılacak beceriler önceliklendirilir. Seti durdurup geri dönebilirsin.',diagnostic:'Başlangıç beceri profilini çıkarmak için özgün tarama sorularını çöz. Daha önce yanıtlananlar tekrarda gösterilir.',endurance:'Süreyi ihtiyacına göre seç. Ara vermek için oturumu duraklatabilirsin.',simulation:'Süre oturumu başlattığında işler ve sekmeyi kapatsan da devam eder. Cevap anahtarı deneme bitince açılır.'};
 const modes=Object.entries(quizModes).filter(([k])=>k!=='review').map(([k,l])=>`<button data-action="mode" data-mode="${k}" class="mode-card ${quizSetup===k?'selected':''}" aria-pressed="${quizSetup===k}">${icon(({adaptive:'layers',diagnostic:'target',endurance:'clock',simulation:'calendar'})[k],22)}<strong>${l}</strong><small>${({adaptive:'Yanıt geçmişine göre',diagnostic:'İlk ölçüm için',endurance:'Kademeli süre çalışması',simulation:'80 soru · 180 dakika'})[k]}</small></button>`).join('');
 const controls=[];
 if(['adaptive','endurance'].includes(quizSetup))controls.push(`<label>Soru türü<select name="type">${typeOptions(selectedType,true)}</select></label>`);
 if(quizSetup==='adaptive')controls.push(`<label>Soru sayısı<select name="count">${[5,10,15,20].map(n=>`<option ${n===practiceCount?'selected':''}>${n}</option>`).join('')}</select></label>`);
 if(quizSetup==='endurance')controls.push(`<label>Oturum süresi<select name="duration">${[30,60,90,120].map(n=>`<option value="${n}" ${n===enduranceMinutes?'selected':''}>${n} dakika</option>`).join('')}</select></label>`);
 if(quizSetup==='simulation')controls.push(`<label>Deneme formu<select name="form">${['A','B'].map(f=>`<option value="${f}" ${examForm===f?'selected':''}>Form ${f}</option>`).join('')}</select></label>`);
 const recent=state.lastRun?`<div class="last-run"><strong>${esc(quizModes[state.lastRun.mode])}</strong><p>${esc(dateText(state.lastRun.endedAt,{day:'numeric',month:'long'}))} · ${state.lastRun.correct} doğru / ${state.lastRun.ids.length} soru</p>${button('Yanıtları incele','last-result','btn subtle','list')}</div>`:empty('history','Henüz tamamlanan oturum yok','İlk oturumunu bitirdiğinde yanıtlarını burada yeniden inceleyebilirsin.');
 return heading('Soru atölyesi','Soru türünü ve çalışma biçimini seçerek oturumunu başlat.')+
 `<div class="practice-layout"><section class="panel"><div class="section-head"><div><div class="eyebrow">Soru bankası</div><h2>Bir oturum oluştur</h2></div><span class="symbol teal">${icon('pen')}</span></div><div class="mode-grid">${modes}</div>
 <form id="quiz-config" class="setup-form">${controls.join('')}<p class="form-hint wide">${copy[quizSetup]}</p><button class="btn primary" type="submit">${icon('play',16)}Oturumu başlat</button></form></section><aside class="panel quiet-panel"><div class="eyebrow">Çalışma kaydı</div><h2>Son oturum</h2>${recent}<div class="review-slot"><h3>Vadesi gelen sorular</h3><p class="form-hint">${engine.dueReviews(state).filter(id=>questionMap.has(id)).length} soru tekrar için bekliyor.</p>${button('Tekrar setini aç','due-questions','btn subtle','repeat',engine.dueReviews(state).some(id=>questionMap.has(id))?'':'disabled')}</div></aside></div>`;
}
function typeOptions(selected,all=false){return `${all?'<option value="">Karma</option>':''}${Object.entries(engine.TYPES).map(([k,l])=>`<option value="${k}" ${selected===k?'selected':''}>${esc(l)}</option>`).join('')}`;}
function beginQuiz(mode,opts={}){
 if(state.run){go('pratik');toast('Açık oturumun hazır.');return;}
 let questions=[],seen=0;
 if(mode==='simulation'){const sim=engine.buildSimulation(bank,state,{form:opts.form||'A'});questions=sim.questions;seen=sim.seenCount;}
 else if(mode==='review')questions=engine.dueReviews(state).filter(id=>questionMap.has(id)).slice(0,20).map(id=>questionMap.get(id));
 else if(mode==='diagnostic')questions=bank.filter(q=>q.source==='diagnostic');
 else questions=engine.selectPractice(bank,state,{count:opts.count||10,type:opts.type||undefined,seed:Date.now()});
 if(!questions.length){toast('Bu seçim için soru bulunamadı. Başka bir tür seçebilirsin.');return;}
 const now=Date.now();
 state.run={mode,ids:questions.map(q=>q.id),index:0,answers:{},startedAt:new Date(now).toISOString(),seen,origin:origin&&{...origin},
  viewed:{[questions[0].id]:true},form:mode==='simulation'?opts.form||'A':'',limitMinutes:mode==='simulation'?180:mode==='endurance'?opts.duration||30:0,
  deadline:mode==='simulation'?now+180*60000:null,activeMs:0,paused:false};
 elapsedStart=now;origin=null;resultsOpen=false;scheduleSave();go('pratik');render();
}
function blankAnswer(){return {choice:null,confidence:null,flag:false,hinted:false,submitted:false,ms:0};}
function answerFor(r,id){return r.answers[id]||(r.answers[id]=blankAnswer());}
function captureTime(){
 if(!state?.run||!elapsedStart)return;
 const delta=Math.max(0,Date.now()-elapsedStart),r=state.run;
 r.activeMs=(r.activeMs||0)+delta;
 const a=answerFor(r,r.ids[r.index]);a.ms=(a.ms||0)+delta;
 elapsedStart=0;
}
function startClock(){if(state.run&&!state.run.paused&&!elapsedStart&&!document.hidden&&route==='pratik')elapsedStart=Date.now();}
function clockValue(){
 const r=state?.run;if(!r)return 0;
 if(r.mode==='simulation')return r.deadline-Date.now();
 const used=(r.activeMs||0)+(elapsedStart?Date.now()-elapsedStart:0);
 return r.mode==='endurance'?r.limitMinutes*60000-used:used;
}

function quizPage(){
 const r=state.run,q=questionMap.get(r.ids[r.index]);
 if(r.paused)return heading('Oturum duraklatıldı',`${quizModes[r.mode]} · ${r.index+1}. sorudasın.`)+`<section class="panel pause-screen">${empty('pause','Hazır olduğunda devam et','Yanıtların ve işaretlediğin sorular kayıtlı.',button('Oturuma devam et','resume-run','btn primary','play'))}</section>`;
 r.viewed??={};r.viewed[q.id]=true;
 const a=answerFor(r,q.id),exam=r.mode==='simulation',issued=a.submitted&&!exam;
 const choices=q.options.map((o,i)=>`<button data-action="choice" data-choice="${i}" aria-pressed="${a.choice===i}" class="option ${a.choice===i?'chosen':''} ${issued&&q.answer===i?'correct':''} ${issued&&a.choice===i&&i!==q.answer?'wrong':''}" ${issued?'disabled':''}><b>${letters[i]}</b><span>${esc(o)}</span>${issued&&q.answer===i?icon('check',18):''}</button>`).join('');
 const confidence=['Düşük','Orta','Yüksek'].map((v,i)=>button(v,'confidence',`chip ${a.confidence===i+1?'selected':''}`,'',`data-n="${i+1}" aria-pressed="${a.confidence===i+1}"`)).join('');
 const hint=!exam&&!issued&&lessons[q.type]?.steps?.length?(a.hinted?`<p class="hint-box"><strong>Çözüm ipucu</strong> · ${esc(lessons[q.type].steps[0])}</p>`:button('Çözüm ipucu','hint','linkbtn','','title="İpucu açılırsa bu yanıt yardımlı kaydedilir"')):'';
 const nav=r.ids.map((id,i)=>{const t=r.answers[id];return `<button aria-label="${i+1}. soru${t?.flag?', işaretli':''}" aria-pressed="${i===r.index}" class="${i===r.index?'here':''} ${t?.submitted||t?.choice!=null?'answered':''} ${t?.flag?'flagged':''}" data-action="jump" data-i="${i}">${i+1}</button>`;}).join('');
 return `${heading(quizModes[r.mode],`${r.form?'Form '+r.form+' · ':''}${r.ids.length} soru${r.seen?` · Bu formdaki ${r.seen} soruyla daha önce karşılaştın.`:''}`)}
 <div class="runner-layout"><section class="panel runner"><div class="run-top"><span class="eyebrow">Soru ${r.index+1} / ${r.ids.length}</span><div>${button(a.flag?'İşaretli':'İşaretle','flag',`btn small ${a.flag?'marked':''}`,'flag',`aria-pressed="${!!a.flag}"`)}${exam?'':button('Duraklat','pause-run','btn small','pause')}</div></div>${meter(r.index+1,r.ids.length)}
 <div class="q-tags">${tag(q.label||engine.TYPES[q.type])}${tag(q.difficulty,'neutral')}</div>
 ${q.passage?`<div class="passage"><div class="eyebrow">Okuma metni</div><p>${esc(q.passage)}</p></div>`:''}
 ${q.instruction?`<p class="question-direction">${esc(q.instruction)}</p>`:''}<h2 class="qstem">${esc(q.stem)}</h2>${hint}<div class="options" role="group" aria-label="Yanıt seçenekleri">${choices}</div>
 ${!issued?`<div class="confidence"><span>Yanıtına güvenin <small>(isteğe bağlı)</small></span><div>${confidence}</div></div>`:feedback(q,a)}
 <div class="run-footer">${button('Önceki','prev','btn subtle','',r.index===0?'disabled':'')}${!exam&&!issued?button('Yanıtı kontrol et','check-answer','btn primary','check',a.choice===null?'disabled':''):button(r.index===r.ids.length-1?'Oturumu bitir':'Sonraki soru',r.index===r.ids.length-1?'finish-prompt':'next','btn primary','arrow')}</div></section>
 <aside class="panel navigator"><div class="section-head"><h2>Oturum</h2>${icon('clock',19)}</div><div class="run-time"><small>${r.limitMinutes?'Kalan süre':'Çalışma süresi'}</small><strong id="run-clock">${timerText(clockValue())}</strong></div><div class="question-map">${nav}</div><button class="btn subtle full" data-action="finish-prompt">Oturumu bitir</button></aside></div>`;
}
function causeSelector(q,a){
 const attempt=a.attemptId&&state.attempts.find(x=>x.id===a.attemptId),isWrong=a.choice!==q.answer;
 return isWrong&&attempt?`<label class="classify">Bu soruda seni ne yanılttı?<select data-error-attempt="${esc(attempt.id)}"><option value="">Bir neden seç (isteğe bağlı)</option>${Object.entries(engine.ERROR_CODES).map(([code,label])=>`<option value="${code}" ${attempt.reportedError===code?'selected':''}>${esc(label)}</option>`).join('')}</select></label>`:'';
}
function feedback(q,a){
 const classify=causeSelector(q,a);
 return `<div class="feedback ${a.choice===q.answer?'ok':'incorrect'}"><strong>${icon(a.choice===q.answer?'check':'info',18)}${a.choice===q.answer?'Doğru yanıt':'Doğru yanıt '+letters[q.answer]}</strong><p>${esc(q.explanations?.[q.answer]||q.rationale)}</p>${a.choice!=null&&a.choice!==q.answer&&q.explanations?.[a.choice]?`<p><b>Seçtiğin ${letters[a.choice]} şıkkı</b> · ${esc(q.explanations[a.choice])}</p>`:''}${q.rationale&&q.explanations?.[q.answer]?`<details><summary>Çözüm yaklaşımı</summary><p>${esc(q.rationale)}</p></details>`:''}${classify}</div>`;
}
function record(q,a,r){
 a.attemptId=a.attemptId||q.id+'/'+r.startedAt;
 state=engine.recordAttempt(state,q,{attemptId:a.attemptId,viewed:r.viewed?.[q.id]??Boolean(a.choice!=null||a.flag||a.ms),choice:a.choice,confidence:a.confidence,hinted:!!a.hinted,timeSpent:Math.round((a.ms||0)/1000),elapsedMs:a.ms||0,mode:r.mode==='simulation'?'simulation':'practice',at:new Date().toISOString()});
}
function finishRun(auto=false){
 if(!state.run)return;captureTime();const r=state.run,exam=r.mode==='simulation';let correct=0,answered=0;
 for(const id of r.ids){const a=answerFor(r,id),q=questionMap.get(id);
  if(exam&&!a.submitted){record(q,a,r);a.submitted=true;}
  if(a.submitted&&a.choice!=null){answered++;if(a.choice===q.answer)correct++;}
 }
 state.lastRun={...r,correct,answered,endedAt:new Date().toISOString()};
 if(answered>0 && answered===r.ids.length){
  if(r.origin)creditOrigin(r.origin);else completeActivity(exam?'simulation':'quiz');
 }
 state.run=null;resultsOpen=true;quizSummaryTab='all';closeModal();scheduleSave();render();if(auto)toast('Süre tamamlandı. Yanıtların kaydedildi.');
}
function creditOrigin(o){if(o)state=engine.completeTask(state,o.day,o.taskId,true);}
function resultPage(){
 const r=state.lastRun,shown=r.ids.filter(id=>{const a=r.answers[id],q=questionMap.get(id);return quizSummaryTab==='all'||(quizSummaryTab==='flag'?a?.flag:!a?.submitted||a?.choice!==q.answer);});
 const rows=shown.map(id=>{
 const q=questionMap.get(id),a=r.answers[id]||blankAnswer(),n=r.ids.indexOf(id)+1;
 return `<details class="result-item"><summary><b>${n}</b><span>${esc(q.label||engine.TYPES[q.type])}</span><small>${a.submitted&&a.choice!=null?(a.choice===q.answer?'Doğru':'Yanlış'):'Boş'}</small>${icon('down',15)}</summary>${q.passage?`<p class="passage">${esc(q.passage)}</p>`:''}<p>${esc(q.stem)}</p><p><b>Doğru cevap ${letters[q.answer]}</b> · ${esc(q.options[q.answer])}</p>${a.choice!=null?`<p>Seçimin ${letters[a.choice]} · ${esc(q.options[a.choice])}</p>`:''}<p>${esc(q.explanations?.[q.answer]||q.rationale)}</p>${a.choice!=null&&a.choice!==q.answer?`<p>Seçtiğin şık · ${esc(q.explanations?.[a.choice]||'')}</p>`:''}${causeSelector(q,a)}</details>`;}).join('');
 return heading('Oturum özeti',`${quizModes[r.mode]}${r.form?' · Form '+r.form:''}`,button('Yeni oturum','new-session','btn primary','pen'))+
 `<div class="metrics">${metric('check','Doğru',r.correct,'soru','teal')}${metric('pen','Yanlış',r.answered-r.correct,'soru','gold')}${metric('circle','Boş',r.ids.length-r.answered,'soru','violet')}</div>
 <section class="panel results-panel"><div class="section-head"><h2>Yanıt incelemesi</h2>${r.mode==='simulation'?tag('Özgün deneme'):''}</div><div class="tabs">${[['all','Tümü'],['wrong','Yanlış ve boş'],['flag','İşaretli']].map(([k,l])=>button(l,'result-filter',`tab ${quizSummaryTab===k?'on':''}`,'',`data-k="${k}"`)).join('')}</div>${rows||'<p class="muted">Bu seçimde incelenecek soru yok.</p>'}</section>`;
}

function wordsPage(){
 const reviewed=Object.keys(state.reviews||{}).filter(id=>id.startsWith('V')),due=new Set(engine.dueReviews(state)),queue=wordFilter==='due'?vocabulary.filter(w=>due.has(w.id)):wordFilter==='new'?vocabulary.filter(w=>!reviewed.includes(w.id)):[...vocabulary.filter(w=>due.has(w.id)),...vocabulary.filter(w=>!reviewed.includes(w.id))];
 const assigned=origin?.kind==='review'?(origin.wordIds||[]):[];
 if(assigned.length&&wordFilter==='all'){
  const planned=assigned.filter(id=>!gradedWords.has(id)).map(id=>vocabulary.find(w=>w.id===id)).filter(Boolean);
  queue.splice(0,queue.length,...planned,...queue.filter(w=>!assigned.includes(w.id)&&!gradedWords.has(w.id)));
 }
 const reverse=direction==='tr-en';
 const w=wordId?vocabulary.find(w=>w.id===wordId):queue[0];
 if(w&&!wordId)wordId=w.id;
 let card;
 if(wordDone||!w)card=empty('check',wordDone?'Kart oturumu tamamlandı':'Bu destede bekleyen kart yok',wordDone?`${reviewNumber} kartı değerlendirdin.`:'Yeni kartlarla çalışabilir veya kelime listesinden istediğin kartı açabilirsin.',wordDone?button('Desteye dön','word-continue','btn subtle','cards'):'');
 else {
 const back=`<div class="word-back"><strong>${esc(reverse?w.word:w.meaning)}</strong>${wordDraft?`<p>Yanıtın · ${esc(wordDraft)}</p>`:''}${reverse?button('Sözcüğü dinle','word-audio','btn small','speaker',`data-id="${esc(w.id)}" data-kind="word"`):''}<p lang="en">${esc(w.example)}</p><p>${esc(w.translation)}</p>${button('Cümleyi dinle','word-audio','btn small','speaker',`data-id="${esc(w.id)}" data-kind="example"`)}${w.confusion?`<details><summary>Sık karışan kullanım</summary><p>${esc(w.confusion)}</p></details>`:''}<details><summary>Görsel ve bellek ipucu</summary><img class="word-image" src="../images/${esc(w.id)}.png" alt="${esc(w.visual_scene||w.word)}" loading="lazy"><p>${esc(w.mnemonic_story||w.association)}</p></details></div>`;
 const grade=gradeLabels.map((g,i)=>button(g,'grade',`grade g${i}`,'',`data-i="${i}"`)).join('');
 card=`<article class="flashcard"><div class="card-meta"><span>${esc(w.pos)}</span><button class="audio" data-action="word-audio" data-id="${esc(w.id)}" data-kind="word" aria-label="Sözcüğü dinle" ${reverse&&!revealed?'hidden':''}>${icon('speaker',20)}</button></div><div class="word-face"><div class="eyebrow">${reverse?'Türkçe anlam':'İngilizce kelime'}</div><h3 class="${reverse?'reverse-word':''}" lang="${reverse?'tr':'en'}">${esc(reverse?w.meaning:w.word)}</h3></div>${revealed?back:`<label class="retrieval">${reverse?'Hatırladığın İngilizce kelime':'Hatırladığın anlam'} <small>(isteğe bağlı)</small><input id="word-draft" autocomplete="off" placeholder="${reverse?'İngilizce kelimeyi yaz…':'Türkçe anlamını yaz…'}" value="${esc(wordDraft)}"></label>`}</article>
 ${revealed?`<div class="rate"><strong>Ne kadar kolay hatırladın?</strong><div>${grade}</div></div>`:button(reverse?'Kelimeyi göster':'Anlamı göster','reveal','btn primary full','eye')}`;
 }
 return heading('Kelime kartları','Anlamı hafızandan çağır, örnek cümlede kontrol et ve sonraki tekrarı planla.')+
 `<div class="word-layout"><section class="panel word-panel"><div class="section-head"><div><div class="eyebrow">Hatırlama çalışması</div><h2>Çalışma destem</h2></div>${tag(`${queue.length} kart`,'neutral')}</div><div class="tabs">${[['all','Bugünkü deste'],['due','Tekrarı gelen'],['new','Yeni']].map(([k,l])=>button(l,'word-filter',`tab ${wordFilter===k?'on':''}`,'',`data-k="${k}"`)).join('')}</div><div class="direction"><span>${reverse?'Türkçe → İngilizce':'İngilizce → Türkçe'}</span>${button('Yönü değiştir','direction','linkbtn','repeat')}</div>${card}</section>
 <aside class="panel word-library"><div class="section-head"><div><div class="eyebrow">${vocabulary.length} kelime</div><h2>Kelime listesi</h2></div>${icon('cards',22)}</div>${reverse&&!revealed&&!wordDone?`<p class="form-hint">İngilizce hedefi hatırladıktan sonra kelime listesini açabilirsin.</p>`: `<label class="searchbox">${icon('search',17)}<input id="word-search" type="search" value="${esc(wordSearch)}" placeholder="Kelime ara" aria-label="Kelime ara"></label><div id="word-list" class="word-list">${wordRows()}</div>`}</aside></div>`;
}
function wordRows(){
 const q=wordSearch.toLocaleLowerCase('tr-TR').trim();return vocabulary.filter(w=>`${w.word} ${w.meaning}`.toLocaleLowerCase('tr-TR').includes(q)).map(w=>`<button data-action="pick-word" data-id="${esc(w.id)}" class="${wordId===w.id?'selected':''}"><span lang="en">${esc(w.word)}</span>${icon('right',14)}</button>`).join('')||'<p class="muted">Eşleşen kelime bulunamadı.</p>';
}
let activeAudio=null;
function playWord(id,kind){
 if(!vocabulary.some(w=>w.id===id)||!['word','example'].includes(kind))return;
 activeAudio?.pause();activeAudio=new Audio(`../audio/${encodeURIComponent(id)}_${kind}.mp3`);activeAudio.play().catch(()=>toast('Bu ses kaydı açılamadı. Bağlantını kontrol edebilirsin.'));
}
function lessonsPage(){
 if(lessonPicked&&lessons[lessonPicked]){
 const l=lessons[lessonPicked],ex=l.example||{},read=(state.lessonsRead||[]).includes(lessonPicked);
 return heading(l.title,l.objective,button('Tüm dersler','lesson-list','btn subtle','book'))+
 `<article class="panel lesson-body"><div class="eyebrow">${esc(engine.TYPES[lessonPicked])}</div><h2>Çözüm adımları</h2><ol class="steps">${(l.steps||[]).map(t=>`<li>${esc(t)}</li>`).join('')}</ol><section class="lesson-example"><div class="eyebrow">Çözümlü örnek</div><p>${esc(ex.stem)}</p><details><summary>Çözümü göster</summary><p><strong>${esc(ex.answer)}</strong></p><p>${esc(ex.explanation)}</p></details></section>${l.trap?`<h3>Sık karşılaşılan tuzak</h3><p>${esc(l.trap)}</p>`:''}${l.practice?`<h3>Uygulama</h3><p>${esc(l.practice)}</p>`:''}<div class="actions">${button(read?'Ders okundu':'Dersi tamamla','lesson-done','btn subtle','check')}${button('Bu türde soru çöz','lesson-quiz','btn primary','pen')}</div></article>`;
 }
 return heading('Dersler','YDS soru türleri için çözüm adımları, örnekler ve uygulama setleri.')+`<div class="lesson-grid">${Object.entries(lessons).map(([k,l],i)=>`<button class="lesson-card" data-action="pick-lesson" data-id="${esc(k)}"><div><span class="symbol ${['teal','gold','violet'][i%3]}">${icon(['book','pen','layers','map','cards'][i%5])}</span>${(state.lessonsRead||[]).includes(k)?tag('Okundu'):''}</div><small>${esc(engine.TYPES[k])}</small><h2>${esc(l.title)}</h2><p>${esc(l.objective)}</p><span class="lesson-open">Dersi aç ${icon('arrow',15)}</span></button>`).join('')}</div>`;
}
function analyticsPage(){
 const s=summary(),wrong=state.attempts.filter(a=>!a.correct),tabs=[['overview','Beceri profili'],['errors','Hata defteri'],['history','Geçmiş']];
 const lead=heading('İlerlemem','İlk yanıtlar, sonraki denemeler ve yeniden çalışılacak soru türleri.')+
 `<div class="metrics">${metric('target','İlk yanıtta doğruluk',pct(s.firstAccuracy),`${s.firstCorrect} / ${s.firstTotal} doğru`,'teal')}${metric('repeat','Tekrar yanıtları',s.repeatTotal,'yanıt','gold')}${metric('cards','Tekrarı gelen',s.dueCount,'kayıt','violet')}</div><section class="panel analysis"><div class="tabs">${tabs.map(([k,l])=>button(l,'analysis-tab',`tab ${analyticsTab===k?'on':''}`,'',`data-k="${k}"`)).join('')}</div>`;
 let content='';
 if(analyticsTab==='overview'){
  content=studyProfile()+`<div class="section-head"><div><h2>Soru türlerine göre ilk yanıtlar</h2><p>İlk karşılaşmada ipucu kullanılmayan sorular sayılır. Tam denemede boş bırakılan sorular da toplama girer. Az sayıda sorudaki örüntü geçicidir.</p></div></div><div class="skill-list">${Object.entries(engine.TYPES).map(([k,l])=>{const t=s.byType[k]||{};return `<div class="skill-row"><div><strong>${esc(l)}</strong><small>${t.total?`${t.correct} / ${t.total} doğru`:'Henüz ölçülmedi'}</small></div>${meter((t.accuracy||0)*100)}<b>${pct(t.accuracy)}</b></div>`;}).join('')}</div>`;
 }else{
 const items=(analyticsTab==='errors'?wrong:state.attempts).slice().reverse(),filter=items.filter(a=>questionMap.has(a.questionId));
 const rows=filter.map(a=>{const q=questionMap.get(a.questionId);return `<details class="error-item"><summary><div><strong>${esc(q.label||engine.TYPES[q.type])}</strong><small>${esc(q.skill||q.id)} · ${esc(dateText(a.at,{day:'numeric',month:'short'}))}</small></div>${tag(a.choice==null?'Boş':a.correct?'Doğru':'Yanlış',a.correct?'':'warm')}${icon('down',15)}</summary><p>${esc(q.stem)}</p><p><strong>Doğru cevap ${letters[q.answer]}</strong> · ${esc(q.options[q.answer])}</p>${a.choice!=null?`<p>Seçimin ${letters[a.choice]} · ${esc(q.options[a.choice])}</p>`:''}<p>${esc(q.explanations?.[q.answer]||q.rationale)}</p>${a.reportedError?`<small>Belirttiğin neden · ${esc(errorLabel(a.reportedError))}</small>`:a.errorCode?`<small>Soru türüne göre önerilen neden · ${esc(errorLabel(a.errorCode))}</small>`:''}${a.assisted?' <small>· İpucuyla yanıtlandı</small>':''}</details>`;});
 content=rows.length?`<h2>${analyticsTab==='errors'?'Yanlış ve boş yanıtlar':'Yanıt geçmişi'}</h2><div>${rows.slice(0,historyLimit).join('')}</div>${rows.length>historyLimit?button('Daha fazla göster','more-history','btn subtle','down'):''}`:empty(analyticsTab==='errors'?'bookmark':'history',analyticsTab==='errors'?'Hata defterin boş':'Henüz kayıtlı yanıt yok','Çözdüğün sorular ve açıklamaları burada yer alacak.',link('Soru atölyesine git','pratik','arrow','btn subtle'));
 }
 return lead+content+'</section>';
}
function studyProfile(){
 const s=summary(), attempts=state.attempts,highWrong=attempts.filter(a=>!a.correct&&a.confidence===3).length;
 const current=profile.baselineCorrect,total=profile.baselineTotal;
 const baseline=Number.isInteger(current)&&Number.isInteger(total)&&total>0?`<div class="personal-baseline"><div class="eyebrow">Önceki sınav · kişisel kayıt</div><strong>${esc(current)} / ${esc(total)} doğru</strong><p>Çalışma hedefin ${esc(state.config.target)} puan. Uygulamadaki ilk yanıtlar aşağıda ayrı izlenir.</p></div>`:'';
 if(!attempts.length)return baseline;
 const bins=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);return {date:localDay(d),label:dateText(d,{weekday:'short'}),n:0};});
 const byDate=new Map(bins.map(v=>[v.date,v]));for(const a of attempts){const b=byDate.get(localDay(new Date(a.at)));if(b)b.n++;}
 const top=Math.max(1,...bins.map(v=>v.n)),weak=Object.entries(s.byType).filter(([,v])=>v.total).sort((a,b)=>b[1].priority-a[1].priority)[0];
 return baseline+`<div class="trend"><div><div class="eyebrow">Son 7 gün</div><h3>Soru yanıtları</h3><div class="week-bars" aria-label="Günlük yanıt sayıları">${bins.map(b=>`<div aria-label="${esc(b.date)}: ${b.n} yanıt"><span>${b.n}</span><i style="height:${Math.max(2,b.n/top*46)}px"></i><small>${esc(b.label)}</small></div>`).join('')}</div></div><div class="trend-note"><div class="eyebrow">Çalışma önerisi</div><h3>${esc(weak?engine.TYPES[weak[0]]:'İlk yanıtları topla')}</h3><p>${weak?`Bu türdeki ${weak[1].total} bağımsız ilk yanıt ve yakın dönem hataları çalışma sırasını etkiliyor.`:'Kısa bir bağımsız set beceri profilini başlatır.'}</p>${highWrong?`<p>Yüksek güvenle verilen ${highWrong} yanlış yanıt var.</p>`:''}</div></div>`;
}
let historyLimit=40;
function errorLabel(code){return engine.ERROR_CODES?.[code]||({'blank':'Boş yanıt','incorrect':'Yanlış yanıt'})[code]||String(code).replaceAll('_',' ');}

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
 ${profileExtras(p)}</section><div class="stack"><section class="panel backup"><div class="section-head"><h2>Çalışma yedeği</h2>${icon('download')}</div><p class="form-hint">Yedek, profilini ve bu çalışma alanındaki ilerlemeni içerir. İçe aktarmadan önce dosyanın özeti gösterilir.</p><div class="actions">${button('Yedeği indir','export','btn subtle','download')}${button('İçe aktar','import','btn subtle','upload')}</div><input id="backup-input" type="file" accept="application/json,.json"></section><section class="panel"><div class="section-head"><h2>${identity?'Hesap kaydı':'Cihaz kaydı'}</h2>${icon('lock')}</div><p class="form-hint">${identity?'Çalışmaların oturum açtığın kişisel hesabına kaydedilir.':'Bu tarayıcıdaki kayıt aynı cihazı kullanan kişilerce görülebilir. Kendi özel çalışma alanın için giriş yapabilirsin.'}</p><div class="actions">${link(identity?'Hesabı aç':'Hesaba giriş yap','hesap','user','btn subtle')}</div></section></div></div>`;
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
 const answerView=answerRows.length?`<details class="answer-sheet"><summary>80 soruluk cevap kâğıdı karşılaştırması · ${answerRows.filter(x=>x.ok).length}/${answerRows.length} doğru</summary><p class="form-hint">ÖSYM ekranındaki cevap anahtarı ile işaretlediğin yanıtlar yan yana gösterilir. Bu kayıt yalnızca bu hesaba ait özel profilde saklanır.</p><div class="table-scroll"><table class="baseline-table"><thead><tr><th scope="col">Soru</th><th scope="col">Anahtar</th><th scope="col">Yanıtın</th><th scope="col">Durum</th></tr></thead><tbody>${answerRows.map(x=>`<tr><th scope="row">${x.n}</th><td>${esc(x.key)}</td><td>${esc(x.answer)}</td><td>${x.ok?'<span class="tag" style="background:#e5f4e9;color:#286547">Doğru</span>':'<span class="tag" style="background:#ffebe7;color:#98473c">Yanlış</span>'}</td></tr>`).join('')}</tbody></table></div>${sheet.source?`<p class="form-hint">${esc(sheet.source)}</p>`:''}</details>`:'';
 if(!pairs.length&&!Object.keys(stats).length&&!legacy&&!p.preparationNotes&&!p.previousBaseline&&!answerView)return '';
 return `<div class="profile-meta"><h3>Önceki sınav kaydı</h3>${dataView(stats)}${pairs.length?`<h3>Soru türlerine göre sonuç</h3><p class="form-hint">${esc(mapping)}</p><table class="baseline-table"><thead><tr><th scope="col">Soru türü</th><th scope="col">Doğru</th><th scope="col">Soru</th></tr></thead><tbody>${pairs.map(([k,v])=>`<tr><th scope="row">${esc(engine.TYPES[k])}</th><td>${esc(v.correct)}</td><td>${esc(v.total)}</td></tr>`).join('')}</tbody></table>`:''}${answerView}${legacy}${p.preparationNotes?`<h3>Hazırlık notları</h3><div class="detail-copy">${dataView(p.preparationNotes)}</div>`:''}${p.previousBaseline?`<details><summary>Önceki kayıt ayrıntıları</summary>${dataView(p.previousBaseline)}</details>`:''}</div>`;
}
function accountPage(){
 const msg=authMessage?`<p class="message" role="status">${esc(authMessage)}</p>`:'';
 if(identity&&!identity.recovery&&!accountLoadFailure)return heading('Hesabım','Kişisel çalışma kaydını ve oturumunu yönet.')+`<section class="panel auth-panel"><div class="section-head"><h2>${esc(profile.displayName||'Hesap bilgileri')}</h2>${tag(identity.isAdmin?'Yönetici':'Üye')}</div><p class="account-meta">${esc(identity.email)}</p>${msg}<div class="actions">${link('Profil ayarları','ayarlar','settings','btn subtle')}${identity.isAdmin?link('Yönetim','yonetim','shield','btn subtle'):''}${button('Çıkış yap','logout','btn subtle','user')}</div></section>`;
 if(accountLoadFailure)return heading('Hesap kaydı açılamadı','Oturumun açık. Özel kaydına erişmek için bağlantıyı yeniden dene.')+`<section class="panel auth-panel">${msg}<div class="actions">${button('Yeniden dene','reload-account','btn primary','repeat')}${button('Çıkış yap','logout','btn subtle','user')}</div></section>`;
 const recovery=identity?.recovery||authMode==='recovery',forgot=authMode==='forgot',reg=authMode==='register';
 const title=recovery?'Yeni parola belirle':forgot?'Parolamı unuttum':reg?'Hesap oluştur':'Giriş yap';
 return heading('Kişisel çalışma alanım','Hesabına giriş yaparak aynı ilerlemeyi farklı cihazlarda açabilirsin.')+`<section class="panel auth-panel"><div class="section-head"><h2>${title}</h2><span class="symbol teal">${icon('lock')}</span></div>
 ${recovery||forgot?'':`<div class="tabs">${button('Giriş yap','auth-mode',`tab ${!reg?'on':''}`,'','data-mode="login"')}${button('Kayıt ol','auth-mode',`tab ${reg?'on':''}`,'','data-mode="register"')}</div>`}${msg}
 <form class="auth-form" id="auth-form">${recovery?'':'<label>E-posta adresi<input name="email" type="email" autocomplete="email" required maxlength="254" placeholder="ornek@adres.com"></label>'}
 ${forgot?'':`<label>${recovery?'Yeni parola':'Parola'}<input name="password" type="password" autocomplete="${reg||recovery?'new-password':'current-password'}" minlength="${reg||recovery?8:1}" required ${reg||recovery?'placeholder="En az 8 karakter"':''}></label>`}
 <button class="btn primary" type="submit" ${authBusy?'disabled':''}>${authBusy?'İşlem sürüyor…':forgot?'Yenileme bağlantısı iste':title}</button></form>
 ${!reg&&!recovery&&!forgot?button('Parolamı unuttum','auth-mode','linkbtn','','data-mode="forgot"'):forgot?button('Girişe dön','auth-mode','linkbtn','','data-mode="login"'):''}</section>`;
}
function adminPage(){
 if(!identity?.isAdmin)return heading('Yönetim','Bu alan yetkili yönetici hesabıyla açılır.')+`<section class="panel">${empty('shield','Yönetici yetkisi gerekiyor','Hesabını kontrol etmek için oturum ekranını açabilirsin.',link('Hesabı aç','hesap','user','btn subtle'))}</section>`;
 const p=adminDetail?.profile?.data||{},s=adminDetail&&engine.summarize(normalizeState(adminDetail.progress?.data),bank);
 return heading('Yönetim','Kayıtlı üyelerin profilini ve çalışma ilerlemesini incele.',button('Listeyi yenile','admin-reload','btn subtle','repeat'))+
 `<div class="admin-layout"><section class="panel"><h2>Üyeler</h2>${adminError?`<p class="message">${esc(adminError)}</p>`:''}<div class="admin-users">${adminRows===null?'<p class="muted">Üyeler yükleniyor…</p>':adminRows.map(u=>`<button data-action="admin-user" data-id="${esc(u.id)}"><strong>${esc(u.displayName||'Ad belirtilmemiş')}</strong><small>${esc(u.email||u.id)}</small></button>`).join('')||'<p class="muted">Gösterilecek üye yok.</p>'}</div></section><section class="panel"><h2>Üye ayrıntısı</h2>${adminDetail?`<dl class="facts"><dt>Görünen ad</dt><dd>${esc(p.displayName||'—')}</dd><dt>Hedef puan</dt><dd>${esc(p.target??adminDetail.progress?.data?.config?.target??'—')}</dd><dt>Başlangıç sonucu</dt><dd>${esc(p.baselineCorrect??'—')} / ${esc(p.baselineTotal??'—')}</dd><dt>İlk yanıtlar</dt><dd>${s.firstCorrect} / ${s.firstTotal}</dd><dt>Tekrar yanıtı</dt><dd>${s.repeatTotal}</dd></dl>${typeof p.examExperience==='string'?`<h3>Sınav deneyimi</h3><p class="detail-copy">${esc(p.examExperience||'—')}</p>`:''}${profileExtras(p)}`:'<p class="muted">İncelemek istediğin üyeyi seç.</p>'}</section></div>`;
}
async function loadAdmin(){
 if(!identity?.isAdmin||adminLoading)return;adminLoading=true;const epoch=accountEpoch;
 try{const rows=await api.adminList();if(epoch===accountEpoch){adminRows=rows;adminError='';}}catch(e){if(epoch===accountEpoch){adminError=e.message;adminRows=[];}}
 finally{adminLoading=false;if(route==='yonetim')render();}
}
const pages={bugun:dashboard,plan:planPage,pratik:practicePage,kelime:wordsPage,dersler:lessonsPage,ilerleme:analyticsPage,ayarlar:settingsPage,hesap:accountPage,yonetim:adminPage};
function render(){
 if(!ready)return;
 const focused=document.activeElement,restore=focused?.closest('main')&&focused.tagName==='BUTTON'?Array.from(focused.attributes).filter(a=>a.name.startsWith('data-')).map(a=>`[${a.name}="${CSS.escape(a.value)}"]`).join(''):'';
 renderShell();
 $('main').innerHTML=(storageProblem?`<div class="save-alert" role="status">${esc(storageProblem)}${button('Yedeği indir','export','btn small','download')}${identity?button('Hesap kaydını yükle','reload-prompt','btn small','repeat'):guestConflict?button('Cihaz kaydını aç','guest-reload-prompt','btn small','repeat'):''}</div>`:'')+(accountLoadFailure?accountPage():pages[route]());
 if(restore){const next=$('main').querySelector(restore);if(next&&!next.disabled)next.focus({preventScroll:true});}
 document.title=`${routes[route][0]} · YDS 90`;
 startClock();
 if(route==='yonetim'&&adminRows===null&&!adminLoading&&identity?.isAdmin)loadAdmin();
}
function go(k){
 if(!Object.hasOwn(routes,k))return;
 if(location.hash===`#${k}`){if(route!==k)route=k;render();return;}
 location.hash=k;
}
function routeChange(){
 if(!ready)return;
 if(location.hash==='#main'){ $('main').focus();return;}
 const key=location.hash.slice(1);captureTime();if(state.run)scheduleSave();
 route=Object.hasOwn(routes,key)?key:'bugun';
 if(identity?.recovery)route='hesap';
 closeModal();render();window.scrollTo(0,0);$('main').focus({preventScroll:true});
}
function modal(title,content){
 closeModal();dialogFocus=document.activeElement;
 $('overlay').innerHTML=`<dialog id="dialog" class="modal" aria-labelledby="dialog-title"><div class="modal-head"><h2 id="dialog-title">${esc(title)}</h2><button type="button" data-action="dismiss" aria-label="Kapat">${icon('close',18)}</button></div>${content}</dialog>`;
 const d=$('dialog');d.addEventListener('close',()=>{if(d.isConnected)d.remove();if(dialogFocus?.isConnected)dialogFocus.focus({preventScroll:true});},{once:true});d.showModal();
}
function closeModal(){const d=$('dialog');if(d)d.close();}
function exportBackup(){
 const blob=new Blob([JSON.stringify({format:'yds90-backup',version:1,exportedAt:new Date().toISOString(),profile,progress:state},null,2)],{type:'application/json'});
 const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=`yds90-yedek-${localDay()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
}
function validBackup(x){
 if(!x||x.format!=='yds90-backup'||x.version!==1||typeof x.profile!=='object'||x.profile===null||Array.isArray(x.profile))return false;
 const p=x.progress;if(!p||typeof p.config!=='object'||!Array.isArray(p.attempts)||!dateValid(p.config.startDate)||!p.reviews||!p.completed)return false;
 if(!p.attempts.every(a=>a&&questionMap.has(a.questionId)&&Object.hasOwn(engine.TYPES,a.type)&&Number.isFinite(Date.parse(a.at))&&(a.choice===null||Number.isInteger(a.choice)&&a.choice>=0&&a.choice<questionMap.get(a.questionId).options.length)))return false;
 if(!Object.values(p.reviews).every(r=>r&&Number.isFinite(Date.parse(r.due))&&Number.isFinite(Date.parse(r.lastAt))))return false;
 if(p.lastRun&&(!Array.isArray(p.lastRun.ids)||!p.lastRun.ids.every(id=>questionMap.has(id))||!p.lastRun.answers||!Number.isFinite(Date.parse(p.lastRun.endedAt))))return false;
 return true;
}
async function readBackup(file){
 if(!file)return;
 try{if(file.size>10*1024*1024)throw Error();const data=JSON.parse(await file.text());if(!validBackup(data))throw Error();pendingImport=data;
 modal('Yedeği geri yükle',`<p>Seçilen dosyada ${data.progress.attempts.length} soru yanıtı ve ${Object.keys(data.progress.reviews).length} tekrar kaydı var. Onayladığında mevcut profil ve ilerleme bu dosyayla değiştirilir.</p><div class="actions">${button('Vazgeç','dismiss','btn subtle')}${button('Yedeği geri yükle','confirm-import','btn primary','upload')}</div>`);
 }catch{toast('Dosya geçerli bir YDS 90 yedeği değil veya boyutu 10 MB sınırını aşıyor.');}
}

function taskAction(d,index){
 const t=tasksOf(d).tasks[index];if(!t)return;
 if(t.kind==='reflect'){
 modal('Çalışma notu',`<form id="reflection-form" class="reflection" data-day="${d}" data-task="${esc(t.id)}"><label>${esc(t.label)}<textarea name="note" rows="5" maxlength="3000" required>${esc(state.notes?.[`${d}:${t.id}`]||'')}</textarea></label><div class="actions"><button class="btn primary" type="submit">Notu kaydet</button></div></form>`);return;
 }
 if(t.kind==='practice'||t.kind==='simulation'){
  if(state.run){go('pratik');toast('Önce açık oturumu tamamlayabilirsin.');return;}
  const launch=()=>{origin={day:d,taskId:t.id,kind:t.kind};beginQuiz(t.kind==='simulation'?'simulation':'adaptive',{form:t.form,count:t.count,type:t.type});};
  if(t.kind==='simulation'){modal('Tam deneme başlat',`<p>80 soru için 180 dakika ayrılır. Başlattığında süre işlemeye devam eder.</p><div class="actions">${button('Vazgeç','dismiss','btn subtle')}${button('Denemeyi başlat','start-plan-exam','btn primary','play',`data-day="${d}" data-index="${index}"`)}</div>`);}
  else launch();return;
 }
 origin={day:d,taskId:t.id,kind:t.kind,type:t.type,count:t.count||1,wordIds:t.wordIds||[]};
 if(t.kind==='lesson'){lessonPicked=t.type;go('dersler');}
 if(t.kind==='review'){gradedWords=new Set(isDone(d,t.id)?[]:(state.dailyVocabs?.[d]||[]));direction='tr-en';wordFilter='all';wordDone=false;reviewNumber=gradedWords.size;wordId='';wordDraft='';revealed=false;go('kelime');}
}
function jumpTo(i){
 const r=state.run;if(!r||i<0||i>=r.ids.length)return;captureTime();r.index=i;r.viewed??={};r.viewed[r.ids[i]]=true;scheduleSave();render();const stem=document.querySelector('.qstem');if(stem){stem.tabIndex=-1;stem.focus({preventScroll:true});}window.scrollTo(0,0);
}
async function signOut(force=false){
 if(actionBusy)return;actionBusy=true;captureTime();if(state.run)await scheduleSave();await serial;
 if(cloudBlocked&&!force){actionBusy=false;confirmUnsavedLogout();return;}
 try{await api.logout();accountEpoch++;identity=null;accountLoadFailure=false;cloudBlocked=false;storageProblem='';resetView();readGuest();authMode='login';authMessage='Çıkış yapıldı. Bu cihazdaki çalışma alanı açık.';go('hesap');render();}
 catch(e){toast(e.message);}
 finally{actionBusy=false;}
}
function confirmUnsavedLogout(){
 modal('Çıkış yap',`<p>Bu sekmede henüz kaydedilmemiş değişiklikler var. Çıkıştan önce yedeğini indirebilirsin.</p><div class="actions">${button('Yedeği indir','export','btn subtle','download')}${button('Çıkış yap','force-logout','btn primary')}</div>`);
}
async function reloadAccount(){
 closeModal();try{await serial;const current=await api.getSession();if(current){await openAccount(current);toast('Hesaptaki güncel kayıt yüklendi.');}else{accountEpoch++;identity=null;accountLoadFailure=false;resetView();readGuest();authMessage='Oturum sona erdi. Yeniden giriş yapabilirsin.';go('hesap');}render();}
 catch(e){authMessage=e.message;toast(e.message);render();}
}
async function submitAuth(f){
 if(authBusy)return;const d=new FormData(f),email=String(d.get('email')||'').trim(),pw=String(d.get('password')||''),mode=identity?.recovery?'recovery':authMode;
 authBusy=true;authMessage='';const submit=f.querySelector('[type=submit]');submit.disabled=true;submit.textContent='İşlem sürüyor…';
 try{
 if(mode==='forgot'){await api.resetPassword(email);authMode='login';authMessage='Hesap bu adrese kayıtlıysa parola yenileme bağlantısı gönderilir.';}
 else if(mode==='recovery'){await api.updatePassword(pw);if(identity)identity.recovery=false;authMode='login';authMessage='Yeni parolan kaydedildi.';}
 else{
 const user=await (mode==='register'?api.register:api.login)(email,pw);
 if(!user){authMode='login';authMessage='Kaydı tamamlamak için e-posta kutundaki doğrulama bağlantısını bu tarayıcıda aç.';}
 else{try{await openAccount(user);go(user.recovery?'hesap':'bugun');}catch(e){identity=user;accountEpoch++;accountLoadFailure=true;state=fallbackState();profile={};authMessage=e.message;}}
 }
 }catch(e){authMessage=e.message||'Hesap işlemi tamamlanamadı.';}
 finally{authBusy=false;render();}
}
async function saveSettings(f){
 const d=new FormData(f),base=d.get('baselineCorrect'),total=d.get('baselineTotal'),date=d.get('startDate'),exam=d.get('examDate');
 if((base==='')!==(total==='')||(base!==''&&Number(base)>Number(total))){toast('Başlangıç sonucu için doğru ve toplam sayısını birlikte gir. Doğru sayısı toplamı aşamaz.');return;}
 if(exam&&exam<date){toast('Sınav tarihi, plan başlangıcından önce olamaz.');return;}
 const previousCorrect=profile.baselineCorrect??null, previousTotal=profile.baselineTotal??null;
 const newCorrect=base===''?null:Number(base),newTotal=total===''?null:Number(total);
 if((previousCorrect!==newCorrect||previousTotal!==newTotal)&&profile.baselineByType){
  const fields=['baselineDate','baselineScore','baselineCorrect','baselineWrong','baselineBlank','baselineTotal','baselineByType','baselineMapping','baselineBreakdown'];
  profile.previousBaseline=Object.fromEntries(fields.filter(k=>profile[k]!=null).map(k=>[k,profile[k]]));
  for(const key of fields)delete profile[key];
  delete state.config.baselineByType;
 }
 profile={...profile,startDate:date,examDate:exam,dailyMinutes:Number(d.get('dailyMinutes')),displayName:String(d.get('displayName')).trim(),baselineCorrect:base===''?null:Number(base),baselineTotal:total===''?null:Number(total),target:Number(d.get('target')),timelineDays:90};
 const exp=String(d.get('examExperience')||'').trim();if(exp||typeof profile.examExperience!=='object')profile.examExperience=exp;
 state={...state,config:{...state.config,startDate:date,examDate:exam,target:Number(d.get('target')),dailyMinutes:Number(d.get('dailyMinutes'))}};
 dayPicked=0;phasePicked=-1;await scheduleSave('account');if(!cloudBlocked)toast('Çalışma ayarların kaydedildi.');render();
}
async function clicked(e){
 const b=e.target.closest('[data-action]');if(!b||b.disabled||!ready)return;
 const act=b.dataset.action,r=state.run,q=r&&questionMap.get(r.ids[r.index]),a=r&&answerFor(r,q.id);
 switch(act){
 case 'menu':modal('Menü',navContent());return;
 case 'dismiss':closeModal();return;
 case 'due-questions':origin=null;beginQuiz('review');return;
 case 'quick-start':
  if(r){if(r.paused){r.paused=false;scheduleSave();}go('pratik');}
  else{origin=null;beginQuiz('adaptive',{count:10});}return;
 case 'phase':phasePicked=Number(b.dataset.i);dayPicked=phasePicked*30+1;break;
 case 'pick-day':dayPicked=Number(b.dataset.day);break;
 case 'task':taskAction(Number(b.dataset.day),Number(b.dataset.index));return;
 case 'start-plan-exam':{const d=Number(b.dataset.day),t=tasksOf(d).tasks[Number(b.dataset.index)];closeModal();origin={day:d,taskId:t.id,kind:t.kind};beginQuiz('simulation',{form:t.form});return;}
 case 'mode':quizSetup=b.dataset.mode;break;
 case 'last-result':resultsOpen=true;break;
 case 'result-filter':quizSummaryTab=b.dataset.k;break;
 case 'new-session':resultsOpen=false;origin=null;break;
 case 'choice':if(!a||a.submitted)return;a.choice=Number(b.dataset.choice);scheduleSave();break;
 case 'hint':if(!a||a.submitted||r.mode==='simulation')return;a.hinted=true;scheduleSave();break;
 case 'confidence':if(!a||a.submitted)return;a.confidence=Number(b.dataset.n);scheduleSave();break;
 case 'flag':if(!a)return;a.flag=!a.flag;scheduleSave();break;
 case 'check-answer':if(!a||a.submitted||a.choice==null)return;captureTime();a.submitted=true;record(q,a,r);scheduleSave();break;
 case 'next':jumpTo(r.index+1);return;
 case 'prev':jumpTo(r.index-1);return;
 case 'jump':jumpTo(Number(b.dataset.i));return;
 case 'pause-run':captureTime();r.paused=true;scheduleSave();break;
 case 'resume-run':r.paused=false;scheduleSave();break;
 case 'finish-prompt':{const done=r.ids.filter(id=>r.mode==='simulation'?r.answers[id]?.choice!=null:r.answers[id]?.submitted).length;
 modal('Oturumu bitir',`<p>${r.ids.length} sorudan ${done} tanesini yanıtladın. Oturumu bitirdiğinde yanıtlarını ve açıklamaları inceleyebilirsin.</p><div class="actions">${button('Çalışmaya dön','dismiss','btn subtle')}${button('Bitir ve sonuçları gör','finish','btn primary','check')}</div>`);return;}
 case 'finish':finishRun();return;
 case 'direction':direction=direction==='en-tr'?'tr-en':'en-tr';revealed=false;wordDraft='';break;
 case 'word-filter':gradedWords=new Set();origin=null;wordFilter=b.dataset.k;wordId='';revealed=wordDone=false;wordDraft='';reviewNumber=0;break;
 case 'pick-word':wordId=b.dataset.id;revealed=wordDone=false;wordDraft='';break;
 case 'word-continue':wordDone=false;gradedWords=new Set();reviewNumber=0;wordId='';break;
 case 'word-audio':playWord(b.dataset.id,b.dataset.kind);return;
 case 'reveal':revealed=true;break;
 case 'grade':{
  if(!revealed||!wordId)return;state=engine.recordReview(state,wordId,Number(b.dataset.i),{});gradedWords.add(wordId);reviewNumber=gradedWords.size;
  const current=origin?.kind==='review'?origin:null,goal=current?.count||Math.max(1,tasksOf(currentDay()).tasks.find(t=>t.kind==='review')?.count||5);
  if(current)state.dailyVocabs={...state.dailyVocabs,[current.day]:[...gradedWords]};
  if(reviewNumber>=goal&&(!current||current.wordIds.every(id=>gradedWords.has(id)))){
   if(current)creditOrigin(current);
   else if((tasksOf(currentDay()).wordIds||[]).every(id=>gradedWords.has(id)))completeActivity('vocab');
   wordDone=true;origin=null;
  }
  wordId='';wordDraft='';revealed=false;scheduleSave();break;
 }
 case 'pick-lesson':lessonPicked=b.dataset.id;break;
 case 'lesson-list':lessonPicked='';origin=null;break;
 case 'lesson-done':state.lessonsRead=[...new Set([...(state.lessonsRead||[]),lessonPicked])];if(origin?.kind==='lesson'&&origin.type===lessonPicked){creditOrigin(origin);origin=null;}else if(tasksOf(currentDay()).type===lessonPicked){completeActivity('lesson');}scheduleSave();toast('Ders tamamlandı.');break;
 case 'lesson-quiz':origin=null;beginQuiz('adaptive',{type:lessonPicked,count:5});return;
 case 'analysis-tab':analyticsTab=b.dataset.k;historyLimit=40;break;
 case 'more-history':historyLimit+=40;break;
 case 'export':exportBackup();return;
 case 'import':$('backup-input').click();return;
 case 'confirm-import':if(pendingImport){profile=pendingImport.profile;state=normalizeState(pendingImport.progress,profile);pendingImport=null;resetView();closeModal();await scheduleSave('account');if(!cloudBlocked)toast('Çalışma yedeği geri yüklendi.');}break;
 case 'auth-mode':authMode=b.dataset.mode;authMessage='';break;
 case 'logout':await signOut();return;
 case 'force-logout':closeModal();await signOut(true);return;
 case 'guest-reload-prompt':modal('Cihaz kaydını yeniden aç',`<p>Diğer sekmedeki kayıt bu sekmenin yerini alır. Önce buradaki çalışmanı dışa aktarabilirsin.</p><div class="actions">${button('Yedeği indir','export','btn subtle','download')}${button('Cihaz kaydını aç','guest-reload','btn primary')}</div>`);return;
 case 'guest-reload':closeModal();resetView();storageProblem='';readGuest();break;
 case 'reload-prompt':modal('Hesap kaydını yükle',`<p>Sunucudaki kayıt bu sekmedeki ilerlemenin yerini alır. Mevcut çalışmanı saklamak için önce bir yedek indirebilirsin.</p><div class="actions">${button('Yedeği indir','export','btn subtle','download')}${button('Hesap kaydını yükle','reload-account','btn primary')}</div>`);return;
 case 'reload-account':await reloadAccount();return;
 case 'admin-reload':if(identity?.isAdmin){adminRows=null;adminDetail=null;await loadAdmin();}return;
 case 'admin-user':{if(!identity?.isAdmin)return;const epoch=accountEpoch;try{const info=await api.adminGet(b.dataset.id);if(epoch===accountEpoch)adminDetail=info;}catch(err){if(epoch===accountEpoch)adminError=err.message;}break;}
 default:return;
 }
 render();
}
document.addEventListener('click',e=>{if(e.target.closest('#dialog a[href^="#"]'))closeModal();clicked(e).catch(err=>{console.error(err);toast('İşlem tamamlanamadı. Yeniden deneyebilirsin.');});});
document.addEventListener('submit',e=>{
 const f=e.target;e.preventDefault();
 if(f.id==='quiz-config'){
 const d=new FormData(f);selectedType=d.get('type')||'';practiceCount=Number(d.get('count')||practiceCount);enduranceMinutes=Number(d.get('duration')||enduranceMinutes);examForm=d.get('form')||examForm;
 origin=null;beginQuiz(quizSetup,{type:selectedType,count:quizSetup==='endurance'?Math.ceil(enduranceMinutes/2.25):practiceCount,duration:enduranceMinutes,form:examForm});
 }else if(f.id==='auth-form')submitAuth(f);
 else if(f.id==='profile-form')saveSettings(f);
 else if(f.id==='reflection-form'){
 const d=Number(f.dataset.day),id=f.dataset.task,note=String(new FormData(f).get('note')||'').trim();if(!note){toast('Kaydetmek için bir çalışma notu yaz.');return;}
 state.notes={...state.notes,[`${d}:${id}`]:note};creditOrigin({day:d,taskId:id});closeModal();scheduleSave();render();toast('Çalışma notun kaydedildi.');
 }
});
document.addEventListener('input',e=>{if(e.target.id==='word-search'){wordSearch=e.target.value;$('word-list').innerHTML=wordRows();}else if(e.target.id==='word-draft')wordDraft=e.target.value;});
document.addEventListener('change',e=>{if(e.target.matches('[data-error-attempt]')){const code=e.target.value;if(code&&!Object.hasOwn(engine.ERROR_CODES,code))return;const id=e.target.dataset.errorAttempt;state.attempts=state.attempts.map(a=>a.id===id?{...a,reportedError:code||null}:a);scheduleSave();}else if(e.target.id==='backup-input'){readBackup(e.target.files[0]);e.target.value='';}});
window.addEventListener('hashchange',routeChange);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
window.addEventListener('storage',e=>{if(ready&&!identity&&e.key===storageKey&&e.newValue!==guestSnapshot){guestConflict=true;storageProblem='Bu cihazdaki kayıt başka bir sekmede değişti. Yedeğini indirip güncel cihaz kaydını açabilirsin.';render();}});
window.addEventListener('yds-account-changed',()=>{accountEpoch++;location.reload();});
window.addEventListener('yds-password-recovery',()=>{authMode='recovery';if(identity)identity.recovery=true;if(ready)go('hesap');});
document.addEventListener('visibilitychange',()=>{if(!ready||!state.run)return;if(document.hidden){captureTime();scheduleSave();}else startClock();});
window.addEventListener('pagehide',()=>{if(ready&&state.run){captureTime();if(!identity)scheduleSave();}});
setInterval(()=>{if(!ready||!state.run||accountLoadFailure)return;const r=state.run,v=clockValue();if(r.limitMinutes&&v<=0){finishRun(true);return;}const el=$('run-clock');if(el)el.textContent=timerText(v);},1000);
async function init(){
 try{
 const [assessment,enrichment,added,lessonData,vocabData]=await Promise.all([readJSON('../kaynak/assessment.json'),readJSON('../kaynak/enrichment_v2.json'),readJSON('./content/questions.json'),readJSON('./content/lessons.json'),readJSON('../kaynak/vocabulary.json')]);
 bank=engine.buildBank(assessment,added,enrichment);questionMap=new Map(bank.map(q=>[q.id,q]));lessons=lessonData.lessons||lessonData;vocabulary=vocabData;
 readGuest();
 try{const user=await api.getSession();if(user){try{await openAccount(user);}catch(err){identity=user;accountLoadFailure=true;profile={};state=fallbackState();authMessage=err.message;}}}
 catch(err){authMessage=err.message;}
 ready=true;routeChange();
 }catch(err){$('main').innerHTML=`<section class="panel"><h1>Çalışma alanı açılamadı</h1><p class="form-hint">İçerik dosyaları yüklenemedi. Bağlantını kontrol edip sayfayı yenileyebilirsin.</p><div class="actions"><a class="btn subtle" href="../kitap.html">Çalışma kitabını aç</a><button class="btn primary" id="retry-load">Yeniden dene</button></div></section>`;$('retry-load').onclick=()=>location.reload();console.error(err);}
}
init();
