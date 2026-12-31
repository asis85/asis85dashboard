const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),base='https://dashboard.test',epoch=Date.parse('2026-12-28T19:00:00Z');
const config={enabled:true,weekdays:[0,1,2,3,4,5,6],start:'18:00',end:'22:00',weekendStart:'18:00',weekendEnd:'22:00',zone:'UTC',interval:10,fit:'contain',order:'sequential',clock:true,date:true,temperature:false,format:'24',position:'bottom-right',size:100,shade:true,interruptSports:true,interruptPlex:true,offlineCache:false};
const jpeg=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAADAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwBKKKK+qPgj/9k=','base64');
const albumId='b'.repeat(24),photoIds=['c'.repeat(64),'d'.repeat(64)];
const img='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYhsAAAAASUVORK5CYII=';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},serviceWorkers:'block',hasTouch:true}),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(()=>localStorage.setItem('dx-device-token','a'.repeat(64)));
  let schedule=null,refreshFail=false,libraryOffline=false,libraryDownloads=0,libraryEnabled=false,libraryRemoved=false;
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname.startsWith('/api/calendar/')){
    const p=u.pathname.slice('/api/calendar'.length);let data={};
    if(p==='/dashboard-sync/status')data={role:'display',accountId:'test',revision:1,initialized:true,effectiveTimeZone:'UTC',serverTime:epoch};
    else if(p==='/dashboard-sync/settings')data={revision:1,updatedAt:1,settings:{name:'Test',photoAlbum:'abcdefgh',sportsNFL:false,sportsMLB:false,widgets:['Clock','Photos'],hidden:[]},effectiveTimeZone:'UTC',serverTime:epoch};
    else if(p==='/display/heartbeat')data={deviceId:'test',name:'Wall',controls:{revision:1},photoFrame:{revision:1,config,effectiveZone:'UTC'},screenSchedule:schedule};
    else if(p==='/dashboard-sync/photo-library'){
     if(libraryOffline)return route.fulfill({status:503,json:{error:'offline'}});
     const ids=libraryRemoved?photoIds.slice(1):photoIds;
     data={albums:libraryEnabled?[{id:albumId,photoIds:ids}]:[],photos:libraryEnabled?ids.map((id,i)=>({id,bytes:jpeg.length,created:i})):[]};
    }else if(p.startsWith('/dashboard-sync/photo-library/')){
     if(libraryOffline)return route.fulfill({status:503});
     assert.equal(route.request().headers()['x-digitaloxide-device-token'],'a'.repeat(64));libraryDownloads++;
     return route.fulfill({contentType:'image/jpeg',body:jpeg});
    }
    else if(p==='/photos/icloud'){if(refreshFail)return route.fulfill({status:503,json:{error:'offline'}});data={photos:[{url:base+'/photo1.png'},{url:base+'/photo2.png'}]};}
    return route.fulfill({json:data});
   }
   if(/^\/photo\d\.png$/.test(u.pathname))return route.fulfill({contentType:'image/png',body:Buffer.from(img,'base64')});
   if(u.origin!==base)return route.fulfill({status:503,body:''});
   const file=path.join(root,u.pathname==='/'?'index.html':u.pathname.slice(1));
   if(!fs.existsSync(file)||fs.statSync(file).isDirectory())return route.fulfill({status:404});
   return route.fulfill({path:file,contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.html')?'text/html':undefined});
  });
  await page.goto(base);
  await page.locator('#photoFrame').waitFor({timeout:20000});
  assert.match(await page.locator('#photoFrameClock').innerText(),/19:00/);
  assert.match(await page.locator('#photoFrameDate').innerText(),/Monday, December 28/);
  assert.equal(await page.locator('#photoFrameImage').evaluate(e=>e.style.objectFit),'contain');
  assert.equal(await page.locator('#photoFrame').getAttribute('data-position'),'bottom-right');
  const first=await page.locator('#photoFrameImage').getAttribute('src');
  await page.evaluate(()=>{frameLast=0;photoFrameTick()});
  await page.waitForFunction(old=>document.getElementById('photoFrameImage').getAttribute('src')!==old,first);
  refreshFail=true;await page.evaluate(()=>refreshPhotos());assert.equal(await page.locator('#photoFrame').isVisible(),true);
  await page.locator('#photoFrame').click();assert.equal(await page.locator('#photoFrame').isVisible(),false);
  await page.locator('#photoFrameButton').tap();await page.locator('#photoFrame').waitFor();
  await page.evaluate(()=>{document.getElementById('scheduledMessageOverlay').hidden=false;photoFrameTick()});
  assert.equal(await page.locator('#photoFrame').isVisible(),false);
  await page.evaluate(()=>{document.getElementById('scheduledMessageOverlay').hidden=true;photoFrameTick()});
  await page.locator('#photoFrame').waitFor();
  schedule={schedule:{enabled:true,wake:'06:00',sleep:'18:00',zone:'UTC'},effectiveZone:'UTC'};
  await page.evaluate(async()=>{await heartbeatDisplay();photoFrameTick()});
  await page.waitForFunction(()=>document.getElementById('photoFrame').hidden);
  schedule=null;libraryEnabled=true;Object.assign(config,{includeIcloud:false,albumIds:[albumId],cacheLimit:100,albumSchedule:{enabled:false,start:'18:00',end:'22:00',includeIcloud:false,albumIds:[]}});
  await page.evaluate(async()=>{await heartbeatDisplay();photoFrameTick()});
  await page.waitForFunction(()=>frameLibraryReport?.state==='ready'&&frameLibraryReport.cached===2,{},{timeout:20000});
  await page.locator('#photoFrame').waitFor();
  assert.equal(libraryDownloads,2);
  // Cache survives a normal dashboard restart; the manifest is fetched but images are not.
  await page.reload();await page.waitForFunction(()=>frameLibraryReport?.state==='ready'&&frameLibraryReport.cached===2,{},{timeout:20000});
  await page.locator('#photoFrame').waitFor();assert.equal(libraryDownloads,2);
  libraryOffline=true;
  await page.evaluate(async()=>{frameLibraryLast=0;await syncFrameLibrary();frameLast=0;photoFrameTick()});
  await page.waitForFunction(()=>frameLibraryReport?.state==='offline');
  const current=await page.locator('#photoFrameImage').getAttribute('src');
  await page.evaluate(()=>{frameLast=0;photoFrameTick()});
  await page.waitForFunction(old=>document.getElementById('photoFrameImage').getAttribute('src')!==old,current);
  assert.equal(libraryDownloads,2);
  // The next successful manifest removes deleted photos from the cache.
  libraryOffline=false;libraryRemoved=true;await page.evaluate(async()=>{frameLibraryLast=0;await syncFrameLibrary()});
  await page.waitForFunction(()=>frameLibraryReport?.state==='ready'&&frameLibraryReport.cached===1);
  assert.equal(await page.evaluate(async()=> (await frameLibraryCache.keys()).length),1);
  // The display changes palettes at local civil time without a reload,
  // preserving the card DOM and explicit per-card appearance overrides.
  const colors=await page.evaluate(()=>{
   localStorage.setItem('dx-palette-test','unchanged');
   const A=DigitaloxideAppearance;
   const appearance={...A.defaults(A.preset('digitaloxide')),source:'palette',palette:'forest',schedule:{enabled:true,dayStart:'06:00',nightStart:'20:00',dayPalette:'arctic',nightPalette:'night-vision'}};
   applyRemoteControls({revision:lastDeviceRevision+1,displayAppearance:appearance});
   s.cardAppearance={'0':{textColor:'#fedcba'}};
   render();
   const first=document.querySelector('[data-tv-slot="0"]');
   const signature=()=>({bg:document.body.style.getPropertyValue('--tv-profile-bg'),fg:document.body.style.getPropertyValue('--tv-profile-fg'),accent:document.body.style.getPropertyValue('--dashboard-accent'),card:first.style.getPropertyValue('--slot-fg')});
   displayClock.sync(Date.parse('2026-12-28T19:59:58Z'),displayClock.mono());refreshScheduledAppearance();
   const day=signature();
   displayClock.sync(Date.parse('2026-12-28T20:00:00Z'),displayClock.mono());refreshScheduledAppearance();
   const night=signature();
   return {day,night,same:first===document.querySelector('[data-tv-slot="0"]'),cached:JSON.parse(localStorage.getItem('dxhome')).cachedDisplayAppearance,marker:localStorage.getItem('dx-palette-test')};
  });
  assert.deepEqual(colors.day,{bg:'#101e30',fg:'#edf6ff',accent:'#bae6fd',card:'#fedcba'});
  assert.deepEqual(colors.night,{bg:'#080000',fg:'#f8b1a7',accent:'#ef6464',card:'#fedcba'});
  assert.equal(colors.same,true);assert.equal(colors.cached.schedule.enabled,true);assert.equal(colors.marker,'unchanged');
  assert.deepEqual(errors,[]);
  console.log('Photo frame browser test passed: schedule, clock, rotation, manual exit, interruption and sleep.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
