const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),base='https://dashboard.test',epoch=Date.parse('2026-12-28T19:00:00Z');
const config={enabled:true,weekdays:[0,1,2,3,4,5,6],start:'18:00',end:'22:00',weekendStart:'18:00',weekendEnd:'22:00',zone:'UTC',interval:10,fit:'contain',order:'sequential',clock:true,date:true,temperature:false,format:'24',position:'bottom-right',size:100,shade:true,interruptSports:true,interruptPlex:true,offlineCache:false};
const img='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYhsAAAAASUVORK5CYII=';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},serviceWorkers:'block'}),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(()=>localStorage.setItem('dx-device-token','a'.repeat(64)));
  let schedule=null,refreshFail=false;
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname.startsWith('/api/calendar/')){
    const p=u.pathname.slice('/api/calendar'.length);let data={};
    if(p==='/dashboard-sync/status')data={role:'display',accountId:'test',revision:1,initialized:true,effectiveTimeZone:'UTC',serverTime:epoch};
    else if(p==='/dashboard-sync/settings')data={revision:1,updatedAt:1,settings:{name:'Test',photoAlbum:'abcdefgh',sportsNFL:false,sportsMLB:false,widgets:['Clock','Photos'],hidden:[]},effectiveTimeZone:'UTC',serverTime:epoch};
    else if(p==='/display/heartbeat')data={deviceId:'test',name:'Wall',controls:{revision:1},photoFrame:{revision:1,config,effectiveZone:'UTC'},screenSchedule:schedule};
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
  await page.locator('#photoFrameButton').click();await page.locator('#photoFrame').waitFor();
  await page.evaluate(()=>{document.getElementById('scheduledMessageOverlay').hidden=false;photoFrameTick()});
  assert.equal(await page.locator('#photoFrame').isVisible(),false);
  await page.evaluate(()=>{document.getElementById('scheduledMessageOverlay').hidden=true;photoFrameTick()});
  await page.locator('#photoFrame').waitFor();
  schedule={schedule:{enabled:true,wake:'06:00',sleep:'18:00',zone:'UTC'},effectiveZone:'UTC'};
  await page.evaluate(async()=>{await heartbeatDisplay();photoFrameTick()});
  await page.waitForFunction(()=>document.getElementById('photoFrame').hidden);
  assert.deepEqual(errors,[]);
  console.log('Photo frame browser test passed: schedule, clock, rotation, manual exit, interruption and sleep.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
