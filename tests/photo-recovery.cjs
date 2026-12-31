const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
const section=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
let now=100000,queue=[],images=[],logs=[],fetches=[],reloads=0;
let img,caption,progress,card;
function newNode(){return {id:'photoSlide',alt:'Photo',dataset:{},isConnected:true,src:'',removeAttribute(){this.src=''},parentNode:{replaceChild(next,old){old.isConnected=false;next.isConnected=true;next.parentNode=old.parentNode;img=next}}}}
function resetDOM(){
 img=newNode();caption={textContent:'',parentElement:{hidden:true}};progress={textContent:''};
 card={dataset:{},querySelector:()=>({querySelector:()=>img})};
}
resetDOM();
class Image{constructor(){Object.assign(this,newNode());images.push(this)}}
let response={ok:true,json:async()=>({photos:[{url:'https://example.test/a',caption:'A'},{url:'https://example.test/b',caption:'B'}]})};
const storage=new Map();
const context=vm.createContext({
 Date:{now:()=>now},Math,JSON,Number,Promise,AbortController,Image,
 document:{hidden:false,hasFocus:()=>true,addEventListener(){}},
 window:{addEventListener(){}},navigator:{onLine:true},
 s:{photoAlbum:'AlbumToken123'},isProfilePreview:false,pairedDeviceToken:'device',syncKey:'',syncAccountId:'account',
 $:id=>({photoSlide:img,photoCaption:caption,photoProgress:progress,grid:{querySelector:()=>card},dlg:{open:false},photoFrame:{hidden:true},calendarOverlay:{hidden:true}})[id],
 browserFourCardActive:()=>true,parsePhotoAlbum:x=>x,
 setTimeout:f=>{queue.push(f);return queue.length},clearTimeout(){},setInterval(){},
 fetch:async(url)=>{fetches.push(url);return response},scheduleGridLayout(){},widget:()=>'',tab:'',
 console:{info:(...x)=>logs.push(x.at(-1))},recoveryNativeAwake:null,
 heartbeatDisplay:async()=>{},dashboardScreenSleeping:()=>false,dashboardUpdateEligible:()=>true,dashboardUpdateBusy:false,dashboardUpdate:{target:''},
 dashboardUpdateBlock:()=>'',scheduleHeartbeatBusy:false,
 plexRequestBusy:false,plexActive:()=>false,allFavoriteGames:()=>[],
 dashboardReleaseFetch:async()=>({json:async()=>({ok:true,configured:true,dashboardVersion:'4.15.8'})}),
 syncRequest:async()=>({role:'display',accountId:'account'}),DASHBOARD_VERSION:'4.15.8',
 sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
 location:{reload:()=>reloads++},
 refreshWeather(){},refreshStocks(){},refreshCalendars(){},refreshNFL(){},refreshMLB(){},refreshPlex(){},refreshHouseholdFeed(){},refreshNews(){},refreshSharedSync(){}
});
const run=code=>vm.runInContext(code,context);
run(section('let photoData=null','let frameIcloudScope=')+section('function resetPhotoScope(){','let lastDisplayDay')+section('function recoverWidgets(reason){','// Photo-frame mode is a presentation layer:'));
(async()=>{
 await run('refreshPhotos()');assert.equal(images.length,1);images.at(-1).onload();
 assert.equal(img.src,'https://example.test/a');assert.equal(caption.textContent,'A');
 run('photoIndex=1;updatePhotoSlide()');images.at(-1).onerror();
 assert.equal(img.src,'https://example.test/a');assert.equal(caption.textContent,'A');assert.equal(run('photoFailures'),1);
 run('updatePhotoSlide()');assert.equal(images.length,2,'retry backoff prevents render storms');
 now+=6000;
 await run('refreshPhotos(true)');assert.ok(fetches.at(-1).endsWith('&refresh=1'));images.at(-1).onload();
 assert.equal(run('photoFailures'),0);assert.equal(caption.textContent,'A');assert.ok(logs.includes('photo-restored'));
 // First failure with no usable photo shows error; a successful retry clears it immediately.
 run("s.photoAlbum='OtherAlbum';resetPhotoScope()");
 await run('refreshPhotos()');images.at(-1).onerror();assert.equal(caption.textContent,'Photo temporarily unavailable');
 now+=6000;await run('refreshPhotos(true)');images.at(-1).onload();assert.notEqual(caption.textContent,'Photo temporarily unavailable');
 // Ignore asynchronous completion from a prior album.
 run('photoIndex=0;updatePhotoSlide()');const stale=images.at(-1);
 run("s.photoAlbum='ThirdAlbum';resetPhotoScope()");if(stale.onload)stale.onload();assert.equal(img.src,'');
 // Timeouts do not leave a pending image forever.
 await run('refreshPhotos()');queue.at(-1)();assert.equal(run('photoFailures'),1);assert.equal(img.dataset.pendingSrc,undefined);
 // Full refresh is deliberately guarded, including live Sports and Plex,
 // hidden presentation modes, offline state, and same-tab cooldown.
 run('photoImageFailures=3;photoFreshAfterFailure=true');
 context.allFavoriteGames=()=>[{data:{game:{status:{state:'live'}}}}];
 await run('photoRecoveryFallback()');assert.equal(reloads,0);
 context.allFavoriteGames=()=>[];context.plexActive=()=>true;
 await run('photoRecoveryFallback()');assert.equal(reloads,0);
 context.plexActive=()=>false;context.navigator.onLine=false;
 await run('photoRecoveryFallback()');assert.equal(reloads,0);
 context.navigator.onLine=true;await run('photoRecoveryFallback()');assert.equal(reloads,1);
 now+=61000;await run('photoRecoveryFallback()');assert.equal(reloads,1);
 console.log('Photo recovery: retained image, backoff, URL refresh, error clearing, album isolation, timeout and guarded reload passed.');
 const {recordDashboardRecovery,healthHistory}=await import('../calendar-server/health-history.mjs');
 const device={};const event={id:'100-1-abc',code:'photo-restored'};
 assert.equal(recordDashboardRecovery(device,[event,{id:'100-2-xyz',code:'arbitrary secret'}],now),true);
 assert.equal(recordDashboardRecovery(device,[event],now+1),false);
 const history=healthHistory(device,'1h',now+1);assert.equal(history.events.length,1);
 assert.equal(history.events[0].label,'Photo card recovered');
 assert.equal(history.events[0].recoveryId,undefined);
 console.log('Recovery timeline: fixed codes, deduplication and private metadata passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
