'use strict';
importScripts('./notice-data.js?v=26.25');
// Each monitor already has its own VAPID key. Separate registrations keep both
// subscriptions under the single Console origin and its notification permission.
const workerURL = new URL(self.location.href);
const hostId = workerURL.searchParams.get('host');
const hostName = workerURL.searchParams.get('name') || hostId;
const inbox = new URL('./?muc=notifications',workerURL);
if (hostId) inbox.searchParams.set('host',hostId);

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('push', event => {
  const data = (() => {try {return event.data.json() || {}} catch {return {}}})();
  const notice = data.notification || data;
  const id = data.history_id ?? data.serial;
  const detailed = data.job_id != null || !!data.finished_at || !!data.time;
  const info = detailed ? DFTNotice.describe(data) : notice;
  event.waitUntil((async () => {
    const save = hostId && detailed && data.overview===true
      ? DFTNotice.receipts(hostId,'save',data).catch(()=>{}) : Promise.resolve();
    await Promise.all([save,self.registration.showNotification((hostName || 'DFT Console') + ' · ' + (info.title || 'Thông báo tác vụ'), {
      body: String(info.body || ''), data:{overview:data.overview===true && !detailed,host:hostId}, lang: 'vi', icon: new URL('./icon-192.png?v=26.25', workerURL).href,
      tag: id == null ? undefined : 'dft-' + hostId + '-' + id
    })]);
    const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for (const win of windows) if (new URL(win.url).pathname.startsWith(inbox.pathname)) win.postMessage({type:'dft-notice',host:hostId});
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const current = windows.find(win => new URL(win.url).pathname.startsWith(inbox.pathname));
    const overview=event.notification.data?.overview===true;
    const host=hostId || event.notification.data?.host;
    const target=overview ? new URL('./',workerURL) : new URL(inbox);
    if (!overview && host) target.searchParams.set('host',host);
    if (!current) return self.clients.openWindow(target.href);
    await current.focus();
    current.postMessage({type:overview ? 'dft-overview' : 'dft-inbox',host});
  })());
});
