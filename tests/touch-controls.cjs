// Real Playwright touch events against the paired dashboard, not handler calls.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),base='http://dashboard.test',epoch=Date.parse('2026-12-31T18:00:00Z'),token='a'.repeat(64);
const choresFixture={day:'2026-12-31',members:[{id:'member',name:'Alex',color:'#56d6ed'}],tasks:[{id:'task',memberId:'member',title:'Feed the dogs',time:'17:00',points:5,status:'open'}],schedule:null};
const settings={name:'Wall',sportsNFL:false,sportsMLB:false,widgets:['Clock','Calendar','Chores','Weather'],hidden:[]};
const controls={revision:1,calendarQuickAccess:true,allowLocalProfileSwitch:true,showNightButton:true,showFullscreenButton:true,showSettingsButton:true};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},hasTouch:true,serviceWorkers:'block'}),errors=[],choreAttempts=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(t=>localStorage.setItem('dx-device-token',t),token);
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url()),p=u.pathname.slice('/api/calendar'.length);let data={};
   if(u.pathname.startsWith('/api/calendar/')){
    if(p==='/dashboard-sync/status')data={role:'display',accountId:'test',revision:1,initialized:true,effectiveTimeZone:'UTC',serverTime:epoch,deviceControls:controls};
    else if(p==='/dashboard-sync/settings')data={revision:1,updatedAt:1,settings,effectiveTimeZone:'UTC',serverTime:epoch};
    else if(p==='/display/heartbeat')data={deviceId:'test',name:'Wall',controls};
    else if(p==='/dashboard-sync/chores')data=choresFixture;
    else if(p==='/dashboard-sync/chores/complete'){
     assert.equal(route.request().headers()['x-digitaloxide-device-token'],token);
     const choice=route.request().postDataJSON();assert.equal(choice.taskId,'task');assert.equal(choice.memberId,'member');assert.equal(choice.day,choresFixture.day);
     choreAttempts.push(choice.pin);
     if(choice.pin!=='0123456789')return route.fulfill({status:401,json:{error:'Incorrect member or PIN'}});
     choresFixture.tasks[0].status='complete';data={status:'complete'};
    }else if(p==='/dashboard-sync/profile-selection')data={enabled:true,current:'test',profiles:[{id:'test',name:'Wall'}]};
    else if(p==='/dashboard-sync/calendar-grid')data={month:u.searchParams.get('month'),events:[]};
    return route.fulfill({json:data});
   }
   if(u.origin!==base)return route.fulfill({status:503,body:''});
   const file=path.join(root,u.pathname==='/'?'index.html':u.pathname.slice(1));
   if(!fs.existsSync(file)||fs.statSync(file).isDirectory())return route.fulfill({status:404});
   return route.fulfill({path:file,contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':undefined});
  });
  await page.goto(base);
  await page.waitForFunction(()=>syncRole==='display'&&syncIdentityKnown);
  await page.locator('#choresButton').waitFor();
  await page.locator('#choresButton').tap();
  await page.locator('#choresOverlay').waitFor();
  assert.match(await page.locator('#choreBoardList').innerText(),/Feed the dogs/);
  const taskButton=page.locator('[data-chore-task="task"]'),pin=page.locator('#choreBoardPin'),key=k=>page.locator('[data-chore-pin-key="'+k+'"]'),submit=page.locator('#chorePinSubmit');
  await taskButton.tap();
  await page.locator('#chorePinDialog').waitFor();
  assert.equal(await pin.getAttribute('type'),'password');
  assert.equal(await pin.getAttribute('inputmode'),'none');
  // 22-inch 1080p touchscreen and compact touch displays: all 12 keypad targets.
  for(const [width,height] of [[1920,1080],[1366,768],[1024,600],[390,844]]){
   await page.setViewportSize({width,height});
   const targets=await page.locator('[data-chore-pin-key]').evaluateAll(keys=>keys.map(k=>{const r=k.getBoundingClientRect();return {width:r.width,height:r.height,top:r.top,bottom:r.bottom,left:r.left,right:r.right}}));
   assert.equal(targets.length,12);
   assert.ok(targets.every(r=>r.width>=48&&r.height>=48&&r.left>=0&&r.top>=0&&r.right<=width&&r.bottom<=height));
  }
  await page.setViewportSize({width:1920,height:1080});
  await key('0').tap();await key('1').tap();await key('backspace').tap();
  assert.equal(await pin.inputValue(),'0');assert.equal(await submit.isDisabled(),true);
  await key('clear').tap();assert.equal(await pin.inputValue(),'');
  await key('9').tap();await page.locator('#chorePinCancel').tap();
  assert.equal(await pin.inputValue(),'');assert.equal(await page.locator('#chorePinDialog').isVisible(),false);assert.deepEqual(choreAttempts,[]);
  await taskButton.tap();
  for(const digit of '123456')await key(digit).tap();
  await submit.tap();
  await page.waitForFunction(()=>document.getElementById('choreBoardStatus').textContent.includes('Incorrect'));
  assert.equal(await pin.inputValue(),'');assert.equal(await submit.isDisabled(),true);
  // A physical keyboard remains supported; non-digit characters are discarded.
  await pin.fill('99abc');assert.equal(await pin.inputValue(),'99');
  await key('clear').tap();
  for(const digit of '0123456789')await key(digit).tap();
  await key('5').tap();assert.equal(await pin.inputValue(),'0123456789');
  await submit.tap();
  await page.waitForFunction(()=>document.getElementById('choreBoardProgress').textContent.includes('1 of 1'));
  assert.deepEqual(choreAttempts,['123456','0123456789']);
  assert.equal(await pin.inputValue(),'');
  await page.locator('#choreBoardClose').tap();
  assert.equal(await page.locator('#choresOverlay').isVisible(),false);
  await page.locator('#calendarButton').tap();await page.locator('#calendarOverlay').waitFor();
  await page.locator('#calendarClose').tap();assert.equal(await page.locator('#calendarOverlay').isVisible(),false);
  await page.locator('#displayProfileButton').tap();await page.locator('#displayProfileDialog').waitFor();
  await page.waitForFunction(()=>document.getElementById('displayProfileChoices').options.length===1);
  await page.locator('#displayProfileClose').tap();
  await page.locator('#settings').tap();await page.locator('#dlg').waitFor();
  await page.locator('#close').tap();
  await page.locator('#night').tap();assert.equal(await page.evaluate(()=>document.body.classList.contains('dim')),true);
  await page.locator('#night').tap();assert.equal(await page.evaluate(()=>document.body.classList.contains('dim')),false);
  // Fullscreen availability itself is browser/device-dependent; Chromium supports it.
  await page.locator('#full').tap();await page.waitForFunction(()=>!!document.fullscreenElement);
  await page.locator('#full').tap();await page.waitForFunction(()=>!document.fullscreenElement);
  assert.deepEqual(errors,[]);
  console.log('Touch controls: keypad layout, cancel, invalid PIN, leading zero, max length, server verification, calendar, profile, settings, night, fullscreen passed.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
