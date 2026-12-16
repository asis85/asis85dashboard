// Run with Playwright installed: node tests/browser-layout.cjs
// CHROMIUM_PATH may point to a local Chromium installation.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const layout=require('../dashboard-layout');
const base='http://dashboard.test';
const profileId='a'.repeat(24);
const user={id:'admin',username:'asis85',role:'system-admin'};
const config={name:'Andrew',theme:'dark',widgets:layout.names,hidden:[],tvSlots:layout.positions.map((_,id)=>({id,widgets:[['Clock','Weather','Calendar','Photos'][id]],seconds:0})),tvBrowserStyle:false,bottomStripEnabled:false,bottomStripMode:'both',bottomStripSeconds:10,bottomStripHeight:14,stockSymbols:'AAPL,MSFT,NVDA,AMZN,GOOG,TSLA',sportsNFL:false,sportsMLB:false};
const quotes=config.stockSymbols.split(',').map((symbol,i)=>({symbol,currency:'USD',price:100+i,previous:98+i,openPrice:99+i,state:'REGULAR'}));
let savedSettings,previewSettings,pairedNight=false;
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
   }else if(p==='/dashboard-profiles')body={profiles:[profile]};
   else if(p==='/dashboard-profiles/draft-preview'&&method==='POST'){previewSettings=route.request().postDataJSON().settings;body={previewId:'b'.repeat(32)}}
   else if(p.startsWith('/dashboard-profiles/draft-preview/'))body={name:'Draft',settings:previewSettings||config,appearance:profile.appearance};
   else if(p==='/display/devices')body={devices:[]};
   else if(p==='/public/stocks')body={quotes};
   else if(p==='/public/facts')body={facts:[{text:'Example fact',source:'FactFacts'}]};
   return route.fulfill({json:body});
  }
  const file=url.pathname==='/'?'index.html':url.pathname==='/admin'?'admin.html':url.pathname.slice(1);
  const local=path.resolve(__dirname,'..',file);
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
  await page.locator('.bottom-quote').first().waitFor();await page.waitForFunction(()=>bottomFacts.length>0);
  landscape(await layoutBounds(page));
  assert.deepEqual(await page.locator('.browser-four-card').evaluateAll(cards=>cards.map(c=>c.dataset.widget)),['Clock','Weather','Calendar','Photos']);
  assert.equal(await page.locator('.bottom-quote').count(),4);
  await page.evaluate(()=>{bottomStripLast=0;rotateBrowserBottomStrip()});
  assert.match(await page.locator('#browserBottomStrip').innerText(),/Example fact/);
  await page.evaluate(()=>{bottomStripLast=0;rotateBrowserBottomStrip()});
  assert.deepEqual(await page.locator('.bottom-quote>span').allTextContents(),['GOOG','TSLA']);
  await page.setViewportSize({width:1280,height:720});landscape(await layoutBounds(page));
  await page.setViewportSize({width:1024,height:768});landscape(await layoutBounds(page));
  await page.setViewportSize({width:390,height:844});
  const mobile=await layoutBounds(page);assert.equal(mobile.cards[0].x,mobile.cards[1].x);assert.ok(mobile.strip.y>=mobile.cards[3].bottom);assert.ok(mobile.page[0]<=390);
  assert.deepEqual(errors,[]);console.log('Web dashboard: 1920×1080, 1280×720, 1024×768, mobile and stock/fact rotation passed.');
  await page.close();
  const admin=await browser.newPage({viewport:{width:1440,height:900}});const adminErrors=await fixtures(admin);
  await admin.goto(base+'/admin#settings/widgets');await admin.locator('#masterTVSlots [data-select-slot]').first().waitFor();
  assert.equal(await admin.locator('#masterTVSlots [data-select-slot]').count(),4);
  await admin.locator('#editor [data-bottom-field="bottomStripHeight"]').selectOption('18');
  await admin.locator('#saveSettings').click();await admin.waitForFunction(()=>document.getElementById('pendingState').textContent==='All changes saved');
  assert.equal(savedSettings.bottomStripHeight,18);assert.equal(savedSettings.tvSlots.length,4);assert.equal(savedSettings.bottomStripEnabled,true);
  await admin.locator('[data-page="profiles"]').first().click();await admin.locator('#profileSelect').selectOption(profileId);
  assert.equal(await admin.locator('#profileScreenGrid .profile-tv-slot').count(),4);
  assert.equal(await admin.locator('#profileScreenGrid .profile-sample-bottom').count(),1);
  await admin.locator('#profilePreviewFull').click();
  assert.equal(await admin.locator('#profileFullGrid .profile-sample-bottom').count(),1);
  await admin.locator('#profileClosePreview').click();
  await admin.locator('#profileLiveInline').click();
  const frame=admin.frameLocator('#profileLiveFrame');
  await frame.locator('#browserBottomStrip').waitFor();
  assert.equal(await frame.locator('.browser-four-card').count(),4);
  assert.deepEqual(adminErrors,[]);console.log('Admin: master save, profile sample/fullscreen and live draft preview passed.');
  await admin.close();
  savedSettings=null;
  const tv=await browser.newPage({viewport:{width:1920,height:1080}});
  await tv.addInitScript(()=>localStorage.setItem('dx-device-token','test-device'));
  const tvErrors=await fixtures(tv,'display');await tv.goto(base);await tv.locator('#settings').waitFor({state:'hidden'});
  landscape(await layoutBounds(tv));
  assert.equal(await tv.locator('#adminLink').isVisible(),false);
  await tv.evaluate(()=>applyRemoteControls({revision:2,nightClock:true}));
  assert.equal(await tv.locator('#remoteClock').isVisible(),true);assert.equal(await tv.locator('#browserBottomStrip').isVisible(),false);assert.equal(await tv.locator('#grid').isVisible(),false);
  assert.deepEqual(tvErrors,[]);console.log('Paired browser: legacy layout mode, button visibility and clock-only mode passed.');
  await tv.close();
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
