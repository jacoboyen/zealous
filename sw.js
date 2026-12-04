// Offline support. Network first: with a connection the app always loads the latest files (and refreshes the
// cached copy); if the network fails or takes longer than TIMEOUT, the cached copy is used.
// When you add a file the app needs, add it to FILES. Bump VERSION to force a fresh cache.
'use strict';
const VERSION='2',CACHE='zealous-race-v'+VERSION,TIMEOUT=3000;
const FILES=['./','index.html','app.js','export.js','pwa.js','persist.js','help.js','manifest.webmanifest','fonts/fonts.css',
...[300,400,500,600,700,800].flatMap(w=>['fonts/barlow-'+w+'-latin.woff2','fonts/barlow-'+w+'-latin-ext.woff2']),
'icons/icon-192.png','icons/icon-512.png','icons/icon-maskable-512.png','icons/apple-touch-icon.png','icons/favicon-32.png',
...['open','add','start','results','print','fix','save','import','name','schedule','bibs','handover'].map(n=>'help/'+n+'.webp')];

self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('zealous-race-')&&k!=CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));

self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!='GET'||u.origin!=location.origin)return;
// One cache entry per file, whatever the query string; pages fall back to the app's start page.
const key=u.origin+u.pathname,nav=r.mode=='navigate';
const net=fetch(r.url,{cache:'no-cache',credentials:'same-origin'}).then(res=>{if(res.ok&&res.type=='basic'){const copy=res.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(key,copy)))}return res});
e.waitUntil(net.catch(()=>{}));
const cached=()=>caches.open(CACHE).then(c=>c.match(key).then(m=>m||(nav?c.match(new URL('./',location).href):undefined)));
e.respondWith(Promise.race([net,new Promise((_,no)=>setTimeout(()=>no(new Error('timeout')),TIMEOUT))])
 .then(res=>res.ok||!nav?res:cached().then(m=>m||res))
 .catch(()=>cached().then(m=>m||net)))});
