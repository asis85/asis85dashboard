// Browser coverage for calendar presentation, device controls, rotation and data.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const base='http://dashboard.test',root=path.join(__dirname,'..');
const epoch=Date.parse('2026-12-30T18:00:00Z'),token='a'.repeat(64);
const settings={name:'Test',sportsNFL:false,sportsMLB:false,showUSHolidays:true,calendarWeekStart:'monday',miniCalendarView:'month',calendarEventColors:true,tvBrowserSlots:[{id:0,widgets:['Clock','Mini Calendar'],seconds:15},{id:1,widgets:['Weather'],seconds:0},{id:2,widgets:['Calendar'],seconds:0},{id:3,widgets:['Photos'],seconds:0}]};
const events=[{title:'Past event',date:'2026-12-04T15:00:00Z',source:'google',calendar:'Work'},{title:'Multi-day <trip>',date:'2026-12-29',day:'2026-12-29',endDay:'2027-01-01',allDay:true,source:'icloud',calendar:'Personal'},{title:'Midnight Pacific',date:'2026-12-31T07:30:00Z',source:'microsoft',calendar:'Work'}];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1366,height:768},serviceWorkers:'block',hasTouch:true}),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(()=>localStorage.setItem('dx-device-token','a'.repeat(64)));
  let releaseIdentity;const identityGate=new Promise(resolve=>{releaseIdentity=resolve});
  let controls={revision:1,calendarDisplayMode:'dashboard',calendarQuickAccess:true,calendarView:'month'},network=0;
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());let data={};
   if(u.pathname.startsWith('/api/calendar/')){
    const p=u.pathname.slice('/api/calendar'.length);
    if(p==='/dashboard-sync/status'){await identityGate;data={role:'display',accountId:'test',revision:1,initialized:true,effectiveTimeZone:'America/Los_Angeles',serverTime:epoch,deviceControls:controls};}
    else if(p==='/dashboard-sync/settings')data={revision:1,updatedAt:1,settings,effectiveTimeZone:'America/Los_Angeles',serverTime:epoch};
    else if(p==='/display/heartbeat')data={deviceId:'test',name:'Wall',controls};
    else if(p==='/dashboard-sync/calendar-grid'){
     network++;assert.equal(route.request().headers()['x-digitaloxide-device-token'],token);
     data={month:u.searchParams.get('month'),events,stale:false};
    }else if(p==='/dashboard-sync/calendar')data={events:events.slice(1)};
    else if(p==='/dashboard-sync/household-dates')data={occasions:[{title:'Birthday',date:'2026-12-30',calendar:true}],messages:[]};
    return route.fulfill({json:data});
   }
   if(u.origin!==base)return route.fulfill({status:503,body:''});
   const file=path.join(root,u.pathname==='/'?'index.html':u.pathname.slice(1));
   if(!fs.existsSync(file)||fs.statSync(file).isDirectory())return route.fulfill({status:404});
   return route.fulfill({path:file,contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.html')?'text/html':undefined});
  });
  await page.goto(base);
  await page.locator('#calendarButton').waitFor();
  assert.equal(await page.locator('#calendarButton').isDisabled(),true);
  releaseIdentity();
  await page.waitForFunction(()=>syncIdentityKnown&&syncRole==='display');
  await page.waitForFunction(()=>!document.getElementById('calendarButton').disabled);
  assert.equal(await page.locator('[data-widget="Mini Calendar"]').count(),0);
  await page.evaluate(()=>{browserTVSlide[0]=1;render();calendarModeTick()});
  const mini=page.locator('[data-widget="Mini Calendar"]');
  await mini.waitFor();
  await page.waitForFunction(()=>gridCalendarCache.get('2026-12')?.events.length===3);
  assert.equal(await mini.locator('.calendar-date-cell').count(),42);
  assert.equal(await mini.locator('.calendar-weekdays span').first().innerText(),'Mon');
  assert.equal(await mini.locator('.calendar-date-cell.current b').innerText(),'30');
  assert.equal(await mini.locator('.calendar-date-cell[aria-label*="Past event"] .calendar-dots i').count(),1);
  const miniBounds=await mini.evaluate(e=>({content:e.querySelector('.widget-content').getBoundingClientRect().bottom,grid:e.querySelector('.calendar-date-grid').getBoundingClientRect().bottom}));
  assert.ok(miniBounds.grid<=miniBounds.content+1);
  // Larger wall text and colored indicators must remain inside every date cell.
  await page.evaluate(()=>{s.viewingDistance='room';s.viewingScreenInches=14;render()});
  for(const [width,height] of [[1920,1080],[1366,768],[1024,600]]){
   await page.setViewportSize({width,height});await page.waitForTimeout(100);
   const dates=await mini.locator('.calendar-date-cell').evaluateAll(cells=>cells.map(c=>{const r=c.getBoundingClientRect(),b=c.querySelector('b').getBoundingClientRect();return {day:c.innerText,clipped:b.top<r.top-1||b.bottom>r.bottom+1||[...c.querySelectorAll('.calendar-dots i')].some(i=>i.getBoundingClientRect().bottom>r.bottom+1)}}));
   assert.ok(dates.every(d=>!d.clipped),JSON.stringify({width,height,dates}));
   assert.equal(await mini.locator('.calendar-date-cell.current b').evaluate(e=>getComputedStyle(e).color),'rgb(56, 189, 248)');
  }
  await page.setViewportSize({width:1366,height:768});
  assert.equal(network,1);
  await mini.locator('[data-open-calendar]').click();
  const overlay=page.locator('#calendarOverlay');
  await overlay.waitFor();
  assert.match(await overlay.locator('.calendar-grid-heading').innerText(),/December 2026/);
  assert.equal(await overlay.locator('[data-calendar-day="2026-12-30"]').getAttribute('aria-label').then(t=>t.includes('Midnight Pacific')),true);
  assert.equal(await overlay.locator('[data-calendar-day="2026-12-30"]').innerText().then(t=>t.includes('Multi-day <trip>')),true);
  assert.equal(await overlay.locator('[data-calendar-day="2027-01-01"]').innerText().then(t=>t.includes('Multi-day')),false);
  assert.equal(await overlay.locator('trip').count(),0);
  await page.locator('#calendarNext').click();
  await page.waitForFunction(()=>gridCalendarCache.has('2027-01'));
  assert.match(await overlay.locator('.calendar-grid-heading').innerText(),/January 2027/);
  await page.locator('#calendarToday').click();
  await page.locator('[data-calendar-view="week"]').click();
  assert.equal(await overlay.locator('.calendar-date-cell').count(),7);
  await page.locator('[data-calendar-day="2026-12-30"]').click();
  assert.equal(await overlay.locator('.calendar-agenda-face').count(),1);
  await page.keyboard.press('Escape');assert.equal(await overlay.isVisible(),false);
  // Device settings apply without reloading; takeover pauses but retains the selected calendar.
  controls={revision:2,calendarDisplayMode:'hybrid',calendarView:'month',calendarQuickAccess:false};
  await page.evaluate(()=>heartbeatDisplay());await overlay.waitFor();
  assert.equal(await page.locator('#calendarSidebar').isVisible(),true);
  assert.equal(await page.locator('#calendarButton').isVisible(),false);
  await page.evaluate(()=>{document.getElementById('plexOverlay').hidden=false;calendarModeTick()});
  assert.equal(await overlay.isVisible(),false);
  await page.evaluate(()=>{document.getElementById('plexOverlay').hidden=true;calendarModeTick()});await overlay.waitFor();
  controls={revision:3,calendarDisplayMode:'rotate',calendarView:'month',calendarRotateSeconds:120,calendarQuickAccess:true};
  await page.evaluate(()=>heartbeatDisplay());await page.waitForFunction(()=>calendarControl.mode==='rotate'&&document.getElementById('calendarOverlay').hidden);
  assert.equal(await overlay.isVisible(),false);
  await page.evaluate(()=>{calendarElapsed=120000;calendarModeTick()});await overlay.waitFor();
  await page.evaluate(()=>{calendarElapsed=120000;calendarModeTick()});assert.equal(await overlay.isVisible(),false);
  // Re-open and verify month grid stays in the viewport on all target sizes.
  await page.locator('#calendarButton').tap();await overlay.waitFor();
  for(const [width,height] of [[1920,1080],[1366,768],[1024,600],[390,844]]){
   await page.setViewportSize({width,height});
   const rect=await overlay.locator('.calendar-date-grid').boundingBox();
   assert.ok(rect.x>=0&&rect.y>=0&&rect.x+rect.width<=width+1&&rect.y+rect.height<=height+1,JSON.stringify({width,height,rect}));
  }
  assert.deepEqual(errors,[]);
  console.log('Calendar: opt-in rotating card, display-zone and all-day dates, event safety, month navigation, week/agenda, hybrid, Smart Takeover precedence, rotation, and responsive grid passed.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
