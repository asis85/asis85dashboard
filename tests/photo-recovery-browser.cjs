const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),base='https://dashboard.test',token='a'.repeat(64);
const epoch=Date.parse('2026-12-31T18:00:00Z'),pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYhsAAAAASUVORK5CYII=','base64');
const settings={name:'Wall',photoAlbum:'FixtureAlbum123',photoInterval:'60',sportsNFL:false,sportsMLB:false,widgets:['Clock','Photos','Calendar','Weather'],hidden:[],tvBrowserSlots:['Clock','Photos','Calendar','Weather'].map((name,id)=>({id,widgets:[name],seconds:0}))};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},hasTouch:true,serviceWorkers:'block'});
  const errors=[];let fail=false,freshRequests=0,photoRequests=0;
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(({token,settings})=>{localStorage.setItem('dx-device-token',token);localStorage.setItem('dxhome',JSON.stringify(settings))},{token,settings});
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url()),p=u.pathname.slice('/api/calendar'.length);let data={};
   if(u.pathname.startsWith('/api/calendar/')){
    if(p==='/dashboard-sync/status')data={role:'display',accountId:'test',revision:1,initialized:true,effectiveTimeZone:'UTC',serverTime:epoch};
    else if(p==='/dashboard-sync/settings')data={revision:1,updatedAt:1,settings,effectiveTimeZone:'UTC',serverTime:epoch};
    else if(p==='/display/heartbeat')data={deviceId:'test',name:'Wall',controls:{revision:1}};
    else if(p==='/photos/icloud'){
     photoRequests++;if(u.searchParams.get('refresh')==='1')freshRequests++;
     data={photos:[{url:base+'/good.png',caption:'Last good'},{url:base+'/next.png',caption:'Next image'}]};
    }
    return route.fulfill({json:data});
   }
   if(u.pathname==='/good.png'||u.pathname==='/next.png')return fail&&u.pathname==='/next.png'?route.fulfill({status:403}):route.fulfill({contentType:'image/png',body:pixel,headers:{'Cache-Control':'no-store'}});
   if(u.origin!==base)return route.fulfill({status:503,body:''});
   const file=path.join(root,u.pathname==='/'?'index.html':u.pathname.slice(1));
   if(!fs.existsSync(file)||fs.statSync(file).isDirectory())return route.fulfill({status:404});
   return route.fulfill({path:file,contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.html')?'text/html':undefined});
  });
  await page.goto(base);
  await page.waitForFunction(()=>document.getElementById('photoSlide')?.naturalWidth>0);
  assert.equal(await page.locator('#photoCaption').textContent(),'Last good');
  fail=true;
  await page.evaluate(()=>{photoIndex=1;updatePhotoSlide()});
  await page.waitForFunction(()=>photoImageFailures>0);
  assert.equal(await page.locator('#photoCaption').textContent(),'Last good');
  assert.match(await page.locator('#photoSlide').getAttribute('src'),/good.png$/);
  fail=false;
  // Force the retry deadline instead of waiting for the wall-clock period.
  await page.evaluate(()=>{photoRetryAt=Date.now()-1});
  await page.waitForFunction(()=>photoFailures===0,{},{timeout:15000});
  assert.ok(freshRequests>0);assert.ok(photoRequests>1);
  assert.ok(await page.locator('#photoSlide').evaluate(el=>el.naturalWidth>0));
  assert.notEqual(await page.locator('#photoCaption').textContent(),'Photo temporarily unavailable');
  const before=freshRequests;
  await page.evaluate(()=>{recoveryLastWake=0;window.dispatchEvent(new Event('online'))});
  await page.waitForFunction(()=>recoveryLastWake>0);
  await page.waitForTimeout(1000);
  assert.ok(freshRequests>before);
  assert.deepEqual(errors,[]);
  console.log('Chromium photo card: failed image retains old pixels and caption; retry and network wake refresh work.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
