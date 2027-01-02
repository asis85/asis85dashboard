// Run with Playwright installed: node tests/browser-layout.cjs
// CHROMIUM_PATH may point to a local Chromium installation.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const layout=require('../dashboard-layout');
const base='http://dashboard.test';
const compatibilityDir=process.env.DX_COMPAT_TEST_DIR;
const profileId='a'.repeat(24);
const publisherLogo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYhsAAAAASUVORK5CYII=';
const user={id:'admin',username:'test-admin',role:'system-admin'};
const testTime=new Date('2026-12-16T16:00:00Z');
const events=[{title:'Calendar test event',date:new Date(testTime.getTime()+30*60*1000).toISOString()}];
const config={zip:'10001',place:{name:'New York, New York',lat:40.75,lon:-73.99},dashboardTitle:'Example Home',dashboardSubtitle:'Living room',dashboardSubtitleVisible:true,name:'Example User',theme:'dark',widgets:layout.names,hidden:[],tvSlots:layout.positions.map((_,id)=>({id,widgets:[['Clock','Weather','Calendar','Photos'][id]],seconds:0})),tvBrowserStyle:false,bottomStripEnabled:true,bottomStripMode:'both',bottomStripSeconds:10,bottomStripHeight:14,stockTickerMovement:'rotate',stockTickerStyle:'compact',eventReminderEnabled:true,eventReminderLead:'30',eventReminderSeconds:'15',clockInfoLeft:'event',stockSymbols:'AAPL,MSFT,NVDA,AMZN,GOOG,TSLA',sportsNFL:false,sportsMLB:false};
const quotes=config.stockSymbols.split(',').map((symbol,i)=>({symbol,currency:'USD',price:100+i,previous:98+i,openPrice:99+i,state:'REGULAR',name:'Example '+symbol,logoAvailable:true,chart:[98,99,100+i]}));
let savedSettings,previewSettings,pairedRequest,plexPlayback=null,pairedNight=false;
const voyageToken='mvbcc_fixture.'+'a'.repeat(64),voyageEndpoint='https://myvoyageboard.com/api/dashboard-feed.php?timezone=America%2FLos_Angeles';
const fixtureVoyages=[{name:'Alaska Adventure',ship:'Norwegian Aqua',startDate:'2031-08-01',port:'Seattle'},{name:'Caribbean Voyage',ship:'Norwegian Bliss',startDate:'2031-09-01',port:'Miami'}];
let voyageFixture={connected:false,status:'not_connected',stale:false,lastSuccessfulSync:null,voyages:[],voyage:null,endpoint:''};
let choresFixture={day:'2026-12-16',members:[],tasks:[],schedule:null};
let householdFixture={occasions:[],messages:[]};
let familyFixture={messages:[],trackingCandidates:[],stale:false,errors:{}};
const photoAlbums=[{id:'c'.repeat(24),name:'Family iCloud',source:'icloud',token:'AlbumFixture123',photoIds:[],coverId:null},{id:'d'.repeat(24),name:'Bandit uploads',photoIds:[],coverId:null}];
const profile={id:profileId,name:'Living room',settings:config,appearance:{backgroundColor:'#07111F',textColor:'#EDF6FF'},revision:1};
async function fixtures(page,role='admin',withWeather=false,timeFixture=null){
 const errors=[];page.on('pageerror',err=>errors.push(String(err)));
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(withWeather&&url.hostname==='api.open-meteo.com')return route.fulfill({json:{
   current:{temperature_2m:49,apparent_temperature:44,relative_humidity_2m:85,weather_code:3},
   daily:{time:['2026-12-18','2026-12-19','2026-12-20','2026-12-21','2026-12-22','2026-12-23','2026-12-24'],weather_code:[3,73,73,61,45,3,61],temperature_2m_max:[51,44,36,40,36,42,42],temperature_2m_min:[43,33,32,31,27,27,34],precipitation_probability_max:[85,62,65,25,24,62,73],sunrise:['2026-12-18T07:53:00'],sunset:['2026-12-18T16:23:00']}
  }});
  if(withWeather&&url.hostname==='api.weather.gov')return route.fulfill({json:{features:[]}});
  if(url.hostname==='myvoyageboard.com'&&url.pathname.startsWith('/ship-photo/'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="350"><rect width="800" height="350" fill="#1576a5"/></svg>'});
  if(url.origin!==base)return route.fulfill({status:503,contentType:'application/json',body:'{}'});
  if(url.pathname.startsWith('/api/calendar/')){
   const p=url.pathname.slice('/api/calendar'.length),method=route.request().method();
   let body={};
   if(p==='/status')body={authenticated:role==='admin',configured:true,user,connected:[]};
   else if(p==='/account/time-zone')body={timeZone:'local',timeZones:['America/Los_Angeles','America/New_York'],serverTime:+testTime};
   else if(p==='/dashboard-sync/status')body={role,initialized:true,revision:1,accountId:'admin',...(timeFixture?{effectiveTimeZone:timeFixture.zone,displayTimeZone:timeFixture.override||null,serverTime:timeFixture.epoch}:{}),...(role==='display'?{deviceControls:{revision:1,layoutMode:'minimal',compactSpacing:true,nightClock:pairedNight,showSettingsButton:timeFixture?.showSettingsButton===true,showFullscreenButton:false,showNightButton:timeFixture?.showNightButton===true,...(timeFixture?.layoutSchedule?{layoutSchedule:timeFixture.layoutSchedule}: {})}}:{})};
   else if(p==='/dashboard-sync/settings'){
    if(method==='PUT')savedSettings=route.request().postDataJSON().settings;
    body={initialized:true,revision:1,updatedAt:1,settings:savedSettings||config,...(timeFixture?{effectiveTimeZone:timeFixture.zone,displayTimeZone:timeFixture.override||null,serverTime:timeFixture.epoch}:{})};
   }else if(p.endsWith('/news')&&timeFixture?.enforceNewsEnabled&&!(await import('../calendar-server/news.mjs')).newsEnabled(savedSettings||config))body={articles:[],unavailableCategories:[],stale:false};
   else if(p.endsWith('/news'))body={articles:[{title:'Technology headline <example>',source:'Example publisher',category:'technology',logoIndex:0,url:'https://news.google.com/rss/articles/test1',publishedAt:testTime.getTime()-60000},{title:'Cruise headline',source:'Travel publisher',category:'travel',url:'https://news.google.com/rss/articles/test2',publishedAt:testTime.getTime()-120000},{title:'Western Washington forecast',source:'KING 5',category:'rss',categoryLabel:'Local News',logoIndex:0,url:'https://www.king5.com/article',publishedAt:testTime.getTime()-180000}],publisherLogos:[publisherLogo],updatedAt:testTime.getTime(),unavailableCategories:[],stale:false};
   else if(p==='/integrations/myvoyageboard'||p==='/integrations/myvoyageboard/refresh'){
    if(method==='PUT'){
     assert.deepEqual(route.request().postDataJSON(),{endpoint:voyageEndpoint,token:voyageToken});
     voyageFixture={connected:true,status:'connected',stale:false,lastSuccessfulSync:Date.now(),lastAttempt:Date.now(),voyages:fixtureVoyages,voyage:fixtureVoyages[0],endpoint:voyageEndpoint,error:''};
    }else if(method==='DELETE')voyageFixture={connected:false,status:'not_connected',stale:false,lastSuccessfulSync:null,voyages:[],voyage:null,endpoint:''};
    body=voyageFixture;
   }else if(p.endsWith('/myvoyageboard')){const {endpoint,...safe}=voyageFixture;body={...safe,accountId:'admin'}}
   else if(p==='/integrations/plex')body={configured:true,source:{plexConfigured:true},sessions:[],history:[]};
   else if(p==='/dashboard-sync/plex'||p.endsWith('/plex'))body={playback:plexPlayback};
   else if(p.endsWith('/family-calendar'))body=familyFixture;
   else if(p==='/dashboard-sync/household-dates')body=householdFixture;
   else if(p==='/dashboard-sync/chores')body=choresFixture;
   else if(p==='/dashboard-sync/chores/complete'){const data=route.request().postDataJSON();assert.equal(data.pin,'123456');choresFixture.tasks.find(t=>t.id===data.taskId).status='complete';body={ok:true}}
   else if(p==='/dashboard-sync/calendar'||p==='/events')body={events};
   else if(p==='/photo-library')body={albums:photoAlbums,photos:[],bytes:0,limits:{bytes:524288000},storage:{usedBytes:0,limitBytes:524288000}};
   else if(p==='/dashboard-sync/widget-photo-library')body={albums:photoAlbums.filter(a=>(url.searchParams.get('albums')||'').split(',').includes(a.id)),photos:[]};
   else if(p==='/photos/icloud')body={name:'Family iCloud',photos:[{url:publisherLogo,caption:'Fixture photo'}]};
   else if(p==='/dashboard-profiles')body={profiles:[profile]};
   else if(p==='/dashboard-profiles/draft-preview'&&method==='POST'){previewSettings=route.request().postDataJSON().settings;body={previewId:'b'.repeat(32)}}
   else if(p.startsWith('/dashboard-profiles/draft-preview/'))body={name:'Draft',settings:previewSettings||config,appearance:profile.appearance};
   else if(p==='/display/devices')body={devices:timeFixture?.devices||[]};
   else if(p.endsWith('/dashboard-preview')&&method==='POST'){timeFixture.slotPreview=route.request().postDataJSON();previewSettings={...profile.settings,browserLayoutMode:timeFixture.slotPreview.layout==='default'?profile.settings.browserLayoutMode:timeFixture.slotPreview.layout};body={previewId:'b'.repeat(32),width:1920,height:1200}}
   else if(p.endsWith('/dashboard-test')){const target=timeFixture.devices.find(d=>p==='/display/devices/'+encodeURIComponent(d.id)+'/dashboard-test');const data=route.request().postDataJSON();if(method==='POST'){timeFixture.requestedTest=data;target.displayTest={id:'abc',state:'pending',profileName:'Work',durationSeconds:data.durationSeconds,serverTime:+testTime}}else{timeFixture.endedTest=data;target.displayTest={...target.displayTest,state:'cancelled'}}body={displayTest:target.displayTest}}
   else if(p.endsWith('/layout-schedule/apply')&&method==='POST'){const data=route.request().postDataJSON();timeFixture.appliedSchedule=data;const target=timeFixture.devices.find(d=>p==='/display/devices/'+encodeURIComponent(d.id)+'/layout-schedule/apply');body={schedule:target.controls.layoutSchedule,revision:data.revision+1};target.controls.layoutScheduleRevision=body.revision}
   else if(p.endsWith('/layout-schedule')&&method==='PUT'){const data=route.request().postDataJSON();timeFixture.savedSchedule=data;body={schedule:data.schedule,revision:data.revision+1};const target=timeFixture.devices?.find(d=>p==='/display/devices/'+encodeURIComponent(d.id)+'/layout-schedule');if(target)target.controls={...target.controls,layoutSchedule:body.schedule,layoutScheduleRevision:body.revision}}
   else if(p==='/display/pair/approve'){pairedRequest=route.request().postDataJSON();body={device:{name:pairedRequest.name,profileId:pairedRequest.profileId,profileName:profile.name}};}
   else if(p==='/public/stock-logo')return route.fulfill({contentType:'image/png',body:Buffer.from(publisherLogo.split(',')[1],'base64')});
   else if(p==='/public/stocks')body={quotes};
   else if(p==='/public/facts')body={facts:[{text:'Filtered fact',source:'FactFacts'},{text:'Example fact',source:'Useless Facts'}]};
   return route.fulfill({json:body});
  }
  const file=url.pathname==='/'?'index.html':url.pathname==='/admin'?'admin.html':url.pathname.slice(1);
  const local=compatibilityDir&&/^(app\.compat|compat-(polyfills|fetch|abort))\.js$/.test(file)?path.join(compatibilityDir,file):path.resolve(__dirname,'..',file);
  if(!fs.existsSync(local)||fs.statSync(local).isDirectory())return route.fulfill({status:404});
  return route.fulfill({path:local,contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.html')?'text/html':undefined});
 });
 return errors;
}
async function layoutBounds(page){
 return page.evaluate(()=>{
  const rect=e=>{const {x,y,width,height,bottom}=e.getBoundingClientRect();return {x,y,width,height,bottom}};
  return {cards:[...document.querySelectorAll('#grid .browser-four-card')].map(rect),strip:rect(document.querySelector('#browserBottomStrip')),viewport:[innerWidth,innerHeight],page:[document.documentElement.scrollWidth,document.documentElement.scrollHeight]};
 });
}
function landscape(bounds){
 const [a,b,c,d]=bounds.cards;
 assert.equal(bounds.cards.length,4);assert.equal(a.y,b.y);assert.equal(c.y,d.y);assert.equal(a.x,c.x);assert.equal(b.x,d.x);
 assert.ok(Math.abs(a.width-b.width)<2&&Math.abs(a.height-c.height)<2);
 assert.ok(Math.abs(bounds.strip.width-(b.x+b.width-a.x))<2);
 assert.ok(bounds.strip.y>=c.bottom);assert.ok(bounds.strip.bottom<=bounds.viewport[1]+1);
 assert.ok(bounds.page[0]<=bounds.viewport[0]+1&&bounds.page[1]<=bounds.viewport[1]+1);
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1920,height:1080}});
  const errors=await fixtures(page);await page.goto(base);
  await page.waitForFunction(()=>document.getElementById('greeting').textContent.includes('Example User'));
  await page.locator('.ticker-card').first().waitFor();await page.waitForFunction(()=>bottomFacts.length>0);
  landscape(await layoutBounds(page));
  // Verify a live selected linked album loads without a per-profile iCloud URL.
  await page.evaluate(async id=>{
   s.photoWidgetAlbumIds=[id];s.photoAlbum='';render();await refreshPhotos(true);
  },photoAlbums[0].id);
  await page.waitForFunction(()=>document.querySelector('#photoSlide')?.dataset.src?.startsWith('data:image/'));
  await page.evaluate(()=>{s.photoWidgetAlbumIds=[];resetPhotoScope();render()});
  const libraryPage=await browser.newPage({viewport:{width:1920,height:1080}});
  const libraryErrors=await fixtures(libraryPage,'admin',true);await libraryPage.goto(base);
  await libraryPage.waitForFunction(()=>syncIdentityKnown&&syncInitialized);
  const counts={classic:4,'featured-left':3,'featured-right':3,'featured-top':4,dual:2,information:6,pro:5,fullscreen:1};
  for(const [mode,count] of Object.entries(counts)){
   await libraryPage.evaluate(mode=>{s.browserLayoutMode=mode;s.browserLayoutSplit=60;s.bottomStripEnabled=true;render()},mode);
   await libraryPage.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const b=await layoutBounds(libraryPage);
   assert.equal(b.cards.length,count,mode);
   assert.ok(b.cards.every(c=>c.width>0&&c.height>0&&c.bottom<=b.strip.y+2),mode+' cards fit above strip');
   assert.ok(b.cards.every((a,i)=>b.cards.every((c,j)=>i===j||a.x+a.width<=c.x+2||c.x+c.width<=a.x+2||a.y+a.height<=c.y+2||c.y+c.height<=a.y+2)),mode+' no card overlap');
   assert.ok(b.page[0]<=1921&&b.page[1]<=1081,mode+' fixed dashboard has no page scroll');
   if(mode==='featured-left'||mode==='featured-right'||mode==='pro')assert.ok(b.cards[0].height>b.cards[1].height*1.7,mode+' featured card spans both rows');
   if(mode==='featured-top')assert.ok(b.cards[0].width>b.cards[1].width*2.7,'featured top spans width');
  }
  // Exercise the actual allocated narrow card in the Pro geometry, with
  // long clock details rather than only the short fixture labels.
  await libraryPage.setViewportSize({width:1920,height:1200});
  await libraryPage.evaluate(()=>{
   s.browserLayoutMode='pro';s.browserLayoutSplit=70;s.clockInfoLeft='event';s.clockInfoRight='occasion';
   s.browserLayoutSlots={...s.browserLayoutSlots,pro:['Calendar','Clock','Photos','7-Day Forecast','Mini Calendar'].map((name,i)=>({id:DashboardLayout.slotId(i),widgets:[name],seconds:0}))};
   render();
   const box=document.querySelector('[data-widget="Clock"] .clock-info-box strong');
   if(box)box.textContent='Long household calendar appointment with several words';
   scheduleGridLayout();
  });
  await libraryPage.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const adaptive=await libraryPage.evaluate(()=>{
   const clock=document.querySelector('[data-widget="Clock"]'),content=clock.querySelector('.widget-content'),time=clock.querySelector('#time'),info=clock.querySelector('.clock-info-box strong');
   const b=content.getBoundingClientRect(),t=time.getBoundingClientRect();
   return {mode:clock.dataset.adaptiveMode,stack:content.classList.contains('clock-stack-info'),timeFont:parseFloat(getComputedStyle(time).fontSize),wrap:getComputedStyle(info).whiteSpace,timeFits:t.left>=b.left-2&&t.right<=b.right+2&&t.bottom<=b.bottom+2};
  });
  assert.equal(adaptive.mode,'compact');assert.equal(adaptive.stack,true);
  assert.equal(adaptive.wrap,'normal');assert.ok(adaptive.timeFont>12&&adaptive.timeFits,'narrow clock remains readable and contained');
  await libraryPage.evaluate(()=>{s.browserLayoutMode='information';s.bottomStripEnabled=false;render()});
  assert.equal(await libraryPage.locator('#browserBottomStrip').count(),0);
  await libraryPage.setViewportSize({width:1280,height:720});
  await libraryPage.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  assert.ok(await libraryPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&document.documentElement.scrollHeight<=innerHeight+1));
  await libraryPage.setViewportSize({width:390,height:844});
  assert.ok(await libraryPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(libraryErrors,[]);await libraryPage.close();
  console.log('Layout library: all eight geometries, optional strip, narrow TV, mobile, no card overlap passed.');
  const schedulePage=await browser.newPage({viewport:{width:1280,height:720}});
  await schedulePage.addInitScript(()=>localStorage.setItem('dx-device-token','schedule-test-device'));
  const scheduleErrors=await fixtures(schedulePage,'display',false,{zone:'America/Los_Angeles',epoch:Date.parse('2031-01-01T15:00:00Z'),layoutSchedule:{enabled:true,entries:[{time:'06:00',layout:'featured-left'},{time:'18:00',layout:'fullscreen'}]}});
  await schedulePage.goto(base);
  await schedulePage.waitForFunction(()=>syncIdentityKnown&&document.querySelector('#grid').dataset.layout==='featured-left');
  await schedulePage.evaluate(()=>{document.getElementById('calendarOverlay').hidden=false;displayClock.sync(Date.parse('2031-01-02T03:00:00Z'),displayClock.mono());refreshLayoutSchedule()});
  assert.equal(await schedulePage.locator('#grid').getAttribute('data-layout'),'featured-left','schedule waits while an overlay is open');
  await schedulePage.evaluate(()=>{document.getElementById('calendarOverlay').hidden=true;refreshLayoutSchedule()});
  assert.equal(await schedulePage.locator('#grid').getAttribute('data-layout'),'fullscreen');
  await schedulePage.evaluate(()=>{displayLayoutSchedule={enabled:false,entries:[]};refreshLayoutSchedule()});
  assert.equal(await schedulePage.locator('#grid').getAttribute('data-layout'),'classic');
  assert.deepEqual(scheduleErrors,[]);await schedulePage.close();
  // The per-display layout schedule must be discoverable, explain its states,
  // preserve saved entries when switched off, and remain separate from screen power.
  const scheduleDevice={id:'schedule-editor',name:'Schedule test display',client:'home-os',online:true,supportsProfileSchedules:true,width:1920,height:1200,supportsScreenSchedule:true,profileId:'master',controls:{layoutSchedule:{enabled:false,entries:[]},layoutScheduleRevision:3},screenSchedule:{schedule:{enabled:true,wake:'06:00',sleep:'21:00',zone:'inherit'},revision:2,effectiveZone:'America/Los_Angeles'}};
  const copySource={id:'copy-source',name:'Copy source display',client:'home-os',online:true,profileId:'master',controls:{layoutSchedule:{enabled:true,version:2,entries:[{time:'06:30',profileId,layout:'default',days:[1,2,3,4,5]},{time:'18:00',profileId:'assigned',layout:'information',days:[0,6]}]},layoutScheduleRevision:7}};
  const copySourceBefore=JSON.parse(JSON.stringify(copySource.controls));
  const scheduleFixture={devices:[scheduleDevice,copySource],zone:'America/Los_Angeles',epoch:+testTime};
  const scheduleAdmin=await browser.newPage({viewport:{width:1100,height:800}});
  const scheduleAdminErrors=await fixtures(scheduleAdmin,'admin',false,scheduleFixture);
  await scheduleAdmin.goto(base+'/admin#displays');
  await scheduleAdmin.getByRole('button',{name:'Dashboard schedule for Schedule test display',exact:true}).click();
  const layoutTab=scheduleAdmin.getByRole('button',{name:'Dashboard schedule',exact:true});
  const screenTab=scheduleAdmin.getByRole('button',{name:'Screen schedule',exact:true});
  await layoutTab.click();
  const layoutEditor=scheduleAdmin.locator('[data-layout-schedule]');
  const toggle=layoutEditor.getByRole('switch',{name:'Automatic dashboard switching'});
  assert.equal(await layoutEditor.isVisible(),true);
  assert.equal(await scheduleAdmin.locator('[data-device-panel="schedule"]').isVisible(),false);
  assert.equal(await toggle.isChecked(),false);
  assert.equal(await layoutEditor.locator('[data-layout-schedule-state]').innerText(),'Off');
  assert.match(await layoutEditor.locator('[data-layout-schedule-description]').innerText(),/default dashboard all day/);
  assert.equal(await layoutEditor.locator('[data-layout-schedule-empty]').isVisible(),true);
  await layoutEditor.locator('.layout-schedule-toggle-copy').click();
  assert.equal(await toggle.isChecked(),true);
  assert.equal(await layoutEditor.locator('[data-layout-schedule-state]').innerText(),'On');
  assert.match(await layoutEditor.locator('[data-layout-schedule-description]').innerText(),/Follow the dashboard time slots/);
  await layoutEditor.getByRole('button',{name:'Save dashboard schedule'}).click();
  await layoutEditor.locator('[data-layout-schedule-feedback]').filter({hasText:/at least one entry/}).waitFor();
  const addLayout=layoutEditor.getByRole('button',{name:'+ Add time slot',exact:true});
  await addLayout.click();
  assert.equal(await layoutEditor.locator('[data-layout-schedule-empty]').isVisible(),false);
  assert.equal(await layoutEditor.locator('[data-layout-mode]').inputValue(),'default');
  assert.equal(await layoutEditor.locator('[data-layout-mode]').isVisible(),false);
  await layoutEditor.locator('[data-layout-profile]').selectOption(profileId);
  await layoutEditor.locator('[data-layout-days]').selectOption('weekdays');
  await addLayout.click();
  const rows=layoutEditor.locator('[data-layout-schedule-row]');
  await rows.nth(1).locator('[data-layout-time]').fill('18:00');
  await rows.nth(1).locator('.schedule-advanced summary').click();
  await rows.nth(1).locator('[data-layout-mode]').selectOption('fullscreen');
  await rows.nth(1).locator('[data-layout-days]').selectOption('weekends');
  // These actions use the draft slot without requiring a schedule save.
  await rows.first().getByRole('button',{name:'Preview dashboard',exact:true}).click();
  await scheduleAdmin.locator('#profileTVModal').waitFor();
  await scheduleAdmin.waitForFunction(()=>document.querySelector('#profileLiveFrame').getAttribute('src')?.includes('previewDraft='));
  assert.equal(scheduleFixture.slotPreview.profileId,profileId);
  assert.equal(await scheduleAdmin.locator('#profilePreviewWidth').inputValue(),'1920');
  assert.equal(await scheduleAdmin.locator('#profilePreviewHeight').inputValue(),'1200');
  await scheduleAdmin.locator('#profileClosePreview').click();
  assert.equal(await layoutEditor.locator('[data-test-duration]').inputValue(),'60');
  await rows.first().getByRole('button',{name:'Test on display',exact:true}).click();
  await layoutEditor.locator('[data-display-test-status]').filter({hasText:/Waiting for safe/}).waitFor();
  assert.equal(scheduleFixture.requestedTest.durationSeconds,60);
  assert.equal(scheduleFixture.requestedTest.profileId,profileId);
  assert.equal(scheduleFixture.savedSchedule,undefined,'preview and test do not save the schedule');
  assert.equal(await rows.nth(1).getByRole('button',{name:'Test on display',exact:true}).isDisabled(),true);
  await layoutEditor.getByRole('button',{name:'End test',exact:true}).click();
  await layoutEditor.locator('[data-display-test-status]').filter({hasText:/Test ended/}).waitFor();
  assert.deepEqual(scheduleFixture.endedTest,{testId:'abc'});

  await layoutEditor.getByRole('button',{name:'Save dashboard schedule'}).click();
  await layoutEditor.locator('[data-layout-schedule-feedback]').filter({hasText:/Saved\./}).waitFor();
  const expectedEntries=[{time:'06:00',profileId,layout:'default',days:[1,2,3,4,5]},{time:'18:00',profileId:'assigned',layout:'fullscreen',days:[0,6]}];
  assert.deepEqual(scheduleFixture.savedSchedule,{revision:3,schedule:{enabled:true,entries:expectedEntries,version:2}});
  await rows.first().getByRole('button',{name:'Apply now'}).click();
  await layoutEditor.locator('[data-layout-schedule-feedback]').filter({hasText:/Requested\./}).waitFor();
  assert.deepEqual(scheduleFixture.appliedSchedule,{revision:4,index:0});
  await screenTab.click();
  assert.equal(await layoutEditor.isVisible(),false);
  assert.equal(await scheduleAdmin.locator('[data-screen-schedule-enabled]').isChecked(),true);
  assert.equal(await scheduleAdmin.locator('[data-screen-sleep]').inputValue(),'21:00');
  await layoutTab.click();
  await toggle.focus();await toggle.press('Space');
  assert.equal(await toggle.isChecked(),false);
  assert.equal(await rows.count(),2);
  await layoutEditor.getByRole('button',{name:'Save dashboard schedule'}).click();
  await layoutEditor.locator('[data-layout-schedule-feedback]').filter({hasText:/Saved\./}).waitFor();
  assert.deepEqual(scheduleFixture.savedSchedule,{revision:5,schedule:{enabled:false,entries:expectedEntries,version:2}});
  await scheduleAdmin.reload();
  await layoutEditor.waitFor();
  assert.equal(await toggle.isChecked(),false);
  assert.equal(await rows.count(),2);
  for(const width of [1100,600,390]){
   await scheduleAdmin.setViewportSize({width,height:800});
   assert.ok(await layoutEditor.evaluate(el=>{const r=el.getBoundingClientRect();return [...el.querySelectorAll('.layout-schedule-row input,.layout-schedule-row select,.layout-schedule-row button,.layout-schedule-toggle')].filter(item=>item.getClientRects().length).every(item=>{const b=item.getBoundingClientRect();return b.left>=r.left-1&&b.right<=r.right+1&&b.height>=29})}),width+' layout schedule controls fit');
  }
  await scheduleAdmin.setViewportSize({width:1100,height:800});
  // Copy is a draft; it neither saves the target nor touches the source.
  await layoutEditor.locator('.schedule-copy summary').click();
  await layoutEditor.locator('[data-schedule-copy-source]').selectOption(copySource.id);
  const savedBeforeCopy=JSON.parse(JSON.stringify(scheduleFixture.savedSchedule));
  scheduleAdmin.once('dialog',dialog=>dialog.accept());
  await layoutEditor.getByRole('button',{name:'Copy to draft'}).click();
  await layoutEditor.locator('[data-layout-schedule-feedback]').filter({hasText:/Copied to draft/}).waitFor();
  assert.deepEqual(scheduleFixture.savedSchedule,savedBeforeCopy);
  assert.equal(await toggle.isChecked(),true);
  assert.equal(await rows.first().locator('[data-layout-time]').inputValue(),'06:30');
  assert.equal(await rows.first().locator('[data-layout-profile]').inputValue(),profileId);
  assert.equal(await rows.first().locator('[data-layout-mode]').isVisible(),false);
  assert.equal(await rows.nth(1).locator('[data-layout-mode]').inputValue(),'information');
  await layoutEditor.getByRole('button',{name:'Save dashboard schedule'}).click();
  await layoutEditor.locator('[data-layout-schedule-feedback]').filter({hasText:/Saved\./}).waitFor();
  assert.deepEqual(scheduleFixture.savedSchedule,{revision:6,schedule:copySourceBefore.layoutSchedule});
  assert.deepEqual(copySource.controls,copySourceBefore);
  // Usage includes scheduled-only dashboards, and links to the exact display.
  await layoutEditor.getByRole('button',{name:'Open Dashboard Builder'}).click();
  const directory=scheduleAdmin.locator('#profileDirectoryList');
  await directory.waitFor();
  const builtDashboard=directory.locator('[data-open-profile="'+profileId+'"]');
  assert.match(await builtDashboard.innerText(),/0 default assignments · 2 saved time slots/);
  await builtDashboard.click();
  await scheduleAdmin.getByRole('button',{name:'Usage',exact:true}).click();
  const usage=scheduleAdmin.locator('#profileScheduleUsage');
  assert.match(await usage.innerText(),/Schedule test display/);
  assert.match(await usage.innerText(),/Copy source display/);
  assert.match(await usage.innerText(),/06:30 · Mon–Fri/);
  await usage.locator('[data-usage-schedule="'+scheduleDevice.id+'"]').click();
  await layoutEditor.waitFor();
  assert.equal(await rows.count(),2);
  await rows.nth(1).getByRole('button',{name:'Remove time slot'}).click();
  await rows.first().getByRole('button',{name:'Remove time slot'}).click();
  assert.equal(await layoutEditor.locator('[data-layout-schedule-empty]').isVisible(),true);
  assert.deepEqual(scheduleAdminErrors,[]);await scheduleAdmin.close();
  console.log('Admin layout schedule: separate tabs, accessible switch, empty state, save and reload, preserved disabled entries and responsive controls passed.');
  for(const client of ['apple-tvos-native','apple-ipados-native']){
   for(const capable of [false,true]){
    const device={id:'native-layout',name:'Native layout test',client,online:true,profileId:'master',supportsNativeLayouts:capable,controls:{layoutSchedule:{enabled:false,entries:[]},layoutScheduleRevision:0}};
    const nativeAdmin=await browser.newPage({viewport:{width:1100,height:800}});
    const errors=await fixtures(nativeAdmin,'admin',false,{devices:[device],zone:'America/Los_Angeles',epoch:+testTime});
    await nativeAdmin.goto(base+'/admin#displays');
    await nativeAdmin.getByRole('button',{name:'Manage Native layout test',exact:true}).click();
    await nativeAdmin.getByRole('button',{name:'Dashboard schedule',exact:true}).click();
    if(capable) await nativeAdmin.getByRole('switch',{name:'Automatic dashboard switching'}).waitFor();
    else await nativeAdmin.getByText(/Build 34 or newer/).waitFor();
    assert.deepEqual(errors,[]);await nativeAdmin.close();
   }
  }
  console.log('Native capability: both platforms support schedule only after updated app heartbeat.');



  choresFixture={day:'2026-12-16',members:[{id:'member',name:'Alex',color:'#56d6ed'}],tasks:[{id:'task',memberId:'member',title:'Feed the dogs',time:'17:00',points:5,status:'open'}],schedule:null};
  await page.evaluate(()=>refreshChoreBoard());
  await page.locator('#choresButton').click();
  await page.locator('#choresOverlay').waitFor();
  assert.match(await page.locator('#choreBoardList').innerText(),/Feed the dogs/);
  await page.locator('[data-chore-task="task"]').click();
  await page.locator('#choreBoardPin').fill('123456');
  await page.locator('#chorePinSubmit').click();
  await page.waitForFunction(()=>document.getElementById('choreBoardProgress').textContent.includes('1 of 1'));
  await page.locator('#choreBoardClose').click();
  assert.equal(await page.locator('#choresOverlay').isVisible(),false);
  choresFixture.schedule={key:'2026-12-16:17:00',remaining:60};
  await page.evaluate(()=>{document.getElementById('dlg').showModal()});
  await page.evaluate(()=>refreshChoreBoard());
  assert.equal(await page.locator('#choresOverlay').isVisible(),false);
  await page.evaluate(()=>{document.getElementById('dlg').close();choreBoardTick()});
  await page.locator('#choresOverlay').waitFor();
  await page.locator('#choreBoardClose').click();
  await page.evaluate(()=>choreBoardTick());
  assert.equal(await page.locator('#choresOverlay').isVisible(),false);
  choresFixture={day:'2026-12-16',members:[],tasks:[],schedule:null};
  await page.evaluate(()=>refreshChoreBoard());
  assert.equal(await page.locator('#dashboardBrandTitle').textContent(),'Example Home');
  assert.equal(await page.locator('#dashboardBrandSubtitle').textContent(),'Living room');
  await page.evaluate(()=>{s.dashboardTitle='Digitaloxide';s.dashboardTitleColor='#ffb454';s.dashboardSubtitleColor='#b5f0ef';renderDashboardBrand()});
  assert.equal(await page.locator('#dashboardBrandTitle').evaluate(el=>getComputedStyle(el).color),'rgb(255, 180, 84)');
  assert.equal(await page.locator('#dashboardBrandTitle span').evaluate(el=>getComputedStyle(el).color),'rgb(255, 180, 84)');
  assert.equal(await page.locator('#dashboardBrandSubtitle').evaluate(el=>getComputedStyle(el).color),'rgb(181, 240, 239)');
  await page.evaluate(()=>{delete s.dashboardTitleColor;delete s.dashboardSubtitleColor;renderDashboardBrand()});
  assert.notEqual(await page.locator('#dashboardBrandTitle span').evaluate(el=>getComputedStyle(el).color),await page.locator('#dashboardBrandTitle').evaluate(el=>getComputedStyle(el).color));
  assert.equal(await page.locator('#dashboardBrandSubtitle').evaluate(el=>el.style.color),'');
  await page.evaluate(()=>{s.dashboardTitle='Example Home';renderDashboardBrand()});
  assert.deepEqual(await page.locator('.browser-four-card').evaluateAll(cards=>cards.map(c=>c.dataset.widget)),['Clock','Weather','Calendar','Photos']);
  assert.ok(await page.locator('.ticker-card').count()>=2);
  await page.evaluate(()=>{bottomStripLast=0;rotateBrowserBottomStrip()});
  assert.match(await page.locator('#browserBottomStrip').innerText(),/Example fact/);
  assert.doesNotMatch(await page.locator('#browserBottomStrip').innerText(),/Filtered fact/);
  assert.equal(await page.locator('#browserBottomStrip a').count(),0);
  await page.evaluate(()=>{bottomStripLast=0;rotateBrowserBottomStrip()});
  const firstPage=await page.locator('.ticker-name b').allTextContents();
  if(firstPage.length<quotes.length){
   await page.evaluate(()=>{tickerPageLast=0;rotateBrowserBottomStrip()});
   assert.notDeepEqual(await page.locator('.ticker-name b').allTextContents(),firstPage);
  }
  await page.setViewportSize({width:1280,height:720});landscape(await layoutBounds(page));
  await page.setViewportSize({width:1024,height:768});landscape(await layoutBounds(page));
  await page.setViewportSize({width:390,height:844});
  const mobile=await layoutBounds(page);assert.equal(mobile.cards[0].x,mobile.cards[1].x);assert.ok(mobile.strip.y>=mobile.cards[3].bottom);assert.ok(mobile.page[0]<=390);
  await page.setViewportSize({width:1920,height:1080});
  await page.evaluate(()=>{
   s.stockTickerLayout='auto';s.bottomStripMode='stocks';s.stockTickerCharts=true;
   marketData={quotes:[marketData.quotes[0]]};renderBrowserBottomStrip();
  });
  await page.locator('.ticker-track.ticker-static').waitFor();
  await page.locator('.ticker-card .stock-company-logo').first().waitFor();
  await page.waitForFunction(()=>document.querySelector('.ticker-card .stock-company-logo')?.naturalWidth>0);
  assert.ok(await page.locator('.ticker-card .stock-sparkline').count()>0);
  await page.evaluate(()=>{s.stockLogos=false;renderBrowserBottomStrip()});
  assert.equal(await page.locator('.ticker-card .stock-company-logo').count(),0);
  assert.ok(await page.locator('.ticker-card .stock-sparkline').count()>0);
  await page.evaluate(()=>{s.stockLogos=true;renderBrowserBottomStrip()});
  assert.equal(await page.locator('.ticker-copy').count(),0);
  // With every field enabled, the cards must fit the real display rather
  // than clip a statistic or silently remove it. Include long issuer names.
  const fullQuotes=quotes.map((q,i)=>({...q,name:i===0?'A Long International Corporation Name':q.name,price:1234.56,previous:1245.26,openPrice:1240.15,dayHigh:1255.65,dayLow:1222.31,yearHigh:1456.78,yearLow:945.32,marketTime:1798644000}));
  await page.evaluate(data=>{
   Object.assign(s,{bottomStripWidgets:['stocks'],stockTickerLayout:'auto',viewingDistance:'room',viewingScreenInches:14,viewingDistanceFeet:7});
   for(const key of tickerFields)s[key]=true;
   marketData={quotes:data};tickerPageStart=0;tickerPageLast=Date.now();renderBrowserBottomStrip();
  },fullQuotes);
  const inspectTicker=()=>page.locator('.ticker-group').evaluate(group=>{
   const view=group.closest('.ticker-viewport').getBoundingClientRect();
   return [...group.children].map(c=>({symbol:c.getAttribute('aria-label'),text:c.textContent,font:parseFloat(getComputedStyle(c.querySelector('.ticker-price-line>b')).fontSize),clipped:[...c.querySelectorAll('.ticker-name,.ticker-price-line,.ticker-stats span,.ticker-quote-status,.stock-sparkline')].some(el=>{const r=el.getBoundingClientRect();return r.left<view.left-1||r.right>view.right+1||r.top<view.top-1||r.bottom>view.bottom+1||el.scrollWidth>el.clientWidth+1})}));
  });
  for(const [width,height] of [[1920,1080],[1366,768],[1024,600],[390,844]]){
   await page.setViewportSize({width,height});await page.waitForTimeout(150);
   const cards=await inspectTicker();
   assert.ok(cards.length>=1,JSON.stringify({width,height,cards}));
   assert.ok(cards.every(c=>!c.clipped&&/Prev. close.*52w high.*52w low/s.test(c.text)&&c.text.includes('Updated')),JSON.stringify({width,height,cards}));
   assert.ok(cards.every(c=>c.font>=15),JSON.stringify({width,height,cards}));
   if(width===1366)await page.screenshot({path:'/tmp/dx-adaptive-preview.png'});
  }
  await page.setViewportSize({width:1366,height:768});
  await page.waitForTimeout(150);
  const denseCount=await page.locator('.ticker-group .ticker-card').count();
  await page.evaluate(()=>{for(const key of tickerFields)s[key]=['stockTickerSymbol','stockTickerPrice','stockTickerPercentChange'].includes(key);renderBrowserBottomStrip()});
  await page.waitForTimeout(150);
  assert.ok(await page.locator('.ticker-group .ticker-card').count()>denseCount,'fewer selected fields should fit more stocks');
  assert.equal(await page.locator('.ticker-stats').count(),0);
  assert.equal(await page.locator('.ticker-quote-status').count(),0);
  assert.equal(await page.locator('.ticker-change').first().innerText().then(t=>t.includes('$')),false);
  await page.evaluate(()=>{tickerPageLast=0;rotateBrowserBottomStrip()});
  await page.waitForTimeout(150);
  // User's wall display: logo only (no repeated symbol or company name),
  // one quote with the usual trade details. Use the entire 14-inch strip.
  await page.evaluate(data=>{
   Object.assign(s,{stockLogos:true,stockTickerSymbol:false,stockTickerNames:false,stockTickerPrice:true,stockTickerDollarChange:true,stockTickerPercentChange:true,stockTickerOpen:true,stockTickerPrevious:false,stockTickerRange:true,stockTickerYearRange:false,stockTickerCharts:true,stockTickerMarket:true,stockTickerUpdated:true});
   marketData={quotes:[data]};tickerPageStart=0;tickerPageLast=Date.now();renderBrowserBottomStrip();
  },{...fullQuotes[0],symbol:'COST',name:'Costco Wholesale Corporation'});
  await page.waitForTimeout(180);
  const inline=page.locator('.ticker-group .ticker-card');
  await inline.locator('.ticker-logo .stock-company-logo').waitFor();
  const inlineBounds=await inline.evaluate(c=>{
   const rect=el=>el.getBoundingClientRect();
   const logo=rect(c.querySelector('.ticker-logo')),price=rect(c.querySelector('.ticker-price-line>b')),card=rect(c),chart=rect(c.querySelector('.stock-sparkline'));
   return {logoRight:logo.right,priceLeft:price.left,logoTop:logo.top,logoBottom:logo.bottom,priceTop:price.top,priceBottom:price.bottom,cardLeft:card.left,cardRight:card.right,chartRight:chart.right,font:parseFloat(getComputedStyle(c.querySelector('.ticker-price-line>b')).fontSize),stripWidth:c.closest('.ticker-viewport').clientWidth,bottomWidth:c.closest('#browserBottomStrip').clientWidth};
  });
  assert.equal(await inline.locator('.ticker-name').count(),0,'logo-only preferences must not recreate a name row');
  assert.ok(inlineBounds.logoRight<=inlineBounds.priceLeft+1&&inlineBounds.logoTop<inlineBounds.priceBottom&&inlineBounds.logoBottom>inlineBounds.priceTop,JSON.stringify(inlineBounds));
  assert.ok(inlineBounds.stripWidth/inlineBounds.bottomWidth>.97,'no separate heading column');
  assert.ok(inlineBounds.chartRight>inlineBounds.cardRight-30,'use the entire strip');
  assert.ok(inlineBounds.font>=42,JSON.stringify(inlineBounds));
  await page.screenshot({path:'/tmp/dx-inline-logo-preview.png'});
  // No logo metadata: symbol fallback; no invented logo. Then emulate an
  // issuer image that fails after it was reported as available.
  await page.evaluate(()=>{marketData.quotes[0].logoAvailable=false;renderBrowserBottomStrip()});
  assert.equal(await inline.locator('.stock-company-logo').count(),0);
  assert.equal(await inline.locator('.ticker-logo-fallback').innerText(),'COST');
  assert.ok(await inline.locator('.ticker-logo-fallback').isVisible());
  await page.evaluate(()=>{marketData.quotes[0].logoAvailable=true;renderBrowserBottomStrip()});
  await inline.locator('.stock-company-logo').waitFor();
  await inline.locator('.stock-company-logo').dispatchEvent('error');
  assert.ok(await inline.locator('.ticker-logo-fallback').isVisible());
  await page.evaluate(()=>{s.stockLogos=false;renderBrowserBottomStrip()});
  assert.equal(await inline.locator('.ticker-logo').count(),0,'explicit logo-off must stay off');
  await page.setViewportSize({width:1920,height:1080});
  await page.evaluate(()=>{s.bottomStripEnabled=false;render()});
  assert.equal(await page.locator('#browserBottomStrip').count(),0);
  assert.equal(await page.locator('.browser-four-card').count(),4);
  plexPlayback={title:'Movie night',type:'movie',status:'playing',player:'TV',summary:'A movie',year:2026,progress:{duration:600000,offset:120000,sampledAt:Date.now()},progressSource:'server'};
  await page.evaluate(async()=>{s.plexMode='takeover';s.plexSlot=3;await refreshPlex()});
  await page.locator('.browser-four-card[data-widget="Plex Now Playing"]').getByText('Movie night').waitFor();
  await page.locator('.plex-left').waitFor();assert.match(await page.locator('.plex-left').innerText(),/min left/);
  assert.equal(await page.locator('.plex-timing progress').getAttribute('max'),'600000');
  plexPlayback={...plexPlayback,status:'paused'};
  await page.evaluate(()=>refreshPlex());
  await page.locator('.plex-status.paused').waitFor();
  plexPlayback=null;await page.evaluate(()=>refreshPlex());
  assert.equal(await page.locator('.browser-four-card[data-widget="Photos"]').count(),1);
  plexPlayback={title:'Movie night',type:'movie',status:'playing',player:'TV',backdrop:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lR0AAAAASUVORK5CYII='};
  await page.evaluate(async()=>{s.plexMode='full';await refreshPlex()});
  await page.locator('#plexOverlay').waitFor();
  assert.match(await page.locator('#plexOverlay').evaluate(el=>el.style.getPropertyValue('--plex-backdrop')),/data:image\/png/);
  plexPlayback=null;await page.evaluate(()=>refreshPlex());
  assert.equal(await page.locator('#plexOverlay').isVisible(),false);
  assert.deepEqual(errors,[]);console.log('Web dashboard: TV/mobile sizing, branding, stock/fact rotation, full-width adaptive ticker, inline logo fallback and growing text passed.');
  await page.close();
  // The reported regression occurs in a wide, short browser window. Test
  // the inner text/metric geometry, not only whether the card itself fits.
  const weatherPage=await browser.newPage({viewport:{width:1920,height:1080}});
  const weatherErrors=await fixtures(weatherPage,'admin',true);
  await weatherPage.goto(base);
  await weatherPage.waitForFunction(()=>weather?.alert==='No active NWS alerts'&&syncIdentityKnown);
  await weatherPage.evaluate(()=>{
   s.tvBrowserSlots=s.tvSlots.map((slot,i)=>i===1?{...slot,widgets:["Today's Weather"],seconds:0}:slot);
   render();
  });
  const todayCard=weatherPage.locator(".browser-four-card[data-widget=\"Today's Weather\"]");
  await todayCard.locator('.weather-insights').waitFor();
  async function checkTodayBounds(width,height,stripHeight,alert='No active NWS alerts',stripEnabled=true,resizeOnly=false){
   await weatherPage.setViewportSize({width,height});
   if(!resizeOnly)await weatherPage.evaluate(({stripHeight,alert,stripEnabled})=>{
    s.bottomStripHeight=stripHeight;s.bottomStripEnabled=stripEnabled;weather.alert=alert;render();
   },{stripHeight,alert,stripEnabled});
   await weatherPage.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const geometry=await todayCard.evaluate(card=>{
    const rect=el=>{const r=el.getBoundingClientRect();return {top:r.top,left:r.left,bottom:r.bottom,right:r.right,width:r.width,height:r.height}};
    const content=card.querySelector('.widget-content'),summary=card.querySelector('.weather-current-summary'),metrics=card.querySelector('.weather-insights'),alert=card.querySelector('.tv-weather-alert');
    const wrapper=card.querySelector('.tv-current-fit'),range=document.createRange();
    range.selectNodeContents(summary.querySelector('.big'));
    return {content:rect(content),wrapper:rect(wrapper),summary:rect(summary),temperature:rect(range),rows:[...summary.children].map(rect),metrics:rect(metrics),boxes:[...metrics.children].map(rect),values:[...metrics.querySelectorAll('div,div>*')].map(rect),alert:alert&&rect(alert),font:parseFloat(getComputedStyle(wrapper).fontSize),transform:getComputedStyle(wrapper).transform};
   });
   const label=JSON.stringify({width,height,stripHeight,stripEnabled,geometry});
   const tolerance=2;
   for(const item of [...geometry.rows,...geometry.values,...(geometry.alert?[geometry.alert]:[])]){
    assert.ok(item.top>=geometry.content.top-tolerance&&item.bottom<=geometry.content.bottom+tolerance,label);
    assert.ok(item.left>=geometry.content.left-tolerance&&item.right<=geometry.content.right+tolerance,label);
    assert.ok(item.height>0,label);
   }
   for(let i=1;i<geometry.rows.length;i++)assert.ok(geometry.rows[i-1].bottom<=geometry.rows[i].top+tolerance,label);
   assert.ok(geometry.rows.at(-1).bottom<=geometry.metrics.top+tolerance,label);
   // The visual bounds, not just the outer wrapper, must span the full width.
   // This catches the previous Safari failure where the transform shrank the
   // weather toward the left while its card still filled the grid.
   assert.equal(geometry.transform,'none',label);
   for(const item of [geometry.wrapper,geometry.summary,geometry.metrics]){
    assert.ok(Math.abs(item.left-geometry.content.left)<=tolerance,label);
    assert.ok(Math.abs(item.right-geometry.content.right)<=tolerance,label);
   }
   assert.ok(Math.abs(geometry.boxes[0].left-geometry.content.left)<=tolerance,label);
   assert.ok(Math.abs(geometry.boxes[2].right-geometry.content.right)<=tolerance,label);
   assert.ok(geometry.boxes.every(b=>Math.abs(b.width-geometry.boxes[0].width)<=tolerance),label);
   const middle=rect=>(rect.left+rect.right)/2;
   assert.ok(Math.abs(middle(geometry.temperature)-middle(geometry.content))<=tolerance,label);
   if(geometry.alert)assert.ok(geometry.metrics.bottom<=geometry.alert.top+tolerance,label);
   if(width>760&&height>540&&stripEnabled)landscape(await layoutBounds(weatherPage));
   return geometry;
  }
  const short=await checkTodayBounds(1600,680,18);
  const tall=await checkTodayBounds(1600,1080,18,'No active NWS alerts',true,true);
  assert.ok(short.font<tall.font,'Short wide browser must shrink the typography');
  // Resize only, without re-rendering or changing settings, in both directions.
  const wide=await checkTodayBounds(1920,1080,18,'No active NWS alerts',true,true);
  const narrow=await checkTodayBounds(800,1080,18,'No active NWS alerts',true,true);
  assert.ok(narrow.font<wide.font&&narrow.metrics.width<wide.metrics.width);
  const wideAgain=await checkTodayBounds(1920,1080,18,'No active NWS alerts',true,true);
  assert.ok(Math.abs(wide.metrics.width-wideAgain.metrics.width)<=2&&Math.abs(wide.font-wideAgain.font)<=.1);
  await checkTodayBounds(1700,680,18,'No active NWS alerts',true,true);
  for(const [width,height] of [[1920,1080],[1700,700],[1440,650],[1280,720],[1024,600],[800,600],[390,844],[1280,500]]){
   for(const stripHeight of [10,14,18])await checkTodayBounds(width,height,stripHeight);
  }
  await checkTodayBounds(1366,600,18,'Winter Storm Warning, Flood Watch, High Wind Warning');
  await checkTodayBounds(1600,680,14,'No active NWS alerts',false);
  await weatherPage.evaluate(()=>{s.tvBrowserSlots[1].widgets=['7-Day Forecast'];render()});
  await weatherPage.locator('.tv-weather-week .tv-weather-day').first().waitFor();
  assert.equal(await weatherPage.locator('.tv-weather-day').count(),7);
  await weatherPage.setViewportSize({width:1280,height:720});
  const defaultForecast=await weatherPage.locator('.tv-weather-day').first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
  await weatherPage.evaluate(()=>{s.viewingDistance='room';s.viewingScreenInches=14;render()});
  await weatherPage.waitForFunction(()=>Number(document.querySelector('[data-widget="7-Day Forecast"]').style.getPropertyValue('--readability-scale'))===1.41);
  const enlargedForecast=await weatherPage.locator('.tv-weather-day').first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
  assert.ok(enlargedForecast>defaultForecast*1.35);
  assert.equal(await weatherPage.locator('.tv-weather-day').count(),7);
  await weatherPage.evaluate(()=>{s.viewingDistance='standard';s.viewingScreenInches=0;render()});

  console.log('Weather: horizontal-only and vertical-only resize, centered temperature, full-width equal metrics without transforms, alerts, rotation and all fifth-card heights passed.');
  const shortFact='A day on Venus lasts longer than a Venusian year.';
  const longFact='This is a deliberately long display fixture. '.repeat(5).trim();
  async function checkFactBounds(width,height,stripHeight,text,resizeOnly=false){
   await weatherPage.setViewportSize({width,height});
   if(!resizeOnly)await weatherPage.evaluate(({stripHeight,text})=>{
    s.bottomStripWidgets=['facts'];s.bottomStripEnabled=true;s.bottomStripHeight=stripHeight;
    bottomFacts=[{text,source:'Useless Facts'}];bottomFactCurrentKey='';bottomFactHistory=[];bottomStripFace=0;render();
   },{stripHeight,text});
   await weatherPage.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const geometry=await weatherPage.locator('#browserBottomStrip.has-fact').evaluate(node=>{
    const fact=node.querySelector('.bottom-fact'),label=node.querySelector('strong'),range=document.createRange();
    const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};
    range.selectNodeContents(fact);
    return {strip:rect(node),label:rect(label),fact:rect(fact),text:rect(range),font:parseFloat(getComputedStyle(fact).fontSize),content:fact.textContent};
   });
   const message=JSON.stringify({width,height,stripHeight,geometry});
   assert.equal(geometry.content,text);
   for(const item of [geometry.label,geometry.fact,geometry.text]){
    assert.ok(item.left>=geometry.strip.left-1&&item.right<=geometry.strip.right+1,message);
    assert.ok(item.top>=geometry.strip.top-1&&item.bottom<=geometry.strip.bottom+1,message);
   }
   assert.ok(geometry.label.bottom<=geometry.fact.top+1,message);
   assert.ok(geometry.fact.width>=geometry.strip.width*.9,message);
   assert.ok(Math.abs((geometry.text.left+geometry.text.right)/2-(geometry.strip.left+geometry.strip.right)/2)<=2,message);
   if(width>760&&height>540)landscape(await layoutBounds(weatherPage));
   return geometry.font;
  }
  const shortFont=await checkFactBounds(1600,680,14,shortFact);
  assert.ok(shortFont>=30,'Short facts should use prominent headline text');
  await checkFactBounds(1200,680,14,shortFact,true);
  await checkFactBounds(1600,680,14,shortFact,true);
  for(const [width,height] of [[1920,1080],[1600,680],[800,600],[390,844]]){
   for(const stripHeight of [10,14,18])await checkFactBounds(width,height,stripHeight,longFact);
  }
  const longFont=await checkFactBounds(1600,680,14,longFact);
  assert.ok(longFont>=16&&longFont<=shortFont,'Long facts wrap and remain legible');
  // Header hiding must remove the row, not just make the text invisible.
  await weatherPage.setViewportSize({width:1600,height:700});
  await weatherPage.evaluate(()=>{
   s.cardHeaderMode='full';s.tvBrowserSlots=s.tvSlots.map((slot,i)=>i===1?{...slot,widgets:["Today's Weather","7-Day Forecast"],seconds:30}:slot);
   s.bottomStripWidgets=['stocks','facts','news'];s.bottomStripHeight=14;bottomStripFace=0;bottomStripLast=Date.now();browserTVSlide=[0,0,0,0];browserTVLast=[Date.now(),Date.now(),Date.now(),Date.now()];
   s.photoAlbum='https://www.icloud.com/sharedalbum/#fixture123';resetPhotoScope();photoData={name:'Test album',photos:[{url:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lR0AAAAASUVORK5CYII='}]};render();replaceWidgetOnly('Photos');updatePhotoSlide();
  });
  const photo=weatherPage.locator('[data-widget="Photos"] .photo-stage');
  await photo.waitFor();
  assert.equal(await photo.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)','Photos use the card background, not a dark frame');
  assert.equal(await photo.locator('img').evaluate(el=>getComputedStyle(el).objectFit),'contain','TV photos retain their full aspect ratio');
  const shown=await todayCard.locator('.widget-content').boundingBox();
  const photoShown=await photo.boundingBox();
  const stockTitle=weatherPage.locator('#browserBottomStrip .ticker-heading>b');
  assert.equal(await stockTitle.innerText(),'MARKET WATCH');
  await weatherPage.evaluate(()=>{s.cardHeaderMode='hidden';render()});
  await weatherPage.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  assert.equal(await weatherPage.locator('#grid .browser-four-card h2:visible').count(),0);
  assert.ok((await todayCard.locator('.widget-content').boundingBox()).height>shown.height+10);
  assert.ok((await photo.boundingBox()).height>photoShown.height+10);
  assert.equal(await stockTitle.isVisible(),false);
  assert.equal(await weatherPage.locator('.ticker-heading>span').first().isVisible(),true);
  await checkTodayBounds(1600,700,14,'Winter Storm Warning');
  const clock=weatherPage.locator('[data-widget="Clock"]');
  for(const [width,height] of [[1920,1080],[1600,680],[1024,600],[390,844]]){
   await checkTodayBounds(width,height,14);
   const numbers=await clock.evaluate(card=>{
    const time=card.querySelector('#time'),content=card.querySelector('.widget-content'),r=time.getBoundingClientRect(),bounds=content.getBoundingClientRect();
    return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,cl:bounds.left,cr:bounds.right,ct:bounds.top,cb:bounds.bottom};
   });
   assert.ok(numbers.left>=numbers.cl-2&&numbers.right<=numbers.cr+2&&numbers.top>=numbers.ct-2&&numbers.bottom<=numbers.cb+2,JSON.stringify({width,height,numbers}));
  }
  await weatherPage.setViewportSize({width:1600,height:680});
  await weatherPage.evaluate(()=>{s.cardHeaderMode='icon';render()});
  assert.equal(await weatherPage.locator('#grid .browser-four-card h2:visible').count(),4);
  assert.equal(await weatherPage.locator('#grid .widget-title:visible').count(),0);
  assert.equal(await weatherPage.locator('#grid .widget-icon:visible').count(),4);
  await weatherPage.evaluate(()=>{s.cardHeaderMode='custom';s.widgetHeaders={'Clock':'hidden',"Today's Weather":'hidden','7-Day Forecast':'title','Photos':'icon','Random facts':'hidden','Stocks':'title','News':'icon'};render()});
  assert.equal(await clock.locator('h2').isVisible(),false);
  assert.equal(await weatherPage.locator('[data-widget="Calendar"] h2 .widget-title').isVisible(),true);
  assert.equal(await weatherPage.locator('[data-widget="Photos"] h2 .widget-title').isVisible(),false);
  await weatherPage.evaluate(()=>{browserTVSlide[1]=1;render()});
  assert.equal(await weatherPage.locator('[data-widget="7-Day Forecast"] h2 .widget-title').isVisible(),true);
  assert.equal(await weatherPage.locator('[data-widget="7-Day Forecast"] h2 .widget-icon').isVisible(),false);
  await weatherPage.evaluate(()=>{bottomStripFace=0;bottomStripLast=0;rotateBrowserBottomStrip()});
  await weatherPage.locator('#browserBottomStrip.has-fact').waitFor();
  assert.equal(await weatherPage.locator('#browserBottomStrip>strong').isVisible(),false);
  assert.equal(await weatherPage.locator('.bottom-fact').isVisible(),true);
  await weatherPage.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const factBounds=await weatherPage.locator('#browserBottomStrip').evaluate(strip=>{const r=strip.getBoundingClientRect(),f=strip.querySelector('.bottom-fact').getBoundingClientRect();return f.top>=r.top-1&&f.bottom<=r.bottom+1&&f.left>=r.left-1&&f.right<=r.right+1});
  assert.ok(factBounds,'Headerless facts must still fit the fifth card');
  await weatherPage.evaluate(()=>{bottomStripLast=0;rotateBrowserBottomStrip()});
  await weatherPage.locator('#browserBottomStrip.has-news').waitFor();
  assert.equal(await weatherPage.locator('#browserBottomStrip>strong').innerText(),'▤');
  await weatherPage.evaluate(()=>{s.cardHeaderMode='full';render()});
  assert.equal(await weatherPage.locator('#grid .widget-title:visible').count(),4);
  console.log('Card headers: all modes, widget/fifth-face rotation, photo and weather space reclamation, clock bounds, market status and mobile passed.');
  assert.deepEqual(weatherErrors,[]);await weatherPage.close();
  console.log('Facts: large centered short facts, long fact wrapping, width-only resize, all fifth-card heights and mobile bounds passed.');
  const admin=await browser.newPage({viewport:{width:1440,height:900}});const adminErrors=await fixtures(admin);
  await admin.clock.install({time:testTime});
  await admin.goto(base+'/admin#settings/widgets');await admin.waitForFunction(()=>document.getElementById('profileSelect').value==='__default__');await admin.locator('[data-profile-tab="layout"]').click();await admin.locator('#profileTVSlots [data-select-slot]').first().waitFor();
  assert.equal(await admin.locator('#profileTVSlots [data-select-slot]').count(),5);
  await admin.locator('#profileScreenGrid [data-preview-slot="4"]').click();
  assert.equal(await admin.locator('#profileTVSlots [data-select-slot="4"]').getAttribute('aria-pressed'),'true');
  await admin.locator('#profileBottomStripHeight').selectOption('18');
  await admin.locator('#profileSave').click();await admin.waitForFunction(()=>document.getElementById('profileDirty').textContent==='Saved profile');
  assert.equal(savedSettings.bottomStripHeight,18);assert.equal(savedSettings.tvSlots.length,4);assert.equal(savedSettings.bottomStripEnabled,true);
  for(const [mode,count] of Object.entries(counts)){
   await admin.locator('#profileLayoutLibrary [data-layout-choice="'+mode+'"]').click();
   assert.equal(await admin.locator('#profileScreenGrid .profile-tv-slot').count(),count);
   assert.equal(await admin.locator('#profileTVSlots [data-select-slot]').count(),count+1);
  }
  await admin.locator('#profileLayoutLibrary [data-layout-choice="information"]').click();
  await admin.locator('#profileScreenGrid [data-preview-slot="6"]').click();
  await admin.locator('#profileTVSlots [data-tv-widget="Sports"]').check();
  await admin.locator('#profileLayoutLibrary [data-layout-choice="classic"]').click();
  assert.equal(await admin.locator('#profileScreenGrid .profile-tv-slot').count(),4);
  await admin.locator('#profileLayoutLibrary [data-layout-choice="information"]').click();
  await admin.locator('#profileScreenGrid [data-preview-slot="6"]').click();
  assert.equal(await admin.locator('#profileTVSlots [data-tv-widget="Sports"]').isChecked(),true);
  await admin.locator('#profileLayoutLibrary [data-layout-choice="classic"]').click();
  await admin.locator('#profileSave').click();await admin.waitForFunction(()=>document.getElementById('profileDirty').textContent==='Saved profile');
  assert.equal(savedSettings.tvSlots.length,4);assert.equal(savedSettings.browserLayoutSlots.information.length,6);

  await admin.locator('[data-page="profiles"]').first().click();await admin.locator('#profileSelect').selectOption(profileId);
  assert.equal(await admin.locator('#profileScreenGrid .profile-tv-slot').count(),4);
  assert.equal(await admin.locator('#profileScreenGrid .profile-sample-bottom').count(),1);
  await admin.locator('[data-profile-tab="appearance"]').click();
  const groupCard=(group,id)=>admin.locator('[data-settings-grid="'+group+'"] [data-settings-choice="'+id+'"]');
  const backToGroup=group=>admin.locator('[data-settings-back="'+group+'"]').click();
  const openGroup=group=>admin.locator('[data-profile-tab="'+group+'"]').click();
  assert.equal(await admin.locator('[data-settings-grid="appearance"] .widget-choice').count(),6);
  assert.equal(await admin.locator('[data-settings-panel]:visible').count(),0);
  const previousDirty=await admin.locator('#profileDirty').innerText();
  await groupCard('appearance','branding').click();
  assert.equal(await admin.locator('[data-settings-panel]:visible').count(),1);
  assert.equal(await admin.locator('#profileBrandTitle').inputValue(),'Example Home');
  await backToGroup('appearance');
  assert.equal(await groupCard('appearance','branding').evaluate(el=>el===document.activeElement),true);
  assert.equal(await admin.locator('#profileDirty').innerText(),previousDirty);
  await groupCard('appearance','branding').click();
  assert.equal(await admin.locator('#profileBrandTitleColor').isDisabled(),true);
  assert.equal(await admin.locator('#profileBrandSubtitleColor').isDisabled(),true);
  await admin.locator('#profileBrandTitleCustom').check();
  await admin.locator('#profileBrandTitleColor').fill('#ffb454');
  await admin.locator('#profileBrandSubtitleCustom').check();
  await admin.locator('#profileBrandSubtitleColor').fill('#b5f0ef');
  assert.equal(await admin.locator('#profileScreen .profile-screen-header strong').evaluate(el=>getComputedStyle(el).color),'rgb(255, 180, 84)');
  assert.equal(await admin.locator('#profileScreen .profile-preview-subtitle').evaluate(el=>getComputedStyle(el).color),'rgb(181, 240, 239)');
  await admin.locator('#profileBrandTitleCustom').uncheck();
  assert.equal(await admin.locator('#profileScreen .profile-screen-header strong').evaluate(el=>el.style.color),'');
  await admin.locator('#profileBrandTitleCustom').check();await admin.locator('#profileBrandTitleColor').fill('#ffb454');
  await admin.setViewportSize({width:390,height:844});
  assert.ok(await admin.locator('body').evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await admin.setViewportSize({width:1440,height:900});
  await backToGroup('appearance');
  assert.equal(await groupCard('appearance','readability').count(),0);
  await groupCard('appearance','cards').click();
  await admin.locator('#profileAppearanceSlot').selectOption('4');
  await admin.locator('#cardSlotFontScale').selectOption('150');
  assert.equal(await admin.evaluate(()=>profileDraft.settings.cardAppearance['4'].fontScale),150);
  await admin.locator('#cardSlotFontScale').selectOption('');
  await backToGroup('appearance');
  await openGroup('smart');
  assert.equal(await admin.locator('[data-settings-grid="smart"] .widget-choice').count(),5);
  const originalPriority=await admin.locator('#profileTakeoverPriority').inputValue();
  await groupCard('smart','priority').click();
  await admin.locator('#profileTakeoverPriority').selectOption('rotate');
  assert.equal(await admin.locator('#profileTakeoverRotationControls').isVisible(),true);
  await backToGroup('smart');
  assert.match(await groupCard('smart','priority').innerText(),/Timed rotation/);
  await groupCard('smart','priority').click();
  assert.equal(await admin.locator('#profileTakeoverPriority').inputValue(),'rotate');
  await admin.locator('#profileTakeoverPriority').selectOption(originalPriority);
  await backToGroup('smart');
  await groupCard('smart','plex').click();
  const originalPlex=await admin.locator('#profilePlexMode').inputValue();
  await admin.locator('#profilePlexMode').selectOption('off');
  await backToGroup('smart');
  assert.match(await groupCard('smart','artwork').innerText(),/Plex off/);
  await groupCard('smart','artwork').click();
  assert.equal(await admin.locator('#profilePlexArtworkSection').isVisible(),false);
  await admin.locator('[data-settings-panel="artwork"] [data-settings-link="smart/plex"]').click();
  await admin.locator('#profilePlexMode').selectOption('full');
  await backToGroup('smart');
  await groupCard('smart','artwork').click();
  assert.equal(await admin.locator('#profileCinemaControls').isVisible(),true);
  await backToGroup('smart');
  await groupCard('smart','plex').click();
  await admin.locator('#profilePlexMode').selectOption(originalPlex);
  await openGroup('experience');
  assert.equal(await admin.locator('[data-settings-grid="experience"] .widget-choice').count(),4);
  await groupCard('experience','briefing').click();
  const originalMorning=await admin.locator('#profileMorning').isChecked();
  await admin.locator('#profileMorning').check();
  assert.equal(await admin.locator('#profileMorningControls').isVisible(),true);
  await backToGroup('experience');
  assert.match(await groupCard('experience','briefing').innerText(),/Enabled/);
  await groupCard('experience','briefing').click();
  await admin.locator('#profileMorning').setChecked(originalMorning);
  await openGroup('appearance');
  await admin.locator('[data-settings-grid="appearance"] [data-settings-choice="headers"]').click();
  await admin.locator('#profileCardHeaderMode').selectOption('custom');
  await admin.locator('#profileMinimalHeaders').click();
  await admin.locator('[data-widget-header="News"]').selectOption('icon');
  assert.equal(await admin.locator('#profileScreenGrid [data-preview-slot="0"] .profile-card-label').isVisible(),false);
  await admin.setViewportSize({width:1440,height:650});
  await admin.locator('#profileResetHeaders').scrollIntoViewIfNeeded();
  assert.ok(await admin.locator('#profileSave').evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight}),'Save should stay visible while editing long settings');
  await admin.setViewportSize({width:390,height:844});
  assert.ok(await admin.locator('body').evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await backToGroup('appearance');
  assert.equal(await groupCard('appearance','headers').isVisible(),true);
  assert.match(await groupCard('appearance','headers').innerText(),/Customized individually/);
  await admin.setViewportSize({width:1440,height:900});
  console.log('Unified settings navigation: 14 section cards, one editor at a time, keyboard focus, draft retention, conditional Plex/briefing controls, sticky Save and mobile passed.');
  await admin.locator('#profileScreenGrid [data-preview-slot="4"]').click();
  await admin.locator('#profileBottomStripMode').selectOption('news');
  await admin.locator('#profileNewsShortcut').click();
  await admin.locator('#profileNewsCategories [data-news-category="technology"]').check();
  await admin.locator('#profileNewsCategories [data-news-category="rss"]').check();
  await admin.locator('#profileNewsRSSFeeds').fill('https://news.example.com/rss.xml');
  await admin.locator('#profileNewsRSSFeeds').blur();
  await admin.locator('#rss-name-0').fill('KING 5');await admin.locator('#rss-name-0').blur();
  await admin.locator('#rss-category-0').fill('Local News');await admin.locator('#rss-category-0').blur();
  await admin.locator('#rss-logo-0').fill('https://news.example.com/logo.png');await admin.locator('#rss-logo-0').blur();

  await admin.locator('#profilePreviewFull').click();
  const frame=admin.frameLocator('#profileLiveFrame');
  await frame.locator('#browserBottomStrip.has-news').getByText('Technology headline <example>',{exact:true}).waitFor();
  assert.deepEqual(previewSettings.bottomStripWidgets,['news']);assert.ok(previewSettings.newsCategories.includes('technology'));assert.deepEqual(previewSettings.newsRSSFeeds,['https://news.example.com/rss.xml']);assert.deepEqual(previewSettings.newsRSSBranding,[{url:'https://news.example.com/rss.xml',name:'KING 5',categoryLabel:'Local News',logoURL:'https://news.example.com/logo.png',showLogo:true}]);
  assert.equal(previewSettings.cardHeaderMode,'custom');assert.equal(previewSettings.widgetHeaders.Clock,'hidden');
  assert.equal(await frame.locator('[data-widget="Clock"] h2').isVisible(),false);
  assert.equal(await frame.locator('#browserBottomStrip>strong').innerText(),'▤');
  assert.equal(await frame.locator('.browser-four-card').count(),4);
  assert.equal(await frame.locator('#dashboardBrandTitle').textContent(),'Example Home');
  assert.equal(previewSettings.dashboardTitleColor,'#ffb454');assert.equal(previewSettings.dashboardSubtitleColor,'#b5f0ef');
  assert.equal(await frame.locator('#dashboardBrandTitle').evaluate(el=>getComputedStyle(el).color),'rgb(255, 180, 84)');
  assert.equal(await frame.locator('#dashboardBrandSubtitle').evaluate(el=>getComputedStyle(el).color),'rgb(181, 240, 239)');
  assert.equal(await admin.locator('#profileLiveFrame').evaluate(f=>f.style.width),'1920px');
  assert.equal(await frame.locator('body').evaluate(()=>innerWidth),1920);
  await frame.locator('#clockInfo').getByText('Calendar test event',{exact:true}).waitFor();
  assert.equal(await frame.locator('#eventReminderOverlay').isVisible(),false);
  await admin.locator('#profilePreviewResolution').selectOption('3840x2160');
  assert.equal(await frame.locator('body').evaluate(()=>innerWidth),3840);
  const frameBounds=await frame.locator('body').evaluate(()=>({w:innerWidth,h:innerHeight,sw:document.documentElement.scrollWidth,sh:document.documentElement.scrollHeight}));
  assert.deepEqual(frameBounds,{w:3840,h:2160,sw:3840,sh:2160});
  await admin.locator('#profileClosePreview').click();
  assert.equal(await admin.locator('#profileTVModal').isVisible(),false);
  await admin.locator('#profileNewsLocalOnly').click();
  assert.deepEqual(await admin.locator('#profileNewsCategories input:checked').evaluateAll(inputs=>inputs.map(i=>i.dataset.newsCategory)),['local']);
  assert.equal(await admin.locator('#profileNewsLocation').inputValue(),'');
  assert.match(await admin.locator('#profileNewsWeatherLocation').innerText(),/New York, New York · ZIP 10001/);
  await admin.locator('#profileNewsLocation').fill('Boston, MA');
  await admin.locator('#profileNewsLocation').blur();
  assert.match(await admin.locator('#profileNewsWeatherLocation').innerText(),/override/);
  await admin.locator('#profileNewsLocalOnly').click();
  await admin.locator('#profilePreviewFull').click();
  assert.deepEqual(previewSettings.newsCategories,['local']);assert.equal(previewSettings.newsLocation,'');
  await admin.locator('#profileClosePreview').click();

  // The widget manager stays scoped to the active profile and contains all settings.
  await admin.locator('#profileWidgetsBack').click();
  await admin.locator('[data-widget-choice="weather"]').click();
  assert.equal(await admin.locator('#profileWeatherZip').inputValue(),'10001');
  assert.equal(await admin.locator('#profileNewsSettings').isVisible(),false);
  assert.equal(await admin.locator('[data-widget-panel]:visible').count(),1);
  await admin.locator('#profileWidgetsBack').click();
  await admin.locator('[data-widget-choice="photos"]').click();
  await admin.locator('#profilePhotoInterval').selectOption('60');
  await admin.getByRole('checkbox',{name:'Family iCloud · iCloud'}).check();
  await admin.getByRole('checkbox',{name:'Bandit uploads · 0 photos'}).check();
  assert.deepEqual(await admin.evaluate(()=>profileDraft.settings.photoWidgetAlbumIds),photoAlbums.map(a=>a.id));
  await admin.locator('#profileClearPhotoLibrary').click();
  assert.deepEqual(await admin.evaluate(()=>profileDraft.settings.photoWidgetAlbumIds),[]);

  await admin.locator('#adminSidebar [data-page="services"]').click();
  await admin.locator('#servicePlexStatus').getByText('Webhook enabled').waitFor();
  assert.equal(await admin.locator('#serviceGrid .service-card').count(),3);
  await admin.locator('[data-service="plex"]').click();
  await admin.locator('#plexConnectionStatus').getByText('Webhook enabled · waiting for Plex events').waitFor();
  await admin.locator('#serviceBack').click();
  await admin.setViewportSize({width:390,height:844});
  assert.equal(await admin.locator('#serviceGrid').isVisible(),true);
  assert.ok(await admin.locator('body').evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await admin.setViewportSize({width:1440,height:900});
  await admin.locator('[data-service="voyage"]').click();
  await admin.locator('#voyageConnectionStatus').getByText('Not connected',{exact:true}).waitFor();
  await admin.locator('#voyageEndpoint').fill(voyageEndpoint);
  await admin.locator('#voyageAccessToken').fill(voyageToken);
  await admin.locator('#voyageConnect').click();
  await admin.locator('#voyageConnectionStatus').getByText('Connected',{exact:true}).waitFor();
  assert.equal(await admin.locator('#voyageAccessToken').inputValue(),'');
  assert.match(await admin.locator('#voyageUpcoming').innerText(),/Alaska Adventure/);
  assert(!JSON.stringify(await admin.evaluate(()=>({...localStorage,...sessionStorage}))).includes(voyageToken));
  await admin.locator('#voyageRefresh').click();
  await admin.locator('#voyageActionMessage').getByText('Voyages synchronized.').waitFor();
  const voyagePage=await browser.newPage({viewport:{width:1920,height:1080}});
  const voyageErrors=await fixtures(voyagePage,'display',false,{zone:'America/Los_Angeles',epoch:Date.parse('2031-01-01T12:00:00Z')});
  await voyagePage.goto(base);
  await voyagePage.waitForFunction(()=>syncIdentityKnown&&syncRole==='display'&&managedVoyageFeed?.connected);
  await voyagePage.evaluate(()=>{s.tvBrowserSlots=[{id:0,widgets:['MyVoyageBoard'],seconds:0},{id:1,widgets:['Clock'],seconds:0},{id:2,widgets:['Calendar'],seconds:0},{id:3,widgets:['Photos'],seconds:0}];render()});
  const voyageCard=voyagePage.locator('#grid [data-widget="MyVoyageBoard"]');
  await voyageCard.getByText('Alaska Adventure',{exact:true}).waitFor();
  const shipFrame=voyageCard.locator('.ship-photo-wrap');
  assert.equal(await shipFrame.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)','Ship photo has no dark frame');
  assert.equal(await shipFrame.locator('img').evaluate(el=>getComputedStyle(el).objectFit),'contain','Ship photos remain uncropped');
  const checkVoyageLayout=async (expected)=>{
   await voyageCard.locator(expected==='stacked'?'.tv-voyage.stacked':'.tv-voyage:not(.stacked)').waitFor();
   await voyagePage.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const bounds=await voyageCard.evaluate(card=>{
    const box=card.querySelector('.widget-content'),photo=card.querySelector('.ship-photo-wrap'),details=card.querySelector('.tv-voyage-details');
    const r=el=>{const {top,bottom,left,right,width,height}=el.getBoundingClientRect();return {top,bottom,left,right,width,height}};
    return {content:r(box),photo:r(photo),details:r(details),overflow:box.scrollHeight-box.clientHeight};
   });
   if(expected==='stacked'){
    assert.ok(bounds.photo.bottom<=bounds.details.top+2,'Photo is above details');
    assert.ok(bounds.details.width>=bounds.content.width-3,'Stacked details use the entire card width');
   }else assert.ok(bounds.photo.right<=bounds.details.left+2,'Side-by-side photo and details');
   assert.ok(bounds.photo.height>15&&bounds.details.bottom<=bounds.content.bottom+3,'Voyage card fits without clipping its photo or countdown: '+JSON.stringify(bounds));
   assert.ok(bounds.overflow<=3,'Voyage card does not scroll: '+JSON.stringify(bounds));
  };
  await checkVoyageLayout('stacked');
  await voyagePage.evaluate(()=>{s.voyagePhotoLayout='side';render()});
  await checkVoyageLayout('side');
  // Even with a long title and a short TV card, the stacked photo and countdown fit.
  await voyagePage.evaluate(()=>{s.voyagePhotoLayout='stacked';managedVoyageFeed.voyages[0].name='7-DAY CARIBBEAN ROUND-TRIP GALVESTON: HARVEST CAYE, COSTA MAYA, ROATAN & COZUMEL';render()});
  await voyagePage.setViewportSize({width:1600,height:680});
  await checkVoyageLayout('stacked');
  await voyagePage.evaluate(()=>{s.voyagePhotoLayout='auto';render()});
  await checkVoyageLayout('side');
  await voyagePage.setViewportSize({width:1100,height:1250});
  await voyagePage.waitForFunction(()=>{const box=document.querySelector('[data-widget="MyVoyageBoard"] .widget-content');return box&&box.clientHeight>=230&&box.clientHeight>=box.clientWidth*.42});
  await checkVoyageLayout('stacked');
  await voyagePage.setViewportSize({width:1920,height:1080});
  await voyagePage.evaluate(()=>{s.voyagePhotoLayout='stacked';managedVoyageFeed.voyages[0].name='Alaska Adventure';render()});

  await voyagePage.evaluate(()=>{voyageLast=Date.now()-31000;rotateCompactCards()});
  await voyageCard.getByText('Caribbean Voyage',{exact:true}).waitFor();
  await voyagePage.evaluate(()=>{s.voyageShowPhoto=false;s.voyageShowCountdown=false;s.voyageRotateSeconds='0';render()});
  await voyageCard.getByText('Alaska Adventure',{exact:true}).waitFor();
  assert.equal(await voyageCard.locator('.ship-photo-wrap,#countdown').count(),0);
  await voyagePage.evaluate(()=>{voyageLast=Date.now()-120000;rotateCompactCards()});
  assert.match(await voyageCard.innerText(),/Alaska Adventure/);
  assert(!JSON.stringify(await voyagePage.evaluate(()=>({...localStorage,...sessionStorage}))).includes(voyageToken));
  await voyagePage.close();
  assert.deepEqual(voyageErrors,[]);
  await admin.locator('#serviceVoyageProfile').click();
  assert.equal(await admin.locator('#profileSelect').inputValue(),profileId);
  assert.equal(await admin.locator('#profilePhotoInterval').inputValue(),'60');
  assert.equal(await admin.locator('[data-widget-choice="voyage"]').getAttribute('aria-pressed'),'true');
  assert.equal(await admin.locator('#profileAssignmentSection').isVisible(),false);
  await admin.locator('#profileVoyageStatus').getByText('Connected',{exact:true}).waitFor();
  assert.match(await admin.locator('#profileVoyageUpcoming').innerText(),/Alaska Adventure/);
  assert.equal(await admin.locator('#profileVoyageManual').getAttribute('open'),null);
  assert.equal(await admin.locator('#profileVoyageShowPhoto').isChecked(),true);
  assert.equal(await admin.locator('#profileVoyagePhotoLayout').inputValue(),'stacked');
  await admin.locator('#profileVoyagePhotoLayout').selectOption('auto');
  assert.equal(await admin.locator('#profileVoyageShowCountdown').isChecked(),true);
  assert.equal(await admin.locator('#profileVoyageRotateSeconds').inputValue(),'30');
  await admin.locator('#profileVoyageShowPhoto').uncheck();
  await admin.locator('#profileVoyageShowCountdown').uncheck();
  await admin.locator('#profileVoyageRotateSeconds').selectOption('60');
  assert.deepEqual(await admin.evaluate(()=>[profileDraft.settings.voyageShowPhoto,profileDraft.settings.voyageShowCountdown,profileDraft.settings.voyageRotateSeconds,profileDraft.settings.voyagePhotoLayout]),[false,false,'60','auto']);
  assert.equal(await admin.evaluate(()=>profileVoyageSample(profileDraft.settings)[1]),'Alaska Adventure');
  // Leave the existing saved profile intact for later pairing tests.
  voyageFixture={connected:false,status:'not_connected',stale:false,lastSuccessfulSync:null,voyages:[],voyage:null,endpoint:''};
  // Reopen a clean saved profile: compact assignment button, optional dialog.
  admin.on('dialog',dialog=>dialog.accept());
  await admin.locator('#profileSelect').selectOption('__default__');
  await admin.waitForFunction(()=>document.getElementById('profileSelect').value==='__default__');
  await admin.locator('#profileSelect').selectOption(profileId);
  await admin.locator('#profileAssignmentOpen').click();
  assert.equal(await admin.locator('#profileAssignmentSection').isVisible(),true);
  await admin.locator('#profileAssignmentClose').click();
  assert.equal(await admin.locator('#profileAssignmentSection').isVisible(),false);
  await admin.locator('#adminSidebar [data-page="pair"]').click();
  await admin.locator('#pairProfile option[value="'+profileId+'"]').waitFor({state:'attached'});
  assert.equal(await admin.locator('#pairProfile').inputValue(),'master');
  await admin.locator('#pairProfile').selectOption(profileId);
  await admin.locator('#pairCode').fill('123456');
  await admin.locator('#pairName').fill('Kitchen Pi');
  await admin.locator('#pairApprove').click();
  await admin.locator('#message').getByText('Approved Kitchen Pi · Living room. The display will connect automatically.').waitFor();
  assert.deepEqual(pairedRequest,{code:'123456',name:'Kitchen Pi',profileId});
  assert.deepEqual(adminErrors,[]);console.log('Admin: master save, layout map, 1080p/4K preview, widget manager, Connected Services and assignment dialog passed.');
  await admin.close();
  savedSettings={...config,cardHeaderMode:'custom',widgetHeaders:{Clock:'hidden',Photos:'icon'}};
  const tv=await browser.newPage({viewport:{width:1920,height:1080},...(compatibilityDir?{userAgent:'Mozilla/5.0 (SMART-TV; Linux; Tizen 6.5) SamsungBrowser/4.0'}:{})});
  await tv.clock.install({time:testTime});
  await tv.addInitScript(()=>localStorage.setItem('dx-device-token','test-device'));
  const tvErrors=await fixtures(tv,'display');await tv.goto(base);await tv.locator('#settings').waitFor({state:'hidden'});
  landscape(await layoutBounds(tv));
  assert.equal(await tv.locator('[data-widget="Clock"] h2').isVisible(),false);
  assert.equal(await tv.locator('[data-widget="Photos"] h2 .widget-title').isVisible(),false);
  assert.equal(await tv.locator('[data-widget="Photos"] h2 .widget-icon').isVisible(),true);
  if(compatibilityDir)assert.equal(await tv.locator('script[src^="/app.compat.js"]').count(),1);
  assert.equal(await tv.locator('#adminLink').isVisible(),false);
  const popup=tv.locator('#eventReminderOverlay');
  await popup.waitFor();
  assert.match(await popup.innerText(),/STARTING IN 30 MINUTES.*Calendar test event/s);
  assert.equal(await popup.locator('button').count(),0);
  assert.match(await tv.locator('#clockInfo').innerText(),/Calendar test event/);
  await tv.clock.fastForward(16000);
  assert.equal(await popup.isVisible(),false);
  assert.equal(await tv.locator('#browserBottomStrip').isVisible(),true);
  await tv.reload();
  await tv.waitForFunction(()=>syncIdentityKnown&&calendarEvents.length>0);
  await tv.clock.fastForward(2500);
  assert.equal(await popup.isVisible(),false);
  householdFixture={occasions:[{id:'birthday',title:'Alex’s Birthday',date:'2026-12-16',type:'birthday',detail:'Turning 20',calendar:true}],messages:[{key:'test-custom:1',title:'Garbage night <test>',message:'Take out the bins',style:'banner',duration:15,priority:'normal',interruptLive:false,color:'#38bdf8',icon:'bell',expiresAt:+testTime+300000}]};
  // Simulate a blocked shared-layout sync. The independent delivery poll must still work.
  await tv.evaluate(()=>{syncBusy=true});
  await tv.clock.fastForward(11000);
  const scheduled=tv.locator('#scheduledMessageOverlay');await scheduled.waitFor();
  assert.match(await scheduled.innerText(),/Garbage night <test>.*Take out the bins/s);assert.equal(await scheduled.locator('test').count(),0);assert.equal(await scheduled.evaluate(el=>el.classList.contains('event-reminder-banner')),true);
  assert.ok(await tv.evaluate(()=>upcomingOccasions().some(e=>e.title==='Alex’s Birthday')));
  assert.ok(await tv.evaluate(()=>upcomingCalendarEvents().some(e=>e.title==='Alex’s Birthday')));
  await tv.clock.fastForward(16000);assert.equal(await scheduled.isVisible(),false);
  await tv.reload();await tv.waitForFunction(()=>householdOccasions.length===1);assert.equal(await scheduled.isVisible(),false);
  householdFixture={occasions:[],messages:[]};
  await tv.evaluate(()=>{syncBusy=false});
  await tv.evaluate(()=>applyRemoteControls({revision:2,nightClock:true}));
  assert.equal(await tv.locator('#remoteClock').isVisible(),true);assert.equal(await tv.locator('#browserBottomStrip').isVisible(),false);assert.equal(await tv.locator('#grid').isVisible(),false);
  assert.deepEqual(tvErrors,[]);console.log('Paired browser: 30-minute reminder, auto-dismiss, no repeat after reload, visibility and night clock passed.');
  await tv.close();
  // All-display messages may also appear on an ordinary signed-in dashboard.
  householdFixture={occasions:[],messages:[{key:'test-web:1',title:'Browser announcement',message:'All screens',style:'full',duration:30,priority:'normal',interruptLive:false,color:'#38bdf8',icon:'message',expiresAt:+testTime+300000}]};
  savedSettings={...config,eventReminderEnabled:false};
  const ordinary=await browser.newPage({viewport:{width:1280,height:720}});
  await ordinary.clock.install({time:testTime});const ordinaryErrors=await fixtures(ordinary);
  await ordinary.goto(base);await ordinary.locator('#scheduledMessageOverlay').getByText('Browser announcement').waitFor();
  assert.equal(await ordinary.evaluate(()=>handsFreeDisplay()),false);
  await ordinary.locator('#scheduledDismiss').click();assert.equal(await ordinary.locator('#scheduledMessageOverlay').isVisible(),false);
  assert.deepEqual(ordinaryErrors,[]);await ordinary.close();householdFixture={occasions:[],messages:[]};
  // A profile can independently select News as a main card and in the bottom rotation.
  savedSettings={...config,newsCategories:['technology','travel'],newsStyle:'headline',newsRotateSeconds:15,newsRefreshMinutes:15,newsMaxAgeHours:24,bottomStripWidgets:['stocks','news','facts'],tvBrowserSlots:config.tvSlots.map((slot,i)=>i===3?{...slot,widgets:['News']}:slot)};
  const news=await browser.newPage({viewport:{width:1920,height:1080}});
  const newsErrors=await fixtures(news);await news.clock.install({time:testTime});await news.goto(base);
  const newsCard=news.locator('.browser-four-card[data-widget="News"]');
  await newsCard.getByText('Technology headline <example>',{exact:true}).waitFor();
  assert.match(await newsCard.innerText(),/Example publisher/);
  assert.equal(await newsCard.locator('.news-publisher-logo').getAttribute('src'),publisherLogo);
  await news.waitForFunction(()=>{const img=document.querySelector('[data-widget="News"] .news-publisher-logo');return img?.complete&&img.naturalWidth>0});
  assert.equal(await newsCard.locator('.news-headline a, a.news-headline').count(),1);
  assert.equal(await newsCard.locator('example').count(),0);
  landscape(await layoutBounds(news));
  await news.evaluate(()=>{bottomStripLast=0;rotateBrowserBottomStrip()});
  await news.locator('#browserBottomStrip.has-news').getByText('Technology headline <example>',{exact:true}).waitFor();
  await news.evaluate(()=>{newsLastRotate=0;rotateNews()});
  await news.locator('#browserBottomStrip').getByText('Cruise headline',{exact:true}).waitFor();
  await news.evaluate(()=>{newsLastRotate=0;rotateNews()});
  await newsCard.getByText('Western Washington forecast',{exact:true}).waitFor();
  assert.equal(await newsCard.locator('.news-publisher').innerText(),'KING 5');
  assert.equal(await newsCard.locator('.news-category').innerText(),'Local News');
  assert.doesNotMatch(await newsCard.innerText(),/Custom RSS feeds/);
  assert.equal(await news.locator('#browserBottomStrip .news-publisher').innerText(),'KING 5');
  assert.equal(await news.locator('#browserBottomStrip .news-publisher-logo').getAttribute('src'),publisherLogo);
  await news.evaluate(()=>{s.newsStyle='list';render()});
  assert.equal(await newsCard.locator('.news-list .news-publisher').first().innerText(),'KING 5');
  await news.evaluate(()=>{s.newsStyle='headline';render()});
  await news.evaluate(()=>{s.newsShowSource=false;s.newsShowTime=false;s.displayMode=true;render()});
  assert.equal(await newsCard.locator('a.news-headline').count(),0);
  assert.doesNotMatch(await newsCard.innerText(),/KING 5/);assert.equal(await newsCard.locator('.news-publisher-logo').count(),0);
  await news.evaluate(()=>{bottomStripLast=0;rotateBrowserBottomStrip()});
  await news.locator('#browserBottomStrip').getByText('Example fact',{exact:true}).waitFor();
  await news.setViewportSize({width:390,height:844});
  assert.ok((await layoutBounds(news)).page[0]<=390);
  await news.evaluate(()=>{s.bottomStripWidgets=['news'];s.newsStyle='ticker';bottomStripFace=0;render()});
  assert.equal(await news.locator('#browserBottomStrip .news-ticker').count(),1);
  assert.equal(await newsCard.locator('.news-ticker').count(),0);
  assert.equal(await newsCard.locator('.news-headline').evaluate(el=>getComputedStyle(el).whiteSpace),'normal');
  await news.emulateMedia({reducedMotion:'reduce'});await news.evaluate(()=>render());
  assert.equal(await news.locator('#browserBottomStrip .news-ticker').count(),0);
  assert.deepEqual(newsErrors,[]);await news.close();
  console.log('News: profile widget, safe headline rendering, fifth-card rotation, source labels, reduced motion and mobile sizing passed.');
  // Regression: a paired Information Grid has News only in its sixth card,
  // not in its classic/native layout or the optional bottom strip. Use the
  // real backend eligibility predicate in the mocked news endpoint.
  savedSettings={...config,browserLayoutMode:'classic',browserLayoutSlots:{information:['Clock',"Today's Weather",'Photos','MyVoyageBoard','Mini Calendar','News'].map((w,id)=>({id,widgets:[w],seconds:0}))},bottomStripEnabled:false,newsCategories:['technology','travel'],newsMaxAgeHours:48};
  const libraryNews=await browser.newPage({viewport:{width:1920,height:1080}});
  await libraryNews.addInitScript(()=>localStorage.setItem('dx-device-token','news-library-test-display'));
  const libraryNewsErrors=await fixtures(libraryNews,'display',false,{zone:'America/Los_Angeles',epoch:+testTime,enforceNewsEnabled:true,layoutSchedule:{enabled:true,entries:[{time:'00:00',layout:'information'}]}});
  await libraryNews.clock.install({time:testTime});await libraryNews.goto(base);
  await libraryNews.waitForFunction(()=>document.querySelector('#grid').dataset.layout==='information');
  const libraryNewsCard=libraryNews.locator('[data-widget="News"]');
  await libraryNewsCard.getByText('Technology headline <example>',{exact:true}).waitFor();
  assert.equal(await libraryNewsCard.getAttribute('data-tv-slot'),'6');
  assert.equal(await libraryNews.locator('#browserBottomStrip').count(),0);
  assert.deepEqual(libraryNewsErrors,[]);await libraryNews.close();
  console.log('News: scheduled Information Grid, sixth card, actual server layout eligibility passed.');


  // Paired, account-scoped family feed: no data, active/expired/scheduled notes,
  // bare tracking numbers, independent skip flags, and preserved rotation order.
  savedSettings={...config,tvBrowserSlots:[
   {id:0,widgets:['Clock','Household Messages','News','Package Tracking','Calendar'],seconds:30},
   {id:1,widgets:['Weather'],seconds:0},{id:2,widgets:[],seconds:0},{id:3,widgets:['Photos'],seconds:0}
  ]};
  const family=await browser.newPage({viewport:{width:1920,height:1080}});
  const familyErrors=await fixtures(family,'display');await family.clock.install({time:testTime});await family.goto(base);
  await family.waitForFunction(()=>familyFeedData!==null);
  const face=family.locator('#grid [data-tv-slot="0"]');
  await family.evaluate(()=>{browserTVSlide[0]=0;browserTVLast[0]=1;rotateBrowserTV()});
  assert.equal(await face.getAttribute('data-widget'),'News');
  await family.evaluate(()=>{browserTVLast[0]=1;rotateBrowserTV()});
  assert.equal(await face.getAttribute('data-widget'),'Calendar');
  familyFixture={messages:[
   {title:'Feed pet <example>',description:'One cup of food',date:new Date(+testTime-60000).toISOString(),end:new Date(+testTime+60000).toISOString()},
   {title:'Later',description:'Not yet',date:new Date(+testTime+120000).toISOString(),end:new Date(+testTime+180000).toISOString()}
  ],trackingCandidates:[{trackingNumber:'1Z999AA10123456784',carrierHint:'UPS'}],stale:false,errors:{}};
  await family.evaluate(async()=>{familyLastFetch=0;await refreshFamily();browserTVSlide[0]=1;render()});
  await face.getByText('Feed pet <example>',{exact:true}).waitFor();
  assert.equal(await face.locator('example').count(),0);
  assert.doesNotMatch(await face.innerText(),/Not yet/);
  await family.evaluate(()=>{browserTVSlide[0]=3;render()});
  await face.getByText('1Z999AA10123456784',{exact:true}).waitFor();
  assert.match(await face.innerText(),/live status unavailable/);
  landscape(await layoutBounds(family));
  await family.evaluate(()=>{browserTVSlide[0]=1;render()});
  // Advance exactly across the end time without a new server response.
  await family.clock.setSystemTime(new Date(+testTime+60001));
  await family.evaluate(()=>{tickFamily()});
  assert.notEqual(await face.getAttribute('data-widget'),'Household Messages');
  familyFixture={messages:[],trackingCandidates:[],stale:false,errors:{}};
  await family.evaluate(async()=>{familyLastFetch=0;await refreshFamily();s.familyMessagesSkipEmpty=false;s.packageTrackingSkipEmpty=true;browserTVSlide[0]=1;render()});
  await face.getByText('No active household messages',{exact:true}).waitFor();
  await family.evaluate(()=>{s.packageTrackingSkipEmpty=false;browserTVSlide[0]=3;render()});
  await face.getByText('No packages to track',{exact:true}).waitFor();
  await family.setViewportSize({width:390,height:844});assert.ok((await layoutBounds(family)).page[0]<=390);
  assert.deepEqual(familyErrors,[]);await family.close();
  console.log('Family widgets: paired feed, skip-empty rotation, scheduled expiration, tracking-only presentation, independent toggles and mobile sizing passed.');
  // Favorite-team Game Day styling, missing artwork fallback, compact close and live focus.
  savedSettings={...config,sportsNFL:true,experienceGameDay:true,sportsBranding:'full',sportsBrandLogos:false};
  const gamePage=await browser.newPage({viewport:{width:1920,height:1080}});
  const gameErrors=await fixtures(gamePage);await gamePage.goto(base);
  await gamePage.waitForFunction(()=>document.getElementById('greeting').textContent.includes('Example User'));
  await gamePage.evaluate(()=>{
   s.sportsNFL=true;s.experienceGameDay=true;s.sportsBranding='full';s.sportsBrandLogos=false;
   const game={id:'123',teams:[{abbr:'SEA',name:'Seattle Seahawks',home:false,score:17,record:'8-5',logo:'https://a.espncdn.com/i/teamlogos/nfl/500/sea.png'},{abbr:'PHI',name:'Philadelphia Eagles',home:true,score:10,record:'4-9'}],status:{state:'live',detail:'Q3'}};
   nflData={team:'SEA',teamName:'Seattle Seahawks',game};favoriteFeeds.nfl=[nflData];nflLiveDetail={live:true,updatedAt:Date.now(),period:3,clock:'7:43',downDistance:'2nd & 5',fieldPosition:'SEA 38',field:{away:'SEA',home:'PHI',yards:38,firstDownYards:43,spot:'SEA 38'},lastPlay:'Example live play'};refreshGameTakeover('nfl:123');
  });
  const overlay=gamePage.locator('#gameTakeover');
  assert.equal(await overlay.isVisible(),true);
  assert.equal(await overlay.locator('.game-team-logo').count(),0);
  assert.equal(await overlay.locator('.game-team-code').first().textContent(),'SEA');
  assert.deepEqual(await overlay.locator('.game-team-record').allTextContents(),['8-5','4-9']);
  assert.ok((await overlay.locator('.experience-scoreboard').boundingBox()).width>1800);
  assert.match(await overlay.getAttribute('style'),/linear-gradient/);
  const dismiss=overlay.locator('#gameDismiss');
  const bounds=await dismiss.boundingBox();assert.ok(bounds.width<250&&bounds.height<65&&bounds.y<160,JSON.stringify(bounds));
  assert.equal(await overlay.locator('.nfl-field-away strong').textContent(),'SEA');
  assert.notEqual(await overlay.locator('.nfl-field-away').evaluate(el=>getComputedStyle(el).backgroundColor),await overlay.locator('.nfl-field-home').evaluate(el=>getComputedStyle(el).backgroundColor));
  const firstDown=overlay.locator('.nfl-field-firstdown');
  assert.equal(await firstDown.isVisible(),true);
  assert.equal(await firstDown.evaluate(el=>el.style.left),'43%');
  assert.equal(await firstDown.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 212, 71)');
  await gamePage.evaluate(()=>{nflLiveDetail.field.firstDownYards=33;nflLiveDetail.field.possession='PHI';refreshGameTakeover('nfl:123')});
  assert.equal(await firstDown.evaluate(el=>el.style.left),'33%');
  await gamePage.evaluate(()=>{nflLiveDetail.field.firstDownYards=null;refreshGameTakeover('nfl:123')});
  assert.equal(await firstDown.count(),0);
  await gamePage.evaluate(()=>{nflLiveDetail.field.firstDownYards=43;nflLiveDetail.field.possession='SEA';refreshGameTakeover('nfl:123')});
  await dismiss.focus();
  await gamePage.evaluate(()=>{nflData.game.teams[0].score=24;refreshGameTakeover('nfl:123')});
  assert.equal(await dismiss.evaluate(el=>document.activeElement===el),true);
  await gamePage.evaluate(()=>{s.sportsBrandLogos=true;refreshGameTakeover('nfl:123')});
  // Fixture rejects all external HTTP requests, including artwork.
  await overlay.locator('.game-team-code').first().waitFor({state:'visible'});
  // A successfully decoded provider image must replace the abbreviation.
  await gamePage.route('https://a.espncdn.com/i/teamlogos/**',route=>route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXcAAAAASUVORK5CYII=','base64')}));
  await gamePage.evaluate(()=>{nflData.game.teams[0].logo='https://a.espncdn.com/i/teamlogos/nfl/500/sea.png?fixture=1';nflData.game.teams[1].logo='https://a.espncdn.com/i/teamlogos/nfl/500/phi.png';refreshGameTakeover('nfl:123')});
  await gamePage.waitForFunction(()=>[...document.querySelectorAll('#gameTakeover .game-team-logo')].length===2&&[...document.querySelectorAll('#gameTakeover .game-team-logo')].every(img=>img.complete&&img.naturalWidth>0&&!img.hidden));
  // Missing record is omitted, with only the matching favorite's own feed record used.
  await gamePage.evaluate(()=>{nflData.record='8-5';delete nflData.game.teams[0].record;nflData.game.teams[1].record='<invalid>';refreshGameTakeover('nfl:123')});
  assert.deepEqual(await overlay.locator('.game-team-record').allTextContents(),['8-5']);
  await gamePage.setViewportSize({width:390,height:844});
  assert.equal(await overlay.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await gamePage.setViewportSize({width:1920,height:1080});
  await gamePage.evaluate(()=>{s.sportsBranding='neutral';refreshGameTakeover('nfl:123')});
  assert.equal(await overlay.locator('.game-team-logo').count(),0);
  assert.equal(await overlay.evaluate(el=>el.style.background),'');
  assert.equal(await firstDown.isVisible(),true);
  assert.equal(await firstDown.evaluate(el=>el.style.left),'43%');
  await gamePage.keyboard.press('Escape');assert.equal(await overlay.isVisible(),false);
  assert.deepEqual(gameErrors,[]);await gamePage.close();
  console.log('Game Day: team theme, season records, logo load/permission and failure fallback, compact control, first-down line in both directions, focus across score updates, neutral mode and Escape passed.');
  savedSettings=null;
  const timeFixture={zone:'America/Los_Angeles',epoch:Date.parse('2026-12-20T03:56:00Z')};
  const timePage=await browser.newPage({viewport:{width:1920,height:1080},timezoneId:'UTC'});
  const timeErrors=await fixtures(timePage,'display',false,timeFixture);
  await timePage.clock.install({time:new Date('2026-12-21T14:00:00Z')});
  await timePage.addInitScript(()=>localStorage.setItem('dx-device-token','test'));
  await timePage.goto(base);
  await timePage.waitForFunction(()=>document.getElementById('greeting').textContent.includes('Good evening')&&document.getElementById('time')?.textContent.includes('7:56'));
  assert.match(await timePage.locator('#date').innerText(),/December 19/);
  const before=await timePage.evaluate(()=>dashboardEpoch());
  await timePage.clock.runFor(3000);
  assert.ok(await timePage.evaluate(()=>dashboardEpoch())>=before+2900);
  timeFixture.zone='America/New_York';timeFixture.epoch+=3000;
  await timePage.evaluate(()=>refreshSharedSync());
  await timePage.waitForFunction(()=>document.getElementById('time')?.textContent.includes('10:56'));
  assert.match(await timePage.locator('#date').innerText(),/December 19/);
  assert.equal(await timePage.locator('#homeOSSettings').evaluate(el=>el.hidden),true);
  await timePage.evaluate(()=>{panel();$('dlg').showModal()});
  assert.ok((await timePage.locator('#dlg').boundingBox()).width<1920);
  await timePage.clock.fastForward(121000);
  assert.equal(await timePage.locator('#dlg').evaluate(el=>el.open),true);
  await timePage.locator('#close').click();
  assert.deepEqual(timeErrors,[]);await timePage.close();
  console.log('Shared time: wrong device clock, Pacific civil day, continuous ticking and live profile/account zone refresh passed.');
  // The native launcher opt-in must not alter profile/account time zone or ordinary web controls.
  const osPage=await browser.newPage({viewport:{width:1280,height:720},timezoneId:'UTC'});
  const osErrors=await fixtures(osPage,'display',false,timeFixture);
  await osPage.clock.install({time:new Date('2026-12-21T14:00:00Z')});
  await osPage.addInitScript(()=>{
   localStorage.setItem('dx-device-token','test');
   window.dxNativeOps=[];
   Object.defineProperty(window.chrome|| (window.chrome={}), 'runtime', {configurable:true,value:{sendMessage:(id,message,reply)=>{window.dxNativeOps.push(message.op);reply({ok:true});}}});
  });
  timeFixture.zone='America/Los_Angeles';timeFixture.epoch=Date.parse('2026-12-20T03:56:00Z');timeFixture.showSettingsButton=true;timeFixture.showNightButton=true;
  await osPage.goto(base+'/?dxos=1&dxos_tz=America%2FNew_York&dxos_clock=24');
  await osPage.waitForFunction(()=>document.getElementById('time')?.textContent.includes('22:56'));
  assert.equal(await osPage.locator('#homeOSSettings').evaluate(el=>el.hidden),false);
  assert.equal(await osPage.evaluate(()=>displayClock.getZone()),'America/New_York');
  assert.equal(await osPage.evaluate(()=>s.cachedEffectiveTimeZone),'America/Los_Angeles');
  assert.notEqual(await osPage.evaluate(()=>s.format),'24');
  for(const [width,height] of [[1280,720],[1920,1080],[1024,600]]){
   await osPage.setViewportSize({width,height});
   await osPage.locator('#night').click();
   const viewport=await osPage.evaluate(()=>({dim:document.body.classList.contains('dim'),filter:getComputedStyle(document.body).filter,rootOverflow:getComputedStyle(document.documentElement).overflow,bodyOverflow:getComputedStyle(document.body).overflow,
    width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight,innerWidth,innerHeight}));
   assert.ok(viewport.dim&&viewport.filter==='none'&&viewport.rootOverflow==='hidden'&&viewport.bodyOverflow==='hidden',JSON.stringify(viewport));
   assert.ok(viewport.width<=width+1&&viewport.height<=height+1,JSON.stringify(viewport));
   await osPage.locator('#night').click();
  }
  await osPage.setViewportSize({width:1280,height:720});

  timeFixture.zone='America/Chicago';
  await osPage.evaluate(()=>refreshSharedSync());
  assert.equal(await osPage.evaluate(()=>displayClock.getZone()),'America/New_York');
  assert.equal(await osPage.evaluate(()=>s.cachedEffectiveTimeZone),'America/Chicago');
  timeFixture.override='UTC';timeFixture.zone='UTC';
  await osPage.evaluate(()=>refreshSharedSync());
  assert.equal(await osPage.evaluate(()=>displayClock.getZone()),'UTC');
  assert.equal(await osPage.evaluate(()=>s.cachedDisplayZoneOverride),'UTC');
  timeFixture.override='local';timeFixture.zone='local';
  await osPage.evaluate(()=>refreshSharedSync());
  assert.equal(await osPage.evaluate(()=>displayClock.getZone()),'local');
  timeFixture.override=null;timeFixture.zone='America/Chicago';
  await osPage.evaluate(()=>refreshSharedSync());
  assert.equal(await osPage.evaluate(()=>displayClock.getZone()),'America/New_York');
  assert.equal(await osPage.evaluate(()=>s.cachedDisplayZoneOverride),undefined);

  await osPage.locator('#settings').click();
  assert.equal(await osPage.locator('#homeOSSettings').isVisible(),true);
  for(const [width,height] of [[1280,720],[1920,1080],[1024,600],[390,844]]){
   await osPage.setViewportSize({width,height});
   const d=await osPage.locator('#dlg').boundingBox();
   assert.ok(d.x===0&&d.y===0&&Math.abs(d.width-width)<1&&Math.abs(d.height-height)<1,JSON.stringify(d));
   const done=await osPage.locator('#close').boundingBox();
   assert.ok(done.x+done.width<=width&&done.y+done.height<=height);
   assert.equal(await osPage.locator('#panel').evaluate(el=>getComputedStyle(el).overflowY),'auto');
  }
  await osPage.setViewportSize({width:1280,height:720});
  // Reset the idle timer after viewport resizing, which may take time under CI load.
  await osPage.keyboard.press('Tab');
  await osPage.clock.fastForward(119000);
  assert.equal(await osPage.locator('#dlg').evaluate(el=>el.open),true);
  await osPage.keyboard.press('Tab');
  await osPage.clock.fastForward(119000);
  assert.equal(await osPage.locator('#dlg').evaluate(el=>el.open),true);
  await osPage.clock.fastForward(1500);
  assert.equal(await osPage.locator('#dlg').evaluate(el=>el.open),false);
  // Reopening starts a fresh two-minute window; native device handoff still works.
  await osPage.locator('#settings').click();
  assert.equal(await osPage.locator('#homeOSSettings').isVisible(),true);
  await osPage.locator('#homeOSSettings').click();
  await osPage.waitForFunction(()=>window.dxNativeOps.includes('open-settings')&&!document.getElementById('dlg').open);
  assert.deepEqual(osErrors,[]);await osPage.close();
  console.log('Home OS: night mode viewport containment, scrollable full-screen Settings, native device handoff, and profile time-zone inheritance passed.');
  // Home OS pairing is mandatory even if the first request fails. Normal browsers
  // still offer Cancel, and approved pairing keeps the same persistent token flow.
  for(const required of [true,false]){
   const pairPage=await browser.newPage({viewport:{width:1280,height:720}});
   const pairErrors=await fixtures(pairPage,'display');
   let starts=0,approved=false;
   await pairPage.route('**/api/calendar/display/pair/start',async route=>{
    starts++;
    if(required&&starts===1)return route.fulfill({status:503,json:{error:'Temporary outage'}});
    return route.fulfill({json:{pairId:'pair-'+starts,pairSecret:'test-secret',code:'123456',expiresAt:Date.now()+60000}});
   });
   await pairPage.route('**/api/calendar/display/pair/status/*',async route=>route.fulfill({json:approved?{status:'approved',deviceToken:'paired-test-token'}:{status:'pending'}}));
   await pairPage.goto(base+'/?pair=1'+(required?'&dxos=1':''));
   await pairPage.locator('#tvPairOverlay').waitFor();
   assert.equal(await pairPage.locator('#tvPairCancel').isVisible(),!required);
   if(required){
    await pairPage.waitForFunction(()=>document.getElementById('tvPairMessage').textContent.includes('retry'));
    await pairPage.locator('#tvPairNew').click();
    await pairPage.waitForFunction(()=>document.getElementById('tvPairCode').textContent==='123 456');
    await pairPage.evaluate(()=>document.getElementById('tvPairCancel').click());
    assert.equal(await pairPage.locator('#tvPairOverlay').isVisible(),true);
    await pairPage.evaluate(()=>{pairData.expiresAt=0;return checkTvPairing()});
    assert.match(await pairPage.locator('#tvPairMessage').innerText(),/Code expired/);
    await pairPage.locator('#tvPairNew').click();
    await pairPage.waitForFunction(()=>document.getElementById('tvPairCode').textContent==='123 456');
    approved=true;
    await pairPage.evaluate(()=>checkTvPairing());
    assert.equal(await pairPage.locator('#tvPairOverlay').isVisible(),false);
    assert.equal(await pairPage.evaluate(()=>localStorage.getItem('dx-device-token')),'paired-test-token');
   }else{
    await pairPage.locator('#tvPairCancel').click();
    assert.equal(await pairPage.locator('#tvPairOverlay').isVisible(),false);
   }
   assert.deepEqual(pairErrors,[]);await pairPage.close();
  }
  console.log('Pairing: mandatory Home OS pairing, failed/expired code retry, approval and ordinary browser cancellation passed.');
  // Simulate a fresh Chromium profile after reboot with only the durable native
  // token surviving. The first dashboard sync must use the exact original
  // credential, not generate another pairing request.
  const recoveredPage=await browser.newPage({viewport:{width:1280,height:720}});
  const recoveredErrors=await fixtures(recoveredPage,'display');
  const originalToken='a'.repeat(64);
  let newPairRequests=0;
  await recoveredPage.route('**/api/calendar/display/pair/start',route=>{
   newPairRequests++;return route.fulfill({status:503,json:{}});
  });
  await recoveredPage.addInitScript(token=>{
   Object.defineProperty(window.chrome||(window.chrome={}), 'runtime', {configurable:true,value:{sendMessage:(id,message,reply)=>{
    reply(message.op==='pairing-read'?{ok:true,token}:{ok:true});
   }}});
  },originalToken);
  const firstSync=recoveredPage.waitForRequest(req=>new URL(req.url()).pathname.endsWith('/dashboard-sync/status'));
  await recoveredPage.goto(base+'/?pair=1&dxos=1');
  const restoredSync=await firstSync;
  assert.equal(restoredSync.headers()['x-digitaloxide-device-token'],originalToken);
  const restoredQuery=new URL(restoredSync.url()).searchParams;
  assert.ok(['0','1'].includes(restoredQuery.get('scheduleBlocked')));
  assert.ok(restoredQuery.get('scheduleZone'));
  await recoveredPage.waitForFunction(()=>document.getElementById('grid').children.length>0);
  assert.equal(await recoveredPage.evaluate(()=>localStorage.getItem('dx-device-token')),originalToken);
  assert.equal(await recoveredPage.locator('#tvPairOverlay').isVisible(),false);
  assert.equal(newPairRequests,0);
  assert.deepEqual(recoveredErrors,[]);
  await recoveredPage.close();
  console.log('Pairing: original display credential restored into a fresh Chromium context before dashboard sync.');
  // Native protocol v2: no fresh code even while the first three reads fail,
  // and the authoritative disk credential replaces stale browser storage.
  const strictPage=await browser.newPage({viewport:{width:1280,height:720}});
  const strictErrors=await fixtures(strictPage,'display');
  let strictStarts=0;
  await strictPage.route('**/api/calendar/display/pair/start',route=>{
   strictStarts++;return route.fulfill({status:503,json:{}});
  });
  await strictPage.addInitScript(token=>{
   localStorage.setItem('dx-device-token','b'.repeat(64));
   let reads=0;
   Object.defineProperty(window.chrome||(window.chrome={}), 'runtime', {configurable:true,value:{sendMessage:(id,message,reply)=>{
    if(message.op==='pairing-read')reply(++reads<=3?{ok:false}:{ok:true,token});
    else reply({ok:true});
   }}});
  },originalToken);
  await strictPage.goto(base+'/?pair=1&dxos=1&dxos_pairing=2');
  await strictPage.locator('#pairingRestoreNotice').waitFor({state:'visible'});
  await strictPage.waitForFunction(()=>document.getElementById('grid').children.length>0);
  assert.equal(await strictPage.evaluate(()=>localStorage.getItem('dx-device-token')),originalToken);
  assert.equal(await strictPage.locator('#tvPairOverlay').isVisible(),false);
  assert.equal(await strictPage.locator('#pairingRestoreNotice').isVisible(),false);
  assert.equal(strictStarts,0);assert.deepEqual(strictErrors,[]);
  await strictPage.close();
  console.log('Home OS v1.5.6: waiting gate prevents a new pair code and replaces a stale browser token.');
  // Full browser deployment test: simulate a staggered two-service release, keep a
  // real paired Home OS URL/token, refuse busy states and ensure a stale reload
  // cannot cause a loop. Then serve the new app and verify its real heartbeat.
  if(!compatibilityDir){
   const updatePage=await browser.newPage({viewport:{width:1280,height:720}});
   const updateErrors=await fixtures(updatePage,'display');
   await updatePage.clock.install({time:testTime});
   const release=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../dashboard-version.json'),'utf8')).version,plus=n=>{const parts=release.split('.').map(Number);parts[2]+=n;return parts.join('.')},next=plus(1),later=plus(2),token='c'.repeat(64);
   let target=release,backend=release,htmlVersion=release,servedApp=release,navs=0,heartbeats=[];
   const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8'),app=fs.readFileSync(path.resolve(__dirname,'../app.js'),'utf8');
   await updatePage.addInitScript(token=>{if(!localStorage.getItem('dx-device-token'))localStorage.setItem('dx-device-token',token);Object.defineProperty(window.chrome||(window.chrome={}), 'runtime', {configurable:true,value:{sendMessage:(id,message,reply)=>reply(message.op==='pairing-read'?{ok:true,token}:{ok:true})}})},token);
   await updatePage.route('**/dashboard-version.json',r=>r.fulfill({json:{version:target}}));
   await updatePage.route('**/api/calendar/health',r=>r.fulfill({json:{ok:true,configured:true,dashboardVersion:backend}}));
   await updatePage.route('**/index.html',r=>r.fulfill({contentType:'text/html',body:html.replaceAll(release,htmlVersion)}));
   await updatePage.route('**/app.js?*',r=>r.fulfill({contentType:'text/javascript',body:app.replace("DASHBOARD_VERSION='"+release+"'","DASHBOARD_VERSION='"+servedApp+"'")}));
   await updatePage.route('**/api/calendar/display/heartbeat',r=>{heartbeats.push(r.request().postDataJSON());return r.fulfill({json:{name:'Test Pi',deviceId:'test',controls:{revision:1}}})});
   const url=base+'/?dxos=1&dxos_clock=24';
   updatePage.on('framenavigated',frame=>{if(frame===updatePage.mainFrame())navs++});
   savedSettings={...config,eventReminderEnabled:false};
   await updatePage.goto(url);await updatePage.bringToFront();await updatePage.waitForFunction(()=>syncIdentityKnown&&syncInitialized);
   await updatePage.evaluate(()=>checkDashboardRelease());assert.equal(navs,1);
   target=next;
   // Advance the actual release polling timer; no explicit check invocation.
   await updatePage.clock.fastForward(61000);
   await updatePage.waitForFunction(()=>dashboardUpdate.state==='server-not-ready');assert.equal(navs,1);
   backend=next;await updatePage.evaluate(()=>checkDashboardRelease());assert.equal(await updatePage.evaluate(()=>dashboardUpdate.state),'server-not-ready');
   htmlVersion=next;
   await updatePage.evaluate(()=>{$('dlg').showModal()});
   await updatePage.evaluate(()=>checkDashboardRelease());assert.equal(await updatePage.evaluate(()=>dashboardUpdate.state),'settings');
   await updatePage.evaluate(()=>{$('dlg').close();nativeSettingsHoldUntil=Date.now()+120000});
   await updatePage.evaluate(()=>checkDashboardRelease());assert.equal(await updatePage.evaluate(()=>dashboardUpdate.state),'device-busy');
   await updatePage.evaluate(()=>{nativeSettingsHoldUntil=0;document.body.classList.add('remote-night-clock')});
   await updatePage.evaluate(()=>checkDashboardRelease());assert.equal(await updatePage.evaluate(()=>dashboardUpdate.state),'sleeping');
   assert.equal(await updatePage.evaluate(()=>{document.body.classList.remove('remote-night-clock');const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(dashboardNow());const minute=Number(parts.find(x=>x.type==='hour').value)*60+Number(parts.find(x=>x.type==='minute').value);const fmt=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');remoteScreenSchedule={schedule:{enabled:true,wake:fmt((minute+1)%1440),sleep:fmt((minute+2)%1440),zone:'UTC'}};return dashboardUpdateBlock()}),'sleeping');
   // Directly simulate a hidden/awake state-independent live overlay as well.
   await updatePage.evaluate(()=>{remoteScreenSchedule=null;$('gameTakeover').hidden=false});
   assert.equal(await updatePage.evaluate(()=>dashboardUpdateBlock()),'live');
   await updatePage.evaluate(()=>{$('gameTakeover').hidden=true;$('scheduledMessageOverlay').hidden=false});
   assert.equal(await updatePage.evaluate(()=>dashboardUpdateBlock()),'busy');
   await updatePage.evaluate(()=>{$('scheduledMessageOverlay').hidden=true});
   // A first reload is deliberately served the old app, then must stop instead of looping.
   await Promise.all([updatePage.waitForNavigation(),updatePage.evaluate(()=>{checkDashboardRelease()})]);
   await updatePage.waitForFunction(()=>syncIdentityKnown&&syncInitialized);
   await updatePage.evaluate(()=>checkDashboardRelease());assert.equal(await updatePage.evaluate(()=>dashboardUpdate.state),'refresh-required');assert.equal(navs,2);
   // A subsequent deployment with a different version may still proceed.
   target=later;backend=target;htmlVersion=target;servedApp=target;
   await Promise.all([updatePage.waitForNavigation(),updatePage.clock.fastForward(61000)]);
   await updatePage.waitForFunction(v=>syncIdentityKnown&&DASHBOARD_VERSION===v,later);
   await updatePage.evaluate(()=>heartbeatDisplay());
   await updatePage.waitForFunction(()=>!scheduleHeartbeatBusy);
   assert.equal(navs,3);assert.equal(updatePage.url(),url);
   assert.equal(await updatePage.evaluate(()=>localStorage.getItem('dx-device-token')),token);
   assert.ok(heartbeats.some(b=>b.dashboardVersion===later));
   assert.deepEqual(updateErrors,[]);await updatePage.close();
   console.log('Automatic releases: matching API/HTML, protected states, stale reload guard, later update and paired identity passed.');
  }



 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
