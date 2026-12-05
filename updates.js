/* Every deployed release is an atomic shell; APIs and personal data are never cached. */
(() => {
  if (!('serviceWorker' in navigator)) return;
  let registration, refreshing = false;
  const check = () => {if(registration && navigator.onLine) registration.update().catch(()=>{})};
  const apply = () => {
    if (!globalThis.DFTCanReload?.()) {setTimeout(apply,1000);return;}
    if (!refreshing) {refreshing = true; location.reload();}
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // The first installation already displays the current release.
    if (sessionStorage.getItem('dft:controlled')) apply();
    else sessionStorage.setItem('dft:controlled','1');
  });
  if (navigator.serviceWorker.controller) sessionStorage.setItem('dft:controlled','1');
  navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'}).then(r => {
    registration = r; check(); setInterval(check,60000);
    addEventListener('online',check);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
  }).catch(()=>{});
})();
