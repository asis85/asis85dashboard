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
const user={id:'admin',username:'asis85',role:'system-admin'};
const testTime=new Date('2026-12-16T16:00:00Z');
const events=[{title:'Calendar test event',date:new Date(testTime.getTime()+30*60*1000).toISOString()}];
const config={dashboardTitle:'Smouse Home',dashboardSubtitle:'Living room',dashboardSubtitleVisible:true,name:'Andrew',theme:'dark',widgets:layout.names,hidden:[],tvSlots:layout.positions.map((_,id)=>({id,widgets:[['Clock','Weather','Calendar','Photos'][id]],seconds:0})),tvBrowserStyle:false,bottomStripEnabled:true,bottomStripMode:'both',bottomStripSeconds:10,bottomStripHeight:14,stockTickerMovement:'rotate',stockTickerStyle:'compact',eventReminderEnabled:true,eventReminderLead:'30',eventReminderSeconds:'15',clockInfoLeft:'event',stockSymbols:'AAPL,MSFT,NVDA,AMZN,GOOG,TSLA',sportsNFL:false,sportsMLB:false};
const quotes=config.stockSymbols.split(',').map((symbol,i)=>({symbol,currency:'USD',price:100+i,previous:98+i,openPrice:99+i,state:'REGULAR'}));
let savedSettings,previewSettings,plexPlayback=null,pairedNight=false;
const profile={id:profileId,name:'Living room',settings:config,appearance:{backgroundColor:'#07111F',textColor:'#EDF6FF'},revision:1};
async function fixtures(page,role='admin'){
 const errors=[];page.on('pageerror',err=>errors.push(String(err)));
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base)return route.fulfill({status:503,contentType:'application/json',body:'{}'});
  if(url.pathname.startsWith('/api/calendar/')){
   const p=url.pathname.slice('/api/calendar'.length),method=route.request().method();
   let body={};
   if(p==='/status')body={authenticated:role==='admin',configured:true,user,connected:[]};
   else if(p==='/dashboard-sync/status')body={role,initialized:true,revision:1,accountId:'admin',...(role==='display'?{deviceControls:{revision:1,layoutMode:'minimal',compactSpacing:true,nightClock:pairedNight,showSettingsButton:false,showFullscreenButton:false,showNightButton:false}}:{})};
   else if(p==='/dashboard-sync/settings'){
    if(method==='PUT')savedSettings=route.request().postDataJSON().settings;
    body={initialized:true,revision:1,updatedAt:1,settings:savedSettings||config};
   }else if(p==='/dashboard-sync/plex'||p.endsWith('/plex'))body={playback:plexPlayback};
   else if(p==='/dashboard-sync/calendar'||p==='/events')body={events};
   else if(p==='/dashboard-profiles')body={profiles:[profile]};
   else if(p==='/dashboard-profiles/draft-preview'&&method==='POST'){previewSettings=route.request().postDataJSON().settings;body={previewId:'b'.repeat(32)}}
   else if(p.startsWith('/dashboard-profiles/draft-preview/'))body={name:'Draft',settings:previewSettings||config,appearance:profile.appearance};
   else if(p==='/display/devices')body={devices:[]};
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
  await page.waitForFunction(()=>document.getElementById('greeting').textContent.includes('Andrew'));
  await page.locator('.ticker-card').first().waitFor();await page.waitForFunction(()=>bottomFacts.length>0);
  landscape(await layoutBounds(page));
  assert.equal(await page.locator('#dashboardBrandTitle').textContent(),'Smouse Home');
  assert.equal(await page.locator('#dashboardBrandSubtitle').textContent(),'Living room');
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
   s.stockTickerMovement='scroll';s.bottomStripMode='stocks';
   marketData={quotes:[marketData.quotes[0]]};renderBrowserBottomStrip();
  });
  const track=page.locator('.ticker-track.ticker-moving');
  await track.waitFor();
  const animation=await track.evaluate(el=>{
   const style=getComputedStyle(el);
   return {count:style.animationIterationCount,distance:parseFloat(style.getPropertyValue('--ticker-distance')),copies:el.querySelectorAll('.ticker-copy').length};
  });
  assert.equal(animation.count,'infinite');
  assert.ok(animation.distance<0&&animation.copies>1);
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
  assert.deepEqual(errors,[]);console.log('Web dashboard: TV/mobile sizing, branding, stock/fact rotation and continuous single-symbol ticker passed.');
  await page.close();
  const admin=await browser.newPage({viewport:{width:1440,height:900}});const adminErrors=await fixtures(admin);
  await admin.clock.install({time:testTime});
  await admin.goto(base+'/admin#settings/widgets');await admin.waitForFunction(()=>document.getElementById('profileSelect').value==='__default__');await admin.locator('#profileTVSlots [data-select-slot]').first().waitFor();
  assert.equal(await admin.locator('#profileTVSlots [data-select-slot]').count(),5);
  await admin.locator('#profileScreenGrid [data-preview-slot="4"]').click();
  assert.equal(await admin.locator('#profileTVSlots [data-select-slot="4"]').getAttribute('aria-pressed'),'true');
  await admin.locator('#profileBottomStripHeight').selectOption('18');
  await admin.locator('#profileSave').click();await admin.waitForFunction(()=>document.getElementById('profileDirty').textContent==='Saved profile');
  assert.equal(savedSettings.bottomStripHeight,18);assert.equal(savedSettings.tvSlots.length,4);assert.equal(savedSettings.bottomStripEnabled,true);
  await admin.locator('[data-page="profiles"]').first().click();await admin.locator('#profileSelect').selectOption(profileId);
  assert.equal(await admin.locator('#profileScreenGrid .profile-tv-slot').count(),4);
  assert.equal(await admin.locator('#profileScreenGrid .profile-sample-bottom').count(),1);
  await admin.locator('#profilePreviewFull').click();
  const frame=admin.frameLocator('#profileLiveFrame');
  await frame.locator('#browserBottomStrip').waitFor();
  assert.equal(await frame.locator('.browser-four-card').count(),4);
  assert.equal(await frame.locator('#dashboardBrandTitle').textContent(),'Smouse Home');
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
  assert.deepEqual(adminErrors,[]);console.log('Admin: master save, layout map and 1080p/4K live draft preview passed.');
  await admin.close();
  savedSettings=null;
  const tv=await browser.newPage({viewport:{width:1920,height:1080},...(compatibilityDir?{userAgent:'Mozilla/5.0 (SMART-TV; Linux; Tizen 6.5) SamsungBrowser/4.0'}:{})});
  await tv.clock.install({time:testTime});
  await tv.addInitScript(()=>localStorage.setItem('dx-device-token','test-device'));
  const tvErrors=await fixtures(tv,'display');await tv.goto(base);await tv.locator('#settings').waitFor({state:'hidden'});
  landscape(await layoutBounds(tv));
  if(compatibilityDir)assert.equal(await tv.locator('script[src="/app.compat.js"]').count(),1);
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
  await tv.evaluate(()=>applyRemoteControls({revision:2,nightClock:true}));
  assert.equal(await tv.locator('#remoteClock').isVisible(),true);assert.equal(await tv.locator('#browserBottomStrip').isVisible(),false);assert.equal(await tv.locator('#grid').isVisible(),false);
  assert.deepEqual(tvErrors,[]);console.log('Paired browser: 30-minute reminder, auto-dismiss, no repeat after reload, visibility and night clock passed.');
  await tv.close();
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
