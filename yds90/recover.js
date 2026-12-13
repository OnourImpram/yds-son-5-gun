// Recover only this app's public worker. Never erase study data or auth storage.
const button=document.getElementById('recover-app');
const status=document.getElementById('recovery-status');
button.addEventListener('click',async()=>{
  button.disabled=true;
  status.textContent='Uygulama dosyaları yeniden açılıyor…';
  try {
    if ('serviceWorker' in navigator) {
      const scope=new URL('./',import.meta.url).href;
      const registration=await navigator.serviceWorker.getRegistration(scope);
      if (registration?.scope === scope) await registration.unregister();
    }
    window.location.replace(new URL('./index.html',import.meta.url).href);
  } catch {
    status.textContent='Bağlantını kontrol edip bu sayfayı yeniden aç. Kişisel çalışma kayıtların değiştirilmedi.';
    button.disabled=false;
  }
});
