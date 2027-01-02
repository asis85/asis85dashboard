'use strict';
// Release identity is compiled into the running application, not read from the latest manifest.
const DASHBOARD_VERSION='4.15.22';
let dashboardUpdate={target:'',state:'current'},dashboardUpdateBusy=false,dashboardUpdateLast=0,remoteScreenSchedule=null,nativeSettingsHoldUntil=0;
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const newsCategories={top:'Top stories',local:'Local news',national:'U.S. news',world:'World',technology:'Technology',sports:'Sports',business:'Business & finance',science:'Science',entertainment:'Entertainment',travel:'Travel & cruises',gaming:'Gaming',custom:'Custom topics',rss:'Custom RSS feeds'};
const weatherChoices=["Today's Weather",'7-Day Forecast'];
const names=['Clock','Weather','Calendar','Now Playing','MyVoyageBoard','Home Energy','Photos','Birthdays & Holidays','Stocks','Sports'];
const Appearance=DigitaloxideAppearance;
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
let plexPlayback=null,plexLastSuccess=0,plexRequestBusy=false,plexDismissed='',plexScope='';
const defaults={voyagePhotoLayout:'stacked',voyageShowPhoto:true,voyageShowCountdown:true,voyageRotateSeconds:'30',viewingDistance:"standard",viewingDistanceFeet:7,viewingScreenInches:0,stockLogos:true,stockLogoSize:100,sportsBranding:'full',sportsBrandLogos:false,familyMessagesSkipEmpty:true,packageTrackingSkipEmpty:true,takeoverPriority:'plex',takeoverPlexSeconds:'60',takeoverSportsSeconds:'30',sportsNotify:false,sportsNotifySeconds:'10',sportsNotifyPosition:'bottom',sportsNotifySound:false,sportsNotifyTouchdown:true,sportsNotifyFieldGoal:true,sportsNotifySafety:true,sportsNotifyNFLStart:true,sportsNotifyHomeRun:true,sportsNotifyRuns:true,sportsNotifyMLBStart:true,sportsNotifyFinal:false,dashboardTitle:'Digitaloxide',dashboardSubtitle:'Command Center',dashboardSubtitleVisible:true,clockInfoLeft:'none',clockInfoRight:'none',eventReminderEnabled:false,eventReminderLead:'30',eventReminderSeconds:'15',eventReminderStyle:'full',eventReminderSound:false,notificationVolume:'100',choreReminderSound:false,choreCompleteSound:false,familyMessageSound:false,eventReminderAllDay:false,eventReminderRepeat:false,name:'',theme:'dark',format:'12',seconds:true,displayMode:false,fitScreen:false,zip:'Olympia',unit:'F',place:{name:'Olympia, Washington',lat:47.0379,lon:-122.9007},widgets:names,hidden:[],tileSizes:{},photoAlbum:'',photoInterval:'20',weatherRotateInterval:'20',forecastLayout:'list',midnightAsAllDay:true,showUSHolidays:true,showBirthdayEvents:true,miniCalendarView:'month',calendarWeekStart:'sunday',calendarEventColors:true,stockSymbols:'AAPL,MSFT,NVDA',stockTickerLayout:'auto',stockTickerSymbol:true,stockTickerPrice:true,stockTickerDollarChange:true,stockTickerPercentChange:true,stockTickerPrevious:false,stockTickerYearRange:false,stockTickerMarket:true,stockTickerUpdated:true,stockTickerCharts:true,stockTickerOpen:true,stockTickerRange:true,stockTickerNames:true,showStockCharts:true,stockDisplayCount:'2',stockRotateInterval:'15',nflTeam:'SEA',mlbTeam:'SEA',sportsNFL:true,sportsMLB:true,sportsAutoSeason:true,sportsRotateInterval:'20',experienceBackground:false,experienceMorning:false,experienceMorningSeconds:'45',experienceGameDay:false,experienceReducedMotion:false,events:[],voyageName:'',voyageDate:'',voyageShip:'',voyagePort:'',connect:'',energyCapacity:'5',energyPercent:'',energyLoad:'',energySolar:''};
// Only dedicated displays retain the legacy offline dashboard cache. Account
// dashboards load from the server and never persist personal data in shared browser storage.
const previewRequested=/(?:^|[?&])preview(?:Draft|Profile)=/.test(location.search);
const dedicatedDisplay=!previewRequested&&Boolean(localStorage.getItem('dx-device-token')||localStorage.getItem('dx-display-key'));
let s;try{s=previewRequested?{...defaults}:{...defaults,...JSON.parse(localStorage.getItem(dedicatedDisplay?'dxhome':'dxhome-local')||'{}')}}catch{s={...defaults}}
if(!previewRequested&&!dedicatedDisplay){localStorage.removeItem('dxhome');try{sessionStorage.removeItem('dx-calendar-lastgood')}catch{}}
// Preserve existing widget ordering when new widgets are introduced.
// Upgrade prior NFL widget position, size and visibility without losing layout.
function migrateSportsLayout(config){
 if(!config||typeof config!=='object')return;
 delete config.services;
 if(config.tileSizes&&typeof config.tileSizes==='object')delete config.tileSizes.Services;
 if(config.widgetHeaders&&typeof config.widgetHeaders==='object')delete config.widgetHeaders.Services;
 for(const key of ['tvSlots','tvBrowserSlots'])if(Array.isArray(config[key]))config[key]=config[key].map(slot=>slot&&Array.isArray(slot.widgets)?{...slot,widgets:slot.widgets.filter(w=>w!=='Services')}:slot);
 if(Array.isArray(config.widgets)){
  config.widgets=config.widgets.map(n=>n==='NFL'?'Sports':n);
  config.widgets=[...new Set([...config.widgets.filter(n=>names.includes(n)),...names.filter(n=>!config.widgets.includes(n))])];
 }
 if(Array.isArray(config.hidden)){
  config.hidden=[...new Set(config.hidden.filter(n=>n!=='Services').map(n=>n==='NFL'?'Sports':n))];
 }
 if(config.tileSizes?.NFL&&!config.tileSizes?.Sports){
  config.tileSizes={...config.tileSizes,Sports:config.tileSizes.NFL};
 }
 if(config.tileSizes)delete config.tileSizes.NFL;
}
migrateSportsLayout(s);
const displayClock=DashboardTime.create();
const homeOSPrefs=DashboardTime.devicePreferences(location.search,previewRequested);
document.documentElement.classList.toggle("home-os-display",homeOSPrefs.enabled);
displayClock.setZone((dedicatedDisplay&&s.cachedDisplayZoneOverride)||homeOSPrefs.zone||(dedicatedDisplay?s.cachedEffectiveTimeZone:'local'));
const dashboardNow=()=>new Date(displayClock.now());
const dashboardEpoch=()=>displayClock.now();
const displayFormat=(date,opts,locale)=>displayClock.format(date,opts,locale);
function updateDisplayTime(data,started){
 const before=dashboardEpoch();
 if(data.serverTime!=null)displayClock.sync(data.serverTime,started);
 const inheritedZone=typeof data.effectiveTimeZone==='string'?(DashboardTime.validZone(data.effectiveTimeZone)||'local'):null;
 const override=data.displayTimeZone==='local'?'local':DashboardTime.validZone(data.displayTimeZone);
 const changed=inheritedZone!==null&&displayClock.setZone(override||homeOSPrefs.zone||inheritedZone);
 if(dedicatedDisplay&&inheritedZone!==null){const next=data.role==='none'?null:override;if((s.cachedDisplayZoneOverride||null)!==next){if(next)s.cachedDisplayZoneOverride=next;else delete s.cachedDisplayZoneOverride;cacheDashboardLocally()}}
 if(dedicatedDisplay&&inheritedZone!==null&&data.role!=='none'&&s.cachedEffectiveTimeZone!==inheritedZone){s.cachedEffectiveTimeZone=inheritedZone;cacheDashboardLocally()}
 if(dedicatedDisplay&&data.role==='none'&&s.cachedEffectiveTimeZone){delete s.cachedEffectiveTimeZone;cacheDashboardLocally()}
 return changed||Math.abs(dashboardEpoch()-before)>1500;
}
let token='',weather=null,remote={},tab='General',seq=0;
let weatherSlide=0,weatherSlideChangedAt=Date.now();
let calendarPage=0,calendarPageSize=4,calendarPages=1,calendarPageLast=Date.now(),calendarListSignature='';
let voyageSlide=0,voyageLast=Date.now();
let managedVoyageFeed=null,managedVoyageScope='',managedVoyageGeneration=0,managedVoyageBusy=false,managedVoyageLastFetch=0;

let calendarStatus={configured:false,authenticated:false,available:{},connected:[]},calendarLists={},calendarEvents=[],calendarError='',calendarProviders={};
let calendarLastSuccessful=0,calendarStale=false;
let calendarControl={mode:'dashboard',view:'month',seconds:120,quick:true};
if(dedicatedDisplay&&s.cachedCalendarControls)calendarControl={...calendarControl,...s.cachedCalendarControls};
let calendarView=calendarControl.view,calendarAnchor='',calendarOverride=null,calendarRotated=false,calendarElapsed=0,calendarModeLast=Date.now(),calendarViewSignature='',calendarMiniDay='';
let gridCalendarScope='',gridCalendarCache=new Map(),gridCalendarPending=new Map();


let ecoStatus={connected:false,devices:[],fields:{}},ecoData=null,ecoError='';
let photoData=null,photoError='',photoIndex=0,photoBusy=false;
let photoScope='',photoScopeGeneration=0,photoRetryAt=0,photoFailures=0,photoImageFailures=0,photoFreshAfterFailure=false;
let photoSwapSequence=0,photoLastGood=null,photoLinkedCache=new Map(),legacyFramePhotos=[],legacyFrameToken='';
let recoveryReports=[],recoverySerial=0,recoveryLastWake=0,recoveryNativeAwake=null,recoveryNativeSeen=0,recoveryScheduledSleep=null,recoveryFallbackBusy=false,recoveryFallbackLast=0;
function logRecovery(code){
 const item={id:Date.now()+'-'+(++recoverySerial)+'-'+Math.random().toString(36).slice(2,10),code};
 if(pairedDeviceToken&&!isProfilePreview)recoveryReports=[...recoveryReports,item].slice(-12);
 console.info('Dashboard recovery:',code);
}
let frameIcloudScope='',frameConfig=null,frameZone='local',frameManual=false,framePauseUntil=0,frameLast=0,frameIndex=-1,frameScope='',frameLoading=false,frameGeneration=0,frameCurrent='',frameURL='',frameCacheScope='',frameRetry=0;
let frameLinkedPhotos=new Map();
let frameLibraryManifest={albums:[],photos:[]},frameLibraryReport=null,frameLibraryCache=null,frameLibraryToken='',frameLibraryScope='',frameLibraryLast=0,frameLibraryBusy=false,frameLibraryPlan=new Set(),frameLibraryCached=new Set(),frameLibraryGeneration=0;
const frameLibraryInflight=new Map();
const favoriteFeeds={nfl:[],mlb:[]},favoriteRequests={nfl:0,mlb:0};let sportsPage=0;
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
 return ['/ship-photo/','/ship-info/ship-photo/'].reduce((all,dir)=>all.concat([...new Set(candidates)].map(x=>'https://myvoyageboard.com'+dir+encodeURIComponent(x)+'.png')),[]);
}
function shipPhotoHTML(name,preview=false){
 const urls=shipPhotos(name);
 if(!urls.length)return preview?'<p class="status" id="voyageShipHelp">Enter a ship name to preview its photo.</p>':'';
 return '<div class="ship-photo-wrap'+(preview?' ship-photo-preview':'')+'"><img class="ship-photo" data-ship-photo src="'+esc(urls[0])+'" alt="'+esc(name)+' ship" loading="lazy" referrerpolicy="no-referrer"><div class="ship-photo-fallback" hidden>🚢 Ship photo unavailable</div></div>';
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
 'dashboardTitle','dashboardSubtitle','dashboardSubtitleVisible','dashboardTitleColor','dashboardSubtitleColor','appearanceTheme','cardOpacity','cardAppearance','cardHeaderMode','widgetHeaders','plexMode','plexSlot','plexAccount','plexPlayer','plexShowPaused','plexShowSummary','plexArtworkSource','plexPoster','plexBackdrop','plexDimming','plexProgress','plexFinish','plexEpisodeArt','dashboardBackgroundColor','dashboardTextColor','dashboardAccentColor',
 'familyMessagesSkipEmpty','packageTrackingSkipEmpty','newsCategories','newsLocation','newsKeywords','newsRSSFeeds','newsRSSBranding','newsStyle','newsCategoryOrder','newsRotateSeconds','newsRefreshMinutes','newsMaxAgeHours','newsShowSource','newsShowLogo','newsShowTime','bottomStripWidgets',
 'clockInfoLeft','clockInfoRight','eventReminderEnabled','eventReminderLead','eventReminderSeconds','eventReminderStyle','eventReminderSound','notificationVolume','choreReminderSound','choreCompleteSound','familyMessageSound','eventReminderAllDay','eventReminderRepeat',
 'timeZone','name','theme','format','seconds','zip','unit','place','widgets','hidden','tileSizes','tvSlots','tvBrowserSlots','browserLayoutMode','browserLayoutSlots','browserLayoutSplit','tvBrowserStyle','bottomStripEnabled','bottomStripMode','bottomStripSeconds','bottomStripHeight','stockTickerStyle','stockTickerMovement','stockTickerSpeed','stockTickerCharts','stockTickerOpen','stockTickerRange','stockTickerNames','stockTickerLayout','stockTickerSymbol','stockTickerPrice','stockTickerDollarChange','stockTickerPercentChange','stockTickerPrevious','stockTickerYearRange','stockTickerMarket','stockTickerUpdated','viewingDistance','viewingDistanceFeet','viewingScreenInches','stockLogos','stockLogoSize',
 'photoAlbum','photoWidgetAlbumIds','photoInterval','weatherRotateInterval','forecastLayout','midnightAsAllDay','miniCalendarView','calendarWeekStart','calendarEventColors','showUSHolidays','showBirthdayEvents',
 'stockSymbols','showStockCharts','stockDisplayCount','stockRotateInterval','nflTeam','mlbTeam','nflTeams','mlbTeams','sportsBranding','sportsBrandLogos','sportsDisplayMode','sportsNFL','sportsMLB','sportsRotateInterval','sportsAutoSeason','experienceBackground','experienceMorning','experienceMorningSeconds','experienceGameDay','takeoverPriority','takeoverPlexSeconds','takeoverSportsSeconds','sportsNotify','sportsNotifySeconds','sportsNotifyPosition','sportsNotifySound','sportsNotifyTouchdown','sportsNotifyFieldGoal','sportsNotifySafety','sportsNotifyNFLStart','sportsNotifyHomeRun','sportsNotifyRuns','sportsNotifyMLBStart','sportsNotifyFinal','experienceReducedMotion','events',
 'voyageName','voyageDate','voyageShip','voyagePort','voyageShowPhoto','voyageShowCountdown','voyageRotateSeconds','voyagePhotoLayout',
 'energyCapacity','energyPercent','energyLoad','energySolar'
];
let syncAccountId=null,syncIdentityKnown=false;
let remoteReadability=null,householdOccasions=[],scheduledMessages=[],householdScope='',householdGeneration=0,householdBusy=false,scheduledActive=null,scheduledEnd=0;
let syncRole='none',syncInitialized=false,syncVersion=0,syncUpdatedAt=0,syncConfigTag='';
let syncError='',syncBusy=false,syncDirty=false,syncConflict=false,syncTimer=0,syncApplying=false;
let syncKey=previewRequested?'':localStorage.getItem('dx-display-key')||'';
let pairedDeviceToken=previewRequested?'':localStorage.getItem('dx-device-token')||'',pairData=null,pairPolling=0;
let lastDeviceRevision=-1,lastDeviceRefreshNonce=0,lastScheduleSelectionKey='',deviceName='Wall Display';
let tvLayoutMode='standard',tvCompact=false,tvKeepAwake=false,wakeLockSentinel=null;
let tvButtonVisibility={night:true,full:true,settings:true};
let browserTVColors={backgroundColor:null,textColor:null};
let displayAppearance=null,inheritedAppearance=null,activeAppearance=null;
if(dedicatedDisplay&&s.cachedDisplayAppearance){try{displayAppearance=Appearance.validate(s.cachedDisplayAppearance);inheritedAppearance=s.cachedInheritedAppearance||null}catch{}}

let browserTVSlide=[0,0,0,0,0,0],browserTVLast=[0,0,0,0,0,0];
let browserTVLayoutSignature='';
let activeBrowserMode=null,displayLayoutSchedule=dedicatedDisplay?s.cachedLayoutSchedule||null:null;
function desiredBrowserMode(){
 const t=displayClock.parts(dashboardNow());
 return DashboardLayout.scheduledLayout(s,pairedDeviceToken&&!isProfilePreview?displayLayoutSchedule:null,t.hour*60+t.minute);
}
function layoutTransitionBlocked(){
 return ['gameTakeover','plexOverlay','morningOverlay','eventReminderOverlay','scheduledMessageOverlay','choresOverlay','photoFrame','calendarOverlay','tvPairOverlay'].some(id=>$(id)?.hidden===false)||$('dlg')?.open||$('displayProfileDialog')?.open;
}
function syncBrowserLayoutMode(){
 const mode=desiredBrowserMode();
 if(activeBrowserMode===mode)return false;
 if(activeBrowserMode&&layoutTransitionBlocked())return false;
 activeBrowserMode=mode;browserTVSlide=[0,0,0,0,0,0];browserTVLast=[0,0,0,0,0,0];browserTVLayoutSignature='';return true;
}
function refreshLayoutSchedule(){
 if(!pairedDeviceToken||isProfilePreview||document.hidden)return;
 if(syncBrowserLayoutMode()){render();refreshNews();refreshFamily()}
}
let bottomFacts=[],bottomFactCurrentKey='',bottomStripLast=Date.now(),bottomStripFace=0;
const bottomFactPoolMax=320,bottomFactHistoryMax=512,bottomFactStorageKey='dx-public-facts-v2';
// Only public trivia and its display order are stored, never account information.
const bottomFactCanCache=typeof previewRequested==='undefined'||!previewRequested;
const localBottomFacts=[
 'Octopuses have three hearts.',
 'A day on Venus lasts longer than a Venusian year.',
 'Light from the Sun takes about eight minutes to reach Earth.',
 'A light-year measures distance, not time.',
 'Diamond and graphite are both forms of carbon.',
 'Sound travels faster through water than through air.',
 'Ice floats because solid water is less dense than liquid water.',
 'A spider has eight legs, while an insect has six.',
 'A cube has six square faces and twelve edges.',
 'The Moon reflects sunlight rather than producing its own visible light.',
 'Most of the air we breathe is nitrogen.',
 'A solar panel converts light energy into electrical energy.'
].map(text=>({text,source:'Offline fact'}));
const bottomFactKey=text=>String(text||'').trim().toLowerCase().replace(/\s+/g,' ').replace(/[.!?]+$/,'');
function cleanBottomFacts(items){
 const unique=new Map();
 for(const item of Array.isArray(items)?items:[]){
  const text=typeof item?.text==='string'?item.text.trim().replace(/\s+/g,' '):'';
  const source=typeof item?.source==='string'?item.source.slice(0,80):'';
  if(!text||text.length>230||/[<>]/.test(text)||/^factfacts/i.test(source))continue;
  const key=bottomFactKey(text);if(!key||unique.has(key))continue;
  unique.set(key,{text,source});if(unique.size>=bottomFactPoolMax)break;
 }
 return [...unique.values()];
}
let bottomFactHistory=[],bottomFactBusy=false;
if(bottomFactCanCache)try{
 const saved=JSON.parse(localStorage.getItem(bottomFactStorageKey)||'{}');
 bottomFacts=cleanBottomFacts(saved.facts);
 if(Array.isArray(saved.history))bottomFactHistory=[...new Set(saved.history.filter(x=>typeof x==='string'&&x.length<=230))].slice(-bottomFactHistoryMax);
}catch{}
function saveBottomFactCache(){
 if(!bottomFactCanCache)return;
 try{localStorage.setItem(bottomFactStorageKey,JSON.stringify({facts:bottomFacts,history:bottomFactHistory}))}catch{}
}
function selectBottomFact(){
 const eligible=cleanBottomFacts(bottomFacts);
 const pool=eligible.length?eligible:localBottomFacts;
 // Re-renders do not count as a new reading; keep the visible fact stable.
 const current=pool.find(f=>bottomFactKey(f.text)===bottomFactCurrentKey);
 if(current)return current;
 // Select unseen facts first; after a full cycle, use the least recently shown.
 const recent=new Map(bottomFactHistory.map((key,i)=>[key,i]));
 let fact=pool.find(f=>!recent.has(bottomFactKey(f.text)));
 if(!fact)fact=pool.reduce((old,f)=>recent.get(bottomFactKey(f.text))<recent.get(bottomFactKey(old.text))?f:old);
 const key=bottomFactKey(fact.text);bottomFactCurrentKey=key;
 bottomFactHistory=bottomFactHistory.filter(k=>k!==key).concat(key).slice(-bottomFactHistoryMax);
 saveBottomFactCache();return fact;
}
let tickerSignature='',tickerPageSize=1,tickerPageStart=0,tickerPageLast=Date.now(),tickerMeasureFrame=0,tickerSizingCache=null;
const tickerLogoFailures=new Map();
// News data is never
// stored in localStorage, and an in-flight response cannot cross profile/account scopes.
let newsArticles=[],newsCursor=0,newsLastRotate=0,newsLastFetch=0,newsScope='',newsRequestId=0,newsBusy=false,newsError='',newsStale=false,newsUnavailable=[];
function wantsNews(){return (!isProfilePreview||profilePreviewReady)&&(browserTVSlots().some(slot=>slot.widgets.includes('News'))||bottomStripPresent()&&DashboardLayout.bottomWidgets(s).includes('news'))}
function newsScopeKey(){return JSON.stringify([isProfilePreview?draftPreviewId||profilePreviewId:syncAccountId,syncRole,syncConfigTag,pairedDeviceToken,syncKey,wantsNews(),s.newsCategories,s.newsLocation,s.newsKeywords,s.newsRSSFeeds,s.newsRSSBranding,s.newsMaxAgeHours,s.newsCategoryOrder,s.place?.name,s.zip])}
function resetNewsScope(){
 const scope=newsScopeKey();if(scope===newsScope)return false;
 newsScope=scope;newsRequestId++;newsArticles=[];newsCursor=0;newsLastRotate=Date.now();newsLastFetch=0;newsBusy=false;newsError='';newsStale=false;newsUnavailable=[];return true;
}
function validNewsLink(value,category){try{const u=new URL(value);
 if(category==='rss')return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(u.hostname)&&/[a-z]/i.test(u.hostname.split('.').pop())?u.href:'';
 return u.origin==='https://news.google.com'&&!u.username&&!u.password&&/^\/(rss\/)?articles\//.test(u.pathname)?u.href:''
 }catch{return ''}}
function currentNewsArticles(){
 const maxAge=([6,12,24,48].includes(s.newsMaxAgeHours)?s.newsMaxAgeHours:24)*3600000;
 return newsArticles.filter(a=>a.publishedAt>=dashboardEpoch()-maxAge);
}
function validNewsLogo(value){
 return typeof value==='string'&&value.length<=90000&&/^data:image\/(?:png|jpeg|x-icon|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)?value:'';
}
function newsMeta(article){
 const category=article.category==='rss'?(typeof article.categoryLabel==='string'&&article.categoryLabel.trim()&&article.categoryLabel.length<=40?article.categoryLabel:'News'):(newsCategories[article.category]||'News');
 const showPublisher=s.newsShowSource!==false;
 const logo=showPublisher&&s.newsShowLogo!==false?validNewsLogo(article.publisherLogo):'';
 const publisher=showPublisher?'<span class="news-publisher">'+esc(article.source)+'</span>':'';
 const time=s.newsShowTime!==false?'<span class="news-published">'+esc(displayFormat(new Date(article.publishedAt),{month:'short',day:'numeric'})+' · '+displayFormat(new Date(article.publishedAt),{hour:'numeric',minute:'2-digit'}))+'</span>':'';
 return (logo?'<img class="news-publisher-logo" src="'+esc(logo)+'" alt="" width="48" height="32" onerror="this.hidden=true">':'')+'<span class="news-meta-labels">'+publisher+'<span class="news-category">'+esc(category)+'</span>'+time+'</span>';
}
function newsTitle(article){
 const url=validNewsLink(article.url,article.category),title=esc(article.title);
 return url&&!s.displayMode?'<a class="news-headline" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+title+'</a>':'<span class="news-headline">'+title+'</span>';
}
function newsHTML(bottom=false){
 resetNewsScope();
 const items=currentNewsArticles();
 if(!items.length)return '<div class="news-empty">'+esc(newsError||((!isProfilePreview&&syncRole==='none'&&syncIdentityKnown)?'Sign in or pair this display to load news.':newsLastFetch&&!newsBusy?'No recent headlines for the selected categories.':'Loading headlines…'))+'</div>';
 const index=newsCursor%items.length,article=items[index],style=s.newsStyle||'headline',status=newsStale?'Saved headlines · feed unavailable':newsUnavailable.length?'Some categories unavailable':'';
 const foot=status?'<small class="news-status">'+esc(status)+'</small>':'';
 if(style==='list'&&!bottom){
  const count=Math.min(3,items.length);
  return '<div class="news-list">'+Array.from({length:count},(_,i)=>items[(index+i)%items.length]).map(a=>'<article><div class="news-meta">'+newsMeta(a)+'</div>'+newsTitle(a)+'</article>').join('')+foot+'</div>';
 }
 const ticker=bottom&&style==='ticker'&&!tickerReducedMotion();
 return '<div class="news-story'+(ticker?' news-ticker':'')+'" style="--news-duration:'+([10,15,30,60].includes(s.newsRotateSeconds)?s.newsRotateSeconds:15)+'s"><div class="news-meta">'+newsMeta(article)+'</div><div class="news-title-wrap">'+newsTitle(article)+'</div>'+foot+'</div>';
}
function redrawNews(){
 replaceWidgetOnly('News');
 if(bottomStripPresent()&&DashboardLayout.bottomWidgets(s)[bottomStripFace%DashboardLayout.bottomWidgets(s).length]==='news')renderBrowserBottomStrip();
}
async function refreshNews(){
 const changed=resetNewsScope();
 if(changed)redrawNews();
 if(!wantsNews()||newsBusy||document.hidden||(!isProfilePreview&&syncRole==='none'))return;
 const scope=newsScope,requestId=newsRequestId,now=Date.now();
 const interval=(newsError?1:([5,15,30,60].includes(s.newsRefreshMinutes)?s.newsRefreshMinutes:15))*60000;
 if(newsLastFetch&&now-newsLastFetch<interval)return;
 newsBusy=true;newsLastFetch=now;
 try{
  let data;
  if(isProfilePreview){
   const route=draftPreviewId?'draft-preview/'+encodeURIComponent(draftPreviewId):encodeURIComponent(profilePreviewId);
   const response=await fetch('/api/calendar/dashboard-profiles/'+route+'/news',{credentials:'same-origin',cache:'no-store'});
   if(!response.ok)throw Error('News unavailable');data=await response.json();
  }else data=await syncRequest('news');
  if(scope!==newsScopeKey()||requestId!==newsRequestId)return;
  const articles=Array.isArray(data.articles)?data.articles.filter(a=>a&&typeof a.title==='string'&&a.title.length<=300&&typeof a.source==='string'&&a.source.length<=100&&Number.isFinite(a.publishedAt)&&newsCategories[a.category]&&validNewsLink(a.url,a.category)).slice(0,60):[];
  // Keep a currently visible headline when refreshing rather than jumping on every fetch.
  const old=currentNewsArticles(),oldLink=old.length?old[newsCursor%old.length].url:'';
  const logos=Array.isArray(data.publisherLogos)?data.publisherLogos.slice(0,16):[];
  newsArticles=articles.map(a=>({...a,publisherLogo:Number.isInteger(a.logoIndex)&&a.logoIndex>=0&&a.logoIndex<logos.length?validNewsLogo(logos[a.logoIndex]):''}));
  const index=currentNewsArticles().findIndex(a=>a.url===oldLink);newsCursor=index<0?0:index;
  newsStale=data.stale===true;newsUnavailable=Array.isArray(data.unavailableCategories)?data.unavailableCategories:[];
  newsError=!articles.length&&newsUnavailable.length?'News feeds temporarily unavailable.':'';
  newsLastRotate=Date.now();
 }catch{
  if(scope!==newsScopeKey()||requestId!==newsRequestId)return;
  newsError='News temporarily unavailable. Retrying…';newsStale=!!newsArticles.length;
 }finally{if(scope===newsScopeKey()&&requestId===newsRequestId){newsBusy=false;redrawNews()}}
}
function rotateNews(){
 if(resetNewsScope())redrawNews();
 if(!wantsNews()||document.hidden)return;
 const interval=([10,15,30,60].includes(s.newsRotateSeconds)?s.newsRotateSeconds:15)*1000;
 if(Date.now()-newsLastRotate>=interval){newsLastRotate=Date.now();newsCursor++;redrawNews()}
 refreshNews();
}
// Family feeds are private, in-memory only and tied to the active account,
 // credential and profile. The server owns calendar purpose classification.
let familyFeedData=null,familyError='',familyScope='',familyGeneration=0,familyBusy=false,familyLastFetch=0,familyEpoch=Date.now(),familyRenderSignature='';
function wantsFamily(){return (!isProfilePreview||profilePreviewReady)&&browserTVSlots().some(slot=>slot.widgets.some(w=>DashboardLayout.familyWidgets.includes(w)))}
function familyScopeKey(){return JSON.stringify([isProfilePreview?draftPreviewId||profilePreviewId:syncAccountId,syncRole,syncConfigTag,pairedDeviceToken,syncKey,wantsFamily()])}
function resetFamilyScope(){
 const key=familyScopeKey();if(key===familyScope)return;
 familyScope=key;familyGeneration++;familyFeedData=null;familyError='';familyBusy=false;familyLastFetch=0;familyEpoch=Date.now();familyRenderSignature='';
}
function familyItems(widget,now=dashboardNow()){
 if(!familyFeedData)return [];
 return widget==='Household Messages'?DashboardLayout.activeFamilyMessages(familyFeedData.messages,now,localDayKey(now)):familyFeedData.trackingCandidates;
}
function familyExclusions(){
 return DashboardLayout.familyWidgets.filter(w=>DashboardLayout.familySkip(s,w)&&!familyItems(w).length);
}
function familyFace(widget,now=dashboardNow()){
 const list=familyItems(widget,now),index=list.length?Math.floor(Math.max(0,Date.now()-familyEpoch)/12000)%list.length:0;
 return {item:list[index],index,count:list.length};
}
function familyHTML(widget){
 const message=widget==='Household Messages',{item,index,count}=familyFace(widget);
 if(!item){
  const text=familyError?'Family calendar temporarily unavailable':!familyFeedData?'Loading family calendar…':message?'No active household messages':'No packages to track';
  return '<div class="family-content family-empty"><span>'+esc(text)+'</span></div>';
 }
 const title=message?(item.title||item.description):item.carrierHint||'Carrier not identified';
 const description=message?(item.title?item.description:''):item.trackingNumber;
 const tracking=!message&&item.tracking;
 const detail=message?(item.allDay?'All-day message':'Household reminder'):tracking?(tracking.stale?'Last known carrier status':'Carrier status · '+tracking.provider):'Tracking number · live status unavailable';
 const step=tracking?({label:1,transit:2,out:3,delivered:4})[tracking.status]||0:0;
 const delivery=tracking?.eta&&/^\d{4}-\d{2}-\d{2}$/.test(tracking.eta)?new Date(tracking.eta+'T12:00:00').toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}):'';
 const live=tracking?'<strong class="package-status">'+esc(tracking.label||'Awaiting carrier update')+'</strong>'+
  (step?'<div class="package-progress" aria-label="'+esc(tracking.label)+'">'+[1,2,3,4].map(n=>'<span class="'+(n<=step?'complete':'')+'"></span>').join('')+'</div>':'')+
  (delivery&&tracking.status!=='delivered'?'<div class="family-description">Expected '+esc(delivery)+'</div>':'')+
  (tracking.location?'<small>'+esc(tracking.location)+'</small>':'')+
  (tracking.detail&&tracking.detail!==tracking.label?'<small>'+esc(tracking.detail)+'</small>':''):'';

 return '<div class="family-content"><div class="family-meta">'+esc(detail)+'</div><strong class="family-title">'+esc(title)+'</strong>'+
 (description?'<div class="family-description'+(message?'':' tracking-number')+'">'+esc(description)+'</div>':'')+
 live+(count>1?'<small class="family-page">'+(index+1)+' of '+count+'</small>':'')+'</div>';
}
function redrawFamilyIfChanged(){
 if(!wantsFamily())return;
 const next=JSON.stringify([familyError,!!familyFeedData,...DashboardLayout.familyWidgets.map(w=>familyFace(w))]);
 if(next===familyRenderSignature)return;
 familyRenderSignature=next;
 render();
}
async function refreshFamily(){
 resetFamilyScope();
 if(!wantsFamily()||familyBusy||document.hidden||(!isProfilePreview&&syncRole==='none'))return;
 if(familyLastFetch&&Date.now()-familyLastFetch<60000)return;
 const generation=familyGeneration,scope=familyScope;
 familyBusy=true;familyLastFetch=Date.now();
 try{
  let data;
  if(isProfilePreview){
   // Preview is an authenticated account page, not a paired-display request.
   const response=await fetch('/api/calendar/family-calendar',{credentials:'same-origin',cache:'no-store'});
   if(!response.ok)throw Error('Family calendar unavailable');
   data=await response.json();
  }else data=await syncRequest('family-calendar');
  if(generation!==familyGeneration||scope!==familyScopeKey())return;
  if(data.stale||Object.keys(data.errors||{}).length)throw Error('Family calendar temporarily unavailable');
  const messages=Array.isArray(data.messages)?data.messages.filter(e=>e&&typeof e.date==='string'&&typeof e.title==='string'&&typeof e.description==='string').slice(0,1000):[];
  const trackingCandidates=Array.isArray(data.trackingCandidates)?data.trackingCandidates.filter(e=>e&&typeof e.trackingNumber==='string'&&/^[A-Z0-9]{10,22}$/.test(e.trackingNumber)).slice(0,250):[];
  const next={messages,trackingCandidates};
  if(JSON.stringify(next)!==JSON.stringify(familyFeedData))familyEpoch=Date.now();
  familyFeedData=next;familyError='';
 }catch{
  if(generation!==familyGeneration||scope!==familyScopeKey())return;
  // Do not retain a deleted or reclassified family note on a failed refresh.
  familyFeedData=null;familyError='Family calendar temporarily unavailable';
 }finally{
  if(generation===familyGeneration&&scope===familyScopeKey()){familyBusy=false;redrawFamilyIfChanged()}
 }
}
function tickFamily(){
 resetFamilyScope();redrawFamilyIfChanged();refreshFamily();
}
function bottomStripPresent(){return (!isProfilePreview||profilePreviewReady)&&s.bottomStripEnabled!==false}
function tickerNumber(value){return value!=null&&Number.isFinite(Number(value))?Number(value):null}
function tickerMoney(value,currency){
 const n=tickerNumber(value);if(n===null)return '—';
 const amount=Math.abs(n).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
 return (n<0?'−':'')+(currency==='USD'?'$':currency?currency+' ':'')+amount;
}
function tickerMarketLabel(state){
 return ({REGULAR:'Market open',PRE:'Pre-market',PREPRE:'Pre-market',POST:'After hours',POSTPOST:'After hours',CLOSED:'Market closed'})[String(state||'').toUpperCase()]||'Status unavailable';
}
function stockLogoHTML(q){
 if(s.stockLogos===false||q.logoAvailable!==true||!q.symbol)return '';
 return '<img class="stock-company-logo" data-stock-logo alt="" src="/api/calendar/public/stock-logo?symbol='+encodeURIComponent(q.symbol)+'" decoding="async">';
}
function tickerReducedMotion(){return s.experienceReducedMotion===true||Boolean(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)}
const tickerOptionalFields=['stockTickerPrevious','stockTickerYearRange'];
const tickerFields=['stockLogos','stockTickerNames','stockTickerSymbol','stockTickerPrice','stockTickerDollarChange','stockTickerPercentChange','stockTickerOpen','stockTickerPrevious','stockTickerRange','stockTickerYearRange','stockTickerCharts','stockTickerMarket','stockTickerUpdated'];
function tickerField(key){return tickerOptionalFields.includes(key)?s[key]===true:s[key]!==false}
function tickerCard(q,headerMode=DashboardLayout.headerMode(s,'stocks'),includeTitle=true){

 const price=tickerNumber(q.price),prev=tickerNumber(q.previous);
 const change=price!==null&&prev!==null&&prev>0?price-prev:null;
 const pct=change===null?null:change/prev*100,trend=change===null||change===0?'neutral':change>0?'up':'down';
 const delta=change===null?'Change unavailable':(change>0?'▲ +':change<0?'▼ −':'— ')+tickerMoney(Math.abs(change),q.currency);
 const percent=pct===null?'—':(pct>0?'+':'')+pct.toFixed(2)+'%';
 const stats=[];
 if(tickerField('stockTickerOpen'))stats.push(['Open',q.openPrice]);
 if(tickerField('stockTickerPrevious'))stats.push(['Prev. close',q.previous]);
 if(tickerField('stockTickerRange'))stats.push(['High',q.dayHigh],['Low',q.dayLow]);
 if(tickerField('stockTickerYearRange'))stats.push(['52w high',q.yearHigh],['52w low',q.yearLow]);
 const quoteTime=tickerNumber(q.marketTime),quoteDate=quoteTime!==null&&quoteTime>0?new Date(quoteTime*1000):null;
 const timestamp=quoteDate?(localDayKey(quoteDate)!==localDayKey(dashboardNow())?displayFormat(quoteDate,{month:'short',day:'numeric'})+' ':'')+displayFormat(quoteDate,{hour:'numeric',minute:'2-digit'}):'—';
 const status=q.stale?'Saved quote':price===null?'Unavailable':tickerMarketLabel(q.state);
 const logo=(tickerLogoFailures.get(q.symbol)||0)>Date.now()?'':stockLogoHTML(q),showSymbol=tickerField('stockTickerSymbol');
 // A logo-only profile still needs to identify the stock if the provider has
 // no logo or an image request fails. If the symbol is enabled, don't repeat it.
 const fallback=tickerField('stockLogos')&&!showSymbol&&q.symbol?'<b class="ticker-logo-fallback'+(logo?'':' is-visible')+'">'+esc(q.symbol)+'</b>':'';
 const logoSlot=logo||fallback?'<div class="ticker-logo">'+logo+fallback+'</div>':'';
 const symbol=showSymbol?'<b>'+esc(q.symbol||'—')+'</b>':'';
 const name=tickerField('stockTickerNames')&&q.name?'<span>'+esc(q.name)+'</span>':'';
 const priceHTML=tickerField('stockTickerPrice')?'<b>'+esc(tickerMoney(price,q.currency))+'</b>':'';
 const changes=[tickerField('stockTickerDollarChange')?delta:'',tickerField('stockTickerPercentChange')?percent:''].filter(Boolean);
 const identity=(symbol||name?'<div class="ticker-name">'+symbol+name+'</div>':'')+
  (priceHTML||changes.length?'<div class="ticker-price-line">'+priceHTML+(changes.length?'<span class="ticker-change stock-'+trend+'">'+esc(changes.join(' · '))+'</span>':'')+'</div>':'');
 const primary=logoSlot||identity?'<div class="ticker-primary">'+logoSlot+(identity?'<div class="ticker-identity">'+identity+'</div>':'')+'</div>':'';
 const chart=tickerField('stockTickerCharts')?(stockSparkline(q.chart,trend,q.symbol,q.chartDay)||'<span class="ticker-chart-unavailable">Chart unavailable</span>'):'';
 const details=stats.length?'<div class="ticker-stats">'+stats.map(([label,v])=>'<span>'+label+' <b>'+esc(tickerMoney(v,q.currency))+'</b></span>').join('')+'</div>':'';
 const heading=headerMode==='icon'?'↑':headerMode==='full'&&s.cardHeaderMode==='custom'?'↑ MARKET WATCH':'MARKET WATCH';
 const title=!includeTitle||headerMode==='hidden'?'':'<b class="ticker-header-label">'+heading+'</b>';
 const market=tickerField('stockTickerMarket')?'<span class="ticker-quote-status">'+esc(status)+'</span>':'';
 const updated=tickerField('stockTickerUpdated')?'<span class="ticker-quote-status">Updated '+esc(timestamp)+'</span>':'';
 const notice=marketError||q.stale||price===null?'Some quotes unavailable · saved prices may be shown':'Quotes may be delayed';
 return '<article class="ticker-card" aria-label="'+esc(q.symbol||'Stock')+'">'+
  '<div class="ticker-data">'+(primary+details+chart||(!market&&!updated?'<span class="ticker-empty">No information selected</span>':''))+'</div>'+
  '<div class="ticker-meta"><div class="ticker-heading">'+title+market+updated+'</div><small class="ticker-data-notice">'+esc(notice)+'</small></div></article>';
}

function tickerPageCount(viewport,quotes){
 const width=viewport.clientWidth||window.innerWidth||320, height=viewport.clientHeight;
 const scale=DashboardLayout.readabilityScale(s,4,'Stocks');
 // Reuse the measured fit across rotation pages. Pi displays don't need to
 // reflow every quote in the watchlist when only the visible page changes.
 const sizingKey=JSON.stringify([width,height,scale,window.innerWidth,window.innerHeight,s.stockTickerLayout,s.stockLogoSize,s.cardHeaderMode,DashboardLayout.headerMode(s,'stocks'),tickerFields.map(tickerField),marketError,quotes,quotes.map(q=>(tickerLogoFailures.get(q.symbol)||0)>Date.now())]);
 if(tickerSizingCache?.key===sizingKey){viewport.style.setProperty('--ticker-fit',String(tickerSizingCache.fit));return tickerSizingCache.count}
 const statCount=(tickerField('stockTickerOpen')?1:0)+(tickerField('stockTickerPrevious')?1:0)+(tickerField('stockTickerRange')?2:0)+(tickerField('stockTickerYearRange')?2:0);
 const preferred=({large:2,balanced:3,compact:4})[s.stockTickerLayout]||6;
 // More selected fields and longer viewing distances mean fewer stocks.
 const minWidth=(190+statCount*48+(tickerField('stockTickerCharts')?78:0))*scale;
 let count=Math.max(1,Math.min(preferred,quotes.length,Math.floor(width/minWidth)));
 // Test real content for every quote, not just the current rotation page.
 // A hidden, same-size measuring group catches long company names and tall details.
 const probe=document.createElement('div');probe.className='ticker-probe';probe.setAttribute('aria-hidden','true');
 probe.innerHTML=quotes.map(q=>tickerCard(q)).join('');viewport.append(probe);
 const cards=[...probe.children];
 const fits=(n,fontScale)=>{
  probe.style.setProperty('--ticker-fit',String(fontScale));
  probe.style.setProperty('--ticker-probe-width',Math.floor(width/n)+'px');
  return cards.every(card=>{
   if(card.scrollWidth>card.clientWidth+1||(height&&card.scrollHeight>height+1))return false;
   const box=card.getBoundingClientRect();
   return [...card.querySelectorAll('.ticker-primary,.ticker-logo,.ticker-name,.ticker-price-line,.ticker-stats>span,.stock-sparkline,.ticker-meta,.ticker-quote-status,.ticker-data-notice')].every(el=>{
    if(!el.getClientRects().length)return true;
    const r=el.getBoundingClientRect();
    return r.left>=box.left-1&&r.right<=box.right+1&&r.top>=box.top-1&&r.bottom<=box.bottom+1&&el.scrollWidth<=el.clientWidth+1;
   });
  });
 };
 let fit=1;
 if(height){
  fits(count,1);
  if(cards[0]?.clientWidth){
   while(count>1&&!fits(count,1))count--;
   // Grow (not just shrink) the typography down to the available height and
   // width. Measure all quotes so rotation doesn't make the size jump.
   let lo=.25,hi=2.6;
   if(fits(count,1))lo=1;else hi=1;
   if(fits(count,hi))lo=hi;
   else for(let i=0;i<12;i++){const mid=(lo+hi)/2;if(fits(count,mid))lo=mid;else hi=mid}
   fit=lo;
  }
 }
 probe.remove();
 viewport.style.setProperty('--ticker-fit',String(fit));
 if(height)tickerSizingCache={key:sizingKey,count,fit};
 return count;
}
function measureTicker(){
 cancelAnimationFrame(tickerMeasureFrame);
 tickerMeasureFrame=requestAnimationFrame(()=>{
  const viewport=$('browserBottomStrip')?.querySelector('.ticker-viewport');
  const quotes=marketData?.quotes||[];if(!viewport||!quotes.length)return;
  const count=tickerPageCount(viewport,quotes);
  if(count!==tickerPageSize){tickerPageSize=count;tickerPageStart=Math.floor(tickerPageStart/count)*count;tickerSignature='';renderBrowserBottomStrip()}
 });
}
function renderBrowserBottomStrip(){
 const active=bottomStripPresent();document.body.classList.toggle('browser-has-fifth-strip',active);
 document.body.style.setProperty('--bottom-strip-height',DashboardLayout.bottomHeight(s)+'vh');
 let node=$('browserBottomStrip');
 if(!active){if(node)node.remove();tickerSignature='';return}
 if(!node){node=document.createElement('section');node.id='browserBottomStrip';node.className='browser-bottom-strip';node.setAttribute('aria-label','Full-width dashboard card');$('grid').insertAdjacentElement('afterend',node);tickerSignature=''}
 applySlotAppearance(node,4);
 const quotes=marketData?.quotes||[];
 const widgets=DashboardLayout.bottomWidgets(s),mode=widgets[bottomStripFace%widgets.length];
 node.style.setProperty("--readability-scale",String(DashboardLayout.readabilityScale(s,4,mode)));
 const headerMode=DashboardLayout.headerMode(s,mode);node.dataset.headerMode=headerMode;node.setAttribute('aria-label',mode==='facts'?'Random facts':mode==='news'?'News':'Market watch');
 const headerText=(title,icon)=>headerMode==='icon'?icon:headerMode==='full'&&s.cardHeaderMode==='custom'?icon+' '+title:title;
 node.classList.toggle('has-fact',mode==='facts');
 if(mode!=='facts')node.style.removeProperty('--bottom-fact-font');
 if(mode!=='news')node.style.removeProperty('--adaptive-text-scale');
 if(mode==='news'){
  tickerSignature='';node.classList.remove('has-stock-ticker');node.classList.add('has-news');
  const html='<strong'+(headerMode==='hidden'?' hidden':'')+'>'+headerText('NEWS','▤')+'</strong>'+newsHTML(true);if(node._newsHTML!==html){node.innerHTML=html;node._newsHTML=html}
  scheduleAdaptiveText();return;
 }
 node.classList.remove('has-news');node._newsHTML=null;
 if(mode==='stocks'){
  if(tickerPageStart>=quotes.length)tickerPageStart=0;
  const visible=quotes.slice(tickerPageStart,tickerPageStart+tickerPageSize);
  const signature=JSON.stringify([mode,headerMode,quotes,marketError,s.stockTickerLayout,tickerFields.map(tickerField),s.stockLogoSize,DashboardLayout.bottomHeight(s),DashboardLayout.readabilityScale(s,4,'Stocks'),tickerPageStart,tickerPageSize]);
  if(node.classList.contains('has-stock-ticker')&&signature===tickerSignature)return;
  tickerSignature=signature;node.classList.add('has-stock-ticker');
  node.innerHTML='<div class="ticker-viewport">'+(visible.length?'<div class="ticker-track ticker-static"><div class="ticker-group">'+visible.map((q,i)=>tickerCard(q,headerMode,i===0)).join('')+'</div></div>':'<p class="ticker-empty">'+esc(marketError||'Loading market prices…')+'</p>')+'</div>';
  measureTicker();return;
 }
 tickerSignature='';node.classList.remove('has-stock-ticker');
 const fact=selectBottomFact();
 const label=document.createElement('strong'),content=document.createElement('span');
 label.textContent=headerText('DID YOU KNOW?','✧');label.hidden=headerMode==='hidden';content.className='bottom-fact';content.textContent=fact.text;
 if(fact.source)content.title=fact.source;
 while(node.firstChild)node.removeChild(node.firstChild);
 node.appendChild(label);node.appendChild(content);scheduleAdaptiveText();
}
// Fit the natural, unclamped content, not the clipped layout box. All text
// groups start again at the profile's preferred size on every measurement.
function fitAdaptiveGroup(group,setSize,preferred=1){
 const height=group.clientHeight,width=group.clientWidth;
 if(!height||!width)return;
 const bounds=group.getBoundingClientRect(),style=getComputedStyle(group);
 const top=bounds.top+group.clientTop+parseFloat(style.paddingTop||0);
 const left=bounds.left+group.clientLeft+parseFloat(style.paddingLeft||0);
 const right=bounds.right-parseFloat(style.borderRightWidth||0)-parseFloat(style.paddingRight||0);
 const texts=Array.from(group.querySelectorAll('.news-headline,.family-title,.family-description,.bottom-fact,.family-meta,.package-status,.family-page,.package-progress~small'));
 const range=document.createRange();
 const bottom=bounds.bottom-parseFloat(style.borderBottomWidth||0)-parseFloat(style.paddingBottom||0);
 const fits=scale=>{
  setSize(scale);
  return Array.from(group.children).every(child=>{
   if(child.hidden||getComputedStyle(child).display==='none')return true;
   const rect=child.getBoundingClientRect();
   return rect.top>=top-1&&rect.bottom<=bottom+1&&child.scrollWidth<=child.clientWidth+1;
  })&&group.scrollWidth<=width+1&&texts.every(text=>{
   range.selectNodeContents(text);
   const rect=range.getBoundingClientRect();
   return !text.textContent.trim()||rect.top>=top-.5&&rect.bottom<=bottom&&rect.left>=left-.5&&rect.right<=right+.5;
  });
 };
 if(fits(preferred))return;
 let low=0,high=preferred;
 for(let n=0;n<11;n++){const mid=(low+high)/2;if(fits(mid))low=mid;else high=mid}
 // Keep an unmeasurably small or hidden card from receiving a zero font.
 setSize(Math.max(.001,Math.floor(low*1000)/1000));
}
function adaptiveFixedLayout(){
 return window.innerWidth>760&&window.innerHeight>540||
  document.documentElement.classList.contains('home-os-display')&&window.innerWidth>window.innerHeight;
}
let adaptiveFrame=0,adaptiveObserved=[];
const adaptiveObserver=typeof ResizeObserver==='function'?new ResizeObserver(()=>scheduleAdaptiveText()):null;
function scheduleAdaptiveText(){
 if(adaptiveFrame)return;
 adaptiveFrame=requestAnimationFrame(()=>{adaptiveFrame=0;fitAdaptiveText()});
}
function fitAdaptiveText(){
 const fixed=adaptiveFixedLayout(),targets=[];
 for(const content of document.querySelectorAll('[data-widget="News"] .widget-content,[data-widget="Household Messages"] .widget-content,[data-widget="Package Tracking"] .widget-content,[data-widget="Chores"] .widget-content')){
  content.style.removeProperty('--adaptive-text-scale');
  const group=content.querySelector('.news-story:not(.news-ticker),.news-list,.family-content:not(.family-empty)');
  if(fixed&&group&&content.clientHeight&&content.clientWidth){
   targets.push(content);
   fitAdaptiveGroup(group,scale=>content.style.setProperty('--adaptive-text-scale',String(scale)),DashboardLayout.widgetGeometry(content.clientWidth,content.clientHeight,1,true).preferredScale);
  }
 }
 const strip=$('browserBottomStrip');
 if(strip){
  strip.style.removeProperty('--adaptive-text-scale');
  const news=strip.querySelector('.news-story:not(.news-ticker)');
  if(fixed&&(news||strip.classList.contains('has-fact'))){
   targets.push(strip);
   if(news)fitAdaptiveGroup(news,scale=>strip.style.setProperty('--adaptive-text-scale',String(scale)));
   else{
    const fact=strip.querySelector('.bottom-fact');
    if(fact&&fact.clientWidth){
     const preferred=Math.min(42,Math.max(20,fact.clientWidth/20))*Number(strip.style.getPropertyValue('--readability-scale')||1);
     fitAdaptiveGroup(strip,scale=>strip.style.setProperty('--bottom-fact-font',preferred*scale+'px'));
    }
   }
  }else strip.style.removeProperty('--bottom-fact-font');
 }
 // Watch the allocated boxes, not text whose font size we change ourselves.
 if(adaptiveObserver){
  for(const target of adaptiveObserved)if(!targets.includes(target))adaptiveObserver.unobserve(target);
  for(const target of targets)if(!adaptiveObserved.includes(target))adaptiveObserver.observe(target);
  adaptiveObserved=targets;
 }
}
if(document.fonts?.ready)document.fonts.ready.then(()=>{tickerSizingCache=null;scheduleAdaptiveText();measureTicker()});
window.addEventListener('resize',measureTicker);
const tickerMotionPreference=window.matchMedia?.('(prefers-reduced-motion: reduce)');
if(tickerMotionPreference?.addEventListener)tickerMotionPreference.addEventListener('change',()=>{tickerSignature='';renderBrowserBottomStrip()});
async function refreshBottomStripFacts(){
 if(bottomFactBusy)return;
 bottomFactBusy=true;
 try{const r=await fetch('/api/calendar/public/facts',{cache:'no-store'});if(!r.ok)return;
  const j=await r.json(),incoming=cleanBottomFacts(j.facts);if(!incoming.length)return;
  // Merge new and cached public facts instead of replacing the pool with a small
  // or duplicated response. Preserve the current fact until its scheduled turn.
  const current=bottomFacts.find(f=>bottomFactKey(f.text)===bottomFactCurrentKey)||localBottomFacts.find(f=>bottomFactKey(f.text)===bottomFactCurrentKey);
  bottomFacts=cleanBottomFacts([...(current?[current]:[]),...incoming,...bottomFacts]);
  saveBottomFactCache();renderBrowserBottomStrip();
 }catch{}finally{bottomFactBusy=false}
}
function rotateBrowserBottomStrip(){
 if(!bottomStripPresent()||document.hidden)return;
 const ms=DashboardLayout.bottomSeconds(s)*1000;
 const now=Date.now();
 const widgets=DashboardLayout.bottomWidgets(s),mode=widgets[bottomStripFace%widgets.length];
 if((widgets.length>1||mode==='facts')&&now-bottomStripLast>=ms){
  bottomStripLast=now;
  if(mode==='facts')bottomFactCurrentKey='';
  // If the fifth card rotates away sooner than the quote interval, the
  // next stock appearance must still show the next group of symbols.
  const count=marketData?.quotes?.length||0;
  if(mode==='stocks'&&count>tickerPageSize)tickerPageStart=tickerPageStart+tickerPageSize>=count?0:tickerPageStart+tickerPageSize;
  bottomStripFace++;tickerPageLast=now;renderBrowserBottomStrip();return;
 }
 if(mode==='stocks'&&now-tickerPageLast>=([5,10,15,20,30,60].includes(Number(s.stockRotateInterval))?Number(s.stockRotateInterval):15)*1000){
  tickerPageLast=now;const count=marketData?.quotes?.length||0;
  if(count>tickerPageSize){tickerPageStart=tickerPageStart+tickerPageSize>=count?0:tickerPageStart+tickerPageSize;renderBrowserBottomStrip();}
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
  let profile;const timeStarted=displayClock.mono();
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
   profile={...profile,serverTime:data.serverTime};
  }
  s={...defaults,...profile.settings};migrateSportsLayout(s);
  updateDisplayTime(profile,timeStarted);
  bottomStripFace=0;tickerPageStart=0;bottomFactCurrentKey='';bottomStripLast=Date.now();
  s.displayMode=true;
  browserTVColors={
   backgroundColor:profile.appearance?.backgroundColor||'#07111F',
   textColor:profile.appearance?.textColor||'#EDF6FF'
  };
  browserTVSlide=[0,0,0,0,0,0];browserTVLast=[0,0,0,0,0,0];
  browserTVLayoutSignature='';
  if(profile.displayAppearance){displayAppearance=profile.displayAppearance;inheritedAppearance=profile.appearance}
  profilePreviewReady=true;profilePreviewError='';calendarStatus.authenticated=true;
  document.title=profile.name+' · Digitaloxide Browser Preview';
  render();updateSharedSyncBadge();refreshPlex();refreshNews();refreshFamily();refreshVoyages(true);
  refreshWeather();refreshPhotos();refreshNFL();refreshMLB();refreshStocks();refreshCalendars();
 }catch(error){
  profilePreviewError=error.message;
  const grid=$('grid');
  if(grid)grid.innerHTML='<section class="card"><h2>Profile preview unavailable</h2><p>'+esc(profilePreviewError)+'</p><p><a href="/admin#profiles">Open Dashboard Profile Studio</a></p></section>';
  updateSharedSyncBadge();
 }
}

function browserFourCardActive(){return true}
function browserTVSlots(){return DashboardLayout.browserSlots(s,activeBrowserMode||DashboardLayout.layoutMode(s))}
function effectiveAppearance(){
 const light=s.theme==='light'||s.theme==='auto'&&matchMedia('(prefers-color-scheme: light)').matches;
 const p=Appearance.profile(s,displayAppearance?inheritedAppearance:browserTVColors,light);
 const t=displayClock.parts(dashboardNow());
 return Appearance.resolve(p,displayAppearance,t.hour*60+t.minute);
}
function browserTVRefreshTheme(){
 document.body.classList.add('browser-apple-tv');
 const p=effectiveAppearance();
 activeAppearance=p;
 document.body.style.setProperty('--tv-profile-bg',p.backgroundColor);
 document.body.style.setProperty('--tv-profile-fg',p.textColor);
 document.body.style.setProperty('--dashboard-surface',Appearance.surface(p));
 document.body.style.setProperty('--dashboard-accent',p.accentColor);
}
function refreshScheduledAppearance(){
 if(!displayAppearance?.schedule?.enabled)return;
 const next=effectiveAppearance();
 if(JSON.stringify(next)===JSON.stringify(activeAppearance))return;
 browserTVRefreshTheme();
 document.querySelectorAll('[data-tv-slot]').forEach(el=>applySlotAppearance(el,Number(el.dataset.tvSlot)||0));
 const strip=$('browserBottomStrip');if(strip)applySlotAppearance(strip,4);
}

function browserTVExclusions(){return (sportsOffseasonHidden()?['Sports']:[]).concat(familyExclusions())}
function browserTVChooseCards(){
 const selected=DashboardLayout.choose(s,browserTVSlide,browserTVExclusions(),activeBrowserMode||DashboardLayout.layoutMode(s));
 if(s.plexMode==='takeover'&&plexActive())selected[Math.min(selected.length-1,Math.max(0,Number.isInteger(s.plexSlot)?s.plexSlot:3))]='Plex Now Playing';
 return selected;
}
function rotateBrowserTV(){
 if(document.hidden)return;
 const now=Date.now(),slots=browserTVSlots(),excluded=browserTVExclusions();
 const selected=DashboardLayout.choose(s,browserTVSlide,excluded,activeBrowserMode||DashboardLayout.layoutMode(s));
 let updated=false;
 for(let i=0;i<slots.length;i++){
  if(!slots[i].seconds||slots[i].widgets.length<2)continue;
  if(!browserTVLast[i]){browserTVLast[i]=now;continue}
  if(now-browserTVLast[i]>=slots[i].seconds*1000){
   const current=slots[i].widgets.indexOf(selected[i]);
   browserTVSlide[i]=DashboardLayout.nextEligibleIndex(slots[i].widgets,current<0?browserTVSlide[i]:current,excluded);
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
 if(syncConfigTag.includes(':test:'))return; // Temporary tests must not replace the last normal cached dashboard.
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
 if(pairedDeviceToken&&(route==='status'||route==='settings'))route+='?scheduleBlocked='+(layoutTransitionBlocked()?'1':'0')+'&scheduleZone='+encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone||'local')+'&testBlocked='+(document.hidden||dashboardScreenSleeping()||document.body.classList.contains('remote-night-clock')?'1':'0');
 const response=await fetch('/api/calendar/dashboard-sync/'+route,{
  method:options.method||'GET',credentials:'same-origin',cache:'no-store',
  headers, ...(options.signal?{signal:options.signal}:{}), ...(options.body!==undefined?{body:JSON.stringify(options.body)}:{})
 });
 const result=await response.json().catch(()=>({}));
 if(!response.ok){const err=new Error(result.error||('Server returned HTTP '+response.status));err.status=response.status;throw err}
 return result;
}
function applySharedSettings(config,version,updatedAt){
 if(!config||typeof config!=='object'||Array.isArray(config))return;
 const previous={photoAlbum:s.photoAlbum,photoWidgetAlbumIds:JSON.stringify(s.photoWidgetAlbumIds||[]),weatherRotateInterval:s.weatherRotateInterval,stockSymbols:s.stockSymbols,stockDisplayCount:s.stockDisplayCount,stockRotateInterval:s.stockRotateInterval,nflTeam:s.nflTeam,mlbTeam:s.mlbTeam,nflTeams:JSON.stringify(s.nflTeams),mlbTeams:JSON.stringify(s.mlbTeams),sportsDisplayMode:s.sportsDisplayMode,sportsNFL:s.sportsNFL,sportsMLB:s.sportsMLB,sportsAutoSeason:s.sportsAutoSeason,sportsRotateInterval:s.sportsRotateInterval,zip:s.zip,unit:s.unit,place:JSON.stringify(s.place)};
 const before=JSON.stringify(sharedSnapshot());
 const previousTV=JSON.stringify([browserTVSlots(),s.browserLayoutMode,s.browserLayoutSlots]);
 const previousBottom=JSON.stringify([DashboardLayout.bottomWidgets(s),DashboardLayout.bottomSeconds(s),s.stockSymbols]);
 syncApplying=true;
 try{
  for(const field of sharedFields){
   if(Object.hasOwn(config,field))s[field]=config[field];
   else if(Object.hasOwn(defaults,field))s[field]=defaults[field];
   else delete s[field];
  }
  if(remoteReadability)Object.assign(s,remoteReadability);
  migrateSportsLayout(s);
  if(previousTV!==JSON.stringify([browserTVSlots(),s.browserLayoutMode,s.browserLayoutSlots])){
   browserTVSlide=[0,0,0,0,0,0];browserTVLast=[0,0,0,0,0,0];browserTVLayoutSignature='';
  }
  if(previousBottom!==JSON.stringify([DashboardLayout.bottomWidgets(s),DashboardLayout.bottomSeconds(s),s.stockSymbols])){bottomStripFace=0;tickerPageStart=0;bottomFactCurrentKey='';bottomStripLast=Date.now()}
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
  if(previous.photoAlbum!==s.photoAlbum||previous.photoWidgetAlbumIds!==JSON.stringify(s.photoWidgetAlbumIds||[])){resetPhotoScope();refreshPhotos()}
  if(previous.stockSymbols!==s.stockSymbols){stockSlideIndex=0;stockLastRotation=Date.now();marketData=null;tickerPageStart=0;renderBrowserBottomStrip();refreshStocks()}
  if(previous.stockDisplayCount!==s.stockDisplayCount||previous.stockRotateInterval!==s.stockRotateInterval){stockSlideIndex=0;stockLastRotation=Date.now();replaceWidgetOnly('Stocks')}
  if(previous.nflTeam!==s.nflTeam||previous.nflTeams!==JSON.stringify(s.nflTeams)){nflData=null;favoriteFeeds.nfl=[];refreshNFL()}
  if(previous.mlbTeam!==s.mlbTeam||previous.mlbTeams!==JSON.stringify(s.mlbTeams)){mlbData=null;favoriteFeeds.mlb=[];refreshMLB()}
  if(previous.sportsNFL!==s.sportsNFL||previous.sportsMLB!==s.sportsMLB||previous.sportsAutoSeason!==s.sportsAutoSeason||previous.sportsRotateInterval!==s.sportsRotateInterval||previous.sportsDisplayMode!==s.sportsDisplayMode){sportsSwitchedAt=Date.now();updateSportsVisibility()}
  if(previous.zip!==s.zip||previous.unit!==s.unit||previous.place!==JSON.stringify(s.place))refreshWeather();
  refreshSmartExperience();
 }
}
async function refreshSharedSync(){
 if(isProfilePreview)return; // Preview is read-only; never replace its data with the shared master.
 if(syncBusy||syncDirty)return;
 syncBusy=true;
 try{
  const timeStarted=displayClock.mono(),status=await syncRequest('status');
  if(syncIdentityKnown&&(syncAccountId!==status.accountId||syncRole!==status.role)){
   plexPlayback=null;plexDismissed='';newsArticles=[];newsRequestId++;familyFeedData=null;familyGeneration++;managedVoyageFeed=null;managedVoyageGeneration++;remote={};redrawNews();replaceWidgetOnly('MyVoyageBoard');refreshPlexOverlay();updatePlexTiming();
   if(pairedDeviceToken||syncKey){clearLibraryCache();localStorage.removeItem('dxhome')}
   location.reload();return;
  }
  let timeChanged=updateDisplayTime(status,timeStarted);
  const firstIdentity=!syncIdentityKnown;syncIdentityKnown=true;syncAccountId=status.accountId||null;
  syncRole=status.role||'none';syncInitialized=Boolean(status.initialized);
  if(firstIdentity&&syncRole==='admin'){const localLayout={fitScreen:s.fitScreen,displayMode:s.displayMode};s={...defaults,...localLayout};render();refreshCalendars();}
  syncHasDisplayKey=Boolean(status.hasDisplayKey);
  const newTag=status.syncTag||('master:'+status.revision);
  const scheduledChange=tag=>!!syncConfigTag&&tag!==syncConfigTag&&(tag.includes(':scheduled:')||syncConfigTag.includes(':scheduled:'));
  if(syncRole!=='none'&&syncInitialized&&!syncConflict&&(newTag!==syncConfigTag||!syncUpdatedAt)){
   if(scheduledChange(newTag)&&layoutTransitionBlocked())return;
   const docStarted=displayClock.mono(),doc=await syncRequest('settings');
   const tag=doc.syncTag||('master:'+doc.revision);
   if(scheduledChange(tag)&&layoutTransitionBlocked())return;
   timeChanged=updateDisplayTime(doc,docStarted)||timeChanged;
   plexPlayback=null;plexDismissed='';
   syncConfigTag=tag;
   if(doc.deviceControls||status.deviceControls)applyRemoteControls(doc.deviceControls||status.deviceControls);
   applySharedSettings(doc.settings,doc.revision,doc.updatedAt);refreshPlex();
  }else if(status.deviceControls)applyRemoteControls(status.deviceControls);
  if(timeChanged){experienceMinute=-1;render();tick()}
  refreshNews();refreshFamily();refreshVoyages(firstIdentity);if(firstIdentity)refreshHouseholdFeed();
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
 // Keep old control values readable for native clients, but use one browser layout.
 document.body.classList.toggle('tv-compact',tvCompact);
}
async function syncTVWakeLock(){
 if(homeOSPrefs.enabled||!tvKeepAwake||document.hidden){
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
 $('displayProfileButton').hidden=!pairedDeviceToken||controls.allowLocalProfileSwitch!==true;
 const scheduleKey=controls.scheduleSelectionKey||'';
 if(revision===lastDeviceRevision&&scheduleKey===lastScheduleSelectionKey)return;
 lastScheduleSelectionKey=scheduleKey;
 setCalendarControls(controls);
 lastDeviceRevision=revision;
 displayLayoutSchedule=controls.layoutSchedule||null;
 if(displayLayoutSchedule)s.cachedLayoutSchedule=displayLayoutSchedule;else delete s.cachedLayoutSchedule;
 if(typeof controls.viewingDistance==='string'){remoteReadability={viewingDistance:controls.viewingDistance,viewingDistanceFeet:controls.viewingDistanceFeet,viewingScreenInches:controls.viewingScreenInches,displayTextScale:controls.displayTextScale||100};Object.assign(s,remoteReadability)}
 tvLayoutMode=['standard','tv','minimal'].includes(controls.layoutMode)?controls.layoutMode:(/living\s*room\s*tv/i.test(deviceName)?'tv':'standard');
 tvCompact=typeof controls.compactSpacing==='boolean'?controls.compactSpacing:tvLayoutMode==='tv';
 tvKeepAwake=controls.keepAwake===true;
 browserTVColors={backgroundColor:/^#[a-f\d]{6}$/i.test(controls.backgroundColor||'')?controls.backgroundColor:null,textColor:/^#[a-f\d]{6}$/i.test(controls.textColor||'')?controls.textColor:null};
 try{displayAppearance=controls.displayAppearance?Appearance.validate(controls.displayAppearance):null}catch{displayAppearance=null}
 inheritedAppearance=controls.inheritedAppearance||null;
 if(displayAppearance){s.cachedDisplayAppearance=displayAppearance;s.cachedInheritedAppearance=inheritedAppearance}else{delete s.cachedDisplayAppearance;delete s.cachedInheritedAppearance}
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
 tick();calendarModeTick();
}
const screenScheduleExtension='ojgghoeeeghdelepigfjcmlogkgmhole';
let scheduleHeartbeatBusy=false,disconnectingDisplay=false;
let dimWeatherSample=null;
const dimWeatherPlace=()=>JSON.stringify([s.place?.lat,s.place?.lon,s.unit]);
function dimWeatherReport(){
 const sample=dimWeatherSample;
 if(!weather||!sample||sample.place!==dimWeatherPlace()||!Number.isFinite(sample.temperature)||!['F','C'].includes(sample.unit))return null;
 const ageSeconds=(performance.now()-sample.at)/1000;
 return ageSeconds>=0&&ageSeconds<2700?{temperature:sample.temperature,unit:sample.unit,ageSeconds}:null;
}
function scheduleBridge(message){
 if(!homeOSPrefs.enabled||isProfilePreview||!window.chrome?.runtime?.sendMessage)return Promise.resolve(null);
 return new Promise(resolve=>{
  let done=false;const finish=value=>{if(!done){done=true;clearTimeout(timer);resolve(value)}};
  const timer=setTimeout(()=>finish(null),2000);
  try{chrome.runtime.sendMessage(screenScheduleExtension,message,result=>{
   if(chrome.runtime.lastError||!result?.ok)finish(null);else finish(result)
  })}catch{finish(null)}
 });
}
async function syncScreenSchedule(remote){
 if(!remote||!homeOSPrefs.enabled||!pairedDeviceToken)return;
 const result=await scheduleBridge({op:'sync',remote});
 if(!result?.pending||!Number.isSafeInteger(result.revision))return;
 const response=await fetch('/api/calendar/display/screen-schedule',{method:'PUT',credentials:'same-origin',cache:'no-store',
  headers:{'Content-Type':'application/json','X-Digitaloxide-Device-Token':pairedDeviceToken},
  body:JSON.stringify({revision:result.revision,schedule:result.pending})});
 if(response.ok){const data=await response.json();if(data.screenSchedule)await scheduleBridge({op:'sync',remote:data.screenSchedule})}
}
async function heartbeatDisplay(){
 if(isProfilePreview||!pairedDeviceToken||scheduleHeartbeatBusy||disconnectingDisplay)return;
 scheduleHeartbeatBusy=true;
 const token=pairedDeviceToken,controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
 try{
  const nativeStatus=homeOSPrefs.enabled?await scheduleBridge({op:'status'}):null;
  const supportsScreenSchedule=!!nativeStatus;
  if(typeof nativeStatus?.screenAwake==='boolean'){
   const wasAwake=recoveryNativeAwake;recoveryNativeAwake=nativeStatus.screenAwake;recoveryNativeSeen=Date.now();
   if(wasAwake===false&&recoveryNativeAwake)recoverWidgets('native-wake');
  }else if(Date.now()-recoveryNativeSeen>60000)recoveryNativeAwake=null;
  const reports=recoveryReports.slice();
  const response=await fetch('/api/calendar/display/heartbeat',{method:'POST',credentials:'same-origin',cache:'no-store',signal:controller.signal,
   headers:{'Content-Type':'application/json','X-Digitaloxide-Device-Token':pairedDeviceToken},
   body:JSON.stringify({width:screen.width,height:screen.height,dashboardVersion:DASHBOARD_VERSION,supportsProfileSchedules:true,dashboardUpdate,photoLibrarySync:frameLibraryReport,recoveryEvents:reports,...(homeOSPrefs.enabled?{client:"home-os",supportsScreenSchedule,maintenanceSafe:dashboardMaintenanceSafe(),dimWeather:dimWeatherReport()}:{})})});
  if(disconnectingDisplay||token!==pairedDeviceToken)return;
  if(response.status===401){
   // A proxy/auth outage can also return 401. Home OS discards credentials
   // only when the configured dashboard explicitly rejects the display.
   if(homeOSPrefs.enabled&&(await response.json().catch(()=>({}))).code!=='DISPLAY_REVOKED')return;
   await disconnectDisplay();return;
  }
  if(!response.ok)return;
  const data=await response.json();
  if(disconnectingDisplay||token!==pairedDeviceToken)return;
  recoveryReports=recoveryReports.filter(e=>!reports.some(r=>r.id===e.id));
  if(homeOSPrefs.enabled&&data.deviceId&&window.digitaloxidePairing)await window.digitaloxidePairing.save(token);
  if(disconnectingDisplay||token!==pairedDeviceToken)return;
  deviceName=data.name||deviceName;
  remoteScreenSchedule=data.screenSchedule||null;
  if(data.photoFrame)setPhotoFrame(data.photoFrame);
  showNativeAlerts(data.nativeAlerts);
  if(!syncConfigTag||!data.controls?.scheduleSelectionKey||data.controls.scheduleSelectionKey===lastScheduleSelectionKey)applyRemoteControls(data.controls);
  if(supportsScreenSchedule)await syncScreenSchedule(data.screenSchedule);
 }catch{}finally{clearTimeout(timeout);scheduleHeartbeatBusy=false}
}
const profilePicker=$('displayProfileDialog');
$('displayProfileButton').onclick=async()=>{
 $('displayProfileStatus').textContent='Loading profiles…';$('displayProfileChoices').replaceChildren();$('displayProfileApply').disabled=true;
 profilePicker.showModal();refreshGameTakeover();refreshPlexOverlay();
 try{const data=await syncRequest('profile-selection');if(!data.enabled)throw Error('Profile switching is disabled');
  for(const p of data.profiles){const opt=document.createElement('option');opt.value=p.id;opt.textContent=p.name;opt.selected=p.id===data.current;$('displayProfileChoices').append(opt)}
  $('displayProfileStatus').textContent=data.current==='custom'?'Switching replaces this display’s custom dashboard.':'Changes apply only to this display.';
  $('displayProfileApply').disabled=!data.profiles.length;
 }catch(e){$('displayProfileStatus').textContent=e.message}
};
$('displayProfileClose').onclick=()=>profilePicker.close();
$('displayProfileApply').onclick=async()=>{const button=$('displayProfileApply');button.disabled=true;try{await syncRequest('profile-selection',{method:'POST',body:{profileId:$('displayProfileChoices').value}});profilePicker.close();await refreshSharedSync();await heartbeatDisplay()}catch(e){$('displayProfileStatus').textContent=e.message;button.disabled=false}};
async function disconnectDisplay(){
 if(disconnectingDisplay)return;
 disconnectingDisplay=true;
 try{
  if(homeOSPrefs.enabled&&window.digitaloxidePairing&&!(await window.digitaloxidePairing.clear(pairedDeviceToken))){
   syncError='Could not clear the device pairing backup. Retry disconnecting.';updateSharedSyncBadge();return;
  }
  clearFrameCache();pruneFrameCaches();clearLibraryCache();resetFramePhoto();localStorage.removeItem('dx-device-token');pairedDeviceToken='';
  localStorage.removeItem('dx-display-key');localStorage.removeItem('dxhome');syncKey='';location.reload();
 }finally{disconnectingDisplay=false}
}
function requiresTvPairing(){return homeOSPrefs.enabled&&!pairedDeviceToken}
async function beginTvPairing(){
 const required=requiresTvPairing(),newCode=$('tvPairNew');
 if(newCode.disabled)return;
 newCode.disabled=true;
 if(required){
  $('tvPairCancel').hidden=true;
  $('tvPairOverlay').hidden=false;
  $('tvPairCode').textContent='—';
  $('tvPairMessage').textContent='Requesting a pairing code…';
  clearInterval(pairPolling);pairPolling=0;pairData=null;
 }
 try{
  const response=await fetch('/api/calendar/display/pair/start',{method:'POST',credentials:'same-origin',
   headers:{'Content-Type':'application/json'},body:'{}'});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Unable to start pairing');
  pairData=data;showTvPairing();clearInterval(pairPolling);
  pairPolling=setInterval(checkTvPairing,3500);
 }catch(e){
  if(required){$('tvPairMessage').textContent='Could not start pairing. Check your connection and select New code to retry.'}
  else alert('Could not start TV pairing: '+e.message);
 }finally{newCode.disabled=false}
}
function showTvPairing(){
 const overlay=$('tvPairOverlay');if(!overlay||!pairData)return;
 overlay.hidden=false;
 $('tvPairCancel').hidden=requiresTvPairing();
 $('tvPairCode').textContent=pairData.code.slice(0,3)+' '+pairData.code.slice(3);
 $('tvPairMessage').textContent='Open dashboard.digitaloxide.online/admin on your phone or computer, sign in, and approve this code.';
}
async function checkTvPairing(){
 const activePair=pairData;if(!activePair||activePair.claiming)return;
 if(!activePair.approvedToken&&Date.now()>=activePair.expiresAt){clearInterval(pairPolling);pairPolling=0;$('tvPairMessage').textContent='Code expired. Select New code to try again.';return}
 activePair.claiming=true;
 try{
  if(!activePair.approvedToken){
   const response=await fetch('/api/calendar/display/pair/status/'+encodeURIComponent(activePair.pairId),{
    cache:'no-store',headers:{'X-Digitaloxide-Pair-Secret':activePair.pairSecret}});
   const result=await response.json();
   if(pairData!==activePair||result.status!=='approved'||!result.deviceToken)return;
   activePair.approvedToken=result.deviceToken;
  }
  const approvedToken=activePair.approvedToken;
  if(window.digitaloxideNativePairingRequired){
   $('tvPairCode').textContent='—';
   $('tvPairMessage').textContent='Approved. Saving your display connection…';
   $('tvPairNew').disabled=true;
   if(!(await window.digitaloxidePairing.save(approvedToken))){
    $('tvPairMessage').textContent='Approved, but Command Center OS could not verify permanent storage. Retrying automatically. Do not restart yet.';
    return;
   }
   $('tvPairNew').disabled=false;
  }
  localStorage.setItem('dx-device-token',approvedToken);pairedDeviceToken=approvedToken;
  if(homeOSPrefs.enabled&&window.digitaloxidePairing&&!window.digitaloxideNativePairingRequired)await window.digitaloxidePairing.save(pairedDeviceToken);
  // A per-device credential replaces the old shared display key, so removing
  // this TV in Admin actually revokes its access.
  syncKey='';localStorage.removeItem('dx-display-key');
  pairData=null;clearInterval(pairPolling);pairPolling=0;$('tvPairOverlay').hidden=true;
  syncVersion=0;syncConfigTag='';syncUpdatedAt=0;await refreshSharedSync();await heartbeatDisplay();void playReminderSound('pairing');
 }catch{}finally{activePair.claiming=false}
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

const tileWidths={small:4,medium:6,large:12};
const sizeLabels={small:'Small',medium:'Medium',large:'Wide'};
function tileSize(name){const chosen=s.tileSizes?.[name];return Object.hasOwn(tileWidths,chosen)?chosen:'medium'}
function applyTileSize(card,name){card.dataset.tileSize=tileSize(name);card.style.gridColumn='span '+tileWidths[tileSize(name)]}
function layoutControlsHTML(name){return '<div class="tile-editor"><span class="tile-drag" draggable="true" role="button" tabindex="0" aria-label="Drag '+esc(name)+' to reorder" title="Drag to move">⠿ Move</span><span class="tile-size-name">'+sizeLabels[tileSize(name)]+'</span><button class="tile-step" data-layout-shift="-1" aria-label="Move '+esc(name)+' up">↑</button><button class="tile-step" data-layout-shift="1" aria-label="Move '+esc(name)+' down">↓</button><button class="tile-resizer" data-tile-resize title="Drag to resize, or click to cycle sizes" aria-label="Resize '+esc(name)+': '+sizeLabels[tileSize(name)]+'. Drag or click to change">↘</button></div>'}
const widgetIcons={'Chores':'✓','Household Messages':'▤','Package Tracking':'📦','News':'▤','Plex Now Playing':'▣','Clock':'◷','Weather':'☁',"Today's Weather":'☀','7-Day Forecast':'☁','Calendar':'▦','Mini Calendar':'▦','Now Playing':'♫','MyVoyageBoard':'⚓','Home Energy':'ϟ','Photos':'▧','Birthdays & Holidays':'🎂','Stocks':'↗','Sports':'🏆'};
const SPORT_LEAD_TIME=21*86400000, SPORT_FINAL_GRACE=36*3600000;
function sportSeasonState(league,now=Date.now()){
 const data=allFavoriteGames().find(x=>x.league===league)?.data||(league==='nfl'?nflData:mlbData);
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
 if(s.sportsAutoSeason===false)return false;
 const enabled=[...(s.sportsNFL!==false?['nfl']:[]),...(s.sportsMLB!==false?['mlb']:[])];
 return enabled.length>0&&enabled.every(x=>sportSeasonState(x)==='offseason');
}
function updateSportsVisibility(){
 const card=$('grid')?.querySelector('[data-widget="Sports"]');
 const shouldShow=browserTVChooseCards().includes('Sports')&&!sportsOffseasonHidden();
 if(Boolean(card)!==shouldShow){render();return}
 if(card)replaceWidgetOnly('Sports',false);
}
// Digitaloxide Smart Experience. The overlays are independent of dashboard tiles.
let morningEndsAt=0,morningDuration=0,reminderEndsAt=0,reminderDuration=0,reminderTimer=0;
let reminderMemory=new Map();
let morningTimer=0,gameTakeoverClosed='',activeGameKey='',gameTakeoverMarkup='',experienceMinute=-1;const dismissedGames=new Set();
const experienceStartedAt=Date.now();
function applyLivingBackground(){
 const h=displayClock.parts(dashboardNow()).hour,code=Number(weather?.current?.weather_code);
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
function handsFreeDisplay(){return s.displayMode||syncRole==='display'||dedicatedDisplay}
function experienceProgress(id){return '<div class="experience-progress"><div class="experience-progress-track"><i id="'+id+'Bar"></i></div><small id="'+id+'Text"></small></div>'}
function updateExperienceProgress(id,ends,duration){
 const bar=$(id+'Bar'),txt=$(id+'Text');if(!bar||!txt||!duration)return;
 const remaining=Math.max(0,ends-Date.now());bar.style.width=(100*remaining/duration)+'%';
 txt.textContent='Returning to dashboard in '+Math.ceil(remaining/1000)+'s';
}
function morningBriefingHTML(){
 const today=localDayKey(dashboardNow()),events=upcomingCalendarEvents().filter(e=>eventDayKey(e)===today).slice(0,3);
 const high=weather?.daily?.temperature_2m_max?.[0],rain=weather?.daily?.precipitation_probability_max?.[0];
 const forecast=(Number.isFinite(Number(high))?'High '+Math.round(Number(high))+'°'+s.unit:'Forecast unavailable')+
  (rain!=null&&Number.isFinite(Number(rain))?' · '+Math.round(Number(rain))+'% chance of rain':'');
 const sports=[['NFL',nflData],['MLB',mlbData]].filter(([league,d])=>(league==='NFL'?s.sportsNFL!==false:s.sportsMLB!==false)&&d?.game&&(d.game.status?.state==='live'||d.game.status?.state==='scheduled'&&new Date(d.game.date).getTime()-dashboardEpoch()<=36*3600000&&new Date(d.game.date).getTime()>dashboardEpoch()));
 const voyage=displayVoyages()[0]||{};
 const days=voyage.startDate?Math.ceil(((/^\d{4}-\d{2}-\d{2}$/.test(voyage.startDate)?displayClock.civilEpoch(voyage.startDate,0):new Date(voyage.startDate).getTime())-dashboardEpoch())/86400000):NaN;
 return '<div class="experience-dialog"><div class="experience-eyebrow">DIGITALOXIDE · MORNING BRIEFING</div><h2>Good morning'+(s.name?', '+esc(s.name):'')+'</h2><p>'+esc(displayFormat(dashboardNow(),{weekday:'long',month:'long',day:'numeric'}))+'</p>'+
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
 if($('scheduledMessageOverlay')?.hidden===false||$('choresOverlay')?.hidden===false||isProfilePreview||!syncIdentityKnown||$('eventReminderOverlay')?.hidden===false||takeoverCandidates().plex||takeoverCandidates().games.length)return;
 if(Date.now()-experienceStartedAt<6500||!s.experienceMorning||($('dlg')?.open||$('displayProfileDialog')?.open)||$('tvPairOverlay')?.hidden===false||document.body.classList.contains('remote-night-clock')||document.hidden)return;
 const hour=displayClock.parts(dashboardNow()).hour;if(hour<5||hour>=11)return;
 const key='dx-morning-'+reminderHash(pairedDeviceToken||syncKey||syncAccountId||'local')+'-'+localDayKey(dashboardNow());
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
   const at=displayClock.civilEpoch(today,8);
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
 const when=item.allDay?'All day today':displayFormat(new Date(item.at),{hour:'numeric',minute:'2-digit'});
 return '<div class="experience-dialog event-reminder-dialog"><div class="experience-eyebrow">DIGITALOXIDE · CALENDAR REMINDER</div><p class="event-reminder-kicker">'+(item.allDay?'TODAY':'STARTING IN '+minutes+' MIN'+(minutes===1?'UTE':'UTES'))+'</p><h2>'+esc(item.e.title)+'</h2><p>'+esc(when)+'</p>'+experienceProgress('reminderProgress')+(handsFreeDisplay()?'':'<button class="experience-close" id="reminderDismiss">Dismiss</button>')+'</div>';
}
async function playReminderSound(event='calendar'){
 if(isProfilePreview||document.hidden||document.body.classList.contains('remote-night-clock'))return;
 const volume=['0','25','50','75','100'].includes(String(s.notificationVolume))?Number(s.notificationVolume):100;
 if(!volume)return;
 if(homeOSPrefs.enabled&&new URLSearchParams(location.search).get('dxos_sound')==='1'){
  await scheduleBridge({op:'sound',event,volume});
  return; // Never double-play or bypass native mute/sleep when the bridge fails.
 }
 if(event==='pairing')return; // Only native Device Control opts into pairing audio.
 try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;const ctx=new Audio();
  if(ctx.state!=='running'){ctx.close().catch(()=>{});return}
  const tone=ctx.createOscillator(),gain=ctx.createGain();tone.frequency.value=({calendar:660,sports:820,chore:520,complete:780,message:600})[event]||660;
  gain.gain.setValueAtTime(.001,ctx.currentTime);gain.gain.linearRampToValueAtTime(.12*volume/100,ctx.currentTime+.025);gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.38);tone.connect(gain);gain.connect(ctx.destination);tone.start();tone.stop(ctx.currentTime+.38);tone.onended=()=>ctx.close().catch(()=>{});
 }catch{}
}
function hideEventReminder(){
 clearTimeout(reminderTimer);reminderTimer=0;reminderEndsAt=0;
 const overlay=$('eventReminderOverlay');if(overlay){overlay.hidden=true;overlay.innerHTML=''}
}
function maybeShowEventReminder(){
 if(reminderEndsAt&&(Date.now()>=reminderEndsAt||!s.eventReminderEnabled||($('dlg')?.open||$('displayProfileDialog')?.open)||document.body.classList.contains('remote-night-clock')||$('tvPairOverlay')?.hidden===false))hideEventReminder();
 if($('scheduledMessageOverlay')?.hidden===false||$('choresOverlay')?.hidden===false||isProfilePreview||!syncIdentityKnown||!s.eventReminderEnabled||($('dlg')?.open||$('displayProfileDialog')?.open)||document.hidden||document.body.classList.contains('remote-night-clock')||$('tvPairOverlay')?.hidden===false||$('morningOverlay')?.hidden===false )return;
 const overlay=$('eventReminderOverlay');if(!overlay||!overlay.hidden)return;
 const now=dashboardEpoch(),history=reminderHistory(now),item=dueEventReminder(upcomingCalendarEvents(),now,history);if(!item)return;
 rememberReminder(history,item.keys,item.expires);
 overlay.classList.toggle('event-reminder-banner',s.eventReminderStyle==='banner');
 overlay.innerHTML=eventReminderHTML(item,now);overlay.hidden=false;
 reminderDuration=([10,15,30,60].includes(Number(s.eventReminderSeconds))?Number(s.eventReminderSeconds):15)*1000;
 reminderEndsAt=Date.now()+reminderDuration;updateExperienceProgress('reminderProgress',reminderEndsAt,reminderDuration);
 reminderTimer=setTimeout(hideEventReminder,reminderDuration);
 if(s.eventReminderSound)playReminderSound();
}
// A single arbitration state owns both full-screen experiences.
let takeoverChoice='',takeoverElapsed=0,takeoverTick=0,takeoverFirst='',takeoverScope='',takeoverManual='';
function takeoverBlocked(){
 return $('choresOverlay')?.hidden===false||document.hidden||$('dlg')?.open||$('displayProfileDialog')?.open||document.body.classList.contains('remote-night-clock')||['tvPairOverlay','morningOverlay','eventReminderOverlay','scheduledMessageOverlay'].some(id=>$(id)?.hidden===false);
}
function plexTakeoverKey(){return plexPlayback?JSON.stringify([plexPlayback.title,plexPlayback.episode,plexPlayback.player]):''}
function takeoverCandidates(){
 const live=s.experienceGameDay?allFavoriteGames().filter(x=>x.data.game?.status?.state==='live'&&!x.data.stale):[];
 for(const key of dismissedGames)if(!live.some(x=>x.key===key))dismissedGames.delete(key);
 const games=live.filter(x=>!dismissedGames.has(x.key)).map(x=>x.key);
 const playbackKey=plexTakeoverKey();
 if(plexDismissed&&playbackKey!==plexDismissed)plexDismissed='';
 const activePlex=s.plexMode==='full'&&plexActive();
 const plex=activePlex&&playbackKey!==plexDismissed;
 return {games,plex,resumeGames:live.filter(x=>dismissedGames.has(x.key)).map(x=>x.key),resumePlex:!!activePlex&&playbackKey===plexDismissed};
}
function coordinateTakeover(now=Date.now()){
 const candidates=takeoverCandidates();
 if(frameEligible()&&frameImages().length){if(!frameConfig.interruptSports)candidates.games=[];if(!frameConfig.interruptPlex)candidates.plex=false}
 const {games,plex}=candidates,pool=[...(plex?['plex']:[]),...games],priority=s.takeoverPriority||'plex';
 const scope=JSON.stringify([syncConfigTag,priority,s.takeoverPlexSeconds,s.takeoverSportsSeconds]);
 if(scope!==takeoverScope){takeoverScope=scope;takeoverChoice='';takeoverElapsed=0;takeoverFirst='';takeoverManual='';takeoverTick=now}
 updateResumeButtons(candidates);
 const dt=Math.max(0,Math.min(1500,now-takeoverTick));takeoverTick=now;
 if(!pool.includes(takeoverManual))takeoverManual='';

 if(takeoverBlocked())return '';
 if(!pool.length){takeoverChoice='';takeoverFirst='';takeoverElapsed=0;return ''}
 if(takeoverManual){takeoverChoice=takeoverManual;return takeoverChoice}
 if(!pool.includes(takeoverFirst))takeoverFirst=pool[0];
 const sportsOnly=games.length>0&&(!plex||priority==='sports');
 let next=takeoverChoice;
 if(priority==='rotate'||sportsOnly){
  const choices=priority==='rotate'?pool:games;
  if(!choices.includes(next)){next=choices[0];takeoverElapsed=0}
  else if(choices.length>1){
   takeoverElapsed+=dt;
   const seconds=Number(next==='plex'?s.takeoverPlexSeconds:s.takeoverSportsSeconds)||(next==='plex'?60:30);
   if(takeoverElapsed>=seconds*1000){next=choices[(choices.indexOf(next)+1)%choices.length];takeoverElapsed=0}
  }else takeoverElapsed=0;
 }else{next=priority==='first'?takeoverFirst:plex?'plex':games[0];takeoverElapsed=0}
 takeoverChoice=next||'';return takeoverChoice;
}
function updateResumeButtons(candidates=takeoverCandidates()){
 const sports=$('resumeSports'),movie=$('resumeMovie');
 if(sports)sports.hidden=!candidates.resumeGames.length;
 if(movie)movie.hidden=!candidates.resumePlex;
}
function resumeTakeover(kind){
 const candidates=takeoverCandidates();
 if(takeoverBlocked())return;
 // Synchronize scope before recording a manual choice, so the next tick
 // cannot overwrite it with the automatic priority.
 coordinateTakeover();
 const key=kind==='plex'?(candidates.resumePlex?'plex':''):
  candidates.resumeGames.includes(gameTakeoverClosed)?gameTakeoverClosed:candidates.resumeGames[0];
 if(!key)return;
 if(key==='plex')plexDismissed='';else dismissedGames.delete(key);
 takeoverChoice=key;takeoverElapsed=0;takeoverTick=Date.now();
 takeoverManual=s.takeoverPriority==='rotate'?'':key;
 updateTakeovers();
}
function updateTakeovers(){
 const choice=coordinateTakeover();
 refreshGameTakeover(choice);refreshPlexOverlay(choice);
}
// Possession belongs to the live event, not the yardline's territory.
function nflScorePossession(game,detail,now=Date.now()){
 if(game?.status?.state!=='live'||!game.id||!detail?.live||detail.stale===true||
  String(detail.eventId||'')!==String(game.id))return '';
 const age=now-Number(detail.updatedAt);
 if(!Number.isFinite(age)||age< -5000||age>45000)return '';
 const code=String(detail.possession||'').trim().toUpperCase();
 const teams=(game.teams||[]).map(t=>String(t?.abbr||'').trim().toUpperCase());
 return code&&teams.length===2&&teams[0]!==teams[1]&&teams.includes(code)?code:'';
}
function nflPossessionBall(team,holder){
 if(!holder||String(team?.abbr||'').toUpperCase()!==holder)return '';
 return '<span class="nfl-possession-ball" role="img" aria-label="'+esc((team.name||holder)+' has possession')+'" title="Has possession">🏈</span>';
}
// Timeouts belong to this game and half. Do not carry a first-half count
// into Q3, or regulation into overtime; only use fresh provider snapshots.
function nflScoreTimeouts(game,team,detail,feed,now=Date.now()){
 if(game?.status?.state!=='live'||!team)return null;
 const fresh=(time,max)=>Number.isFinite(Number(time))&&now-Number(time)>=-5000&&now-Number(time)<=max;
 const phase=p=>p<=2?1:p<=4?2:Math.floor((p-5)/2)+3;
 const boardPeriod=nflReportedInt(game.status.period,1,20);
 const matching=detail?.live&&!detail.stale&&String(detail.eventId||'')===String(game.id)&&fresh(detail.updatedAt,45000);
 const detailPeriod=matching?nflReportedInt(detail.period,1,20):null;
 const currentPeriod=Math.max(boardPeriod||0,detailPeriod||0);
 if(!currentPeriod)return null;
 const candidates=[];
 if(matching&&detailPeriod&&phase(detailPeriod)===phase(currentPeriod))candidates.push({value:detail.timeouts,at:Number(detail.updatedAt)});
 if(!feed?.stale&&fresh(feed?.updatedAt,90000)&&boardPeriod&&phase(boardPeriod)===phase(currentPeriod))candidates.push({value:game.timeouts,at:Number(feed.updatedAt)});
 candidates.sort((a,b)=>b.at-a.at);
 const knownLimit=currentPeriod<=4?3:candidates.map(c=>nflReportedInt(c.value?.limit,2,3)).find(x=>x!==null)??null;
 for(const {value} of candidates){
  const remaining=nflReportedInt(value?.[team.home?'home':'away'],0,knownLimit??3);
  if(remaining!==null)return {remaining,limit:knownLimit};
 }
 return null;
}
function nflTimeoutHTML(game,team,detail,feed,accent){
 if(game?.status?.state!=='live'||!team)return '';
 const report=nflScoreTimeouts(game,team,detail,feed);
 const color=DashboardLayout.brandMetadata({color:accent}).color||'#9BD9FF';
 const label=report?report.remaining+' TO left':'TO —';
 const description=(team.name||team.abbr||'Team')+': '+(report?report.remaining+' timeout'+(report.remaining===1?'':'s')+' remaining':'timeouts unavailable');
 const bars=report&&report.limit!==null?Array.from({length:report.limit},(_,i)=>'<i class="nfl-timeout-bar'+(i<report.remaining?' available':'')+'"></i>').join(''):'';
 return '<span class="nfl-timeouts" style="--timeout-color:'+color+'" role="img" aria-label="'+esc(description)+'" title="'+esc(description)+'"><span class="nfl-timeout-bars" aria-hidden="true">'+bars+'</span><span class="nfl-timeout-label" aria-hidden="true">'+label+'</span></span>';
}
function refreshGameTakeover(choice=coordinateTakeover()){
 const overlay=$('gameTakeover');if(!overlay)return;
 const item=allFavoriteGames().find(x=>x.key===choice&&x.data.game?.status?.state==='live');
 if(!item){overlay.hidden=true;activeGameKey='';return}
 const {league,data,key}=item,game=data.game;
 if(league==='nfl'){if(nflData?.game?.id!==game.id)nflLiveDetail=null;nflData=data}else{if(mlbData?.game?.id!==game.id)mlbLiveDetail=null;mlbData=data}
 const away=game.teams?.find(t=>!t.home),home=game.teams?.find(t=>t.home);
 const detail=game.status?.detail|| (league==='nfl'?'Quarter '+(game.status?.period||'?'):'Inning '+(game.status?.period||'?'));
 const mode=['full','subtle','neutral'].includes(s.sportsBranding)?s.sportsBranding:'full';
 const favorite=game.teams?.find(t=>t.abbr===data.team)||{abbr:data.team};
 const theme=t=>DashboardLayout.sportsTheme(league,t,mode,s.sportsBrandLogos,t?.abbr===data.team?data.logo:'');
 const fav=theme(favorite),awayTheme=theme(away),homeTheme=theme(home);
 const logo=t=>t.logo?'<img class="game-team-logo" src="'+esc(t.logo)+'" alt=""><span class="game-team-code" hidden>'+esc(t.code)+'</span>':'<span class="game-team-code">'+esc(t.code)+'</span>';
 const holder=league==='nfl'?nflScorePossession(game,nflLiveDetail):'';
 const panel=(team,t)=>{
  const record=DashboardLayout.seasonRecord(team?.record)||(team?.abbr===data.team?DashboardLayout.seasonRecord(data.record):null);
  const score=esc(team?.score??'—');
  const scoreMarkup=league==='nfl'?'<strong class="game-team-score"><span class="game-score-number">'+score+'</span><span class="game-score-possession-slot">'+nflPossessionBall(team,holder)+'</span>'+nflTimeoutHTML(game,team,nflLiveDetail,data,t.accent)+'</strong>':'<strong>'+score+'</strong>';
  return '<div style="--team-panel:'+t.panel+';--team-accent:'+t.accent+'">'+logo(t)+'<small>'+esc(team?.name||t.code)+(record?'<span class="game-team-record" aria-label="Season record: '+esc(record)+'">'+esc(record)+'</span>':'')+'</small>'+scoreMarkup+'</div>';
 };
 overlay.classList.toggle('game-takeover-nfl',league==='nfl');
 const markup='<div class="experience-dialog experience-scoreboard'+(league==='nfl'?' game-day-nfl':'')+'" style="--game-accent:'+fav.accent+'"><div class="game-day-header"><div class="experience-eyebrow">● LIVE · '+league.toUpperCase()+' · GAME DAY</div><button type="button" id="gameDismiss" aria-label="Return to dashboard" title="Return to dashboard">↩ Dashboard</button></div>'+
 '<h2>'+esc(data.teamName||'Live sports')+'</h2><div class="experience-score-line">'+panel(away,awayTheme)+'<span>–</span>'+panel(home,homeTheme)+'</div>'+
 (league==='nfl'?nflGameDayHTML(game,mode==='full'?fav.logo:''):'<p>'+esc(detail)+'</p>'+mlbLiveHTML())+'</div>';
 overlay.style.background=mode==='full'?'linear-gradient(150deg,'+fav.background+', #08121f 85%)':'';
 overlay.style.setProperty('--away-zone',awayTheme.panel);
 overlay.style.setProperty('--home-zone',homeTheme.panel);
 if(gameTakeoverMarkup!==markup){gameTakeoverMarkup=markup;const focused=document.activeElement?.id==='gameDismiss';overlay.innerHTML=markup;overlay.querySelectorAll('.game-field-watermark').forEach(img=>{const fail=()=>{img.hidden=true};img.addEventListener('error',fail,{once:true});if(img.complete&&!img.naturalWidth)fail()});overlay.querySelectorAll('.game-team-logo').forEach(img=>{const fail=()=>{img.hidden=true;img.nextElementSibling.hidden=false};img.addEventListener('error',fail,{once:true});if(img.complete&&!img.naturalWidth)fail()});if(focused)$('gameDismiss').focus({preventScroll:true})}
 $('plexOverlay').hidden=true;overlay.hidden=false;activeGameKey=key;
}
function refreshSmartExperience(){
 applyLivingBackground();
 if(!s.experienceMorning)hideMorningBriefing();
 if(!s.eventReminderEnabled)hideEventReminder();
 refreshGameTakeover();
}
function renderDashboardBrand(){
 const title=$('dashboardBrandTitle'),subtitle=$('dashboardBrandSubtitle');
 const name=String(s.dashboardTitle||'Digitaloxide').trim()||'Digitaloxide';
 if(title){
  if(name.toLowerCase()==='digitaloxide'){if(title.dataset.brand!=='digitaloxide'){const accent=document.createElement('span');accent.textContent='OXIDE';title.textContent='DIGITAL';title.appendChild(accent);title.dataset.brand='digitaloxide'}}
  else if(title.dataset.brand!==name){title.textContent=name;title.dataset.brand=name}
  const color=validCardHex(s.dashboardTitleColor)?s.dashboardTitleColor:'';title.style.color=color;
  const accent=title.querySelector('span');if(accent)accent.style.color=color;
 }
 if(subtitle){subtitle.textContent=s.dashboardSubtitle??'Home Command Center';subtitle.hidden=s.dashboardSubtitleVisible===false||!subtitle.textContent.trim();subtitle.style.color=validCardHex(s.dashboardSubtitleColor)?s.dashboardSubtitleColor:''}
}
function plexScopeKey(){return JSON.stringify([isProfilePreview?draftPreviewId||profilePreviewId:syncAccountId,syncRole,syncConfigTag,pairedDeviceToken,syncKey,s.plexMode,s.plexAccount,s.plexPlayer,s.plexShowPaused])}
function plexActive(){return plexScope===plexScopeKey()&&plexPlayback&&Date.now()-plexLastSuccess<30000&&(plexPlayback.status!=='paused'||s.plexShowPaused!==false)}
function plexImage(value){return typeof value==='string'&&/^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(value)?value:''}
function plexTiming(p,now=dashboardEpoch()){
 const q=p?.progress;if(!q||!Number.isFinite(q.duration)||q.duration<=0||!Number.isFinite(q.offset)||!Number.isFinite(q.sampledAt))return null;
 const offset=Math.max(0,Math.min(q.duration,q.offset+(p.status==='playing'?Math.max(0,now-q.sampledAt):0)));
 return {duration:q.duration,offset,left:q.duration-offset,estimated:p.progressSource!=='server'||now-q.sampledAt>30000,finish:p.status==='playing'?now+q.duration-offset:null};
}
function plexTime(ms){
 const seconds=Math.ceil(ms/1000),h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60),sec=seconds%60;
 return (h?h+':'+String(m).padStart(2,'0'):String(m))+':'+String(sec).padStart(2,'0');
}
function updatePlexTiming(){
 const p=plexActive()?plexPlayback:null,t=plexTiming(p);
 document.querySelectorAll('.plex-timing').forEach(el=>{
  el.hidden=!t||s.plexProgress===false;if(el.hidden)return;
  const minutes=Math.ceil(t.left/60000),remaining=minutes>=60?Math.floor(minutes/60)+'h '+minutes%60+'m':minutes+' min';
  el.querySelector('.plex-left').textContent=(t.estimated?'~ ':'')+remaining+' left';
  const bar=el.querySelector('progress');bar.max=t.duration;bar.value=t.offset;
  el.querySelector('.plex-elapsed').textContent=plexTime(t.offset);
  el.querySelector('.plex-duration').textContent=plexTime(t.duration);
  const finish=el.querySelector('.plex-finish');finish.hidden=s.plexFinish===false||!t.finish;
  if(!finish.hidden)finish.textContent='Est. finish '+displayFormat(new Date(t.finish),{hour:'numeric',minute:'2-digit'});
 });
}
function plexMediaHTML(full=false){
 const p=plexActive()?plexPlayback:null;
 if(!p)return '<p class="muted">No Plex playback</p>';
 const episode=p.type==='episode'?[p.season!=null?'Season '+p.season:'',p.episodeNumber!=null?'Episode '+p.episodeNumber:''].filter(Boolean).join(' · '):'';
 const image=s.plexPoster===false?'':plexImage(p.art);
 const art=s.plexPoster===false?'':image?'<img alt="Media artwork" src="'+esc(image)+'">':'<div class="plex-no-art" aria-label="Artwork unavailable">▣</div>';
 const timing=s.plexProgress!==false&&p.progress?'<div class="plex-timing"><strong class="plex-left"></strong><progress aria-label="Playback progress" max="100" value="0"></progress><div class="plex-time-row"><span class="plex-elapsed"></span><span class="plex-duration"></span></div><small class="plex-finish"></small></div>':'';
 return '<div class="plex-media'+(full?' plex-full-media':'')+'">'+art+'<div class="plex-meta"><div class="plex-status '+(p.status==='paused'?'paused':'playing')+'">'+(p.status==='paused'?'Ⅱ PAUSED':'▶ NOW PLAYING')+'</div><h3>'+esc(p.title)+'</h3>'+
 (episode?'<p>'+esc(episode)+'</p>':'')+(p.episode?'<p>'+esc(p.episode)+'</p>':'')+
 '<small>'+esc([p.year,p.rating].filter(Boolean).join(' · '))+'</small>'+
 (full&&s.plexShowSummary!==false&&p.summary?'<p class="plex-summary">'+esc(p.summary)+'</p>':'')+timing+
 '<p class="plex-player">'+esc(p.player||'Plex')+(p.artSource==='TMDB'?' · Artwork: TMDB':'')+'</p></div></div>';
}
function refreshPlexOverlay(choice=coordinateTakeover()){
 const overlay=$('plexOverlay');if(!overlay)return;
 if(choice!=='plex'){overlay.hidden=true;return}
 const contents=plexMediaHTML(true);
 if(overlay._plexHTML!==contents){overlay.querySelector('.plex-content').innerHTML=contents;overlay._plexHTML=contents}
 const backdrop=s.plexBackdrop!==false?plexImage(plexPlayback.backdrop):'';
 if(overlay._plexBackdrop!==backdrop){overlay.style.setProperty('--plex-backdrop',backdrop?'url("'+backdrop+'")':'none');overlay._plexBackdrop=backdrop}
 overlay.style.setProperty('--plex-dim',String(Math.max(0,Math.min(100,Number(s.plexDimming??65)))/100));
 $('gameTakeover').hidden=true;overlay.hidden=false;updatePlexTiming();
}
async function refreshPlex(){
 if(plexRequestBusy)return;
 if(!['card','takeover','full'].includes(s.plexMode)||(isProfilePreview?!profilePreviewReady:syncRole==='none')){
  if(plexPlayback){plexPlayback=null;plexDismissed='';render()}return;
 }
 const scope=plexScopeKey();
 if(plexScope!==scope){plexScope=scope;plexPlayback=null;plexDismissed='';render()}
 plexRequestBusy=true;
 try{
  let result;
  if(isProfilePreview){
   const route=draftPreviewId?'draft-preview/'+encodeURIComponent(draftPreviewId):encodeURIComponent(profilePreviewId);
   const response=await fetch('/api/calendar/dashboard-profiles/'+route+'/plex',{credentials:'same-origin',cache:'no-store'});
   if(!response.ok)throw Object.assign(Error('Preview unavailable'),{status:response.status});
   result=await response.json();
  }else result=await syncRequest('plex');
  if(scope!==plexScopeKey())return;
  const old=JSON.stringify(plexPlayback);plexPlayback=result.playback||null;plexLastSuccess=Date.now();
  if(!plexPlayback)plexDismissed='';
  if(old!==JSON.stringify(plexPlayback))render();
 }catch(e){if(plexPlayback&&(e.status===401||e.status===409||Date.now()-plexLastSuccess>=30000)){plexPlayback=null;plexDismissed='';render()}}
 finally{plexRequestBusy=false;refreshPlexOverlay()}
}
function render(){
 if(isProfilePreview&&!profilePreviewReady)return;
 syncBrowserLayoutMode();
 resetNewsScope();resetFamilyScope();resetManagedVoyageScope();
 renderDashboardBrand();
 applyTVButtonVisibility();
 browserTVRefreshTheme();
 applyTVLayout();
 applyLivingBackground();
 document.body.classList.toggle('light',s.theme==='light'||s.theme==='auto'&&matchMedia('(prefers-color-scheme: light)').matches);
 document.body.classList.toggle('display-only',Boolean(s.displayMode));
 $('adminLink').hidden=Boolean(dedicatedDisplay||isProfilePreview||s.displayMode);
 renderBrowserFourCards($('grid'));
 renderBrowserBottomStrip();
 refreshPlexOverlay();updatePlexTiming();
 tick();updatePhotoSlide();scheduleGridLayout();
}
function applySlotAppearance(el,index){const p=activeAppearance||effectiveAppearance();cardStyle(el,s.cardAppearance?.[String(index)]||{},p.cardOpacity,p.textColor,p.accentColor);
 const name=el.dataset.widget==='Weather'?(String(s.weatherRotateInterval)==='0'||weatherSlide===1?'7-Day Forecast':"Today's Weather"):el.dataset.widget;
 el.style.setProperty('--readability-scale',String(DashboardLayout.readabilityScale(s,index,name)));
 el.style.setProperty('--stock-logo-scale',String(DashboardLayout.stockLogoScale(s)));
}
function applyBrowserCardHeader(card,name){
 if(!name)return; // Keep the setup guidance in an empty slot.
 const widget=name==='Weather'?(String(s.weatherRotateInterval)==='0'||weatherSlide===1?'7-Day Forecast':"Today's Weather"):name;
 const mode=DashboardLayout.headerMode(s,widget),heading=card.querySelector('h2');
 if(!heading)return;
 card.dataset.headerMode=mode;
 card.setAttribute('aria-label',name);
 heading.hidden=mode==='hidden';
 const icon=heading.querySelector('.widget-icon'),title=heading.querySelector('.widget-title');
 if(icon)icon.hidden=mode==='title';
 if(title)title.hidden=mode==='icon';
 if(mode==='icon')heading.setAttribute('aria-label',name);else heading.removeAttribute('aria-label');
}
function renderBrowserFourCards(grid){
 grid.classList.add('browser-four-grid');
 const mode=activeBrowserMode||DashboardLayout.layoutMode(s),geometry=DashboardLayout.layoutGeometry(mode,s.browserLayoutSplit);
 grid.dataset.layout=mode;
 grid.style.setProperty('--layout-columns',geometry.columns);
 grid.style.setProperty('--layout-rows','repeat('+geometry.rows+',minmax(0,1fr))');
 grid.style.setProperty('--layout-areas',geometry.areas);
 const selected=browserTVChooseCards();
 const slots=browserTVSlots(),skipped=familyExclusions();
 const skippedOnly=slots.map(slot=>slot.widgets.length>0&&slot.widgets.every(w=>skipped.includes(w)));
 const signature=mode+'|'+selected.join('|')+'|'+skippedOnly.join(',');
 if(signature===browserTVLayoutSignature&&grid.children.length===selected.length){
  // Update content in-place; leave photos loaded when another widget refreshes.
  for(let i=0;i<selected.length;i++){
   const card=grid.children[i],name=selected[i];
   applySlotAppearance(card,DashboardLayout.slotId(i));applyBrowserCardHeader(card,name);
   if(!name||card.dataset.widget!==name)continue;
   const contentNode=card.querySelector('.widget-content');
   if(contentNode&&(name!=='Photos'||!photoData?.photos?.length||!contentNode.querySelector('#photoSlide'))){
    const next=browserCardHTML(name);
    if(name==='Plex Now Playing'||name==='Now Playing'&&s.plexMode==='card'){if(contentNode._plexHTML!==next){contentNode.innerHTML=next;contentNode._plexHTML=next}}else{contentNode._plexHTML=null;if(contentNode.innerHTML!==next)contentNode.innerHTML=next;}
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
    card.innerHTML='<h2><span class="widget-icon" aria-hidden="true">'+esc(widgetIcons[name]||'')+'</span><span class="widget-title">'+esc(name)+'</span></h2><div class="widget-content"></div>';
    card.querySelector('.widget-content').innerHTML=browserCardHTML(name);
   }else{
    card.innerHTML=skippedOnly[idx]?'<div class="widget-content family-empty"><p class="muted">Nothing to display</p></div>':'<h2>AVAILABLE CARD</h2><div class="widget-content"><p class="muted">Choose a widget in Dashboard Profile Studio.</p></div>';
   }
  }
  card.className='card browser-four-card';
  if(name&&name!=='Photos'){const contentNode=card.querySelector('.widget-content'),next=browserCardHTML(name);if(contentNode&&contentNode.innerHTML!==next)contentNode.innerHTML=next}
  card.dataset.widget=name||'';
  card.dataset.tvSlot=String(DashboardLayout.slotId(idx));
  card.style.setProperty('--slot-area','abcdef'[idx]);
  applySlotAppearance(card,DashboardLayout.slotId(idx));applyBrowserCardHeader(card,name);
  card.style.gridColumn='';card.style.gridRowEnd='';
  card.removeAttribute('data-tile-size');
  return card;
 });
 // Reorder existing elements without relying on newer DOM APIs on Samsung TVs.
 for(const card of Array.from(grid.children))if(!nextCards.includes(card))card.remove();
 nextCards.forEach((card,i)=>{if(grid.children[i]!==card)grid.insertBefore(card,grid.children[i]||null)});
}
let gridFrame=0;
function scheduleGridLayout(){if(gridFrame)cancelAnimationFrame(gridFrame);gridFrame=requestAnimationFrame(()=>{gridFrame=0;fitBrowserCards();fitAdaptiveText()})}
window.addEventListener('resize',scheduleGridLayout,{passive:true});
function pagedCalendarHTML(){
 const today=localDayKey(dashboardNow());
 const tomorrow=displayClock.shiftDay(today,1),events=upcomingCalendarEvents();
 const rows=[];
 for(const [day,label] of [[today,'Today'],[tomorrow,'Tomorrow']]){
  const items=events.filter(e=>eventDayKey(e)===day);
  if(!items.length)rows.push({day:label,time:'',title:'No scheduled events'});
  else for(const e of items)rows.push({day:label,time:isDisplayAllDay(e)?'All day':displayFormat(new Date(e.date),{hour:'numeric',minute:'2-digit'}),title:e.title});
 }
 for(const e of events.filter(e=>eventDayKey(e)>tomorrow))rows.push({day:shortDayLabel(eventDayKey(e)),time:isDisplayAllDay(e)?'All day':displayFormat(new Date(e.date),{hour:'numeric',minute:'2-digit'}),title:e.title});
 const signature=JSON.stringify(rows);
 if(signature!==calendarListSignature){calendarListSignature=signature;calendarPage=0;calendarPageLast=Date.now()}
 calendarPages=Math.max(1,Math.ceil(rows.length/calendarPageSize));
 calendarPage=Math.min(calendarPage,calendarPages-1);
 const note=calendarStale&&calendarEvents.length?'Showing saved events · Sync unavailable':!calendarStatus.authenticated&&syncRole!=='display'?'Calendar Connect locked':calendarError&&/sync|unavailable|failed|error/i.test(calendarError)?calendarError:'';
 return '<div class="tv-calendar-page">'+(note?'<div class="tv-calendar-note"'+(homeOSPrefs.enabled?'':' title="'+esc(note)+'"')+'>'+esc(note)+'</div>':'')+
  '<div class="tv-calendar-rows">'+rows.slice(calendarPage*calendarPageSize,(calendarPage+1)*calendarPageSize).map(row=>
  '<div class="tv-calendar-row"><div><strong>'+esc(row.day)+'</strong><small>'+esc(row.time)+'</small></div><span'+(homeOSPrefs.enabled?'':' title="'+esc(row.title)+'"')+'>'+esc(row.title)+'</span></div>').join('')+'</div>'+
  '<div class="tv-calendar-footer">'+(calendarPages>1?'Page '+(calendarPage+1)+' of '+calendarPages+' · '+events.length+' events':'')+'</div></div>';
}
// Managed service is separate from the legacy memory-only connector. An
// authoritative empty service feed must not resurrect a manual or legacy trip.
function managedVoyageScopeKey(){return JSON.stringify([isProfilePreview?draftPreviewId||profilePreviewId:syncAccountId,syncRole,pairedDeviceToken,syncKey])}
function resetManagedVoyageScope(){
 const next=managedVoyageScopeKey();if(next===managedVoyageScope)return false;
 managedVoyageScope=next;managedVoyageFeed=null;managedVoyageGeneration++;managedVoyageBusy=false;managedVoyageLastFetch=0;voyageSlide=0;voyageLast=Date.now();return true;
}
async function refreshVoyages(force=false){
 if(resetManagedVoyageScope())replaceWidgetOnly('MyVoyageBoard');
 const allowed=isProfilePreview?profilePreviewReady:syncIdentityKnown&&syncRole!=='none';
 if(!allowed||managedVoyageBusy||document.hidden||recoveryNativeAwake===false||!force&&Date.now()-managedVoyageLastFetch<30000)return;
 if(navigator.onLine===false){if(managedVoyageFeed?.connected&&!managedVoyageFeed.stale){managedVoyageFeed={...managedVoyageFeed,stale:true,status:'stale'};replaceWidgetOnly('MyVoyageBoard')}return;}
 const scope=managedVoyageScope,generation=++managedVoyageGeneration;
 managedVoyageBusy=true;managedVoyageLastFetch=Date.now();
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
 const current=()=>scope===managedVoyageScopeKey()&&generation===managedVoyageGeneration;
 try{
  let result;
  if(isProfilePreview){
   const route=draftPreviewId?'draft-preview/'+encodeURIComponent(draftPreviewId):encodeURIComponent(profilePreviewId);
   const response=await fetch('/api/calendar/dashboard-profiles/'+route+'/myvoyageboard',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
   if(!response.ok)throw Object.assign(Error('Preview unavailable'),{status:response.status});
   result=await response.json();
  }else result=await syncRequest('myvoyageboard',{signal:controller.signal});
  if(!current())return;
  if(!isProfilePreview&&result.accountId!==syncAccountId)throw Object.assign(Error('Account changed'),{status:409});
  if(typeof result.connected!=='boolean'||!Array.isArray(result.voyages))throw Error('Invalid voyage response');
  const before=JSON.stringify(managedVoyageFeed&&[managedVoyageFeed.connected,managedVoyageFeed.status,managedVoyageFeed.stale,managedVoyageFeed.voyages]);
  const after=JSON.stringify([result.connected,result.status,result.stale,result.voyages]);
  const previousVoyages=JSON.stringify(managedVoyageFeed?.voyages||[]);
  managedVoyageFeed=result;
  if(previousVoyages!==JSON.stringify(result.voyages)){voyageSlide=0;voyageLast=Date.now()}
  if(before!==after){replaceWidgetOnly('MyVoyageBoard');tick()}
 }catch(e){
  if(!current())return;
  if(e.status===401||e.status===403||e.status===409){
   if(managedVoyageFeed){managedVoyageFeed=null;voyageSlide=0;replaceWidgetOnly('MyVoyageBoard')}
  }else if(managedVoyageFeed?.connected&&!managedVoyageFeed.stale){
   managedVoyageFeed={...managedVoyageFeed,stale:true,status:'stale'};replaceWidgetOnly('MyVoyageBoard');
  }
 }finally{clearTimeout(timeout);if(generation===managedVoyageGeneration)managedVoyageBusy=false}
}
function displayVoyages(){
 resetManagedVoyageScope();
 if(managedVoyageFeed?.connected){
  const today=localDayKey(dashboardNow());
  return (managedVoyageFeed.voyages||[]).filter(v=>v&&v.name&&v.startDate>=today);
 }
 const manual={name:s.voyageName,startDate:s.voyageDate,ship:s.voyageShip,port:s.voyagePort};
 const source=Array.isArray(remote.voyages)&&remote.voyages.length?remote.voyages:remote.voyage?[remote.voyage]:[manual];
 const valid=source.filter(v=>v&&v.name);
 return valid.length?valid:[manual];
}
function voyageFeedLabel(){
 return managedVoyageFeed?.connected?(managedVoyageFeed.stale?'Last synced voyages':'MyVoyageBoard connected'):(remote.voyage||remote.voyages?.length)?'Connected feed':'Manual countdown';
}
function emptyVoyageHTML(){
 if(managedVoyageFeed?.connected){
  if(managedVoyageFeed.status==='reauth_required')return '<p>MyVoyageBoard needs reconnection.</p><p class="status">Reconnect in Admin Portal.</p>';
  if(managedVoyageFeed.stale)return '<p>Voyage feed temporarily unavailable.</p><p class="status">Waiting for the next sync.</p>';
  return '<p>No upcoming voyages.</p><p class="status">Booked voyages appear here automatically.</p>';
 }
 return '<p>No voyage connected.</p><p class="status">Connect MyVoyageBoard in Admin Portal or set a manual countdown.</p>';
}
function voyageRotationSeconds(){
 const seconds=String(s.voyageRotateSeconds??'30');
 return ['0','15','30','60','120'].includes(seconds)?Number(seconds):30;
}
function voyageIndex(voyages){
 return voyageRotationSeconds()===0?0:voyageSlide%Math.max(1,voyages.length);
}
function voyageDateHTML(v,compact=false){
 return s.voyageShowCountdown===false?'<small class="tv-voyage-label">Sails '+esc(v.startDate||'')+'</small>':
 (compact?'<small class="tv-voyage-label">UNTIL DEPARTURE</small>':'')+'<div'+(compact?'':' class="big"')+' id="countdown" data-date="'+esc(v.startDate||'')+'"></div>';
}
function voyagePhotoLayout(){
 return ['stacked','side','auto'].includes(s.voyagePhotoLayout)?s.voyagePhotoLayout:'stacked';
}
// Automatic mode uses the allocated widget box rather than screen size.
function resolveVoyageLayout(preference,width,height,fixed=true){
 if(preference==='stacked'||preference==='side')return preference;
 if(!fixed&&width<=600)return 'stacked';
 return height>=230&&height>=width*.42?'stacked':'side';
}
function compactVoyageHTML(v){
 const list=displayVoyages();
 const showPhoto=s.voyageShowPhoto!==false,layout=voyagePhotoLayout();
 return '<div class="tv-voyage'+(showPhoto?(layout==='side'?'':' stacked'):' no-photo')+'" data-photo-layout="'+layout+'">'+(showPhoto?(shipPhotoHTML(v.ship)||'<div class="ship-photo-wrap ship-photo-fallback">🚢</div>'):'')+
 '<div class="tv-voyage-details"><strong class="tv-voyage-ship">'+esc(v.ship||'Next adventure')+'</strong>'+
 '<h3 title="'+esc(v.name)+'">'+esc(v.name)+'</h3><small>'+esc(v.port||'')+'</small>'+
 voyageDateHTML(v,true)+
 (list.length>1&&voyageRotationSeconds()>0?'<small>'+(voyageIndex(list)+1)+' of '+list.length+' voyages</small>':'')+(managedVoyageFeed?.connected&&managedVoyageFeed.stale?'<small class="status">Last synced voyages</small>':'')+'</div></div>';
}
function rotateCompactCards(){
 if(!browserFourCardActive()||document.hidden)return;
 const now=Date.now();
 if(calendarPages>1&&now-calendarPageLast>=15000&&$('grid')?.querySelector('[data-widget="Calendar"]')){
  calendarPage=(calendarPage+1)%calendarPages;calendarPageLast=now;replaceWidgetOnly('Calendar');
 }
 const voyages=displayVoyages();
 if(voyages.length>1&&voyageRotationSeconds()>0&&now-voyageLast>=voyageRotationSeconds()*1000&&$('grid')?.querySelector('[data-widget="MyVoyageBoard"]')){
  voyageSlide=(voyageSlide+1)%voyages.length;voyageLast=now;replaceWidgetOnly('MyVoyageBoard');tick();
 }
}
function browserCardHTML(name){
 if(name==='Chores')return choreCardHTML();
 if(name==='News')return newsHTML();
 if(DashboardLayout.familyWidgets.includes(name))return familyHTML(name);
 if(name==='Plex Now Playing'||name==='Now Playing'&&s.plexMode==='card')return plexMediaHTML();
 const content=widget(name);
 return ['Clock','Calendar','Mini Calendar','Photos','MyVoyageBoard'].includes(name)||content.startsWith('<div class="tv-forecast-cards"')?content:'<div class="tv-content-fit'+(content.startsWith('<div class="tv-weather-today">')?' tv-current-fit':'')+'">'+content+'</div>';
}
// Measure actual glyphs and natural content (rather than only a clipped
// container). Fit with a bounded binary search; never alter stored settings.
function largestWidgetSize(preferred,min,fits){
 if(fits(preferred))return preferred;
 let low=0,high=preferred;
 for(let n=0;n<10;n++){const mid=(low+high)/2;if(fits(mid))low=mid;else high=mid}
 return Math.max(min,Math.floor(low*100)/100);
}
function cardGeometry(card,content,fixed=adaptiveFixedLayout()){
 const p=DashboardLayout.widgetGeometry(content.clientWidth,content.clientHeight,Number(card.style.getPropertyValue('--readability-scale'))||1,fixed);
 card.dataset.adaptiveMode=p.mode;
 card.style.setProperty('--widget-base',Math.round(p.base*10)/10+'px');
 return p;
}
function fitsTextBox(el,box){
 if(!el||el.hidden||!el.getClientRects().length)return true;
 const b=box.getBoundingClientRect(),r=el.getBoundingClientRect();
 if(r.left<b.left-1||r.right>b.right+1||r.top<b.top-1||r.bottom>b.bottom+1)return false;
 const range=document.createRange();range.selectNodeContents(el);
 return Array.from(range.getClientRects()).every(rect=>rect.left>=b.left-1&&rect.right<=b.right+1&&rect.top>=b.top-1&&rect.bottom<=b.bottom+1);
}
function fitHeaderlessClock(card,content,p=cardGeometry(card,content)){
 for(const name of ['--clock-headerless-size','--clock-info-font','--clock-date-size'])content.style.removeProperty(name);
 const face=content.querySelector('.clock-card-face'),main=content.querySelector('.clock-main'),time=content.querySelector('#time'),date=content.querySelector('#date'),info=content.querySelector('.clock-info-grid');
 if(!face||!main||!time||!date)return;
 content.classList.toggle('clock-stack-info',p.mode!=='flow'&&p.stackInfo);
 if(p.mode==='flow'||!content.clientHeight||!content.clientWidth)return;
 const boxes=info&&!info.hidden?Array.from(info.querySelectorAll('.clock-info-box')):[];
 const infoPreferred=Math.min(22,Math.max(11,p.base*.9));
 const hasInfo=boxes.length>0, height=content.clientHeight;
 if(hasInfo){
  const reserve=Math.min(height*.68,Math.max(42,height-44));
  const size=largestWidgetSize(infoPreferred,1,sz=>{
   content.style.setProperty('--clock-info-font',sz+'px');
   return info.getBoundingClientRect().height<=reserve+1&&info.scrollWidth<=info.clientWidth+1&&boxes.every(box=>box.scrollWidth<=box.clientWidth+1);
  });
  content.style.setProperty('--clock-info-font',size+'px');
 }
 const dateSize=largestWidgetSize(Math.min(30,Math.max(9,Math.min(p.width/15,p.height/9)*p.readability)),1,sz=>{
  content.style.setProperty('--clock-date-size',sz+'px');
  return date.scrollWidth<=main.clientWidth+1&&date.getBoundingClientRect().height<Math.max(10,main.clientHeight*.45);
 });
 content.style.setProperty('--clock-date-size',dateSize+'px');
 const preferred=Math.min(180,Math.max(22,Math.min(p.width*.29,p.height*.55)*p.readability))*(card.dataset.headerMode==='hidden'?1.12:1);
 const size=largestWidgetSize(preferred,1,sz=>{
  content.style.setProperty('--clock-headerless-size',sz+'px');
  return time.getBoundingClientRect().width<=main.clientWidth-1&&time.getBoundingClientRect().height+date.getBoundingClientRect().height+4<=main.clientHeight+1&&face.scrollHeight<=content.clientHeight+1;
 });
 content.style.setProperty('--clock-headerless-size',size+'px');
}
function fitGenericWidget(content,inner,p){
 inner.style.width='';inner.style.marginTop='';content.style.setProperty('--tv-content-scale','1');
 if(p.mode==='flow')return;
 // Scale only the inner content, not the card/header, and compensate its
 // logical width so wrapping and hit areas still match the allocated box.
 const fit=scale=>{
  inner.style.width=(100/Math.max(.05,scale))+'%';
  content.style.setProperty('--tv-content-scale',String(scale));
  return inner.scrollHeight*scale<=p.height+1&&inner.scrollWidth*scale<=p.width+1;
 };
 const scale=largestWidgetSize(p.preferredScale,.05,fit);
 fit(scale);
 inner.style.marginTop=Math.max(0,(p.height-inner.scrollHeight*scale)/2)+'px';
}
function fitPlexCard(content,p){
 const media=content.querySelector('.plex-media'),meta=media?.querySelector('.plex-meta');
 if(!media||!meta)return;
 media.classList.toggle('plex-card-stacked',p.mode!=='flow'&&p.narrow&&p.height>p.width*.8);
 meta.style.removeProperty('--plex-font');
 if(p.mode==='flow')return;
 const size=largestWidgetSize(Math.min(32,Math.max(12,p.base)),1,sz=>{
  meta.style.setProperty('--plex-font',sz+'px');
  return meta.scrollHeight<=meta.clientHeight+1&&meta.scrollWidth<=meta.clientWidth+1&&Array.from(meta.children).every(el=>fitsTextBox(el,meta));
 });
 meta.style.setProperty('--plex-font',size+'px');
}
// Fit the actual seven-day boxes, not a scaled table. Measure both the
// allocated card and its day cells so no temperature, icon or alert is clipped.
let forecastObserved=[];
const forecastObserver=typeof ResizeObserver==='function'?new ResizeObserver(()=>scheduleGridLayout()):null;
function fitForecastCards(card,content,forecast){
 const width=content.clientWidth,height=content.clientHeight;
 if(!width)return;
 const fixed=adaptiveFixedLayout();
 const compact=card.closest('#grid')?.dataset.layout!=='classic'&&width<400&&height>Math.max(180,width*.7);
 const columns=(!fixed&&width<420)||fixed&&compact?4:7;
 forecast.style.setProperty('--forecast-columns',String(columns));
 forecast.style.height=fixed&&height?height+'px':'';
 forecast.classList.toggle('forecast-fixed',fixed&&height>0);
 const scale=Number(card.style.getPropertyValue('--readability-scale'))||1;
 const preferred=Math.min(32,Math.max(10,width/(columns*4.5)))*scale;
 const days=Array.from(forecast.querySelectorAll('.tv-forecast-card'));
 const range=document.createRange();
 const fits=size=>{
  forecast.style.setProperty('--forecast-font',size+'px');
  const outer=forecast.getBoundingClientRect();
  if(forecast.scrollWidth>width+1||fixed&&height&&forecast.scrollHeight>height+1)return false;
  const within=(node,box)=>{
   range.selectNodeContents(node);
   const rect=range.getBoundingClientRect();
   return rect.left>=box.left-.5&&rect.right<=box.right+.5&&(!fixed||!height||rect.top>=box.top-.5&&rect.bottom<=box.bottom+.5);
  };
  if(!Array.from(forecast.children).every(node=>node.classList.contains('tv-forecast-grid')||within(node,outer)))return false;
  return days.every(day=>{
   const box=day.getBoundingClientRect();
   return day.scrollWidth<=day.clientWidth+1&&(!fixed||!height||day.scrollHeight<=day.clientHeight+1&&box.top>=outer.top-.5&&box.bottom<=outer.bottom+.5)&&Array.from(day.children).every(node=>within(node,box));
  });
 };
 let low=0,high=preferred;
 if(fits(high))low=high;
 else for(let n=0;n<12;n++){
  const mid=(low+high)/2;
  if(fits(mid))low=mid;else high=mid;
 }
 forecast.style.setProperty('--forecast-font',Math.max(.1,Math.floor(low*100)/100)+'px');
}
function fitMiniCalendar(content){
 const face=content.querySelector('.calendar-grid-face.mini');
 if(!face)return;
 content.style.removeProperty('--mini-date-size');
 const cells=Array.from(face.querySelectorAll('.calendar-date-cell'));
 if(!cells.length||!cells[0].clientHeight)return;
 const preferred=Math.min(44,Math.max(9,content.clientWidth/12))*Number(content.closest('.card')?.style.getPropertyValue('--readability-scale')||1);
 // Reserve room for event indicators in each of the six possible month rows.
 // Apply one size to all dates, keeping the grid visually consistent.
 const available=Math.min(...cells.map(cell=>{
  const dots=cell.querySelector('.calendar-dots'),margin=parseFloat(getComputedStyle(dots).marginTop)||0;
  return Math.min(cell.clientHeight-dots.getBoundingClientRect().height-margin-1,cell.clientWidth*.58);
 }));
 content.style.setProperty('--mini-date-size',Math.max(3,Math.min(preferred,available))+'px');
}
function fitVoyageCard(content,fixed){
 const voyage=content.querySelector('.tv-voyage'),details=content.querySelector('.tv-voyage-details');
 if(!voyage||!details)return;
 const noPhoto=voyage.classList.contains('no-photo');
 const width=content.clientWidth,height=content.clientHeight;
 const stacked=!noPhoto&&resolveVoyageLayout(voyage.dataset.photoLayout,width,height,fixed)==='stacked';
 voyage.classList.toggle('stacked',stacked);
 voyage.classList.toggle('flowing',!fixed);
 content.style.removeProperty('--voyage-fit');
 content.style.setProperty('--tv-voyage-scale','1');
 if(!fixed||!width||!height)return;
 // Fit the natural text in either arrangement; scaling a transform alone
 // can leave an oversized grid row even when the visible text looks smaller.
 const gap=parseFloat(getComputedStyle(voyage).rowGap)||0;
 const reserve=stacked?Math.min(200,Math.max(30,height*.36))+gap:0;
 const available=Math.max(1,height-reserve-2);
 const fits=scale=>{
  content.style.setProperty('--voyage-fit',String(scale));
  return details.scrollHeight<=available&&details.scrollWidth<=details.clientWidth+1;
 };
 const preferred=DashboardLayout.widgetGeometry(width,height,1,fixed).preferredScale;
 content.style.setProperty('--voyage-fit',String(largestWidgetSize(preferred,.05,fits)));
}
function fitBrowserCards(){
 if(!browserFourCardActive())return;
 const grid=$('grid'),fixed=adaptiveFixedLayout(),forecastTargets=[];
 const calendarSizes=[];
 for(const card of grid.querySelectorAll('.browser-four-card')){
  const content=card.querySelector('.widget-content');if(!content||!content.clientWidth)continue;
  const p=cardGeometry(card,content,fixed);
  if(fixed)forecastTargets.push(content);
  content.classList.toggle('adaptive-fixed',fixed);
  if(card.dataset.widget==='Clock')fitHeaderlessClock(card,content,p);
  if(card.dataset.widget==='Mini Calendar')fitMiniCalendar(content);
  const forecast=content.querySelector('.tv-forecast-cards');
  if(forecast)fitForecastCards(card,content,forecast);
  const inner=content.querySelector('.tv-content-fit');
  const current=!!inner&&inner.classList.contains('tv-current-fit');
  content.classList.toggle('tv-current-content',current);
  content.style.removeProperty('--tv-weather-height');
  content.style.removeProperty('--tv-weather-font');
  if(current){
   inner.style.width='';inner.style.marginTop='';
   content.style.setProperty('--tv-content-scale','1');
   if(fixed&&p.height){
    const fits=size=>{
     content.style.setProperty('--tv-weather-font',size+'px');
     return Math.ceil(inner.getBoundingClientRect().height)<=p.height+1&&inner.scrollHeight<=p.height+1&&inner.scrollWidth<=p.width+1;
    };
    const high=Math.min(36,Math.max(10,p.width/22))*p.readability;
    content.style.setProperty('--tv-weather-font',largestWidgetSize(high,.1,fits)+'px');
    content.style.setProperty('--tv-weather-height',p.height+'px');
   }
  }else if(inner)fitGenericWidget(content,inner,p);
  if(content.querySelector('.tv-voyage'))fitVoyageCard(content,fixed);
  if(content.querySelector('.plex-media'))fitPlexCard(content,p);
  const page=content.querySelector('.tv-calendar-page');
  if(page){
   content.style.removeProperty('--calendar-row-font');
   if(fixed)content.style.setProperty('--calendar-row-font',Math.max(9,Math.min(30,p.base))+'px');
   const row=page.querySelector('.tv-calendar-row');
   const reserve=(page.querySelector('.tv-calendar-note')?.offsetHeight||0)+(page.querySelector('.tv-calendar-footer')?.offsetHeight||0)+4;
   const size=fixed&&row?.offsetHeight?Math.max(1,Math.floor((content.clientHeight-reserve)/row.offsetHeight)):5;
   calendarSizes.push(size);
  }
 }
 // Use one stable pagination capacity if more than one Calendar is shown.
 // A smaller card cannot cause a competing resize/re-render loop.
 if(calendarSizes.length){const size=Math.min(...calendarSizes);if(size!==calendarPageSize){calendarPageSize=size;calendarPage=0;calendarPageLast=Date.now();replaceWidgetOnly('Calendar',false)}}
 if(forecastObserver){
  for(const target of forecastObserved)if(!forecastTargets.includes(target))forecastObserver.unobserve(target);
  for(const target of forecastTargets)if(!forecastObserved.includes(target))forecastObserver.observe(target);
  forecastObserved=forecastTargets;
 }
}
if(document.fonts?.ready)document.fonts.ready.then(scheduleGridLayout);
function compactWeatherHTML(name){
 const c=weather.current||{},d=weather.daily||{};
 const number=(value,suffix='')=>value!=null&&Number.isFinite(Number(value))?Math.round(Number(value))+suffix:'—';
 const time=value=>displayClock.weatherTime(value,{hour:'numeric',minute:'2-digit'});
 const weekly=name==='7-Day Forecast'||(name==='Weather'&&(String(s.weatherRotateInterval)==='0'||weatherSlide===1));
 const alert=weather.alert&&weather.alert!=='No active NWS alerts'&&weather.alert!=='Weather alerts unavailable'?'<p class="tv-weather-alert" role="status">'+esc(weather.alert)+'</p>':'';
 if(weekly&&s.forecastLayout==='cards'){
  const today=/^\d{4}-\d{2}-\d{2}/.test(c.time||'')?c.time.slice(0,10):localDayKey(dashboardNow());
  const days=(d.time||[]).slice(0,7).map((day,i)=>{
   const label=new Date(day+'T12:00:00').toLocaleDateString(undefined,{weekday:'short'});
   const code=d.weather_code?.[i],high=number(d.temperature_2m_max?.[i],'°'),low=number(d.temperature_2m_min?.[i],'°'),rain=number(d.precipitation_probability_max?.[i],'%');
   return '<div class="tv-forecast-card'+(day===today?' is-today':'')+'"'+(day===today?' aria-current="date"':'')+'>'+
    '<strong class="tv-forecast-day-label">'+esc(label)+'</strong>'+
    '<span class="tv-forecast-icon" role="img" aria-label="'+esc(code==null?'Conditions unavailable':weatherDescription(code))+'">'+(code==null?'—':ico(code))+'</span>'+
    '<strong class="tv-forecast-high" aria-label="High '+high+'">'+high+'</strong>'+
    '<span class="tv-forecast-low" aria-label="Low '+low+'">'+low+'</span>'+
    '<span class="tv-forecast-rain" aria-label="Rain chance '+rain+'">'+rain+'</span></div>';
  }).join('');
  return '<div class="tv-forecast-cards"><div class="tv-forecast-location">'+esc(s.place.name)+'</div>'+
   (days?'<div class="tv-forecast-grid">'+days+'</div>':'<p class="tv-forecast-unavailable">Forecast unavailable</p>')+alert+'</div>';
 }
 if(weekly)return '<div class="tv-weather-week"><div class="tv-weather-location">'+esc(s.place.name)+'</div>'+
 '<div class="tv-weather-week-head"><span>Day</span><span></span><span>High</span><span>Low</span><span>Rain</span></div>'+
 (d.time||[]).slice(0,7).map((day,i)=>'<div class="tv-weather-day"><strong>'+esc(new Date(day+'T12:00:00').toLocaleDateString(undefined,{weekday:'short'}))+'</strong><span>'+ (d.weather_code?.[i]!=null?ico(d.weather_code[i]):'—')+'</span><strong>'+number(d.temperature_2m_max?.[i],'°')+'</strong><span>'+number(d.temperature_2m_min?.[i],'°')+'</span><span>'+number(d.precipitation_probability_max?.[i],'%')+'</span></div>').join('')+'</div>'+alert;
 return '<div class="tv-weather-today"><div class="weather-current-summary"><div class="tv-weather-location">'+esc(s.place.name)+'</div><div class="big">'+(c.weather_code!=null?ico(c.weather_code):'')+' '+number(c.temperature_2m,'°'+s.unit)+'</div>'+
 '<p>Feels like '+number(c.apparent_temperature,'°')+' · Humidity '+number(c.relative_humidity_2m,'%')+'</p><p class="weather-description">'+esc(c.weather_code!=null?weatherDescription(c.weather_code):'Conditions unavailable')+'</p>'+
 '<p><strong>High '+number(d.temperature_2m_max?.[0],'°')+' / Low '+number(d.temperature_2m_min?.[0],'°')+'</strong></p></div>'+
 '<div class="weather-insights">'+[['☔','Rain chance',number(d.precipitation_probability_max?.[0],'%')],['🌅','Sunrise',time(d.sunrise?.[0])],['🌇','Sunset',time(d.sunset?.[0])]].map(([icon,label,value])=>'<div><span>'+icon+'</span><small>'+label+'</small><strong>'+esc(value)+'</strong></div>').join('')+'</div></div>'+alert;
}

function clockInfoHTML(){
 const today=localDayKey(dashboardNow()),now=dashboardEpoch();
 const dayLabel=day=>day===today?'Today':shortDayLabel(day);
 const boxes=[s.clockInfoLeft,s.clockInfoRight].filter(k=>['event','voyage','occasion'].includes(k));
 return [...new Set(boxes)].map(k=>{
  let label,title,detail='';
  if(k==='event'){
   label='NEXT EVENT';
   const events=upcomingCalendarEvents().filter(e=>isDisplayAllDay(e)||new Date(e.date).getTime()>now);
   const event=events.find(e=>!isDisplayAllDay(e)&&eventDayKey(e)===today)||events[0];
   title=event?.title||'No upcoming events';
   if(event)detail=dayLabel(eventDayKey(event))+' · '+(isDisplayAllDay(event)?'All day':displayFormat(new Date(event.date),{hour:'numeric',minute:'2-digit'}));
  }else if(k==='voyage'){
   label='NEXT VOYAGE';
   const dateOf=v=>/^\d{4}-\d{2}-\d{2}$/.test(v.startDate)?v.startDate:localDayKey(new Date(v.startDate));
   const voyage=displayVoyages().filter(v=>v.name&&v.startDate&&Number.isFinite(new Date(v.startDate).getTime())&&dateOf(v)>=today).sort((a,b)=>dateOf(a).localeCompare(dateOf(b)))[0];
   title=voyage?(Math.round((new Date(dateOf(voyage)+'T12:00:00Z')-new Date(today+'T12:00:00Z'))/86400000)||'Departure')+(dateOf(voyage)===today?' day':' days away'):'No voyage planned';
   if(voyage)detail=voyage.name;
  }else{
   label='NEXT BIRTHDAY / HOLIDAY';const occasion=upcomingOccasions()[0];
   title=occasion?.title||'No upcoming occasions';if(occasion)detail=dayLabel(occasion.date);
  }
  return '<div class="clock-info-box"><small>'+label+'</small><strong'+(homeOSPrefs.enabled?'':' title="'+esc(title)+'"')+'>'+esc(title)+'</strong><span'+(homeOSPrefs.enabled?'':' title="'+esc(detail)+'"')+'>'+esc(detail)+'</span></div>';
 }).join('');
}
function clockCardHTML(){const info=clockInfoHTML();return '<div class="clock-card-face'+(info?' has-info':'')+'"><div class="clock-main"><div class="big" id="time"></div><p id="date" class="muted"></p></div><div id="clockInfo" class="clock-info-grid"'+(info?'':' hidden')+'>'+info+'</div>'+(!handsFreeDisplay()?'<p class="optional-nav clock-mode-link"><a href="clock.html">Clock mode</a></p>':'')+'</div>'}
function updateClockInfo(){const box=$('clockInfo');if(!box)return;const html=clockInfoHTML();if(box.innerHTML!==html){box.innerHTML=html;scheduleGridLayout()}box.hidden=!html;box.parentElement.classList.toggle('has-info',Boolean(html))}
function widget(n){
if(n==='Clock')return clockCardHTML();
if(n==='Weather'||weatherChoices.includes(n))return weather?(browserFourCardActive()||weatherChoices.includes(n)?compactWeatherHTML(n):weatherHTML()):'<p>Weather loading or unavailable</p><p class="optional-nav"><a href="weather.html">Full forecast and radar</a></p>';
if(n==='Mini Calendar')return miniCalendarHTML();
if(n==='Calendar'){
 if(browserFourCardActive())return pagedCalendarHTML();
 const today=localDayKey(dashboardNow());
 const tomorrow=displayClock.shiftDay(today,1);
 const events=upcomingCalendarEvents();
 const sections=[{key:today,label:'Today',items:events.filter(e=>eventDayKey(e)===today).slice(0,5)},
  {key:tomorrow,label:'Tomorrow',items:events.filter(e=>eventDayKey(e)===tomorrow).slice(0,5)},
  {key:'upcoming',label:'Upcoming',items:events.filter(e=>eventDayKey(e)>tomorrow).slice(0,5)}];
 const now=dashboardEpoch();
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
   const time=isDisplayAllDay(e)?'All day':displayFormat(new Date(e.date),{hour:'numeric',minute:'2-digit'});
   return '<div class="calendar-event"><span class="calendar-event-time">'+esc(dateLabel+time)+'</span><span class="calendar-event-title">'+esc(e.title)+'</span></div>';
  }).join('');
  result+='</div>';
 }
 return result;
}
if(n==='Now Playing'){const m=remote.music;return m?.title?'<h3>'+esc(m.title)+'</h3><p>'+esc(m.artist)+'</p><small>'+esc(m.device||'')+' · '+esc(m.state||'')+'</small>':'<p>♫ No playback source connected.</p><p class="status">Apple Music / Apple TV require a compatible private connector.</p>'}
if(n==='MyVoyageBoard'){
 const voyages=displayVoyages(),v=voyages[browserFourCardActive()?voyageIndex(voyages):0]||{};
 if(browserFourCardActive()&&v.name)return compactVoyageHTML(v);
 return v.name?(s.voyageShowPhoto!==false?shipPhotoHTML(v.ship):'')+'<h3>'+esc(v.name)+'</h3><p class="accent">'+esc(v.ship)+'</p><small>'+esc(v.port)+'</small>'+voyageDateHTML(v)+'<small>'+esc(voyageFeedLabel())+'</small><p class="optional-nav"><a href="https://myvoyageboard.com" target="_blank" rel="noopener">Open MyVoyageBoard</a></p>':emptyVoyageHTML();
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
 if(!photoConfigured())return '<div class="photo-empty"><span>▧</span><p>Choose a photo album</p><small>Dashboard Builder → Photos</small></div>';
 if(photoData?.photos?.length)return '<div class="photo-stage"><img id="photoSlide" alt="Shared album photo" loading="lazy"><div class="photo-shade"><span id="photoCaption"></span><small id="photoProgress"></small></div></div><p class="status">'+esc(photoData.name||'Shared Album')+'</p>';
 return '<div class="photo-empty"><span>▧</span><p>'+esc(photoError||'Loading photos…')+'</p></div>';
}
if(n==='Birthdays & Holidays')return birthdayHolidaysHTML();
if(n==='Stocks'){
 const quotes=marketData?.quotes||[];
 if(!quotes.length)return '<p class="status">'+esc(marketError||'Loading market quotes…')+'</p><p class="status">Choose up to eight ticker symbols in Settings → Stocks.</p>';
 const count=Math.max(1,Math.min(2,Number(s.stockDisplayCount)||2));
 const visible=Array.from({length:Math.min(count,quotes.length)},(_,i)=>quotes[(stockSlideIndex+i)%quotes.length]);
 const footer=quotes.length>count?'<div class="stock-rotation"><span>Showing '+(stockSlideIndex%quotes.length+1)+'–'+((stockSlideIndex+visible.length-1)%quotes.length+1)+' of '+quotes.length+'</span><div class="stock-rotation-actions"><button type="button" data-stock-step="-1" title="Previous stocks" aria-label="Previous stocks">‹</button><button type="button" data-stock-step="1" title="Next stocks" aria-label="Next stocks">›</button></div></div>':'';
 return '<div class="stock-list">'+visible.map(q=>{
  if(q.price==null)return '<div class="stock-entry"><div class="stock-line"><div class="stock-identity">'+stockLogoHTML(q)+'<strong>'+esc(q.symbol)+'</strong></div><span class="status">'+esc(q.error||'Unavailable')+'</span></div></div>';
  const delta=q.previous?100*(q.price-q.previous)/q.previous:null,trend=delta===null?'neutral':delta>=0?'up':'down';
  const digits=q.price>=100?2:3,state=String(q.state||'UNKNOWN').toUpperCase();
  const marketLabel=state==='REGULAR'?'Market open':state==='PRE'?'Pre-market':state==='POST'?'After hours':state==='CLOSED'?'Market closed':q.marketTime?'Last quote':'Status unavailable';
  const opening=Number(q.openPrice);
  const hasOpening=q.openPrice!=null&&Number.isFinite(opening)&&opening>0;
  const changeFromOpen=hasOpening?(q.price-opening)/opening*100:null;
  const formatPrice=v=>(q.currency==='USD'?'$':'')+Number(v).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:digits});
  const opened=hasOpening?'<div class="stock-open-row"><span>Session open <strong>'+esc(formatPrice(opening))+'</strong></span><span class="stock-'+(changeFromOpen>=0?'up':'down')+'">'+(changeFromOpen>=0?'+':'')+changeFromOpen.toFixed(2)+'% from open</span></div>':'<div class="stock-open-row"><span>Session opening price unavailable</span></div>';
  return '<div class="stock-entry"><div class="stock-line"><div class="stock-identity">'+stockLogoHTML(q)+'<div><strong>'+esc(q.symbol)+'</strong>'+(s.stockTickerNames!==false&&q.name&&q.name!==q.symbol?'<small>'+esc(q.name)+'</small>':'')+'</div></div><div class="stock-price"><strong>'+esc(formatPrice(q.price))+'</strong><small class="stock-'+trend+'">'+(delta===null?'—':(delta>=0?'+':'')+delta.toFixed(2)+'% vs previous close')+'</small></div></div>'+opened+
  '<div class="stock-market-row"><small class="market-status'+(state==='REGULAR'?' market-open':'')+'">'+esc(marketLabel)+'</small><small>'+esc(q.stale?'Saved quote':q.chartDay?'Session '+q.chartDay:'Quote may be delayed')+'</small></div>'+
  (s.showStockCharts!==false?stockSparkline(q.chart,trend,q.symbol,q.chartDay):'')+'</div>';
 }).join('')+'</div>'+footer+'<p class="status stock-disclaimer">'+esc(marketError||'Prices may be delayed · Not for trading decisions')+'</p>';
}
if(n==='Sports'){
 if(s.sportsDisplayMode==='scoreboard')return favoriteScoreboardHTML();
 const enabled=sportsEnabledLeagues();
 if(!enabled.length)return '<p class="status">No active selected sports at this time.</p>';
 const league=(s.sportsDisplayMode==='single'&&allFavoriteGames()[0]?.league)|| (enabled.includes(sportsLeague)?sportsLeague:enabled[0]);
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
  const holder=league==='nfl'?nflScorePossession(g,nflLiveDetail):'';
  const period=Number(g.status.period)||0;
  const periodText=league==='nfl'?(period>4?'OT':period>0?'Q'+period:'Game in progress'):(period>0?'Inning '+period:'Game in progress');
  const clock=league==='nfl'&&g.status.clock?' · '+g.status.clock:'';
  const displayDate=scheduled?displayFormat(new Date(g.date),{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):(live?(g.status.detail||periodText+clock):g.status.detail||'Game finished');
  out+='<div class="nfl-game '+(live?'nfl-game-live':final?'nfl-game-final':'nfl-game-next')+'">'+
   '<div class="nfl-game-top"><strong class="'+(live?'nfl-live-label':'')+'">'+(live?'● LIVE':final?'FINAL':'NEXT GAME')+'</strong><small>'+esc(displayDate)+'</small></div>'+
   (scheduled?'<div class="nfl-kickoff" data-kickoff="'+esc(g.date)+'" data-sport="'+esc(league)+'" aria-live="off"></div>':'')+
   '<div class="nfl-score"><span>'+esc(away?.abbr||'AWAY')+'</span>'+nflCompactScore(away,g,d,league,holder)+'<span>@</span>'+nflCompactScore(home,g,d,league,holder)+'<span>'+esc(home?.abbr||'HOME')+'</span></div>'+
   (live?(league==='nfl'?nflLiveHTML():mlbLiveHTML())+'<p class="nfl-live">Live score · updates approximately every minute</p>':final?'<p class="nfl-final-note">Final result</p>':'')+'</div>';
 }else out+='<p class="status">'+(league==='mlb'?'No scheduled MLB game available. The season may be over; upcoming fixtures appear when the provider publishes them.':'No upcoming NFL game available from the current feed.')+'</p>';
 const actualError=error&&!/Browser fallback/.test(error);
 return out+(actualError?'<p class="status nfl-warning">'+esc(error)+'</p>':'')+
 sportsRelayStatusHTML(league)+
 '<p class="status nfl-update-time" data-nfl-updated="'+Number(updated||d.updatedAt||0)+'">Scores may be delayed</p>';
}
return ''
}


function localDayKey(d){
 return displayClock.dayKey(d);
}
function isDisplayAllDay(e){
 if(e.allDay||/^\d{4}-\d{2}-\d{2}$/.test(String(e.date)))return true;
 // The calendar source can supply midnight for a voyage itinerary day
 // rather than a deliberate appointment time. This is user-configurable.
 if(s.midnightAsAllDay===false)return false;
 if(!['icloud','google','outlook','microsoft'].includes(String(e.source||'').toLowerCase()))return false;
 const d=new Date(e.date);
 const p=displayClock.parts(d);return Number.isFinite(d.getTime())&&p.hour===0&&p.minute===0&&p.second===0;
}
function eventDayKey(e){
 if(e.allDay&&/^\d{4}-\d{2}-\d{2}$/.test(String(e.day||'')))return e.day;
 if(/^\d{4}-\d{2}-\d{2}$/.test(String(e.date)))return e.date;
 const d=new Date(e.date);return Number.isNaN(d.getTime())?'':localDayKey(d);
}
function shortDayLabel(key){
 const d=new Date(key+'T12:00:00Z');
 return Number.isNaN(d.getTime())?key:displayClock.format(d,{weekday:'short',month:'short',day:'numeric'},undefined,'UTC');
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
 const now=dashboardEpoch(),today=localDayKey(dashboardNow());
 return [...(Array.isArray(s.events)?s.events:[]),...(Array.isArray(remote.events)?remote.events:[]),...calendarEvents,...householdOccasions.filter(e=>e.calendar).map(e=>({title:e.title,date:e.date,day:e.date,allDay:true,source:'special-dates'}))]
 .filter(e=>e?.date&&e.title&&!Number.isNaN(new Date(e.date).getTime())&&eventDayKey(e)>=today&&(isDisplayAllDay(e)||new Date(e.date).getTime()>=now-60*60*1000))
 .sort((a,b)=>eventDayKey(a).localeCompare(eventDayKey(b))||Number(isDisplayAllDay(b))-Number(isDisplayAllDay(a))||new Date(a.date)-new Date(b.date));
}
function observedHoliday(date){
 const d=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()));
 const day=d.getUTCDay();
 if(day===6)d.setUTCDate(d.getUTCDate()-1);
 else if(day===0)d.setUTCDate(d.getUTCDate()+1);
 return d;
}
function nthWeekday(year,month,weekday,n){
 const d=new Date(Date.UTC(year,month,1));
 return new Date(Date.UTC(year,month,1+(7+weekday-d.getUTCDay())%7+7*(n-1)));
}
function lastWeekday(year,month,weekday){
 const d=new Date(Date.UTC(year,month+1,0));
 return new Date(Date.UTC(year,month,d.getUTCDate()-(7+d.getUTCDay()-weekday)%7));
}
function federalHolidays(year){
 const records=[
 ['New Year’s Day',observedHoliday(new Date(Date.UTC(year,0,1)))],
 ['Martin Luther King Jr. Day',nthWeekday(year,0,1,3)],
 ['Washington’s Birthday',nthWeekday(year,1,1,3)],
 ['Memorial Day',lastWeekday(year,4,1)],
 ['Juneteenth',observedHoliday(new Date(Date.UTC(year,5,19)))],
 ['Independence Day',observedHoliday(new Date(Date.UTC(year,6,4)))],
 ['Labor Day',nthWeekday(year,8,1,1)],
 ['Columbus Day',nthWeekday(year,9,1,2)],
 ['Veterans Day',observedHoliday(new Date(Date.UTC(year,10,11)))],
 ['Thanksgiving',nthWeekday(year,10,4,4)],
 ['Christmas Day',observedHoliday(new Date(Date.UTC(year,11,25)))]
 ];
 return records.map(([title,date])=>({title,date:date.toISOString().slice(0,10),type:'holiday'}));
}
// Calendar grids use date-only keys for civil days (including all-day events),
// not UTC midnight timestamps. Timed events use the display's configured zone.
function calendarDate(key){return new Date(key+'T12:00:00Z')}
function calendarMonthOffset(day,offset){
 const d=calendarDate(day);return new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+offset,1,12)).toISOString().slice(0,10);
}
function calendarGridDays(day,view){
 const first=view==='month'?day.slice(0,7)+'-01':day;
 const start=displayClock.shiftDay(first,-((calendarDate(first).getUTCDay()+(s.calendarWeekStart==='monday'?6:0))%7));
 const count=view==='month'?42:7;
 return Array.from({length:count},(_,i)=>displayClock.shiftDay(start,i));
}
function calendarGridScope(){return JSON.stringify([syncAccountId,syncRole,pairedDeviceToken,syncKey,isProfilePreview,profilePreviewReady])}
function calendarGridRecord(month){
 const scope=calendarGridScope();
 if(scope!==gridCalendarScope){gridCalendarScope=scope;gridCalendarCache.clear();for(const pending of gridCalendarPending.values())pending.abort();gridCalendarPending.clear()}
 return gridCalendarCache.get(month);
}
function fetchCalendarGrid(month){
 const existing=calendarGridRecord(month);
 if(existing&&Date.now()-existing.checked<120000||gridCalendarPending.has(month))return;
 if(!(syncIdentityKnown&&syncRole!=='none'||isProfilePreview&&profilePreviewReady))return;
 const scope=gridCalendarScope;
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),45000);
 gridCalendarPending.set(month,controller);
 syncRequest('calendar-grid?month='+encodeURIComponent(month),{signal:controller.signal}).then(data=>{
  if(scope!==calendarGridScope()||gridCalendarPending.get(month)!==controller)return;
  if(data.month!==month||!Array.isArray(data.events))throw Error('Invalid calendar response');
  gridCalendarCache.delete(month);gridCalendarCache.set(month,{events:data.events,stale:data.stale===true,checked:Date.now()});
  while(gridCalendarCache.size>4)gridCalendarCache.delete(gridCalendarCache.keys().next().value);
 }).catch(error=>{
  if(scope!==calendarGridScope()||gridCalendarPending.get(month)!==controller)return;
  gridCalendarCache.set(month,{events:error.status===401||error.status===409?[]:existing?.events||[],stale:true,checked:Date.now()});
  while(gridCalendarCache.size>4)gridCalendarCache.delete(gridCalendarCache.keys().next().value);
 }).finally(()=>{
  clearTimeout(timeout);if(gridCalendarPending.get(month)===controller)gridCalendarPending.delete(month);
  if(scope===calendarGridScope()){replaceWidgetOnly('Mini Calendar',false);renderCalendarView()}
 });
}
function gridCalendarEvents(month,days){
 const record=calendarGridRecord(month);
 const holidays=s.showUSHolidays===false?[]:[...new Set(days.map(d=>Number(d.slice(0,4))))].flatMap(y=>federalHolidays(y)).map(e=>({...e,day:e.date,allDay:true,source:'holiday'}));
 const special=householdOccasions.filter(e=>e.calendar).map(e=>({...e,day:e.date,allDay:true,source:'special-dates'}));
 const manual=[...(Array.isArray(s.events)?s.events:[]),...(Array.isArray(remote.events)?remote.events:[])];
 // Until a month response arrives, existing agenda events provide a useful
 // preview, explicitly labelled as incomplete. Never use family feed data.
 const connected=record?record.events:(syncRole!=='none'||isProfilePreview&&profilePreviewReady)?calendarEvents:[];
 const seen=new Set(),out=new Map(days.map(d=>[d,[]]));
 for(const e of [...manual,...connected,...special,...holidays]){
  if(!e?.title||!e.date||!Number.isFinite(Date.parse(e.date)))continue;
  const from=eventDayKey(e);if(!from)continue;
  const allDay=isDisplayAllDay(e);
  let through=from;
  if(allDay&&/^\d{4}-\d{2}-\d{2}$/.test(e.endDay||''))through=displayClock.shiftDay(e.endDay,-1);
  else if(e.end&&Number.isFinite(Date.parse(e.end))&&Date.parse(e.end)>Date.parse(e.date))through=localDayKey(new Date(Date.parse(e.end)-1));
  if(through<from)through=from;
  for(const day of days){
   if(day<from||day>through)continue;
   const key=JSON.stringify([day,e.title,allDay?'all-day':e.date,e.calendar||'',e.source||'']);
   if(seen.has(key))continue;seen.add(key);
   out.get(day).push({...e,allDay,continuation:day!==from});
  }
 }
 for(const events of out.values())events.sort((a,b)=>Number(b.allDay)-Number(a.allDay)||Date.parse(a.date)-Date.parse(b.date));
 return {out,note:record?(record.stale?'Some calendar events may be unavailable':''):syncIdentityKnown&&syncRole==='none'?'Sign in or pair to load connected events':'Loading connected events…'};
}
function gridEventColor(e){
 if(s.calendarEventColors===false)return '#7dd3fc';
 if(e.source==='holiday')return '#6ee7a0';
 if(e.source==='special-dates'||/birthday|anniversary/i.test(e.title))return '#f9a8d4';
 const colors=['#7dd3fc','#c4b5fd','#fcd34d','#5eead4','#fda4af','#93c5fd'];
 let hash=0;for(const c of String(e.calendar||e.source||'personal'))hash=(hash*31+c.charCodeAt(0))>>>0;
 return colors[hash%colors.length];
}
function gridEventTime(e){return e.allDay?'All day':e.continuation?'Continues':displayFormat(new Date(e.date),{hour:'numeric',minute:'2-digit'});}
function calendarGridHTML(day,view,mini=false){
 const today=localDayKey(dashboardNow()),month=day.slice(0,7);
 const days=view==='agenda'?Array.from({length:7},(_,i)=>displayClock.shiftDay(day,i)):calendarGridDays(day,view);
 const {out,note}=gridCalendarEvents(month,days);
 const heading=view==='month'?displayClock.format(calendarDate(day),{month:'long',year:'numeric'},undefined,'UTC'):shortDayLabel(days[0])+' – '+shortDayLabel(days[days.length-1]);
 const noteHTML=note?'<div class="calendar-grid-note" role="status">'+esc(note)+'</div>':'';
 if(view==='agenda'){
  const rows=days.flatMap(d=>out.get(d).map(e=>({d,e})));
  return '<div class="calendar-grid-face calendar-agenda-face"><strong class="calendar-grid-heading">'+esc(heading)+'</strong><div class="calendar-grid-agenda">'+(rows.length?rows.slice(0,mini?5:100).map(({d,e})=>'<div class="calendar-grid-agenda-row"><span>'+esc(shortDayLabel(d))+'<small>'+esc(gridEventTime(e))+'</small></span><span style="border-left-color:'+gridEventColor(e)+'">'+esc(e.title)+'</span></div>').join(''):'<p>No events in this week'+(note?' received yet':'')+'</p>')+(rows.length>(mini?5:100)?'<small>+'+(rows.length-(mini?5:100))+' more events</small>':'')+'</div>'+noteHTML+'</div>';
 }
 const weekdays=days.slice(0,7).map(d=>'<span>'+esc(displayClock.format(calendarDate(d),{weekday:'short'},undefined,'UTC'))+'</span>').join('');
 return '<div class="calendar-grid-face'+(mini?' mini':'')+'"><strong class="calendar-grid-heading">'+esc(heading)+'</strong><div class="calendar-weekdays">'+weekdays+'</div><div class="calendar-date-grid '+view+'" style="--calendar-rows:'+(days.length/7)+'">'+days.map(d=>{
  const events=out.get(d),classes='calendar-date-cell'+(d===today?' current':'')+(view==='month'&&d.slice(0,7)!==month?' outside':'');
  const labels=events.map(e=>e.title).join(', '),label=shortDayLabel(d)+(labels?' · '+labels:'');
  const dots=[...new Set(events.map(gridEventColor))].slice(0,4).map(c=>'<i style="background:'+c+'"></i>').join('');
  const titles=events.slice(0,view==='week'?7:2).map(e=>'<span class="calendar-event-chip" style="border-left-color:'+gridEventColor(e)+'">'+esc((view==='week'?gridEventTime(e)+' · ':'')+e.title)+'</span>').join('');
  const remaining=events.length-(view==='week'?7:2);
  return mini?'<span class="'+classes+'" aria-label="'+esc(label)+'"><b>'+Number(d.slice(8))+'</b><span class="calendar-dots">'+dots+'</span></span>':'<button type="button" class="'+classes+'" data-calendar-day="'+d+'" aria-label="'+esc(label)+'"><b>'+Number(d.slice(8))+'</b><span class="calendar-cell-events">'+titles+(remaining>0?'<small>+'+remaining+' more</small>':'')+'</span></button>';
 }).join('')+'</div>'+noteHTML+'</div>';
}
function miniCalendarHTML(){
 const today=localDayKey(dashboardNow()),view=['week','agenda'].includes(s.miniCalendarView)?s.miniCalendarView:'month';
 return '<button type="button" class="mini-calendar-open" data-open-calendar aria-label="Open full-screen calendar">'+calendarGridHTML(today,view,true)+'</button>';
}
function setCalendarControls(controls){
 const next={mode:['calendar','rotate','hybrid'].includes(controls.calendarDisplayMode)?controls.calendarDisplayMode:'dashboard',view:['week','agenda'].includes(controls.calendarView)?controls.calendarView:'month',seconds:[30,60,120,300].includes(controls.calendarRotateSeconds)?controls.calendarRotateSeconds:120,quick:controls.calendarQuickAccess!==false};
 if(JSON.stringify(next)!==JSON.stringify(calendarControl)){
  calendarControl=next;calendarView=next.view;calendarAnchor='';calendarOverride=null;calendarRotated=false;calendarElapsed=0;calendarViewSignature='';
  if(dedicatedDisplay){s.cachedCalendarControls=next;cacheDashboardLocally()}
 }
}
function calendarOpen(day){
 calendarAnchor=day||localDayKey(dashboardNow());calendarView=calendarControl.view;calendarOverride=true;calendarRotated=true;calendarElapsed=0;calendarModeTick();
 if(!$('calendarOverlay').hidden)$('calendarClose').focus();
}
function calendarClose(){
 calendarOverride=false;calendarElapsed=0;calendarRotated=false;calendarModeTick();
 if(!$('calendarButton').hidden)$('calendarButton').focus();
}
function calendarViewMove(direction){
 const today=localDayKey(dashboardNow()),anchor=calendarAnchor||today;
 const next=calendarView==='month'?calendarMonthOffset(anchor,direction):displayClock.shiftDay(anchor,direction*7);
 const offset=(Number(next.slice(0,4))-Number(today.slice(0,4)))*12+Number(next.slice(5,7))-Number(today.slice(5,7));
 if(Math.abs(offset)>12)return;
 calendarAnchor=next;calendarViewSignature='';renderCalendarView();fetchCalendarGrid(next.slice(0,7));
}
function renderCalendarView(){
 const overlay=$('calendarOverlay');if(!overlay||overlay.hidden)return;
 const today=localDayKey(dashboardNow()),day=calendarAnchor||today,month=day.slice(0,7);
 const p=activeAppearance||effectiveAppearance();
 overlay.style.setProperty('--calendar-bg',p.backgroundColor);overlay.style.setProperty('--calendar-fg',p.textColor);overlay.style.setProperty('--calendar-accent',p.accentColor);
 overlay.classList.toggle('calendar-hybrid',calendarControl.mode==='hybrid');
 const html=calendarGridHTML(day,calendarView);
 if(html!==calendarViewSignature){$('calendarViewContent').innerHTML=html;calendarViewSignature=html}
 for(const button of overlay.querySelectorAll('[data-calendar-view]'))button.setAttribute('aria-pressed',String(button.dataset.calendarView===calendarView));
 $('calendarSidebarTime').textContent=displayFormat(dashboardNow(),{hour:'numeric',minute:'2-digit'});
 $('calendarSidebarDate').textContent=displayFormat(dashboardNow(),{weekday:'long',month:'long',day:'numeric'});
 $('calendarSidebarWeather').textContent=weather?.current?Math.round(weather.current.temperature_2m)+'°'+s.unit:'Weather unavailable';
 const sidebar=upcomingCalendarEvents().slice(0,4).map(e=>'<p><small>'+esc(shortDayLabel(eventDayKey(e))+' · '+(isDisplayAllDay(e)?'All day':gridEventTime(e)))+'</small>'+esc(e.title)+'</p>').join('')||'<p>No upcoming events</p>';
 if($('calendarSidebarAgenda').innerHTML!==sidebar)$('calendarSidebarAgenda').innerHTML=sidebar;
}
function calendarModeTick(){
 const overlay=$('calendarOverlay');if(!overlay)return;
 const now=Date.now(),dt=Math.min(1500,Math.max(0,now-calendarModeLast));calendarModeLast=now;
 const today=localDayKey(dashboardNow());
 $('calendarButton').hidden=!calendarControl.quick||isProfilePreview;
 // A paired display must finish identity/control restoration before accepting a manual view.
 $('calendarButton').disabled=dedicatedDisplay&&(!syncIdentityKnown||syncRole!=='display');
 const blocked=takeoverBlocked()||dashboardScreenSleeping()||Date.now()<nativeSettingsHoldUntil||['gameTakeover','plexOverlay','photoFrame','pairingRestoreNotice','dashboardStartupNotice'].some(id=>$(id)?.hidden===false);
 if(!blocked&&calendarControl.mode==='rotate'){
  calendarElapsed+=dt;
  if(calendarElapsed>=calendarControl.seconds*1000){calendarElapsed=0;calendarOverride=null;calendarRotated=!calendarRotated}
 }
 const wanted=calendarOverride!==null?calendarOverride:calendarControl.mode==='calendar'||calendarControl.mode==='hybrid'||calendarControl.mode==='rotate'&&calendarRotated;
 const show=!!wanted&&!blocked&&(!dedicatedDisplay||syncIdentityKnown&&syncRole==='display');
 if(show&&overlay.hidden)calendarViewSignature='';
 overlay.hidden=!show;
 const main=document.querySelector('main');if(main&&main.inert!==show)main.inert=show;
 if(show){renderCalendarView();fetchCalendarGrid((calendarAnchor||today).slice(0,7))}
 if($('grid')?.querySelector('[data-widget="Mini Calendar"]')){
  fetchCalendarGrid(today.slice(0,7));
  if(calendarMiniDay!==today){calendarMiniDay=today;replaceWidgetOnly('Mini Calendar',false)}
 }
}

function upcomingOccasions(){
 const today=localDayKey(dashboardNow());
 const cutoff=displayClock.shiftDay(today,65);
 const occasions=[...householdOccasions];
 if(s.showBirthdayEvents!==false){
  for(const e of upcomingCalendarEvents()){
   if(e.source==='special-dates'||!e.title||!(/birthday|anniversary/i.test(e.title+' '+String(e.calendar||''))))continue;
   const date=eventDayKey(e);
   if(date>=today&&date<=cutoff)occasions.push({title:e.title,date,type:/anniversary/i.test(e.title)?'anniversary':'birthday'});
  }
 }
 if(s.showUSHolidays!==false){
  const y=displayClock.parts(dashboardNow()).year;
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
 const today=localDayKey(dashboardNow()),selected=upcomingOccasions();
 if(!selected.length)return '<p>No upcoming birthdays or special dates.</p><p class="status">Manage dates in the Admin Portal.</p>';
 return selected.map(e=>{
  const days=Math.round((new Date(e.date+'T12:00:00Z')-new Date(today+'T12:00:00Z'))/86400000);
  const when=(days===0?'Today':days===1?'Tomorrow':shortDayLabel(e.date)+' · '+days+' days')+(e.detail?' · '+e.detail:'');
  return '<div class="occasion"><span class="occasion-symbol">'+(e.type==='birthday'?'🎂':e.type==='anniversary'?'💝':'🎉')+'</span><div><strong>'+esc(e.title)+'</strong><small>'+esc(when)+'</small></div></div>';
 }).join('')+'<p class="status">Next 65 days · '+(s.showUSHolidays!==false?'Special dates &amp; U.S. holidays':'Special dates &amp; calendar events')+'</p>';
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
 if(browserFourCardActive()){applySlotAppearance(card,Number(card.dataset.tvSlot)||0);applyBrowserCardHeader(card,name)}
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
async function nflBrowserFallback(chosen=String(s.nflTeam||'SEA').toUpperCase()){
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
   return {abbr:abbr||'',name:c.team?.displayName||'',score:Number.isFinite(number)?number:null,home:c.homeAway==='home',...DashboardLayout.brandMetadata(c.team),record:DashboardLayout.competitorRecord(c)};
  })||[];
  if(!sides.some(x=>x.abbr===team))return null;
  const rawState=event.status?.type?.state||event.competitions?.[0]?.status?.type?.state||'pre';
  const state=rawState==='in'?'live':rawState==='post'?'final':'scheduled';
  if(state==='scheduled')for(const side of sides)side.score=null;
  return {id:String(event.id||''),date:event.date,teams:sides,status:{
   state,detail:event.status?.type?.shortDetail||event.competitions?.[0]?.status?.type?.shortDetail||'',
   period:Number(event.status?.period||event.competitions?.[0]?.status?.period)||0,
   clock:String(event.status?.displayClock||event.competitions?.[0]?.status?.displayClock||'')
  },...(state==='live'?{timeouts:nflTimeoutSnapshot([event.competitions?.[0]?.situation],event.status?.period||event.competitions?.[0]?.status?.period,event.season?.type)}:{})};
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
function nflBrowserPossession(competition,currentDrive,coreSituation,summary){
 const competitors=competition.competitors||[];
 const resolve=raw=>{
  if(raw==null)return '';
  const values=typeof raw==='object'?[raw.abbreviation,raw.id,raw.team?.abbreviation,raw.team?.id,raw.$ref,raw.team?.$ref]:[raw];
  for(const value of values){
   if(typeof value!=='string'&&typeof value!=='number')continue;
   const text=String(value).trim(),ref=text.match(/\/teams\/(\d+)(?:[/?#]|$)/i);
   const key=(ref?ref[1]:text).toUpperCase();
   if(!key)continue;
   const match=competitors.find(c=>String(c.team?.abbreviation||'').toUpperCase()===key||
    String(c.team?.id||c.id||'')===key);
   if(match)return String(match.team?.abbreviation||'').toUpperCase();
  }
  return '';
 };
 const sources=[coreSituation,competition.situation,summary?.situation,summary?.header?.situation,
  summary?.boxscore?.situation,summary?.gameInfo?.situation];
 const declared=sources.flatMap(x=>[x?.possession,x?.possessionTeam,x?.possessionTeamId]).filter(x=>x!=null&&x!=='');
 for(const raw of declared){
  const team=resolve(raw);
  if(team)return {team,source:'event situation'};
 }
 // A current, unfinished drive is a useful fallback only when the event
 // has not explicitly supplied possession. Never borrow a previous drive
 // or infer possession from the side of the field.
 if(!declared.length&&currentDrive?.isComplete!==true&&
  (!currentDrive?.result||/^in progress$/i.test(String(currentDrive.result)))){
  const team=resolve(currentDrive?.team);
  if(team)return {team,source:'current drive'};
 }
 return {team:'',source:'unavailable'};
}
function nflReportedInt(value,min,max){
 if(typeof value!=='number'&&(typeof value!=='string'||!/^[-]?\d+$/.test(value.trim())))return null;
 const n=Number(value);return Number.isInteger(n)&&n>=min&&n<=max?n:null;
}
// Site scoreboard uses numeric homeTimeouts/awayTimeouts; Core may nest
// timeoutsRemainingCurrent. A missing/invalid count is not zero.
function nflTimeoutSnapshot(sources,period,seasonType){
 const p=nflReportedInt(period,1,20),season=nflReportedInt(seasonType,1,3);
 const limit=p===null?null:p<=4?3:season===2?2:season===3?3:null;
 const count=side=>{
  for(const source of sources){
   const raw=source?.[side+'Timeouts'];
   const value=nflReportedInt(raw&&typeof raw==='object'?raw.timeoutsRemainingCurrent:raw,0,limit??3);
   if(value!==null)return value;
  }
  return null;
 };
 return {away:count('away'),home:count('home'),limit};
}
function nflDriveNumbers(d){
 const desc=String(d?.description||d?.summary||'');
 const totals=desc.match(/\b(\d+)\s+plays?\s*,\s*(-?\d+)\s+yards?\b/i);
 return {
  plays:nflReportedInt(d?.offensivePlays??d?.playCount??(Array.isArray(d?.plays)?null:d?.plays),0,200)??nflReportedInt(totals?.[1],0,200)??(Array.isArray(d?.plays)?nflReportedInt(d.plays.length,0,200):null),
  yards:nflReportedInt(d?.yards,-100,100)??nflReportedInt(totals?.[2],-100,100)
 };
}
function nflCurrentDrive(competition,drive,possession){
 if(!possession||!drive||nflBrowserPossession({competitors:competition.competitors},drive,null,null).team!==possession)return null;
 return {team:possession,description:String(drive.description||drive.summary||'').slice(0,120),...nflDriveNumbers(drive),result:String(drive.result||'').slice(0,80)};
}
function nflStatusLabel(status){
 const name=String(status?.type?.name||status?.type?.description||'').toUpperCase();
 return /HALFTIME/.test(name)?'Halftime':/END_PERIOD|END_QUARTER/.test(name)?'End of Q'+String(Number(status?.period)||'?'):/OVERTIME/.test(name)?'Overtime':/FINAL/.test(name)?'Final':String(status?.type?.detail||status?.type?.shortDetail||'').slice(0,90);
}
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
   const offense=nflBrowserPossession(c,body?.drives?.current,core,body);
   const possession=offense.team;
   const distanceMatch=downDistance.match(/\b(?:1st|2nd|3rd|4th)\s*&\s*(\d{1,2})\b/);
   const target=yards!==null&&[away,home].includes(possession)&&distanceMatch?
    yards+(possession===away?1:-1)*Number(distanceMatch[1]):null;
   d={eventId:id,live:status?.type?.state==='in',period:status.period||0,clock:status.displayClock||'',
      possession, possessionSource:offense.source,
      drive:nflCurrentDrive(c,body?.drives?.current,possession),statusLabel:nflStatusLabel(status),
      playClock:nflReportedInt(core?.playClock??c.situation?.playClock,0,40),
      timeouts:nflTimeoutSnapshot([core,c.situation,body.situation,body.header?.situation],status.period,body.header?.season?.type),
      downDistance,fieldPosition:spot,lastPlay:last.text||'',updatedAt:Date.now(),
      field:yards===null?null:{away,home,yards,spot,possession,
       firstDownYards:target!==null&&target>0&&target<100?target:null,source:'browser fallback'}};
  }
  if(String(nflData?.game?.id||'')!==id)return;
  nflLiveDetail=d?.live&&(!d.eventId||String(d.eventId)===id)?{...d,eventId:id}:null;
  replaceWidgetOnly('Sports',false);
  refreshGameTakeover();publishSportsRelay('nfl',true);
 }catch(error){if(nflLiveDetail&&String(nflData?.game?.id||'')===id){nflLiveDetail.stale=true;replaceWidgetOnly('Sports',false);refreshGameTakeover()}}
 finally{nflLiveBusy=false}
}
// Field orientation is always away end zone (left) to home (right).
// Only draw a ball or first-down marker when server-supplied positions validate.
function nflFieldHTML(watermark,enhanced=false){
 const game=nflData?.game;
 const d=enhanced&&nflLiveDetail?.eventId&&String(nflLiveDetail.eventId)!==String(game?.id)?null:nflLiveDetail,f=d?.field;
 const comp=nflData?.game?.teams||[];
 const away=f?.away||comp.find(t=>!t.home)?.abbr||'AWAY';
 const home=f?.home||comp.find(t=>t.home)?.abbr||'HOME';
 const cleanTeam=v=>String(v||'').toUpperCase().slice(0,4);
 const validField=f&&f.away===away&&f.home===home&&
  nflReportedInt(f.yards,0,100)!==null;
 const yards=validField?Number(f.yards):null;
 const first=validField&&f.firstDownYards!=null&&Number.isFinite(Number(f.firstDownYards))?
  Number(f.firstDownYards):null;
 const line=first!==null&&first>0&&first<100?
  '<span class="nfl-field-firstdown" style="left:'+first+'%" aria-hidden="true"></span>':'';
 const ball=yards!==null?
  '<span class="nfl-field-ball" style="left:'+yards+'%" aria-hidden="true">🏈</span>':'';
 const advance=enhanced?nflFieldAdvance(game,d):null;
 const zone=advance?.redZone?'<span class="nfl-red-zone nfl-red-zone-'+advance.direction+'" aria-hidden="true"></span>':'';
 const arrow=advance?'<span class="nfl-field-arrow" data-direction="'+advance.direction+'" style="left:'+Math.max(10,Math.min(90,yards))+'%" aria-hidden="true"></span>':'';
 const spot=validField?'Ball at '+String(f.spot||'').toUpperCase():'Ball spot awaiting live data';
 return '<div class="nfl-field-widget" role="img" aria-label="'+esc('Football field: '+cleanTeam(away)+' left end zone, '+cleanTeam(home)+' right end zone. '+spot+(first!==null?', first down line marked':'')+(advance?', '+advance.team+' offense moving '+advance.direction+(advance.redZone?', red zone':''):''))+'">'+
  '<div class="nfl-field-layout">'+
  '<div class="nfl-field-endzone nfl-field-away"><strong>'+esc(cleanTeam(away))+'</strong></div>'+
  '<div class="nfl-field-play">'+(watermark?'<img class="game-field-watermark" src="'+esc(watermark)+'" alt="">':'')+
  '<div class="nfl-field-yards" aria-hidden="true"><span>10</span><span>20</span><span>30</span><span>40</span><span>50</span><span>40</span><span>30</span><span>20</span><span>10</span></div>'+
  zone+line+(yards!==null?'<span class="nfl-field-scrimmage" style="left:'+yards+'%" aria-hidden="true"></span>':'')+ball+arrow+
  '</div><div class="nfl-field-endzone nfl-field-home"><strong>'+esc(cleanTeam(home))+'</strong></div>'+
  '</div><div class="nfl-field-caption"><span>'+esc(spot)+'</span>'+
  (first!==null?'<span>Yellow line: first down</span>':'<span>Updated with ESPN live plays</span>')+'</div></div>';
}
// The display always uses the away-to-home field orientation, not a real stadium direction.
function nflFieldAdvance(game,d){
 const team=nflScorePossession(game,d),f=d?.field;
 const away=String(game?.teams?.find(t=>!t.home)?.abbr||'').toUpperCase();
 const home=String(game?.teams?.find(t=>t.home)?.abbr||'').toUpperCase();
 if(!team||!f||!away||!home||f.away!==away||f.home!==home||(f.possession&&f.possession!==team))return null;
 const yards=nflReportedInt(f.yards,0,100);
 if(yards===null)return null;
 const direction=team===away?'right':'left';
 const redZone=direction==='right'?yards>=80&&yards<100:yards>0&&yards<=20;
 return {team,direction,redZone};
}
function nflGameDayHTML(game,watermark){
 const d=nflLiveDetail?.live&&String(nflLiveDetail.eventId||'')===String(game.id)?nflLiveDetail:null;
 const age=Date.now()-Number(d?.updatedAt);
 const fresh=!!d&&!d.stale&&Number.isFinite(age)&&age>=-5000&&age<=45000;
 const holder=nflScorePossession(game,d),advance=nflFieldAdvance(game,d);
 const status=String((fresh?d?.statusLabel:'')||game.status?.detail||'');
 const period=nflReportedInt((fresh?d?.period:null)||game.status?.period||d?.period,1,20);
 const phase=/halftime/i.test(status)?'Halftime':/end of (?:q|quarter|period)/i.test(status)?status:/overtime/i.test(status)||period>4?'Overtime':period?'Q'+period:'In progress';
 const reportedClock=(v)=>String(v||'').match(/^\d{1,2}:[0-5]\d(?=\s|$)/)?.[0]||'';
 const clock=reportedClock(fresh?d?.clock:'')||reportedClock(game.status?.clock)||reportedClock(game.status?.detail)||reportedClock(d?.clock)||'—';
 const playClock=fresh?nflReportedInt(d?.playClock,0,40):null;
 const drive=holder&&d?.drive&&String(d.drive.team||'').toUpperCase()===holder&&!d.drive.isComplete&&(!d.drive.result||/^in progress$/i.test(String(d.drive.result)))?nflDriveNumbers(d.drive):null;
 const totals=drive?[drive.plays!==null?drive.plays+(drive.plays===1?' play':' plays'):'',drive.yards!==null?drive.yards+' yds':''].filter(Boolean).join(' · '):'';
 const metric=(label,value,note,extra='')=>'<section class="nfl-metric '+extra+'"><span class="nfl-metric-label">'+esc(label)+'</span><strong class="nfl-metric-value">'+esc(value)+'</strong><span class="nfl-metric-note">'+esc(note)+'</span></section>';
 const clockNote=phase+' · '+(d?(fresh?'Last reported':'Delayed'):'Awaiting live details')+(playClock!==null?' · Play clock: '+playClock:'');
 const downNote=(d?.fieldPosition?'Ball at '+d.fieldPosition:'Ball spot unavailable')+(advance?.redZone?' · RED ZONE':'');
 return '<div class="nfl-game-metrics">'+metric('Game clock',clock,clockNote)+metric('Down & distance',d?.downDistance||'—',downNote,advance?.redZone?'nfl-metric-redzone':'')+metric('Possession / drive',holder||'—',totals||(holder?'Drive not reported':'Awaiting possession'))+'</div>'+
 '<div class="nfl-live-details">'+nflFieldHTML(watermark,true)+(d?.lastPlay?'<p class="nfl-last-play" title="'+esc(d.lastPlay)+'">'+esc(d.lastPlay)+'</p>':'')+'</div>';
}
function nflLiveHTML(watermark){
 const d=nflLiveDetail;if(!d?.live)return '';
 const heading=(d.period?'Q'+Number(d.period):'In progress')+(d.clock?' · '+d.clock:'');
 const stale=d.stale||Date.now()-Number(d.updatedAt||0)>45000;
 return '<div class="nfl-live-details"><strong>● '+esc(heading)+' · '+(stale?'Delayed':'Last reported')+'</strong>'+
 (d.downDistance?'<p class="nfl-down-distance">'+esc(d.downDistance)+'</p>':'')+
 (d.fieldPosition&&!String(d.downDistance||'').includes(d.fieldPosition)?'<p class="nfl-field-position">Ball at '+esc(d.fieldPosition)+'</p>':'')+
 (!d.downDistance&&!d.fieldPosition?'<p class="status">Down and ball position not available from the live feed</p>':'')+
 nflFieldHTML(watermark)+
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
function favoriteTeams(league){const a=s[league+'Teams'];return Array.isArray(a)&&a.length?[...new Set(a)].slice(0,5):[String(s[league+'Team']||'SEA').toUpperCase()]}
function gamePriority(data){const g=data?.game;if(!g)return 4;if(g.status?.state==='live')return 0;const t=new Date(g.date).getTime();if(g.status?.state==='scheduled'&&t-Date.now()<=SPORT_LEAD_TIME)return 1;if(g.status?.state==='final'&&Date.now()-t<=SPORT_FINAL_GRACE)return 2;return 3}
function allFavoriteGames(){const rows=[],seen=new Set();for(const league of ['nfl','mlb']){if(s['sports'+league.toUpperCase()]===false)continue;for(const data of favoriteFeeds[league].length?favoriteFeeds[league]:[league==='nfl'?nflData:mlbData]){if(!data)continue;const key=league+':'+(data.game?.id||data.teamName);if(seen.has(key))continue;seen.add(key);rows.push({league,data,key})}}return rows.sort((a,b)=>gamePriority(a.data)-gamePriority(b.data)||new Date(a.data.game?.date||0)-new Date(b.data.game?.date||0))}
function activeFavoriteGames(){const rows=allFavoriteGames();return s.sportsAutoSeason===false?rows:rows.filter(x=>gamePriority(x.data)<3||x.data.stale||x.data.seasonKnown===false)}
function nflCompactScore(team,game,data,league,holder){
 const score='<strong>'+esc(team?.score??'–')+nflPossessionBall(team,holder)+'</strong>';
 if(league!=='nfl'||game.status?.state!=='live')return score;
 const theme=DashboardLayout.sportsTheme('nfl',team,s.sportsBranding,s.sportsBrandLogos,'');
 return '<div class="nfl-score-stack">'+score+nflTimeoutHTML(game,team,nflLiveDetail,data,theme.accent)+'</div>';
}
function favoriteScoreboardHTML(){
 const rows=activeFavoriteGames().filter(x=>x.data.game);
 if(!rows.length)return '<p class="status">No active selected games.</p>';
 const pages=Math.ceil(rows.length/3),page=sportsPage%pages;
 return '<div class="favorite-scoreboard">'+rows.slice(page*3,page*3+3).map(({league,data})=>{
  const g=data.game,away=g.teams?.find(t=>!t.home),home=g.teams?.find(t=>t.home),holder=league==='nfl'?nflScorePossession(g,nflLiveDetail):'';
  const score=league==='nfl'&&g.status?.state==='live'
   ?'<div class="favorite-nfl-score"><b>'+esc(away?.abbr||'Away')+'</b>'+nflCompactScore(away,g,data,league,holder)+'<span>–</span>'+nflCompactScore(home,g,data,league,holder)+'<b>'+esc(home?.abbr||'Home')+'</b></div>'
   :'<strong>'+esc(away?.abbr||away?.name||'Away')+' '+esc(away?.score??'—')+nflPossessionBall(away,holder)+' <span>–</span> '+esc(home?.score??'—')+nflPossessionBall(home,holder)+' '+esc(home?.abbr||home?.name||'Home')+'</strong>';
  return '<div class="favorite-game"><small>'+league.toUpperCase()+' · '+esc(g.status?.detail||g.status?.state||'')+'</small>'+score+'</div>';
 }).join('')+'</div>'+(pages>1?'<div class="row"><small>Page '+(page+1)+' of '+pages+' · '+rows.length+' games</small><button type="button" data-sports-next>Next</button></div>':'');
}
function chooseFavorite(league){const rows=allFavoriteGames().filter(x=>x.league===league);const current=league==='nfl'?nflData:mlbData;const active=rows.find(x=>x.key===activeGameKey&&x.data.game?.status?.state==='live');const previous=rows.find(x=>x.data.game?.id&&x.data.game.id===current?.game?.id);const data=(active||(previous&&gamePriority(previous.data)===gamePriority(rows[0]?.data)?previous:null)||rows[0])?.data||null;if(league==='nfl')nflData=data;else mlbData=data}
// Baseline each game on first sight; only observed transitions produce notices.
let sportsNoticeScope='',sportsNoticeQueue=[],sportsNoticeUntil=0;
const sportsNoticeSnapshots=new Map(),sportsNoticeSeen=new Set(),sportsNoticeDetails=new Map();
function sportsNotificationsEnabled(){return s.sportsNotify===true||s.takeoverPriority==='notify'}
function queueSportsNotice(id,label,game,league,team){
 if(sportsNoticeSeen.has(id))return;
 sportsNoticeSeen.add(id);if(sportsNoticeSeen.size>300)sportsNoticeSeen.delete(sportsNoticeSeen.values().next().value);
 const away=game.teams.find(t=>!t.home),home=game.teams.find(t=>t.home);
 sportsNoticeQueue.push({label,team:team?.name||league.toUpperCase(),score:(away?.abbr||'Away')+' '+(away?.score??'—')+' – '+(home?.abbr||'Home')+' '+(home?.score??'—'),detail:game.status?.detail||'',expires:Date.now()+90000});
 sportsNoticeQueue=sportsNoticeQueue.slice(-10);
}
function observeSportsNotices(onlyLeague){
 const scope=JSON.stringify([syncConfigTag,favoriteTeams('nfl'),favoriteTeams('mlb'),sportsNotificationsEnabled()]);
 if(scope!==sportsNoticeScope){sportsNoticeScope=scope;sportsNoticeSnapshots.clear();sportsNoticeSeen.clear();sportsNoticeDetails.clear();sportsNoticeQueue=[];sportsNoticeUntil=0}
 if(!sportsNotificationsEnabled()||isProfilePreview)return;
 for(const {key,league,data} of allFavoriteGames()){
  if(onlyLeague&&league!==onlyLeague)continue;
  const g=data.game;if(!g?.id||data.stale||!Array.isArray(g.teams))continue;
  const state=g.status?.state,scores=Object.fromEntries(g.teams.filter(t=>t.abbr&&Number.isFinite(t.score)).map(t=>[t.abbr,t.score]));
  const previous=sportsNoticeSnapshots.get(key);
  const oldScores=previous?.scores||{};
  sportsNoticeSnapshots.set(key,{state,scores:{...oldScores,...Object.fromEntries(Object.entries(scores).map(([k,v])=>[k,Math.max(v,oldScores[k]??v)]))}});
  if(!previous)continue;
  const selected=g.teams.find(t=>favoriteTeams(league).includes(t.abbr));
  if(previous.state==='scheduled'&&state==='live'&&s[league==='nfl'?'sportsNotifyNFLStart':'sportsNotifyMLBStart']!==false)queueSportsNotice(key+':start','GAME STARTING',g,league,selected);
  if(previous.state==='live'&&state==='final'&&s.sportsNotifyFinal===true)queueSportsNotice(key+':final','FINAL SCORE',g,league,selected);
  if(!['live','final'].includes(state)||previous.state!=='live')continue;
  for(const team of g.teams){
   if(!favoriteTeams(league).includes(team.abbr)||!Number.isFinite(team.score)||!Number.isFinite(oldScores[team.abbr])||team.score<=oldScores[team.abbr])continue;
   const delta=team.score-oldScores[team.abbr],id=key+':'+team.abbr+':'+team.score;
   // Exact play labels are based on matching scoring metadata, not score delta alone.
   if(league==='nfl'){
    const report=sportsNoticeDetails.get(key)?.scoring,matched=report?.playId&&report.team===team.abbr&&!sportsNoticeSeen.has(key+':play:'+report.playId);
    const kind=matched&&((report.kind==='touchdown'&&delta>=6&&delta<=8)||(report.kind==='field_goal'&&delta===3)||(report.kind==='safety'&&delta===2))?report.kind:'';
    const option={touchdown:'sportsNotifyTouchdown',field_goal:'sportsNotifyFieldGoal',safety:'sportsNotifySafety'}[kind];
    if(kind)sportsNoticeSeen.add(key+':play:'+report.playId);
    if(option?s[option]!==false:[s.sportsNotifyTouchdown,s.sportsNotifyFieldGoal,s.sportsNotifySafety].some(v=>v!==false))queueSportsNotice(id,kind?kind.replace('_',' ').toUpperCase():'SCORE UPDATE',g,league,team);
   }else{
    const report=sportsNoticeDetails.get(key)?.scoring,homer=report?.kind==='home_run'&&report.team===team.abbr&&report.playId&&!sportsNoticeSeen.has(key+':play:'+report.playId);
    if(homer)sportsNoticeSeen.add(key+':play:'+report.playId);
    if(homer?s.sportsNotifyHomeRun!==false:s.sportsNotifyRuns!==false)queueSportsNotice(id,homer?'HOME RUN':'RUN'+(delta>1?'S':'')+' SCORED',g,league,team);
   }
  }
 }
 while(sportsNoticeSnapshots.size>60)sportsNoticeSnapshots.delete(sportsNoticeSnapshots.keys().next().value);
}
function refreshSportsNotice(){
 const el=$('sportsNotice');if(!el)return;
 if(!sportsNotificationsEnabled()||isProfilePreview||takeoverBlocked()){el.hidden=true;sportsNoticeUntil=0;return}
 if(Date.now()<sportsNoticeUntil)return;
 el.hidden=true;
 const item=sportsNoticeQueue.shift();if(!item||item.expires<Date.now())return;
 el.dataset.position=s.sportsNotifyPosition||'bottom';
 el.innerHTML='<strong>'+esc(item.label)+'</strong><span>'+esc(item.team)+'</span><b>'+esc(item.score)+'</b><small>'+esc(item.detail)+'</small>';
 el.hidden=false;sportsNoticeUntil=Date.now()+(Number(s.sportsNotifySeconds)||10)*1000;
 if(s.sportsNotifySound)playReminderSound('sports');
}
async function refreshFavoriteSports(league){
 const seq=++favoriteRequests[league],teams=favoriteTeams(league),scope=teams.join(',');
 const results=await Promise.allSettled(teams.map(async team=>{try{const r=await fetch('/api/calendar/public/'+league+'?team='+encodeURIComponent(team),{cache:'no-store'});const data=await r.json();if(!r.ok)throw Error(data.error||'Feed unavailable');return data}catch(e){return league==='nfl'?nflBrowserFallback(team):mlbBrowserFallback(team)}}));
 if(seq!==favoriteRequests[league]||scope!==favoriteTeams(league).join(','))return;
 const feeds=results.filter(x=>x.status==='fulfilled').map(x=>x.value);
 favoriteFeeds[league]=feeds;if(!feeds.length){if(league==='nfl')nflData=null;else mlbData=null}
 const error=results.some(x=>x.status==='rejected')?'Some selected teams are unavailable':'';
 if(league==='nfl'){nflError=error;nflLastUpdate=Date.now()}else{mlbError=error;mlbLastUpdate=Date.now()}
 if(sportsNotificationsEnabled()&&!isProfilePreview){
  await Promise.allSettled(feeds.filter(x=>x.game?.status?.state==='live'&&/^\d{1,15}$/.test(String(x.game.id))).map(async data=>{
   const id=String(data.game.id),key=league+':'+id;
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),3500);
   try{const response=await fetch('/api/calendar/public/'+league+'/live?eventId='+encodeURIComponent(id),{signal:controller.signal,cache:'no-store'});if(response.ok){const d=await response.json();if(String(d.eventId)===id&&d.stale!==true)sportsNoticeDetails.set(key,d)}}catch{}finally{clearTimeout(timer)}
  }));
  if(seq!==favoriteRequests[league]||scope!==favoriteTeams(league).join(','))return;
  while(sportsNoticeDetails.size>40)sportsNoticeDetails.delete(sportsNoticeDetails.keys().next().value);
 }
 observeSportsNotices(league);chooseFavorite(league);if(s.sportsDisplayMode==='single'||allFavoriteGames().some(x=>x.data.game?.status?.state==='live')&&!allFavoriteGames().some(x=>x.league===sportsLeague&&x.data.game?.status?.state==='live'))sportsLeague=allFavoriteGames()[0]?.league||sportsLeague;updateSportsVisibility();refreshGameTakeover();
 if(league==='nfl')refreshNFLLiveDetail();else refreshMLBLiveDetail();publishSportsRelay(league);
}
async function refreshNFL(){return refreshFavoriteSports('nfl')}
async function refreshMLB(){return refreshFavoriteSports('mlb')}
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
   return {abbr:aliases[t.team?.abbreviation]||t.team?.abbreviation||'',name:t.team?.displayName||'',home:t.homeAway==='home',score:state==='pre'||!Number.isFinite(score)?null:score,...DashboardLayout.brandMetadata(t.team),record:DashboardLayout.competitorRecord(t)};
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
function photoWidgetIds(){return Array.isArray(s.photoWidgetAlbumIds)?s.photoWidgetAlbumIds:[]}
function photoConfigured(){return !!(photoWidgetIds().length||s.photoAlbum)}
function widgetPhotoScope(){
 const ids=photoWidgetIds();
 return ids.length?JSON.stringify([ids,pairedDeviceToken,syncAccountId,isProfilePreview]):parsePhotoAlbum(s.photoAlbum);
}
function resetPhotoScope(){
 const scope=widgetPhotoScope();
 if(scope===photoScope)return scope;
 if(photoLastGood?.objectURL)URL.revokeObjectURL(photoLastGood.objectURL);photoLinkedCache.clear();
 const legacy=parsePhotoAlbum(s.photoAlbum);if(legacy!==legacyFrameToken){legacyFrameToken=legacy;legacyFramePhotos=[]}
 photoScope=scope;photoScopeGeneration++;photoData=null;photoError='';photoIndex=0;photoRetryAt=0;photoFailures=0;photoImageFailures=0;photoFreshAfterFailure=false;photoLastGood=null;photoSwapSequence++;
 const img=$('photoSlide');
 if(img){img.removeAttribute('src');delete img.dataset.src;delete img.dataset.pendingSrc}
 return scope;
}
function photoFailed(imageFailure=false){
 if(!photoFailures)logRecovery('photo-retry');
 photoFailures++;if(imageFailure)photoImageFailures++;
 photoRetryAt=Date.now()+Math.min(60000,5000*2**Math.min(photoFailures-1,4));
}
function photoCaption(slide,index,total,error=false){
 const status=$('photoCaption'),progress=$('photoProgress');
 if(status){status.textContent=error?'Photo temporarily unavailable':slide?.caption||'';status.parentElement.hidden=browserFourCardActive()&&!status.textContent}
 if(progress)progress.textContent=browserFourCardActive()||!slide?'':(index+1)+' / '+total;
}
function updatePhotoSlide(){
 const scope=resetPhotoScope();let img=$('photoSlide');if(!img||!photoData?.photos?.length||!scope)return;
 const photos=photoData.photos;photoIndex%=photos.length;
 const slide=photos[photoIndex];
 if(img.dataset.src===slide.url&&!img.dataset.pendingSrc&&!photoFailures){photoCaption(slide,photoIndex,photos.length);return}
 // Keep the previously decoded photo and its caption while a replacement loads.
 if(!img.dataset.src&&photoLastGood?.scope===scope){
  // Reattach the decoded node when a rotating card returns; the signed URL
  // may have expired and must not be fetched just to show the last good photo.
  const retained=photoLastGood.node;photoSwapSequence++;delete retained.dataset.pendingSrc;
  img.parentNode.replaceChild(retained,img);img=retained;
  photoCaption(photoLastGood.slide,photoLastGood.index,photoLastGood.total);
 }
 if(document.hidden||recoveryNativeAwake===false||navigator.onLine===false||photoRetryAt>Date.now()||img.dataset.pendingSrc===slide.url)return;
 if(img.dataset.src===slide.url&&!photoFailures)return;
 const swap=++photoSwapSequence,index=photoIndex;
 img.dataset.pendingSrc=slide.url;
 const preload=new Image();let settled=false,objectURL='';
 const finish=ok=>{
  if(settled)return;settled=true;clearTimeout(timeout);preload.onload=preload.onerror=null;
  if(swap!==photoSwapSequence||!img.isConnected||scope!==widgetPhotoScope()){if(objectURL)URL.revokeObjectURL(objectURL);return}
  delete img.dataset.pendingSrc;
  if(!ok){
   if(objectURL)URL.revokeObjectURL(objectURL);
   photoFailed(true);
   if(!img.dataset.src)photoCaption(null,0,0,true);
   return;
  }
  preload.id=img.id;preload.alt=img.alt;preload.dataset.src=slide.url;
  img.parentNode.replaceChild(preload,img);
  if(photoLastGood?.objectURL)URL.revokeObjectURL(photoLastGood.objectURL);
  photoLastGood={scope,slide,index,total:photos.length,node:preload,objectURL};photoCaption(slide,index,photos.length);
  if(photoFailures)logRecovery('photo-restored');
  photoFailures=photoImageFailures=0;photoFreshAfterFailure=false;photoRetryAt=0;photoError='';
 };
 const timeout=setTimeout(()=>finish(false),15000);
 preload.onload=()=>finish(true);preload.onerror=()=>finish(false);
 if(slide.library){
  fetchWidgetPhoto(slide.id).then(blob=>{if(settled||scope!==widgetPhotoScope()||swap!==photoSwapSequence)return finish(false);objectURL=URL.createObjectURL(blob);preload.src=objectURL}).catch(()=>finish(false));
 }else preload.src=slide.url;
}
async function fetchWidgetPhoto(id){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),14000);
 try{
  const paired=!!pairedDeviceToken,route=paired?'dashboard-sync/widget-photo-library/':'photo-library/photos/';
  const result=await fetch('/api/calendar/'+route+encodeURIComponent(id),{cache:'no-store',credentials:paired?'omit':'same-origin',headers:paired?{'X-Digitaloxide-Device-Token':pairedDeviceToken}:{},signal:controller.signal});
  if(!result.ok||result.headers.get('Content-Type')?.split(';')[0]!=='image/jpeg')throw Error('Photo unavailable');
  const blob=await result.blob();if(!blob.size||blob.size>2*1024*1024)throw Error('Invalid photo');return blob;
 }finally{clearTimeout(timeout)}
}
async function linkedPhotoFeed(token,fresh,signal){
 const response=await fetch('/api/calendar/photos/icloud?album='+encodeURIComponent(token)+(fresh?'&refresh=1':''),{cache:'no-store',signal});
 const data=await response.json().catch(()=>({}));
 if(!response.ok){const e=Error(data.error||('Album service returned HTTP '+response.status));e.status=response.status;throw e}
 if(!Array.isArray(data.photos))throw Error('Invalid response from photo service');
 return data;
}
async function selectedPhotoFeed(fresh,signal,generation){
 const ids=photoWidgetIds(),query=pairedDeviceToken?'':'?albums='+encodeURIComponent(ids.join(','));
 const manifest=await syncRequest('widget-photo-library'+query,{signal});
 if(!Array.isArray(manifest.albums)||!Array.isArray(manifest.photos))throw Error('Invalid photo library');
 const photos=new Map(manifest.photos.map(p=>[p.id,p])),out=[],seen=new Set(),active=new Set(),failed=[];
 for(const album of manifest.albums.filter(a=>ids.includes(a.id))){
  if(album.source==='icloud'){
   active.add(album.id);
   let values=[];
   try{values=(await linkedPhotoFeed(album.token,fresh,signal)).photos;if(generation===photoScopeGeneration)photoLinkedCache.set(album.id,{token:album.token,photos:values})}
   catch(e){failed.push(e);if(e.status===404&&generation===photoScopeGeneration)photoLinkedCache.delete(album.id);else {const retained=photoLinkedCache.get(album.id);if(retained?.token===album.token)values=retained.photos}}
   for(const photo of values)if(!seen.has(photo.url)){seen.add(photo.url);out.push({...photo,albumId:album.id})}
  }else for(const id of album.photoIds||[])if(photos.has(id)&&!seen.has(id)){seen.add(id);out.push({id,url:'library:'+id,library:true,albumId:album.id,caption:''})}
 }
 if(generation===photoScopeGeneration)for(const id of photoLinkedCache.keys())if(!active.has(id))photoLinkedCache.delete(id);
 return {name:manifest.albums.map(a=>a.name).join(' · ')||'Photo Library',photos:out,error:failed.length&&!out.length?'Selected iCloud albums temporarily unavailable. Retrying automatically.':''};
}
async function refreshPhotos(fresh=false){
 const token=resetPhotoScope(),generation=photoScopeGeneration;
 if(photoBusy)return false;
 if(!token){
  photoData=null;
  photoError=photoConfigured()?'Unsupported link. Use an iCloud Public Website Shared Album URL from Photos, or paste its album ID.':'';
  const card=$('grid')?.querySelector('.card[data-widget="Photos"]');
  if(card){const content=card.querySelector('.widget-content');if(content)content.innerHTML=widget('Photos');card.dataset.photoState=photoConfigured()?'empty':'unset';scheduleGridLayout()}
  return false;
 }
 photoBusy=true;
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),90000);
 let ok=false;
 try{
  const selected=photoWidgetIds().length>0,legacy=parsePhotoAlbum(s.photoAlbum);
  const data=selected?await selectedPhotoFeed(fresh,controller.signal,generation):await linkedPhotoFeed(token,fresh,controller.signal);
  if(generation!==photoScopeGeneration||token!==widgetPhotoScope())return false;
  if(!selected){legacyFrameToken=legacy;legacyFramePhotos=data.photos}
  else if(legacy&&pairedDeviceToken){
   if(legacyFrameToken!==legacy){legacyFrameToken=legacy;legacyFramePhotos=[]}
   try{const feed=await linkedPhotoFeed(legacy,fresh,controller.signal);if(generation===photoScopeGeneration&&legacy===parsePhotoAlbum(s.photoAlbum))legacyFramePhotos=feed.photos}catch{}
  }else {legacyFrameToken=legacy;legacyFramePhotos=[]}
  if(generation!==photoScopeGeneration||token!==widgetPhotoScope())return false;
  if(!Array.isArray(data.photos))throw Error('Invalid response from photo service');
  const previous=photoData?.photos?.[photoIndex]?.url;
  if(selected&&photoLastGood&&(photoLastGood.slide.library&&!data.photos.some(p=>p.id===photoLastGood.slide.id)||photoLastGood.slide.albumId&&!data.photos.some(p=>p.albumId===photoLastGood.slide.albumId))){
   if(photoLastGood.objectURL)URL.revokeObjectURL(photoLastGood.objectURL);
   const old=$('photoSlide');if(old){old.removeAttribute('src');delete old.dataset.src;delete old.dataset.pendingSrc}
   photoLastGood=null;photoSwapSequence++;
  }
  photoData=data;
  photoError=data.photos.length?'':data.error|| (selected?'No available photos in the selected albums.':'No usable photo URLs were returned. Confirm the album has images and Public Website is enabled.');
  photoIndex=previous?Math.max(0,data.photos.findIndex(p=>p.url===previous)):0;
  if(!data.photos.length){if(photoLastGood?.objectURL)URL.revokeObjectURL(photoLastGood.objectURL);photoLastGood=null;photoFailures=photoImageFailures=0;photoRetryAt=0;photoFreshAfterFailure=false;photoSwapSequence++}
  else if(fresh&&photoImageFailures){photoFreshAfterFailure=true;photoRetryAt=0;photoIndex=(photoIndex+1)%data.photos.length}
  else if(photoFailures&&!photoImageFailures){photoRetryAt=0;if(!$('photoSlide')){photoFailures=0;logRecovery('photo-restored')}}
  ok=true;
 }catch(e){if(generation===photoScopeGeneration&&token===widgetPhotoScope()){
  if(photoWidgetIds().length&&[401,403,409].includes(e.status)){if(photoLastGood?.objectURL)URL.revokeObjectURL(photoLastGood.objectURL);photoLastGood=null;photoData=null;photoLinkedCache.clear();photoSwapSequence++}
  photoError=e.message;photoFailed()
 }}
 finally{
  clearTimeout(timeout);photoBusy=false;
  if(generation!==photoScopeGeneration||token!==widgetPhotoScope()){refreshPhotos();return false}
  const photoCard=$('grid')?.querySelector('.card[data-widget="Photos"]');
  const ready=Boolean(photoData?.photos?.length);
  const nextState=ready?'ready':photoConfigured()?'empty':'unset';
  if(photoCard){
   const content=photoCard.querySelector('.widget-content');
   // Never recreate an already loaded photo just because this is the first refresh.
   if(content&&(!ready||!content.querySelector('#photoSlide'))){
    content.innerHTML=widget('Photos');scheduleGridLayout();
   }
   photoCard.dataset.photoState=nextState;
   updatePhotoSlide();
  }
  if(tab==='Photos'&&$('dlg').open)panel();
 }
 return ok;
}

let lastDisplayDay="";
function tick(){if(morningEndsAt)updateExperienceProgress('morningProgress',morningEndsAt,morningDuration);if(reminderEndsAt)updateExperienceProgress('reminderProgress',reminderEndsAt,reminderDuration);const d=dashboardNow(),p=displayClock.parts(d),h=p.hour,day=localDayKey(d);if(lastDisplayDay&&day!==lastDisplayDay){lastDisplayDay=day;replaceWidgetOnly('Calendar');replaceWidgetOnly('Birthdays & Holidays');replaceWidgetOnly('MyVoyageBoard');updateClockInfo()}lastDisplayDay=day;if(p.minute!==experienceMinute){experienceMinute=p.minute;applyLivingBackground();maybeShowMorningBriefing();updateClockInfo()}$('greeting').textContent='Good '+(h<12?'morning':h<18?'afternoon':'evening')+(s.name?', '+s.name:'');if($('time')){const time=$('time'),next=displayFormat(d,{hour:'numeric',minute:'2-digit',...(s.seconds?{second:'2-digit'}:{}),hour12:(homeOSPrefs.clockFormat||s.format)==='12'},'en-US');const widthKey=next.replace(/\d/g,'0');if(time.dataset.widthKey!==widthKey){time.dataset.widthKey=widthKey;if(time.closest('[data-header-mode="hidden"]'))scheduleGridLayout()}time.textContent=next;}if($('date'))$('date').textContent=displayFormat(d,{weekday:'long',month:'long',day:'numeric',year:'numeric'});if($('remoteClockTime'))$('remoteClockTime').textContent=displayFormat(d,{hour:'numeric',minute:'2-digit',hour12:(homeOSPrefs.clockFormat||s.format)==='12'});if($('remoteClockDate'))$('remoteClockDate').textContent=displayFormat(d,{weekday:'long',month:'long',day:'numeric'});const next=$('grid')?.querySelector('.next-event-timer');
 if(next){const remaining=new Date(next.dataset.nextEvent).getTime()-dashboardEpoch();next.textContent=remaining<=0?'Starting now':remaining<3600000?Math.ceil(remaining/60000)+' min':remaining<86400000?Math.floor(remaining/3600000)+'h '+Math.ceil((remaining%3600000)/60000)+'m':Math.ceil(remaining/86400000)+'d away'}
 const kickoff=$('grid')?.querySelector('.nfl-kickoff');
 if(kickoff){
  const remaining=new Date(kickoff.dataset.kickoff).getTime()-dashboardEpoch();
  if(Number.isFinite(remaining)){
   const total=Math.max(0,Math.ceil(remaining/60000)),days=Math.floor(total/1440),hours=Math.floor(total%1440/60),minutes=total%60;
   const eventLabel=kickoff.dataset.sport==='mlb'?'First pitch':'Kickoff';
   kickoff.textContent=remaining<=0?eventLabel+' approaching':days?eventLabel+' in '+days+'d '+hours+'h':hours?eventLabel+' in '+hours+'h '+minutes+'m':eventLabel+' in '+minutes+'m';
  }
 }
 const updated=$('grid')?.querySelector('.nfl-update-time');
 if(updated){
  const elapsed=dashboardEpoch()-Number(updated.dataset.nflUpdated);
  updated.textContent=elapsed>0&&Number.isFinite(elapsed)?'Updated '+(elapsed<60000?'just now':Math.round(elapsed/60000)+'m ago')+' · Scores may be delayed':'Scores may be delayed';
 }
 const c=$('countdown');if(c){const diff=(/^\d{4}-\d{2}-\d{2}$/.test(c.dataset.date)?displayClock.civilEpoch(c.dataset.date,0):new Date(c.dataset.date).getTime())-d;c.textContent=!Number.isFinite(diff)?'Date unavailable':diff<=0?'Departure day / past':Math.floor(diff/86400000)+'d '+Math.floor(diff/3600000)%24+'h '+Math.floor(diff/60000)%60+'m'}}
const ico=c=>c===0?'☀️':c<=2?'🌤️':c===3?'☁️':c<50?'🌫️':c<70?'🌧️':c<80?'❄️':c<85?'🌦️':c<90?'🌨️':'⛈️';
function weatherHTML(){
 const {current:c,daily:d,hourly:h}=weather;
 const days=(d.time||[]).slice(0,7);
 const fmtTime=iso=>displayClock.weatherTime(iso,{hour:'numeric',minute:'2-digit'});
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
  '<div class="hourly-grid">'+hours.map(({time,i})=>'<div class="hourly-slot"><small>'+esc(displayClock.weatherTime(time,{hour:'numeric'}))+'</small><span class="forecast-symbol" aria-hidden="true">'+ico(h.weather_code?.[i]??0)+'</span><strong>'+numText(h.temperature_2m?.[i],'°')+'</strong><small class="hourly-rain">☔ '+numText(h.precipitation_probability?.[i],'%')+'</small></div>').join('')+'</div>'+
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
async function refreshWeather(){const id=++seq,place=dimWeatherPlace();try{const u=new URL('https://api.open-meteo.com/v1/forecast');Object.entries({latitude:s.place.lat,longitude:s.place.lon,timezone:'auto',temperature_unit:s.unit==='F'?'fahrenheit':'celsius',current:'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code',daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',hourly:'temperature_2m,precipitation_probability,weather_code,wind_speed_10m',wind_speed_unit:s.unit==='F'?'mph':'kmh',forecast_days:7}).forEach(([k,v])=>u.searchParams.set(k,v));const w=await json(u);if(id!==seq||place!==dimWeatherPlace())return;weather=w;dimWeatherSample={temperature:w.current?.temperature_2m,unit:s.unit,place,at:performance.now()};render();try{const a=await json('https://api.weather.gov/alerts/active?point='+s.place.lat.toFixed(4)+','+s.place.lon.toFixed(4));w.alert=a.features?.length?a.features.map(x=>x.properties.event).join(', '):'No active NWS alerts'}catch{w.alert='Weather alerts unavailable'}if(id===seq){render();refreshSmartExperience()}}catch{if(id===seq){if(dimWeatherSample?.place!==place)weather=null;render()}}}
async function connect(){if(!s.connect||!token){remote={};render();return}try{const u=new URL(s.connect);if(u.protocol!=='https:')throw Error('HTTPS required');remote=await json(u,{headers:{Authorization:'Bearer '+token},cache:'no-store'});render();$('saved').textContent='Connection updated'}catch(e){remote={};render();$('saved').textContent='Connection failed: '+e.message}}
const tabs=['Dashboard Sync','General','Smart Experience','Weather','Clock','Calendars','Music & TV','MyVoyageBoard','Home Energy','Photos','Stocks','Sports','Widgets','Connections','Backup'];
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
if(tab==='General')p.innerHTML=field('name','Your name')+select('theme','Theme',[['dark','Dark'],['light','Light'],['auto','System']])+'<div class="entry"><label><input type="checkbox" data-key="displayMode" '+(s.displayMode?'checked':'')+'> Display-only mode (wall screen / no touch)</label><p class="status">Hide Clock mode, Radar & forecast, Open MyVoyageBoard, and footer weather links. Active weather alerts still appear. You can turn this off in Settings.</p></div>';
if(tab==='Smart Experience')p.innerHTML=smartExperienceSettings();
if(tab==='Weather')p.innerHTML=field('zip','City or US ZIP code')+select('unit','Temperature',[['F','Fahrenheit'],['C','Celsius']])+select('forecastLayout','7-day forecast layout',[['list','Vertical list'],['cards','Horizontal day cards']])+select('weatherRotateInterval','Alternate Today and 7-day forecast every',[['0','Off — show 7-day forecast'],['10','10 seconds'],['20','20 seconds'],['30','30 seconds'],['60','1 minute']])+'<p><button id="lookup">Find location</button></p><div id="matches"></div><p class="status">The weather tile changes views without refreshing the dashboard. This setting synchronizes to paired TVs.</p>';
if(tab==='Clock')p.innerHTML=select('format','Time format',[['12','12 hour'],['24','24 hour']])+'<label><input type="checkbox" data-key="seconds" '+(s.seconds?'checked':'')+'> Show seconds</label>';
if(tab==='Calendars'){
let top='<div class="entry"><label><input type="checkbox" data-key="midnightAsAllDay" '+(s.midnightAsAllDay!==false?'checked':'')+'> Show midnight calendar entries as “All day”</label><p class="status">Useful for imported cruise itineraries. Turn off if you have genuine 12:00 AM appointments. Events marked all-day by the provider always display as all-day.</p></div>'+
'<p>Live, read-only calendar syncing. Sign in to your private Digitaloxide Calendar Connect service once, then connect the accounts you want. No file uploads required.</p>';
if(!calendarStatus.authenticated)top+='<p class="status">Sign in with your Command Center account to manage calendar connections. First-time setup and invitation registration are available in the portal.</p><p><a href="/admin#settings/calendars">Open account portal</a></p>';
else {
top+='<div class="row"><b>Calendar sync unlocked · saved on your server</b><div><button id="calendarRefresh">Refresh now</button> <button id="calendarLogout">Lock</button></div></div>';
for(const [provider,label,sub] of [['microsoft','Microsoft Outlook','Outlook.com · Hotmail · Microsoft 365'],['google','Google Calendar','Gmail · Google Workspace'],['icloud','Apple iCloud','iCloud Calendar']]){
const connected=(calendarStatus.connected||[]).includes(provider),available=calendarStatus.available?.[provider];
top+='<div class="entry"><div class="row"><div><strong>'+label+'</strong><div class="status">'+sub+'</div></div><small>'+(connected?'✓ Connected':'Not connected')+'</small></div>';
if(connected){
const info=calendarLists[provider]||{calendars:[],selected:[]};
top+='<p class="status">Choose calendars to sync. Set Standard or Smart Family purpose in the <a href="/admin#services/calendars">Admin Portal</a>.</p>'+info.calendars.map(c=>'<label><input type="checkbox" data-calchoice="'+provider+'" data-calid="'+esc(c.id)+'" '+(info.selected.includes(c.id)?'checked':'')+'> '+esc(c.name)+((info.familyCalendarIds||[]).includes(c.id)?' (Smart Family · not in Calendar card)':'')+'</label>').join('');
top+='<p><button data-calendar-save="'+provider+'">Save calendars</button> <button data-calendar-disconnect="'+provider+'">Disconnect</button></p>';
}else if(provider==='icloud')top+='<p class="status">Apple iCloud uses CalDAV with an app-specific password instead of OAuth sign-in.</p><label>Apple Account email</label><input id="icloudEmail" type="email" autocomplete="username"><label>App-specific password</label><input id="icloudPassword" type="password" autocomplete="off"><p><button id="icloudConnect">Connect iCloud Calendar</button></p>';
else{
top+='<p><a class="calendar-connect-link" '+(available?'href="/api/calendar/'+provider+'/start?returnTo=admin"':'href="#" data-unconfigured="'+provider+'"')+'>'+ (provider==='microsoft'?'Sign in with Microsoft':'Sign in with Google') +' →</a></p>';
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
if(tab==='MyVoyageBoard')p.innerHTML='<p>Connect once in <a href="/admin#services/voyage">Admin Portal → Connected Services → MyVoyageBoard</a>. All authorized displays receive the saved voyage feed.</p><p>Manual fallback when disconnected:</p>'+field('voyageName','Voyage name')+field('voyageDate','Departure date','date')+field('voyageShip','Ship')+'<div id="shipPreview">'+shipPhotoHTML(s.voyageShip,true)+'</div>'+field('voyagePort','Departure port')+'<p class="status">Photo is matched by ship name. If no matching image exists, a placeholder appears.</p>';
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
if(tab==='Stocks')p.innerHTML='<h3>Stock watch tile</h3><p class="status">Rotate through up to eight stocks. The opening price is the first available regular-session price, not the previous closing price. On weekends it shows the last trading session.</p>'+field('stockSymbols','Ticker symbols (e.g., AAPL,NCLH)')+select('stockDisplayCount','Stocks shown at once', [['1','One stock'],['2','Two stocks']])+select('stockRotateInterval','Rotate stocks every', [['5','5 seconds'],['10','10 seconds'],['15','15 seconds'],['20','20 seconds'],['30','30 seconds'],['60','1 minute']])+'<label><input type="checkbox" data-key="showStockCharts" '+(s.showStockCharts!==false?'checked':'')+'> Show intraday mini-charts</label><p><button id="refreshStocks">Refresh stock prices</button></p><p class="status">'+esc(marketError||'Stock prices refresh approximately every five minutes.')+'</p>';
if(tab==='Sports')p.innerHTML='<h3>Sports tracker — NFL & MLB</h3><p class="status">Choose a team in each league. When both are enabled, the Sports tile rotates between them. NFL keeps its live scoreboard, and MLB shows live innings, scores, records and upcoming games.</p>'+
 '<label><input type="checkbox" data-key="sportsNFL" '+(s.sportsNFL!==false?'checked':'')+'> Show NFL</label>'+
 '<label>NFL team</label><select data-key="nflTeam">'+(nflTeams.length?nflTeams.map(t=>'<option value="'+esc(t.code)+'" '+(s.nflTeam===t.code?'selected':'')+'>'+esc(t.name)+'</option>').join(''):'<option value="'+esc(s.nflTeam)+'">'+esc(s.nflTeam)+' (loading teams…)</option>')+'</select>'+
 '<label><input type="checkbox" data-key="sportsMLB" '+(s.sportsMLB!==false?'checked':'')+'> Show MLB</label>'+
 '<label>MLB team</label><select data-key="mlbTeam">'+(mlbTeams.length?mlbTeams.map(t=>'<option value="'+esc(t.code)+'" '+(s.mlbTeam===t.code?'selected':'')+'>'+esc(t.name)+'</option>').join(''):'<option value="'+esc(s.mlbTeam)+'">'+esc(s.mlbTeam)+' (loading teams…)</option>')+'</select>'+
 '<label><input type="checkbox" data-key="sportsAutoSeason" '+(s.sportsAutoSeason!==false?'checked':'')+'> Automatically hide leagues when their season ends</label>'+select('sportsRotateInterval','Switch between NFL and MLB every',[['0','Manual selection only'],['10','10 seconds'],['20','20 seconds'],['30','30 seconds'],['60','1 minute']])+
 '<p><button id="refreshSports">Refresh sports status</button></p><p class="status">'+esc(nflError||'NFL data: ESPN public feed')+' · '+esc(mlbError||'MLB data: ESPN public feed')+'</p>'+
 '<p class="status">Live scores check about once per minute. Data may be delayed. When enabled, the Sports card skips off-season leagues. If neither selected team is active, the card hides until games approach.</p>';
if(tab==='Widgets')p.innerHTML='<p>All dashboards use four rotating boxes plus a full-width market and facts strip.</p><p><a href="/admin#settings/widgets">Configure dashboard boxes in Admin</a></p><p><a href="/admin#profiles">Create or edit dashboard profiles</a></p>';
if(tab==='Connections'){p.innerHTML='<p>For MyVoyageBoard, use <a href="/admin#services/voyage">the permanent Admin Portal connection</a>. This legacy connector remains available for other read-only feeds.</p>'+field('connect','HTTPS connector endpoint')+'<label>Read-only token (memory only; not saved)</label><input id="token" type="password" autocomplete="off"><p><button id="test">Connect / refresh</button> <button id="disconnect">Disconnect</button></p><p class="status">Never enter a personal password or administrator token.</p>';$('token').value=token}
if(tab==='Backup')p.innerHTML='<button id="export">Export settings</button><label>Restore settings</label><input id="restore" type="file" accept=".json">';
if(syncRole==='display'&&tab!=='Dashboard Sync')p.querySelectorAll('input,select,textarea,button').forEach(el=>{if(el.dataset.key==='fitScreen'||el.dataset.key==='displayMode')return;el.disabled=true;});
}
$('tabs').onclick=e=>{const t=e.target.dataset.tab;if(t){tab=t;panel()}};
$('panel').onchange=async e=>{
const t=e.target,k=t.dataset.key;
if(k){if(syncRole==='display'&&!['fitScreen','displayMode'].includes(k))return;s[k]=t.type==='checkbox'?t.checked:t.value;save();if(k==='weatherRotateInterval'){weatherSlide=0;weatherSlideChangedAt=Date.now()}render();if(k.startsWith('experience'))refreshSmartExperience();if(k==='nflTeam'){delete s.nflTeams;favoriteFeeds.nfl=[];nflData=null;save();refreshNFL()}
if(k==='mlbTeam'){delete s.mlbTeams;favoriteFeeds.mlb=[];mlbData=null;save();refreshMLB()}
if(k==='sportsNFL'||k==='sportsMLB'||k==='sportsAutoSeason'||k==='sportsRotateInterval'){sportsSwitchedAt=Date.now();updateSportsVisibility()}if(k==='stockSymbols'){stockSlideIndex=0;stockLastRotation=Date.now();marketData=null;tickerPageStart=0;renderBrowserBottomStrip();refreshStocks()}
if(k==='stockDisplayCount'||k==='stockRotateInterval'){stockSlideIndex=0;stockLastRotation=Date.now();replaceWidgetOnly('Stocks')}if(k==='photoAlbum'){resetPhotoScope();refreshPhotos()}if(k==='voyageShip'&&$('shipPreview'))$('shipPreview').innerHTML=shipPhotoHTML(s.voyageShip,true);if(k==='unit')refreshWeather();if(k==='connect'){token='';remote={};render();panel()}}
if(t.dataset.widget){if(syncRole==='display')return;s.hidden=s.hidden.filter(x=>x!==t.dataset.widget);if(!t.checked)s.hidden.push(t.dataset.widget);save();render()}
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
 if(e.target.closest('[data-sports-next]')){sportsPage++;replaceWidgetOnly('Sports',false);return}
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
if(t.id==='syncUnpair'){await disconnectDisplay();return}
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
// Home OS is an unattended display appliance. Do not apply this policy to
// ordinary browser users, profile previews or native app/admin screens.
const settingsDialog=$('dlg');
const SETTINGS_IDLE_MS=120000;
let settingsIdleTimer=null;
function clearSettingsIdle(){
 if(settingsIdleTimer!==null)clearTimeout(settingsIdleTimer);
 settingsIdleTimer=null;
}
function resetSettingsIdle(){
 clearSettingsIdle();
 if(homeOSPrefs.enabled&&settingsDialog.open){
  settingsIdleTimer=setTimeout(()=>{
   settingsIdleTimer=null;
   if(settingsDialog.open)settingsDialog.close();
  },SETTINGS_IDLE_MS);
 }
}
function openDashboardSettings(){
 panel();
 settingsDialog.showModal();
 resetSettingsIdle();
}
if(homeOSPrefs.enabled){
 for(const name of ['keydown','pointerdown','pointermove','mousedown','mousemove','touchstart','touchmove','wheel','input','change']){
  settingsDialog.addEventListener(name,resetSettingsIdle,{capture:true,passive:true});
 }
 settingsDialog.addEventListener('close',clearSettingsIdle);
}
$('settings').onclick=openDashboardSettings;
$('syncStatus').onclick=()=>{tab='Dashboard Sync';openDashboardSettings()};
$('close').onclick=()=>settingsDialog.close();
$('night').onclick=()=>{document.body.classList.toggle('dim');scheduleGridLayout()};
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
   if(d.authoritative===true||received.length||errors.length===0){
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
$('dlg').classList.toggle('home-os-settings',homeOSPrefs.enabled);
const homeOSSettingsButton=$('homeOSSettings');
if(homeOSSettingsButton){
 homeOSSettingsButton.hidden=!homeOSPrefs.enabled;
 homeOSSettingsButton.addEventListener('click',async()=>{
  if(!homeOSPrefs.enabled||homeOSSettingsButton.disabled)return;
  homeOSSettingsButton.disabled=true;
  // Native settings are separate from the web dialog. Allow the native window to open before checking focus.
  nativeSettingsHoldUntil=Date.now()+120000;
  try{
   if(window.chrome?.runtime?.sendMessage&&await scheduleBridge({op:'open-settings'})){
    $('dlg').close();
    return;
   }
   // Older Home OS builds still use the installed URL handler.
   location.href='digitaloxide-settings://open';
  }finally{homeOSSettingsButton.disabled=false;}
 });
}
render();updateSharedSyncBadge();refreshSmartExperience();if(isProfilePreview)loadProfileBrowserPreview();else refreshSharedSync();setInterval(refreshSharedSync,15000);setInterval(()=>{if(syncConfigTag.includes(':test:')&&!layoutTransitionBlocked())refreshSharedSync()},3000);setInterval(()=>refreshVoyages(),30000);heartbeatDisplay();setInterval(heartbeatDisplay,15000);
$('tvPairNew').onclick=beginTvPairing;
$('tvPairCancel').onclick=()=>{if(requiresTvPairing())return;$('tvPairOverlay').hidden=true;pairData=null;clearInterval(pairPolling)};
if((location.pathname.replace(/\/$/,'')==='/pair'||new URLSearchParams(location.search).has('pair'))&&!pairedDeviceToken&&!isProfilePreview)beginTvPairing();refreshPhotos();refreshWeather();loadNFLTeams();loadMLBTeams();refreshNFL();refreshMLB();refreshStocks();setInterval(refreshNFLLiveDetail,15000);setInterval(refreshMLBLiveDetail,15000);setInterval(()=>{if(nflData?.game?.status?.state==='live')publishSportsRelay('nfl');if(mlbData?.game?.status?.state==='live')publishSportsRelay('mlb')},15000);setInterval(tick,1000);setInterval(refreshScheduledAppearance,1000);setInterval(refreshLayoutSchedule,1000);setInterval(rotateBrowserTV,1000);setInterval(rotateCompactCards,1000);setInterval(rotateBrowserBottomStrip,1000);setInterval(rotateNews,1000);setInterval(tickFamily,1000);refreshBottomStripFacts();setInterval(refreshBottomStripFacts,5*60000);let lastPhotoChange=Date.now();setInterval(()=>{if(photoData?.photos?.length&&!document.hidden&&recoveryNativeAwake!==false&&$('photoSlide')&&!$('photoSlide').dataset.pendingSrc&&!photoFailures&&Date.now()-lastPhotoChange>=Number(s.photoInterval||20)*1000){photoIndex=(photoIndex+1)%photoData.photos.length;updatePhotoSlide();lastPhotoChange=Date.now()}},1000);refreshCalendars();setInterval(refreshWeather,600000);setInterval(refreshStocks,300000);
setInterval(()=>{
 const ms=Number(s.weatherRotateInterval??'20')*1000;
 if(ms>0&&(browserFourCardActive()?weather?.current:weather?.hourly?.time?.length)&&!document.hidden&&Date.now()-weatherSlideChangedAt>=ms)changeWeatherSlide((weatherSlide+1)%2);
},1000);
setInterval(()=>{
 const interval=Math.max(5,Number(s.stockRotateInterval)||15)*1000;
 if(!document.hidden&&marketData?.quotes?.length>Math.max(1,Math.min(2,Number(s.stockDisplayCount)||2))&&Date.now()-stockLastRotation>=interval)rotateStockSlides();
},1000);setInterval(()=>{if(favoriteFeeds.nfl.some(x=>x.game?.status?.state==='live')||sportsNotificationsEnabled()||Date.now()-nflLastUpdate>=300000)refreshNFL()},30000);
setInterval(()=>{if(favoriteFeeds.mlb.some(x=>x.game?.status?.state==='live')||sportsNotificationsEnabled()||Date.now()-mlbLastUpdate>=300000)refreshMLB()},30000);
setInterval(updateSportsVisibility,300000);
setInterval(()=>{
 const interval=Number(s.sportsRotateInterval??'20')*1000;
 if(interval<=0||document.hidden||Date.now()-sportsSwitchedAt<interval||$('gameTakeover')?.hidden===false)return;
 if(s.sportsDisplayMode==='single')return;
 sportsSwitchedAt=Date.now();
 if(s.sportsDisplayMode==='scoreboard'){sportsPage++;replaceWidgetOnly('Sports',false);return}
 const rows=activeFavoriteGames(),live=rows.filter(x=>x.data.game?.status?.state==='live'),pool=live.length?live:rows;
 if(pool.length<2)return;
 const current=sportsLeague==='nfl'?nflData:mlbData;
 const index=pool.findIndex(x=>x.league===sportsLeague&&x.data.game?.id===current?.game?.id&&x.data.teamName===current?.teamName);
 const next=pool[(index+1)%pool.length];sportsLeague=next.league;if(next.league==='nfl'){nflData=next.data;refreshNFLLiveDetail()}else{mlbData=next.data;refreshMLBLiveDetail()}replaceWidgetOnly('Sports',false);
},1000);setInterval(()=>{if(photoConfigured()&&!document.hidden&&recoveryNativeAwake!==false&&navigator.onLine!==false)refreshPhotos()},5*60000);setInterval(()=>refreshCalendars(),300000);setInterval(()=>{if(token)connect()},60000);
$('morningOverlay').addEventListener('click',e=>{if(e.target.id==='morningDismiss'){hideMorningBriefing();refreshGameTakeover()}});
$('gameTakeover').addEventListener('click',e=>{if(e.target.id==='gameDismiss'){gameTakeoverClosed=activeGameKey;if(activeGameKey)dismissedGames.add(activeGameKey);takeoverManual='';$('gameTakeover').hidden=true;updateResumeButtons()}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('gameTakeover').hidden){$('gameDismiss')?.click();e.preventDefault()}else if(e.key==='Escape'&&!$('plexOverlay').hidden){$('plexDismiss').click();e.preventDefault()}});
$('eventReminderOverlay').addEventListener('click',e=>{if(e.target.id==='reminderDismiss')hideEventReminder()});
setInterval(maybeShowEventReminder,1000);
setInterval(refreshPlex,5000);setInterval(()=>{updateTakeovers();updatePlexTiming();refreshSportsNotice()},1000);
$('plexDismiss').onclick=()=>{if(plexPlayback)plexDismissed=plexTakeoverKey();takeoverManual='';$('plexOverlay').hidden=true;updateResumeButtons()};
$('resumeSports').onclick=()=>resumeTakeover('sports');
$('resumeMovie').onclick=()=>resumeTakeover('plex');
setInterval(()=>{maybeShowMorningBriefing();updateTakeovers()},10000);
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
// Private household chores live only in memory, scoped to the current identity.
var choreBoardData=null,choreBoardScope='',choreBoardGeneration=0,choreBoardBusy=false,choreBoardManual=false,choreBoardDismissed='',choreBoardUntil=0,choreBoardChoice=null,choreBoardSaving=false,chorePinIdle=null;
function currentChoreScope(){return JSON.stringify([syncRole,syncAccountId,pairedDeviceToken,syncKey])}
function choreCardHTML(){
 if(isProfilePreview)return '<div class="family-content"><strong>Family chores</strong><p>Live household progress on your paired display</p></div>';
 if(!choreBoardData)return '<div class="family-content">Chores unavailable</div>';
 const tasks=choreBoardData.tasks,done=tasks.filter(t=>t.status==='complete').length;
 return '<div class="family-content"><strong class="family-title">'+done+' of '+tasks.length+' complete</strong>'+choreBoardData.members.map(m=>{const list=tasks.filter(t=>t.memberId===m.id);return '<div>'+esc(m.name)+' · '+list.filter(t=>t.status==='complete').length+'/'+list.length+'</div>'}).join('')+'</div>';
}
function closeChoreBoard(dismiss=true){
 if(dismiss&&choreBoardData?.schedule)choreBoardDismissed=choreBoardData.schedule.key;
 choreBoardManual=false;closeChorePin(false);$('choresOverlay').hidden=true;$('choreBoardList').innerHTML='';
}
function choreScopeReset(){
 const scope=currentChoreScope();if(scope===choreBoardScope)return;
 choreBoardScope=scope;choreBoardGeneration++;choreBoardData=null;choreBoardBusy=false;choreBoardDismissed='';$('choresButton').hidden=true;closeChoreBoard(false);replaceWidgetOnly('Chores');
}
function choreBlocked(){
 return document.hidden||$('dlg')?.open||$('displayProfileDialog')?.open||document.body.classList.contains('remote-night-clock')||['tvPairOverlay','morningOverlay','eventReminderOverlay','scheduledMessageOverlay'].some(id=>$(id)?.hidden===false);
}
function renderChoreBoard(){
 if(!choreBoardData||$('choresOverlay').hidden||choreBoardChoice)return;
 const d=choreBoardData,done=d.tasks.filter(t=>t.status==='complete').length;
 $('choreBoardProgress').textContent=d.day+' · '+done+' of '+d.tasks.length+' complete';
 const markup=d.members.map(m=>{const tasks=d.tasks.filter(t=>t.memberId===m.id);return '<section><h3 style="color:'+esc(m.color)+'">'+esc(m.name)+'</h3>'+(tasks.map(t=>'<div class="chore-item" data-status="'+esc(t.status)+'"><div><strong>'+esc(t.title)+'</strong><small>'+esc(t.time)+' · '+t.points+' points</small></div><button type="button" data-chore-task="'+esc(t.id)+'" data-chore-member="'+esc(m.id)+'" '+(t.status!=='open'?'disabled':'')+'>'+(t.status==='complete'?'✓ Done':t.status==='pending'?'Pending':'Mark done')+'</button></div>').join('')||'<p class="chore-note">No chores today.</p>')+'</section>'}).join('');
 if($('choreBoardList').innerHTML!==markup)$('choreBoardList').innerHTML=markup;
}
let choreSoundKey='';
function choreBoardTick(){
 choreScopeReset();
 if(!choreBoardData)return;
 const d=choreBoardData,pool=takeoverCandidates(),live=pool.plex||pool.games.length;
 if(choreBlocked()||(!choreBoardManual&&(live||!d.schedule||Date.now()>=choreBoardUntil))){
  if(!$('choresOverlay').hidden)closeChoreBoard(false);return;
 }
 if(!choreBoardManual&&d.schedule&&d.schedule.key!==choreBoardDismissed&&d.tasks.length&&$('choresOverlay').hidden){$('choresOverlay').hidden=false;renderChoreBoard();if(s.choreReminderSound&&choreSoundKey!==d.schedule.key){choreSoundKey=d.schedule.key;void playReminderSound('chore')}}
}
async function refreshChoreBoard(){
 choreScopeReset();if(isProfilePreview||!syncIdentityKnown||syncRole==='none'||document.hidden||choreBoardBusy)return;
 const generation=choreBoardGeneration;choreBoardBusy=true;
 try{
  const data=await syncRequest('chores');if(generation!==choreBoardGeneration||currentChoreScope()!==choreBoardScope)return;
  const sig=JSON.stringify([choreBoardData?.members,choreBoardData?.tasks]);
  choreBoardData=data;choreBoardUntil=Date.now()+Number(data.schedule?.remaining||0)*1000;
  $('choresButton').hidden=!data.members.length;
  if(sig!==JSON.stringify([data.members,data.tasks]))replaceWidgetOnly('Chores');
  choreBoardTick();renderChoreBoard();
 }catch(e){if(generation===choreBoardGeneration){choreBoardData=null;$('choresButton').hidden=true;closeChoreBoard(false);replaceWidgetOnly('Chores')}}
 finally{if(generation===choreBoardGeneration)choreBoardBusy=false}
}
$('choresButton').onclick=()=>{if(!choreBoardData)return;choreBoardManual=true;$('choresOverlay').hidden=false;renderChoreBoard();updateTakeovers()};
$('choreBoardClose').onclick=()=>{closeChoreBoard();updateTakeovers()};
// PINs remain transient, masked and verified only by the existing server endpoint.
function updateChorePin(){
 const input=$('choreBoardPin');
 input.value=input.value.replace(/[^0-9]/g,'').slice(0,input.maxLength);
 input.disabled=choreBoardSaving;
 $('chorePinSubmit').disabled=choreBoardSaving||!input.validity.valid;
 $('chorePinCancel').disabled=choreBoardSaving;
 for(const key of $('chorePinForm').querySelectorAll('[data-chore-pin-key]'))key.disabled=choreBoardSaving;
}
function resetChorePinIdle(){
 clearTimeout(chorePinIdle);chorePinIdle=null;
 if($('chorePinDialog').open&&!choreBoardSaving)chorePinIdle=setTimeout(()=>closeChorePin(),120000);
}
function closeChorePin(restoreFocus=true){
 clearTimeout(chorePinIdle);chorePinIdle=null;
 const choice=choreBoardChoice;choreBoardChoice=null;
 $('choreBoardPin').value='';$('choreBoardStatus').textContent='';
 if($('chorePinDialog').open)$('chorePinDialog').close();
 updateChorePin();
 if(restoreFocus){
  renderChoreBoard();
  if(choice){const button=Array.from($('choreBoardList').querySelectorAll('[data-chore-task]')).find(b=>b.dataset.choreTask===choice.taskId&&b.dataset.choreMember===choice.memberId);if(button&&!button.disabled)button.focus()}
 }
}
$('choreBoardList').onclick=e=>{
 const b=e.target.closest('[data-chore-task]');if(!b||choreBoardSaving||choreBoardChoice||!choreBoardData)return;
 const t=choreBoardData.tasks.find(x=>x.id===b.dataset.choreTask&&x.memberId===b.dataset.choreMember&&x.status==='open');if(!t)return;
 choreBoardManual=true;choreBoardChoice={taskId:t.id,memberId:t.memberId,day:choreBoardData.day};
 $('chorePinTitle').textContent=t.title;$('choreBoardPin').value='';$('choreBoardStatus').textContent='';
 updateChorePin();$('chorePinDialog').showModal();$('choreBoardPin').focus();resetChorePinIdle();
};
$('chorePinForm').addEventListener('click',e=>{
 const key=e.target.closest('[data-chore-pin-key]');if(!key||choreBoardSaving||!choreBoardChoice)return;
 const input=$('choreBoardPin'),value=key.dataset.chorePinKey;
 input.value=value==='clear'?'':value==='backspace'?input.value.slice(0,-1):input.value.length<input.maxLength?input.value+value:input.value;
 $('choreBoardStatus').textContent='';updateChorePin();resetChorePinIdle();
});
$('choreBoardPin').addEventListener('input',()=>{$('choreBoardStatus').textContent='';updateChorePin();resetChorePinIdle()});
$('chorePinForm').addEventListener('keydown',resetChorePinIdle);
$('chorePinCancel').onclick=()=>{if(!choreBoardSaving)closeChorePin()};
$('chorePinDialog').addEventListener('cancel',e=>{e.preventDefault();if(!choreBoardSaving)closeChorePin()});
$('chorePinForm').onsubmit=async e=>{
 e.preventDefault();if(choreBoardSaving||!choreBoardChoice||!$('choreBoardPin').validity.valid)return;
 const choice=choreBoardChoice,generation=choreBoardGeneration,pin=$('choreBoardPin').value;
 $('choreBoardPin').value='';choreBoardSaving=true;updateChorePin();resetChorePinIdle();$('choreBoardStatus').textContent='Verifying PIN…';
 try{
  await syncRequest('chores/complete',{method:'POST',body:{...choice,pin}});
  if(generation!==choreBoardGeneration||choice!==choreBoardChoice)return;
  if(s.choreCompleteSound)void playReminderSound('complete');closeChorePin();await refreshChoreBoard();
 }catch(error){
  if(generation===choreBoardGeneration&&choice===choreBoardChoice)$('choreBoardStatus').textContent=error.message;
 }finally{
  choreBoardSaving=false;updateChorePin();resetChorePinIdle();
  if($('chorePinDialog').open)$('choreBoardPin').focus();
 }
};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('choresOverlay').hidden){e.preventDefault();if($('chorePinDialog').open){if(!choreBoardSaving)closeChorePin()}else closeChoreBoard()}});
setInterval(refreshChoreBoard,10000);setInterval(choreBoardTick,1000);refreshChoreBoard();

// Scheduled household announcements are fetched under the same display/account
// credentials as calendars. Only hashed occurrence keys are cached for deduplication.
function householdScopeKey(){return JSON.stringify([syncRole,syncAccountId,pairedDeviceToken,syncKey])}
function resetHouseholdScope(){
 const scope=householdScopeKey();if(scope===householdScope)return;
 householdScope=scope;householdGeneration++;householdBusy=false;householdOccasions=[];scheduledMessages=[];hideScheduledMessage();
}
async function refreshHouseholdFeed(){
 resetHouseholdScope();
 if(isProfilePreview||!syncIdentityKnown||syncRole==='none'||householdBusy||document.hidden)return;
 const generation=householdGeneration;householdBusy=true;
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
 try{
  let zone=displayClock.getZone();
  if(zone==='local'){try{zone=Intl.DateTimeFormat().resolvedOptions().timeZone}catch{zone='UTC'}}
  const data=await syncRequest('household-dates?zone='+encodeURIComponent(zone||'UTC'),{signal:controller.signal});
  if(generation!==householdGeneration||householdScopeKey()!==householdScope)return;
  const changed=JSON.stringify(householdOccasions)!==JSON.stringify(data.occasions||[]);
  householdOccasions=Array.isArray(data.occasions)?data.occasions:[];scheduledMessages=Array.isArray(data.messages)?data.messages:[];
  if(changed){replaceWidgetOnly('Birthdays & Holidays');replaceWidgetOnly('Calendar');replaceWidgetOnly('Mini Calendar',false);renderCalendarView();updateClockInfo()}
  scheduledMessageTick();
 }catch(error){if(generation===householdGeneration){scheduledMessages=[];if(error.status===401){householdOccasions=[];hideScheduledMessage();replaceWidgetOnly('Birthdays & Holidays');replaceWidgetOnly('Calendar');replaceWidgetOnly('Mini Calendar',false);renderCalendarView();updateClockInfo()}}}
 finally{clearTimeout(timeout);if(generation===householdGeneration)householdBusy=false}
}
function hideScheduledMessage(){
 scheduledActive=null;scheduledEnd=0;const overlay=$('scheduledMessageOverlay');if(overlay){overlay.hidden=true;overlay.innerHTML=''}
}
function scheduledBlocked(){return document.hidden||$('dlg')?.open||$('displayProfileDialog')?.open||document.body.classList.contains('remote-night-clock')||['tvPairOverlay','morningOverlay','eventReminderOverlay','choresOverlay'].some(id=>$(id)?.hidden===false)}
function scheduledMessageTick(){
 resetHouseholdScope();if(isProfilePreview||!syncIdentityKnown||syncRole==='none')return;
 const now=dashboardEpoch(),overlay=$('scheduledMessageOverlay');
 if(!overlay)return;
 if(scheduledActive){
  const live=takeoverCandidates();
  if(now>=scheduledEnd||scheduledBlocked()||(!scheduledActive.interruptLive&&(live.plex||live.games.length))){hideScheduledMessage();updateTakeovers()}
  else return;
 }
 if(scheduledBlocked())return;
 const history=reminderHistory(now),live=takeoverCandidates();
 const item=scheduledMessages.find(x=>x.expiresAt>now&&!history[reminderHash('scheduled:'+x.key)]&&(x.interruptLive||!live.plex&&!live.games.length));
 if(!item)return;
 rememberReminder(history,[reminderHash('scheduled:'+item.key)],now+2*86400000);
 scheduledActive=item;scheduledEnd=now+Math.max(15,Math.min(300,Number(item.duration)||30))*1000;
 const icons={message:'▤',birthday:'🎂',heart:'♥',star:'★',bell:'🔔',party:'🎉'};
 overlay.classList.toggle('event-reminder-banner',item.style==='banner');
 overlay.innerHTML='<div class="experience-dialog scheduled-message-dialog"><span class="scheduled-icon">'+esc(icons[item.icon]||'▤')+'</span><h2>'+esc(item.title)+'</h2><p>'+esc(item.message)+'</p><button id="scheduledDismiss" type="button">Dismiss</button></div>';
 overlay.style.setProperty('--message-accent',/^#[0-9a-f]{6}$/i.test(item.color)?item.color:'#38bdf8');overlay.hidden=false;updateTakeovers();if(s.familyMessageSound)void playReminderSound('message');
}
$('scheduledMessageOverlay').addEventListener('click',e=>{if(e.target.id==='scheduledDismiss'){hideScheduledMessage();updateTakeovers()}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&scheduledActive){hideScheduledMessage();updateTakeovers();e.preventDefault()}});
// Poll independently so settings conflicts, slow layout requests and failed feeds cannot stall delivery.
setInterval(refreshHouseholdFeed,10000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshHouseholdFeed()});
setInterval(scheduledMessageTick,1000);

// Failed issuer images never replace the stock symbol.
document.addEventListener("error",event=>{
 const image=event.target;
 if(!image?.matches?.("[data-stock-logo]"))return;
 image.hidden=true;
 const slot=image.closest('.ticker-logo');
 if(slot&&!slot.querySelector('.ticker-logo-fallback'))slot.hidden=true;
 if(slot&&!slot.closest('.ticker-probe')){
  const symbol=slot.closest('.ticker-card')?.getAttribute('aria-label');
  if(symbol){tickerLogoFailures.set(symbol,Date.now()+60000);if(tickerLogoFailures.size>100)tickerLogoFailures.delete(tickerLogoFailures.keys().next().value)}
  tickerSizingCache=null;measureTicker();
 }
},true);

// Automatic dashboard deployment: never invoke OS installation, reset or pairing operations.
const dashboardReleasePattern=/^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
function dashboardUpdateEligible(){
 return !isProfilePreview&&!!(pairedDeviceToken||syncKey)&&syncIdentityKnown&&syncRole==='display'&&!disconnectingDisplay;
}
function dashboardScreenSleeping(){
 const schedule=remoteScreenSchedule?.schedule;
 if(!schedule?.enabled)return false;
 const zone=schedule.zone==='inherit'?remoteScreenSchedule.effectiveZone:schedule.zone;
 try{
  const parts=new Intl.DateTimeFormat('en-GB',{...(zone&&zone!=='local'?{timeZone:zone}:{}),hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(dashboardNow());
  const time=parts.find(p=>p.type==='hour').value+':'+parts.find(p=>p.type==='minute').value;
  return schedule.wake<schedule.sleep?time<schedule.wake||time>=schedule.sleep:time>=schedule.sleep&&time<schedule.wake;
 }catch{return true}
}
function dashboardMaintenanceSafe(){
 try{
  if(Date.now()<nativeSettingsHoldUntil||homeOSSettingsButton?.disabled||$('dlg')?.open||$('displayProfileDialog')?.open||syncDirty||syncConflict||disconnectingDisplay)return false;
  if(['tvPairOverlay','pairingRestoreNotice','pairingBackupNotice','dashboardStartupNotice','morningOverlay','eventReminderOverlay','scheduledMessageOverlay','choresOverlay','sportsNotice','plexOverlay','gameTakeover'].some(id=>$(id)?.hidden===false))return false;
  const live=takeoverCandidates();return !live.plex&&!live.games.length&&(document.hasFocus()||dashboardScreenSleeping());
 }catch{return false}
}
function showNativeAlerts(alerts){
 let banner=$('nativeHealthAlert');
 const labels={temperature:'Device temperature high','root-storage':'OS storage low','shared-storage':'Shared storage low',wifi:'Weak Wi-Fi',undervoltage:'Device power issue',network:'Network disconnected',dashboard:'Dashboard health issue'};
 const messages=Array.isArray(alerts)?alerts.filter(a=>a&&Object.hasOwn(labels,a.code)).map(a=>labels[a.code]):[];
 if(!banner&&!messages.length)return;
 if(!banner){banner=document.createElement('div');banner.id='nativeHealthAlert';banner.setAttribute('role','status');banner.style.cssText='position:fixed;bottom:8px;right:8px;z-index:20;background:#392b15;color:#fff1c7;border:1px solid #bc8c42;border-radius:6px;padding:6px 12px;font-size:14px;pointer-events:none';document.body.append(banner)}
 banner.textContent=messages.join(' · ');banner.hidden=!messages.length||!dashboardMaintenanceSafe()||dashboardScreenSleeping();
}
function dashboardUpdateBlock(){
 if(document.hidden||document.body.classList.contains('remote-night-clock')||dashboardScreenSleeping())return 'sleeping';
 if(homeOSPrefs.enabled&&(!document.hasFocus()||Date.now()<nativeSettingsHoldUntil||homeOSSettingsButton?.disabled))return 'device-busy';
 if($('dlg')?.open||$('displayProfileDialog')?.open||syncDirty||syncConflict||disconnectingDisplay)return 'settings';
 if(['tvPairOverlay','pairingRestoreNotice','pairingBackupNotice','dashboardStartupNotice','morningOverlay','eventReminderOverlay','scheduledMessageOverlay','choresOverlay','sportsNotice'].some(id=>$(id)?.hidden===false))return 'busy';
 const live=takeoverCandidates();
 if(live.plex||live.games.length||$('plexOverlay')?.hidden===false||$('gameTakeover')?.hidden===false)return 'live';
 return '';
}
function updateDashboardReleaseState(target,state){
 if(dashboardUpdate.target===target&&dashboardUpdate.state===state)return;
 dashboardUpdate={target,state};
 // The next periodic heartbeat also sends the current state if a request is already in flight.
 if(pairedDeviceToken)heartbeatDisplay();
}
async function dashboardReleaseFetch(path,signal){
 // Same-origin only; no redirects or stale API/service-worker response used to approve a refresh.
 const r=await fetch(path,{cache:'no-store',credentials:'same-origin',redirect:'error',signal});
 if(!r.ok)throw Error('Release check unavailable');
 return r;
}
function dashboardReloadGuard(target,record=false){
 // Store only release identifiers; keep the marker across reloads, even if stale HTML is served.
 const key='dx-dashboard-refresh-attempts-v1',transition=DASHBOARD_VERSION+'>'+target;
 try{
  const raw=JSON.parse(sessionStorage.getItem(key)||'[]'),attempts=Array.isArray(raw)?raw.filter(x=>typeof x==='string'&&x.length<40).slice(-15):[];
  if(attempts.includes(transition))return false;
  if(record)sessionStorage.setItem(key,JSON.stringify([...attempts,transition]));
  return true;
 }catch{return false} // Without a durable per-tab guard, fail closed rather than risk a reload loop.
}
async function checkDashboardRelease(){
 if(!dashboardUpdateEligible()||dashboardUpdateBusy)return;
 dashboardUpdateBusy=true;dashboardUpdateLast=Date.now();
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 const credential=pairedDeviceToken||syncKey;
 let target='';
 try{
  const release=await (await dashboardReleaseFetch('/dashboard-version.json',controller.signal)).json();
  if(typeof release.version!=='string'||!dashboardReleasePattern.test(release.version))throw Error('Invalid release');
  target=release.version;
  if(target===DASHBOARD_VERSION){updateDashboardReleaseState('','current');return}
  if(!dashboardReloadGuard(target)){updateDashboardReleaseState(target,'refresh-required');return}
  const blocked=dashboardUpdateBlock();if(blocked){updateDashboardReleaseState(target,blocked);return}
  updateDashboardReleaseState(target,'checking');
  // Require the deployed frontend entry point, backend release and authenticated status to all be healthy.
  // Never use a manifest alone: during rolling deployment it may be newer than the API or HTML.
  const [health,html,identity]=await Promise.all([
   dashboardReleaseFetch('/api/calendar/health',controller.signal).then(r=>r.json()),
   dashboardReleaseFetch('/index.html',controller.signal).then(r=>r.text()),
   syncRequest('status',{signal:controller.signal})
  ]);
  if(health.ok!==true||health.configured!==true||health.dashboardVersion!==target||
     !html.includes('<meta name="digitaloxide-dashboard-version" content="'+target+'">')||
     identity.role!=='display'||identity.accountId!==syncAccountId){updateDashboardReleaseState(target,'server-not-ready');return}
  if(!dashboardUpdateEligible()||credential!==(pairedDeviceToken||syncKey))return;
  const nowBlocked=dashboardUpdateBlock();if(nowBlocked){updateDashboardReleaseState(target,nowBlocked);return}
  if(!dashboardReloadGuard(target,true)){updateDashboardReleaseState(target,'refresh-required');return}
  updateDashboardReleaseState(target,'reloading');
  // Keep the complete URL (including Home OS query preferences), local storage and native pair intact.
  location.reload();
 }catch{updateDashboardReleaseState(target||dashboardUpdate.target,'server-not-ready')}
 finally{clearTimeout(timer);dashboardUpdateBusy=false}
}
// Check once per minute, or retry a deferred deployment every 15 seconds. Delay startup checks
// until the dashboard has settled; the OS trial/boot and normal pairing paths remain independent.
const dashboardAutoRefreshStarted=Date.now();
setInterval(()=>{
 if(Date.now()-dashboardAutoRefreshStarted<60000)return;
 const interval=dashboardUpdate.target?15000:60000;
 if(Date.now()-dashboardUpdateLast>=interval)checkDashboardRelease();
},15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-dashboardAutoRefreshStarted>=60000&&Date.now()-dashboardUpdateLast>=15000)checkDashboardRelease()});

// Recovery works on existing OS builds, including DPMS implementations that
// never emit browser visibility events. New OS builds expose actual wake state.
function recoverWidgets(reason){
 if(isProfilePreview||document.hidden||recoveryNativeAwake===false||navigator.onLine===false||Date.now()-recoveryLastWake<30000)return;
 recoveryLastWake=Date.now();logRecovery(reason);
 for(const refresh of [refreshWeather,refreshStocks,refreshCalendars,refreshNFL,refreshMLB,refreshPlex,refreshHouseholdFeed,refreshNews,refreshSharedSync,()=>refreshVoyages(true)]){
  Promise.resolve().then(()=>refresh()).catch(()=>{});
 }
 if(photoConfigured())refreshPhotos(true);
 if(pairedDeviceToken)heartbeatDisplay();
}
function recoveryReloadGuard(record=false){
 try{
  const key='dx-photo-recovery-reload-v1',last=Number(sessionStorage.getItem(key)||0);
  if(!Number.isFinite(last)||last&&Date.now()-last<3600000)return false;
  if(record)sessionStorage.setItem(key,String(Date.now()));
  return true;
 }catch{return false}
}
function recoveryReloadSafe(){
 return dashboardUpdateEligible()&&!dashboardUpdateBusy&&!dashboardUpdate.target&&!dashboardUpdateBlock()&&
  recoveryNativeAwake!==false&&navigator.onLine!==false&&document.hasFocus()&&
  $('photoFrame')?.hidden!==false&&$('calendarOverlay')?.hidden!==false&&
  !plexRequestBusy&&!plexActive()&&!allFavoriteGames().some(x=>x.data.game?.status?.state==='live');
}
async function photoRecoveryFallback(){
 if(recoveryFallbackBusy||Date.now()-recoveryFallbackLast<60000||scheduleHeartbeatBusy||photoImageFailures<3||!photoFreshAfterFailure||!$('photoSlide')||!recoveryReloadSafe()||!recoveryReloadGuard())return;
 recoveryFallbackBusy=true;recoveryFallbackLast=Date.now();
 const scope=photoScope,credential=pairedDeviceToken||syncKey,controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
 try{
  const [health,identity]=await Promise.all([dashboardReleaseFetch('/api/calendar/health',controller.signal).then(r=>r.json()),syncRequest('status',{signal:controller.signal})]);
  if(health.ok!==true||health.configured!==true||health.dashboardVersion!==DASHBOARD_VERSION||identity.role!=='display'||identity.accountId!==syncAccountId)return;
  if(scope!==photoScope||credential!==(pairedDeviceToken||syncKey)||photoImageFailures<3||!recoveryReloadSafe()||!recoveryReloadGuard(true))return;
  logRecovery('dashboard-reload');
  await heartbeatDisplay();
  if(scope===photoScope&&credential===(pairedDeviceToken||syncKey)&&photoImageFailures>=3&&recoveryReloadSafe())location.reload();
 }catch{}finally{clearTimeout(timeout);recoveryFallbackBusy=false}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)recoverWidgets('browser-wake')});
window.addEventListener('online',()=>recoverWidgets('network-restored'));
window.addEventListener('focus',()=>{if(recoveryScheduledSleep||photoFailures)recoverWidgets('browser-wake')});
let recoveryTickAt=Date.now();
setInterval(()=>{
 const now=Date.now(),sleeping=dashboardScreenSleeping(),gap=now-recoveryTickAt;
 recoveryTickAt=now;
 if(recoveryScheduledSleep===true&&!sleeping)recoverWidgets('scheduled-wake');
 if(gap>30000)recoverWidgets('browser-wake');
 recoveryScheduledSleep=sleeping;
 if(isProfilePreview||document.hidden||navigator.onLine===false||recoveryNativeAwake===false)return;
 if(photoFailures&&photoRetryAt&&now>=photoRetryAt&&!photoBusy){
  if(photoImageFailures>=3&&photoFreshAfterFailure)photoRecoveryFallback();
  // A fresh album lookup can replace expired signed URLs. Back off on failures.
  refreshPhotos(true);
 }
},5000);

// Photo-frame mode is a presentation layer: the normal dashboard, health checks,
// pairing and background updates keep running. The server config is per device.
function frameScheduleActive(config,epoch,zone){
 if(!config?.enabled)return false;
 const part=new Intl.DateTimeFormat('en-US',{...(zone&&zone!=='local'?{timeZone:zone}:{}),weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(epoch);
 const day=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(part.find(x=>x.type==='weekday').value);
 const time=part.find(x=>x.type==='hour').value+':'+part.find(x=>x.type==='minute').value;
 const hours=d=>d===0||d===6?[config.weekendStart,config.weekendEnd]:[config.start,config.end];
 const [start,end]=hours(day),previous=(day+6)%7,[ps,pe]=hours(previous);
 return (config.weekdays.includes(day)&&(start<end?time>=start&&time<end:time>=start))||(config.weekdays.includes(previous)&&ps>pe&&time<pe);
}
function setPhotoFrame(value){
 if(!value?.config)return;
 const next=JSON.stringify(value);
 if(frameConfig&&next===frameConfig.serial)return;
 frameConfig={...value.config,serial:next};
 frameZone=frameConfig.zone==='inherit'?(s.cachedDisplayZoneOverride||homeOSPrefs.zone||value.effectiveZone||displayClock.getZone()):frameConfig.zone;
 framePauseUntil=0;frameManual=false;frameLast=0;
 if(!frameConfig.offlineCache){clearFrameCache();pruneFrameCaches()}
}
function frameEligible(){
 if(!frameConfig||!pairedDeviceToken||syncRole!=='display'||!syncIdentityKnown||isProfilePreview||disconnectingDisplay)return false;
 if(!frameImages().length)return false;
 if(Date.now()<framePauseUntil||document.hidden||dashboardScreenSleeping()||document.body.classList.contains('remote-night-clock')||Date.now()<nativeSettingsHoldUntil||$('dlg')?.open||$('displayProfileDialog')?.open)return false;
 if(['tvPairOverlay','pairingRestoreNotice','pairingBackupNotice','dashboardStartupNotice','morningOverlay','eventReminderOverlay','scheduledMessageOverlay','choresOverlay'].some(id=>$(id)?.hidden===false))return false;
 try{return frameManual||frameScheduleActive(frameConfig,dashboardEpoch(),frameZone)}catch{return false}
}
function frameWantsPresentation(){
 if(!frameEligible()||!frameImages().length)return false;
 const live=takeoverCandidates();
 return (!frameConfig.interruptSports||!live.games.length)&&(!frameConfig.interruptPlex||!live.plex);
}
function clearFrameCache(){
 const old=frameCacheScope;frameCacheScope='';
 if(old&&window.caches)caches.delete(old).catch(()=>{});
}
function pruneFrameCaches(keep=''){
 if(window.caches)caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('dx-photo-frame-')&&k!==keep).map(k=>caches.delete(k)))).catch(()=>{});
}
function resetFramePhoto(){
 frameGeneration++;frameLoading=false;frameIndex=-1;frameLast=0;frameCurrent='';frameRetry=0;
 const img=$('photoFrameImage');if(img)img.removeAttribute('src');
 if(frameURL){URL.revokeObjectURL(frameURL);frameURL=''}
}
async function framePhotoURL(url,scope){
 // A small opt-in, per-paired-display cache of readable image responses.
 // CORS-restricted images fall back to their normal URL; no API data is cached.
 if(!frameConfig.offlineCache||!window.caches||!window.crypto?.subtle||!window.TextEncoder)return {url,object:false};
 try{
  const paired=pairedDeviceToken;
  const key=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(paired+'|'+parsePhotoAlbum(s.photoAlbum)));
  if(paired!==pairedDeviceToken||scope!==frameScope||!frameConfig?.offlineCache)return {url,object:false};
  const name='dx-photo-frame-'+Array.from(new Uint8Array(key),x=>x.toString(16).padStart(2,'0')).join('');
  if(frameCacheScope&&frameCacheScope!==name)clearFrameCache();
  if(frameCacheScope!==name){frameCacheScope=name;pruneFrameCaches(name)}
  const cache=await caches.open(name),existing=await cache.match(url);
  if(existing)return {url:URL.createObjectURL(await existing.blob()),object:true};
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),4500);
  try{
   const response=await fetch(url,{mode:'cors',credentials:'omit',signal:controller.signal});
   if(!response.ok||!/^image\/(jpeg|png|webp|gif|avif)/i.test(response.headers.get('content-type')||''))return {url,object:false};
   const blob=await response.blob();
   if(blob.size>5*1024*1024||!blob.size)return {url,object:false};
   if(frameCacheScope===name&&frameConfig.offlineCache){
    const keys=await cache.keys();while(keys.length>=12)await cache.delete(keys.shift());
    await cache.put(url,new Response(blob,{headers:{'Content-Type':blob.type}}));
   }
   return {url:URL.createObjectURL(blob),object:true};
  }finally{clearTimeout(timeout)}
 }catch{return {url,object:false}}
}
async function loadFramePhoto(scope){
 const images=frameImages();if(!images.length||frameLoading)return;
 const next=frameConfig.order==='random'&&images.length>1?(frameIndex+1+Math.floor(Math.random()*(images.length-1)))%images.length:(frameIndex+1)%images.length;
 frameIndex=next;const src=images[next]?.url;if(!src)return;
 frameLoading=true;const generation=++frameGeneration;
 let resource;
 try{resource=images[next].library?{url:URL.createObjectURL(await libraryImage(images[next].id)),object:true}:await framePhotoURL(src,scope)}
 catch{if(generation===frameGeneration){frameLoading=false;frameRetry=Date.now()+2000}return}
 if(generation!==frameGeneration){if(resource.object)URL.revokeObjectURL(resource.url);return}
 const preload=new Image();let timeout;
 const finish=ok=>{
  clearTimeout(timeout);
  if(generation!==frameGeneration){if(resource.object)URL.revokeObjectURL(resource.url);return}
  frameLoading=false;
  if(!ok){if(resource.object)URL.revokeObjectURL(resource.url);frameRetry=Date.now()+5000;return}
  const img=$('photoFrameImage');img.src=resource.url;img.classList.remove('frame-fade');void img.offsetWidth;img.classList.add('frame-fade');
  if(frameURL)URL.revokeObjectURL(frameURL);frameURL=resource.object?resource.url:'';
  frameCurrent=src;frameLast=Date.now();frameRetry=0;
 };
 preload.onload=()=>finish(true);preload.onerror=()=>finish(false);
 timeout=setTimeout(()=>{preload.onload=preload.onerror=null;finish(false)},10000);preload.src=resource.url;
}
// Uploaded photos use immutable content IDs and a private per-pairing cache.
function frameAlbumSelection(){
 const c=frameConfig||{},a=c.albumSchedule;
 if(a?.enabled){
  const time=displayClock.format(dashboardNow(),{hour:'2-digit',minute:'2-digit',hourCycle:'h23'},'en-GB',frameZone);
  if(a.start<a.end?time>=a.start&&time<a.end:time>=a.start||time<a.end)return a;
 }
 return {albumIds:c.albumIds||[],includeIcloud:c.includeIcloud!==false};
}
function frameImages(){
 const selection=frameAlbumSelection(),photos=new Map(frameLibraryManifest.photos.map(p=>[p.id,p])),seen=new Set(),images=[];
 for(const id of selection.albumIds){
  const album=frameLibraryManifest.albums.find(a=>a.id===id);
  if(album?.source==='icloud'){for(const item of frameLinkedPhotos.get(id)?.photos||[]){if(seen.has(item.url))continue;seen.add(item.url);images.push(item)}continue}
  for(const photo of album?.photoIds||[]){
   if(seen.has(photo)||!photos.has(photo))continue;
   if(frameLibraryReport?.state==='offline'&&!frameLibraryCached.has(photo))continue;
   seen.add(photo);images.push({...photos.get(photo),url:'library:'+photo,library:true});
  }
 }
 if(frameConfig?.order==='newest')images.sort((a,b)=>b.created-a.created);
 if(selection.includeIcloud){const legacy=photoWidgetIds().length?(legacyFrameToken===parsePhotoAlbum(s.photoAlbum)?legacyFramePhotos:[]):photoData?.photos||[];images.push(...legacy.filter(p=>!seen.has(p.url)));}
 return images;
}
function clearLibraryCache(){
 frameLinkedPhotos.clear();frameLibraryGeneration++;frameLibraryCache=null;frameLibraryToken='';frameLibraryScope='';frameLibraryLast=0;frameLibraryManifest={albums:[],photos:[]};frameLibraryReport=null;frameLibraryPlan=new Set();frameLibraryCached=new Set();frameLibraryInflight.clear();
 if(window.caches)caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('dx-library-v1-')).map(k=>caches.delete(k)))).catch(()=>{});
}
const libraryCacheKey=id=>location.origin+'/.digitaloxide-private-photo/'+id;
async function libraryFetch(id,token){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{
  const response=await fetch('/api/calendar/dashboard-sync/photo-library/'+id,{cache:'no-store',credentials:'omit',headers:{'X-Digitaloxide-Device-Token':token},signal:controller.signal});
  if(!response.ok||response.headers.get('Content-Type')?.split(';')[0]!=='image/jpeg')throw Error('Photo unavailable');
  const blob=await response.blob();if(!blob.size||blob.size>2*1024*1024)throw Error('Invalid photo');
  return blob;
 }finally{clearTimeout(timer)}
}
async function libraryImage(id){
 const token=pairedDeviceToken,generation=frameLibraryGeneration,cache=frameLibraryCache;
 if(!token||!frameLibraryManifest.photos.some(p=>p.id===id))throw Error('Photo not assigned');
 const assertCurrent=()=>{if(generation!==frameLibraryGeneration||token!==pairedDeviceToken||!frameLibraryManifest.photos.some(p=>p.id===id))throw Error('Photo selection changed')};
 if(cache){const cached=await cache.match(libraryCacheKey(id)).catch(()=>null);assertCurrent();if(cached)return cached.blob()}
 if(frameLibraryInflight.has(id))return frameLibraryInflight.get(id);
 const pending=(async()=>{
  const blob=await libraryFetch(id,token);assertCurrent();
  if(cache&&frameLibraryPlan.has(id)){
   try{await cache.put(libraryCacheKey(id),new Response(blob,{headers:{'Content-Type':'image/jpeg'}}));assertCurrent();frameLibraryCached.add(id)}catch{}
  }
  return blob;
 })();
 frameLibraryInflight.set(id,pending);
 try{return await pending}finally{if(frameLibraryInflight.get(id)===pending)frameLibraryInflight.delete(id)}
}
async function syncFrameLibrary(){
 if(!frameConfig||!pairedDeviceToken||syncRole!=='display'||!syncIdentityKnown||isProfilePreview||disconnectingDisplay)return;
 const token=pairedDeviceToken,selected=[...new Set([...(frameConfig.albumIds||[]),...(frameConfig.albumSchedule?.enabled?frameConfig.albumSchedule.albumIds:[])])];
 if(frameLibraryToken&&frameLibraryToken!==token)clearLibraryCache();
 const scope=JSON.stringify([selected,frameConfig.cacheLimit||250]);
 if(frameLibraryScope!==scope){
  for(const id of frameLinkedPhotos.keys())if(!selected.includes(id))frameLinkedPhotos.delete(id);
  frameLibraryScope=scope;frameLibraryLast=0;frameLibraryGeneration++;frameLibraryInflight.clear();frameLibraryPlan=new Set();
  frameLibraryManifest={albums:frameLibraryManifest.albums.filter(a=>selected.includes(a.id)),photos:frameLibraryManifest.photos.filter(p=>frameLibraryManifest.albums.some(a=>selected.includes(a.id)&&a.photoIds.includes(p.id)))};
  frameLibraryCached=new Set([...frameLibraryCached].filter(id=>frameLibraryManifest.photos.some(p=>p.id===id)));
 }
 if(frameLibraryBusy||Date.now()-frameLibraryLast<30000)return;
 // Legacy configurations do not need a library connection until they select albums.
 if(!selected.length&&!frameLibraryToken){frameLibraryToken=token;if(window.caches)caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('dx-library-v1-')).map(k=>caches.delete(k)))).catch(()=>{});frameLibraryReport={state:'ready',cached:0,total:0,bytes:0};return;}
 frameLibraryBusy=true;frameLibraryLast=Date.now();frameLibraryToken=token;
 const generation=frameLibraryGeneration,current=()=>generation===frameLibraryGeneration&&token===pairedDeviceToken;
 const report=state=>{if(current())frameLibraryReport={state,cached:frameLibraryCached.size,total:frameLibraryManifest.photos.length,bytes:frameLibraryManifest.photos.filter(p=>frameLibraryCached.has(p.id)).reduce((n,p)=>n+p.bytes,0)}};
 try{
  if(window.caches&&window.crypto?.subtle&&!frameLibraryCache){
   try{
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
    if(!current())return;
    const name='dx-library-v1-'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
    const keys=await caches.keys();if(!current())return;
    await Promise.all(keys.filter(k=>k.startsWith('dx-library-v1-')&&k!==name).map(k=>caches.delete(k)));
    const cache=await caches.open(name);if(!current())return;frameLibraryCache=cache;
   }catch{}
  }
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  let result;try{result=await syncRequest('photo-library',{signal:controller.signal})}finally{clearTimeout(timer)}
  if(!current())return;
  if(!Array.isArray(result.albums)||!Array.isArray(result.photos))throw Error('Invalid photo library');
  frameLibraryManifest={albums:result.albums.filter(a=>selected.includes(a.id)&&Array.isArray(a.photoIds)),photos:result.photos.filter(p=>/^[a-f0-9]{64}$/.test(p.id)&&Number.isInteger(p.bytes)&&p.bytes>0&&p.bytes<=2*1024*1024)};
  const linked=frameLibraryManifest.albums.filter(a=>a.source==='icloud'),linkedIds=new Set(linked.map(a=>a.id));
  for(const id of frameLinkedPhotos.keys())if(!linkedIds.has(id))frameLinkedPhotos.delete(id);
  for(const a of linked){
   if(!current())return;
   const previous=frameLinkedPhotos.get(a.id);if(previous&&previous.token!==a.token)frameLinkedPhotos.delete(a.id);
   const c=new AbortController(),deadline=setTimeout(()=>c.abort(),20000);
   try{const feed=await linkedPhotoFeed(a.token,false,c.signal);if(current())frameLinkedPhotos.set(a.id,{token:a.token,photos:feed.photos})}catch(e){if(current()&&e.status===404)frameLinkedPhotos.delete(a.id)}finally{clearTimeout(deadline)}
  }
  if(!current())return;
  const ids=new Set(frameLibraryManifest.albums.flatMap(a=>a.photoIds));frameLibraryManifest.photos=frameLibraryManifest.photos.filter(p=>ids.has(p.id));
  const byId=new Map(frameLibraryManifest.photos.map(p=>[p.id,p]));
  let remaining=(frameConfig.cacheLimit||250)*1024*1024;frameLibraryPlan=new Set();
  for(const album of frameLibraryManifest.albums)for(const id of album.photoIds){
   const p=byId.get(id);if(p&&!frameLibraryPlan.has(id)&&p.bytes<=remaining){frameLibraryPlan.add(id);remaining-=p.bytes}
  }
  frameLibraryCached=new Set();
  const cache=frameLibraryCache;if(!cache){report('unsupported');return}
  // Only an authoritative successful manifest may prune deleted/removed photos.
  for(const req of await cache.keys()){
   if(!current())return;
   const id=new URL(req.url).pathname.split('/').pop();
   if(!frameLibraryPlan.has(id))await cache.delete(req);
   else frameLibraryCached.add(id);
  }
  report('syncing');
  for(const id of frameLibraryPlan){
   if(!current())return;
   if(!frameLibraryCached.has(id)){try{await libraryImage(id)}catch{if(current()){report('offline');return}}}
   report('syncing');
  }
  report(frameLibraryCached.size===frameLibraryManifest.photos.length?'ready':'limited');
 }catch(error){if(current()){if(error.status===401){clearLibraryCache();resetFramePhoto()}else report('offline')}}
 finally{frameLibraryBusy=false}
}
function photoFrameTick(){
 const overlay=$('photoFrame'),button=$('photoFrameButton');if(!overlay||!button)return;
 syncFrameLibrary();
 const selection=frameAlbumSelection();
 const icloud=parsePhotoAlbum(s.photoAlbum);if(frameIcloudScope!==icloud){frameIcloudScope=icloud;clearFrameCache()}
 const scope=JSON.stringify([selection.includeIcloud?parsePhotoAlbum(s.photoAlbum):'',selection.albumIds,frameLibraryManifest.albums,frameLibraryManifest.photos.map(p=>p.id),[...frameLinkedPhotos].map(([id,data])=>[id,data.photos.map(p=>p.url)])]);
 if(frameScope!==scope){frameScope=scope;resetFramePhoto()}
 button.hidden=!frameConfig||!pairedDeviceToken||syncRole!=='display'||!frameImages().length;
 const wanted=frameWantsPresentation();
 if(!wanted){overlay.hidden=true;if(!frameImages().length&&frameCurrent)resetFramePhoto();return}
 const config=frameConfig,now=dashboardNow();
 overlay.dataset.position=config.position;overlay.classList.toggle('frame-shade',config.shade);
 overlay.style.setProperty('--frame-scale',String(config.size/100));
 $('photoFrameImage').style.objectFit=config.fit;
 $('photoFrameClock').hidden=!config.clock;
 $('photoFrameDate').hidden=!config.date;
 $('photoFrameWeather').hidden=!config.temperature||!Number.isFinite(weather?.current?.temperature_2m);
 $('photoFrameClock').textContent=displayClock.format(now,{hour:'numeric',minute:'2-digit',hour12:(config.format==='inherit'?(homeOSPrefs.clockFormat||s.format):config.format)==='12'},'en-US',frameZone);
 $('photoFrameDate').textContent=displayClock.format(now,{weekday:'long',month:'long',day:'numeric'},'en-US',frameZone);
 $('photoFrameWeather').textContent=config.temperature&&weather?.current?Math.round(weather.current.temperature_2m)+'°'+s.unit:'';
 // Do not replace a usable photo with a blank screen while loading.
 overlay.hidden=!frameCurrent;
 if(!frameLoading&&Date.now()>=frameRetry&&(!frameCurrent||Date.now()-frameLast>=config.interval*1000))loadFramePhoto(scope);
}
function leavePhotoFrame(){
 frameManual=false;framePauseUntil=Date.now()+120000;$('photoFrame').hidden=true;
}
$('photoFrameButton').onclick=()=>{frameManual=true;framePauseUntil=0;photoFrameTick()};
$('photoFrame').addEventListener('click',leavePhotoFrame);
document.addEventListener('keydown',e=>{if(!$('photoFrame').hidden&&(e.key==='Escape'||e.key==='Enter'||e.key===' ')){leavePhotoFrame();e.preventDefault()}});
setInterval(photoFrameTick,1000);

$('calendarButton').addEventListener('click',()=>calendarOpen());
$('calendarClose').addEventListener('click',calendarClose);
$('calendarPrevious').addEventListener('click',()=>calendarViewMove(-1));
$('calendarNext').addEventListener('click',()=>calendarViewMove(1));
$('calendarToday').addEventListener('click',()=>{calendarAnchor=localDayKey(dashboardNow());calendarViewSignature='';calendarModeTick()});
$('calendarOverlay').addEventListener('click',e=>{
 const button=e.target.closest('[data-calendar-view],[data-calendar-day]');
 if(!button)return;
 if(button.dataset.calendarView)calendarView=button.dataset.calendarView;
 else{calendarAnchor=button.dataset.calendarDay;calendarView='agenda'}
 calendarViewSignature='';calendarModeTick();
 if(button.dataset.calendarDay)$('calendarOverlay').querySelector('[data-calendar-view=agenda]').focus();
});
$('grid').addEventListener('click',e=>{if(e.target.closest('[data-open-calendar]'))calendarOpen()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('calendarOverlay').hidden){e.preventDefault();calendarClose()}});
setInterval(calendarModeTick,1000);
calendarModeTick();
