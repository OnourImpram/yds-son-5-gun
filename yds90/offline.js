const inBrowser = typeof window !== 'undefined' && typeof navigator !== 'undefined';
let registration = null, reloading = false, requestedUpdate = false;
let state = {
  supported:inBrowser && 'serviceWorker' in navigator && window.isSecureContext,
  ready:false, online:inBrowser ? navigator.onLine : true, updateAvailable:false, reason:''
};

export const getOfflineState = () => ({...state});
function change(patch) {
  state = {...state,...patch};
  window.dispatchEvent(new CustomEvent('yds-offline-state',{detail:getOfflineState()}));
}
function watch(worker) {
  if (!worker) return;
  worker.addEventListener('statechange',() => {
    if (worker.state === 'installed') change({updateAvailable:Boolean(navigator.serviceWorker.controller && registration.waiting)});
    if (worker.state === 'activated') change({ready:true,reason:'',updateAvailable:false});
    if (worker.state === 'redundant' && !state.ready) change({reason:'Ders paketi indirilemedi; bağlantı varken yeniden açabilirsin.'});
  });
}

export async function requestOfflineUpdate() {
  if (!registration?.waiting) return false;
  requestedUpdate = true;
  registration.waiting.postMessage({type:'YDS_ACTIVATE_UPDATE'});
  return true;
}

async function checkReady() {
  const worker = registration?.active;
  if (!worker) return;
  const channel = new MessageChannel();
  const timer = setTimeout(() => {
    channel.port1.close();
    if (!state.ready) change({reason:'Çevrimdışı paket henüz doğrulanamadı.'});
  },12000);
  channel.port1.onmessage = event => {
    clearTimeout(timer); channel.port1.close();
    change({ready:event.data?.ready === true,reason:event.data?.ready ? '' : 'Ders paketini yeniden indirmek için bağlantı gerekiyor.'});
  };
  worker.postMessage({type:'YDS_OFFLINE_STATUS'},[channel.port2]);
}

async function initialize() {
  window.addEventListener('online',() => { change({online:true}); checkReady(); });
  window.addEventListener('offline',() => change({online:false}));
  if (!state.supported) { change({reason:'Bu tarayıcıda çevrimdışı paket desteklenmiyor.'}); return; }
  navigator.serviceWorker.addEventListener('controllerchange',() => {
    change({ready:true,updateAvailable:false});
    if (requestedUpdate && !reloading) { reloading=true; window.location.reload(); }
  });
  navigator.serviceWorker.addEventListener('message',event => {
    if (event.data?.type === 'YDS_OFFLINE_READY') change({ready:true,reason:''});
    if (event.data?.type === 'YDS_OFFLINE_FAILED') {
      console.warn('YDS çevrimdışı paket:',event.data.detail);
      if (!state.ready) change({reason:'Ders paketi tamamlanamadı. Bağlantını kontrol edip sayfayı yeniden açabilirsin.'});
    }
  });
  try {
    registration = await navigator.serviceWorker.register(new URL('./sw.js',import.meta.url), {
      scope:new URL('./',import.meta.url).pathname, type:'module', updateViaCache:'none'
    });
    change({updateAvailable:Boolean(registration.waiting)});
    checkReady();
    watch(registration.installing);
    registration.addEventListener('updatefound',() => watch(registration.installing));
    registration.update().catch(() => {});
  } catch (error) {
    console.warn('YDS çevrimdışı paket kaydı tamamlanamadı:',error?.name,error?.message);
    change({reason:'Çevrimdışı paket hazırlanamadı; çevrimiçi çalışma kullanılabilir.'});
  }
}
if (inBrowser) initialize();
