// Race file autosave and browser backups.
// - The race file is a JSON file the user picks. Writing to it uses the File System Access API (Chrome/Edge on desktop).
// - Every change ends in draw(), which calls afterDraw(). If the event data changed, it is written to the race file
//   shortly after and also copied to browser backups (IndexedDB), so nothing depends on remembering to save.
// - Browsers without that API (Safari, Firefox) use manual mode: the user downloads copies of the race file and opens
//   them again with a normal file chooser. The app counts changes since the last download, reminds at natural moments
//   and warns before leaving; browser backups keep running in every browser.
// - Files are untrusted input: they are parsed with JSON.parse and every field is checked and normalised before use.
'use strict';
const FS=!!(window.showSaveFilePicker&&window.showOpenFilePicker&&window.isSecureContext);
const KEYS=['eid','name','type','all','allSlots','off','seeded','xcats','id','pool','inv','hist','sec','dates','exp','cuBy','rsBy'];
const FILE_TYPES=[{description:'Zealous race file',accept:{'application/json':['.json']}}];
const SNAP_EVERY=5*60*1000,SNAP_KEEP=20,EVENTS_KEEP=10,SAVE_DELAY=250,BACKUP_DELAY=800;
// h: file handle being saved to · last: event data last seen (JSON) · state: none|saving|saved|error|perm
const F={h:null,name:'',last:null,state:'none',at:0,err:'',timer:0,pending:0,recent:null,bt:0,snapAt:0,backups:[],idb:true};
// Manual mode: changes since the last download or open, when that was, the file it came from, a pending reminder.
const MS={changes:0,at:0,first:0,name:'',restored:false,nudge:''};
const WARN_CHANGES=25,WARN_MIN=15;
const hasEvent=()=>!!(S.type||S.all.length);
const newId=()=>(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2));
const dataStr=()=>JSON.stringify(Object.fromEntries(KEYS.map(k=>[k,S[k]===undefined?null:S[k]])));
const wrap=d=>JSON.stringify({app:'zealous-race',version:1,savedAt:new Date().toISOString(),data:JSON.parse(d)},null,1);
const evName=()=>S.name||(F.name?F.name.replace(/\.json$/i,''):'Cyclocross event');
const suggest=()=>(safeName(S.name)||'Cyclocross-race-'+new Date().toISOString().slice(0,10))+'.json';
const ago=t=>{const s=Math.round((Date.now()-t)/1000);return s<10?'just now':s<60?s+' s ago':s<3600?Math.round(s/60)+' min ago':new Date(t).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})};

// ---------- reading and checking a race file ----------
// Gravel support was removed: files from gravel events open as cyclocross. fromGravel lets the caller warn about bib conflicts.
let fromGravel=false;
function unpack(text){let o;fromGravel=false;try{o=JSON.parse(text)}catch(e){throw new Error('This file isn\'t valid JSON, so it can\'t be opened as a race file.')}
if(!o||typeof o!='object'||o.app!=='zealous-race'||!o.data||typeof o.data!='object')throw new Error('This isn\'t a Zealous race file.');
if(+o.version>1)throw new Error('This race file was made by a newer version of the app.');
const d=o.data;fromGravel=d.type==='Gravel';const A=Array.isArray,str=v=>v==null?'':String(v),int=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
if(!A(d.all)||!A(d.allSlots))throw new Error('This race file is missing its riders or schedule.');
const all=d.all.filter(r=>r&&typeof r=='object').map(r=>({id:+r.id,name:str(r.name).trim(),...(r.first!=null||r.last!=null?{first:str(r.first).trim(),last:str(r.last).trim()}:{}),cat:str(r.cat),day:str(r.day),team:str(r.team),lic:str(r.lic),ecn:str(r.ecn),ecp:str(r.ecp),pts:Number.isFinite(+r.pts)?+r.pts:0,reg:str(r.reg),dayof:r.dayof?1:0,bib:int(r.bib,0,9999)?r.bib:null,place:int(r.place,1,99999)?r.place:['DNF','DQ','DNS','DNP'].includes(r.place)?r.place:''}));
const allSlots=d.allSlots.filter(s=>s&&typeof s=='object').map(s=>({id:+s.id,time:/^([01]\d|2[0-3]):[0-5]\d$/.test(s.time)?s.time:'09:00',day:str(s.day),cats:A(s.cats)?s.cats.map(str):[]}));
const ids=[...all.map(r=>r.id),...allSlots.map(s=>s.id)];
if(ids.some(i=>!Number.isInteger(i)||i<0)||new Set(ids).size!=ids.length||all.some(r=>!r.name))throw new Error('This race file is damaged: some riders or time slots are missing an ID or name.');
const pool=A(d.pool)?[...new Set(d.pool.filter(n=>int(n,0,9999)))].sort((a,b)=>a-b):[];
return {eid:str(d.eid)||newId(),name:str(d.name).replace(/\s+/g,' ').trim().slice(0,80),type:d.type==='Gravel'||d.type==='Cyclocross'||all.length?'Cyclocross':null,all,allSlots,off:A(d.off)?d.off.map(str):[],seeded:A(d.seeded)?d.seeded.map(str):[],
xcats:A(d.xcats)?d.xcats.filter(x=>x&&typeof x=='object'&&str(x.cat).trim()).slice(0,500).map(x=>({cat:str(x.cat).slice(0,200),day:str(x.day).slice(0,200)})).filter((x,i,a)=>a.findIndex(y=>y.cat==x.cat)==i):[],
id:Math.max(Number.isInteger(d.id)?d.id:1,1+Math.max(0,...ids)),pool:pool.length?pool:null,inv:pool.length?str(d.inv):'',hist:A(d.hist)?d.hist.filter(i=>Number.isInteger(i)):[],sec:int(d.sec,3,3600)?d.sec:undefined,
cuBy:obj(d.cuBy,v=>v==='pts'||v==='cat'?v:undefined),rsBy:obj(d.rsBy,v=>v==='slot'||v==='cat'?v:undefined),
dates:obj(d.dates,v=>/^\d{4}-\d{2}-\d{2}$/.test(v)?v:undefined),
exp:d.exp&&typeof d.exp=='object'?{disc:d.exp.disc==null?null:lim(d.exp.disc),cats:obj(d.exp.cats,v=>v&&typeof v=='object'?obj(v,x=>x==null?undefined:lim(x),['cat','gender','cls','age']):undefined)}:null}}
// Plain object from untrusted input: string keys (optionally an allow-list), values mapped by f (undefined drops the key).
// Object.fromEntries defines own properties, so a key such as "__proto__" can't change the prototype.
function obj(o,f,allow){if(!o||typeof o!='object'||Array.isArray(o))return {};return Object.fromEntries(Object.entries(o).filter(([k])=>!allow||allow.includes(k)).map(([k,v])=>[String(k).slice(0,200),f(v)]).filter(([,v])=>v!==undefined))}
const lim=v=>String(v).slice(0,60);
// Riders who share the last two digits of their bib with another rider on the same day (allowed in gravel, not in cyclocross).
function endingClashes(){const g={};S.all.forEach(r=>{if(r.bib==null)return;const add=k=>(g[k]=g[k]||new Set()).add(pd(r));add('n|'+(r.day||'')+'|'+r.bib);S.allSlots.filter(s=>s.cats.includes(r.cat)).forEach(s=>add('e|'+s.id+'|'+em(r.bib)))});
const bad=new Set();Object.values(g).filter(s=>s.size>1).forEach(s=>s.forEach(x=>bad.add(x)));return bad.size}
const gravelNote=()=>{if(!fromGravel)return '';const n=endingClashes();return ' This was a gravel event; it now uses cyclocross rules.'+(n?' '+n+' riders have bibs that break the cyclocross rules (a number used twice in a day, or the same last two digits in a time slot): check the Bibs tab.':'')};
function apply(d){Object.assign(S,d);Object.assign(S,{slot:null,cat:null,edit:null,eerr:null,pick:null,pend:null,nameAsk:null,add:false,rq:'',te:null,terr:null,xp:false});F.last=dataStr()}
function reset(){apply({eid:null,name:'',type:null,all:[],allSlots:[],off:[],seeded:[],xcats:[],id:1,pool:null,inv:'',hist:[],sec:undefined,dates:{},exp:null,cuBy:{},rsBy:{}});S.tab='Open/Import/Setup'}

// ---------- the race file ----------
function afterDraw(){if(!hasEvent()&&!F.h){paint();return}const d=dataStr();if(d!==F.last){F.last=d;if(!FS){if(!MS.changes)MS.first=Date.now();MS.changes++}if(F.h&&F.state!='perm'){clearTimeout(F.timer);F.timer=setTimeout(()=>{F.timer=0;write()},SAVE_DELAY)}queueBackup()}paint()}
// Writes run one after another. Each captures its file and data when queued, so switching events can't mix them up.
let chain=Promise.resolve();
function writeTo(h,d){const p=chain.then(async()=>{const w=await h.createWritable();await w.write(wrap(d));await w.close()});chain=p.catch(()=>{});return p}
function write(){if(!F.h||F.last==null)return Promise.resolve();const h=F.h,d=F.last;F.state='saving';F.pending++;paint();
return writeTo(h,d).then(()=>{if(h===F.h&&d===F.last){F.state='saved';F.at=Date.now();F.err=''}},e=>{if(h===F.h){F.state=e&&(e.name=='NotAllowedError'||e.name=='SecurityError')?'perm':'error';F.err=e&&e.message||String(e)}}).finally(()=>{F.pending--;paint()})}
function flush(){if(F.timer){clearTimeout(F.timer);F.timer=0;write()}return chain}
async function attach(h,{writeNow}){F.h=h;F.name=h.name;F.err='';F.state='saved';F.at=Date.now();F.recent=null;if(writeNow)await write();paint();try{await idbPut('kv','recent',h);await idbPut('kv','recentName',h.name)}catch(e){}}
// Synchronous so a file picker can still open in the same click. A pending save still finishes to the old file.
function detach(){flush();F.h=null;F.name='';F.state='none';F.err='';paint()}
async function canWrite(h,ask){try{if(await h.queryPermission({mode:'readwrite'})=='granted')return true;return ask&&await h.requestPermission({mode:'readwrite'})=='granted'}catch(e){return false}}
// Called straight from a click so the browser allows the file picker.
async function saveAs(name){if(!FS)return msg('er','Saving a race file needs Chrome or Edge on a computer.');let h;
try{h=await showSaveFilePicker({suggestedName:name||suggest(),types:FILE_TYPES})}catch(e){if(e&&(e.name=='AbortError'||e.name=='SecurityError')){paint();return}return msg('er','Couldn\'t create the race file: '+(e&&e.message||e))}
detach();F.last=dataStr();await attach(h,{writeNow:true})}
async function openFile(){if(!FS)return msg('er','Opening a race file needs Chrome or Edge on a computer.');
if(hasEvent()&&!F.h&&!confirm('Open another race file? The current event isn\'t saved to a file. A browser backup of it is kept.'))return;let h;
try{[h]=await showOpenFilePicker({types:FILE_TYPES,multiple:false})}catch(e){if(e&&e.name=='AbortError')return;if(e&&e.name=='SecurityError')return msg('er','Click "Open race file…" again to choose the file.');return msg('er','Couldn\'t open the file: '+(e&&e.message||e))}
await loadFrom(h,false)}
async function loadFrom(h,ask){let d;try{if(ask&&!await canWrite(h,true)){paint();return msg('er','The browser didn\'t allow access to '+h.name+'.')}d=unpack(await (await h.getFile()).text())}
catch(e){paint();return msg('er',(e&&e.name=='NotFoundError'?h.name+' was moved or deleted.':e&&e.message||String(e)))}
detach();apply(d);S.tab='Open/Import/Setup';await attach(h,{writeNow:false});
if(!await canWrite(h,true))F.state='perm';
msg('ok','Opened '+h.name+': '+S.all.length+' entries.'+gravelNote()+(F.state=='perm'?' Click "Allow saving" so changes are saved to this file.':' Changes save to this file automatically.'))}
async function allowSave(){if(!F.h)return;if(await canWrite(F.h,true)){F.state='saved';await write();msg('ok','Saving to '+F.name+' again.')}else msg('er','The browser didn\'t allow saving to '+F.name+'.')}
// The handle itself is only read from IndexedDB when the user asks to reopen it (Chromium can crash reading file handles back
// in incognito windows, so the page never does it on load). Startup only reads the file name.
async function reopen(){let h=null;try{h=await idbGet('kv','recent')}catch(e){}if(!h)return msg('er','The last race file can\'t be reopened. Use "Open race file…" instead.');await loadFrom(h,true)}
async function closeEvent(){if(!confirm('Close this event? '+(F.h?'Everything is saved in '+F.name+'.':!FS&&!MS.changes&&MS.at?'All changes are in your downloaded race file.':!FS?unsavedNote():'It isn\'t saved to a file, but a browser backup is kept.')))return;detach();reset();manualReset();msg('ok','Event closed.')}

// ---------- manual mode (no File System Access API) ----------
const manualReset=(name)=>{MS.changes=0;MS.at=0;MS.first=0;MS.name=name||'';MS.restored=false;MS.nudge=''};
const unsavedNote=()=>(MS.changes?MS.changes+' change'+(MS.changes==1?'':'s')+' haven\'t been downloaded':'This event hasn\'t been downloaded')+'. A browser backup is kept.';
// Timestamped names (Pella-CX-2026_11-21_1432.json) so the newest copy is obvious. A previous stamp is replaced, not stacked.
function stampName(){const base=(safeName(S.name)||MS.name||evName()).replace(/\.json$/i,'').replace(/_\d{2}-\d{2}_\d{4}$/,'').replace(/[\\/:*?"<>|]+/g,'-').trim()||'race',d=new Date(),p=n=>String(n).padStart(2,'0');
return base+'_'+p(d.getMonth()+1)+'-'+p(d.getDate())+'_'+p(d.getHours())+p(d.getMinutes())+'.json'}
function downloadRace(){if(!hasEvent())return;const name=stampName(),url=URL.createObjectURL(new Blob([wrap(dataStr())],{type:'application/json'})),a=document.createElement('a');
a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
if(!MS.name)MS.name=name;MS.changes=0;MS.first=0;MS.at=Date.now();MS.restored=false;MS.nudge='';keepStorage();paint();
msg('ok','Downloaded '+name+'. Keep it somewhere safe: open it with "Open race file…" to carry on later.')}
// Opening in manual mode uses an ordinary file chooser (works in every browser).
function openManual(){const i=$('#ojs');if(i){i.value='';i.click()}}
function openPicked(el){const f=el.files&&el.files[0];if(!f)return;const rd=new FileReader();
rd.onload=()=>{let d;try{d=unpack(String(rd.result))}catch(e){return msg('er',e.message)}
if(hasEvent()&&(MS.changes||!MS.at)&&!confirm('Open '+f.name+'? '+unsavedNote()))return;
detach();apply(d);S.tab='Open/Import/Setup';manualReset(f.name);MS.at=Date.now();keepStorage();queueBackupNow();
msg('ok','Opened '+f.name+': '+S.all.length+' entries.'+gravelNote()+' Use "Download race file" to save your changes.')};
rd.onerror=()=>msg('er','Couldn\'t read '+f.name+'.');rd.readAsText(f)}
function queueBackupNow(){F.last=dataStr();queueBackup()}
// Reminder banner after a race is finished or results are exported, only when there's something to download.
const nudge=why=>{if(!FS&&hasEvent()&&MS.changes){MS.nudge=why;paint()}};
// Ask the browser not to clear stored data on its own (Safari can remove it after about 7 days without a visit).
let askedKeep=false;
function keepStorage(){if(askedKeep||!navigator.storage||!navigator.storage.persist)return;askedKeep=true;
navigator.storage.persisted().then(p=>p||navigator.storage.persist()).then(p=>{F.kept=!!p;const el=$('#bk');if(el)el.outerHTML=backupsCard()}).catch(()=>{})}
function manualStatus(){const mins=MS.changes&&MS.first?(Date.now()-MS.first)/60000:0,when=MS.at?' ('+(MS.name&&MS.changes==0?'':'last download ')+ago(MS.at)+')':'';
const dl='<button class="p" data-click="downloadRace">Download race file</button>';
if(MS.nudge)return {cls:'wa',body:esc(MS.nudge)+' Download a copy of the race file now?'+dl+'<button data-click="notNow">Not now</button>'};
if(!MS.changes&&MS.at)return {cls:'ok',body:'All changes are in '+(MS.name?'<b>'+esc(MS.name)+'</b>':'your downloaded race file')+when+'.<button data-click="downloadRace">Download race file</button>'};
const n=MS.restored?'Restored from a browser backup and not downloaded yet':!MS.at?'Not downloaded yet: '+MS.changes+' change'+(MS.changes==1?'':'s'):MS.changes+' change'+(MS.changes==1?'':'s')+' since your last download'+when;
const red=MS.changes>=WARN_CHANGES||(MS.changes>0&&mins>=WARN_MIN);
return {cls:red?'er':'wa',body:n+'. This browser can\'t save automatically.'+dl}}

// ---------- status bar ----------
function paint(){const el=$('#sv');if(!el)return;let cls='',body='';
if(!FS&&hasEvent()){({cls,body}=manualStatus())}
else if(F.h){const n='<b>'+esc(F.name)+'</b>';
 if(F.state=='saving')body='Saving to '+n+'…';
 else if(F.state=='saved'){cls='ok';body='Saved to '+n+' · '+ago(F.at)}
 else if(F.state=='perm'){cls='wa';body='Saving to '+n+' is paused until the browser allows it.<button class="p" data-click="allowSave">Allow saving</button>'}
 else{cls='er';body='Couldn\'t save to '+n+': '+esc(F.err)+'<button class="p" data-click="retrySave">Retry</button><button data-click="saveAs">Save as…</button>'}}
else if(hasEvent()){cls='wa';body='Not saving to a file. Changes are only kept as a browser backup.<button class="p" data-click="saveAs">Save race file…</button>'}
el.className='noprint'+(body?' msg sv '+cls:'');el.innerHTML=body?'<span class="dot" aria-hidden="true"></span><span>'+body+'</span>':''}
setInterval(()=>{if(F.state=='saved'||(!FS&&hasEvent()))paint()},10000);
addEventListener('beforeunload',e=>{if(F.timer||F.pending||(F.h&&F.state!='saved')||(!FS&&hasEvent()&&(MS.changes||MS.restored))){e.preventDefault();e.returnValue=''}});

// ---------- browser backups (IndexedDB) ----------
let dbp=null;
const db=()=>dbp||(dbp=new Promise((res,rej)=>{const r=indexedDB.open('zealous-race',1);r.onupgradeneeded=()=>{r.result.createObjectStore('kv');r.result.createObjectStore('backups')};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}));
const tx=(st,mode,fn)=>db().then(d=>new Promise((res,rej)=>{const t=d.transaction(st,mode),q=fn(t.objectStore(st));t.oncomplete=()=>res(q&&q.result);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error)}));
const idbGet=(st,k)=>tx(st,'readonly',s=>s.get(k)),idbPut=(st,k,v)=>tx(st,'readwrite',s=>s.put(v,k)),idbDel=(st,k)=>tx(st,'readwrite',s=>s.delete(k));
const idbAll=st=>db().then(d=>new Promise((res,rej)=>{const t=d.transaction(st,'readonly'),s=t.objectStore(st),k=s.getAllKeys(),v=s.getAll();t.oncomplete=()=>res(k.result.map((key,i)=>({key,...v.result[i]})));t.onerror=()=>rej(t.error)}));
function queueBackup(){if(!F.idb||!hasEvent())return;clearTimeout(F.bt);F.bt=setTimeout(backup,BACKUP_DELAY)}
async function backup(){if(!hasEvent())return;if(!S.eid)S.eid=newId();const d=dataStr(),now=Date.now(),rec={eid:S.eid,name:evName(),at:now,riders:S.all.length,type:S.type,json:d};
try{await idbPut('backups','latest:'+S.eid,{...rec,kind:'latest'});if(now-F.snapAt>=SNAP_EVERY){F.snapAt=now;await idbPut('backups','snap:'+now,{...rec,kind:'snapshot'})}
const all=await idbAll('backups'),drop=[...all.filter(b=>b.kind=='snapshot').sort((a,b)=>b.at-a.at).slice(SNAP_KEEP),...all.filter(b=>b.kind=='latest').sort((a,b)=>b.at-a.at).slice(EVENTS_KEEP)];
for(const b of drop)await idbDel('backups',b.key)}catch(e){F.idb=false}
refreshBackups()}
async function refreshBackups(){try{F.backups=(await idbAll('backups')).sort((a,b)=>b.at-a.at)}catch(e){F.backups=[];F.idb=false}const el=$('#bk');if(el)el.outerHTML=backupsCard()}
async function restore(key){const b=F.backups.find(x=>x.key===key);if(!b)return;
if(hasEvent()&&!F.h&&(FS||MS.changes||!MS.at)&&!confirm('Restore this backup? '+(FS?'The current event isn\'t saved to a file. A browser backup of it is kept.':unsavedNote())))return;
let d;try{d=unpack(wrap(b.json))}catch(e){return msg('er','This backup can\'t be restored: '+e.message)}
detach();apply(d);if(!FS){manualReset(b.name);MS.restored=true;return msg('ok','Restored '+b.name+' from '+new Date(b.at).toLocaleString()+' ('+S.all.length+' entries). Use "Download race file" to keep a copy.')}
msg('ok','Restored '+b.name+' from '+new Date(b.at).toLocaleString()+' ('+S.all.length+' entries). Choose where to save it.');
saveAs(b.name.replace(/[\\/:*?"<>|]/g,'-')+'.json')}
async function clearBackups(){if(!confirm('Delete all browser backups on this computer? Race files you saved are not affected. While an event is open, new changes are backed up again.'))return;
try{await tx('backups','readwrite',s=>s.clear());F.snapAt=0;F.backups=[];await refreshBackups();msg('ok','Browser backups deleted.')}catch(e){msg('er','Couldn\'t delete browser backups: '+(e&&e.message||e))}}

// ---------- Open/Import/Setup page cards ----------
function openCard(){if(!FS)return `<div class="card noprint"><h3>Race file</h3><div class="mu">This browser can't save to a file automatically (that needs Chrome or Edge on a computer). Use <b>Download race file</b> to keep a copy whenever you've made changes, and <b>Open race file…</b> to load your latest copy. Browser backups below are kept automatically.</div><div class="row"><button class="p" data-click="openManual">Open race file…</button><input type="file" id="ojs" accept=".json,application/json" data-change="openPicked" hidden>${hasEvent()?'<button data-click="downloadRace">Download race file</button>':''}${S.type||S.all.length?'<button data-click="closeEvent">Close event</button>':''}</div></div>`;
return `<div class="card noprint"><h3>Open race file</h3><div class="mu">${FS?'A race file is a JSON file on your computer. Every change saves to it automatically.':'Opening and saving race files needs Chrome or Edge on a computer.'}</div>${FS?`<div class="row"><button class="p" data-click="openFile">Open race file…</button>${F.recent&&!F.h?`<button data-click="reopen">Reopen ${esc(F.recent.name)}</button>`:''}${hasEvent()&&!F.h?'<button data-click="saveAs">Save race file…</button>':''}${S.type||S.all.length?'<button data-click="closeEvent">Close event</button>':''}</div>`:`<div class="row">${S.type||S.all.length?'<button data-click="closeEvent">Close event</button>':''}</div>`}</div>`}
function backupsCard(){const b=F.backups,label=x=>x.kind=='latest'?'Latest':'Snapshot';
return `<div class="card noprint" id="bk"><h3>Browser backups</h3><div class="mu">${F.idb?'Copies kept in this browser in case a race file is lost or damaged: the latest version of each event, plus a snapshot every 5 minutes (last '+SNAP_KEEP+' kept). They include rider contact details, so delete them when you\'re done with an event.'+(F.kept?' This browser has agreed to keep them until you delete them.':!FS?' This browser may delete them on its own (Safari after about 7 days without a visit), so keep your downloaded copies.':''):'Browser backups aren\'t available in this browser window.'}</div>
${b.length?`<table style="margin-top:8px"><tr><th>Event</th><th>Saved</th><th>Entries</th><th>Kind</th><th></th></tr>${b.map(x=>`<tr><td>${esc(x.name)}${x.type?` <span class="mu">${esc(x.type)}</span>`:''}</td><td>${esc(new Date(x.at).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))}</td><td>${x.riders|0}</td><td class="mu">${label(x)}</td><td><button data-click="restore" data-k="${esc(x.key)}">Restore</button></td></tr>`).join('')}</table>`:F.idb?'<div class="mu" style="margin-top:8px">No backups yet.</div>':''}
${b.length?'<div class="row"><button data-click="clearBackups">Clear browser backups</button></div>':''}</div>`}

// ---------- wiring ----------
// Loading the sample starts a new event; importing a CSV adds to the open event. Either way, ask where to save if there's no file yet.
const _sample=ACT.click.sample,_imp=ACT.click.imp,_done=ACT.click.done,_xpGo=ACT.click.xpGo;
Object.assign(ACT.click,{
 sample:()=>{if(F.h&&!confirm('Load the sample data as a new event? '+F.name+' stays saved as it is.'))return;if(!FS&&hasEvent()&&(MS.changes||!MS.at)&&!confirm('Load the sample data as a new event? '+unsavedNote()))return;detach();manualReset();_sample();S.eid=newId();F.last=dataStr();keepStorage();if(FS)saveAs()},
 imp:el=>{if(pendMissing())return _imp(el);const fresh=!hasEvent(),pn=S.pendName||'';if(fresh)manualReset();_imp(el);if(!S.eid&&hasEvent()){S.eid=newId();F.last=dataStr()}if(hasEvent())keepStorage();if(fresh&&hasEvent()){S.nameAsk=safeName(pn.replace(/\.csv$/i,''))||'Cyclocross race';return draw()}if(FS&&!F.h&&S.all.length)saveAs()},
 done:()=>{_done();nudge('Results for this race are recorded.')},
 xpGo:()=>{const before=$('#m')&&S.xp;_xpGo();if(before&&!S.xp)nudge('Results exported.')},
 downloadRace,openManual,notNow:()=>{MS.nudge='';paint()},
 openFile:()=>FS?openFile():openManual(),reopen,closeEvent,allowSave,clearBackups,saveAs:()=>saveAs(),retrySave:()=>write(),restore:el=>restore(el.dataset.k)});
(async()=>{draw();if(F.idb){try{const n=await idbGet('kv','recentName');if(n&&FS&&!F.h&&!hasEvent())F.recent={name:String(n)}}catch(e){F.idb=false}await refreshBackups()}if(S.tab=='Open/Import/Setup'&&!hasEvent())draw()})();
Object.assign(ACT.change,{openPicked});
