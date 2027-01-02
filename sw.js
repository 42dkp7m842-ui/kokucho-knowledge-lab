const CACHE='kokucho-lab-v2.9.1-exam-visual1';
const FILES=["./daily-steps.js?v=2",'return-nav.js','./','./index.html','./style.css?v=2.9.1','./exam.js?v=1','./app.js?v=2.9','./data.js','./icon.svg','./app-icon.png','./manifest.webmanifest'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(url=>new Request(url,{cache:"reload"})))));self.skipWaiting()});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("kokucho-lab-")&&k!==CACHE).map(k=>caches.delete(k)))));self.clients.claim()});
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const u=new URL(event.request.url);if(u.origin!==self.location.origin)return;
 event.respondWith(fetch(event.request).then(response=>{if(response.ok){const clone=response.clone();caches.open(CACHE).then(c=>c.put(event.request,clone)).catch(()=>{})}return response}).catch(()=>caches.match(event.request)));
});
