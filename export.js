// Results export for USA Cycling (CSV), race dates, and the export review window.
// Format follows the USA Cycling results template: one row per rider per race, race columns repeated on every row.
'use strict';
const XP_HEAD=['Race Date','Race discipline','Race Category','Race Gender','Race Class','Race Age Group','Rider License','Rider First Name','Rider Last Name','Rider Place'];
const XP_CODE={DNS:9996,DQ:9997,DNP:9998,DNF:9999};
const XP_FIELDS=[['cat','Category'],['gender','Gender'],['cls','Class'],['age','Age group']];
const XP_LISTS={disc:['CX','RR','CRIT','TT','XC','STXC','XCM','STR','DH','DS','CCR','Circuit Race'],cat:['Cat 1','Cat 1/2','Cat 1/2/3','Cat 2/3','Cat 3','Cat 3/4','Cat 4','Cat 4/5','Cat 5','Open'],gender:['Men','Women','Mixed'],cls:['Master','Junior','Senior','Single Speed','Collegiate','A','B'],age:['U15','U17','U19','35+','40+','45+','50+','55+','60+','65+','35-44','45-54','55-64']};

// Set a property on an object whose keys come from imported data, without ever touching the prototype.
const own=(o,k,v)=>Object.defineProperty(o,k,{value:v,enumerable:true,writable:true,configurable:true});
const has=(o,k)=>o!=null&&Object.prototype.hasOwnProperty.call(o,k);
const saved=()=>{if(typeof afterDraw=='function')afterDraw()};

// ---------- race dates (asked at import; editable in Race setup and the export window) ----------
const raceDays=()=>dayList().length?dayList():[''];
const dateOf=d=>has(S.dates,d||'')?S.dates[d||'']:'';
const dateInputs=days=>days.map(d=>`<label class="fl" style="margin-top:0">${d?esc(d):'Event date'}<input type="date" value="${esc(dateOf(d))}" data-change="setDate" data-d="${esc(d)}" aria-label="Date for ${d?esc(d):'the event'}"></label>`).join('');
function setDate(el){if(!S.dates||typeof S.dates!='object')S.dates={};const d=el.dataset.d||'';if(el.value)own(S.dates,d,el.value);else delete S.dates[d];saved();xpCheck()}

// ---------- guessing USA Cycling fields from a category name ----------
function guess(name){const n=' '+String(name).split(' · ')[0].toLowerCase().replace(/[()]/g,' ')+' ',g={cat:'',gender:'',cls:'',age:''};
if(/\b(women|woman|female|ladies|girls?)\b/.test(n))g.gender='Women';else if(/\b(men|man|male|boys?)\b/.test(n))g.gender='Men';else if(/\b(mixed|co-?ed)\b/.test(n))g.gender='Mixed';
const c=n.match(/\b(?:cat(?:egory)?\.?|c)\s*([1-5](?:\s*[\/&,-]\s*[1-5])*)\b/);if(c)g.cat='Cat '+c[1].replace(/\s*[&,-]\s*|\s*\/\s*/g,'/');else if(/\bopen\b/.test(n))g.cat='Open';
if(/\bmasters?\b/.test(n))g.cls='Master';else if(/\bjuniors?\b/.test(n))g.cls='Junior';else if(/\bsingle\s*speed|\bss\b/.test(n))g.cls='Single Speed';else if(/\bcollegiate\b/.test(n))g.cls='Collegiate';else if(/\bseniors?\b/.test(n))g.cls='Senior';
const a=n.match(/\b(\d{2})\s*-\s*(\d{2})\b/)||null,p=n.match(/\b(\d{2})\s*\+/),u=n.match(/\bu\s?(\d{2})\b/);
if(a)g.age=a[1]+'-'+a[2];else if(p)g.age=p[1]+'+';else if(u)g.age='U'+u[1];return g}
const xpSettings=()=>{if(!S.exp||typeof S.exp!='object')S.exp={disc:null,cats:{}};if(!S.exp.cats||typeof S.exp.cats!='object')S.exp.cats={};return S.exp};
const xpDisc=()=>S.exp&&S.exp.disc!=null?S.exp.disc:'CX';
function xpGet(c){const e=S.exp&&has(S.exp.cats,c)?S.exp.cats[c]:{},g=guess(c),o={};XP_FIELDS.forEach(([f])=>o[f]=has(e,f)?e[f]:g[f]);return o}
function xpSet(el){const x=xpSettings(),c=el.dataset.c,f=el.dataset.f;if(!XP_FIELDS.some(([k])=>k==f))return;if(!has(x.cats,c))own(x.cats,c,{});own(x.cats[c],f,el.value.trim());saved()}
function xpSetDisc(el){xpSettings().disc=el.value.trim();saved();xpCheck()}

// ---------- what gets exported ----------
// Every scheduled race on every race day (the race-day filter doesn't apply), in schedule order.
function xpRaces(){const seen=new Set(),out=[];S.allSlots.forEach(s=>s.cats.forEach(c=>{if(seen.has(c))return;seen.add(c);const rs=S.all.filter(r=>r.cat==c);if(rs.length)out.push({c,day:rs[0].day||'',rs:rs.slice().sort((a,b)=>rk(a)-rk(b)||a.name.localeCompare(b.name))})}));return out}
const xpUnscheduled=()=>[...new Set(S.all.map(r=>r.cat))].filter(c=>!S.allSlots.some(s=>s.cats.includes(c)));
const xpMissingDays=races=>[...new Set(races.map(r=>r.day))].filter(d=>!dateOf(d));
const splitName=r=>{if(r.first!=null||r.last!=null)return [r.first||'',r.last||''];const n=r.name.trim().split(/\s+/);return n.length>1?[n[0],n.slice(1).join(' ')]:['',n[0]||'']};
const usDate=iso=>{const [y,m,d]=iso.split('-').map(Number);return m+'/'+d+'/'+y};
const placeOut=p=>typeof p=='number'?p:has(XP_CODE,p)?XP_CODE[p]:XP_CODE.DNS;
// CSV cell: quoted when needed. Text starting with = + - @ gets a leading apostrophe so spreadsheets don't run it as a formula.
const cell=v=>{let s=String(v==null?'':v).trim();if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
function xpCsv(races){const disc=xpDisc(),rows=[XP_HEAD];races.forEach(({c,day,rs})=>{const m=xpGet(c),dt=usDate(dateOf(day));
rs.forEach(r=>{const [first,last]=splitName(r);rows.push([dt,disc,m.cat,m.gender,m.cls,m.age,r.lic||'',first,last,placeOut(r.place)])})});
return rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'}

// ---------- export window ----------
function xpOpen(){if(!xpRaces().length)return msg('er','There are no scheduled races with riders to export.');S.xp=true;draw()}
function xpm(){const races=xpRaces(),days=[...new Set(races.map(r=>r.day))],noRes=races.reduce((n,r)=>n+r.rs.filter(x=>x.place==='').length,0),un=xpUnscheduled(),dl=(id,a)=>`<datalist id="xp-${id}">${a.map(v=>`<option value="${esc(v)}">`).join('')}</datalist>`;
return `<div class="mdl" role="dialog" aria-modal="true" aria-labelledby="xph"><div style="max-width:960px"><h3 id="xph">Export results for USA Cycling</h3><div class="mu">One CSV row per rider per race, for all ${races.length} scheduled race${races.length>1?'s':''} on every race day. Places: finishers by number, DNS = 9996, DQ = 9997, DNP = 9998, DNF = 9999.</div>
${Object.entries(XP_LISTS).map(([k,v])=>dl(k,v)).join('')}
<div class="row" style="align-items:flex-end"><label class="fl" style="margin-top:0">Race discipline<input id="xpdisc" list="xp-disc" value="${esc(xpDisc())}" data-change="xpSetDisc" style="width:150px"></label>${dateInputs(days)}</div>
<div id="xpwarn"></div>
<div style="overflow-x:auto;margin-top:10px"><table><tr><th>Race (in this app)</th>${XP_FIELDS.map(([,l])=>`<th>${l}</th>`).join('')}<th>Riders</th></tr>
${races.map(({c,rs})=>{const m=xpGet(c);return `<tr><td>${esc(c)}</td>${XP_FIELDS.map(([f,l])=>`<td><input list="xp-${f}" value="${esc(m[f])}" data-change="xpSet" data-c="${esc(c)}" data-f="${f}" aria-label="${l} for ${esc(c)}" style="width:${f=='cat'?110:96}px"></td>`).join('')}<td class="mu">${rs.length}${rs.some(x=>x.place==='')?` <span title="No result recorded">(${rs.filter(x=>x.place==='').length} no result)</span>`:''}</td></tr>`}).join('')}</table></div>
<div class="mu" style="margin-top:8px">Fields were filled in from each race name. Check them and correct any that are wrong: your changes are saved with the race file.${noRes?` <b>${noRes} rider${noRes>1?'s':''} without a result will be exported as DNS (9996).</b>`:''}${un.length?` Not exported (not on the schedule): ${esc(un.join(', '))}.`:''}</div>
<div class="row" style="margin-top:14px;justify-content:flex-end"><button data-click="xpClose">Cancel</button><button class="p" id="xpgo" data-click="xpGo">Download CSV</button></div></div></div>`}
function xpProblems(){const races=xpRaces(),p=[],miss=xpMissingDays(races);if(miss.length)p.push('Add the race date'+(miss.length>1?'s':'')+' for '+miss.map(d=>d||'the event').join(', ')+'.');if(!xpDisc())p.push('Enter the race discipline.');return p}
function xpCheck(){const w=$('#xpwarn'),b=$('#xpgo');if(!w||!b)return;const p=xpProblems();w.innerHTML=p.length?`<div class="msg wa" style="margin:10px 0 0">${esc(p.join(' '))}</div>`:'';b.disabled=p.length>0}
function xpGo(){const p=xpProblems();if(p.length){xpCheck();return}const races=xpRaces(),csv=xpCsv(races),n=races.reduce((a,r)=>a+r.rs.length,0);
const base=(safeName(S.name)||(typeof F!='undefined'&&F.name?F.name.replace(/\.json$/i,''):'cyclocross-'+(dateOf(races[0].day)||new Date().toISOString().slice(0,10)))).replace(/[\\/:*?"<>|]+/g,'-'),name=base+'-results.csv';
const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
S.xp=false;msg('ok','Exported '+n+' result'+(n==1?'':'s')+' from '+races.length+' race'+(races.length==1?'':'s')+' to '+name+'.')}

// ---------- bib labels (Bibs tab) ----------
// One row per rider per race day with a bib, for the race days in the filter. A rider in several races that day shares one
// bib, so their categories go in one cell, in schedule order. Sorted by bib number.
function labelsGo(){const multi=dayList().length>0,base=c=>String(c).split(' · ')[0],so=c=>{const i=S.slots.findIndex(s=>s.cats.includes(c));return i<0?1e9:i},g=new Map();
S.riders.filter(r=>r.bib!=null).forEach(r=>{const k=pd(r)+'|'+r.bib;if(!g.has(k))g.set(k,{r,cats:[]});g.get(k).cats.push(r.cat)});
const miss=uniq(S.riders.filter(r=>r.bib==null&&!S.riders.some(x=>pd(x)==pd(r)&&x.bib!=null)));
if(!g.size)return msg('er','No riders have bibs yet. Assign bibs first.');
const L=[...g.values()].map(({r,cats})=>{const [first,last]=splitName(r);return {bib:r.bib,first,last,day:r.day||'',cat:[...new Set(cats)].sort((a,b)=>so(a)-so(b)||a.localeCompare(b)).map(base).join(' & ')}}).sort((a,b)=>a.bib-b.bib||a.last.localeCompare(b.last)||a.first.localeCompare(b.first));
const rows=[['First Name','Last Name','Category','Bib',...(multi?['Race Day']:[])],...L.map(x=>[x.first,x.last,x.cat,x.bib,...(multi?[x.day]:[])])],csv=rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
const name=(safeName(S.name)||'cyclocross')+'-labels.csv',url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
msg(miss?'wa':'ok','Exported '+L.length+' label'+(L.length==1?'':'s')+' to '+name+'.'+(miss?' '+miss+' rider'+(miss==1?' has':'s have')+' no bib and '+(miss==1?'was':'were')+' left out: assign bibs and export again.':''))}

Object.assign(ACT.click,{labelsGo,xpOpen,xpGo,xpClose:()=>{S.xp=false;draw()}});
Object.assign(ACT.change,{setDate,xpSet,xpSetDisc});
// Run the problem check whenever the export window is on screen.
{const d0=draw;draw=function(){d0();if(S.xp)xpCheck()}}
