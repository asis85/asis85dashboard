'use strict';
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const names=['Clock','Weather','Calendar','Now Playing','MyVoyageBoard','Home Energy','Photos','Birthdays & Holidays','Stocks','NFL','Services'];
const defaults={name:'',theme:'dark',format:'12',seconds:true,displayMode:false,fitScreen:false,zip:'Olympia',unit:'F',place:{name:'Olympia, Washington',lat:47.0379,lon:-122.9007},widgets:names,hidden:[],tileSizes:{},photoAlbum:'',photoInterval:'20',midnightAsAllDay:true,showUSHolidays:true,showBirthdayEvents:true,stockSymbols:'AAPL,MSFT,NVDA',nflTeam:'SEA',services:'Photos|https://photos.digitaloxide.online\nBooks|https://book.digitaloxide.online\nMealie|https://mealie.digitaloxide.online\nTasks|https://todo.digitaloxide.online\nDokploy|https://dokploy.digitaloxide.online\nVault|https://password.digitaloxide.online',events:[],voyageName:'',voyageDate:'',voyageShip:'',voyagePort:'',connect:'',energyCapacity:'5',energyPercent:'',energyLoad:'',energySolar:''};
let s;try{s={...defaults,...JSON.parse(localStorage.getItem('dxhome')||'{}')}}catch{s={...defaults}}
// Preserve existing widget ordering when new widgets are introduced.
s.widgets=[...(Array.isArray(s.widgets)?s.widgets:[]).filter(n=>names.includes(n)),...names.filter(n=>!Array.isArray(s.widgets)||!s.widgets.includes(n))];
let token='',weather=null,remote={},tab='General',seq=0;
let layoutEditing=false,layoutDrag=null,layoutResize=null;
let calendarStatus={configured:false,authenticated:false,available:{},connected:[]},calendarLists={},calendarEvents=[],calendarError='',calendarProviders={};
let calendarLastSuccessful=0,calendarStale=false;
try{
 const saved=JSON.parse(sessionStorage.getItem('dx-calendar-lastgood')||'null');
 if(saved&&Array.isArray(saved.events)&&Number.isFinite(saved.time)&&Date.now()-saved.time<48*3600000){
  calendarEvents=saved.events;
  calendarLastSuccessful=saved.time;
  calendarStale=true;
 }
}catch{}
let ecoStatus={connected:false,devices:[],fields:{}},ecoData=null,ecoError='';
let photoData=null,photoError='',photoIndex=0,photoBusy=false;
let marketData=null,marketError='',nflData=null,nflError='',nflTeams=[];
let nflLastUpdate=0,marketLastUpdate=0;
// Ship photos are hosted by MyVoyageBoard; no photo URL is stored in the voyage record.
const shipSlug=name=>String(name||'').trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,90);
function shipPhotos(name){
 const slug=shipSlug(name);
 if(!slug)return [];
 const candidates=[slug];
 if(slug.startsWith('norwegian-'))candidates.push(slug.slice(10));
 else candidates.push('norwegian-'+slug);
 return [...new Set(candidates)].map(x=>'https://myvoyageboard.com/ship-photo/'+encodeURIComponent(x)+'.png');
}
function shipPhotoHTML(name,preview=false){
 const urls=shipPhotos(name);
 if(!urls.length)return preview?'<p class="status" id="voyageShipHelp">Enter a ship name to preview its photo.</p>':'';
 return '<div class="ship-photo-wrap'+(preview?' ship-photo-preview':'')+'"><img class="ship-photo" data-ship-photo src="'+esc(urls[0])+'" alt="'+esc(name)+' ship" loading="lazy"><div class="ship-photo-fallback" hidden>🚢 Ship photo unavailable</div></div>';
}
// Try the alternate ship filename, then show a clean placeholder for missing photos.
document.addEventListener('error',event=>{
 const img=event.target;
 if(!(img instanceof HTMLImageElement)||!img.matches('[data-ship-photo]'))return;
 const name=img.getAttribute('alt').replace(/ ship$/,'');
 const urls=shipPhotos(name),next=(Number(img.dataset.photoTry)||0)+1;
 if(next<urls.length){img.dataset.photoTry=String(next);img.src=urls[next];return}
 img.hidden=true;
 const fallback=img.parentElement?.querySelector('.ship-photo-fallback');
 if(fallback)fallback.hidden=false;
},true);
const save=()=>{localStorage.setItem('dxhome',JSON.stringify(s));$('saved').textContent='Saved on this device'};
const safeURL=x=>{try{const u=new URL(x);return /^https?:$/.test(u.protocol)?u.href:''}catch{return ''}};
const tileWidths={small:4,medium:6,large:12};
const sizeLabels={small:'Small',medium:'Medium',large:'Wide'};
function tileSize(name){const chosen=s.tileSizes?.[name];return Object.hasOwn(tileWidths,chosen)?chosen:'medium'}
function applyTileSize(card,name){card.dataset.tileSize=tileSize(name);card.style.gridColumn='span '+tileWidths[tileSize(name)]}
function layoutControlsHTML(name){return '<div class="tile-editor"><span class="tile-drag" draggable="true" role="button" tabindex="0" aria-label="Drag '+esc(name)+' to reorder" title="Drag to move">⠿ Move</span><span class="tile-size-name">'+sizeLabels[tileSize(name)]+'</span><button class="tile-step" data-layout-shift="-1" aria-label="Move '+esc(name)+' up">↑</button><button class="tile-step" data-layout-shift="1" aria-label="Move '+esc(name)+' down">↓</button><button class="tile-resizer" data-tile-resize title="Drag to resize, or click to cycle sizes" aria-label="Resize '+esc(name)+': '+sizeLabels[tileSize(name)]+'. Drag or click to change">↘</button></div>'}
const widgetIcons={'Clock':'◷','Weather':'☁','Calendar':'▦','Now Playing':'♫','MyVoyageBoard':'⚓','Home Energy':'ϟ','Services':'▦','Photos':'▧','Birthdays & Holidays':'🎂','Stocks':'↗','NFL':'🏈'};
function render(){
 document.body.classList.toggle('light',s.theme==='light'||s.theme==='auto'&&matchMedia('(prefers-color-scheme: light)').matches);
 document.body.classList.toggle('display-only',Boolean(s.displayMode));
 document.body.classList.toggle('layout-editing',layoutEditing);
 const fitBtn=$('fitScreen');if(fitBtn){fitBtn.textContent=s.fitScreen?'⊟ Exit Fit Screen':'▣ Fit to Screen';fitBtn.setAttribute('aria-pressed',String(Boolean(s.fitScreen)))}
 const editBtn=$('editLayout');if(editBtn){editBtn.textContent=layoutEditing?'✓ Done editing':'▦ Edit Layout';editBtn.setAttribute('aria-pressed',String(layoutEditing))}
 const resetBtn=$('resetLayout');if(resetBtn)resetBtn.hidden=!layoutEditing;
 const grid=$('grid');
 const wanted=s.widgets.filter(n=>names.includes(n)&&!s.hidden.includes(n));
 const visible=new Set(wanted);
 for(const card of Array.from(grid.children)){
  if(!visible.has(card.dataset.widget))card.remove();
 }
 for(let position=0;position<wanted.length;position++){
  const name=wanted[position];
  let card=Array.from(grid.children).find(c=>c.dataset.widget===name);
  const content=widget(name);
  if(!card){
   card=document.createElement('section');
   card.className='card';
   card.dataset.widget=name;
   card.innerHTML='<h2><span class="widget-icon" aria-hidden="true">'+esc(widgetIcons[name]||'')+'</span>'+esc(name)+'</h2><div class="widget-content"></div>';
  }
  const contentNode=card.querySelector('.widget-content');
  // Preserve the active photo element during updates to unrelated widgets.
  // Image URL changes are applied only by updatePhotoSlide().
  const photoReady=name==='Photos'&&Boolean(photoData?.photos?.length);
  const photoMarkupChanged=name==='Photos'&&card.dataset.photoState!==(photoReady?'ready':s.photoAlbum?'empty':'unset');
  if(name!=='Photos'||!photoReady||photoMarkupChanged||!contentNode.hasChildNodes()){
   if(contentNode.innerHTML!==content)contentNode.innerHTML=content;
  }
  if(name==='Photos')card.dataset.photoState=photoReady?'ready':s.photoAlbum?'empty':'unset';
  applyTileSize(card,name);
  const editor=card.querySelector('.tile-editor');
  if(layoutEditing){
   if(!editor)card.insertAdjacentHTML('beforeend',layoutControlsHTML(name));
   else if(editor.dataset.renderSize!==tileSize(name))editor.outerHTML=layoutControlsHTML(name);
   const active=card.querySelector('.tile-editor');if(active)active.dataset.renderSize=tileSize(name);
  }else if(editor)editor.remove();
  if(grid.children[position]!==card)grid.insertBefore(card,grid.children[position]||null);
 }
 tick();
 updatePhotoSlide();
 scheduleGridLayout();
}
let gridFrame=0;
function measureGridRows(){
 const grid=$('grid');if(!grid)return;
 const styles=getComputedStyle(grid),row=parseFloat(styles.gridAutoRows)||8,gap=parseFloat(styles.rowGap)||18;
 for(const card of grid.querySelectorAll('.card')){
  // offsetHeight is the unscaled content height, even in Fit to Screen mode.
  // Never clear the spans first: that causes the other cards to jump.
  const height=card.offsetHeight;
  const span='span '+Math.max(1,Math.ceil((height+gap)/(row+gap)));
  if(card.style.gridRowEnd!==span)card.style.gridRowEnd=span;
 }
}
function fitDashboardToViewport(){
 const main=document.querySelector('main');
 if(!main)return;
 const enabled=Boolean(s.fitScreen)&&!layoutEditing;
 document.body.classList.toggle('fit-screen-active',enabled);
 if(!enabled){
  main.style.width='';main.style.maxWidth='';main.style.transform='';
  document.body.style.overflow='';
  return;
 }
 // The document stays intact; only the containing dashboard is scaled.
 // The unscaled width is expanded to use the whole display after scaling.
 const vw=document.documentElement.clientWidth||window.innerWidth;
 const vh=window.innerHeight;
 const fits=scale=>{
  main.style.width=(vw/scale)+'px';
  main.style.maxWidth='none';
  main.style.transform='scale('+scale+')';
  measureGridRows();
  return main.scrollHeight*scale<=vh-3;
 };
 let low=.12,high=1;
 if(fits(1)){low=1}else{
  for(let i=0;i<12;i++){
   const mid=(low+high)/2;
   if(fits(mid))low=mid;else high=mid;
  }
 }
 // Small buffer ensures round-off does not introduce a scrollbar.
 fits(Math.max(.10,low-.005));
}
function scheduleGridLayout(){
 if(gridFrame)cancelAnimationFrame(gridFrame);
 gridFrame=requestAnimationFrame(()=>{
  gridFrame=0;
  if(s.fitScreen&&!layoutEditing)fitDashboardToViewport();
  else{fitDashboardToViewport();measureGridRows()}
 });
}
window.addEventListener('resize',scheduleGridLayout,{passive:true});
document.addEventListener('load',e=>{if(e.target instanceof HTMLImageElement&&e.target.id!=='photoSlide'&&e.target.closest('#grid'))scheduleGridLayout()},true);
document.addEventListener('error',e=>{if(e.target instanceof HTMLImageElement&&e.target.id!=='photoSlide'&&e.target.closest('#grid'))scheduleGridLayout()},true);
function widget(n){
if(n==='Clock')return '<div class="big" id="time"></div><p id="date" class="muted"></p><p class="optional-nav"><a href="clock.html">Clock mode</a></p>';
if(n==='Weather')return weather?weatherHTML():'<p>Weather loading or unavailable</p><p class="optional-nav"><a href="weather.html">Full forecast and radar</a></p>';
if(n==='Calendar'){
 const today=localDayKey(new Date());
 const tomorrow=localDayKey(new Date(Date.now()+86400000));
 const events=upcomingCalendarEvents();
 const sections=[{key:today,label:'Today',items:events.filter(e=>eventDayKey(e)===today).slice(0,5)},
  {key:tomorrow,label:'Tomorrow',items:events.filter(e=>eventDayKey(e)===tomorrow).slice(0,5)},
  {key:'upcoming',label:'Upcoming',items:events.filter(e=>eventDayKey(e)>tomorrow).slice(0,5)}];
 const now=Date.now();
 const next=events.find(e=>!isDisplayAllDay(e)&&new Date(e.date).getTime()>now&&new Date(e.date).getTime()-now<=48*3600000);
 let result='';
 if(calendarStale&&calendarEvents.length)result+='<p class="calendar-sync-note">Showing last saved events · Calendar sync unavailable</p>';
 else if(!calendarStatus.authenticated)result+='<p class="calendar-sync-note">Calendar Connect is locked. Open Settings → Calendars to reconnect.</p>';
 else if(calendarError&&/sync|unavailable|failed|error/i.test(calendarError))result+='<p class="calendar-sync-note">'+esc(calendarError)+'</p>';
 result+=next?'<div class="next-event"><div><small>UP NEXT</small><strong>'+esc(next.title)+'</strong></div><span class="next-event-timer" data-next-event="'+esc(next.date)+'"></span></div>':'';
 for(const section of sections){
  result+='<div class="calendar-section"><h3>'+section.label+'</h3>';
  if(!section.items.length){
   if(!events.length&&section.key==='upcoming'&&calendarStatus.authenticated)result+='<p class="status">No upcoming entries received. See Settings → Calendars → Calendar diagnostics for imported and live event counts.</p>';
   else result+='<p class="status">No '+(section.key==='upcoming'?'more upcoming':'scheduled')+' events</p>';
  }
  else result+=section.items.map(e=>{
   const day=eventDayKey(e);
   const dateLabel=section.key==='upcoming'?shortDayLabel(day)+' · ':'';
   const time=isDisplayAllDay(e)?'All day':new Date(e.date).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
   return '<div class="calendar-event"><span class="calendar-event-time">'+esc(dateLabel+time)+'</span><span class="calendar-event-title">'+esc(e.title)+'</span></div>';
  }).join('');
  result+='</div>';
 }
 return result;
}
if(n==='Now Playing'){const m=remote.music;return m?.title?'<h3>'+esc(m.title)+'</h3><p>'+esc(m.artist)+'</p><small>'+esc(m.device||'')+' · '+esc(m.state||'')+'</small>':'<p>♫ No playback source connected.</p><p class="status">Apple Music / Apple TV require a compatible private connector.</p>'}
if(n==='MyVoyageBoard'){
 const v=remote.voyage||{name:s.voyageName,startDate:s.voyageDate,ship:s.voyageShip,port:s.voyagePort};
 return v.name?shipPhotoHTML(v.ship)+'<h3>'+esc(v.name)+'</h3><p class="accent">'+esc(v.ship)+'</p><small>'+esc(v.port)+'</small><div class="big" id="countdown" data-date="'+esc(v.startDate)+'"></div><small>'+(remote.voyage?'Connected feed':'Manual countdown')+'</small><p class="optional-nav"><a href="https://myvoyageboard.com" target="_blank" rel="noopener">Open MyVoyageBoard</a></p>':'<p>No voyage connected.</p><p class="status">Enter a manual countdown or configure your read-only voyage feed.</p>';
}
if(n==='Home Energy'){
 const mapped=ecoData?.readings||{};
 const hasEcoBattery=ecoStatus.connected&&Number.isFinite(mapped.percent);
 const e=hasEcoBattery?{percent:mapped.percent,load:Number.isFinite(mapped.load)?mapped.load:(Number.isFinite(mapped.output)?mapped.output:''),solar:Number.isFinite(mapped.solar)?mapped.solar:'',capacity:s.energyCapacity}:(remote.energy||{percent:s.energyPercent,load:s.energyLoad,solar:s.energySolar,capacity:s.energyCapacity});
 const net=Number(e.load)-Number(e.solar);
 let html='<div class="big">'+esc(e.percent===''?'—':e.percent+'%')+'</div><p>Home '+esc(e.load||'—')+' W · Solar '+esc(e.solar||'—')+' W</p><p>'+(net>0&&e.percent!==''&&Number(e.capacity)>0?'Estimated runtime: '+(Number(e.capacity)*1000*Number(e.percent)/100/net).toFixed(1)+' hours':'Runtime unavailable')+'</p><small>'+(hasEcoBattery?'EcoFlow readings · runtime estimate excludes losses':remote.energy?'Connected feed':'Manual estimate; excludes losses')+'</small>';
 if(ecoStatus.connected){
 const r=ecoData?.readings||{};
 const value=(k,unit)=>Number.isFinite(r[k])?esc(r[k])+' '+unit:'—';
 html+='<div class="entry"><div class="row"><strong>EcoFlow · '+esc(ecoData?.device||'Connected')+'</strong><small>'+(ecoData?.updatedAt?'Updated '+esc(new Date(ecoData.updatedAt).toLocaleTimeString()):'Not refreshed')+'</small></div><p>Battery '+value('percent','%')+' · Solar '+value('solar','W')+'</p><p>Output '+value('output','W')+' · Input '+value('input','W')+'</p><small>'+(ecoError?esc(ecoError):'EcoFlow Open API · read only')+'</small></div>';
 }else html+='<p class="status">Connect EcoFlow in Settings → Home Energy.</p>';
 return html;
}
if(n==='Photos'){
 if(!s.photoAlbum)return '<div class="photo-empty"><span>▧</span><p>Connect an iCloud Shared Album</p><small>Paste a public album link in Settings → Photos.</small></div>';
 if(photoData?.photos?.length)return '<div class="photo-stage"><img id="photoSlide" alt="iCloud shared album photo" loading="lazy"><div class="photo-shade"><span id="photoCaption"></span><small id="photoProgress"></small></div></div><p class="status">'+esc(photoData.name||'Shared Album')+'</p>';
 return '<div class="photo-empty"><span>▧</span><p>'+esc(photoError||'Loading iCloud photos…')+'</p></div>';
}
if(n==='Birthdays & Holidays')return birthdayHolidaysHTML();
if(n==='Stocks'){
 const quotes=marketData?.quotes||[];
 if(!quotes.length)return '<p class="status">'+esc(marketError||'Loading market quotes…')+'</p><p class="status">Choose up to eight ticker symbols in Settings → Stocks.</p>';
 return '<div class="stock-list">'+quotes.map(q=>{
  if(q.price==null)return '<div class="stock-line"><strong>'+esc(q.symbol)+'</strong><span class="status">'+esc(q.error||'Unavailable')+'</span></div>';
  const delta=q.previous?100*(q.price-q.previous)/q.previous:null;
  const trend=delta===null?'neutral':delta>=0?'up':'down';
  const digits=q.price>=100?2:3;
  return '<div class="stock-line"><div><strong>'+esc(q.symbol)+'</strong><small>'+esc(q.name||'')+'</small></div><div class="stock-price"><strong>'+esc(q.currency==='USD'?'$':'')+q.price.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:digits})+'</strong><small class="stock-'+trend+'">'+(delta===null?'—':(delta>=0?'+':'')+delta.toFixed(2)+'%')+'</small></div></div>';
 }).join('')+'</div><p class="status">'+esc(marketError||'Quotes may be delayed · Not for trading decisions')+'</p>';
}
if(n==='NFL'){
 if(!nflData)return '<p class="status">'+esc(nflError||'Loading NFL team…')+'</p><p class="status">Choose a team in Settings → NFL.</p>';
 const d=nflData,g=d.game;
 let out='<div class="nfl-heading">'+(d.logo?'<img src="'+esc(d.logo)+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'<span>🏈</span>')+
 '<div><strong>'+esc(d.teamName)+'</strong><small>'+esc(d.record||'Record unavailable')+(d.division?' · '+esc(d.division):'')+'</small></div></div>';
 if(d.divisionRank||d.conferenceRank)out+='<p class="status">'+(d.divisionRank?'Division: '+esc(d.divisionRank):'')+(d.conferenceRank?' · Conference: '+esc(d.conferenceRank):'')+'</p>';
 if(g){
  const away=g.teams.find(t=>!t.home),home=g.teams.find(t=>t.home);
  out+='<div class="nfl-game"><div class="nfl-game-top"><strong>'+esc(g.status.state==='live'?'● LIVE':g.status.state==='final'?'FINAL':'NEXT GAME')+'</strong><small>'+esc(g.status.state==='scheduled'?new Date(g.date).toLocaleString(undefined,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):g.status.detail||'')+'</small></div>'+
  '<div class="nfl-score"><span>'+esc(away?.abbr||'AWAY')+'</span><strong>'+esc(away?.score??'–')+'</strong><span>@</span><strong>'+esc(home?.score??'–')+'</strong><span>'+esc(home?.abbr||'HOME')+'</span></div>'+
  (g.status.state==='live'?'<p class="nfl-live">Live · '+esc(g.status.detail||'Game in progress')+'</p>':'')+'</div>';
 }else out+='<p class="status">No upcoming game available from the current feed.</p>';
 return out+'<p class="status">'+esc(nflError||'NFL data refreshes automatically · Unofficial ESPN feed')+'</p>';
}
if(n==='Services')return '<div class="links">'+String(s.services).split('\n').map(l=>l.split('|')).filter(a=>safeURL(a[1])).map(a=>'<a href="'+esc(safeURL(a[1]))+'" target="_blank" rel="noopener">'+esc(a[0])+' ↗</a>').join('')+'</div>';return '';

}


function localDayKey(d){
 return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function isDisplayAllDay(e){
 if(e.allDay)return true;
 // The calendar source can supply midnight for a voyage itinerary day
 // rather than a deliberate appointment time. This is user-configurable.
 if(s.midnightAsAllDay===false)return false;
 if(!['icloud','google','outlook','microsoft'].includes(String(e.source||'').toLowerCase()))return false;
 const d=new Date(e.date);
 return Number.isFinite(d.getTime())&&d.getHours()===0&&d.getMinutes()===0&&d.getSeconds()===0;
}
function eventDayKey(e){
 if(e.allDay&&/^\d{4}-\d{2}-\d{2}$/.test(String(e.day||'')))return e.day;
 if(e.allDay&&/^\d{4}-\d{2}-\d{2}$/.test(String(e.date)))return e.date;
 const d=new Date(e.date);return Number.isNaN(d.getTime())?'':localDayKey(d);
}
function shortDayLabel(key){
 const d=new Date(key+'T12:00:00');
 return Number.isNaN(d.getTime())?key:d.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
}
function calendarDiagnostics(){
 const imported=Array.isArray(s.events)?s.events:[];
 const connected=Array.isArray(calendarEvents)?calendarEvents:[];
 const remoteEvents=Array.isArray(remote.events)?remote.events:[];
 const combined=[...imported,...connected,...remoteEvents];
 const visible=upcomingCalendarEvents();
 const dates=combined.filter(e=>e?.date&&!Number.isNaN(Date.parse(e.date))).map(e=>eventDayKey(e)).sort();
 return {imported:imported.length,synced:connected.length,remote:remoteEvents.length,total:combined.length,visible:visible.length,
  earliest:dates[0]||'',latest:dates[dates.length-1]||'',authenticated:Boolean(calendarStatus.authenticated),connectedProviders:(calendarStatus.connected||[]).length,
  error:calendarError};
}
function calendarDiagnosticsHTML(){
 const d=calendarDiagnostics();
 const status=d.authenticated?'Connected / unlocked':'Locked or not configured';
 return '<details class="calendar-diagnostics"><summary>Calendar diagnostics</summary>'+
 '<p class="status">Connection: '+esc(status)+' · '+d.connectedProviders+' provider(s)</p>'+
 '<p class="status">Imported: '+d.imported+' · Live sync: '+d.synced+' · Feed: '+d.remote+' · Showing: '+d.visible+'</p>'+
 '<p class="status">Event range: '+esc(d.earliest?shortDayLabel(d.earliest)+' to '+shortDayLabel(d.latest):'No events received')+'</p>'+
 '<p class="status">'+esc(d.error||'No sync status yet')+'</p>'+
 '<p class="status">Only events today or later are shown. The live connector requests the next 35 days.</p>'+
 '<p><button type="button" id="calendarDiagnosticsRefresh">Refresh calendar and diagnostics</button></p></details>';
}
function upcomingCalendarEvents(){
 const now=Date.now(),today=localDayKey(new Date());
 return [...(Array.isArray(s.events)?s.events:[]),...(Array.isArray(remote.events)?remote.events:[]),...calendarEvents]
 .filter(e=>e?.date&&e.title&&!Number.isNaN(new Date(e.date).getTime())&&eventDayKey(e)>=today&&(isDisplayAllDay(e)||new Date(e.date).getTime()>=now-60*60*1000))
 .sort((a,b)=>eventDayKey(a).localeCompare(eventDayKey(b))||Number(isDisplayAllDay(b))-Number(isDisplayAllDay(a))||new Date(a.date)-new Date(b.date));
}
function observedHoliday(date){
 const d=new Date(date.getFullYear(),date.getMonth(),date.getDate());
 const day=d.getDay();
 if(day===6)d.setDate(d.getDate()-1);
 else if(day===0)d.setDate(d.getDate()+1);
 return d;
}
function nthWeekday(year,month,weekday,n){
 const d=new Date(year,month,1);
 return new Date(year,month,1+(7+weekday-d.getDay())%7+7*(n-1));
}
function lastWeekday(year,month,weekday){
 const d=new Date(year,month+1,0);
 return new Date(year,month,d.getDate()-(7+d.getDay()-weekday)%7);
}
function federalHolidays(year){
 const records=[
 ['New Year’s Day',observedHoliday(new Date(year,0,1))],
 ['Martin Luther King Jr. Day',nthWeekday(year,0,1,3)],
 ['Washington’s Birthday',nthWeekday(year,1,1,3)],
 ['Memorial Day',lastWeekday(year,4,1)],
 ['Juneteenth',observedHoliday(new Date(year,5,19))],
 ['Independence Day',observedHoliday(new Date(year,6,4))],
 ['Labor Day',nthWeekday(year,8,1,1)],
 ['Columbus Day',nthWeekday(year,9,1,2)],
 ['Veterans Day',observedHoliday(new Date(year,10,11))],
 ['Thanksgiving',nthWeekday(year,10,4,4)],
 ['Christmas Day',observedHoliday(new Date(year,11,25))]
 ];
 return records.map(([title,date])=>({title,date:localDayKey(date),type:'holiday'}));
}
function birthdayHolidaysHTML(){
 const today=localDayKey(new Date());
 const cutoff=localDayKey(new Date(Date.now()+65*86400000));
 const occasions=[];
 if(s.showBirthdayEvents!==false){
  for(const e of upcomingCalendarEvents()){
   if(!e.title||!(/birthday|anniversary/i.test(e.title+' '+String(e.calendar||''))))continue;
   const date=eventDayKey(e);
   if(date>=today&&date<=cutoff)occasions.push({title:e.title,date,type:/anniversary/i.test(e.title)?'anniversary':'birthday'});
  }
 }
 if(s.showUSHolidays!==false){
  const y=new Date().getFullYear();
  for(const yr of [y,y+1])occasions.push(...federalHolidays(yr));
 }
 const unique=new Set();
 const selected=occasions.filter(e=>{
  if(e.date<today||e.date>cutoff)return false;
  const key=e.date+':'+e.title.toLowerCase();
  if(unique.has(key))return false;unique.add(key);return true;
 }).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,7);
 if(!selected.length)return '<p>No upcoming birthdays or holidays.</p><p class="status">Add a Birthday calendar in Settings → Calendars to see birthdays here.</p>';
 return selected.map(e=>{
  const days=Math.round((new Date(e.date+'T12:00:00')-new Date(today+'T12:00:00'))/86400000);
  const when=days===0?'Today':days===1?'Tomorrow':shortDayLabel(e.date);
  return '<div class="occasion"><span class="occasion-symbol">'+(e.type==='birthday'?'🎂':e.type==='anniversary'?'💝':'🎉')+'</span><div><strong>'+esc(e.title)+'</strong><small>'+esc(when)+'</small></div></div>';
 }).join('')+'<p class="status">Next 65 days · '+(s.showUSHolidays!==false?'U.S. federal holidays':'iCloud calendar events')+'</p>';
}


function replaceWidgetOnly(name){
 const card=Array.from($('grid')?.children||[]).find(c=>c.dataset.widget===name);
 if(!card)return;
 const content=card.querySelector('.widget-content');
 if(content){const next=widget(name);if(content.innerHTML!==next)content.innerHTML=next}
 scheduleGridLayout();
}
async function refreshStocks(){
 const symbols=String(s.stockSymbols||'').toUpperCase().split(',').map(x=>x.trim()).filter(Boolean).slice(0,8);
 if(!symbols.length){marketData=null;marketError='Add stock tickers in Settings → Stocks.';replaceWidgetOnly('Stocks');return}
 try{
  const r=await fetch('/api/calendar/public/stocks?symbols='+encodeURIComponent(symbols.join(',')),{cache:'no-store'});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||'Stock quote provider unavailable');
  marketData=data;marketError='';marketLastUpdate=Date.now();
 }catch(e){marketError='Stock data unavailable: '+e.message}
 replaceWidgetOnly('Stocks');
}
async function refreshNFL(){
 try{
  const r=await fetch('/api/calendar/public/nfl?team='+encodeURIComponent(s.nflTeam||'SEA'),{cache:'no-store'});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||'NFL feed unavailable');
  nflData=data;nflError=data.stale?'Showing saved result; NFL source unavailable':'';nflLastUpdate=Date.now();
 }catch(e){nflError='NFL status unavailable: '+e.message}
 replaceWidgetOnly('NFL');
}
async function loadNFLTeams(){
 try{
  const r=await fetch('/api/calendar/public/nfl/teams',{cache:'no-store'});
  if(!r.ok)throw Error('Team list unavailable');
  const data=await r.json();
  nflTeams=Array.isArray(data.teams)?data.teams:[];
  if(tab==='NFL'&&$('dlg').open)panel();
 }catch{}
}

function parsePhotoAlbum(value){
 try{
  const raw=String(value||'').trim();
  // Apple supports both legacy Shared Album pages and the newer Photos links.
  // Accept a token alone as well, but never fetch URLs directly from user input.
  if(/^[A-Za-z0-9]{8,40}$/.test(raw))return raw;
  const u=new URL(raw);
  if(u.protocol!=='https:')return '';
  let token='';
  if(['www.icloud.com','icloud.com'].includes(u.hostname)&&/^\/sharedalbum\/?$/.test(u.pathname))
   token=decodeURIComponent(u.hash.replace(/^#/,'').split(/[;?]/)[0]);
  else if(u.hostname==='photos.icloud.com'&&/^\/shared\/album\/[A-Za-z0-9]{8,40}\/?$/.test(u.pathname))
   token=u.pathname.split('/')[3];
  return /^[A-Za-z0-9]{8,40}$/.test(token)?token:'';
 }catch{return ''}
}
let photoSwapSequence=0;
function updatePhotoSlide(){
 const img=$('photoSlide');if(!img||!photoData?.photos?.length)return;
 const photos=photoData.photos;
 photoIndex%=photos.length;
 const slide=photos[photoIndex];
 if(img.dataset.src!==slide.url&&img.dataset.pendingSrc!==slide.url){
  const swap=++photoSwapSequence;
  img.dataset.pendingSrc=slide.url;
  const preload=new Image();
  preload.onload=()=>{
   if(swap!==photoSwapSequence||!img.isConnected)return;
   img.src=slide.url;
   img.dataset.src=slide.url;
   delete img.dataset.pendingSrc;
  };
  preload.onerror=()=>{
   if(swap!==photoSwapSequence||!img.isConnected)return;
   delete img.dataset.pendingSrc;
   const status=$('photoCaption');
   if(status)status.textContent='Photo temporarily unavailable';
  };
  preload.src=slide.url;
 }
 if($('photoCaption'))$('photoCaption').textContent=slide.caption||'';
 if($('photoProgress'))$('photoProgress').textContent=(photoIndex+1)+' / '+photos.length;
}
async function refreshPhotos(){
 const token=parsePhotoAlbum(s.photoAlbum);
 if(photoBusy)return;
 if(!token){
  photoData=null;
  photoError=s.photoAlbum?'Unsupported link. Use an iCloud Public Website Shared Album URL from Photos, or paste its album ID.':'';
  const card=$('grid')?.querySelector('.card[data-widget="Photos"]');
  if(card){const content=card.querySelector('.widget-content');if(content)content.innerHTML=widget('Photos');card.dataset.photoState=s.photoAlbum?'empty':'unset';scheduleGridLayout()}
  return;
 }
 photoBusy=true;
 try{
  const response=await fetch('/api/calendar/photos/icloud?album='+encodeURIComponent(token),{cache:'no-store'});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error||('Album service returned HTTP '+response.status));
  if(!Array.isArray(data.photos))throw Error('Invalid response from photo service');
  const previous=photoData?.photos?.[photoIndex]?.url;
  photoData=data;
  photoError=data.photos.length?'':'No usable photo URLs were returned. Confirm the album has images and Public Website is enabled.';
  photoIndex=previous?Math.max(0,data.photos.findIndex(p=>p.url===previous)):0;
 }catch(e){photoData=null;photoError=e.message}
 finally{
  photoBusy=false;
  const photoCard=$('grid')?.querySelector('.card[data-widget="Photos"]');
  const ready=Boolean(photoData?.photos?.length);
  const nextState=ready?'ready':s.photoAlbum?'empty':'unset';
  if(photoCard){
   const content=photoCard.querySelector('.widget-content');
   if(content&&(photoCard.dataset.photoState!==nextState||!ready)){
    content.innerHTML=widget('Photos');
    photoCard.dataset.photoState=nextState;
    scheduleGridLayout();
   }
   updatePhotoSlide();
  }
  if(tab==='Photos'&&$('dlg').open)panel();
 }
}

function refreshLayoutOnly(){
 const grid=$('grid');
 if(!grid)return;
 for(const card of grid.querySelectorAll('.card')){
  const name=card.dataset.widget;
  applyTileSize(card,name);
  const label=card.querySelector('.tile-size-name');if(label)label.textContent=sizeLabels[tileSize(name)];
  const resize=card.querySelector('.tile-resizer');if(resize)resize.setAttribute('aria-label','Resize '+name+': '+sizeLabels[tileSize(name)]);
 }
 scheduleGridLayout();
}
function setTileSize(name,size){
 if(!Object.hasOwn(tileWidths,size)||!names.includes(name))return;
 if(!s.tileSizes||typeof s.tileSizes!=='object'||Array.isArray(s.tileSizes))s.tileSizes={};
 s.tileSizes[name]=size;
 save();refreshLayoutOnly();
}
function advanceTileSize(name){
 const order=['small','medium','large'];
 setTileSize(name,order[(order.indexOf(tileSize(name))+1)%order.length]);
}
function toggleLayoutEditor(force){
 layoutEditing=typeof force==='boolean'?force:!layoutEditing;
 render();
 if(layoutEditing)$('editLayout')?.focus();
}
function resetDashboardLayout(){
 if(!confirm('Reset card order and sizes to the default layout? Hidden cards and your other settings will stay unchanged.'))return;
 s.widgets=[...names];s.tileSizes={};save();render();
}
function moveWidget(from,to){
 if(from<0||to<0||from>=s.widgets.length||to>=s.widgets.length||from===to)return;
 const [item]=s.widgets.splice(from,1);
 s.widgets.splice(to,0,item);
 save();panel();render();
}

function tick(){const d=new Date(),h=d.getHours();$('greeting').textContent='Good '+(h<12?'morning':h<18?'afternoon':'evening')+(s.name?', '+s.name:'');if($('time'))$('time').textContent=d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',...(s.seconds?{second:'2-digit'}:{}),hour12:s.format==='12'});if($('date'))$('date').textContent=d.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'});const next=$('grid')?.querySelector('.next-event-timer');
 if(next){const remaining=new Date(next.dataset.nextEvent).getTime()-Date.now();next.textContent=remaining<=0?'Starting now':remaining<3600000?Math.ceil(remaining/60000)+' min':remaining<86400000?Math.floor(remaining/3600000)+'h '+Math.ceil((remaining%3600000)/60000)+'m':Math.ceil(remaining/86400000)+'d away'}
 const c=$('countdown');if(c){const diff=new Date(c.dataset.date+'T00:00:00')-d;c.textContent=!Number.isFinite(diff)?'Date unavailable':diff<=0?'Departure day / past':Math.floor(diff/86400000)+'d '+Math.floor(diff/3600000)%24+'h '+Math.floor(diff/60000)%60+'m'}}
const ico=c=>c===0?'☀️':c<=2?'🌤️':c===3?'☁️':c<50?'🌫️':c<70?'🌧️':c<80?'❄️':c<85?'🌦️':c<90?'🌨️':'⛈️';
function weatherHTML(){
 const {current:c,daily:d}=weather;
 const days=(d.time||[]).slice(0,7);
 const fmtTime=iso=>iso?new Date(iso).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}):'—';
 const chance=d.precipitation_probability_max?.[0];
 const rain=chance!=null&&Number.isFinite(Number(chance))?Math.round(Number(chance))+'%':'—';
 const currentSummary=weatherDescription(c.weather_code);
 return '<small>'+esc(s.place.name)+'</small>'+
 '<div class="big">'+ico(c.weather_code)+' '+Math.round(c.temperature_2m)+'°'+s.unit+'</div>'+
 '<p>Feels like '+Math.round(c.apparent_temperature)+'° · Humidity '+c.relative_humidity_2m+'%</p>'+
 '<p class="weather-description">'+esc(currentSummary)+'</p>'+
 '<div class="weather-insights"><div><span>☔</span><small>Rain chance</small><strong>'+rain+'</strong></div>'+
 '<div><span>🌅</span><small>Sunrise</small><strong>'+esc(fmtTime(d.sunrise?.[0]))+'</strong></div>'+
 '<div><span>🌇</span><small>Sunset</small><strong>'+esc(fmtTime(d.sunset?.[0]))+'</strong></div></div>'+
 '<div class="forecast-grid" aria-label="Seven day weather forecast">'+days.map((t,i)=>
 '<div class="forecast-day"><small>'+new Date(t+'T12:00:00').toLocaleDateString('en',{weekday:'short'})+
 '</small><span class="forecast-symbol" aria-hidden="true">'+ico(d.weather_code[i])+'</span><span class="forecast-high">'+Math.round(d.temperature_2m_max[i])+'°</span><span class="forecast-low">'+Math.round(d.temperature_2m_min[i])+'°</span><span class="forecast-rain">'+(d.precipitation_probability_max?.[i]!=null&&Number.isFinite(Number(d.precipitation_probability_max[i]))?Math.round(Number(d.precipitation_probability_max[i]))+'% rain':'')+'</span></div>'
 ).join('')+'</div>'+(!s.displayMode?'<p class="status">'+esc(weather.alert||'Checking alerts…')+' · <a href="weather.html">Radar & forecast</a></p>':weather.alert&&weather.alert!=='No active NWS alerts'?'<p class="status" role="status">'+esc(weather.alert)+'</p>':'');
}
function weatherDescription(code){
 if(code===0)return 'Clear skies';
 if(code===1)return 'Mostly clear';
 if(code===2)return 'Partly cloudy';
 if(code===3)return 'Overcast';
 if(code>=45&&code<=48)return 'Foggy';
 if(code>=51&&code<=57)return 'Drizzle expected';
 if(code>=61&&code<=67)return 'Rain expected';
 if(code>=71&&code<=77)return 'Snow expected';
 if(code>=80&&code<=82)return 'Rain showers';
 if(code>=85&&code<=86)return 'Snow showers';
 if(code>=95)return 'Thunderstorms possible';
 return 'Forecast conditions';
}
async function json(url,opts){const r=await fetch(url,opts);if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
async function refreshWeather(){const id=++seq;try{const u=new URL('https://api.open-meteo.com/v1/forecast');Object.entries({latitude:s.place.lat,longitude:s.place.lon,timezone:'auto',temperature_unit:s.unit==='F'?'fahrenheit':'celsius',current:'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code',daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',forecast_days:7}).forEach(([k,v])=>u.searchParams.set(k,v));const w=await json(u);if(id!==seq)return;weather=w;render();try{const a=await json('https://api.weather.gov/alerts/active?point='+s.place.lat.toFixed(4)+','+s.place.lon.toFixed(4));w.alert=a.features?.length?a.features.map(x=>x.properties.event).join(', '):'No active NWS alerts'}catch{w.alert='Weather alerts unavailable'}if(id===seq)render()}catch{if(id===seq){weather=null;render()}}}
async function connect(){if(!s.connect||!token){remote={};render();return}try{const u=new URL(s.connect);if(u.protocol!=='https:')throw Error('HTTPS required');remote=await json(u,{headers:{Authorization:'Bearer '+token},cache:'no-store'});render();$('saved').textContent='Connection updated'}catch(e){remote={};render();$('saved').textContent='Connection failed: '+e.message}}
const tabs=['General','Weather','Clock','Calendars','Music & TV','MyVoyageBoard','Home Energy','Photos','Stocks','NFL','Services','Widgets','Connections','Backup'];
const field=(k,l,type='text')=>'<label>'+l+'</label><input data-key="'+k+'" type="'+type+'" value="'+esc(s[k])+'">';
const select=(k,l,items)=>'<label>'+l+'</label><select data-key="'+k+'">'+items.map(([v,t])=>'<option value="'+v+'" '+(s[k]===v?'selected':'')+'>'+t+'</option>').join('')+'</select>';
function panel(){
$('tabs').innerHTML=tabs.map(t=>'<button data-tab="'+t+'" class="'+(t===tab?'active':'')+'">'+t+'</button>').join('');
const p=$('panel');
if(tab==='General')p.innerHTML=field('name','Your name')+select('theme','Theme',[['dark','Dark'],['light','Light'],['auto','System']])+'<div class="entry"><label><input type="checkbox" data-key="fitScreen" '+(s.fitScreen?'checked':'')+'> Fit dashboard to one screen (no scrolling)</label><p class="status">Automatically resizes the entire dashboard to fit the display. Very small displays or many tiles will make text smaller. Edit Layout temporarily turns fitting off.</p></div>'+'<div class="entry"><label><input type="checkbox" data-key="displayMode" '+(s.displayMode?'checked':'')+'> Display-only mode (wall screen / no touch)</label><p class="status">Hide Clock mode, Radar & forecast, Open MyVoyageBoard, and footer weather links. Active weather alerts still appear. You can turn this off in Settings.</p></div>';
if(tab==='Weather')p.innerHTML=field('zip','City or US ZIP code')+select('unit','Temperature',[['F','Fahrenheit'],['C','Celsius']])+'<p><button id="lookup">Find location</button></p><div id="matches"></div>';
if(tab==='Clock')p.innerHTML=select('format','Time format',[['12','12 hour'],['24','24 hour']])+'<label><input type="checkbox" data-key="seconds" '+(s.seconds?'checked':'')+'> Show seconds</label>';
if(tab==='Calendars'){
let top='<div class="entry"><label><input type="checkbox" data-key="midnightAsAllDay" '+(s.midnightAsAllDay!==false?'checked':'')+'> Show midnight calendar entries as “All day”</label><p class="status">Useful for imported cruise itineraries. Turn off if you have genuine 12:00 AM appointments. Events marked all-day by the provider always display as all-day.</p></div>'+
'<p>Live, read-only calendar syncing. Sign in to your private Digitaloxide Calendar Connect service once, then connect the accounts you want. No file uploads required.</p>';
if(!calendarStatus.configured)top+='<div class="entry"><strong>First-time Calendar Connect setup</strong><p class="status">Find your one-time setup code in Dokploy → Compose → calendar service → Logs. Set a private password here; both setup and connected account settings will be saved on the server.</p><label>One-time setup code from calendar logs</label><input id="calendarSetupCode" type="password" autocomplete="off"><label>Create Calendar Connect password (16+ characters)</label><input id="calendarNewPassword" type="password" autocomplete="new-password"><p><button id="calendarSetup">Save and activate Calendar Connect</button></p></div>';
else if(!calendarStatus.authenticated)top+='<label>Digitaloxide Calendar Connect password</label><input type="password" id="calendarPassword" autocomplete="current-password" placeholder="Dashboard calendar password"><p><button id="calendarLogin">Unlock calendar connections</button></p><p class="status">This is the private Calendar Connect password you saved during initial setup, not your Google, Microsoft or Apple password.</p>';
else {
top+='<div class="row"><b>Calendar sync unlocked · saved on your server</b><div><button id="calendarRefresh">Refresh now</button> <button id="calendarLogout">Lock</button></div></div>';
for(const [provider,label,sub] of [['microsoft','Microsoft Outlook','Outlook.com · Hotmail · Microsoft 365'],['google','Google Calendar','Gmail · Google Workspace'],['icloud','Apple iCloud','iCloud Calendar']]){
const connected=(calendarStatus.connected||[]).includes(provider),available=calendarStatus.available?.[provider];
top+='<div class="entry"><div class="row"><div><strong>'+label+'</strong><div class="status">'+sub+'</div></div><small>'+(connected?'✓ Connected':'Not connected')+'</small></div>';
if(connected){
const info=calendarLists[provider]||{calendars:[],selected:[]};
top+='<p class="status">Choose which calendars appear on Home:</p>'+info.calendars.map(c=>'<label><input type="checkbox" data-calchoice="'+provider+'" data-calid="'+esc(c.id)+'" '+(info.selected.includes(c.id)?'checked':'')+'> '+esc(c.name)+'</label>').join('');
top+='<p><button data-calendar-save="'+provider+'">Save calendars</button> <button data-calendar-disconnect="'+provider+'">Disconnect</button></p>';
}else if(provider==='icloud')top+='<p class="status">Apple iCloud uses CalDAV with an app-specific password instead of OAuth sign-in.</p><label>Apple Account email</label><input id="icloudEmail" type="email" autocomplete="username"><label>App-specific password</label><input id="icloudPassword" type="password" autocomplete="off"><p><button id="icloudConnect">Connect iCloud Calendar</button></p>';
else{
top+='<p><a class="calendar-connect-link" '+(available?'href="/api/calendar/'+provider+'/start"':'href="#" data-unconfigured="'+provider+'"')+'>'+ (provider==='microsoft'?'Sign in with Microsoft':'Sign in with Google') +' →</a></p>';
if(!available)top+='<p class="status">First-time app authorization is required before sign-in can work. Open Advanced setup below to save the app registration details once.</p>';
const cfg=calendarProviders[provider]||{};
top+='<details><summary>Advanced setup · '+label+' app registration</summary><p class="status">Only the dashboard owner completes this once. Your calendar users sign in normally afterward.</p><label>Application client ID</label><input data-calclient="'+provider+'" value="'+esc(cfg.id||'')+'" autocomplete="off"><label>Application client secret</label><input data-calsecret="'+provider+'" type="password" autocomplete="new-password" placeholder="'+(cfg.hasSecret?'Already saved — leave blank to keep':'Required for initial setup')+'"><p><button data-calconfig="'+provider+'">Save app configuration</button></p><small>Authorized callback: '+esc(location.origin)+'/api/calendar/'+provider+'/callback</small></details>';
}
top+='</div>';
}
top+='<p class="status">Events refresh every 5 minutes when this dashboard is open. Connected provider calendars are read-only.</p>';
}
top+='<p class="status" id="calendarMessage">'+esc(calendarError)+'</p>'+calendarDiagnosticsHTML()+'<details><summary>Import an exported .ics file instead</summary>'+[['Google','Google Calendar'],['Outlook','Outlook'],['iCloud','iCloud']].map(([p,l])=>'<label>'+l+' import</label><input type="file" data-calendar-provider="'+p+'" accept=".ics,text/calendar">').join('')+'<p><button id="clearEvents">Clear imported events</button></p></details>';
p.innerHTML=top;
}
if(tab==='Music & TV')p.innerHTML='<p>Apple Music and Apple TV now-playing data require Digitaloxide Connect or a compatible Home Assistant / Mac source. Configure a feed in Connections.</p>';
if(tab==='MyVoyageBoard')p.innerHTML='<p>Enter your voyage and ship. The photo is automatically selected from MyVoyageBoard ship images; no upload needed.</p>'+field('voyageName','Voyage name')+field('voyageDate','Departure date','date')+field('voyageShip','Ship')+'<div id="shipPreview">'+shipPhotoHTML(s.voyageShip,true)+'</div>'+field('voyagePort','Departure port')+'<p class="status">Photo is matched by ship name. If no matching image exists, a placeholder appears.</p>';
if(tab==='Home Energy'){
 let h='<h3>EcoFlow · Automatic monitoring</h3><p class="status">Connect the official EcoFlow Developer API to read a power station. Keys remain encrypted on your private Digitaloxide server; readings refresh every 5 minutes.</p>';
 if(!calendarStatus.authenticated)h+='<p class="status">Unlock Calendar Connect under Settings → Calendars first. Home Energy uses the same private login to protect your device information.</p>';
 else if(!ecoStatus.connected){
 h+='<p>Get your API Access Key and Secret Key from the EcoFlow developer portal. Your normal EcoFlow app password is not used.</p><label>EcoFlow API Access Key</label><input type="password" id="ecoAccess" autocomplete="off"><label>EcoFlow API Secret Key</label><input type="password" id="ecoSecret" autocomplete="off"><p><button id="ecoConnect">Connect EcoFlow</button></p><p class="status">Not all EcoFlow models expose telemetry through the public developer API.</p>';
 }else{
 h+='<div class="row"><strong>EcoFlow connected</strong><button id="ecoRefresh">Refresh readings</button></div>';
 h+='<label>Device</label><select id="ecoDevice">'+(ecoStatus.devices||[]).map(d=>'<option value="'+esc(d.sn)+'" '+(ecoStatus.selected===d.sn?'selected':'')+'>'+esc(d.name)+(d.product?' ('+esc(d.product)+')':'')+'</option>').join('')+'</select>';
 const sensors=ecoData?.sensors||{};
 const keys=Object.keys(sensors).sort();
 h+='<p class="status">Select sensor fields from your model. EcoFlow models expose different data names and units; choose fields that report battery percentage and watts. Values shown are raw API numbers.</p>';
 for(const [metric,label] of [['percent','Battery charge (%)'],['solar','Solar input (W)'],['input','Total input (W)'],['output','Total output (W)'],['load','System load (W)']]){
 const selected=ecoStatus.fields?.[metric]||'';
 h+='<label>'+label+'</label><select data-ecometric="'+metric+'"><option value="">Not mapped</option>'+keys.map(k=>'<option value="'+esc(k)+'" '+(selected===k?'selected':'')+'>'+esc(k)+' = '+esc(sensors[k])+'</option>').join('')+'</select>';
 }
 h+='<p><button id="ecoSave">Save EcoFlow sensor mapping</button> <button id="ecoDisconnect">Disconnect EcoFlow</button></p>';
 if(ecoData?.updatedAt)h+='<p class="status">Last read '+esc(new Date(ecoData.updatedAt).toLocaleString())+' · '+keys.length+' numeric telemetry fields discovered</p>';
 }
 h+='<p class="status">'+esc(ecoError)+'</p><details><summary>Manual backup battery settings</summary>'+field('energyCapacity','Battery capacity (kWh)','number')+field('energyPercent','Battery percentage','number')+field('energyLoad','Home load (W)','number')+field('energySolar','Solar (W)','number')+'</details>';
 p.innerHTML=h;
}
if(tab==='Birthdays & Holidays')p.innerHTML='<h3>Birthdays and holidays</h3><p class="status">Shows events from connected calendars when their title or calendar name contains Birthday or Anniversary, plus optional U.S. federal holidays. It never guesses birthdays.</p><label><input type="checkbox" data-key="showBirthdayEvents" '+(s.showBirthdayEvents!==false?'checked':'')+'> Show calendar birthdays and anniversaries</label><label><input type="checkbox" data-key="showUSHolidays" '+(s.showUSHolidays!==false?'checked':'')+'> Show U.S. federal holidays</label>';
if(tab==='Photos')p.innerHTML='<h3>iCloud Shared Album</h3><p class="status">Paste a Shared Album Public Website URL. Both icloud.com/sharedalbum/#... and photos.icloud.com/shared/album/... links are accepted. No Apple password needed.</p>'+field('photoAlbum','iCloud Shared Album link','url')+select('photoInterval','Photo changes every',[['10','10 seconds'],['20','20 seconds'],['30','30 seconds'],['60','1 minute']])+'<p><button id="photoRefresh">Load / refresh album</button></p><p class="status">'+esc(photoError|| (photoData?.photos?.length?photoData.photos.length+' photos loaded':'Photos rotate automatically when the tile is visible.'))+'</p><p class="status">Apple’s shared-album interface is unofficial and might change. Your album URL is stored only in this browser’s dashboard settings.</p>';
if(tab==='Stocks')p.innerHTML='<h3>Stock watch tile</h3><p class="status">Enter up to eight symbols, separated by commas. Quotes may be delayed or unavailable; no brokerage account is connected.</p>'+field('stockSymbols','Ticker symbols (for example AAPL,MSFT,NVDA)')+'<p><button id="refreshStocks">Refresh stock prices</button></p><p class="status">'+esc(marketError||'Updates about every 5 minutes while the dashboard is open.')+'</p>';
if(tab==='NFL')p.innerHTML='<h3>NFL team tracker</h3><p class="status">Select your favorite NFL team. See its record, division information, next game and live game scores when available.</p><label>Favorite team</label><select data-key="nflTeam">'+(nflTeams.length?nflTeams.map(t=>'<option value="'+esc(t.code)+'" '+(s.nflTeam===t.code?'selected':'')+'>'+esc(t.name)+'</option>').join(''):'<option value="'+esc(s.nflTeam)+'">'+esc(s.nflTeam)+' (loading team list…)</option>')+'</select><p><button id="refreshNFL">Refresh NFL status</button></p><p class="status">'+esc(nflError||'During live games updates approximately every 60 seconds; otherwise every five minutes.')+'</p>';
if(tab==='Services')p.innerHTML='<label>Name|URL on each line</label><textarea data-key="services">'+esc(s.services)+'</textarea>';
if(tab==='Widgets')p.innerHTML='<p class="status">Use Edit Layout on the dashboard to drag and resize cards. You can also change their order and size here.</p>'+s.widgets.map((n,i)=>'<div class="row entry widget-sort-row" draggable="true" data-sort-index="'+i+'"><span class="sort-grip" title="Drag to reorder">⠿</span><label><input type="checkbox" data-widget="'+esc(n)+'" '+(!s.hidden.includes(n)?'checked':'')+'> '+esc(n)+'</label><select aria-label="Size for '+esc(n)+'" data-size-widget="'+esc(n)+'" class="widget-size-picker">'+Object.keys(tileWidths).map(size=>'<option value="'+size+'" '+(tileSize(n)===size?'selected':'')+'>'+sizeLabels[size]+'</option>').join('')+'</select><div><button type="button" aria-label="Move '+esc(n)+' up" data-move="'+i+',-1" '+(!i?'disabled':'')+'>↑</button> <button type="button" aria-label="Move '+esc(n)+' down" data-move="'+i+',1" '+(i===s.widgets.length-1?'disabled':'')+'>↓</button></div></div>').join('');
if(tab==='Connections'){p.innerHTML=field('connect','HTTPS connector endpoint')+'<label>Read-only token (memory only; not saved)</label><input id="token" type="password" autocomplete="off"><p><button id="test">Connect / refresh</button> <button id="disconnect">Disconnect</button></p><p class="status">Never enter a personal password or administrator token.</p>';$('token').value=token}
if(tab==='Backup')p.innerHTML='<button id="export">Export settings</button><label>Restore settings</label><input id="restore" type="file" accept=".json">';
}
$('tabs').onclick=e=>{const t=e.target.dataset.tab;if(t){tab=t;panel()}};
$('panel').onchange=async e=>{
const t=e.target,k=t.dataset.key;
if(k){s[k]=t.type==='checkbox'?t.checked:t.value;save();render();if(k==='nflTeam'){nflData=null;refreshNFL()}if(k==='stockSymbols'){marketData=null;refreshStocks()}if(k==='photoAlbum'){photoData=null;photoIndex=0;refreshPhotos()}if(k==='voyageShip'&&$('shipPreview'))$('shipPreview').innerHTML=shipPhotoHTML(s.voyageShip,true);if(k==='unit')refreshWeather();if(k==='connect'){token='';remote={};render();panel()}}
if(t.dataset.widget){s.hidden=s.hidden.filter(x=>x!==t.dataset.widget);if(!t.checked)s.hidden.push(t.dataset.widget);save();render()}
if(t.dataset.sizeWidget){setTileSize(t.dataset.sizeWidget,t.value)}
if(t.dataset.calendarProvider&&t.files[0]){
 const provider=t.dataset.calendarProvider;
 try{
  const file=t.files[0];
  const raw=(await file.text()).replace(/\r?\n[ \t]/g,'');
  const blocks=raw.split(/BEGIN:VEVENT/i).slice(1);
  const ev=[];
  let skipped=0;
  for(const block of blocks){
   const lines=block.split(/\r?\n/);
   const getValue=label=>{
    const line=lines.find(l=>new RegExp('^'+label+'(?:;[^:]*)?:','i').test(l));
    return line?line.slice(line.indexOf(':')+1).trim():'';
   };
   const title=getValue('SUMMARY').replace(/\\,/g,',').replace(/\\n/gi,' ').replace(/\\;/g,';');
   const rawDate=getValue('DTSTART');
   const match=rawDate.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
   if(!title||!match){skipped++;continue}
   const [,year,month,day,hour,minute,second,utc]=match;
   const allDay=hour===undefined;
   const date=year+'-'+month+'-'+day+(allDay?'T00:00:00':'T'+hour+':'+minute+':'+second+(utc||''));
   if(Number.isNaN(new Date(date).getTime())){skipped++;continue}
   ev.push({title,source:provider,date,allDay,day:allDay?year+'-'+month+'-'+day:undefined});
  }
  if(!ev.length){
   calendarError='No readable events found in '+file.name+'. Your existing calendar entries were preserved. Check the file is a calendar .ics export.';
   $('saved').textContent=calendarError;
   const note=$('calendarMessage');if(note)note.textContent=calendarError;
   return;
  }
  s.events=[...(Array.isArray(s.events)?s.events:[]).filter(e=>e.source!==provider),...ev];
  save();render();panel();
  const message='Imported '+ev.length+' of '+blocks.length+' events from '+file.name+(skipped?' ('+skipped+' unsupported entries skipped).':'')+'.';
  calendarError=message;
  const notice=$('calendarMessage');if(notice)notice.textContent=message;
  const diagnostics=$('panel').querySelector('.calendar-diagnostics');if(diagnostics)diagnostics.open=true;
  const summary=$('panel').querySelector('.calendar-diagnostics .status');if(summary)summary.textContent='Connection: '+(calendarStatus.authenticated?'Connected / unlocked':'Locked or not configured')+' · Imported '+ev.length+' entries';

  $('saved').textContent=calendarError;
 }catch(error){calendarError='Calendar import failed: '+error.message;$('saved').textContent=calendarError}
}
if(t.id==='restore'&&t.files[0]){try{const x=JSON.parse(await t.files[0].text());s={...defaults,...x};if(!Array.isArray(s.widgets)||!Array.isArray(s.hidden)||!Array.isArray(s.events)||!Number.isFinite(s.place?.lat))throw Error();s.widgets=names.filter(n=>s.widgets.includes(n)).sort((a,b)=>x.widgets.indexOf(a)-x.widgets.indexOf(b));token='';remote={};save();render();panel();refreshWeather()}catch{$('saved').textContent='Invalid backup'}}
};
$('panel').onclick=async e=>{
const t=e.target;
if(t.dataset.move){const [i,d]=t.dataset.move.split(',').map(Number);moveWidget(i,i+d)}
if(t.id==='photoRefresh')refreshPhotos();
if(t.id==='refreshStocks')refreshStocks();
if(t.id==='refreshNFL')refreshNFL();
if(t.dataset.unconfigured){calendarError='Sign-in requires one-time '+(t.dataset.unconfigured==='microsoft'?'Microsoft Entra':'Google Cloud')+' application registration. Open Advanced setup for this provider. The saved registration is reused for future sign-ins.';panel()}
if(t.id==='ecoConnect'){const accessKey=$('ecoAccess')?.value||'',secretKey=$('ecoSecret')?.value||'';try{await calendarAPI('/energy/ecoflow/connect',{method:'POST',body:JSON.stringify({accessKey,secretKey})});ecoError='EcoFlow account connected. Select a device and map its sensors.';await refreshEcoFlow(true);panel()}catch(e){ecoError=e.message;panel()}}
if(t.id==='ecoRefresh'){await refreshEcoFlow(true);panel()}
if(t.id==='ecoSave'){const selected=$('ecoDevice')?.value||'',fields={};for(const el of $('panel').querySelectorAll('select[data-ecometric]'))fields[el.dataset.ecometric]=el.value;try{await calendarAPI('/energy/ecoflow/configure',{method:'POST',body:JSON.stringify({selected,fields})});ecoError='EcoFlow sensor mapping saved';await refreshEcoFlow(true);panel()}catch(e){ecoError=e.message;panel()}}
if(t.id==='ecoDisconnect'&&confirm('Disconnect EcoFlow and delete saved API keys?')){try{await calendarAPI('/energy/ecoflow/disconnect',{method:'POST',body:'{}'});ecoStatus={connected:false,devices:[],fields:{}};ecoData=null;ecoError='EcoFlow disconnected';render();panel()}catch(e){ecoError=e.message;panel()}}
if(t.id==='calendarSetup'){const code=$('calendarSetupCode')?.value||'',password=$('calendarNewPassword')?.value||'';try{await calendarAPI('/setup',{method:'POST',body:JSON.stringify({setupCode:code,password})});await calendarAPI('/login',{method:'POST',body:JSON.stringify({password})});await refreshCalendars(true);calendarError='Calendar Connect is saved and ready. Add Google, Outlook, or iCloud below.';panel()}catch(e){calendarError=e.message;panel()}}
if(t.dataset.calconfig){const provider=t.dataset.calconfig,id=$('panel').querySelector('input[data-calclient="'+provider+'"]')?.value||'',secret=$('panel').querySelector('input[data-calsecret="'+provider+'"]')?.value||'';try{await calendarAPI('/provider-config/'+provider,{method:'POST',body:JSON.stringify({id,secret})});calendarError='Credentials saved for '+provider;await refreshCalendars(true);panel()}catch(e){calendarError=e.message;panel()}}
if(t.id==='calendarLogin'){const pwd=$('calendarPassword')?.value||'';try{await calendarAPI('/login',{method:'POST',body:JSON.stringify({password:pwd})});await refreshCalendars();panel()}catch(e){calendarError=e.message;panel()}}
if(t.id==='calendarLogout'){try{await calendarAPI('/logout',{method:'POST',body:'{}'})}catch{}calendarEvents=[];calendarLists={};await refreshCalendars();render();panel()}
if(t.id==='calendarRefresh'||t.id==='calendarDiagnosticsRefresh'){await refreshCalendars(true);panel()}
if(t.id==='icloudConnect'){const username=$('icloudEmail')?.value||'',password=$('icloudPassword')?.value||'';try{await calendarAPI('/icloud/connect',{method:'POST',body:JSON.stringify({username,password})});await refreshCalendars(true);panel()}catch(e){calendarError=e.message;panel()}}
if(t.dataset.calendarSave){const provider=t.dataset.calendarSave,selected=Array.from($('panel').querySelectorAll('input[data-calchoice="'+provider+'"]:checked')).map(x=>x.dataset.calid);try{await calendarAPI('/calendars/'+provider+'/selection',{method:'POST',body:JSON.stringify({selected})});calendarError='Calendar selection saved';await refreshCalendars(true);panel()}catch(e){calendarError=e.message;panel()}}
if(t.dataset.calendarDisconnect){const provider=t.dataset.calendarDisconnect;if(confirm('Disconnect '+provider+' and remove its saved credentials?')){try{await calendarAPI('/disconnect/'+provider,{method:'POST',body:'{}'});await refreshCalendars(true);panel()}catch(e){calendarError=e.message;panel()}}}
if(t.id==='lookup'){const out=$('matches');out.textContent='Searching…';try{const q=s.zip.trim();let places;if(/^\d{5}$/.test(q)){const z=await json('https://api.zippopotam.us/us/'+q);places=z.places.map(p=>({name:p['place name'],admin1:p.state,latitude:+p.latitude,longitude:+p.longitude}))}else places=(await json('https://geocoding-api.open-meteo.com/v1/search?count=8&name='+encodeURIComponent(q))).results||[];out.replaceChildren();for(const p of places){const b=document.createElement('button');b.textContent=[p.name,p.admin1,p.country].filter(Boolean).join(', ');b.onclick=()=>{s.place={name:b.textContent,lat:p.latitude,lon:p.longitude};localStorage.setItem('weatherLast',JSON.stringify(s.place));save();weather=null;render();refreshWeather();out.textContent='Location selected'};out.append(b)}if(!places.length)out.textContent='No locations found'}catch{out.textContent='Location lookup unavailable'}}
if(t.id==='test'){token=$('token').value;connect()}if(t.id==='disconnect'){token='';remote={};s.connect='';save();panel();render()}if(t.id==='clearEvents'){s.events=[];save();render()}if(t.id==='export'){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([JSON.stringify(s,null,2)],{type:'application/json'}));a.href=u;a.download='digitaloxide-settings.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
};
let draggedWidget=null;
$('panel').addEventListener('dragstart',e=>{
 const row=e.target.closest('.widget-sort-row');
 if(!row)return;
 draggedWidget=Number(row.dataset.sortIndex);
 e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(draggedWidget));
});
$('panel').addEventListener('dragover',e=>{
 const row=e.target.closest('.widget-sort-row');
 if(row&&draggedWidget!==null){e.preventDefault();e.dataTransfer.dropEffect='move'}
});
$('panel').addEventListener('drop',e=>{
 const row=e.target.closest('.widget-sort-row');
 if(row&&draggedWidget!==null){e.preventDefault();moveWidget(draggedWidget,Number(row.dataset.sortIndex))}
 draggedWidget=null;
});
$('panel').addEventListener('dragend',()=>{draggedWidget=null});

$('editLayout').onclick=()=>toggleLayoutEditor();
$('fitScreen').onclick=()=>{s.fitScreen=!s.fitScreen;save();render()};
$('resetLayout').onclick=resetDashboardLayout;
const gridEl=$('grid');
gridEl.addEventListener('click',e=>{
 if(!layoutEditing)return;
 const btn=e.target.closest('.tile-resizer,.tile-step');
 if(!btn||!gridEl.contains(btn))return;
 const card=btn.closest('.card');if(!card)return;
 if(btn.matches('.tile-resizer')){
  // A pointer drag sets the size on pointerup; a plain click cycles sizes.
  if(btn.dataset.resized==='yes'){delete btn.dataset.resized;return}
  advanceTileSize(card.dataset.widget);
 }else{
  const offset=Number(btn.dataset.layoutShift);
  const current=s.widgets.indexOf(card.dataset.widget);
  moveWidget(current,current+offset);
 }
});
gridEl.addEventListener('dragstart',e=>{
 const grip=e.target.closest('.tile-drag');
 if(!layoutEditing||!grip)return;
 const card=grip.closest('.card');
 if(!card)return;
 layoutDrag=card.dataset.widget;
 e.dataTransfer.effectAllowed='move';
 e.dataTransfer.setData('text/plain',layoutDrag);
 card.classList.add('tile-dragging');
});
gridEl.addEventListener('dragover',e=>{
 if(!layoutEditing||!layoutDrag)return;
 const target=e.target.closest('.card');
 if(target){e.preventDefault();e.dataTransfer.dropEffect='move'}
});
gridEl.addEventListener('drop',e=>{
 if(!layoutEditing||!layoutDrag)return;
 const target=e.target.closest('.card');
 if(target){
  e.preventDefault();
  const from=s.widgets.indexOf(layoutDrag),to=s.widgets.indexOf(target.dataset.widget);
  if(from>=0&&to>=0)moveWidget(from,to);
 }
 layoutDrag=null;gridEl.querySelectorAll('.tile-dragging').forEach(n=>n.classList.remove('tile-dragging'));
});
gridEl.addEventListener('dragend',()=>{
 layoutDrag=null;gridEl.querySelectorAll('.tile-dragging').forEach(n=>n.classList.remove('tile-dragging'));
});
gridEl.addEventListener('keydown',e=>{
 if(!layoutEditing)return;
 const grip=e.target.closest('.tile-drag');
 if(grip&&(e.key==='ArrowUp'||e.key==='ArrowDown')){
  e.preventDefault();const i=s.widgets.indexOf(grip.closest('.card')?.dataset.widget);
  if(i>=0)moveWidget(i,i+(e.key==='ArrowUp'?-1:1));
 }
});
gridEl.addEventListener('pointerdown',e=>{
 if(!layoutEditing||e.button!==0)return;
 const handle=e.target.closest('.tile-resizer');
 if(!handle)return;
 const card=handle.closest('.card'),grid=$('grid');
 if(!card||!grid)return;
 const gridWidth=grid.getBoundingClientRect().width;
 const gap=parseFloat(getComputedStyle(grid).columnGap)||18;
 const unit=(gridWidth-gap*11)/12+gap;
 layoutResize={handle,card,name:card.dataset.widget,startX:e.clientX,startSize:tileWidths[tileSize(card.dataset.widget)],unit,moved:false};
 handle.setPointerCapture(e.pointerId);
 e.preventDefault();
});
gridEl.addEventListener('pointermove',e=>{
 const state=layoutResize;
 if(!state||!layoutEditing)return;
 const delta=e.clientX-state.startX;
 if(Math.abs(delta)<9)return;
 state.moved=true;
 const desired=Math.max(4,Math.min(12,state.startSize+delta/state.unit));
 const closest=Object.keys(tileWidths).reduce((best,k)=>Math.abs(tileWidths[k]-desired)<Math.abs(tileWidths[best]-desired)?k:best,'small');
 if(tileSize(state.name)!==closest)setTileSize(state.name,closest);
});
function finishLayoutResize(){
 const state=layoutResize;if(!state)return;
 // A tap cycles Small → Medium → Wide. Dragging snaps to the closest size.
 // Consume the synthesized click after pointerup so a touch never sizes twice.
 if(!state.moved)advanceTileSize(state.name);
 state.handle.dataset.resized='yes';
 layoutResize=null;
}
gridEl.addEventListener('pointerup',finishLayoutResize);
gridEl.addEventListener('pointercancel',finishLayoutResize);

$('settings').onclick=()=>{panel();$('dlg').showModal()};
$('close').onclick=()=>$('dlg').close();
$('night').onclick=()=>document.body.classList.toggle('dim');
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{alert('Fullscreen unavailable')}};
async function calendarAPI(route,opts={}){const r=await fetch('/api/calendar'+route,{credentials:'same-origin',headers:{'Content-Type':'application/json'},cache:'no-store',...opts});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Calendar API error '+r.status);return d}
async function refreshEcoFlow(force=false){
 try{
  if(!calendarStatus.authenticated){ecoStatus={connected:false,devices:[],fields:{}};ecoData=null;render();return}
  ecoStatus=await calendarAPI('/energy/ecoflow/status');
  if(ecoStatus.connected&&ecoStatus.selected)ecoData=await calendarAPI('/energy/ecoflow/readings'+(force?'?refresh=1':''));
  else ecoData=null;
  ecoError='';
 }catch(e){ecoError=e.message}
 render();
}
async function refreshCalendars(force=false){
 try{
  calendarStatus=await calendarAPI('/status');
  if(calendarStatus.authenticated){
   calendarLists=await calendarAPI('/calendars');
   calendarProviders=await calendarAPI('/provider-config');
   const d=await calendarAPI('/events'+(force?'?refresh=1':''));
   const received=Array.isArray(d.events)?d.events:[];
   const errors=Object.keys(d.errors||{});
   if(received.length||errors.length===0){
    calendarEvents=received;
    if(errors.length===0){
     calendarLastSuccessful=Date.now();calendarStale=false;
     try{sessionStorage.setItem('dx-calendar-lastgood',JSON.stringify({time:calendarLastSuccessful,events:calendarEvents}))}catch{}
    }else calendarStale=true;
   }else calendarStale=true;
   calendarError=errors.length?'Calendar sync failed for: '+errors.join(', '):'Last refreshed: '+new Date(d.refreshedAt||Date.now()).toLocaleTimeString();
  }else{
   calendarStale=true;
   calendarError=calendarStatus.configured?'Calendar Connect is locked. Unlock in Settings → Calendars.':'Calendar Connect needs initial setup.';
  }
 }catch(e){
  calendarStale=true;
  calendarError='Calendar service unavailable: '+e.message;
 }
 render();
 await refreshEcoFlow(force);
 if(force&&tab==='Calendars'&&$('dlg').open)panel();
}

render();refreshPhotos();refreshWeather();loadNFLTeams();refreshNFL();refreshStocks();setInterval(tick,1000);let lastPhotoChange=Date.now();setInterval(()=>{if(photoData?.photos?.length&&!document.hidden&&$('photoSlide')&&Date.now()-lastPhotoChange>=Number(s.photoInterval||20)*1000){photoIndex=(photoIndex+1)%photoData.photos.length;updatePhotoSlide();lastPhotoChange=Date.now()}},1000);refreshCalendars();setInterval(refreshWeather,600000);setInterval(refreshStocks,300000);setInterval(()=>{if(nflData?.isLive||Date.now()-nflLastUpdate>=300000)refreshNFL()},60000);setInterval(()=>{if(s.photoAlbum)refreshPhotos()},30*60000);setInterval(()=>refreshCalendars(),300000);setInterval(()=>{if(token)connect()},60000);
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});:'')+q.price.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:digits})+'</strong><small class="stock-'+trend+'">'+(delta===null?'—':(delta>=0?'+':'')+delta.toFixed(2)+'%')+'</small></div></div>';
 }).join('')+'</div><p class="status">'+esc(marketError||'Quotes may be delayed · Not for trading decisions')+'</p>';
}
if(n==='NFL'){
 if(!nflData)return '<p class="status">'+esc(nflError||'Loading NFL team…')+'</p><p class="status">Choose a team in Settings → NFL.</p>';
 const d=nflData,g=d.game;
 let out='<div class="nfl-heading">'+(d.logo?'<img src="'+esc(d.logo)+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'<span>🏈</span>')+
 '<div><strong>'+esc(d.teamName)+'</strong><small>'+esc(d.record||'Record unavailable')+(d.division?' · '+esc(d.division):'')+'</small></div></div>';
 if(d.divisionRank||d.conferenceRank)out+='<p class="status">'+(d.divisionRank?'Division: '+esc(d.divisionRank):'')+(d.conferenceRank?' · Conference: '+esc(d.conferenceRank):'')+'</p>';
 if(g){
  const away=g.teams.find(t=>!t.home),home=g.teams.find(t=>t.home);
  out+='<div class="nfl-game"><div class="nfl-game-top"><strong>'+esc(g.status.state==='live'?'● LIVE':g.status.state==='final'?'FINAL':'NEXT GAME')+'</strong><small>'+esc(g.status.state==='scheduled'?new Date(g.date).toLocaleString(undefined,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):g.status.detail||'')+'</small></div>'+
  '<div class="nfl-score"><span>'+esc(away?.abbr||'AWAY')+'</span><strong>'+esc(away?.score??'–')+'</strong><span>@</span><strong>'+esc(home?.score??'–')+'</strong><span>'+esc(home?.abbr||'HOME')+'</span></div>'+
  (g.status.state==='live'?'<p class="nfl-live">Live · '+esc(g.status.detail||'Game in progress')+'</p>':'')+'</div>';
 }else out+='<p class="status">No upcoming game available from the current feed.</p>';
 return out+'<p class="status">'+esc(nflError||'NFL data refreshes automatically · Unofficial ESPN feed')+'</p>';
}
if(n==='Services')return '<div class="links">'+String(s.services).split('\n').map(l=>l.split('|')).filter(a=>safeURL(a[1])).map(a=>'<a href="'+esc(safeURL(a[1]))+'" target="_blank" rel="noopener">'+esc(a[0])+' ↗</a>').join('')+'</div>';return ''
}


function localDayKey(d){
 return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function isDisplayAllDay(e){
 if(e.allDay)return true;
 // The calendar source can supply midnight for a voyage itinerary day
 // rather than a deliberate appointment time. This is user-configurable.
 if(s.midnightAsAllDay===false)return false;
 if(!['icloud','google','outlook','microsoft'].includes(String(e.source||'').toLowerCase()))return false;
 const d=new Date(e.date);
 return Number.isFinite(d.getTime())&&d.getHours()===0&&d.getMinutes()===0&&d.getSeconds()===0;
}
function eventDayKey(e){
 if(e.allDay&&/^\d{4}-\d{2}-\d{2}$/.test(String(e.day||'')))return e.day;
 if(e.allDay&&/^\d{4}-\d{2}-\d{2}$/.test(String(e.date)))return e.date;
 const d=new Date(e.date);return Number.isNaN(d.getTime())?'':localDayKey(d);
}
function shortDayLabel(key){
 const d=new Date(key+'T12:00:00');
 return Number.isNaN(d.getTime())?key:d.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
}
function calendarDiagnostics(){
 const imported=Array.isArray(s.events)?s.events:[];
 const connected=Array.isArray(calendarEvents)?calendarEvents:[];
 const remoteEvents=Array.isArray(remote.events)?remote.events:[];
 const combined=[...imported,...connected,...remoteEvents];
 const visible=upcomingCalendarEvents();
 const dates=combined.filter(e=>e?.date&&!Number.isNaN(Date.parse(e.date))).map(e=>eventDayKey(e)).sort();
 return {imported:imported.length,synced:connected.length,remote:remoteEvents.length,total:combined.length,visible:visible.length,
  earliest:dates[0]||'',latest:dates[dates.length-1]||'',authenticated:Boolean(calendarStatus.authenticated),connectedProviders:(calendarStatus.connected||[]).length,
  error:calendarError};
}
function calendarDiagnosticsHTML(){
 const d=calendarDiagnostics();
 const status=d.authenticated?'Connected / unlocked':'Locked or not configured';
 return '<details class="calendar-diagnostics"><summary>Calendar diagnostics</summary>'+
 '<p class="status">Connection: '+esc(status)+' · '+d.connectedProviders+' provider(s)</p>'+
 '<p class="status">Imported: '+d.imported+' · Live sync: '+d.synced+' · Feed: '+d.remote+' · Showing: '+d.visible+'</p>'+
 '<p class="status">Event range: '+esc(d.earliest?shortDayLabel(d.earliest)+' to '+shortDayLabel(d.latest):'No events received')+'</p>'+
 '<p class="status">'+esc(d.error||'No sync status yet')+'</p>'+
 '<p class="status">Only events today or later are shown. The live connector requests the next 35 days.</p>'+
 '<p><button type="button" id="calendarDiagnosticsRefresh">Refresh calendar and diagnostics</button></p></details>';
}
function upcomingCalendarEvents(){
 const now=Date.now(),today=localDayKey(new Date());
 return [...(Array.isArray(s.events)?s.events:[]),...(Array.isArray(remote.events)?remote.events:[]),...calendarEvents]
 .filter(e=>e?.date&&e.title&&!Number.isNaN(new Date(e.date).getTime())&&eventDayKey(e)>=today&&(isDisplayAllDay(e)||new Date(e.date).getTime()>=now-60*60*1000))
 .sort((a,b)=>eventDayKey(a).localeCompare(eventDayKey(b))||Number(isDisplayAllDay(b))-Number(isDisplayAllDay(a))||new Date(a.date)-new Date(b.date));
}
function observedHoliday(date){
 const d=new Date(date.getFullYear(),date.getMonth(),date.getDate());
 const day=d.getDay();
 if(day===6)d.setDate(d.getDate()-1);
 else if(day===0)d.setDate(d.getDate()+1);
 return d;
}
function nthWeekday(year,month,weekday,n){
 const d=new Date(year,month,1);
 return new Date(year,month,1+(7+weekday-d.getDay())%7+7*(n-1));
}
function lastWeekday(year,month,weekday){
 const d=new Date(year,month+1,0);
 return new Date(year,month,d.getDate()-(7+d.getDay()-weekday)%7);
}
function federalHolidays(year){
 const records=[
 ['New Year’s Day',observedHoliday(new Date(year,0,1))],
 ['Martin Luther King Jr. Day',nthWeekday(year,0,1,3)],
 ['Washington’s Birthday',nthWeekday(year,1,1,3)],
 ['Memorial Day',lastWeekday(year,4,1)],
 ['Juneteenth',observedHoliday(new Date(year,5,19))],
 ['Independence Day',observedHoliday(new Date(year,6,4))],
 ['Labor Day',nthWeekday(year,8,1,1)],
 ['Columbus Day',nthWeekday(year,9,1,2)],
 ['Veterans Day',observedHoliday(new Date(year,10,11))],
 ['Thanksgiving',nthWeekday(year,10,4,4)],
 ['Christmas Day',observedHoliday(new Date(year,11,25))]
 ];
 return records.map(([title,date])=>({title,date:localDayKey(date),type:'holiday'}));
}
function birthdayHolidaysHTML(){
 const today=localDayKey(new Date());
 const cutoff=localDayKey(new Date(Date.now()+65*86400000));
 const occasions=[];
 if(s.showBirthdayEvents!==false){
  for(const e of upcomingCalendarEvents()){
   if(!e.title||!(/birthday|anniversary/i.test(e.title+' '+String(e.calendar||''))))continue;
   const date=eventDayKey(e);
   if(date>=today&&date<=cutoff)occasions.push({title:e.title,date,type:/anniversary/i.test(e.title)?'anniversary':'birthday'});
  }
 }
 if(s.showUSHolidays!==false){
  const y=new Date().getFullYear();
  for(const yr of [y,y+1])occasions.push(...federalHolidays(yr));
 }
 const unique=new Set();
 const selected=occasions.filter(e=>{
  if(e.date<today||e.date>cutoff)return false;
  const key=e.date+':'+e.title.toLowerCase();
  if(unique.has(key))return false;unique.add(key);return true;
 }).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,7);
 if(!selected.length)return '<p>No upcoming birthdays or holidays.</p><p class="status">Add a Birthday calendar in Settings → Calendars to see birthdays here.</p>';
 return selected.map(e=>{
  const days=Math.round((new Date(e.date+'T12:00:00')-new Date(today+'T12:00:00'))/86400000);
  const when=days===0?'Today':days===1?'Tomorrow':shortDayLabel(e.date);
  return '<div class="occasion"><span class="occasion-symbol">'+(e.type==='birthday'?'🎂':e.type==='anniversary'?'💝':'🎉')+'</span><div><strong>'+esc(e.title)+'</strong><small>'+esc(when)+'</small></div></div>';
 }).join('')+'<p class="status">Next 65 days · '+(s.showUSHolidays!==false?'U.S. federal holidays':'iCloud calendar events')+'</p>';
}

function parsePhotoAlbum(value){
 try{
  const raw=String(value||'').trim();
  // Apple supports both legacy Shared Album pages and the newer Photos links.
  // Accept a token alone as well, but never fetch URLs directly from user input.
  if(/^[A-Za-z0-9]{8,40}$/.test(raw))return raw;
  const u=new URL(raw);
  if(u.protocol!=='https:')return '';
  let token='';
  if(['www.icloud.com','icloud.com'].includes(u.hostname)&&/^\/sharedalbum\/?$/.test(u.pathname))
   token=decodeURIComponent(u.hash.replace(/^#/,'').split(/[;?]/)[0]);
  else if(u.hostname==='photos.icloud.com'&&/^\/shared\/album\/[A-Za-z0-9]{8,40}\/?$/.test(u.pathname))
   token=u.pathname.split('/')[3];
  return /^[A-Za-z0-9]{8,40}$/.test(token)?token:'';
 }catch{return ''}
}
let photoSwapSequence=0;
function updatePhotoSlide(){
 const img=$('photoSlide');if(!img||!photoData?.photos?.length)return;
 const photos=photoData.photos;
 photoIndex%=photos.length;
 const slide=photos[photoIndex];
 if(img.dataset.src!==slide.url&&img.dataset.pendingSrc!==slide.url){
  const swap=++photoSwapSequence;
  img.dataset.pendingSrc=slide.url;
  const preload=new Image();
  preload.onload=()=>{
   if(swap!==photoSwapSequence||!img.isConnected)return;
   img.src=slide.url;
   img.dataset.src=slide.url;
   delete img.dataset.pendingSrc;
  };
  preload.onerror=()=>{
   if(swap!==photoSwapSequence||!img.isConnected)return;
   delete img.dataset.pendingSrc;
   const status=$('photoCaption');
   if(status)status.textContent='Photo temporarily unavailable';
  };
  preload.src=slide.url;
 }
 if($('photoCaption'))$('photoCaption').textContent=slide.caption||'';
 if($('photoProgress'))$('photoProgress').textContent=(photoIndex+1)+' / '+photos.length;
}
async function refreshPhotos(){
 const token=parsePhotoAlbum(s.photoAlbum);
 if(photoBusy)return;
 if(!token){
  photoData=null;
  photoError=s.photoAlbum?'Unsupported link. Use an iCloud Public Website Shared Album URL from Photos, or paste its album ID.':'';
  const card=$('grid')?.querySelector('.card[data-widget="Photos"]');
  if(card){const content=card.querySelector('.widget-content');if(content)content.innerHTML=widget('Photos');card.dataset.photoState=s.photoAlbum?'empty':'unset';scheduleGridLayout()}
  return;
 }
 photoBusy=true;
 try{
  const response=await fetch('/api/calendar/photos/icloud?album='+encodeURIComponent(token),{cache:'no-store'});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error||('Album service returned HTTP '+response.status));
  if(!Array.isArray(data.photos))throw Error('Invalid response from photo service');
  const previous=photoData?.photos?.[photoIndex]?.url;
  photoData=data;
  photoError=data.photos.length?'':'No usable photo URLs were returned. Confirm the album has images and Public Website is enabled.';
  photoIndex=previous?Math.max(0,data.photos.findIndex(p=>p.url===previous)):0;
 }catch(e){photoData=null;photoError=e.message}
 finally{
  photoBusy=false;
  const photoCard=$('grid')?.querySelector('.card[data-widget="Photos"]');
  const ready=Boolean(photoData?.photos?.length);
  const nextState=ready?'ready':s.photoAlbum?'empty':'unset';
  if(photoCard){
   const content=photoCard.querySelector('.widget-content');
   if(content&&(photoCard.dataset.photoState!==nextState||!ready)){
    content.innerHTML=widget('Photos');
    photoCard.dataset.photoState=nextState;
    scheduleGridLayout();
   }
   updatePhotoSlide();
  }
  if(tab==='Photos'&&$('dlg').open)panel();
 }
}

function refreshLayoutOnly(){
 const grid=$('grid');
 if(!grid)return;
 for(const card of grid.querySelectorAll('.card')){
  const name=card.dataset.widget;
  applyTileSize(card,name);
  const label=card.querySelector('.tile-size-name');if(label)label.textContent=sizeLabels[tileSize(name)];
  const resize=card.querySelector('.tile-resizer');if(resize)resize.setAttribute('aria-label','Resize '+name+': '+sizeLabels[tileSize(name)]);
 }
 scheduleGridLayout();
}
function setTileSize(name,size){
 if(!Object.hasOwn(tileWidths,size)||!names.includes(name))return;
 if(!s.tileSizes||typeof s.tileSizes!=='object'||Array.isArray(s.tileSizes))s.tileSizes={};
 s.tileSizes[name]=size;
 save();refreshLayoutOnly();
}
function advanceTileSize(name){
 const order=['small','medium','large'];
 setTileSize(name,order[(order.indexOf(tileSize(name))+1)%order.length]);
}
function toggleLayoutEditor(force){
 layoutEditing=typeof force==='boolean'?force:!layoutEditing;
 render();
 if(layoutEditing)$('editLayout')?.focus();
}
function resetDashboardLayout(){
 if(!confirm('Reset card order and sizes to the default layout? Hidden cards and your other settings will stay unchanged.'))return;
 s.widgets=[...names];s.tileSizes={};save();render();
}
function moveWidget(from,to){
 if(from<0||to<0||from>=s.widgets.length||to>=s.widgets.length||from===to)return;
 const [item]=s.widgets.splice(from,1);
 s.widgets.splice(to,0,item);
 save();panel();render();
}

function tick(){const d=new Date(),h=d.getHours();$('greeting').textContent='Good '+(h<12?'morning':h<18?'afternoon':'evening')+(s.name?', '+s.name:'');if($('time'))$('time').textContent=d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',...(s.seconds?{second:'2-digit'}:{}),hour12:s.format==='12'});if($('date'))$('date').textContent=d.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'});const next=$('grid')?.querySelector('.next-event-timer');
 if(next){const remaining=new Date(next.dataset.nextEvent).getTime()-Date.now();next.textContent=remaining<=0?'Starting now':remaining<3600000?Math.ceil(remaining/60000)+' min':remaining<86400000?Math.floor(remaining/3600000)+'h '+Math.ceil((remaining%3600000)/60000)+'m':Math.ceil(remaining/86400000)+'d away'}
 const c=$('countdown');if(c){const diff=new Date(c.dataset.date+'T00:00:00')-d;c.textContent=!Number.isFinite(diff)?'Date unavailable':diff<=0?'Departure day / past':Math.floor(diff/86400000)+'d '+Math.floor(diff/3600000)%24+'h '+Math.floor(diff/60000)%60+'m'}}
const ico=c=>c===0?'☀️':c<=2?'🌤️':c===3?'☁️':c<50?'🌫️':c<70?'🌧️':c<80?'❄️':c<85?'🌦️':c<90?'🌨️':'⛈️';
function weatherHTML(){
 const {current:c,daily:d}=weather;
 const days=(d.time||[]).slice(0,7);
 const fmtTime=iso=>iso?new Date(iso).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}):'—';
 const chance=d.precipitation_probability_max?.[0];
 const rain=chance!=null&&Number.isFinite(Number(chance))?Math.round(Number(chance))+'%':'—';
 const currentSummary=weatherDescription(c.weather_code);
 return '<small>'+esc(s.place.name)+'</small>'+
 '<div class="big">'+ico(c.weather_code)+' '+Math.round(c.temperature_2m)+'°'+s.unit+'</div>'+
 '<p>Feels like '+Math.round(c.apparent_temperature)+'° · Humidity '+c.relative_humidity_2m+'%</p>'+
 '<p class="weather-description">'+esc(currentSummary)+'</p>'+
 '<div class="weather-insights"><div><span>☔</span><small>Rain chance</small><strong>'+rain+'</strong></div>'+
 '<div><span>🌅</span><small>Sunrise</small><strong>'+esc(fmtTime(d.sunrise?.[0]))+'</strong></div>'+
 '<div><span>🌇</span><small>Sunset</small><strong>'+esc(fmtTime(d.sunset?.[0]))+'</strong></div></div>'+
 '<div class="forecast-grid" aria-label="Seven day weather forecast">'+days.map((t,i)=>
 '<div class="forecast-day"><small>'+new Date(t+'T12:00:00').toLocaleDateString('en',{weekday:'short'})+
 '</small><span class="forecast-symbol" aria-hidden="true">'+ico(d.weather_code[i])+'</span><span class="forecast-high">'+Math.round(d.temperature_2m_max[i])+'°</span><span class="forecast-low">'+Math.round(d.temperature_2m_min[i])+'°</span><span class="forecast-rain">'+(d.precipitation_probability_max?.[i]!=null&&Number.isFinite(Number(d.precipitation_probability_max[i]))?Math.round(Number(d.precipitation_probability_max[i]))+'% rain':'')+'</span></div>'
 ).join('')+'</div>'+(!s.displayMode?'<p class="status">'+esc(weather.alert||'Checking alerts…')+' · <a href="weather.html">Radar & forecast</a></p>':weather.alert&&weather.alert!=='No active NWS alerts'?'<p class="status" role="status">'+esc(weather.alert)+'</p>':'');
}
function weatherDescription(code){
 if(code===0)return 'Clear skies';
 if(code===1)return 'Mostly clear';
 if(code===2)return 'Partly cloudy';
 if(code===3)return 'Overcast';
 if(code>=45&&code<=48)return 'Foggy';
 if(code>=51&&code<=57)return 'Drizzle expected';
 if(code>=61&&code<=67)return 'Rain expected';
 if(code>=71&&code<=77)return 'Snow expected';
 if(code>=80&&code<=82)return 'Rain showers';
 if(code>=85&&code<=86)return 'Snow showers';
 if(code>=95)return 'Thunderstorms possible';
 return 'Forecast conditions';
}
async function json(url,opts){const r=await fetch(url,opts);if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
async function refreshWeather(){const id=++seq;try{const u=new URL('https://api.open-meteo.com/v1/forecast');Object.entries({latitude:s.place.lat,longitude:s.place.lon,timezone:'auto',temperature_unit:s.unit==='F'?'fahrenheit':'celsius',current:'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code',daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',forecast_days:7}).forEach(([k,v])=>u.searchParams.set(k,v));const w=await json(u);if(id!==seq)return;weather=w;render();try{const a=await json('https://api.weather.gov/alerts/active?point='+s.place.lat.toFixed(4)+','+s.place.lon.toFixed(4));w.alert=a.features?.length?a.features.map(x=>x.properties.event).join(', '):'No active NWS alerts'}catch{w.alert='Weather alerts unavailable'}if(id===seq)render()}catch{if(id===seq){weather=null;render()}}}
async function connect(){if(!s.connect||!token){remote={};render();return}try{const u=new URL(s.connect);if(u.protocol!=='https:')throw Error('HTTPS required');remote=await json(u,{headers:{Authorization:'Bearer '+token},cache:'no-store'});render();$('saved').textContent='Connection updated'}catch(e){remote={};render();$('saved').textContent='Connection failed: '+e.message}}
const tabs=['General','Weather','Clock','Calendars','Music & TV','MyVoyageBoard','Home Energy','Photos','Services','Widgets','Connections','Backup'];
const field=(k,l,type='text')=>'<label>'+l+'</label><input data-key="'+k+'" type="'+type+'" value="'+esc(s[k])+'">';
const select=(k,l,items)=>'<label>'+l+'</label><select data-key="'+k+'">'+items.map(([v,t])=>'<option value="'+v+'" '+(s[k]===v?'selected':'')+'>'+t+'</option>').join('')+'</select>';
function panel(){
$('tabs').innerHTML=tabs.map(t=>'<button data-tab="'+t+'" class="'+(t===tab?'active':'')+'">'+t+'</button>').join('');
const p=$('panel');
if(tab==='General')p.innerHTML=field('name','Your name')+select('theme','Theme',[['dark','Dark'],['light','Light'],['auto','System']])+'<div class="entry"><label><input type="checkbox" data-key="fitScreen" '+(s.fitScreen?'checked':'')+'> Fit dashboard to one screen (no scrolling)</label><p class="status">Automatically resizes the entire dashboard to fit the display. Very small displays or many tiles will make text smaller. Edit Layout temporarily turns fitting off.</p></div>'+'<div class="entry"><label><input type="checkbox" data-key="displayMode" '+(s.displayMode?'checked':'')+'> Display-only mode (wall screen / no touch)</label><p class="status">Hide Clock mode, Radar & forecast, Open MyVoyageBoard, and footer weather links. Active weather alerts still appear. You can turn this off in Settings.</p></div>';
if(tab==='Weather')p.innerHTML=field('zip','City or US ZIP code')+select('unit','Temperature',[['F','Fahrenheit'],['C','Celsius']])+'<p><button id="lookup">Find location</button></p><div id="matches"></div>';
if(tab==='Clock')p.innerHTML=select('format','Time format',[['12','12 hour'],['24','24 hour']])+'<label><input type="checkbox" data-key="seconds" '+(s.seconds?'checked':'')+'> Show seconds</label>';
if(tab==='Calendars'){
let top='<div class="entry"><label><input type="checkbox" data-key="midnightAsAllDay" '+(s.midnightAsAllDay!==false?'checked':'')+'> Show midnight calendar entries as “All day”</label><p class="status">Useful for imported cruise itineraries. Turn off if you have genuine 12:00 AM appointments. Events marked all-day by the provider always display as all-day.</p></div>'+
'<p>Live, read-only calendar syncing. Sign in to your private Digitaloxide Calendar Connect service once, then connect the accounts you want. No file uploads required.</p>';
if(!calendarStatus.configured)top+='<div class="entry"><strong>First-time Calendar Connect setup</strong><p class="status">Find your one-time setup code in Dokploy → Compose → calendar service → Logs. Set a private password here; both setup and connected account settings will be saved on the server.</p><label>One-time setup code from calendar logs</label><input id="calendarSetupCode" type="password" autocomplete="off"><label>Create Calendar Connect password (16+ characters)</label><input id="calendarNewPassword" type="password" autocomplete="new-password"><p><button id="calendarSetup">Save and activate Calendar Connect</button></p></div>';
else if(!calendarStatus.authenticated)top+='<label>Digitaloxide Calendar Connect password</label><input type="password" id="calendarPassword" autocomplete="current-password" placeholder="Dashboard calendar password"><p><button id="calendarLogin">Unlock calendar connections</button></p><p class="status">This is the private Calendar Connect password you saved during initial setup, not your Google, Microsoft or Apple password.</p>';
else {
top+='<div class="row"><b>Calendar sync unlocked · saved on your server</b><div><button id="calendarRefresh">Refresh now</button> <button id="calendarLogout">Lock</button></div></div>';
for(const [provider,label,sub] of [['microsoft','Microsoft Outlook','Outlook.com · Hotmail · Microsoft 365'],['google','Google Calendar','Gmail · Google Workspace'],['icloud','Apple iCloud','iCloud Calendar']]){
const connected=(calendarStatus.connected||[]).includes(provider),available=calendarStatus.available?.[provider];
top+='<div class="entry"><div class="row"><div><strong>'+label+'</strong><div class="status">'+sub+'</div></div><small>'+(connected?'✓ Connected':'Not connected')+'</small></div>';
if(connected){
const info=calendarLists[provider]||{calendars:[],selected:[]};
top+='<p class="status">Choose which calendars appear on Home:</p>'+info.calendars.map(c=>'<label><input type="checkbox" data-calchoice="'+provider+'" data-calid="'+esc(c.id)+'" '+(info.selected.includes(c.id)?'checked':'')+'> '+esc(c.name)+'</label>').join('');
top+='<p><button data-calendar-save="'+provider+'">Save calendars</button> <button data-calendar-disconnect="'+provider+'">Disconnect</button></p>';
}else if(provider==='icloud')top+='<p class="status">Apple iCloud uses CalDAV with an app-specific password instead of OAuth sign-in.</p><label>Apple Account email</label><input id="icloudEmail" type="email" autocomplete="username"><label>App-specific password</label><input id="icloudPassword" type="password" autocomplete="off"><p><button id="icloudConnect">Connect iCloud Calendar</button></p>';
else{
top+='<p><a class="calendar-connect-link" '+(available?'href="/api/calendar/'+provider+'/start"':'href="#" data-unconfigured="'+provider+'"')+'>'+ (provider==='microsoft'?'Sign in with Microsoft':'Sign in with Google') +' →</a></p>';
if(!available)top+='<p class="status">First-time app authorization is required before sign-in can work. Open Advanced setup below to save the app registration details once.</p>';
const cfg=calendarProviders[provider]||{};
top+='<details><summary>Advanced setup · '+label+' app registration</summary><p class="status">Only the dashboard owner completes this once. Your calendar users sign in normally afterward.</p><label>Application client ID</label><input data-calclient="'+provider+'" value="'+esc(cfg.id||'')+'" autocomplete="off"><label>Application client secret</label><input data-calsecret="'+provider+'" type="password" autocomplete="new-password" placeholder="'+(cfg.hasSecret?'Already saved — leave blank to keep':'Required for initial setup')+'"><p><button data-calconfig="'+provider+'">Save app configuration</button></p><small>Authorized callback: '+esc(location.origin)+'/api/calendar/'+provider+'/callback</small></details>';
}
top+='</div>';
}
top+='<p class="status">Events refresh every 5 minutes when this dashboard is open. Connected provider calendars are read-only.</p>';
}
top+='<p class="status" id="calendarMessage">'+esc(calendarError)+'</p>'+calendarDiagnosticsHTML()+'<details><summary>Import an exported .ics file instead</summary>'+[['Google','Google Calendar'],['Outlook','Outlook'],['iCloud','iCloud']].map(([p,l])=>'<label>'+l+' import</label><input type="file" data-calendar-provider="'+p+'" accept=".ics,text/calendar">').join('')+'<p><button id="clearEvents">Clear imported events</button></p></details>';
p.innerHTML=top;
}
if(tab==='Music & TV')p.innerHTML='<p>Apple Music and Apple TV now-playing data require Digitaloxide Connect or a compatible Home Assistant / Mac source. Configure a feed in Connections.</p>';
if(tab==='MyVoyageBoard')p.innerHTML='<p>Enter your voyage and ship. The photo is automatically selected from MyVoyageBoard ship images; no upload needed.</p>'+field('voyageName','Voyage name')+field('voyageDate','Departure date','date')+field('voyageShip','Ship')+'<div id="shipPreview">'+shipPhotoHTML(s.voyageShip,true)+'</div>'+field('voyagePort','Departure port')+'<p class="status">Photo is matched by ship name. If no matching image exists, a placeholder appears.</p>';
if(tab==='Home Energy'){
 let h='<h3>EcoFlow · Automatic monitoring</h3><p class="status">Connect the official EcoFlow Developer API to read a power station. Keys remain encrypted on your private Digitaloxide server; readings refresh every 5 minutes.</p>';
 if(!calendarStatus.authenticated)h+='<p class="status">Unlock Calendar Connect under Settings → Calendars first. Home Energy uses the same private login to protect your device information.</p>';
 else if(!ecoStatus.connected){
 h+='<p>Get your API Access Key and Secret Key from the EcoFlow developer portal. Your normal EcoFlow app password is not used.</p><label>EcoFlow API Access Key</label><input type="password" id="ecoAccess" autocomplete="off"><label>EcoFlow API Secret Key</label><input type="password" id="ecoSecret" autocomplete="off"><p><button id="ecoConnect">Connect EcoFlow</button></p><p class="status">Not all EcoFlow models expose telemetry through the public developer API.</p>';
 }else{
 h+='<div class="row"><strong>EcoFlow connected</strong><button id="ecoRefresh">Refresh readings</button></div>';
 h+='<label>Device</label><select id="ecoDevice">'+(ecoStatus.devices||[]).map(d=>'<option value="'+esc(d.sn)+'" '+(ecoStatus.selected===d.sn?'selected':'')+'>'+esc(d.name)+(d.product?' ('+esc(d.product)+')':'')+'</option>').join('')+'</select>';
 const sensors=ecoData?.sensors||{};
 const keys=Object.keys(sensors).sort();
 h+='<p class="status">Select sensor fields from your model. EcoFlow models expose different data names and units; choose fields that report battery percentage and watts. Values shown are raw API numbers.</p>';
 for(const [metric,label] of [['percent','Battery charge (%)'],['solar','Solar input (W)'],['input','Total input (W)'],['output','Total output (W)'],['load','System load (W)']]){
 const selected=ecoStatus.fields?.[metric]||'';
 h+='<label>'+label+'</label><select data-ecometric="'+metric+'"><option value="">Not mapped</option>'+keys.map(k=>'<option value="'+esc(k)+'" '+(selected===k?'selected':'')+'>'+esc(k)+' = '+esc(sensors[k])+'</option>').join('')+'</select>';
 }
 h+='<p><button id="ecoSave">Save EcoFlow sensor mapping</button> <button id="ecoDisconnect">Disconnect EcoFlow</button></p>';
 if(ecoData?.updatedAt)h+='<p class="status">Last read '+esc(new Date(ecoData.updatedAt).toLocaleString())+' · '+keys.length+' numeric telemetry fields discovered</p>';
 }
 h+='<p class="status">'+esc(ecoError)+'</p><details><summary>Manual backup battery settings</summary>'+field('energyCapacity','Battery capacity (kWh)','number')+field('energyPercent','Battery percentage','number')+field('energyLoad','Home load (W)','number')+field('energySolar','Solar (W)','number')+'</details>';
 p.innerHTML=h;
}
if(tab==='Birthdays & Holidays')p.innerHTML='<h3>Birthdays and holidays</h3><p class="status">Shows events from connected calendars when their title or calendar name contains Birthday or Anniversary, plus optional U.S. federal holidays. It never guesses birthdays.</p><label><input type="checkbox" data-key="showBirthdayEvents" '+(s.showBirthdayEvents!==false?'checked':'')+'> Show calendar birthdays and anniversaries</label><label><input type="checkbox" data-key="showUSHolidays" '+(s.showUSHolidays!==false?'checked':'')+'> Show U.S. federal holidays</label>';
if(tab==='Photos')p.innerHTML='<h3>iCloud Shared Album</h3><p class="status">Paste a Shared Album Public Website URL. Both icloud.com/sharedalbum/#... and photos.icloud.com/shared/album/... links are accepted. No Apple password needed.</p>'+field('photoAlbum','iCloud Shared Album link','url')+select('photoInterval','Photo changes every',[['10','10 seconds'],['20','20 seconds'],['30','30 seconds'],['60','1 minute']])+'<p><button id="photoRefresh">Load / refresh album</button></p><p class="status">'+esc(photoError|| (photoData?.photos?.length?photoData.photos.length+' photos loaded':'Photos rotate automatically when the tile is visible.'))+'</p><p class="status">Apple’s shared-album interface is unofficial and might change. Your album URL is stored only in this browser’s dashboard settings.</p>';
if(tab==='Services')p.innerHTML='<label>Name|URL on each line</label><textarea data-key="services">'+esc(s.services)+'</textarea>';
if(tab==='Widgets')p.innerHTML='<p class="status">Use Edit Layout on the dashboard to drag and resize cards. You can also change their order and size here.</p>'+s.widgets.map((n,i)=>'<div class="row entry widget-sort-row" draggable="true" data-sort-index="'+i+'"><span class="sort-grip" title="Drag to reorder">⠿</span><label><input type="checkbox" data-widget="'+esc(n)+'" '+(!s.hidden.includes(n)?'checked':'')+'> '+esc(n)+'</label><select aria-label="Size for '+esc(n)+'" data-size-widget="'+esc(n)+'" class="widget-size-picker">'+Object.keys(tileWidths).map(size=>'<option value="'+size+'" '+(tileSize(n)===size?'selected':'')+'>'+sizeLabels[size]+'</option>').join('')+'</select><div><button type="button" aria-label="Move '+esc(n)+' up" data-move="'+i+',-1" '+(!i?'disabled':'')+'>↑</button> <button type="button" aria-label="Move '+esc(n)+' down" data-move="'+i+',1" '+(i===s.widgets.length-1?'disabled':'')+'>↓</button></div></div>').join('');
if(tab==='Connections'){p.innerHTML=field('connect','HTTPS connector endpoint')+'<label>Read-only token (memory only; not saved)</label><input id="token" type="password" autocomplete="off"><p><button id="test">Connect / refresh</button> <button id="disconnect">Disconnect</button></p><p class="status">Never enter a personal password or administrator token.</p>';$('token').value=token}
if(tab==='Backup')p.innerHTML='<button id="export">Export settings</button><label>Restore settings</label><input id="restore" type="file" accept=".json">';
}
$('tabs').onclick=e=>{const t=e.target.dataset.tab;if(t){tab=t;panel()}};
$('panel').onchange=async e=>{
const t=e.target,k=t.dataset.key;
if(k){s[k]=t.type==='checkbox'?t.checked:t.value;save();render();if(k==='photoAlbum'){photoData=null;photoIndex=0;refreshPhotos()}if(k==='voyageShip'&&$('shipPreview'))$('shipPreview').innerHTML=shipPhotoHTML(s.voyageShip,true);if(k==='unit')refreshWeather();if(k==='connect'){token='';remote={};render();panel()}}
if(t.dataset.widget){s.hidden=s.hidden.filter(x=>x!==t.dataset.widget);if(!t.checked)s.hidden.push(t.dataset.widget);save();render()}
if(t.dataset.sizeWidget){setTileSize(t.dataset.sizeWidget,t.value)}
if(t.dataset.calendarProvider&&t.files[0]){
 const provider=t.dataset.calendarProvider;
 try{
  const file=t.files[0];
  const raw=(await file.text()).replace(/\r?\n[ \t]/g,'');
  const blocks=raw.split(/BEGIN:VEVENT/i).slice(1);
  const ev=[];
  let skipped=0;
  for(const block of blocks){
   const lines=block.split(/\r?\n/);
   const getValue=label=>{
    const line=lines.find(l=>new RegExp('^'+label+'(?:;[^:]*)?:','i').test(l));
    return line?line.slice(line.indexOf(':')+1).trim():'';
   };
   const title=getValue('SUMMARY').replace(/\\,/g,',').replace(/\\n/gi,' ').replace(/\\;/g,';');
   const rawDate=getValue('DTSTART');
   const match=rawDate.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
   if(!title||!match){skipped++;continue}
   const [,year,month,day,hour,minute,second,utc]=match;
   const allDay=hour===undefined;
   const date=year+'-'+month+'-'+day+(allDay?'T00:00:00':'T'+hour+':'+minute+':'+second+(utc||''));
   if(Number.isNaN(new Date(date).getTime())){skipped++;continue}
   ev.push({title,source:provider,date,allDay,day:allDay?year+'-'+month+'-'+day:undefined});
  }
  if(!ev.length){
   calendarError='No readable events found in '+file.name+'. Your existing calendar entries were preserved. Check the file is a calendar .ics export.';
   $('saved').textContent=calendarError;
   const note=$('calendarMessage');if(note)note.textContent=calendarError;
   return;
  }
  s.events=[...(Array.isArray(s.events)?s.events:[]).filter(e=>e.source!==provider),...ev];
  save();render();panel();
  const message='Imported '+ev.length+' of '+blocks.length+' events from '+file.name+(skipped?' ('+skipped+' unsupported entries skipped).':'')+'.';
  calendarError=message;
  const notice=$('calendarMessage');if(notice)notice.textContent=message;
  const diagnostics=$('panel').querySelector('.calendar-diagnostics');if(diagnostics)diagnostics.open=true;
  const summary=$('panel').querySelector('.calendar-diagnostics .status');if(summary)summary.textContent='Connection: '+(calendarStatus.authenticated?'Connected / unlocked':'Locked or not configured')+' · Imported '+ev.length+' entries';

  $('saved').textContent=calendarError;
 }catch(error){calendarError='Calendar import failed: '+error.message;$('saved').textContent=calendarError}
}
if(t.id==='restore'&&t.files[0]){try{const x=JSON.parse(await t.files[0].text());s={...defaults,...x};if(!Array.isArray(s.widgets)||!Array.isArray(s.hidden)||!Array.isArray(s.events)||!Number.isFinite(s.place?.lat))throw Error();s.widgets=names.filter(n=>s.widgets.includes(n)).sort((a,b)=>x.widgets.indexOf(a)-x.widgets.indexOf(b));token='';remote={};save();render();panel();refreshWeather()}catch{$('saved').textContent='Invalid backup'}}
};
$('panel').onclick=async e=>{
const t=e.target;
if(t.dataset.move){const [i,d]=t.dataset.move.split(',').map(Number);moveWidget(i,i+d)}
if(t.id==='photoRefresh')refreshPhotos();
if(t.dataset.unconfigured){calendarError='Sign-in requires one-time '+(t.dataset.unconfigured==='microsoft'?'Microsoft Entra':'Google Cloud')+' application registration. Open Advanced setup for this provider. The saved registration is reused for future sign-ins.';panel()}
if(t.id==='ecoConnect'){const accessKey=$('ecoAccess')?.value||'',secretKey=$('ecoSecret')?.value||'';try{await calendarAPI('/energy/ecoflow/connect',{method:'POST',body:JSON.stringify({accessKey,secretKey})});ecoError='EcoFlow account connected. Select a device and map its sensors.';await refreshEcoFlow(true);panel()}catch(e){ecoError=e.message;panel()}}
if(t.id==='ecoRefresh'){await refreshEcoFlow(true);panel()}
if(t.id==='ecoSave'){const selected=$('ecoDevice')?.value||'',fields={};for(const el of $('panel').querySelectorAll('select[data-ecometric]'))fields[el.dataset.ecometric]=el.value;try{await calendarAPI('/energy/ecoflow/configure',{method:'POST',body:JSON.stringify({selected,fields})});ecoError='EcoFlow sensor mapping saved';await refreshEcoFlow(true);panel()}catch(e){ecoError=e.message;panel()}}
if(t.id==='ecoDisconnect'&&confirm('Disconnect EcoFlow and delete saved API keys?')){try{await calendarAPI('/energy/ecoflow/disconnect',{method:'POST',body:'{}'});ecoStatus={connected:false,devices:[],fields:{}};ecoData=null;ecoError='EcoFlow disconnected';render();panel()}catch(e){ecoError=e.message;panel()}}
if(t.id==='calendarSetup'){const code=$('calendarSetupCode')?.value||'',password=$('calendarNewPassword')?.value||'';try{await calendarAPI('/setup',{method:'POST',body:JSON.stringify({setupCode:code,password})});await calendarAPI('/login',{method:'POST',body:JSON.stringify({password})});await refreshCalendars(true);calendarError='Calendar Connect is saved and ready. Add Google, Outlook, or iCloud below.';panel()}catch(e){calendarError=e.message;panel()}}
if(t.dataset.calconfig){const provider=t.dataset.calconfig,id=$('panel').querySelector('input[data-calclient="'+provider+'"]')?.value||'',secret=$('panel').querySelector('input[data-calsecret="'+provider+'"]')?.value||'';try{await calendarAPI('/provider-config/'+provider,{method:'POST',body:JSON.stringify({id,secret})});calendarError='Credentials saved for '+provider;await refreshCalendars(true);panel()}catch(e){calendarError=e.message;panel()}}
if(t.id==='calendarLogin'){const pwd=$('calendarPassword')?.value||'';try{await calendarAPI('/login',{method:'POST',body:JSON.stringify({password:pwd})});await refreshCalendars();panel()}catch(e){calendarError=e.message;panel()}}
if(t.id==='calendarLogout'){try{await calendarAPI('/logout',{method:'POST',body:'{}'})}catch{}calendarEvents=[];calendarLists={};await refreshCalendars();render();panel()}
if(t.id==='calendarRefresh'||t.id==='calendarDiagnosticsRefresh'){await refreshCalendars(true);panel()}
if(t.id==='icloudConnect'){const username=$('icloudEmail')?.value||'',password=$('icloudPassword')?.value||'';try{await calendarAPI('/icloud/connect',{method:'POST',body:JSON.stringify({username,password})});await refreshCalendars(true);panel()}catch(e){calendarError=e.message;panel()}}
if(t.dataset.calendarSave){const provider=t.dataset.calendarSave,selected=Array.from($('panel').querySelectorAll('input[data-calchoice="'+provider+'"]:checked')).map(x=>x.dataset.calid);try{await calendarAPI('/calendars/'+provider+'/selection',{method:'POST',body:JSON.stringify({selected})});calendarError='Calendar selection saved';await refreshCalendars(true);panel()}catch(e){calendarError=e.message;panel()}}
if(t.dataset.calendarDisconnect){const provider=t.dataset.calendarDisconnect;if(confirm('Disconnect '+provider+' and remove its saved credentials?')){try{await calendarAPI('/disconnect/'+provider,{method:'POST',body:'{}'});await refreshCalendars(true);panel()}catch(e){calendarError=e.message;panel()}}}
if(t.id==='lookup'){const out=$('matches');out.textContent='Searching…';try{const q=s.zip.trim();let places;if(/^\d{5}$/.test(q)){const z=await json('https://api.zippopotam.us/us/'+q);places=z.places.map(p=>({name:p['place name'],admin1:p.state,latitude:+p.latitude,longitude:+p.longitude}))}else places=(await json('https://geocoding-api.open-meteo.com/v1/search?count=8&name='+encodeURIComponent(q))).results||[];out.replaceChildren();for(const p of places){const b=document.createElement('button');b.textContent=[p.name,p.admin1,p.country].filter(Boolean).join(', ');b.onclick=()=>{s.place={name:b.textContent,lat:p.latitude,lon:p.longitude};localStorage.setItem('weatherLast',JSON.stringify(s.place));save();weather=null;render();refreshWeather();out.textContent='Location selected'};out.append(b)}if(!places.length)out.textContent='No locations found'}catch{out.textContent='Location lookup unavailable'}}
if(t.id==='test'){token=$('token').value;connect()}if(t.id==='disconnect'){token='';remote={};s.connect='';save();panel();render()}if(t.id==='clearEvents'){s.events=[];save();render()}if(t.id==='export'){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([JSON.stringify(s,null,2)],{type:'application/json'}));a.href=u;a.download='digitaloxide-settings.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
};
let draggedWidget=null;
$('panel').addEventListener('dragstart',e=>{
 const row=e.target.closest('.widget-sort-row');
 if(!row)return;
 draggedWidget=Number(row.dataset.sortIndex);
 e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(draggedWidget));
});
$('panel').addEventListener('dragover',e=>{
 const row=e.target.closest('.widget-sort-row');
 if(row&&draggedWidget!==null){e.preventDefault();e.dataTransfer.dropEffect='move'}
});
$('panel').addEventListener('drop',e=>{
 const row=e.target.closest('.widget-sort-row');
 if(row&&draggedWidget!==null){e.preventDefault();moveWidget(draggedWidget,Number(row.dataset.sortIndex))}
 draggedWidget=null;
});
$('panel').addEventListener('dragend',()=>{draggedWidget=null});

$('editLayout').onclick=()=>toggleLayoutEditor();
$('fitScreen').onclick=()=>{s.fitScreen=!s.fitScreen;save();render()};
$('resetLayout').onclick=resetDashboardLayout;
const gridEl=$('grid');
gridEl.addEventListener('click',e=>{
 if(!layoutEditing)return;
 const btn=e.target.closest('.tile-resizer,.tile-step');
 if(!btn||!gridEl.contains(btn))return;
 const card=btn.closest('.card');if(!card)return;
 if(btn.matches('.tile-resizer')){
  // A pointer drag sets the size on pointerup; a plain click cycles sizes.
  if(btn.dataset.resized==='yes'){delete btn.dataset.resized;return}
  advanceTileSize(card.dataset.widget);
 }else{
  const offset=Number(btn.dataset.layoutShift);
  const current=s.widgets.indexOf(card.dataset.widget);
  moveWidget(current,current+offset);
 }
});
gridEl.addEventListener('dragstart',e=>{
 const grip=e.target.closest('.tile-drag');
 if(!layoutEditing||!grip)return;
 const card=grip.closest('.card');
 if(!card)return;
 layoutDrag=card.dataset.widget;
 e.dataTransfer.effectAllowed='move';
 e.dataTransfer.setData('text/plain',layoutDrag);
 card.classList.add('tile-dragging');
});
gridEl.addEventListener('dragover',e=>{
 if(!layoutEditing||!layoutDrag)return;
 const target=e.target.closest('.card');
 if(target){e.preventDefault();e.dataTransfer.dropEffect='move'}
});
gridEl.addEventListener('drop',e=>{
 if(!layoutEditing||!layoutDrag)return;
 const target=e.target.closest('.card');
 if(target){
  e.preventDefault();
  const from=s.widgets.indexOf(layoutDrag),to=s.widgets.indexOf(target.dataset.widget);
  if(from>=0&&to>=0)moveWidget(from,to);
 }
 layoutDrag=null;gridEl.querySelectorAll('.tile-dragging').forEach(n=>n.classList.remove('tile-dragging'));
});
gridEl.addEventListener('dragend',()=>{
 layoutDrag=null;gridEl.querySelectorAll('.tile-dragging').forEach(n=>n.classList.remove('tile-dragging'));
});
gridEl.addEventListener('keydown',e=>{
 if(!layoutEditing)return;
 const grip=e.target.closest('.tile-drag');
 if(grip&&(e.key==='ArrowUp'||e.key==='ArrowDown')){
  e.preventDefault();const i=s.widgets.indexOf(grip.closest('.card')?.dataset.widget);
  if(i>=0)moveWidget(i,i+(e.key==='ArrowUp'?-1:1));
 }
});
gridEl.addEventListener('pointerdown',e=>{
 if(!layoutEditing||e.button!==0)return;
 const handle=e.target.closest('.tile-resizer');
 if(!handle)return;
 const card=handle.closest('.card'),grid=$('grid');
 if(!card||!grid)return;
 const gridWidth=grid.getBoundingClientRect().width;
 const gap=parseFloat(getComputedStyle(grid).columnGap)||18;
 const unit=(gridWidth-gap*11)/12+gap;
 layoutResize={handle,card,name:card.dataset.widget,startX:e.clientX,startSize:tileWidths[tileSize(card.dataset.widget)],unit,moved:false};
 handle.setPointerCapture(e.pointerId);
 e.preventDefault();
});
gridEl.addEventListener('pointermove',e=>{
 const state=layoutResize;
 if(!state||!layoutEditing)return;
 const delta=e.clientX-state.startX;
 if(Math.abs(delta)<9)return;
 state.moved=true;
 const desired=Math.max(4,Math.min(12,state.startSize+delta/state.unit));
 const closest=Object.keys(tileWidths).reduce((best,k)=>Math.abs(tileWidths[k]-desired)<Math.abs(tileWidths[best]-desired)?k:best,'small');
 if(tileSize(state.name)!==closest)setTileSize(state.name,closest);
});
function finishLayoutResize(){
 const state=layoutResize;if(!state)return;
 // A tap cycles Small → Medium → Wide. Dragging snaps to the closest size.
 // Consume the synthesized click after pointerup so a touch never sizes twice.
 if(!state.moved)advanceTileSize(state.name);
 state.handle.dataset.resized='yes';
 layoutResize=null;
}
gridEl.addEventListener('pointerup',finishLayoutResize);
gridEl.addEventListener('pointercancel',finishLayoutResize);

$('settings').onclick=()=>{panel();$('dlg').showModal()};
$('close').onclick=()=>$('dlg').close();
$('night').onclick=()=>document.body.classList.toggle('dim');
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{alert('Fullscreen unavailable')}};
async function calendarAPI(route,opts={}){const r=await fetch('/api/calendar'+route,{credentials:'same-origin',headers:{'Content-Type':'application/json'},cache:'no-store',...opts});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Calendar API error '+r.status);return d}
async function refreshEcoFlow(force=false){
 try{
  if(!calendarStatus.authenticated){ecoStatus={connected:false,devices:[],fields:{}};ecoData=null;render();return}
  ecoStatus=await calendarAPI('/energy/ecoflow/status');
  if(ecoStatus.connected&&ecoStatus.selected)ecoData=await calendarAPI('/energy/ecoflow/readings'+(force?'?refresh=1':''));
  else ecoData=null;
  ecoError='';
 }catch(e){ecoError=e.message}
 render();
}
async function refreshCalendars(force=false){
 try{
  calendarStatus=await calendarAPI('/status');
  if(calendarStatus.authenticated){
   calendarLists=await calendarAPI('/calendars');
   calendarProviders=await calendarAPI('/provider-config');
   const d=await calendarAPI('/events'+(force?'?refresh=1':''));
   const received=Array.isArray(d.events)?d.events:[];
   const errors=Object.keys(d.errors||{});
   if(received.length||errors.length===0){
    calendarEvents=received;
    if(errors.length===0){
     calendarLastSuccessful=Date.now();calendarStale=false;
     try{sessionStorage.setItem('dx-calendar-lastgood',JSON.stringify({time:calendarLastSuccessful,events:calendarEvents}))}catch{}
    }else calendarStale=true;
   }else calendarStale=true;
   calendarError=errors.length?'Calendar sync failed for: '+errors.join(', '):'Last refreshed: '+new Date(d.refreshedAt||Date.now()).toLocaleTimeString();
  }else{
   calendarStale=true;
   calendarError=calendarStatus.configured?'Calendar Connect is locked. Unlock in Settings → Calendars.':'Calendar Connect needs initial setup.';
  }
 }catch(e){
  calendarStale=true;
  calendarError='Calendar service unavailable: '+e.message;
 }
 render();
 await refreshEcoFlow(force);
 if(force&&tab==='Calendars'&&$('dlg').open)panel();
}

render();refreshPhotos();refreshWeather();setInterval(tick,1000);let lastPhotoChange=Date.now();setInterval(()=>{if(photoData?.photos?.length&&!document.hidden&&$('photoSlide')&&Date.now()-lastPhotoChange>=Number(s.photoInterval||20)*1000){photoIndex=(photoIndex+1)%photoData.photos.length;updatePhotoSlide();lastPhotoChange=Date.now()}},1000);refreshCalendars();setInterval(refreshWeather,600000);setInterval(()=>{if(s.photoAlbum)refreshPhotos()},30*60000);setInterval(()=>refreshCalendars(),300000);setInterval(()=>{if(token)connect()},60000);
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});