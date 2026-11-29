// Installable app and offline support: registers the service worker (sw.js), offers "Install app",
// shows when the app is offline, and reports whether the offline copy is ready.
'use strict';
const PWA={prompt:null,ready:false,sw:'serviceWorker' in navigator&&/^https?:$/.test(location.protocol)};
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function netBadge(){const el=$('#net');if(el)el.innerHTML=navigator.onLine?'':'<span class="netb" role="status">Offline · everything keeps working</span>'}
function refreshInstall(){const el=$('#pwa');if(el)el.outerHTML=installCard()}
async function checkReady(){if(!PWA.sw)return;try{const ks=await caches.keys();for(const k of ks)if(k.startsWith('zealous-race-')&&await (await caches.open(k)).match(new URL('app.js',location).href)){PWA.ready=true;break}}catch(e){}refreshInstall()}
function installCard(){const ok=PWA.ready?'<b>Ready to work offline.</b> ':'';let body,btn='';
if(!PWA.sw)body='Offline use and installing need the app to be opened from its website, not from a file on your computer.';
else if(standalone())body=ok+'Running as an installed app. It opens from its own icon and works without internet; with internet it loads the latest version.';
else if(PWA.prompt){body=ok+'Install the app so it opens from its own icon and works without internet. With internet it always loads the latest version.';btn='<button class="p" data-click="installApp">Install app</button>'}
else body=(PWA.ready?'<b>Ready to work offline</b> in this browser.':'Preparing the offline copy: this needs one visit with internet.')+' To install it with its own icon: in Chrome or Edge use the install icon in the address bar; in Safari choose File › Add to Dock.';
return `<div class="card noprint" id="pwa"><h3>Use without internet</h3><div class="mu">${body}</div>${btn?`<div class="row">${btn}</div>`:''}</div>`}
async function installApp(){const p=PWA.prompt;if(!p)return;PWA.prompt=null;p.prompt();try{const r=await p.userChoice;msg(r.outcome=='accepted'?'ok':'wa',r.outcome=='accepted'?'Installed. Open Zealous Race from its icon, with or without internet.':'Not installed. You can install it later from this page.')}catch(e){refreshInstall()}}
addEventListener('beforeinstallprompt',e=>{e.preventDefault();PWA.prompt=e;refreshInstall()});
addEventListener('appinstalled',()=>{PWA.prompt=null;refreshInstall()});
addEventListener('online',netBadge);addEventListener('offline',netBadge);
Object.assign(ACT.click,{installApp});
if(PWA.sw)navigator.serviceWorker.register('sw.js',{scope:'./'}).then(()=>navigator.serviceWorker.ready).then(checkReady).catch(()=>{});
netBadge();
