'use strict';
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const weatherChoices=["Today's Weather",'7-Day Forecast'];
const names=['Clock','Weather','Calendar','Now Playing','MyVoyageBoard','Home Energy','Photos','Birthdays & Holidays','Stocks','Sports','Services'];
const defaults={dashboardTitle:'Digitaloxide',dashboardSubtitle:'Home Command Center',dashboardSubtitleVisible:true,clockInfoLeft:'none',clockInfoRight:'none',eventReminderEnabled:false,eventReminderLead:'30',eventReminderSeconds:'15',eventReminderStyle:'full',eventReminderSound:false,eventReminderAllDay:false,eventReminderRepeat:false,name:'',theme:'dark',format:'12',seconds:true,displayMode:false,fitScreen:false,zip:'Olympia',unit:'F',place:{name:'Olympia, Washington',lat:47.0379,lon:-122.9007},widgets:['Clock','Weather','Calendar','Photos'],hidden:[],tileSizes:{},photoAlbum:'',photoInterval:'20',weatherRotateInterval:'20',midnightAsAllDay:true,showUSHolidays:true,showBirthdayEvents:true,stockSymbols:'AAPL,MSFT,NVDA',stockTickerStyle:'detailed',stockTickerMovement:'scroll',stockTickerSpeed:'medium',stockTickerCharts:true,stockTickerOpen:true,stockTickerRange:true,stockTickerNames:true,showStockCharts:true,stockDisplayCount:'2',stockRotateInterval:'20',nflTeam:'SEA',mlbTeam:'SEA',sportsNFL:true,sportsMLB:true,sportsAutoSeason:true,sportsRotateInterval:'20',experienceBackground:false,experienceMorning:false,experienceMorningSeconds:'45',experienceGameDay:false,experienceReducedMotion:false,services:'Photos|https://photos.digitaloxide.online\nBooks|https://book.digitaloxide.online\nMealie|https://mealie.digitaloxide.online\nTasks|https://todo.digitaloxide.online\nDokploy|https://dokploy.digitaloxide.online\nVault|https://password.digitaloxide.online',events:[],voyageName:'',voyageDate:'',voyageShip:'',voyagePort:'',connect:'',energyCapacity:'5',energyPercent:'',energyLoad:'',energySolar:''};
// Only dedicated displays retain the legacy offline dashboard cache. Account
// dashboards load from the server and never persist personal data in shared browser storage.
const previewRequested=/(?:^|[?&])preview(?:Draft|Profile)=/.test(location.search);
const dedicatedDisplay=!previewRequested&&Boolean(localStorage.getItem('dx-device-token')||localStorage.getItem('dx-display-key'));
let s;try{s=previewRequested?{...defaults}:{...defaults,...JSON.parse(localStorage.getItem(dedicatedDisplay?'dxhome':'dxhome-local')||'{}')}}catch{s={...defaults}}
if(!previewRequested&&!dedicatedDisplay){localStorage.removeItem('dxhome');try{sessionStorage.removeItem('dx-calendar-lastgood')}catch{}}
// Preserve existing widget ordering when new widgets are introduced.
// Upgrade prior NFL widget position, size and visibility without losing layout.
function migrateCardLayout(config){
 const known=['Clock','Weather','Calendar','Now Playing','MyVoyageBoard','Home Energy','Photos','Birthdays & Holidays','Stocks','Sports','Services'];
 const weather=["Today's Weather",'7-Day Forecast'];
 const valid=slots=>Array.isArray(slots)&&slots.length===4&&slots.every(slot=>slot&&Array.isArray(slot.widgets));
 if(!valid(config.tvBrowserSlots)||config.tvBrowserStyle===false){
  const existing=valid(config.tvBrowserSlots)?config.tvBrowserSlots:valid(config.tvSlots)?config.tvSlots:null;
  const order=Array.isArray(config.widgets)?config.widgets:['Clock','Weather','Calendar','Photos'];
  const visible=[...new Set(order.map(w=>w==='NFL'?'Sports':w).filter(w=>known.includes(w)&&!(config.hidden||[]).includes(w)))];
  const slots=Array.from({length:4},(_,id)=>({id,widgets:[],seconds:30}));
  // Classic browser order is authoritative when it was explicitly selected.
  if(config.tvBrowserStyle===false&&Array.isArray(config.widgets))visible.forEach((w,i)=>slots[i%4].widgets.push(w));
  else if(existing)existing.forEach((slot,i)=>{slots[i]={id:i,widgets:[...slot.widgets],seconds:slot.seconds??30}});
  else visible.forEach((w,i)=>slots[i%4].widgets.push(w));
  config.tvBrowserSlots=slots.map(slot=>({...slot,widgets:[...new Set(slot.widgets.flatMap(w=>w==='Weather'?(Number(config.weatherRotateInterval)===0?[weather[1]]:weather):[w]))],seconds:slot.widgets.length===1&&slot.widgets[0]==='Weather'&&Number(config.weatherRotateInterval)>0?Number(config.weatherRotateInterval):slot.seconds}));
 }
 if(!config.tvBrowserSlots)config.tvBrowserSlots=config.tvSlots;
 config.tvSlots=config.tvBrowserSlots.map((slot,id)=>({...slot,id,widgets:[...new Set(slot.widgets.map(w=>weather.includes(w)?'Weather':w))]}));
 config.tvBrowserStyle=true;
 if(typeof config.bottomStripEnabled!=='boolean')config.bottomStripEnabled=true;
 return config;
}
const appearanceThemes={digitaloxide:['#07111f','#132c40','#38bdf8'],midnight:['#000000','#15151b','#b0bfff'],ocean:['#031b35','#075b69','#5eead4'],aurora:['#32234e','#143b45','#c4b5fd'],sunset:['#492635','#69412b','#fdba74'],forest:['#10291e','#34513a','#86efac']};
const validCardHex=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
function cardStyle(el,style={},opacity=10,text='#edf6ff',accent='#38bdf8'){
 const bg=validCardHex(style.backgroundColor)?style.backgroundColor:'#ffffff';
 const alpha=Math.round(Math.max(0,Math.min(100,style.opacity??opacity))*2.55).toString(16).padStart(2,'0');
 const fg=validCardHex(style.textColor)?style.textColor:text;
 const ac=validCardHex(style.accentColor)?style.accentColor:accent;
 el.style.setProperty('--slot-bg',bg+alpha);el.style.setProperty('--slot-fg',fg);
 el.style.setProperty('--slot-title',validCardHex(style.titleColor)?style.titleColor:fg);
 el.style.setProperty('--slot-accent',ac);el.style.setProperty('--slot-border',validCardHex(style.borderColor)?style.borderColor:'#ffffff2b');
}
function migrateSportsLayout(config){
 if(!config||typeof config!=='object')return;
 if(Array.isArray(config.widgets)){
  config.widgets=config.widgets.map(n=>n==='NFL'?'Sports':n);
  config.widgets=[...new Set(config.widgets.filter(n=>names.includes(n)))];
 }
 if(Array.isArray(config.hidden)){
  config.hidden=[...new Set(config.hidden.map(n=>n==='NFL'?'Sports':n))];
 }
 if(config.tileSizes?.NFL&&!config.tileSizes?.Sports){
  config.tileSizes={...config.tileSizes,Sports:config.tileSizes.NFL};
 }
 if(config.tileSizes)delete config.tileSizes.NFL;
 migrateCardLayout(config);
}
migrateSportsLayout(s);
let token='',weather=null,remote={},tab='General',seq=0;
let weatherSlide=0,weatherSlideChangedAt=Date.now();
let calendarPage=0,calendarPageSize=4,calendarPages=1,calendarPageLast=Date.now(),calendarListSignature='';
let voyageSlide=0,voyageLast=Date.now();
let layoutEditing=false,layoutDrag=null,layoutResize=null;
let calendarStatus={configured:false,authenticated:false,available:{},connected:[]},calendarLists={},calendarEvents=[],calendarError='',calendarProviders={};
let calendarLastSuccessful=0,calendarStale=false;

let ecoStatus={connected:false,devices:[],fields:{}},ecoData=null,ecoError='';
let photoData=null,photoError='',photoIndex=0,photoBusy=false;
let marketData=null,marketError='',nflData=null,nflError='',nflTeams=[];
let nflLiveDetail=null,nflLiveBusy=false,nflLiveLastEvent='';
let mlbLiveDetail=null,mlbLiveBusy=false,mlbLiveLastEvent='';
let mlbData=null,mlbError='',mlbTeams=[],mlbLastUpdate=0,sportsLeague='nfl',sportsSwitchedAt=Date.now();
let stockSlideIndex=0,stockLastRotation=Date.now();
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
// One server-controlled dashboard shared across screens. The browser keeps only
// device-specific display choices and a last-known copy for offline operation.
const sharedFields=[
 'dashboardTitle','dashboardSubtitle','dashboardSubtitleVisible','appearanceTheme','cardOpacity','cardAppearance',
 'clockInfoLeft','clockInfoRight','eventReminderEnabled','eventReminderLead','eventReminderSeconds','eventReminderStyle','eventReminderSound','eventReminderAllDay','eventReminderRepeat',
 'name','theme','format','seconds','zip','unit','place','widgets','hidden','tileSizes','tvSlots','tvBrowserSlots','tvBrowserStyle','bottomStripEnabled','bottomStripMode','bottomStripSeconds','stockTickerStyle','stockTickerMovement','stockTickerSpeed','stockTickerCharts','stockTickerOpen','stockTickerRange','stockTickerNames',
 'photoAlbum','photoInterval','weatherRotateInterval','midnightAsAllDay','showUSHolidays','showBirthdayEvents',
 'stockSymbols','showStockCharts','stockDisplayCount','stockRotateInterval','nflTeam','mlbTeam','sportsNFL','sportsMLB','sportsRotateInterval','sportsAutoSeason','experienceBackground','experienceMorning','experienceMorningSeconds','experienceGameDay','experienceReducedMotion','services','events',
 'voyageName','voyageDate','voyageShip','voyagePort',
 'energyCapacity','energyPercent','energyLoad','energySolar'
];
let syncAccountId=null,syncIdentityKnown=false;
let syncRole='none',syncInitialized=false,syncVersion=0,syncUpdatedAt=0,syncConfigTag='';
let syncError='',syncBusy=false,syncDirty=false,syncConflict=false,syncTimer=0,syncApplying=false;
let syncKey=previewRequested?'':localStorage.getItem('dx-display-key')||'';
let pairedDeviceToken=previewRequested?'':localStorage.getItem('dx-device-token')||'',pairData=null,pairPolling=0;
let lastDeviceRevision=-1,lastDeviceRefreshNonce=0,deviceName='Wall Display';
let tvLayoutMode='standard',tvCompact=false,tvAutoExpand=false,tvKeepAwake=false,wakeLockSentinel=null;
let tvButtonVisibility={night:true,full:true,settings:true};
let browserTVColors={backgroundColor:null,textColor:null};
let browserTVSlide=[0,0,0,0],browserTVLast=[0,0,0,0];
let browserTVLayoutSignature='';
let bottomFacts=[],bottomFactCursor=0,bottomStripLast=Date.now(),bottomStripFace=0;
let tickerEpoch=Date.now(),tickerSignature='',tickerPageSize=1,tickerPageStart=0,tickerPageLast=0,tickerMeasureFrame=0;
function bottomStripPresent(){return browserFourCardActive()&&s.bottomStripEnabled===true}
function tickerNumber(value){return value!=null&&Number.isFinite(Number(value))?Number(value):null}
function tickerMoney(value,currency){
 const n=tickerNumber(value);if(n===null)return '—';
 const amount=Math.abs(n).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
 return (n<0?'−':'')+(currency==='USD'?'$':currency?currency+' ':'')+amount;
}
function tickerMarketLabel(state){
 return ({REGULAR:'Market open',PRE:'Pre-market',PREPRE:'Pre-market',POST:'After hours',POSTPOST:'After hours',CLOSED:'Market closed'})[String(state||'').toUpperCase()]||'Status unavailable';
}
function tickerCard(q){
 const detailed=s.stockTickerStyle!=='compact',price=tickerNumber(q.price),prev=tickerNumber(q.previous);
 const change=price!==null&&prev!==null&&prev>0?price-prev:null;
 const pct=change===null?null:change/prev*100,trend=change===null||change===0?'neutral':change>0?'up':'down';
 const movement=change===null?'Change unavailable':(change>0?'▲ +':change<0?'▼ −':'— ')+tickerMoney(Math.abs(change),q.currency)+' ('+(pct>0?'+':'')+pct.toFixed(2)+'%)';
 const stats=[];
 if(detailed&&s.stockTickerOpen!==false)stats.push(['Open',q.openPrice]);
 if(detailed&&s.stockTickerRange!==false)stats.push(['High',q.dayHigh],['Low',q.dayLow]);
 const quoteTime=tickerNumber(q.marketTime);
 const quoteDate=quoteTime!==null&&quoteTime>0?new Date(quoteTime*1000):null;
 const timestamp=quoteDate?(quoteDate.toDateString()!==new Date().toDateString()?quoteDate.toLocaleDateString(undefined,{month:'short',day:'numeric'})+' ':'')+quoteDate.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}):'';
 const status=q.stale?'Saved quote':price===null?'Unavailable':tickerMarketLabel(q.state);
 return '<article class="ticker-card'+(detailed?'':' compact')+'">'+
  '<div class="ticker-name"><b>'+esc(q.symbol||'—')+'</b>'+(s.stockTickerNames!==false&&q.name&&q.name!==q.symbol?'<span>'+esc(q.name)+'</span>':'')+'</div>'+
  '<div class="ticker-main"><div class="ticker-price-line"><b>'+esc(tickerMoney(price,q.currency))+'</b><span class="ticker-change stock-'+trend+'">'+esc(movement)+'</span></div>'+
  (detailed&&s.stockTickerCharts!==false?stockSparkline(q.chart,trend,q.symbol,q.chartDay):'')+'</div>'+
  (stats.length?'<div class="ticker-stats">'+stats.map(([label,v])=>'<span>'+label+' <b>'+esc(tickerMoney(v,q.currency))+'</b></span>').join('')+'</div>':'')+
  '<div class="ticker-quote-status">'+esc(status)+(timestamp?' · '+esc(timestamp):'')+'</div></article>';
}
function tickerReducedMotion(){return s.experienceReducedMotion===true||Boolean(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)}
function tickerIsPaged(){return s.stockTickerMovement==='rotate'||tickerReducedMotion()}
function tickerPageCount(viewport){
 const width=viewport?.clientWidth||window.innerWidth||320;
 const detailed=s.stockTickerStyle!=='compact';
 const cardWidth=detailed?Math.max(218,Math.min(320,window.innerWidth*.17)):Math.max(155,Math.min(230,window.innerWidth*.12));
 return Math.max(1,Math.floor(width/cardWidth));
}
function measureTicker(){
 cancelAnimationFrame(tickerMeasureFrame);
 tickerMeasureFrame=requestAnimationFrame(()=>{
  const viewport=$('browserBottomStrip')?.querySelector('.ticker-viewport'),track=viewport?.querySelector('.ticker-track'),group=track?.querySelector('.ticker-group');
  if(!group||!track||!viewport)return;
  if(tickerIsPaged()){
   const count=tickerPageCount(viewport);if(count!==tickerPageSize){tickerPageSize=count;tickerSignature='';renderBrowserBottomStrip()}
   return;
  }
  track.classList.remove('ticker-moving','ticker-static');track.querySelector('.ticker-copy')?.remove();
  const width=group.scrollWidth;
  track.querySelectorAll('.ticker-copy').forEach(copy=>copy.remove());
  if(width<=0||viewport.clientWidth<=0)return;
  const copies=Math.ceil(viewport.clientWidth/width)+1;
  for(let i=0;i<copies;i++){const copy=group.cloneNode(true);copy.classList.add('ticker-copy');copy.setAttribute('aria-hidden','true');track.append(copy)}
  track.style.setProperty('--ticker-distance',-width+'px');
  const speed=({slow:32,medium:55,fast:84})[s.stockTickerSpeed]||55;
  const duration=width/speed;track.style.animationDuration=duration+'s';
  track.style.animationDelay=-(((Date.now()-tickerEpoch)/1000)%duration)+'s';
  track.classList.add('ticker-moving');
 });
}
function renderBrowserBottomStrip(){
 const active=bottomStripPresent();document.body.classList.toggle('browser-has-fifth-strip',active);
 let node=$('browserBottomStrip');
 if(!active){if(node)node.remove();tickerSignature='';return}
 if(!node){node=document.createElement('section');node.id='browserBottomStrip';node.className='browser-bottom-strip';$('grid').insertAdjacentElement('afterend',node);tickerSignature=''}
 applySlotAppearance(node,4);
 const quotes=marketData?.quotes||[];
 const mode=['stocks','facts','both'].includes(s.bottomStripMode)?s.bottomStripMode:'stocks';
 const showFact=mode==='facts'||(mode==='both'&&bottomStripFace%2===1);
 if(!showFact){
  const paged=tickerIsPaged();
  const visible=paged?quotes.slice(tickerPageStart,tickerPageStart+tickerPageSize):quotes;
  const signature=JSON.stringify([mode,quotes,marketError,s.stockTickerStyle,s.stockTickerMovement,s.stockTickerSpeed,s.stockTickerCharts,s.stockTickerOpen,s.stockTickerRange,s.stockTickerNames,paged,paged?tickerPageStart:0,paged?tickerPageSize:0]);
  if(node.classList.contains('has-stock-ticker')&&signature===tickerSignature)return;
  tickerSignature=signature;node.classList.add('has-stock-ticker');
  const states=[...new Set(quotes.filter(q=>q.price!=null&&!q.stale).map(q=>tickerMarketLabel(q.state)))];
  const label=states.length===1?states[0]:states.length>1?'Mixed market status':quotes.length?'Quotes unavailable':'Waiting for quotes';
  const status=marketError||quotes.some(q=>q.stale||q.price==null)?'Some quotes unavailable · saved prices may be shown':'Quotes may be delayed';
  node.innerHTML='<div class="ticker-heading"><b>MARKET WATCH</b><span>'+esc(label)+'</span><small>'+esc(status)+'</small></div>'+
   '<div class="ticker-viewport">'+(visible.length?'<div class="ticker-track'+(paged?' ticker-static':'')+'"><div class="ticker-group">'+visible.map(tickerCard).join('')+'</div></div>':'<p class="ticker-empty">'+esc(marketError||'Loading market prices…')+'</p>')+'</div>';
  measureTicker();return;
 }
 tickerSignature='';node.classList.remove('has-stock-ticker');
 const eligible=bottomFacts.filter(f=>!/^factfacts/i.test(f.source||''));
 const fact=eligible.length?eligible[bottomFactCursor%eligible.length]:{text:'Octopuses have three hearts.',source:'Offline fact'};
 const label=document.createElement('strong'),content=document.createElement('span');
 label.textContent='DID YOU KNOW?';content.textContent=fact.text;
 if(fact.source)content.title=fact.source;
 node.replaceChildren(label,content);
}
window.addEventListener('resize',measureTicker);
const tickerMotionPreference=window.matchMedia?.('(prefers-reduced-motion: reduce)');
if(tickerMotionPreference?.addEventListener)tickerMotionPreference.addEventListener('change',()=>{tickerSignature='';renderBrowserBottomStrip()});
async function refreshBottomStripFacts(){
 try{const r=await fetch('/api/calendar/public/facts',{cache:'no-store'});if(!r.ok)return;
  const j=await r.json();if(Array.isArray(j.facts)&&j.facts.length)bottomFacts=j.facts.filter(x=>typeof x.text==='string'&&x.text.length<240);renderBrowserBottomStrip();
 }catch{}
}
function rotateBrowserBottomStrip(){
 if(!bottomStripPresent()||document.hidden)return;
 const ms=Math.max(10,Number(s.bottomStripSeconds)||30)*1000;
 const now=Date.now();
 const mode=s.bottomStripMode||'stocks';
 if(mode!=='stocks'&&now-bottomStripLast>=ms){bottomStripLast=now;bottomStripFace++;bottomFactCursor++;renderBrowserBottomStrip()}
 if(tickerIsPaged()&&now-tickerPageLast>=Math.max(10,Number(s.stockRotateInterval)||20)*1000){
  tickerPageLast=now;const count=marketData?.quotes?.length||0;
  if(count>tickerPageSize){tickerPageStart=tickerPageStart+tickerPageSize>=count?0:Math.min(tickerPageStart+tickerPageSize,count-tickerPageSize);renderBrowserBottomStrip();}
 }
}

const previewParams=new URLSearchParams(location.search);
const draftPreviewId=previewParams.get('previewDraft')||'';
const profilePreviewId=previewParams.get('previewProfile')||'';
const isProfilePreview=Boolean(draftPreviewId||profilePreviewId);
let profilePreviewReady=false,profilePreviewError='';
// An admin may preview a saved profile without pairing or modifying the master.
async function loadProfileBrowserPreview(){
 if(draftPreviewId&&!/^[0-9a-f]{32}$/i.test(draftPreviewId))return;
 if(!draftPreviewId&&!/^[0-9a-f]{24}$/i.test(profilePreviewId))return;
 try{
  let profile;
  if(draftPreviewId){
   const response=await fetch('/api/calendar/dashboard-profiles/draft-preview/'+encodeURIComponent(draftPreviewId),{credentials:'same-origin',cache:'no-store'});
   if(!response.ok){
    const data=await response.json().catch(()=>({}));
    throw Error(data.error||'Draft preview unavailable (HTTP '+response.status+')');
   }
   profile=await response.json();
  }else{
   const response=await fetch('/api/calendar/dashboard-profiles',{credentials:'same-origin',cache:'no-store'});
   if(!response.ok)throw Error(response.status===401?'Sign in to the Admin Portal first':'Profile lookup failed (HTTP '+response.status+')');
   const data=await response.json();
   profile=(data.profiles||[]).find(p=>p.id===profilePreviewId);
   if(!profile)throw Error('This dashboard profile no longer exists');
  }
  s={...s,...profile.settings,tvBrowserStyle:profile.settings.tvBrowserStyle===true,tvSlots:profile.settings.tvSlots||[],tvBrowserSlots:profile.settings.tvBrowserSlots};
  migrateSportsLayout(s);s.fitScreen=previewParams.get('fitPreview')==='1';s.displayMode=true;
  if(s.tvBrowserStyle)tvButtonVisibility={night:false,full:false,settings:false};
  browserTVColors={
   backgroundColor:profile.appearance?.backgroundColor||'#07111F',
   textColor:profile.appearance?.textColor||'#EDF6FF'
  };
  browserTVSlide=[0,0,0,0];browserTVLast=[0,0,0,0];
  browserTVLayoutSignature='';
  profilePreviewReady=true;profilePreviewError='';calendarStatus.authenticated=true;
  document.title=profile.name+' · Digitaloxide Browser Preview';
  render();updateSharedSyncBadge();
  refreshWeather();refreshPhotos();refreshNFL();refreshMLB();refreshStocks();refreshCalendars();
 }catch(error){
  profilePreviewError=error.message;
  const grid=$('grid');
  if(grid)grid.innerHTML='<section class="card"><h2>Profile preview unavailable</h2><p>'+esc(profilePreviewError)+'</p><p><a href="/admin#profiles">Open Dashboard Profile Studio</a></p></section>';
  updateSharedSyncBadge();
 }
}

function browserFourCardActive(){
 return Boolean(s.tvBrowserStyle===true&&Array.isArray(s.tvSlots)&&s.tvSlots.length===4);
}
function browserTVSlots(){
 const slots=s.tvBrowserSlots||s.tvSlots;
 if(!Array.isArray(slots)||slots.length!==4)return [];
 return slots.map(slot=>({
  widgets:Array.isArray(slot?.widgets)?[...new Set(slot.widgets.filter(w=>names.includes(w)||weatherChoices.includes(w)))]:[],
  seconds:Math.max(0,Math.min(3600,Number(slot?.seconds)||0))
 }));
}
function browserTVRefreshTheme(){
 const active=browserFourCardActive();
 document.body.classList.toggle('browser-apple-tv',active);
 if(!active){document.body.style.removeProperty('--tv-profile-bg');document.body.style.removeProperty('--tv-profile-fg');return}
 const light=s.theme==='light'||s.theme==='auto'&&matchMedia('(prefers-color-scheme: light)').matches;
 document.body.style.setProperty('--tv-profile-bg',browserTVColors.backgroundColor||(light?'#F4F7FB':'#07111F'));
 document.body.style.setProperty('--tv-profile-fg',browserTVColors.textColor||(light?'#172435':'#EDF6FF'));
 const theme=appearanceThemes[s.appearanceTheme],base=browserTVColors.backgroundColor||(theme?.[0]||(light?'#F4F7FB':'#07111F'));
 document.body.style.setProperty('--tv-profile-bg',base);
 document.body.style.setProperty('--dashboard-surface',theme&&base.toLowerCase()===theme[0]?'linear-gradient(135deg,'+theme[0]+','+theme[1]+')':base);
 document.body.style.setProperty('--dashboard-accent',theme?.[2]||(light?'#0878bd':'#38bdf8'));
}
function browserTVChooseCards(){
 const slots=browserTVSlots(),used=new Set();
 return slots.map((slot,index)=>{
  const widgets=slot.widgets.filter(w=>w!=='Sports'||!sportsOffseasonHidden());
  if(!widgets.length)return null;
  const start=browserTVSlide[index]%widgets.length;
  for(let k=0;k<widgets.length;k++){
   const selected=widgets[(start+k)%widgets.length];
   if(!used.has(selected)){used.add(selected);return selected}
  }
  return null; // No duplicates: clock/photo/widget DOM IDs must remain unique.
 });
}
function rotateBrowserTV(){
 if(!browserFourCardActive()||document.hidden)return;
 const now=Date.now(),slots=browserTVSlots();
 let updated=false;
 for(let i=0;i<4;i++){
  if(!slots[i].seconds||slots[i].widgets.length<2)continue;
  if(!browserTVLast[i]){browserTVLast[i]=now;continue}
  if(now-browserTVLast[i]>=slots[i].seconds*1000){
   browserTVSlide[i]=(browserTVSlide[i]+1)%slots[i].widgets.length;
   browserTVLast[i]=now;updated=true;
  }
 }
 if(updated)render();
}

let syncHasDisplayKey=false;
let syncNewDisplayKey='';
let lastDisplayDataFetch=0;
function sharedSnapshot(){
 const out={};
 for(const field of sharedFields)out[field]=s[field];
 return out;
}
function reportSyncStatus(message){
 const output=$('saved');if(output)output.textContent=message;
}
function cacheDashboardLocally(){
 if(pairedDeviceToken||syncKey)localStorage.setItem('dxhome',JSON.stringify(s));
 else if(syncIdentityKnown&&syncRole==='none')localStorage.setItem('dxhome-local',JSON.stringify(s));
}
function save(){
 if(isProfilePreview)return; // No writes to localStorage or the server from a preview.
 cacheDashboardLocally();
 if(!syncApplying&&syncRole==='admin'&&syncInitialized){
  syncDirty=true;
  clearTimeout(syncTimer);
  syncTimer=setTimeout(()=>writeSharedSettings(),800);
  reportSyncStatus('Saving to Digitaloxide server…');
 }else if(syncRole==='display')reportSyncStatus('Read-only display · local display settings saved');
 else reportSyncStatus(syncRole==='admin'?'Saved locally · publish your layout in Dashboard Sync':'Saved on this device');
}
async function syncRequest(route,options={}){
 const headers={'Content-Type':'application/json'};
 if(syncAccountId&&syncRole==='admin')headers['X-Digitaloxide-Account']=syncAccountId;
 if(syncKey)headers['X-Digitaloxide-Display-Key']=syncKey;
 if(pairedDeviceToken)headers['X-Digitaloxide-Device-Token']=pairedDeviceToken;
 const response=await fetch('/api/calendar/dashboard-sync/'+route,{
  method:options.method||'GET',credentials:'same-origin',cache:'no-store',
  headers, ...(options.body!==undefined?{body:JSON.stringify(options.body)}:{})
 });
 const result=await response.json().catch(()=>({}));
 if(!response.ok){const err=new Error(result.error||('Server returned HTTP '+response.status));err.status=response.status;throw err}
 return result;
}
function applySharedSettings(config,version,updatedAt){
 if(!config||typeof config!=='object'||Array.isArray(config))return;
 const previous={photoAlbum:s.photoAlbum,weatherRotateInterval:s.weatherRotateInterval,stockSymbols:s.stockSymbols,stockDisplayCount:s.stockDisplayCount,stockRotateInterval:s.stockRotateInterval,nflTeam:s.nflTeam,mlbTeam:s.mlbTeam,sportsNFL:s.sportsNFL,sportsMLB:s.sportsMLB,sportsAutoSeason:s.sportsAutoSeason,sportsRotateInterval:s.sportsRotateInterval,zip:s.zip,unit:s.unit,place:JSON.stringify(s.place)};
 const before=JSON.stringify(sharedSnapshot());
 const previousTV=JSON.stringify(s.tvBrowserSlots||s.tvSlots||[])+'|'+String(s.tvBrowserStyle||false);
 syncApplying=true;
 try{
  for(const field of sharedFields){
   if(Object.hasOwn(config,field))s[field]=config[field];
   else if(Object.hasOwn(defaults,field))s[field]=defaults[field];
   else delete s[field];
  }
  migrateSportsLayout(s);
  if(previousTV!==JSON.stringify(s.tvBrowserSlots||s.tvSlots||[])+'|'+String(s.tvBrowserStyle||false)){
   browserTVSlide=[0,0,0,0];browserTVLast=[0,0,0,0];browserTVLayoutSignature='';
  }
  // Device-only preferences retain their own setting across updates.
  const order=Array.isArray(s.widgets)?s.widgets.filter(n=>names.includes(n)):[];
  s.widgets=[...new Set([...order,...names.filter(n=>!order.includes(n))])];
  cacheDashboardLocally();
  syncVersion=version;syncUpdatedAt=updatedAt;
  syncInitialized=true;syncError='';
 }finally{syncApplying=false}
 if(before!==JSON.stringify(sharedSnapshot())){
  render();
  if(previous.weatherRotateInterval!==s.weatherRotateInterval){weatherSlide=0;weatherSlideChangedAt=Date.now();changeWeatherSlide(0)}
  if(previous.photoAlbum!==s.photoAlbum){photoData=null;refreshPhotos()}
  if(previous.stockSymbols!==s.stockSymbols){stockSlideIndex=0;stockLastRotation=Date.now();marketData=null;tickerPageStart=0;renderBrowserBottomStrip();refreshStocks()}
  if(previous.stockDisplayCount!==s.stockDisplayCount||previous.stockRotateInterval!==s.stockRotateInterval){stockSlideIndex=0;stockLastRotation=Date.now();replaceWidgetOnly('Stocks')}
  if(previous.nflTeam!==s.nflTeam){nflData=null;refreshNFL()}
  if(previous.mlbTeam!==s.mlbTeam){mlbData=null;refreshMLB()}
  if(previous.sportsNFL!==s.sportsNFL||previous.sportsMLB!==s.sportsMLB||previous.sportsAutoSeason!==s.sportsAutoSeason||previous.sportsRotateInterval!==s.sportsRotateInterval){sportsSwitchedAt=Date.now();updateSportsVisibility()}
  if(previous.zip!==s.zip||previous.unit!==s.unit||previous.place!==JSON.stringify(s.place))refreshWeather();
  refreshSmartExperience();
 }
}
async function refreshSharedSync(){
 if(isProfilePreview)return; // Preview is read-only; never replace its data with the shared master.
 if(syncBusy||syncDirty)return;
 syncBusy=true;
 try{
  const status=await syncRequest('status');
  if(syncIdentityKnown&&(syncAccountId!==status.accountId||syncRole!==status.role)){
   if(pairedDeviceToken||syncKey){localStorage.removeItem('dxhome')}
   location.reload();return;
  }
  const firstIdentity=!syncIdentityKnown;syncIdentityKnown=true;syncAccountId=status.accountId||null;
  syncRole=status.role||'none';syncInitialized=Boolean(status.initialized);
  if(firstIdentity&&syncRole==='admin'){const localLayout={fitScreen:s.fitScreen,displayMode:s.displayMode};s={...defaults,...localLayout};render();refreshCalendars();}
  if(syncRole==='display'&&layoutEditing){layoutEditing=false;render()}
  syncHasDisplayKey=Boolean(status.hasDisplayKey);
  if(status.deviceControls)applyRemoteControls(status.deviceControls);
  const newTag=status.syncTag||('master:'+status.revision);
  if(syncRole!=='none'&&syncInitialized&&!syncConflict&&(newTag!==syncConfigTag||!syncUpdatedAt)){
   const doc=await syncRequest('settings');
   applySharedSettings(doc.settings,doc.revision,doc.updatedAt);
   syncConfigTag=doc.syncTag||('master:'+doc.revision);
  }
  if(syncRole==='display'&&syncInitialized&&Date.now()-lastDisplayDataFetch>=300000){lastDisplayDataFetch=Date.now();refreshCalendars()};
  if(syncRole==='none')syncError=syncInitialized?'Pair this display or sign in through Settings → Calendars.':'Sign in to your account to publish your dashboard.';
  else if(!syncConflict)syncError='';
 }catch(e){syncError='Server sync unavailable; using last saved settings: '+e.message}
 finally{
  syncBusy=false;
  updateSharedSyncBadge();
  if(tab==='Dashboard Sync'&&$('dlg')?.open&&!$('displayPairKey')?.matches(':focus'))panel();
 }
}
async function writeSharedSettings(force=false){
 if(syncBusy){syncDirty=true;return}
 if(syncRole!=='admin'||!syncInitialized)return;
 syncBusy=true;syncDirty=false;
 try{
  const data=await syncRequest('settings',{method:'PUT',body:{revision:syncVersion,settings:sharedSnapshot()}});
  syncVersion=data.revision;syncConfigTag=data.syncTag||('master:'+data.revision);syncUpdatedAt=data.updatedAt;syncError='';syncConflict=false;
  reportSyncStatus('Saved to Digitaloxide server');
 }catch(e){
  syncConflict=e.status===409;
  syncError=syncConflict?'Another administrator changed the layout. Use Load server layout or Replace server layout in Dashboard Sync.':('Unable to save shared layout: '+e.message);
  if(e.status===401){syncRole='none';syncDirty=false;syncError='Administrator session expired. Sign in through the account portal to continue syncing.'}
  else if(!syncConflict&&e.status!==400)syncDirty=true;
  reportSyncStatus(syncError);
 }finally{
  syncBusy=false;updateSharedSyncBadge();
  if(tab==='Dashboard Sync'&&$('dlg')?.open)panel();
  if(syncDirty&&syncRole==='admin'&&!syncConflict)syncTimer=setTimeout(()=>writeSharedSettings(),6000);
 }
}
async function publishThisDashboard(overwrite=false){
 if(syncRole!=='admin')return;
 if(overwrite&&!confirm('Replace the server dashboard settings for every screen with this device’s current layout?'))return;
 try{
  const current=await syncRequest('status');
  if(current.initialized&&!overwrite){syncError='Server already has a dashboard. Load it or choose Replace shared dashboard.';panel();return}
  const data=await syncRequest('settings',{method:'PUT',body:{revision:current.revision,settings:sharedSnapshot()}});
  syncInitialized=true;syncVersion=data.revision;syncConfigTag=data.syncTag||('master:'+data.revision);syncUpdatedAt=data.updatedAt;syncError='';syncConflict=false;syncDirty=false;
  reportSyncStatus('Published shared dashboard');
  panel();
 }catch(e){syncError='Publish failed: '+e.message;panel()}
}
async function joinDisplay(){
 const entered=$('displayPairKey')?.value.trim()||'';
 if(!/^[a-f0-9]{64}$/i.test(entered)){syncError='Paste the 64-character read-only display key from your admin screen.';panel();return}
 const prior=syncKey;
 syncKey=entered;
 try{
  const status=await syncRequest('status');
  if(status.role!=='display')throw Error('Invalid display key');
  localStorage.setItem('dx-display-key',entered);
  syncRole=status.role;
  syncVersion=0;syncConfigTag='';syncDirty=false;
  await refreshSharedSync();
  reportSyncStatus('Display paired with Digitaloxide server');
 }catch(e){syncKey=prior;syncError='Pairing failed: '+e.message;panel()}
}
async function createDisplayKey(){
 try{
  const data=await syncRequest('display-key',{method:'POST'});
  // The key is displayed in this session only. The server retains only its hash.
  syncNewDisplayKey=data.displayKey;
  syncHasDisplayKey=true;syncError='A new key was created. Any old display keys are now invalid.';
  panel();
 }catch(e){syncError='Could not create display key: '+e.message;panel()}
}
async function revokeDisplayKey(){
 if(!confirm('Revoke the shared display key? Existing wall screens will lose server access until paired again.'))return;
 try{await syncRequest('display-key',{method:'DELETE'});syncHasDisplayKey=false;syncNewDisplayKey='';syncError='Display key revoked';panel()}
 catch(e){syncError=e.message;panel()}
}

function applyTVButtonVisibility(){
 for(const [id,visible] of Object.entries(tvButtonVisibility)){
  const button=$(id);
  if(button)button.hidden=!visible;
 }
}
function applyTVLayout(){
 document.body.classList.toggle('tv-optimized',tvLayoutMode==='tv');
 document.body.classList.toggle('tv-minimal',tvLayoutMode==='minimal');
 document.body.classList.toggle('tv-compact',tvLayoutMode==='tv'&&tvCompact);
 document.body.classList.toggle('tv-auto-expand',tvLayoutMode==='tv'&&tvAutoExpand);
}
async function syncTVWakeLock(){
 if(!tvKeepAwake||document.hidden){
  if(wakeLockSentinel){try{await wakeLockSentinel.release()}catch(e){}wakeLockSentinel=null}
  return;
 }
 if(wakeLockSentinel||!navigator.wakeLock||typeof navigator.wakeLock.request!=='function')return;
 try{
  wakeLockSentinel=await navigator.wakeLock.request('screen');
  wakeLockSentinel.addEventListener('release',function(){wakeLockSentinel=null});
 }catch(e){wakeLockSentinel=null}
}
document.addEventListener('visibilitychange',function(){syncTVWakeLock()});
function applyRemoteControls(controls){
 if(isProfilePreview||!controls||typeof controls!=='object')return;
 const revision=Number(controls.revision)||0;
 const nonce=Number(controls.refreshNonce)||0;
 if(lastDeviceRevision<0){lastDeviceRefreshNonce=nonce}
 else if(nonce!==lastDeviceRefreshNonce){location.reload();return}
 lastDeviceRefreshNonce=nonce;
 if(revision===lastDeviceRevision)return;
 lastDeviceRevision=revision;
 tvLayoutMode=['standard','tv','minimal'].includes(controls.layoutMode)?controls.layoutMode:(/living\s*room\s*tv/i.test(deviceName)?'tv':'standard');
 tvCompact=typeof controls.compactSpacing==='boolean'?controls.compactSpacing:tvLayoutMode==='tv';
 tvAutoExpand=typeof controls.autoExpand==='boolean'?controls.autoExpand:tvLayoutMode==='tv';
 tvKeepAwake=controls.keepAwake===true;
 browserTVColors={backgroundColor:/^#[a-f\d]{6}$/i.test(controls.backgroundColor||'')?controls.backgroundColor:null,textColor:/^#[a-f\d]{6}$/i.test(controls.textColor||'')?controls.textColor:null};
 tvButtonVisibility={night:controls.showNightButton!==false,full:controls.showFullscreenButton!==false,settings:controls.showSettingsButton!==false};
 applyTVButtonVisibility();
 applyTVLayout();browserTVRefreshTheme();syncTVWakeLock();
 // These are device-local preferences driven only by its administrator.
 for(const prop of ['fitScreen','displayMode'])if(typeof controls[prop]==='boolean')s[prop]=controls[prop];
 cacheDashboardLocally();
 document.body.classList.toggle('remote-night-clock',Boolean(controls.nightClock));
 if(controls.nightClock)hideMorningBriefing();
 render();
 refreshGameTakeover();
 tick();
}
async function heartbeatDisplay(){
 if(isProfilePreview||!pairedDeviceToken)return;
 try{
  const response=await fetch('/api/calendar/display/heartbeat',{method:'POST',credentials:'same-origin',cache:'no-store',
   headers:{'Content-Type':'application/json','X-Digitaloxide-Device-Token':pairedDeviceToken},
   body:JSON.stringify({width:screen.width,height:screen.height})});
  if(response.status===401){localStorage.removeItem('dx-device-token');localStorage.removeItem('dxhome');pairedDeviceToken='';location.reload();return}
  if(!response.ok)return;
  const data=await response.json();
  deviceName=data.name||deviceName;
  applyRemoteControls(data.controls);
 }catch{}
}
async function beginTvPairing(){
 try{
  const response=await fetch('/api/calendar/display/pair/start',{method:'POST',credentials:'same-origin',
   headers:{'Content-Type':'application/json'},body:'{}'});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Unable to start pairing');
  pairData=data;showTvPairing();clearInterval(pairPolling);
  pairPolling=setInterval(checkTvPairing,3500);
 }catch(e){alert('Could not start TV pairing: '+e.message)}
}
function showTvPairing(){
 const overlay=$('tvPairOverlay');if(!overlay||!pairData)return;
 overlay.hidden=false;
 $('tvPairCode').textContent=pairData.code.slice(0,3)+' '+pairData.code.slice(3);
 $('tvPairMessage').textContent='Open dashboard.digitaloxide.online/admin on your phone or computer, sign in, and approve this code.';
}
async function checkTvPairing(){
 if(!pairData)return;
 if(Date.now()>=pairData.expiresAt){clearInterval(pairPolling);pairPolling=0;$('tvPairMessage').textContent='Code expired. Select New code to try again.';return}
 try{
  const response=await fetch('/api/calendar/display/pair/status/'+encodeURIComponent(pairData.pairId),{
   cache:'no-store',headers:{'X-Digitaloxide-Pair-Secret':pairData.pairSecret}});
  const result=await response.json();
  if(result.status!=='approved'||!result.deviceToken)return;
  pairedDeviceToken=result.deviceToken;localStorage.setItem('dx-device-token',pairedDeviceToken);
  // A per-device credential replaces the old shared display key, so removing
  // this TV in Admin actually revokes its access.
  syncKey='';localStorage.removeItem('dx-display-key');
  pairData=null;clearInterval(pairPolling);pairPolling=0;$('tvPairOverlay').hidden=true;
  syncVersion=0;syncConfigTag='';syncUpdatedAt=0;await refreshSharedSync();await heartbeatDisplay();
 }catch{}
}
function updateSharedSyncBadge(){
 const el=$('syncStatus');if(!el)return;
 const label=profilePreviewReady?'Preview · '+(draftPreviewId?'Unsaved draft':'Saved profile'):syncRole==='admin'?'Shared · Admin':syncRole==='display'?'Shared · Display':syncError.startsWith('Server sync unavailable')?'Offline · Local':'Local only';
 el.textContent=label;el.title=syncError||'Dashboard configuration synchronization';
}
function sharedSyncPanel(){
 const date=syncUpdatedAt?new Date(syncUpdatedAt).toLocaleString():'Not published';
 let top='<h3>Shared Dashboard Sync</h3><p><a href="/admin" target="_blank" rel="noopener">Open Remote Display Manager ↗</a></p><p class="status">Use one master layout for every screen. The wall display can read settings but cannot change them. This device keeps its own Fit to Screen and Display-only mode.</p>'+
  '<div class="sync-summary"><strong>'+esc(syncRole==='admin'?'Administrator':syncRole==='display'?'Paired wall display':'Not connected')+'</strong><small>Server updated: '+esc(date)+'</small><small>'+esc(syncError||'Checking every 15 seconds without reloading the page')+'</small></div>'+
  '<p><button type="button" id="syncRefresh">Check for updates</button></p>';
 if(syncRole==='admin'){
  if(!syncInitialized)top+='<p class="status">No shared dashboard has been published. Start from this screen to keep your current customized layout.</p><p><button type="button" id="syncPublish">Publish this dashboard as master</button></p>';
  else top+='<p><button type="button" id="syncReplace">Replace server layout with this screen</button> <button type="button" id="syncLoad">Load server layout</button></p><p class="status">Changes on this administrator screen are saved to the server automatically.</p>';
  top+='<h3>Wall-display access</h3><p class="status">Create a read-only access key. Enter it once on each wall screen. The key permits viewing dashboard settings, including your public photo album link and manually entered events, but not changing calendar credentials.</p>'+
   '<p><button type="button" id="syncCreateKey">'+(syncHasDisplayKey?'Replace display key':'Create display key')+'</button> '+(syncHasDisplayKey?'<button type="button" id="syncRevokeKey">Revoke display key</button>':'')+'</p>'+
   (syncNewDisplayKey?'<div class="sync-key"><p class="status">Copy this key now. It will not be shown again after you reload the page.</p><code>'+esc(syncNewDisplayKey)+'</code><button type="button" id="syncCopyKey">Copy display key</button></div>':'');
 }else if(syncRole==='display'){
  top+='<p class="status">This display is read-only. Layout updates from your administrator screen appear automatically.</p><p><button type="button" id="syncUnpair">Disconnect this display</button></p>';
 }else{
  top+='<p class="status">To manage this screen remotely, select Pair this screen and approve the six-digit code at /admin. Existing long-key pairing is still supported.</p><p><button id="beginTvPairing" type="button">Pair this screen</button></p>'+
  '<label>Read-only display key</label><input id="displayPairKey" type="password" spellcheck="false" autocomplete="off" placeholder="Paste the key from administrator screen">'+
  '<p><button type="button" id="syncJoin">Connect this display</button></p>';
 }
 return top;
}

const safeURL=x=>{try{const u=new URL(x);return /^https?:$/.test(u.protocol)?u.href:''}catch{return ''}};
const tileWidths={small:4,medium:6,large:12};
const sizeLabels={small:'Small',medium:'Medium',large:'Wide'};
function tileSize(name){const chosen=s.tileSizes?.[name];return Object.hasOwn(tileWidths,chosen)?chosen:'medium'}
function applyTileSize(card,name){card.dataset.tileSize=tileSize(name);card.style.gridColumn='span '+tileWidths[tileSize(name)]}
function layoutControlsHTML(name){return '<div class="tile-editor"><span class="tile-drag" draggable="true" role="button" tabindex="0" aria-label="Drag '+esc(name)+' to reorder" title="Drag to move">⠿ Move</span><span class="tile-size-name">'+sizeLabels[tileSize(name)]+'</span><button class="tile-step" data-layout-shift="-1" aria-label="Move '+esc(name)+' up">↑</button><button class="tile-step" data-layout-shift="1" aria-label="Move '+esc(name)+' down">↓</button><button class="tile-resizer" data-tile-resize title="Drag to resize, or click to cycle sizes" aria-label="Resize '+esc(name)+': '+sizeLabels[tileSize(name)]+'. Drag or click to change">↘</button></div>'}
const widgetIcons={'Clock':'◷','Weather':'☁',"Today's Weather":'☀','7-Day Forecast':'☁','Calendar':'▦','Now Playing':'♫','MyVoyageBoard':'⚓','Home Energy':'ϟ','Services':'▦','Photos':'▧','Birthdays & Holidays':'🎂','Stocks':'↗','Sports':'🏆'};
const SPORT_LEAD_TIME=21*86400000, SPORT_FINAL_GRACE=36*3600000;
function sportSeasonState(league,now=Date.now()){
 const data=league==='nfl'?nflData:mlbData;
 if(!data||data.stale||data.seasonKnown===false)return 'unknown';
 const g=data.game;
 if(!g)return 'offseason';
 if(g.status?.state==='live')return 'active';
 const time=new Date(g.date).getTime();
 if(!Number.isFinite(time))return 'unknown';
 if(g.status?.state==='final')return now-time>=0&&now-time<=SPORT_FINAL_GRACE?'active':'offseason';
 if(g.status?.state==='scheduled')return time-now>=-3600000&&time-now<=SPORT_LEAD_TIME?'active':'offseason';
 return 'unknown';
}
function sportsEnabledLeagues(){
 const enabled=[];
 if(s.sportsNFL!==false)enabled.push('nfl');
 if(s.sportsMLB!==false)enabled.push('mlb');
 return s.sportsAutoSeason===false?enabled:enabled.filter(x=>sportSeasonState(x)!=='offseason');
}
function sportsOffseasonHidden(){
 if(s.sportsAutoSeason===false||layoutEditing)return false;
 const enabled=[...(s.sportsNFL!==false?['nfl']:[]),...(s.sportsMLB!==false?['mlb']:[])];
 return enabled.length>0&&enabled.every(x=>sportSeasonState(x)==='offseason');
}
function updateSportsVisibility(){
 const card=$('grid')?.querySelector('[data-widget="Sports"]');
 const shouldShow=(browserFourCardActive()?browserTVChooseCards().includes('Sports'):!s.hidden.includes('Sports'))&&!sportsOffseasonHidden();
 if(Boolean(card)!==shouldShow){render();return}
 if(card)replaceWidgetOnly('Sports',false);
}
// Digitaloxide Smart Experience. The overlays are independent of dashboard tiles.
let morningEndsAt=0,morningDuration=0,reminderEndsAt=0,reminderDuration=0,reminderTimer=0;
let reminderMemory=new Map();
let morningTimer=0,gameTakeoverClosed='',activeGameKey='',experienceMinute=-1;
const experienceStartedAt=Date.now();
function applyLivingBackground(){
 const h=new Date().getHours(),code=Number(weather?.current?.weather_code);
 let sky=h>=5&&h<11?'morning':h<17&&h>=11?'day':h>=17&&h<21?'evening':'night';
 if(weather&&Number.isFinite(code)){
  if([95,96,99].includes(code))sky='storm';
  else if([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code))sky='rain';
  else if([71,73,75,77,85,86].includes(code))sky='snow';
 }
 document.body.classList.toggle('experience-living',Boolean(s.experienceBackground));
 document.body.classList.toggle('experience-reduced',Boolean(s.experienceReducedMotion));
 document.body.dataset.sky=s.experienceBackground?sky:'';
}
function handsFreeDisplay(){return s.displayMode||browserFourCardActive()||syncRole==='display'||dedicatedDisplay}
function experienceProgress(id){return '<div class="experience-progress"><div class="experience-progress-track"><i id="'+id+'Bar"></i></div><small id="'+id+'Text"></small></div>'}
function updateExperienceProgress(id,ends,duration){
 const bar=$(id+'Bar'),txt=$(id+'Text');if(!bar||!txt||!duration)return;
 const remaining=Math.max(0,ends-Date.now());bar.style.width=(100*remaining/duration)+'%';
 txt.textContent='Returning to dashboard in '+Math.ceil(remaining/1000)+'s';
}
function morningBriefingHTML(){
 const today=localDayKey(new Date()),events=upcomingCalendarEvents().filter(e=>eventDayKey(e)===today).slice(0,3);
 const high=weather?.daily?.temperature_2m_max?.[0],rain=weather?.daily?.precipitation_probability_max?.[0];
 const forecast=(Number.isFinite(Number(high))?'High '+Math.round(Number(high))+'°'+s.unit:'Forecast unavailable')+
  (rain!=null&&Number.isFinite(Number(rain))?' · '+Math.round(Number(rain))+'% chance of rain':'');
 const sports=[['NFL',nflData],['MLB',mlbData]].filter(([league,d])=>(league==='NFL'?s.sportsNFL!==false:s.sportsMLB!==false)&&d?.game&&(d.game.status?.state==='live'||d.game.status?.state==='scheduled'&&new Date(d.game.date).getTime()-Date.now()<=36*3600000&&new Date(d.game.date).getTime()>Date.now()));
 const voyage=remote.voyage||{name:s.voyageName,startDate:s.voyageDate};
 const days=voyage.startDate?Math.ceil((new Date(voyage.startDate).getTime()-Date.now())/86400000):NaN;
 return '<div class="experience-dialog"><div class="experience-eyebrow">DIGITALOXIDE · MORNING BRIEFING</div><h2>Good morning'+(s.name?', '+esc(s.name):'')+'</h2><p>'+esc(new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'}))+'</p>'+
 '<div class="experience-facts"><section><span>☀️</span><strong>Weather</strong><p>'+esc(forecast)+'</p></section>'+
 '<section><span>📅</span><strong>Your day</strong><p>'+(events.length?events.map(e=>esc(e.title)).join(' · '):'No events scheduled today')+'</p></section>'+
 (sports.length?'<section><span>🏆</span><strong>Sports</strong><p>'+sports.map(([league,d])=>esc(league+' · '+d.teamName)).join(' · ')+'</p></section>':'')+
 (voyage.name&&Number.isFinite(days)&&days>=0?'<section><span>🚢</span><strong>Next voyage</strong><p>'+esc(voyage.name)+' · '+days+' days away</p></section>':'')+
 '</div>'+experienceProgress('morningProgress')+(handsFreeDisplay()?'':'<button class="experience-close" id="morningDismiss">Continue to dashboard</button>')+'</div>';
}
function hideMorningBriefing(){
 clearTimeout(morningTimer);morningTimer=0;morningEndsAt=0;
 if($('morningOverlay'))$('morningOverlay').hidden=true;
}
function maybeShowMorningBriefing(){
 if(isProfilePreview||!syncIdentityKnown||$('eventReminderOverlay')?.hidden===false||$('gameTakeover')?.hidden===false)return;
 if(Date.now()-experienceStartedAt<6500||!s.experienceMorning||layoutEditing||$('dlg')?.open||$('tvPairOverlay')?.hidden===false||document.body.classList.contains('remote-night-clock')||document.hidden)return;
 const hour=new Date().getHours();if(hour<5||hour>=11)return;
 const key='dx-morning-'+reminderHash(pairedDeviceToken||syncKey||syncAccountId||'local')+'-'+localDayKey(new Date());
 if(localStorage.getItem(key)==='1')return;
 const overlay=$('morningOverlay');if(!overlay)return;
 overlay.innerHTML=morningBriefingHTML();overlay.hidden=false;
 localStorage.setItem(key,'1');
 clearTimeout(morningTimer);
 morningDuration=Math.max(30,Math.min(60,Number(s.experienceMorningSeconds)||45))*1000;morningEndsAt=Date.now()+morningDuration;
 updateExperienceProgress('morningProgress',morningEndsAt,morningDuration);
 morningTimer=setTimeout(hideMorningBriefing,morningDuration);
}
// Store only hashed occurrence identifiers, scoped to this display/account.
function reminderHash(value){let h=2166136261;for(const c of String(value)){h=Math.imul(h^c.charCodeAt(0),16777619)}return (h>>>0).toString(36)}
function reminderScope(){return 'dx-reminders-v1-'+reminderHash(pairedDeviceToken||syncKey||syncAccountId||'local')}
function reminderHistory(now){
 const scope=reminderScope();let stored={};
 try{stored=JSON.parse(localStorage.getItem(scope)||'{}')||{}}catch{}
 const history={...stored,...(reminderMemory.get(scope)||{})};
 for(const key of Object.keys(history))if(!Number.isFinite(history[key])||history[key]<=now)delete history[key];
 return history;
}
function rememberReminder(history,keys,expires){
 for(const key of keys)history[key]=expires;
 const scope=reminderScope();reminderMemory.set(scope,history);
 try{localStorage.setItem(scope,JSON.stringify(history))}catch{}
}
function dueEventReminder(events,now,history){
 const lead=[5,10,15,30,60].includes(Number(s.eventReminderLead))?Number(s.eventReminderLead):30;
 const today=localDayKey(new Date(now));
 const candidates=[];
 for(const e of events){
  const allDay=isDisplayAllDay(e),start=new Date(e.date).getTime();
  if(!Number.isFinite(start))continue;
  const key=reminderHash(e.title.trim().toLowerCase()+'|'+(allDay?eventDayKey(e):start));
  const first=key+'-lead',repeat=key+'-repeat';
  if(allDay){
   if(!s.eventReminderAllDay||eventDayKey(e)!==today)continue;
   const at=new Date(today+'T08:00:00').getTime();
   if(now>=at&&now<at+3600000&&!history[first])candidates.push({e,allDay,keys:[first],expires:at+86400000,at});
   continue;
  }
  const delta=start-now;
  if(delta<=0||delta>lead*60000)continue;
  if(s.eventReminderRepeat&&lead>5&&delta<=300000){
   if(!history[repeat])candidates.push({e,allDay,keys:[first,repeat],expires:start+86400000,at:start});
  }else if(!history[first])candidates.push({e,allDay,keys:[first],expires:start+86400000,at:start});
 }
 return candidates.sort((a,b)=>a.at-b.at)[0];
}
function eventReminderHTML(item,now){
 const minutes=Math.max(1,Math.ceil((item.at-now)/60000));
 const when=item.allDay?'All day today':new Date(item.at).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
 return '<div class="experience-dialog event-reminder-dialog"><div class="experience-eyebrow">DIGITALOXIDE · CALENDAR REMINDER</div><p class="event-reminder-kicker">'+(item.allDay?'TODAY':'STARTING IN '+minutes+' MIN'+(minutes===1?'UTE':'UTES'))+'</p><h2>'+esc(item.e.title)+'</h2><p>'+esc(when)+'</p>'+experienceProgress('reminderProgress')+(handsFreeDisplay()?'':'<button class="experience-close" id="reminderDismiss">Dismiss</button>')+'</div>';
}
function playReminderSound(){
 try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;const ctx=new Audio();
  if(ctx.state!=='running'){ctx.close().catch(()=>{});return}
  const tone=ctx.createOscillator(),gain=ctx.createGain();tone.frequency.value=660;gain.gain.setValueAtTime(.12,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.45);tone.connect(gain);gain.connect(ctx.destination);tone.start();tone.stop(ctx.currentTime+.45);tone.onended=()=>ctx.close().catch(()=>{});
 }catch{}
}
function hideEventReminder(){
 clearTimeout(reminderTimer);reminderTimer=0;reminderEndsAt=0;
 const overlay=$('eventReminderOverlay');if(overlay){overlay.hidden=true;overlay.innerHTML=''}
}
function maybeShowEventReminder(){
 if(reminderEndsAt&&(Date.now()>=reminderEndsAt||!s.eventReminderEnabled||layoutEditing||$('dlg')?.open||document.body.classList.contains('remote-night-clock')||$('tvPairOverlay')?.hidden===false))hideEventReminder();
 if(isProfilePreview||!syncIdentityKnown||!s.eventReminderEnabled||layoutEditing||$('dlg')?.open||document.hidden||document.body.classList.contains('remote-night-clock')||$('tvPairOverlay')?.hidden===false||$('morningOverlay')?.hidden===false||$('gameTakeover')?.hidden===false)return;
 const overlay=$('eventReminderOverlay');if(!overlay||!overlay.hidden)return;
 const now=Date.now(),history=reminderHistory(now),item=dueEventReminder(upcomingCalendarEvents(),now,history);if(!item)return;
 rememberReminder(history,item.keys,item.expires);
 overlay.classList.toggle('event-reminder-banner',s.eventReminderStyle==='banner');
 overlay.innerHTML=eventReminderHTML(item,now);overlay.hidden=false;
 reminderDuration=([10,15,30,60].includes(Number(s.eventReminderSeconds))?Number(s.eventReminderSeconds):15)*1000;
 reminderEndsAt=now+reminderDuration;updateExperienceProgress('reminderProgress',reminderEndsAt,reminderDuration);
 reminderTimer=setTimeout(hideEventReminder,reminderDuration);
 if(s.eventReminderSound)playReminderSound();
}
function refreshGameTakeover(){
 const overlay=$('gameTakeover');if(!overlay)return;
 if(!s.experienceGameDay||layoutEditing||$('dlg')?.open||document.hidden||document.body.classList.contains('remote-night-clock')||$('morningOverlay')?.hidden===false||$('eventReminderOverlay')?.hidden===false){overlay.hidden=true;return}
 const leagues=[['nfl',nflData],['mlb',mlbData]];
 const item=leagues.find(([league,d])=>(league==='nfl'?s.sportsNFL!==false:s.sportsMLB!==false)&&d?.game?.status?.state==='live');
 if(!item){overlay.hidden=true;activeGameKey='';return}
 const [league,data]=item,game=data.game,key=league+':'+game.id;
 if(gameTakeoverClosed===key){overlay.hidden=true;return}
 const away=game.teams?.find(t=>!t.home),home=game.teams?.find(t=>t.home);
 const detail=game.status?.detail|| (league==='nfl'?'Quarter '+(game.status?.period||'?'):'Inning '+(game.status?.period||'?'));
 const markup='<div class="experience-dialog experience-scoreboard"><div class="experience-eyebrow">● LIVE · '+league.toUpperCase()+' · GAME DAY</div>'+
 '<h2>'+esc(data.teamName||'Live sports')+'</h2><div class="experience-score-line">'+
 '<div><small>'+esc(away?.name||'Away')+'</small><strong>'+esc(away?.score??'—')+'</strong></div><span>–</span>'+
 '<div><small>'+esc(home?.name||'Home')+'</small><strong>'+esc(home?.score??'—')+'</strong></div></div>'+
 '<p>'+esc(detail)+'</p>'+(league==='nfl'?nflLiveHTML():mlbLiveHTML())+'<button class="experience-close" id="gameDismiss">Return to dashboard</button></div>';
 if(overlay.innerHTML!==markup)overlay.innerHTML=markup;
 overlay.hidden=false;activeGameKey=key;
}
function refreshSmartExperience(){
 applyLivingBackground();
 if(!s.experienceMorning)hideMorningBriefing();
 if(!s.eventReminderEnabled)hideEventReminder();
 refreshGameTakeover();
}
function tvCardColumns(name){
 const widths={Clock:5,Weather:7,Photos:7,Calendar:5,MyVoyageBoard:5,Sports:4,Stocks:3};
 return widths[name]||6;
}
function calculateTVSpans(namesOnScreen){
 const widths=namesOnScreen.map(tvCardColumns);
 // Pack each row from left to right; grow the final card in an incomplete
 // row rather than leaving unused dark space when an off-season tile hides.
 let rowStart=0,used=0;
 for(let i=0;i<widths.length;i++){
  if(used+widths[i]>12){
   if(used>0&&used<12)widths[i-1]+=12-used;
   rowStart=i;used=0;
  }
  used+=widths[i];
  if(used===12){rowStart=i+1;used=0}
 }
 if(used>0&&used<12&&widths.length)widths[widths.length-1]+=12-used;
 return widths;
}
function renderDashboardBrand(){
 const title=$('dashboardBrandTitle'),subtitle=$('dashboardBrandSubtitle');
 const name=String(s.dashboardTitle||'Digitaloxide').trim()||'Digitaloxide';
 if(title){
  if(name.toLowerCase()==='digitaloxide'){if(title.dataset.brand!=='digitaloxide'){const accent=document.createElement('span');accent.textContent='OXIDE';title.replaceChildren(document.createTextNode('DIGITAL'),accent);title.dataset.brand='digitaloxide'}}
  else if(title.dataset.brand!==name){title.textContent=name;title.dataset.brand=name}
 }
 if(subtitle){subtitle.textContent=s.dashboardSubtitle??'Home Command Center';subtitle.hidden=s.dashboardSubtitleVisible===false||!subtitle.textContent.trim()}
}
function render(){
 if(isProfilePreview&&!profilePreviewReady)return;
 renderDashboardBrand();
 applyTVButtonVisibility();
 browserTVRefreshTheme();
 applyTVLayout();
 applyLivingBackground();
 document.body.classList.toggle('light',s.theme==='light'||s.theme==='auto'&&matchMedia('(prefers-color-scheme: light)').matches);
 document.body.classList.toggle('display-only',Boolean(s.displayMode));
 document.body.classList.toggle('layout-editing',layoutEditing);
 const fitBtn=$('fitScreen');if(fitBtn){fitBtn.textContent=s.fitScreen?'⊟ Exit Fit Screen':'▣ Fit to Screen';fitBtn.setAttribute('aria-pressed',String(Boolean(s.fitScreen)))}
 const editBtn=$('editLayout');if(editBtn){editBtn.textContent=layoutEditing?'✓ Done editing':'▦ Edit Layout';editBtn.setAttribute('aria-pressed',String(layoutEditing))}
 const resetBtn=$('resetLayout');if(resetBtn)resetBtn.hidden=!layoutEditing;
 if(editBtn)editBtn.disabled=syncRole==='display';
 const grid=$('grid');
 if(browserFourCardActive()){
  renderBrowserFourCards(grid);
  renderBrowserBottomStrip();
  tick();updatePhotoSlide();scheduleGridLayout();
  return;
 }
 renderBrowserBottomStrip();
 // Remove four-card mode without leaving behind its grid structure.
 if(grid.classList.contains('browser-four-grid')){grid.classList.remove('browser-four-grid');grid.replaceChildren();browserTVLayoutSignature=''}
 const wanted=s.widgets.filter(n=>names.includes(n)&&!s.hidden.includes(n)&&!(n==='Sports'&&sportsOffseasonHidden())&&!(tvLayoutMode==='minimal'&&!['Clock','Weather','Photos'].includes(n)));
 const visible=new Set(wanted);
 const tvSpans=tvLayoutMode==='tv'&&tvAutoExpand?calculateTVSpans(wanted):null;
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
  if(tvLayoutMode==='tv'){
   card.style.gridColumn=tvSpans?'span '+tvSpans[position]:'';
  }else if(tvLayoutMode==='minimal'){
   card.style.gridColumn='';
  }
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

function applySlotAppearance(el,index){cardStyle(el,s.cardAppearance?.[String(index)]||{},s.cardOpacity??10,browserTVColors.textColor||((s.theme==='light')?'#172435':'#edf6ff'),appearanceThemes[s.appearanceTheme]?.[2]||'#38bdf8')}
function renderBrowserFourCards(grid){
 grid.classList.add('browser-four-grid');
 const selected=browserTVChooseCards();
 const signature=selected.join('|');
 if(signature===browserTVLayoutSignature&&grid.children.length===4){
  // Update content in-place; leave photos loaded when another widget refreshes.
  for(let i=0;i<4;i++){
   const card=grid.children[i],name=selected[i];
   applySlotAppearance(card,i);
   if(!name||card.dataset.widget!==name)continue;
   const contentNode=card.querySelector('.widget-content');
   if(contentNode&&name!=='Photos'){
    const next=browserCardHTML(name);
    if(contentNode.innerHTML!==next)contentNode.innerHTML=next;
   }
  }
  return;
 }
 if(!grid.querySelector('[data-widget="Calendar"]')&&selected.includes('Calendar'))calendarPageLast=Date.now();
 if(!grid.querySelector('[data-widget="MyVoyageBoard"]')&&selected.includes('MyVoyageBoard'))voyageLast=Date.now();
 browserTVLayoutSignature=signature;
 // Reuse matching nodes to preserve photos and avoid flashing on rotation.
 const oldNodes=Array.from(grid.children);
 const available=oldNodes.filter(n=>n.dataset.widget&&selected.includes(n.dataset.widget));
 const nextCards=selected.map((name,idx)=>{
  let card=name?available.find(c=>c.dataset.widget===name):null;
  if(card){available.splice(available.indexOf(card),1);if(!card.classList.contains('browser-four-card'))card=null;}
  if(!card){
   card=document.createElement('section');
   card.className='card browser-four-card';
   if(name){
    card.innerHTML='<h2><span class="widget-icon" aria-hidden="true">'+esc(widgetIcons[name]||'')+'</span>'+esc(name)+'</h2><div class="widget-content"></div>';
    card.querySelector('.widget-content').innerHTML=browserCardHTML(name);
   }else{
    card.innerHTML='<h2>AVAILABLE CARD</h2><div class="widget-content"><p class="muted">Choose a widget in Dashboard Profile Studio.</p></div>';
   }
  }
  card.className='card browser-four-card';
  card.dataset.widget=name||'';
  card.dataset.tvSlot=String(idx);
  applySlotAppearance(card,idx);
  card.style.gridColumn='';card.style.gridRowEnd='';
  card.removeAttribute('data-tile-size');
  return card;
 });
 // Replace all at once, keeping existing DOM nodes when possible.
 grid.replaceChildren(...nextCards);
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
 if(browserFourCardActive())return;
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
 // Keep 1080p cards readable; use the full width before shrinking.
 fits(Math.max(tvLayoutMode==='tv'?.65:.10,low-.005));
}
function scheduleGridLayout(){
 if(browserFourCardActive()){
  document.body.classList.remove('fit-screen-active');
  const main=document.querySelector('main');
  if(main){main.style.width='';main.style.maxWidth='';main.style.transform=''}
  document.body.style.overflow='';
  if(gridFrame)cancelAnimationFrame(gridFrame);
  gridFrame=requestAnimationFrame(()=>{gridFrame=0;fitBrowserCards()});
  return;
 }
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
// TV cards are read-only panels: page through events rather than hiding rows in a scroll area.
function pagedCalendarHTML(){
 const today=localDayKey(new Date()),tomorrowDate=new Date();
 tomorrowDate.setDate(tomorrowDate.getDate()+1);
 const tomorrow=localDayKey(tomorrowDate),events=upcomingCalendarEvents();
 const rows=[];
 for(const [day,label] of [[today,'Today'],[tomorrow,'Tomorrow']]){
  const items=events.filter(e=>eventDayKey(e)===day);
  if(!items.length)rows.push({day:label,time:'',title:'No scheduled events'});
  else for(const e of items)rows.push({day:label,time:isDisplayAllDay(e)?'All day':new Date(e.date).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}),title:e.title});
 }
 for(const e of events.filter(e=>eventDayKey(e)>tomorrow))rows.push({day:shortDayLabel(eventDayKey(e)),time:isDisplayAllDay(e)?'All day':new Date(e.date).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}),title:e.title});
 const signature=JSON.stringify(rows);
 if(signature!==calendarListSignature){calendarListSignature=signature;calendarPage=0;calendarPageLast=Date.now()}
 calendarPages=Math.max(1,Math.ceil(rows.length/calendarPageSize));
 calendarPage=Math.min(calendarPage,calendarPages-1);
 const note=calendarStale&&calendarEvents.length?'Showing saved events · Sync unavailable':!calendarStatus.authenticated&&syncRole!=='display'?'Calendar Connect locked':calendarError&&/sync|unavailable|failed|error/i.test(calendarError)?calendarError:'';
 return '<div class="tv-calendar-page">'+(note?'<div class="tv-calendar-note" title="'+esc(note)+'">'+esc(note)+'</div>':'')+
  '<div class="tv-calendar-rows">'+rows.slice(calendarPage*calendarPageSize,(calendarPage+1)*calendarPageSize).map(row=>
  '<div class="tv-calendar-row"><div><strong>'+esc(row.day)+'</strong><small>'+esc(row.time)+'</small></div><span title="'+esc(row.title)+'">'+esc(row.title)+'</span></div>').join('')+'</div>'+
  '<div class="tv-calendar-footer">'+(calendarPages>1?'Page '+(calendarPage+1)+' of '+calendarPages+' · '+events.length+' events':'')+'</div></div>';
}
function displayVoyages(){
 const manual={name:s.voyageName,startDate:s.voyageDate,ship:s.voyageShip,port:s.voyagePort};
 const source=Array.isArray(remote.voyages)&&remote.voyages.length?remote.voyages:remote.voyage?[remote.voyage]:[manual];
 const valid=source.filter(v=>v&&v.name);
 return valid.length?valid:[manual];
}
function compactVoyageHTML(v){
 const list=displayVoyages();
 return '<div class="tv-voyage">'+(shipPhotoHTML(v.ship)||'<div class="ship-photo-wrap ship-photo-fallback">🚢</div>')+
 '<div class="tv-voyage-details"><strong class="tv-voyage-ship">'+esc(v.ship||'Next adventure')+'</strong>'+
 '<h3 title="'+esc(v.name)+'">'+esc(v.name)+'</h3><small>'+esc(v.port||'')+'</small>'+
 '<small class="tv-voyage-label">UNTIL DEPARTURE</small><div id="countdown" data-date="'+esc(v.startDate||'')+'"></div>'+
 (list.length>1?'<small>'+((voyageSlide%list.length)+1)+' of '+list.length+' voyages</small>':'')+'</div></div>';
}
function rotateCompactCards(){
 if(!browserFourCardActive()||document.hidden)return;
 const now=Date.now();
 if(calendarPages>1&&now-calendarPageLast>=15000&&$('grid')?.querySelector('[data-widget="Calendar"]')){
  calendarPage=(calendarPage+1)%calendarPages;calendarPageLast=now;replaceWidgetOnly('Calendar');
 }
 const voyages=displayVoyages();
 if(voyages.length>1&&now-voyageLast>=30000&&$('grid')?.querySelector('[data-widget="MyVoyageBoard"]')){
  voyageSlide=(voyageSlide+1)%voyages.length;voyageLast=now;replaceWidgetOnly('MyVoyageBoard');tick();
 }
}
function browserCardHTML(name){
 const content=widget(name);
 return ['Clock','Calendar','Photos','MyVoyageBoard'].includes(name)?content:'<div class="tv-content-fit'+(content.startsWith('<div class="tv-weather-today">')?' tv-current-fit':'')+'">'+content+'</div>';
}
function fitBrowserCards(){
 if(!browserFourCardActive())return;
 const grid=$('grid');
 const fixed=window.innerWidth>980&&window.innerHeight>540;
 for(const card of grid.querySelectorAll('.browser-four-card')){
  const content=card.querySelector('.widget-content');if(!content)continue;
  const inner=content.querySelector('.tv-content-fit');
  if(inner){
   const scale=fixed&&content.clientHeight?Math.min(1,content.clientHeight/Math.max(1,inner.scrollHeight),content.clientWidth/Math.max(1,inner.scrollWidth)):1;
   content.style.setProperty('--tv-content-scale',String(scale));
  }
  const voyageDetails=content.querySelector('.tv-voyage-details');
  if(voyageDetails){
   const scale=fixed&&content.clientHeight?Math.min(1,content.clientHeight/Math.max(1,voyageDetails.scrollHeight)):1;
   content.style.setProperty('--tv-voyage-scale',String(scale));
  }
  const page=content.querySelector('.tv-calendar-page');
  if(page){
   const row=page.querySelector('.tv-calendar-row');
   const reserve=(page.querySelector('.tv-calendar-note')?.offsetHeight||0)+(page.querySelector('.tv-calendar-footer')?.offsetHeight||0)+4;
   const size=fixed&&row?.offsetHeight?Math.max(1,Math.floor((content.clientHeight-reserve)/row.offsetHeight)):5;
   if(size!==calendarPageSize){calendarPageSize=size;calendarPage=0;calendarPageLast=Date.now();replaceWidgetOnly('Calendar',false)}
  }
 }
}
function compactWeatherHTML(name){
 const c=weather.current||{},d=weather.daily||{};
 const number=(value,suffix='')=>value!=null&&Number.isFinite(Number(value))?Math.round(Number(value))+suffix:'—';
 const time=value=>value?new Date(value).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}):'—';
 const weekly=name==='7-Day Forecast'||(name==='Weather'&&(String(s.weatherRotateInterval)==='0'||weatherSlide===1));
 const alert=weather.alert&&weather.alert!=='No active NWS alerts'&&weather.alert!=='Weather alerts unavailable'?'<p class="tv-weather-alert" role="status">'+esc(weather.alert)+'</p>':'';
 if(weekly)return '<div class="tv-weather-week"><div class="tv-weather-location">'+esc(s.place.name)+'</div>'+
 '<div class="tv-weather-week-head"><span>Day</span><span></span><span>High</span><span>Low</span><span>Rain</span></div>'+
 (d.time||[]).slice(0,7).map((day,i)=>'<div class="tv-weather-day"><strong>'+esc(new Date(day+'T12:00:00').toLocaleDateString(undefined,{weekday:'short'}))+'</strong><span>'+ (d.weather_code?.[i]!=null?ico(d.weather_code[i]):'—')+'</span><strong>'+number(d.temperature_2m_max?.[i],'°')+'</strong><span>'+number(d.temperature_2m_min?.[i],'°')+'</span><span>'+number(d.precipitation_probability_max?.[i],'%')+'</span></div>').join('')+'</div>'+alert;
 return '<div class="tv-weather-today"><div class="weather-current-summary"><div class="tv-weather-location">'+esc(s.place.name)+'</div><div class="big">'+(c.weather_code!=null?ico(c.weather_code):'')+' '+number(c.temperature_2m,'°'+s.unit)+'</div>'+
 '<p>Feels like '+number(c.apparent_temperature,'°')+' · Humidity '+number(c.relative_humidity_2m,'%')+'</p><p class="weather-description">'+esc(c.weather_code!=null?weatherDescription(c.weather_code):'Conditions unavailable')+'</p>'+
 '<p><strong>High '+number(d.temperature_2m_max?.[0],'°')+' / Low '+number(d.temperature_2m_min?.[0],'°')+'</strong></p></div>'+
 '<div class="weather-insights">'+[['☔','Rain chance',number(d.precipitation_probability_max?.[0],'%')],['🌅','Sunrise',time(d.sunrise?.[0])],['🌇','Sunset',time(d.sunset?.[0])]].map(([icon,label,value])=>'<div><span>'+icon+'</span><small>'+label+'</small><strong>'+esc(value)+'</strong></div>').join('')+'</div></div>'+alert;
}

function clockInfoHTML(){
 const today=localDayKey(new Date()),now=Date.now();
 const dayLabel=day=>day===today?'Today':shortDayLabel(day);
 const boxes=[s.clockInfoLeft,s.clockInfoRight].filter(k=>['event','voyage','occasion'].includes(k));
 return [...new Set(boxes)].map(k=>{
  let label,title,detail='';
  if(k==='event'){
   label='NEXT EVENT';
   const events=upcomingCalendarEvents().filter(e=>isDisplayAllDay(e)||new Date(e.date).getTime()>now);
   const event=events.find(e=>!isDisplayAllDay(e)&&eventDayKey(e)===today)||events[0];
   title=event?.title||'No upcoming events';
   if(event)detail=dayLabel(eventDayKey(event))+' · '+(isDisplayAllDay(event)?'All day':new Date(event.date).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}));
  }else if(k==='voyage'){
   label='NEXT VOYAGE';
   const dateOf=v=>/^\d{4}-\d{2}-\d{2}$/.test(v.startDate)?v.startDate:localDayKey(new Date(v.startDate));
   const voyage=displayVoyages().filter(v=>v.name&&v.startDate&&Number.isFinite(new Date(v.startDate).getTime())&&dateOf(v)>=today).sort((a,b)=>dateOf(a).localeCompare(dateOf(b)))[0];
   title=voyage?(Math.round((new Date(dateOf(voyage)+'T12:00:00')-new Date(today+'T12:00:00'))/86400000)||'Departure')+(dateOf(voyage)===today?' day':' days away'):'No voyage planned';
   if(voyage)detail=voyage.name;
  }else{
   label='NEXT BIRTHDAY / HOLIDAY';const occasion=upcomingOccasions()[0];
   title=occasion?.title||'No upcoming occasions';if(occasion)detail=dayLabel(occasion.date);
  }
  return '<div class="clock-info-box"><small>'+label+'</small><strong title="'+esc(title)+'">'+esc(title)+'</strong><span title="'+esc(detail)+'">'+esc(detail)+'</span></div>';
 }).join('');
}
function clockCardHTML(){const info=clockInfoHTML();return '<div class="clock-card-face'+(info?' has-info':'')+'"><div class="clock-main"><div class="big" id="time"></div><p id="date" class="muted"></p></div><div id="clockInfo" class="clock-info-grid"'+(info?'':' hidden')+'>'+info+'</div>'+(!handsFreeDisplay()?'<p class="optional-nav clock-mode-link"><a href="clock.html">Clock mode</a></p>':'')+'</div>'}
function updateClockInfo(){const box=$('clockInfo');if(!box)return;const html=clockInfoHTML();if(box.innerHTML!==html)box.innerHTML=html;box.hidden=!html;box.parentElement.classList.toggle('has-info',Boolean(html))}
function widget(n){
if(n==='Clock')return clockCardHTML();
if(n==='Weather'||weatherChoices.includes(n))return weather?(browserFourCardActive()||weatherChoices.includes(n)?compactWeatherHTML(n):weatherHTML()):'<p>Weather loading or unavailable</p><p class="optional-nav"><a href="weather.html">Full forecast and radar</a></p>';
if(n==='Calendar'){
 if(browserFourCardActive())return pagedCalendarHTML();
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
 else if(!calendarStatus.authenticated&&syncRole!=='display')result+='<p class="calendar-sync-note">Calendar Connect is locked. Open Settings → Calendars to reconnect.</p>';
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
 const v=browserFourCardActive()?displayVoyages()[voyageSlide%Math.max(1,displayVoyages().length)]||{}:remote.voyage||{name:s.voyageName,startDate:s.voyageDate,ship:s.voyageShip,port:s.voyagePort};
 if(browserFourCardActive()&&v.name)return compactVoyageHTML(v);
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
 const count=Math.max(1,Math.min(2,Number(s.stockDisplayCount)||2));
 const visible=Array.from({length:Math.min(count,quotes.length)},(_,i)=>quotes[(stockSlideIndex+i)%quotes.length]);
 const footer=quotes.length>count?'<div class="stock-rotation"><span>Showing '+(stockSlideIndex%quotes.length+1)+'–'+((stockSlideIndex+visible.length-1)%quotes.length+1)+' of '+quotes.length+'</span><div class="stock-rotation-actions"><button type="button" data-stock-step="-1" title="Previous stocks" aria-label="Previous stocks">‹</button><button type="button" data-stock-step="1" title="Next stocks" aria-label="Next stocks">›</button></div></div>':'';
 return '<div class="stock-list">'+visible.map(q=>{
  if(q.price==null)return '<div class="stock-entry"><div class="stock-line"><strong>'+esc(q.symbol)+'</strong><span class="status">'+esc(q.error||'Unavailable')+'</span></div></div>';
  const delta=q.previous?100*(q.price-q.previous)/q.previous:null,trend=delta===null?'neutral':delta>=0?'up':'down';
  const digits=q.price>=100?2:3,state=String(q.state||'UNKNOWN').toUpperCase();
  const marketLabel=state==='REGULAR'?'Market open':state==='PRE'?'Pre-market':state==='POST'?'After hours':state==='CLOSED'?'Market closed':q.marketTime?'Last quote':'Status unavailable';
  const opening=Number(q.openPrice);
  const hasOpening=q.openPrice!=null&&Number.isFinite(opening)&&opening>0;
  const changeFromOpen=hasOpening?(q.price-opening)/opening*100:null;
  const formatPrice=v=>(q.currency==='USD'?'$':'')+Number(v).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:digits});
  const opened=hasOpening?'<div class="stock-open-row"><span>Session open <strong>'+esc(formatPrice(opening))+'</strong></span><span class="stock-'+(changeFromOpen>=0?'up':'down')+'">'+(changeFromOpen>=0?'+':'')+changeFromOpen.toFixed(2)+'% from open</span></div>':'<div class="stock-open-row"><span>Session opening price unavailable</span></div>';
  return '<div class="stock-entry"><div class="stock-line"><div><strong>'+esc(q.symbol)+'</strong><small>'+esc(q.name||'')+'</small></div><div class="stock-price"><strong>'+esc(formatPrice(q.price))+'</strong><small class="stock-'+trend+'">'+(delta===null?'—':(delta>=0?'+':'')+delta.toFixed(2)+'% vs previous close')+'</small></div></div>'+opened+
  '<div class="stock-market-row"><small class="market-status'+(state==='REGULAR'?' market-open':'')+'">'+esc(marketLabel)+'</small><small>'+esc(q.stale?'Saved quote':q.chartDay?'Session '+q.chartDay:'Quote may be delayed')+'</small></div>'+
  (s.showStockCharts!==false?stockSparkline(q.chart,trend,q.symbol,q.chartDay):'')+'</div>';
 }).join('')+'</div>'+footer+'<p class="status stock-disclaimer">'+esc(marketError||'Prices may be delayed · Not for trading decisions')+'</p>';
}
if(n==='Sports'){
 const enabled=sportsEnabledLeagues();
 if(!enabled.length)return '<p class="status">No active selected sports at this time.</p>';
 const league=enabled.includes(sportsLeague)?sportsLeague:enabled[0];
 const d=league==='nfl'?nflData:mlbData;
 const error=league==='nfl'?nflError:mlbError;
 const updated=league==='nfl'?nflLastUpdate:mlbLastUpdate;
 const leagueText=league.toUpperCase();
 const tabs=enabled.length>1?'<div class="sports-tabs"><button type="button" data-sports-league="nfl" class="'+(league==='nfl'?'active':'')+'">🏈 NFL</button><button type="button" data-sports-league="mlb" class="'+(league==='mlb'?'active':'')+'">⚾ MLB</button></div>':'<div class="sports-single-league">'+leagueText+'</div>';
 if(!d)return tabs+'<p class="status">'+esc(error||'Loading '+leagueText+' team…')+'</p>';
 const g=d.game;
 let out=tabs+'<div class="nfl-heading">'+(d.logo?'<img src="'+esc(d.logo)+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'<span>'+(league==='nfl'?'🏈':'⚾')+'</span>')+
 '<div><strong>'+esc(d.teamName)+'</strong><small>'+esc(d.record||'Record unavailable')+(d.division?' · '+esc(d.division):'')+'</small></div></div>';
 if(d.divisionRank||d.conferenceRank)out+='<p class="status">'+(d.divisionRank?'Division: '+esc(d.divisionRank):'')+(d.conferenceRank?' · Conference: '+esc(d.conferenceRank):'')+'</p>';
 if(g){
  const away=g.teams.find(t=>!t.home),home=g.teams.find(t=>t.home);
  const live=g.status.state==='live',final=g.status.state==='final',scheduled=g.status.state==='scheduled';
  const period=Number(g.status.period)||0;
  const periodText=league==='nfl'?(period>4?'OT':period>0?'Q'+period:'Game in progress'):(period>0?'Inning '+period:'Game in progress');
  const clock=league==='nfl'&&g.status.clock?' · '+g.status.clock:'';
  const displayDate=scheduled?new Date(g.date).toLocaleString(undefined,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):(live?(g.status.detail||periodText+clock):g.status.detail||'Game finished');
  out+='<div class="nfl-game '+(live?'nfl-game-live':final?'nfl-game-final':'nfl-game-next')+'">'+
   '<div class="nfl-game-top"><strong class="'+(live?'nfl-live-label':'')+'">'+(live?'● LIVE':final?'FINAL':'NEXT GAME')+'</strong><small>'+esc(displayDate)+'</small></div>'+
   (scheduled?'<div class="nfl-kickoff" data-kickoff="'+esc(g.date)+'" data-sport="'+esc(league)+'" aria-live="off"></div>':'')+
   '<div class="nfl-score"><span>'+esc(away?.abbr||'AWAY')+'</span><strong>'+esc(away?.score??'–')+'</strong><span>@</span><strong>'+esc(home?.score??'–')+'</strong><span>'+esc(home?.abbr||'HOME')+'</span></div>'+
   (live?(league==='nfl'?nflLiveHTML():mlbLiveHTML())+'<p class="nfl-live">Live score · updates approximately every minute</p>':final?'<p class="nfl-final-note">Final result</p>':'')+'</div>';
 }else out+='<p class="status">'+(league==='mlb'?'No scheduled MLB game available. The season may be over; upcoming fixtures appear when the provider publishes them.':'No upcoming NFL game available from the current feed.')+'</p>';
 const actualError=error&&!/Browser fallback/.test(error);
 return out+(actualError?'<p class="status nfl-warning">'+esc(error)+'</p>':'')+
 sportsRelayStatusHTML(league)+
 '<p class="status nfl-update-time" data-nfl-updated="'+Number(updated||d.updatedAt||0)+'">Scores may be delayed</p>';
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
function upcomingOccasions(){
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
 return selected;
}
function birthdayHolidaysHTML(){
 const today=localDayKey(new Date()),selected=upcomingOccasions();
 if(!selected.length)return '<p>No upcoming birthdays or holidays.</p><p class="status">Add a Birthday calendar in Settings → Calendars to see birthdays here.</p>';
 return selected.map(e=>{
  const days=Math.round((new Date(e.date+'T12:00:00')-new Date(today+'T12:00:00'))/86400000);
  const when=days===0?'Today':days===1?'Tomorrow':shortDayLabel(e.date);
  return '<div class="occasion"><span class="occasion-symbol">'+(e.type==='birthday'?'🎂':e.type==='anniversary'?'💝':'🎉')+'</span><div><strong>'+esc(e.title)+'</strong><small>'+esc(when)+'</small></div></div>';
 }).join('')+'<p class="status">Next 65 days · '+(s.showUSHolidays!==false?'U.S. federal holidays':'iCloud calendar events')+'</p>';
}

function rotateStockSlides(direction=1){
 const total=marketData?.quotes?.length||0;
 const count=Math.max(1,Math.min(2,Number(s.stockDisplayCount)||2));
 if(total<=count)return;
 stockSlideIndex=((stockSlideIndex+direction*count)%total+total)%total;
 stockLastRotation=Date.now();
 replaceWidgetOnly('Stocks',false);
}
function stockSparkline(values,trend,symbol,day){
 if(!Array.isArray(values))return '';
 const nums=values.map(Number).filter(Number.isFinite).slice(-45);
 if(nums.length<2)return '';
 const min=Math.min(...nums),max=Math.max(...nums),range=Math.max(max-min,.001);
 const points=nums.map((v,i)=>(4+i*152/Math.max(1,nums.length-1)).toFixed(1)+','+(32-(v-min)/range*27).toFixed(1)).join(' ');
 return '<div class="stock-sparkline"><svg viewBox="0 0 160 36" role="img" aria-label="'+esc('Intraday price movement for '+symbol+(day?' on '+day:''))+'" preserveAspectRatio="none"><polyline class="sparkline-'+trend+'" points="'+points+'" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></div>';
}
function replaceWidgetOnly(name,relayout=true){
 const card=Array.from($('grid')?.children||[]).find(c=>c.dataset.widget===name);
 if(!card)return;
 const content=card.querySelector('.widget-content');
 if(content){const next=browserFourCardActive()?browserCardHTML(name):widget(name);if(content.innerHTML!==next)content.innerHTML=next}
 if(relayout)scheduleGridLayout();
}
let stockRequestSequence=0;
async function refreshStocks(){
 const seq=++stockRequestSequence;
 const symbols=String(s.stockSymbols||'').toUpperCase().split(',').map(x=>x.trim()).filter(Boolean).slice(0,8);
 if(!symbols.length){marketData=null;marketError='Add stock tickers in Settings → Stocks.';replaceWidgetOnly('Stocks');renderBrowserBottomStrip();return}
 try{
  const r=await fetch('/api/calendar/public/stocks?symbols='+encodeURIComponent(symbols.join(',')),{cache:'no-store'});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||'Stock quote provider unavailable');
  if(seq!==stockRequestSequence)return;
  marketData=data;marketError='';marketLastUpdate=Date.now();
  if(tickerPageStart>=data.quotes?.length)tickerPageStart=0;
 }catch(e){if(seq!==stockRequestSequence)return;marketError='Stock data unavailable: '+e.message}
 replaceWidgetOnly('Stocks');renderBrowserBottomStrip();
}
// If ESPN blocks requests from the hosting server, its scoreboard and
// team schedule generally permit browser CORS requests. Keep both routes.
async function nflBrowserFallback(){
 const chosen=String(s.nflTeam||'SEA').toUpperCase();
 const aliases={JAC:'JAX',WSH:'WAS',LA:'LAR',OAK:'LV'};
 const team=aliases[chosen]||chosen;
 const root='https://site.api.espn.com/apis/site/v2/sports/football/nfl/';
 const request=async path=>{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),11000);
  try{
   const response=await fetch(root+path,{cache:'no-store',signal:controller.signal});
   if(!response.ok)throw Error('ESPN returned HTTP '+response.status);
   return response.json();
  }finally{clearTimeout(timeout)}
 };
 const [boardResult,scheduleResult]=await Promise.allSettled([request('scoreboard'),request('teams/'+encodeURIComponent(team.toLowerCase())+'/schedule')]);
 if(boardResult.status!=='fulfilled'&&scheduleResult.status!=='fulfilled')throw Error('ESPN unavailable from browser and server');
 const board=boardResult.status==='fulfilled'?boardResult.value.events||[]:[];
 const schedule=scheduleResult.status==='fulfilled'?scheduleResult.value.events||[]:[];
 const events=[...board,...schedule];
 const parseGame=event=>{
  const sides=event.competitions?.[0]?.competitors?.map(c=>{
   const abbr=aliases[c.team?.abbreviation]||c.team?.abbreviation;
   const rawScore=c.score;
   const number=rawScore==null?null:Number(typeof rawScore==='object'?rawScore.value??rawScore.displayValue:rawScore);
   return {abbr:abbr||'',name:c.team?.displayName||'',score:Number.isFinite(number)?number:null,home:c.homeAway==='home'};
  })||[];
  if(!sides.some(x=>x.abbr===team))return null;
  const rawState=event.status?.type?.state||event.competitions?.[0]?.status?.type?.state||'pre';
  const state=rawState==='in'?'live':rawState==='post'?'final':'scheduled';
  if(state==='scheduled')for(const side of sides)side.score=null;
  return {id:String(event.id||''),date:event.date,teams:sides,status:{
   state,detail:event.status?.type?.shortDetail||event.competitions?.[0]?.status?.type?.shortDetail||'',
   period:Number(event.status?.period||event.competitions?.[0]?.status?.period)||0,
   clock:String(event.status?.displayClock||event.competitions?.[0]?.status?.displayClock||'')
  }};
 };
 const parsed=events.map(parseGame).filter(Boolean);
 const now=Date.now();
 const live=parsed.find(g=>g.status.state==='live');
 const next=parsed.filter(g=>g.status.state==='scheduled'&&new Date(g.date)>=now-12*3600000).sort((a,b)=>new Date(a.date)-new Date(b.date))[0];
 const last=parsed.filter(g=>g.status.state==='final').sort((a,b)=>new Date(b.date)-new Date(a.date))[0];
 const teamInfo=scheduleResult.status==='fulfilled'?scheduleResult.value.team||{}:{};
 const boardTeam=board.flatMap(g=>g.competitions?.[0]?.competitors||[]).find(x=>(aliases[x.team?.abbreviation]||x.team?.abbreviation)===team);
 const knownName=nflTeams.find(t=>t.code===team)?.name;
 const record=teamInfo.recordSummary||boardTeam?.records?.find(r=>r.type==='total')?.summary||boardTeam?.records?.[0]?.summary||'Record unavailable';
 return {team,teamName:teamInfo.displayName||boardTeam?.team?.displayName||knownName||team,
  logo:teamInfo.logos?.[0]?.href||boardTeam?.team?.logo||'',
  record:String(record),division:String(teamInfo.standingSummary||''),divisionRank:null,conferenceRank:null,
  game:live||(last&&now-new Date(last.date).getTime()<30*3600000?last:null)||next||last||null,isLive:Boolean(live),seasonKnown:scheduleResult.status==='fulfilled',updatedAt:Date.now(),source:'ESPN direct browser scores',
  direct:true,partial:boardResult.status!=='fulfilled'||scheduleResult.status!=='fulfilled'};
}
// Live NFL play details: reported game clock, down, distance, field position
// and last play. Do not synthesize a ticking game clock between feed updates.
async function refreshNFLLiveDetail(){
 const game=nflData?.game,id=String(game?.id||'');
 if(game?.status?.state!=='live'||!/^\d{1,15}$/.test(id)){
  if(nflLiveDetail){nflLiveDetail=null;replaceWidgetOnly('Sports',false)}
  nflLiveLastEvent='';return;
 }
 if(nflLiveBusy)return;
 nflLiveBusy=true;
 try{
  if(nflLiveLastEvent!==id){nflLiveDetail=null;nflLiveLastEvent=id}
  let d;
  try{
   const r=await fetch('/api/calendar/public/nfl/live?eventId='+encodeURIComponent(id),{cache:'no-store'});
   if(!r.ok)throw Error('Server '+r.status);
   d=await r.json();
  }catch(error){
   // Browser fallback for a host that cannot reach ESPN itself.
   const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+encodeURIComponent(id),{cache:'no-store'});
   if(!r.ok)throw Error('ESPN '+r.status);
   const body=await r.json(),c=body?.header?.competitions?.[0]||{},status=c.status||{};
   const last=(body?.drives?.current?.plays||[]).slice(-1)[0]||{};
   let core=null;
   try{
    const cr=await fetch('https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/'+encodeURIComponent(id)+'/competitions/'+encodeURIComponent(id)+'/situation',{cache:'no-store'});
    if(cr.ok)core=await cr.json();
   }catch(_){} // Some ESPN browsers block the core API; summary may still work.
   const situation=[core,c.situation,body.situation,body.header?.situation,last.end].find(x=>
    x&&(x.downDistanceText||x.possessionText||x.shortDownDistanceText))||{};
   const rawText=String(situation.downDistanceText||situation.shortDownDistanceText||'').replace(/&amp;/g,'&');
   const match=rawText.match(/^((?:1st|2nd|3rd|4th)\s*(?:&|and)\s*(?:Goal|\d+))(?:\s+at\s+(.+))?/i);
   let downDistance=match?match[1].replace(/\band\b/i,'&'):rawText;
   if(!downDistance&&situation.down&&situation.distance!=null)downDistance=['','1st','2nd','3rd','4th'][Number(situation.down)]+' & '+String(situation.distance);
   const posText=String(situation.possessionText||match?.[2]||'').trim().toUpperCase();
   const spotMatch=posText.match(/(?:^|\bat\s+)([A-Z]{2,4}\s+\d{1,2}|MIDFIELD)\b/i);
   const spot=spotMatch?spotMatch[1].toUpperCase():'';
   const sides=(c.competitors||[]).map(v=>({code:String(v.team?.abbreviation||'').toUpperCase(),home:v.homeAway==='home'}));
   const away=sides.find(v=>!v.home)?.code||'',home=sides.find(v=>v.home)?.code||'';
   let yards=null;
   if(away&&home&&spot==='MIDFIELD')yards=50;
   else if(away&&home&&spot){
    const m=spot.match(/^([A-Z]{2,4})\s+(\d{1,2})$/),n=m?Number(m[2]):NaN;
    if(Number.isInteger(n)&&n>=0&&n<=50)yards=m[1]===away?n:m[1]===home?100-n:null;
   }
   const possession=String(body?.drives?.current?.team?.abbreviation||'').toUpperCase();
   const distanceMatch=downDistance.match(/\b(?:1st|2nd|3rd|4th)\s*&\s*(\d{1,2})\b/);
   const target=yards!==null&&[away,home].includes(possession)&&distanceMatch?
    yards+(possession===away?1:-1)*Number(distanceMatch[1]):null;
   d={live:status?.type?.state==='in',period:status.period||0,clock:status.displayClock||'',
      downDistance,fieldPosition:spot,lastPlay:last.text||'',updatedAt:Date.now(),
      field:yards===null?null:{away,home,yards,spot,possession,
       firstDownYards:target!==null&&target>0&&target<100?target:null,source:'browser fallback'}};
  }
  if(nflData?.game?.id!==id)return;
  nflLiveDetail=d?.live?d:null;
  replaceWidgetOnly('Sports',false);
  refreshGameTakeover();publishSportsRelay('nfl',true);
 }catch(error){if(nflLiveDetail)nflLiveDetail.stale=true}
 finally{nflLiveBusy=false}
}
// Field orientation is always away end zone (left) to home (right).
// Only draw a ball or first-down marker when server-supplied positions validate.
function nflFieldHTML(){
 const d=nflLiveDetail,f=d?.field;
 const comp=nflData?.game?.teams||[];
 const away=f?.away||comp.find(t=>!t.home)?.abbr||'AWAY';
 const home=f?.home||comp.find(t=>t.home)?.abbr||'HOME';
 const cleanTeam=v=>String(v||'').toUpperCase().slice(0,4);
 const validField=f&&f.away===away&&f.home===home&&
  Number.isFinite(Number(f.yards))&&Number(f.yards)>=0&&Number(f.yards)<=100;
 const yards=validField?Number(f.yards):null;
 const first=validField&&f.firstDownYards!=null&&Number.isFinite(Number(f.firstDownYards))?
  Number(f.firstDownYards):null;
 const line=first!==null&&first>0&&first<100?
  '<span class="nfl-field-firstdown" style="left:'+first+'%" aria-hidden="true"></span>':'';
 const ball=yards!==null?
  '<span class="nfl-field-ball" style="left:'+yards+'%" aria-hidden="true">🏈</span>':'';
 const spot=validField?'Ball at '+String(f.spot||'').toUpperCase():'Ball spot awaiting live data';
 return '<div class="nfl-field-widget" role="img" aria-label="'+esc('Football field: '+cleanTeam(away)+' left end zone, '+cleanTeam(home)+' right end zone. '+spot+(first!==null?', first down line marked':'') )+'">'+
  '<div class="nfl-field-layout">'+
  '<div class="nfl-field-endzone nfl-field-away"><strong>'+esc(cleanTeam(away))+'</strong></div>'+
  '<div class="nfl-field-play">'+
  '<div class="nfl-field-yards" aria-hidden="true"><span>10</span><span>20</span><span>30</span><span>40</span><span>50</span><span>40</span><span>30</span><span>20</span><span>10</span></div>'+
  line+(yards!==null?'<span class="nfl-field-scrimmage" style="left:'+yards+'%" aria-hidden="true"></span>':'')+ball+
  '</div><div class="nfl-field-endzone nfl-field-home"><strong>'+esc(cleanTeam(home))+'</strong></div>'+
  '</div><div class="nfl-field-caption"><span>'+esc(spot)+'</span>'+
  (first!==null?'<span>Yellow line: first down</span>':'<span>Updated with ESPN live plays</span>')+'</div></div>';
}
function nflLiveHTML(){
 const d=nflLiveDetail;if(!d?.live)return '';
 const heading=(d.period?'Q'+Number(d.period):'In progress')+(d.clock?' · '+d.clock:'');
 const stale=d.stale||Date.now()-Number(d.updatedAt||0)>45000;
 return '<div class="nfl-live-details"><strong>● '+esc(heading)+' · '+(stale?'Delayed':'Last reported')+'</strong>'+
 (d.downDistance?'<p class="nfl-down-distance">'+esc(d.downDistance)+'</p>':'')+
 (d.fieldPosition&&!String(d.downDistance||'').includes(d.fieldPosition)?'<p class="nfl-field-position">Ball at '+esc(d.fieldPosition)+'</p>':'')+
 (!d.downDistance&&!d.fieldPosition?'<p class="status">Down and ball position not available from the live feed</p>':'')+
 nflFieldHTML()+
 (d.lastPlay?'<p class="nfl-last-play">'+esc(d.lastPlay)+'</p>':'')+'</div>';
}
// ESPN scoreboard live situation for MLB. Never label an unknown base as empty.
function parseMLBLiveSource(board,summary,id){
 const competition=board?.competitions?.[0]||{};
 const header=summary?.header?.competitions?.[0]||{};
 const situation=competition.situation||header.situation||summary?.situation||{};
 const status=board?.status||competition.status||header.status||{};
 const last=(summary?.plays||[]).at(-1)||{},recent=situation.lastPlay||{};
 const number=(v,max)=>v!==undefined&&v!==null&&Number.isInteger(Number(v))&&Number(v)>=0&&Number(v)<=max?Number(v):null;
 const base=key=>Object.prototype.hasOwnProperty.call(situation,key)?situation[key]===true:null;
 const detail=String(status.type?.shortDetail||status.type?.detail||'');
 const half=/\btop\b/i.test(detail)?'Top':/\bbot(?:tom)?\b/i.test(detail)?'Bottom':
  ['Top','Bottom'].includes(last.period?.type)?last.period.type:'';
 return {eventId:id,live:status.type?.state==='in',updatedAt:Date.now(),
  inning:number(status.period,30),half,balls:number(situation.balls,4),
  strikes:number(situation.strikes,3),outs:number(situation.outs,3),
  bases:{first:base('onFirst'),second:base('onSecond'),third:base('onThird')},
  batter:String(situation.batter?.athlete?.displayName||'').slice(0,75),
  pitcher:String(situation.pitcher?.athlete?.displayName||'').slice(0,75),
  latestPlay:String(recent.text||last.text||'').slice(0,360)};
}
async function refreshMLBLiveDetail(){
 const game=mlbData?.game,id=String(game?.id||'');
 if(game?.status?.state!=='live'||!/^\d{1,15}$/.test(id)){
  if(mlbLiveDetail){mlbLiveDetail=null;replaceWidgetOnly('Sports',false)}
  mlbLiveLastEvent='';return;
 }
 if(mlbLiveBusy)return;
 mlbLiveBusy=true;
 try{
  if(mlbLiveLastEvent!==id){mlbLiveDetail=null;mlbLiveLastEvent=id}
  let d;
  try{
   const r=await fetch('/api/calendar/public/mlb/live?eventId='+encodeURIComponent(id),{cache:'no-store'});
   if(!r.ok)throw Error('MLB server HTTP '+r.status);
   d=await r.json();
  }catch(error){
   // Browser fallback for hosts whose server cannot reach ESPN.
   const root='https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/';
   const rs=await Promise.allSettled([
    fetch(root+'scoreboard?limit=100',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('scoreboard');return r.json()}),
    fetch(root+'summary?event='+encodeURIComponent(id),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('summary');return r.json()})
   ]);
   const board=rs[0].status==='fulfilled'?(rs[0].value.events||[]).find(x=>String(x.id)===id):null;
   const summary=rs[1].status==='fulfilled'?rs[1].value:null;
   if(!board&&!summary)throw Error('ESPN live game details unavailable');
   d=parseMLBLiveSource(board,summary,id);
  }
  if(String(mlbData?.game?.id||'')!==id)return;
  mlbLiveDetail=d?.live?d:null;
  replaceWidgetOnly('Sports',false);
  refreshGameTakeover();
 }catch(error){if(mlbLiveDetail)mlbLiveDetail.stale=true}
 finally{mlbLiveBusy=false}
}
// Visible base markers are driven by true/false/null, not guessed coordinates.
function mlbLiveHTML(){
 const d=mlbLiveDetail;
 if(!d?.live)return '';
 const stat=n=>n===null||n===undefined?'—':String(n);
 const base=(name,x,y)=>'<rect x="'+x+'" y="'+y+'" width="28" height="28" rx="3" transform="rotate(45 '+(Number(x)+14)+' '+(Number(y)+14)+')" class="mlb-base '+(d.bases?.[name]===true?'occupied':d.bases?.[name]===false?'empty':'unknown')+'"/>';
 const count=stat(d.balls)+'–'+stat(d.strikes);
 const dated=d.stale||Date.now()-Number(d.updatedAt||0)>45000;
 const inning=(d.half==='Top'?'▲ ':d.half==='Bottom'?'▼ ':'')+(d.inning||'—');
 return '<div class="mlb-live-details">'+
  '<div class="mlb-live-heading"><strong>⚾ '+esc(inning)+' · '+(dated?'Delayed':'Last reported')+'</strong><span>Count '+esc(count)+' · '+esc(stat(d.outs))+' outs</span></div>'+
  '<div class="mlb-game-diamond" role="img" aria-label="'+esc('Baseball diamond, first base '+(d.bases?.first===true?'occupied':d.bases?.first===false?'empty':'unknown')+', second base '+(d.bases?.second===true?'occupied':d.bases?.second===false?'empty':'unknown')+', third base '+(d.bases?.third===true?'occupied':d.bases?.third===false?'empty':'unknown'))+'">'+
  '<svg viewBox="0 0 280 220" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">'+
  '<path d="M140 191 L42 99 L140 7 L238 99 Z" class="mlb-diamond-outline"/>'+
  '<path d="M140 191 L140 7 M42 99 L238 99" class="mlb-diamond-lines"/>'+
  base('second',126,0)+base('third',28,85)+base('first',224,85)+
  '<path d="M130 185 L140 195 L150 185" class="mlb-home-plate"/></svg>'+
  '</div><div class="mlb-live-meta"><strong>B '+esc(stat(d.balls))+' · S '+esc(stat(d.strikes))+' · O '+esc(stat(d.outs))+'</strong>'+
  (d.batter?'<span>At bat: '+esc(d.batter)+'</span>':'')+
  (d.pitcher?'<span>Pitching: '+esc(d.pitcher)+'</span>':'')+'</div>'+
  (d.latestPlay?'<p class="mlb-last-play">'+esc(d.latestPlay)+'</p>':'')+
  '</div>';
}
// Publish normalized public Sports scores for paired native TVs. The web browser
// already has working ESPN CORS access when the VPS and tvOS cannot fetch them.
// A display key, device token, or authenticated admin cookie is required.
const sportsRelayLast={nfl:0,mlb:0};
const sportsRelayState={nfl:'',mlb:''};
let sportsRelayBusy={nfl:false,mlb:false};
async function publishSportsRelay(league,force=false){
 if(isProfilePreview)return;
 const feed=league==='nfl'?nflData:mlbData;
 if(!feed||!feed.game?.id||sportsRelayBusy[league])return;
 // A browser can have a valid calendar-admin cookie even before Dashboard Sync
 // initializes. Try the authenticated POST instead of silently skipping it.
 const now=Date.now(),minimum=feed.game.status?.state==='live'?13000:50000;
 if(!force&&now-sportsRelayLast[league]<minimum)return;
 sportsRelayBusy[league]=true;
 const headers={'Content-Type':'application/json'};
 if(syncKey)headers['X-Digitaloxide-Display-Key']=syncKey;
 if(pairedDeviceToken)headers['X-Digitaloxide-Device-Token']=pairedDeviceToken;
 const detail=league==='nfl'&&nflLiveDetail?.live&&
  (!nflLiveDetail.eventId||String(nflLiveDetail.eventId)===String(feed.game.id))?{...nflLiveDetail,eventId:String(feed.game.id)}:null;
 try{
  const response=await fetch('/api/calendar/public/sports/relay',{method:'POST',credentials:'same-origin',cache:'no-store',
   headers,body:JSON.stringify({league,team:feed.team||(league==='nfl'?s.nflTeam:s.mlbTeam),feed,detail})});
  if(!response.ok)throw Object.assign(new Error('HTTP '+response.status),{status:response.status});
  sportsRelayLast[league]=Date.now(); // throttle successful publishes only
  sportsRelayState[league]='connected';
 }catch(error){
  sportsRelayState[league]=error?.status===401?'sign-in':error?.status===403?'denied':
   'failed';
  // Limit repeated requests during extended network/provider outages.
  sportsRelayLast[league]=Date.now()-Math.max(0,minimum-15000);
 }finally{
  sportsRelayBusy[league]=false;
  if(sportsLeague===league)replaceWidgetOnly('Sports',false);
 }
}
function sportsRelayStatusHTML(league){
 const state=sportsRelayState[league];
 // Only show publishing diagnostics when there is a current game to relay.
 if(!state)return '';
 const msg=state==='connected'?'Apple TV Sports sync active':
  state==='sign-in'?'Apple TV Sports sync: sign in to Calendar Connect or pair this browser':
  state==='denied'?'Apple TV Sports sync: access denied':
  'Apple TV Sports sync: unable to publish';
 return '<p class="status sports-relay-status">'+esc(msg)+'</p>';
}
async function refreshNFL(){
 try{
  const r=await fetch('/api/calendar/public/nfl?team='+encodeURIComponent(s.nflTeam||'SEA'),{cache:'no-store'});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||'NFL feed unavailable');
  nflData=data;nflError=data.stale?'Showing saved result; NFL source unavailable':'';nflLastUpdate=Date.now();
 }catch(e){
  try{
   nflData=await nflBrowserFallback();
   nflLastUpdate=Date.now();
   nflError=nflData.partial?'Browser fallback · partial ESPN data':'Browser fallback · direct ESPN data';
  }catch(browserError){
   nflError='NFL feed unavailable: '+browserError.message;
  }
 }
 updateSportsVisibility();refreshGameTakeover();refreshNFLLiveDetail();publishSportsRelay('nfl');
}
async function refreshMLB(){
 const chosen=String(s.mlbTeam||'SEA').toUpperCase();
 try{
  const response=await fetch('/api/calendar/public/mlb?team='+encodeURIComponent(chosen),{cache:'no-store'});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'MLB feed unavailable');
  mlbData=data;mlbError=data.stale?'Showing saved MLB information':'';
  mlbLastUpdate=Date.now();
 }catch(e){
  // Same direct-browser fallback as NFL when VPS access to ESPN is blocked.
  try{
   mlbData=await mlbBrowserFallback(chosen);mlbError='';mlbLastUpdate=Date.now();
  }catch(err){mlbError='MLB status unavailable: '+err.message}
 }
 updateSportsVisibility();refreshGameTakeover();refreshMLBLiveDetail();publishSportsRelay('mlb');
}
async function mlbBrowserFallback(team){
 const root='https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/';
 const get=async path=>{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
  try{const response=await fetch(root+path,{cache:'no-store',signal:controller.signal});if(!response.ok)throw Error('MLB data source returned '+response.status);return response.json()}
  finally{clearTimeout(timeout)}
 };
 const [schedule,scoreboard,profile]=await Promise.allSettled([
  get('teams/'+encodeURIComponent(team.toLowerCase())+'/schedule'),get('scoreboard'),get('teams/'+encodeURIComponent(team.toLowerCase()))
 ]);
 if([schedule,scoreboard,profile].every(x=>x.status==='rejected'))throw Error('ESPN MLB unavailable');
 const events=[...(scoreboard.status==='fulfilled'?scoreboard.value.events||[]:[]),...(schedule.status==='fulfilled'?schedule.value.events||[]:[])];
 const aliases={OAK:'ATH',CWS:'CHW',WAS:'WSH'};
 const parse=e=>{
  const comp=e.competitions?.[0];if(!comp)return null;
  const state=e.status?.type?.state||comp.status?.type?.state||'pre';
  const teams=(comp.competitors||[]).map(t=>{
   const raw=t.score,score=raw==null?null:Number(typeof raw==='object'?raw.value??raw.displayValue:raw);
   return {abbr:aliases[t.team?.abbreviation]||t.team?.abbreviation||'',name:t.team?.displayName||'',home:t.homeAway==='home',score:state==='pre'||!Number.isFinite(score)?null:score};
  });
  if(teams.length!==2||!teams.some(t=>t.abbr===team))return null;
  const st=e.status||comp.status||{};
  return {id:e.id,date:e.date,teams,status:{state:state==='in'?'live':state==='post'?'final':'scheduled',detail:st.type?.shortDetail||'',period:st.period||0}};
 };
 const games=events.map(parse).filter(Boolean),now=Date.now();
 const live=games.find(g=>g.status.state==='live');
 const upcoming=games.filter(g=>g.status.state==='scheduled'&&new Date(g.date).getTime()>now-3600000).sort((a,b)=>new Date(a.date)-new Date(b.date))[0];
 const recent=games.filter(g=>g.status.state==='final'&&now-new Date(g.date).getTime()<30*3600000).sort((a,b)=>new Date(b.date)-new Date(a.date))[0];
 const tm=profile.status==='fulfilled'?profile.value.team||{}:{};
 const board=scoreboard.status==='fulfilled'?scoreboard.value.events||[]:[];
 const matched=board.flatMap(g=>g.competitions?.[0]?.competitors||[]).find(c=>(aliases[c.team?.abbreviation]||c.team?.abbreviation)===team);
 return {team,teamName:tm.displayName||matched?.team?.displayName||mlbTeams.find(t=>t.code===team)?.name||team,
 logo:tm.logos?.[0]?.href||matched?.team?.logo||'',
 record:tm.record?.items?.[0]?.summary||matched?.records?.[0]?.summary||'Record unavailable',division:tm.standingSummary||'',
 game:live||recent||upcoming||null,isLive:Boolean(live),seasonKnown:schedule.status==='fulfilled',offseason:!live&&!recent&&!upcoming,updatedAt:Date.now(),source:'ESPN MLB direct browser scores'};
}
async function loadMLBTeams(){
 try{
  const response=await fetch('/api/calendar/public/mlb/teams',{cache:'no-store'});
  if(!response.ok)throw Error('Team list unavailable');
  const data=await response.json();mlbTeams=Array.isArray(data.teams)?data.teams:[];
  if(tab==='Sports'&&$('dlg').open)panel();
 }catch{
  mlbTeams=[['ARI','Arizona Diamondbacks'],['ATL','Atlanta Braves'],['BAL','Baltimore Orioles'],['BOS','Boston Red Sox'],['CHC','Chicago Cubs'],['CHW','Chicago White Sox'],['CIN','Cincinnati Reds'],['CLE','Cleveland Guardians'],['COL','Colorado Rockies'],['DET','Detroit Tigers'],['HOU','Houston Astros'],['KC','Kansas City Royals'],['LAA','Los Angeles Angels'],['LAD','Los Angeles Dodgers'],['MIA','Miami Marlins'],['MIL','Milwaukee Brewers'],['MIN','Minnesota Twins'],['NYM','New York Mets'],['NYY','New York Yankees'],['ATH','Athletics'],['PHI','Philadelphia Phillies'],['PIT','Pittsburgh Pirates'],['SD','San Diego Padres'],['SF','San Francisco Giants'],['SEA','Seattle Mariners'],['STL','St. Louis Cardinals'],['TB','Tampa Bay Rays'],['TEX','Texas Rangers'],['TOR','Toronto Blue Jays'],['WSH','Washington Nationals']].map(([code,name])=>({code,name}));
 }
}
function changeSportsLeague(next){
 if(!sportsEnabledLeagues().includes(next))return;
 sportsLeague=next;sportsSwitchedAt=Date.now();replaceWidgetOnly('Sports',false);
}
async function loadNFLTeams(){
 try{
  const r=await fetch('/api/calendar/public/nfl/teams',{cache:'no-store'});
  if(!r.ok)throw Error('Team list unavailable');
  const data=await r.json();
  nflTeams=Array.isArray(data.teams)?data.teams:[];
  if(tab==='Sports'&&$('dlg').open)panel();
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
   if(status){status.textContent='Photo temporarily unavailable';status.parentElement.hidden=false;}
  };
  preload.src=slide.url;
 }
 if($('photoCaption')){$('photoCaption').textContent=slide.caption||'';if(browserFourCardActive())$('photoCaption').parentElement.hidden=!slide.caption;else $('photoCaption').parentElement.hidden=false;}
 if($('photoProgress'))$('photoProgress').textContent=browserFourCardActive()?'':(photoIndex+1)+' / '+photos.length;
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
 if(syncRole==='display')return;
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

function tick(){if(morningEndsAt)updateExperienceProgress('morningProgress',morningEndsAt,morningDuration);if(reminderEndsAt)updateExperienceProgress('reminderProgress',reminderEndsAt,reminderDuration);const d=new Date(),h=d.getHours();if(d.getMinutes()!==experienceMinute){experienceMinute=d.getMinutes();applyLivingBackground();maybeShowMorningBriefing();updateClockInfo()}$('greeting').textContent='Good '+(h<12?'morning':h<18?'afternoon':'evening')+(s.name?', '+s.name:'');if($('time'))$('time').textContent=d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',...(s.seconds?{second:'2-digit'}:{}),hour12:s.format==='12'});if($('date'))$('date').textContent=d.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'});if($('remoteClockTime'))$('remoteClockTime').textContent=d.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit',hour12:true});if($('remoteClockDate'))$('remoteClockDate').textContent=d.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});const next=$('grid')?.querySelector('.next-event-timer');
 if(next){const remaining=new Date(next.dataset.nextEvent).getTime()-Date.now();next.textContent=remaining<=0?'Starting now':remaining<3600000?Math.ceil(remaining/60000)+' min':remaining<86400000?Math.floor(remaining/3600000)+'h '+Math.ceil((remaining%3600000)/60000)+'m':Math.ceil(remaining/86400000)+'d away'}
 const kickoff=$('grid')?.querySelector('.nfl-kickoff');
 if(kickoff){
  const remaining=new Date(kickoff.dataset.kickoff).getTime()-Date.now();
  if(Number.isFinite(remaining)){
   const total=Math.max(0,Math.ceil(remaining/60000)),days=Math.floor(total/1440),hours=Math.floor(total%1440/60),minutes=total%60;
   const eventLabel=kickoff.dataset.sport==='mlb'?'First pitch':'Kickoff';
   kickoff.textContent=remaining<=0?eventLabel+' approaching':days?eventLabel+' in '+days+'d '+hours+'h':hours?eventLabel+' in '+hours+'h '+minutes+'m':eventLabel+' in '+minutes+'m';
  }
 }
 const updated=$('grid')?.querySelector('.nfl-update-time');
 if(updated){
  const elapsed=Date.now()-Number(updated.dataset.nflUpdated);
  updated.textContent=elapsed>0&&Number.isFinite(elapsed)?'Updated '+(elapsed<60000?'just now':Math.round(elapsed/60000)+'m ago')+' · Scores may be delayed':'Scores may be delayed';
 }
 const c=$('countdown');if(c){const diff=new Date(/^\d{4}-\d{2}-\d{2}$/.test(c.dataset.date)?c.dataset.date+'T00:00:00':c.dataset.date)-d;c.textContent=!Number.isFinite(diff)?'Date unavailable':diff<=0?'Departure day / past':Math.floor(diff/86400000)+'d '+Math.floor(diff/3600000)%24+'h '+Math.floor(diff/60000)%60+'m'}}
const ico=c=>c===0?'☀️':c<=2?'🌤️':c===3?'☁️':c<50?'🌫️':c<70?'🌧️':c<80?'❄️':c<85?'🌦️':c<90?'🌨️':'⛈️';
function weatherHTML(){
 const {current:c,daily:d,hourly:h}=weather;
 const days=(d.time||[]).slice(0,7);
 const fmtTime=iso=>iso?new Date(iso).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}):'—';
 const chance=d.precipitation_probability_max?.[0];
 const rain=chance!=null&&Number.isFinite(Number(chance))?Math.round(Number(chance))+'%':'—';
 const currentSummary=weatherDescription(c.weather_code);
 const validNumber=(x)=>x!==null&&x!==undefined&&Number.isFinite(Number(x));
 const numText=(x,suffix='')=>validNumber(x)?Math.round(Number(x))+suffix:'—';
 const weekly='<div class="forecast-grid" aria-label="Seven day weather forecast">'+days.map((t,i)=>
  '<div class="forecast-day"><small>'+new Date(t+'T12:00:00').toLocaleDateString('en',{weekday:'short'})+
  '</small><span class="forecast-symbol" aria-hidden="true">'+ico(d.weather_code[i])+'</span><span class="forecast-high">'+numText(d.temperature_2m_max?.[i],'°')+'</span><span class="forecast-low">'+numText(d.temperature_2m_min?.[i],'°')+'</span><span class="forecast-rain">'+(validNumber(d.precipitation_probability_max?.[i])?numText(d.precipitation_probability_max[i],'% rain'):'')+'</span></div>'
 ).join('')+'</div>';
 // Open-Meteo's hourly timestamps are expressed in the forecast timezone,
 // as is current.time. Compare local ISO strings directly, avoiding timezone shifts.
 const nowKey=String(c.time||'').slice(0,13);
 const hours=(h?.time||[]).map((time,i)=>({time,i})).filter(x=>x.time.slice(0,13)>=nowKey).slice(0,6);
 const todayLabel=hours.some(x=>x.time.slice(0,10)!==String(c.time||'').slice(0,10))?'Next 6 hours':'Rest of today';
 const hourly='<div class="today-forecast"><div class="today-summary"><div><strong>Today</strong><small>'+numText(d.temperature_2m_max?.[0],'°')+' high · '+numText(d.temperature_2m_min?.[0],'°')+' low</small></div><div><strong>'+rain+'</strong><small>Peak rain chance</small></div></div>'+
  '<div class="hourly-heading">'+todayLabel+' · hourly outlook</div>'+
  '<div class="hourly-grid">'+hours.map(({time,i})=>'<div class="hourly-slot"><small>'+esc(new Date(time).toLocaleTimeString(undefined,{hour:'numeric'}))+'</small><span class="forecast-symbol" aria-hidden="true">'+ico(h.weather_code?.[i]??0)+'</span><strong>'+numText(h.temperature_2m?.[i],'°')+'</strong><small class="hourly-rain">☔ '+numText(h.precipitation_probability?.[i],'%')+'</small></div>').join('')+'</div>'+
  '<div class="hourly-wind">Wind: '+numText(h?.wind_speed_10m?.[hours[0]?.i],s.unit==='F'?' mph':' km/h')+' · Forecast updated automatically</div></div>';
 const enabled=String(s.weatherRotateInterval??'20')!=='0';
 const canToday=hours.length>0;
 const slide=enabled&&canToday?weatherSlide%2:0;
 return '<div class="weather-current-summary"><small>'+esc(s.place.name)+'</small>'+
 '<div class="big">'+ico(c.weather_code)+' '+Math.round(c.temperature_2m)+'°'+s.unit+'</div>'+
 '<p>Feels like '+Math.round(c.apparent_temperature)+'° · Humidity '+c.relative_humidity_2m+'%</p>'+
 '<p class="weather-description">'+esc(currentSummary)+'</p></div>'+
 '<div class="weather-insights"><div><span>☔</span><small>Rain chance</small><strong>'+rain+'</strong></div>'+
 '<div><span>🌅</span><small>Sunrise</small><strong>'+esc(fmtTime(d.sunrise?.[0]))+'</strong></div>'+
 '<div><span>🌇</span><small>Sunset</small><strong>'+esc(fmtTime(d.sunset?.[0]))+'</strong></div></div>'+
 '<div class="weather-switcher"><span class="weather-view-label">'+(slide===0?'7-DAY FORECAST':'TODAY’S FORECAST')+'</span>'+
 (enabled&&canToday?'<div class="weather-switch-actions"><button type="button" class="weather-dot '+(slide===0?'active':'')+'" data-weather-view="0" aria-label="Show 7-day forecast" aria-pressed="'+(slide===0)+'"></button><button type="button" class="weather-dot '+(slide===1?'active':'')+'" data-weather-view="1" aria-label="Show today’s forecast" aria-pressed="'+(slide===1)+'"></button></div>':'')+'</div>'+
 '<div class="weather-panes"><div class="weather-pane '+(slide===0?'active':'')+'" data-weather-pane="0" aria-hidden="'+(slide!==0)+'">'+weekly+'</div>'+
 '<div class="weather-pane '+(slide===1?'active':'')+'" data-weather-pane="1" aria-hidden="'+(slide!==1)+'">'+hourly+'</div></div>'+
 (!s.displayMode?'<p class="status">'+esc(weather.alert||'Checking alerts…')+' · <a href="weather.html">Radar & forecast</a></p>':weather.alert&&weather.alert!=='No active NWS alerts'?'<p class="status" role="status">'+esc(weather.alert)+'</p>':'');
}
function changeWeatherSlide(value){
 if(!weather)return;
 if(String(s.weatherRotateInterval??'20')==='0')value=0;
 weatherSlide=value===1?1:0;
 weatherSlideChangedAt=Date.now();
 if(browserFourCardActive()){replaceWidgetOnly('Weather');return}
 const card=Array.from($('grid')?.children||[]).find(c=>c.dataset.widget==='Weather');
 if(!card)return;
 for(const pane of card.querySelectorAll('[data-weather-pane]')){
  const active=Number(pane.dataset.weatherPane)===weatherSlide;
  pane.classList.toggle('active',active);
  pane.setAttribute('aria-hidden',String(!active));
 }
 for(const dot of card.querySelectorAll('[data-weather-view]')){
  const active=Number(dot.dataset.weatherView)===weatherSlide;
  dot.classList.toggle('active',active);
  dot.setAttribute('aria-pressed',String(active));
 }
 const label=card.querySelector('.weather-view-label');
 if(label)label.textContent=weatherSlide===0?'7-DAY FORECAST':'TODAY’S FORECAST';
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
async function refreshWeather(){const id=++seq;try{const u=new URL('https://api.open-meteo.com/v1/forecast');Object.entries({latitude:s.place.lat,longitude:s.place.lon,timezone:'auto',temperature_unit:s.unit==='F'?'fahrenheit':'celsius',current:'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code',daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',hourly:'temperature_2m,precipitation_probability,weather_code,wind_speed_10m',wind_speed_unit:s.unit==='F'?'mph':'kmh',forecast_days:7}).forEach(([k,v])=>u.searchParams.set(k,v));const w=await json(u);if(id!==seq)return;weather=w;render();try{const a=await json('https://api.weather.gov/alerts/active?point='+s.place.lat.toFixed(4)+','+s.place.lon.toFixed(4));w.alert=a.features?.length?a.features.map(x=>x.properties.event).join(', '):'No active NWS alerts'}catch{w.alert='Weather alerts unavailable'}if(id===seq){render();refreshSmartExperience()}}catch{if(id===seq){weather=null;render()}}}
async function connect(){if(!s.connect||!token){remote={};render();return}try{const u=new URL(s.connect);if(u.protocol!=='https:')throw Error('HTTPS required');remote=await json(u,{headers:{Authorization:'Bearer '+token},cache:'no-store'});render();$('saved').textContent='Connection updated'}catch(e){remote={};render();$('saved').textContent='Connection failed: '+e.message}}
const tabs=['Dashboard Sync','General','Smart Experience','Weather','Clock','Calendars','Music & TV','MyVoyageBoard','Home Energy','Photos','Stocks','Sports','Services','Widgets','Connections','Backup'];
const field=(k,l,type='text')=>'<label>'+l+'</label><input data-key="'+k+'" type="'+type+'" value="'+esc(s[k])+'">';
const select=(k,l,items)=>'<label>'+l+'</label><select data-key="'+k+'">'+items.map(([v,t])=>'<option value="'+v+'" '+(s[k]===v?'selected':'')+'>'+t+'</option>').join('')+'</select>';
function smartExperienceSettings(){
 const checkbox=(key,label,description)=>'<div class="entry"><label><input type="checkbox" data-key="'+key+'" '+(s[key]?'checked':'')+'> '+label+'</label><p class="status">'+description+'</p></div>';
 return '<h3>Digitaloxide Smart Experience</h3><p class="status">Optional effects synchronize to paired TVs without changing your tile layout or Photos slideshow.</p>'+
 checkbox('experienceBackground','Living backgrounds','Subtle time-of-day and weather-reactive gradients behind your dashboard.')+
 checkbox('experienceMorning','Good Morning briefing','Once each day between 5 and 11 AM, show a short summary of weather, calendar, sports and voyages.')+
 select('experienceMorningSeconds','Morning briefing duration',[['30','30 seconds'],['45','45 seconds'],['60','1 minute']])+
 checkbox('experienceGameDay','Game Day takeover','During a live selected NFL or MLB game, temporarily highlight the scoreboard in a larger view.')+
 checkbox('experienceReducedMotion','Minimize animations','Use static gradients and transitions, including on wall displays.')+
 '<p class="status">These settings are also available at <a href="/admin" target="_blank" rel="noopener">Admin → Smart Experience</a>.</p>';
}
function panel(){
$('tabs').innerHTML=tabs.map(t=>'<button data-tab="'+t+'" class="'+(t===tab?'active':'')+'">'+t+'</button>').join('');
const p=$('panel');
if(tab==='Dashboard Sync')p.innerHTML=sharedSyncPanel();
if(tab==='General')p.innerHTML=field('name','Your name')+select('theme','Theme',[['dark','Dark'],['light','Light'],['auto','System']])+'<div class="entry"><label><input type="checkbox" data-key="fitScreen" '+(s.fitScreen?'checked':'')+'> Fit dashboard to one screen (no scrolling)</label><p class="status">Automatically resizes the entire dashboard to fit the display. Very small displays or many tiles will make text smaller. Edit Layout temporarily turns fitting off.</p></div>'+'<div class="entry"><label><input type="checkbox" data-key="displayMode" '+(s.displayMode?'checked':'')+'> Display-only mode (wall screen / no touch)</label><p class="status">Hide Clock mode, Radar & forecast, Open MyVoyageBoard, and footer weather links. Active weather alerts still appear. You can turn this off in Settings.</p></div>';
if(tab==='Smart Experience')p.innerHTML=smartExperienceSettings();
if(tab==='Weather')p.innerHTML=field('zip','City or US ZIP code')+select('unit','Temperature',[['F','Fahrenheit'],['C','Celsius']])+select('weatherRotateInterval','Alternate Today and 7-day forecast every',[['0','Off — show 7-day forecast'],['10','10 seconds'],['20','20 seconds'],['30','30 seconds'],['60','1 minute']])+'<p><button id="lookup">Find location</button></p><div id="matches"></div><p class="status">The weather tile changes views without refreshing the dashboard. This setting synchronizes to paired TVs.</p>';
if(tab==='Clock')p.innerHTML=select('format','Time format',[['12','12 hour'],['24','24 hour']])+'<label><input type="checkbox" data-key="seconds" '+(s.seconds?'checked':'')+'> Show seconds</label>';
if(tab==='Calendars'){
let top='<div class="entry"><label><input type="checkbox" data-key="midnightAsAllDay" '+(s.midnightAsAllDay!==false?'checked':'')+'> Show midnight calendar entries as “All day”</label><p class="status">Useful for imported cruise itineraries. Turn off if you have genuine 12:00 AM appointments. Events marked all-day by the provider always display as all-day.</p></div>'+
'<p>Live, read-only calendar syncing. Sign in to your private Digitaloxide Calendar Connect service once, then connect the accounts you want. No file uploads required.</p>';
if(!calendarStatus.authenticated)top+='<p class="status">Sign in with your Digitaloxide Home account to manage calendar connections. First-time setup and invitation registration are available in the portal.</p><p><a href="/admin#settings/calendars">Open account portal</a></p>';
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
if(calendarStatus.user?.role==='system-admin')top+='<details><summary>Advanced setup · '+label+' app registration</summary><p class="status">Only the dashboard owner completes this once. Your calendar users sign in normally afterward.</p><label>Application client ID</label><input data-calclient="'+provider+'" value="'+esc(cfg.id||'')+'" autocomplete="off"><label>Application client secret</label><input data-calsecret="'+provider+'" type="password" autocomplete="new-password" placeholder="'+(cfg.hasSecret?'Already saved — leave blank to keep':'Required for initial setup')+'"><p><button data-calconfig="'+provider+'">Save app configuration</button></p><small>Authorized callback: '+esc(location.origin)+'/api/calendar/'+provider+'/callback</small></details>';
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
if(tab==='Stocks')p.innerHTML='<h3>Stock watch tile</h3><p class="status">Rotate through up to eight stocks. The opening price is the first available regular-session price, not the previous closing price. On weekends it shows the last trading session.</p>'+field('stockSymbols','Ticker symbols (e.g., AAPL,NCLH)')+select('stockDisplayCount','Stocks shown at once', [['1','One stock'],['2','Two stocks']])+select('stockRotateInterval','Rotate stocks every', [['10','10 seconds'],['20','20 seconds'],['30','30 seconds'],['60','1 minute']])+'<label><input type="checkbox" data-key="showStockCharts" '+(s.showStockCharts!==false?'checked':'')+'> Show intraday mini-charts</label><p><button id="refreshStocks">Refresh stock prices</button></p><p class="status">'+esc(marketError||'Stock prices refresh approximately every five minutes.')+'</p>';
if(tab==='Sports')p.innerHTML='<h3>Sports tracker — NFL & MLB</h3><p class="status">Choose a team in each league. When both are enabled, the Sports tile rotates between them. NFL keeps its live scoreboard, and MLB shows live innings, scores, records and upcoming games.</p>'+
 '<label><input type="checkbox" data-key="sportsNFL" '+(s.sportsNFL!==false?'checked':'')+'> Show NFL</label>'+
 '<label>NFL team</label><select data-key="nflTeam">'+(nflTeams.length?nflTeams.map(t=>'<option value="'+esc(t.code)+'" '+(s.nflTeam===t.code?'selected':'')+'>'+esc(t.name)+'</option>').join(''):'<option value="'+esc(s.nflTeam)+'">'+esc(s.nflTeam)+' (loading teams…)</option>')+'</select>'+
 '<label><input type="checkbox" data-key="sportsMLB" '+(s.sportsMLB!==false?'checked':'')+'> Show MLB</label>'+
 '<label>MLB team</label><select data-key="mlbTeam">'+(mlbTeams.length?mlbTeams.map(t=>'<option value="'+esc(t.code)+'" '+(s.mlbTeam===t.code?'selected':'')+'>'+esc(t.name)+'</option>').join(''):'<option value="'+esc(s.mlbTeam)+'">'+esc(s.mlbTeam)+' (loading teams…)</option>')+'</select>'+
 '<label><input type="checkbox" data-key="sportsAutoSeason" '+(s.sportsAutoSeason!==false?'checked':'')+'> Automatically hide leagues when their season ends</label>'+select('sportsRotateInterval','Switch between NFL and MLB every',[['0','Manual selection only'],['10','10 seconds'],['20','20 seconds'],['30','30 seconds'],['60','1 minute']])+
 '<p><button id="refreshSports">Refresh sports status</button></p><p class="status">'+esc(nflError||'NFL data: ESPN public feed')+' · '+esc(mlbError||'MLB data: ESPN public feed')+'</p>'+
 '<p class="status">Live scores check about once per minute. Data may be delayed. When enabled, the Sports card skips off-season leagues. If neither selected team is active, the card hides until games approach.</p>';
if(tab==='Services')p.innerHTML='<label>Name|URL on each line</label><textarea data-key="services">'+esc(s.services)+'</textarea>';
if(tab==='Widgets')p.innerHTML='<p>Configure the four cards and optional fifth card in <a href="/admin#profiles">Dashboard Profiles</a>.</p>';
if(tab==='Connections'){p.innerHTML=field('connect','HTTPS connector endpoint')+'<label>Read-only token (memory only; not saved)</label><input id="token" type="password" autocomplete="off"><p><button id="test">Connect / refresh</button> <button id="disconnect">Disconnect</button></p><p class="status">Never enter a personal password or administrator token.</p>';$('token').value=token}
if(tab==='Backup')p.innerHTML='<button id="export">Export settings</button><label>Restore settings</label><input id="restore" type="file" accept=".json">';
if(syncRole==='display'&&tab!=='Dashboard Sync')p.querySelectorAll('input,select,textarea,button').forEach(el=>{if(el.dataset.key==='fitScreen'||el.dataset.key==='displayMode')return;el.disabled=true;});
}
$('tabs').onclick=e=>{const t=e.target.dataset.tab;if(t){tab=t;panel()}};
$('panel').onchange=async e=>{
const t=e.target,k=t.dataset.key;
if(k){if(syncRole==='display'&&!['fitScreen','displayMode'].includes(k))return;s[k]=t.type==='checkbox'?t.checked:t.value;save();if(k==='weatherRotateInterval'){weatherSlide=0;weatherSlideChangedAt=Date.now()}render();if(k.startsWith('experience'))refreshSmartExperience();if(k==='nflTeam'){nflData=null;refreshNFL()}
if(k==='mlbTeam'){mlbData=null;refreshMLB()}
if(k==='sportsNFL'||k==='sportsMLB'||k==='sportsAutoSeason'||k==='sportsRotateInterval'){sportsSwitchedAt=Date.now();updateSportsVisibility()}if(k==='stockSymbols'){stockSlideIndex=0;stockLastRotation=Date.now();marketData=null;tickerPageStart=0;renderBrowserBottomStrip();refreshStocks()}
if(k==='stockDisplayCount'||k==='stockRotateInterval'){stockSlideIndex=0;stockLastRotation=Date.now();replaceWidgetOnly('Stocks')}if(k==='photoAlbum'){photoData=null;photoIndex=0;refreshPhotos()}if(k==='voyageShip'&&$('shipPreview'))$('shipPreview').innerHTML=shipPhotoHTML(s.voyageShip,true);if(k==='unit')refreshWeather();if(k==='connect'){token='';remote={};render();panel()}}
if(t.dataset.widget){if(syncRole==='display')return;s.hidden=s.hidden.filter(x=>x!==t.dataset.widget);if(!t.checked)s.hidden.push(t.dataset.widget);save();render()}
if(t.dataset.sizeWidget){if(syncRole==='display')return;setTileSize(t.dataset.sizeWidget,t.value)}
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
$('grid').addEventListener('click',e=>{
 const sportButton=e.target.closest('[data-sports-league]');
 if(sportButton){e.preventDefault();changeSportsLeague(sportButton.dataset.sportsLeague);return}
 const weatherButton=e.target.closest('[data-weather-view]');
 if(weatherButton){e.preventDefault();changeWeatherSlide(Number(weatherButton.dataset.weatherView));return}
 const button=e.target.closest('[data-stock-step]');
 if(button){e.preventDefault();rotateStockSlides(Number(button.dataset.stockStep)||1)}
});
$('panel').onclick=async e=>{
const t=e.target;
if(t.id==='syncRefresh'){await refreshSharedSync();return}
if(t.id==='syncPublish'){await publishThisDashboard();return}
if(t.id==='syncReplace'){await publishThisDashboard(true);return}
if(t.id==='syncLoad'){syncConflict=false;syncDirty=false;syncVersion=0;syncConfigTag='';await refreshSharedSync();return}
if(t.id==='syncCreateKey'){await createDisplayKey();return}
if(t.id==='syncCopyKey'){try{await navigator.clipboard.writeText(syncNewDisplayKey);reportSyncStatus('Display key copied')}catch{reportSyncStatus('Copy the key shown above manually')}return}
if(t.id==='syncRevokeKey'){await revokeDisplayKey();return}
if(t.id==='syncJoin'){await joinDisplay();return}
if(t.id==='beginTvPairing'){await beginTvPairing();return}
if(t.id==='syncUnpair'){localStorage.removeItem('dx-device-token');pairedDeviceToken='';localStorage.removeItem('dx-display-key');localStorage.removeItem('dxhome');syncKey='';location.reload();return}
if(t.dataset.move){const [i,d]=t.dataset.move.split(',').map(Number);moveWidget(i,i+d)}
if(t.id==='photoRefresh')refreshPhotos();
if(t.id==='refreshStocks')refreshStocks();
if(t.id==='refreshNFL')refreshNFL();
if(t.id==='refreshSports'){refreshNFL();refreshMLB()}
if(t.dataset.unconfigured){calendarError='Sign-in requires one-time '+(t.dataset.unconfigured==='microsoft'?'Microsoft Entra':'Google Cloud')+' application registration. Open Advanced setup for this provider. The saved registration is reused for future sign-ins.';panel()}
if(t.id==='ecoConnect'){const accessKey=$('ecoAccess')?.value||'',secretKey=$('ecoSecret')?.value||'';try{await calendarAPI('/energy/ecoflow/connect',{method:'POST',body:JSON.stringify({accessKey,secretKey})});ecoError='EcoFlow account connected. Select a device and map its sensors.';await refreshEcoFlow(true);panel()}catch(e){ecoError=e.message;panel()}}
if(t.id==='ecoRefresh'){await refreshEcoFlow(true);panel()}
if(t.id==='ecoSave'){const selected=$('ecoDevice')?.value||'',fields={};for(const el of $('panel').querySelectorAll('select[data-ecometric]'))fields[el.dataset.ecometric]=el.value;try{await calendarAPI('/energy/ecoflow/configure',{method:'POST',body:JSON.stringify({selected,fields})});ecoError='EcoFlow sensor mapping saved';await refreshEcoFlow(true);panel()}catch(e){ecoError=e.message;panel()}}
if(t.id==='ecoDisconnect'&&confirm('Disconnect EcoFlow and delete saved API keys?')){try{await calendarAPI('/energy/ecoflow/disconnect',{method:'POST',body:'{}'});ecoStatus={connected:false,devices:[],fields:{}};ecoData=null;ecoError='EcoFlow disconnected';render();panel()}catch(e){ecoError=e.message;panel()}}
if(t.dataset.calconfig){const provider=t.dataset.calconfig,id=$('panel').querySelector('input[data-calclient="'+provider+'"]')?.value||'',secret=$('panel').querySelector('input[data-calsecret="'+provider+'"]')?.value||'';try{await calendarAPI('/provider-config/'+provider,{method:'POST',body:JSON.stringify({id,secret})});calendarError='Credentials saved for '+provider;await refreshCalendars(true);panel()}catch(e){calendarError=e.message;panel()}}
if(t.id==='calendarLogout'){try{await calendarAPI('/logout',{method:'POST',body:'{}'});localStorage.setItem('dx-account-change',String(Date.now()));location.reload()}catch(e){calendarError=e.message;panel()}}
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
$('syncStatus').onclick=()=>{tab='Dashboard Sync';panel();$('dlg').showModal()};
$('close').onclick=()=>$('dlg').close();
$('night').onclick=()=>document.body.classList.toggle('dim');
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{alert('Fullscreen unavailable')}};
async function calendarAPI(route,opts={}){const r=await fetch('/api/calendar'+route,{credentials:'same-origin',headers:{'Content-Type':'application/json',...(syncAccountId&&syncRole==='admin'?{'X-Digitaloxide-Account':syncAccountId}:{})},cache:'no-store',...opts});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Calendar API error '+r.status);return d}
async function refreshEcoFlow(force=false){
 try{
  if(syncRole==='display'){
   const result=await syncRequest('energy');
   ecoStatus={connected:result.connected,selected:result.selected,devices:result.devices||[],fields:result.fields||{}};
   ecoData=result.readings||null;
   ecoError=result.error||'';
   render();return;
  }
  if(!calendarStatus.authenticated){ecoStatus={connected:false,devices:[],fields:{}};ecoData=null;render();return}
  ecoStatus=await calendarAPI('/energy/ecoflow/status');
  if(ecoStatus.connected&&ecoStatus.selected)ecoData=await calendarAPI('/energy/ecoflow/readings'+(force?'?refresh=1':''));
  else ecoData=null;
  ecoError='';
 }catch(e){ecoError=e.message}
 render();
}
async function refreshCalendars(force=false){
 // Preview data is read with the signed-in account cookie only, not a
 // previously paired device token. Use the same read-only data as TVs.
 if(isProfilePreview){
  if(!profilePreviewReady)return;
  try{
   const doc=await syncRequest('calendar');
   calendarEvents=Array.isArray(doc.events)?doc.events:[];
   calendarError=Object.keys(doc.errors||{}).length?'Calendar sync unavailable for: '+Object.keys(doc.errors).join(', '):'';
   calendarStale=Boolean(doc.stale);
  }catch(e){calendarStale=true;calendarError='Calendar sync unavailable: '+e.message}
  try{
   const result=await syncRequest('energy');
   ecoStatus={connected:result.connected,selected:result.selected,devices:result.devices||[],fields:result.fields||{}};
   ecoData=result.readings||null;ecoError=result.error||'';
  }catch(e){ecoError=e.message}
  render();return;
 }
 try{
  if(syncRole==='display'){
   const doc=await syncRequest('calendar');
   calendarEvents=Array.isArray(doc.events)?doc.events:calendarEvents;
   calendarError=Object.keys(doc.errors||{}).length?'Calendar sync unavailable for: '+Object.keys(doc.errors).join(', '):'';
   calendarStale=Boolean(doc.stale);
   render();
   await refreshEcoFlow(force);
   return;
  }
  calendarStatus=await calendarAPI('/status');
  if(pairedDeviceToken||syncKey){return;}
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

    }else calendarStale=true;
   }else calendarStale=true;
   calendarError=errors.length?'Calendar sync failed for: '+errors.join(', '):'Last refreshed: '+new Date(d.refreshedAt||Date.now()).toLocaleTimeString();
  }else{
   calendarEvents=[];calendarLists={};calendarStale=true;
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

window.addEventListener('storage',e=>{if(e.key==='dx-account-change'&&!pairedDeviceToken&&!syncKey)location.reload()});
render();updateSharedSyncBadge();refreshSmartExperience();if(isProfilePreview)loadProfileBrowserPreview();else refreshSharedSync();setInterval(refreshSharedSync,15000);heartbeatDisplay();setInterval(heartbeatDisplay,15000);
$('tvPairNew').onclick=beginTvPairing;
$('tvPairCancel').onclick=()=>{$('tvPairOverlay').hidden=true;pairData=null;clearInterval(pairPolling)};
if((location.pathname.replace(/\/$/,'')==='/pair'||new URLSearchParams(location.search).has('pair'))&&!pairedDeviceToken&&!isProfilePreview)beginTvPairing();refreshPhotos();refreshWeather();loadNFLTeams();loadMLBTeams();refreshNFL();refreshMLB();refreshStocks();setInterval(refreshNFLLiveDetail,15000);setInterval(refreshMLBLiveDetail,15000);setInterval(()=>{if(nflData?.game?.status?.state==='live')publishSportsRelay('nfl');if(mlbData?.game?.status?.state==='live')publishSportsRelay('mlb')},15000);setInterval(tick,1000);setInterval(rotateBrowserTV,1000);setInterval(rotateCompactCards,1000);setInterval(rotateBrowserBottomStrip,1000);refreshBottomStripFacts();setInterval(refreshBottomStripFacts,30*60000);let lastPhotoChange=Date.now();setInterval(()=>{if(photoData?.photos?.length&&!document.hidden&&$('photoSlide')&&Date.now()-lastPhotoChange>=Number(s.photoInterval||20)*1000){photoIndex=(photoIndex+1)%photoData.photos.length;updatePhotoSlide();lastPhotoChange=Date.now()}},1000);refreshCalendars();setInterval(refreshWeather,600000);setInterval(refreshStocks,300000);
setInterval(()=>{
 const ms=Number(s.weatherRotateInterval??'20')*1000;
 if(ms>0&&(browserFourCardActive()?weather?.current:weather?.hourly?.time?.length)&&!document.hidden&&Date.now()-weatherSlideChangedAt>=ms)changeWeatherSlide((weatherSlide+1)%2);
},1000);
setInterval(()=>{
 const interval=Math.max(10,Number(s.stockRotateInterval)||20)*1000;
 if(!document.hidden&&marketData?.quotes?.length>Math.max(1,Math.min(2,Number(s.stockDisplayCount)||2))&&Date.now()-stockLastRotation>=interval)rotateStockSlides();
},1000);setInterval(()=>{if(nflData?.isLive||Date.now()-nflLastUpdate>=300000)refreshNFL()},60000);
setInterval(()=>{if(mlbData?.isLive||Date.now()-mlbLastUpdate>=300000)refreshMLB()},60000);
setInterval(updateSportsVisibility,300000);
setInterval(()=>{
 const interval=Number(s.sportsRotateInterval??'20')*1000;
 if(interval<=0||document.hidden||sportsEnabledLeagues().length<2||Date.now()-sportsSwitchedAt<interval)return;
 changeSportsLeague(sportsLeague==='nfl'?'mlb':'nfl');
},1000);setInterval(()=>{if(s.photoAlbum)refreshPhotos()},30*60000);setInterval(()=>refreshCalendars(),300000);setInterval(()=>{if(token)connect()},60000);
$('morningOverlay').addEventListener('click',e=>{if(e.target.id==='morningDismiss'){hideMorningBriefing();refreshGameTakeover()}});
$('gameTakeover').addEventListener('click',e=>{if(e.target.id==='gameDismiss'){gameTakeoverClosed=activeGameKey;$('gameTakeover').hidden=true}});
$('eventReminderOverlay').addEventListener('click',e=>{if(e.target.id==='reminderDismiss')hideEventReminder()});
setInterval(maybeShowEventReminder,1000);
setInterval(()=>{maybeShowMorningBriefing();if(s.experienceGameDay)refreshGameTakeover()},10000);
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});