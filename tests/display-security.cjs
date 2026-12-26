// Exercise the actual Admin UI with per-display mock API records.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const base='http://dashboard.test';
const profileId='a'.repeat(24);
const settings={name:'Example household',widgets:['Clock','Weather'],hidden:[]};
const profile={id:profileId,name:'Shared layout',settings,appearance:{},revision:1};
const displays=[
 {id:'kitchen',name:'Kitchen',client:'home-os',online:true,profileId,supportsScreenSchedule:true,controls:{factoryResetLocked:false,displayMode:true},screenSchedule:{revision:1,schedule:{enabled:false,wake:'06:00',sleep:'21:00',zone:'inherit'}}},
 {id:'hall',name:'Hall',client:'home-os',online:false,profileId,controls:{factoryResetLocked:false}},
 {id:'tablet',name:'Tablet',client:'apple-ipados-native',online:false,controls:{}}
];
const writes=[];
let failNext=false;
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base)return route.abort();
   if(url.pathname.startsWith('/api/calendar/')){
    const p=url.pathname.slice('/api/calendar'.length),method=route.request().method();
    let body={};
    if(p==='/status')body={authenticated:true,configured:true,user:{id:'owner',username:'Example owner',role:'user'},connected:[]};
    else if(p==='/account/time-zone')body={timeZone:'America/Los_Angeles',timeZones:['America/Los_Angeles'],serverTime:Date.now()};
    else if(p==='/dashboard-sync/settings')body={initialized:true,revision:1,settings};
    else if(p==='/dashboard-profiles')body={profiles:[profile]};
    else if(p==='/display/devices')body={devices:displays};
    else if(p.startsWith('/display/devices/')&&method==='PATCH'){
     const d=displays.find(x=>p==='/display/devices/'+x.id),patch=route.request().postDataJSON();
     assert.ok(d);
     writes.push({id:d.id,patch});
     if(failNext){failNext=false;return route.fulfill({status:503,json:{error:'Temporarily unavailable'}})}
     if(patch.name!==undefined)d.name=patch.name;
     for(const [key,value] of Object.entries(patch))if(key!=='name')d.controls[key]=value;
     body={device:d};
    }else if(p==='/display/devices/kitchen/screen-schedule'&&method==='PUT'){
     const patch=route.request().postDataJSON();writes.push({id:'kitchen',schedule:patch});
     displays[0].screenSchedule={revision:2,schedule:patch.schedule};body={screenSchedule:displays[0].screenSchedule};
    }
    return route.fulfill({json:body});
   }
   const file=url.pathname==='/admin'?'admin.html':url.pathname.slice(1);
   const local=path.resolve(__dirname,'..',file);
   if(!fs.existsSync(local)||fs.statSync(local).isDirectory())return route.fulfill({status:404});
   return route.fulfill({path:local,contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':undefined});
  });
  await page.goto(base+'/admin#displays');
  const kitchen=page.locator('[data-id="kitchen"]'),hall=page.locator('[data-id="hall"]'),tablet=page.locator('[data-id="tablet"]');
  const chip=card=>card.locator('[data-device="manage-security"]');
  const lock=card=>card.locator('[data-device="save-factory-reset"]');
  const tab=(card,section)=>card.locator('[data-device-section="'+section+'"]');
  const visiblePanel=card=>card.locator('[data-device-panel]:visible');
  const close=card=>card.locator('[data-device="close"]').click();
  await page.locator('#page-displays').waitFor();
  await chip(kitchen).waitFor();
  assert.equal(await chip(kitchen).textContent(),'Reset lock off');
  await kitchen.locator('[data-device="manage"]').click();
  assert.equal(await visiblePanel(kitchen).getAttribute('data-device-panel'),'device');
  await kitchen.locator('.device-label').fill('Kitchen renamed');
  await tab(kitchen,'security').click();
  assert.equal(await visiblePanel(kitchen).getAttribute('data-device-panel'),'security');
  await lock(kitchen).click();
  await kitchen.locator('[data-reset-feedback]').filter({hasText:'Factory Reset lock saved.'}).waitFor();
  assert.deepEqual(writes[0],{id:'kitchen',patch:{factoryResetLocked:true}});
  assert.equal(await chip(kitchen).textContent(),'Reset lock on');
  assert.equal(await chip(hall).textContent(),'Reset lock off');
  assert.equal(await lock(kitchen).textContent(),'Unlock Factory Reset');
  // A lock action never saves other pending device edits. Switching tabs preserves them.
  await tab(kitchen,'device').click();
  assert.equal(await kitchen.locator('.device-label').inputValue(),'Kitchen renamed');
  assert.equal(displays[0].name,'Kitchen');
  await tab(kitchen,'profiles').click();
  assert.equal(await kitchen.locator('[data-local-profile-restrictions]').isVisible(),false);
  await kitchen.locator('[data-tv-option="allowLocalProfileSwitch"]').check();
  await kitchen.locator('[data-profile-restrict]').check();
  assert.equal(await kitchen.locator('.local-profile-list').isVisible(),true);
  await tab(kitchen,'appearance').click();
  assert.equal(await kitchen.locator('[data-tv-color="backgroundColor"]').isVisible(),true);
  await kitchen.locator('[data-device="save"]').click();
  await kitchen.locator('dialog').waitFor({state:'hidden'});
  assert.equal(writes[1].patch.name,'Kitchen renamed');
  assert.ok(!Object.hasOwn(writes[1].patch,'factoryResetLocked'));
  assert.equal(displays[0].controls.factoryResetLocked,true);
  // The row status is a shortcut to Security, including on an offline display.
  await chip(hall).click();
  assert.equal(await visiblePanel(hall).getAttribute('data-device-panel'),'security');
  failNext=true;await lock(hall).click();
  await hall.locator('[data-reset-feedback]').filter({hasText:'Could not confirm'}).waitFor();
  assert.equal(await chip(hall).textContent(),'Reset lock off');
  await lock(hall).click();
  await hall.locator('[data-reset-feedback]').filter({hasText:'Factory Reset lock saved.'}).waitFor();
  assert.equal(displays[1].controls.factoryResetLocked,true);
  await close(hall);
  await chip(kitchen).click();
  await lock(kitchen).click();
  await kitchen.locator('[data-reset-feedback]').filter({hasText:'Factory Reset unlocked.'}).waitFor();
  assert.equal(displays[0].controls.factoryResetLocked,false);
  assert.equal(displays[1].controls.factoryResetLocked,true);
  // Check compact panels and fixed navigation/footer on a small viewport.
  await page.setViewportSize({width:390,height:620});
  for(const section of ['device','security','appearance','profiles','schedule']){
   await tab(kitchen,section).click();
   assert.equal(await visiblePanel(kitchen).getAttribute('data-device-panel'),section);
   const bounds=await kitchen.locator('dialog').evaluate(el=>{
    const bounds=node=>{const r=node.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]};
    return {dialog:bounds(el),tabs:bounds(el.querySelector('.device-tabs')),close:bounds(el.querySelector('[data-device="close"]')),footer:bounds(el.querySelector('.device-dialog-footer')),bodyWidth:el.querySelector('.device-dialog-body').scrollWidth,bodyClient:el.querySelector('.device-dialog-body').clientWidth,w:innerWidth,h:innerHeight};
   });
   for(const rect of [bounds.dialog,bounds.tabs,bounds.close])assert.ok(rect[0]>=-1&&rect[1]>=-1&&rect[2]<=bounds.w+1&&rect[3]<=bounds.h+1,section+': '+JSON.stringify(bounds));
   assert.ok(bounds.bodyWidth<=bounds.bodyClient+1,section+' horizontal overflow');
   if(!['security','schedule'].includes(section))assert.ok(bounds.footer[3]<=bounds.h+1);
  }
  await kitchen.locator('[data-screen-schedule-enabled]').check();
  await kitchen.locator('[data-screen-wake]').fill('07:00');
  await kitchen.locator('[data-device="save-screen-schedule"]').click();
  await kitchen.locator('dialog').waitFor({state:'hidden'});
  assert.equal(displays[0].screenSchedule.schedule.wake,'07:00');
  await chip(tablet).click();
  assert.match(await visiblePanel(tablet).innerText(),/only a compatible Home OS installation enforces it/);
  await close(tablet);
  await page.locator('#refreshDevices').click();
  await page.waitForFunction(()=>document.querySelector('[data-id="hall"] [data-device="manage-security"]')?.textContent==='Reset lock on');
  assert.equal(await chip(kitchen).textContent(),'Reset lock off');
  assert.deepEqual(errors,[]);
  console.log('Display Security: per-device lock/unlock, isolation, error handling, independent saves, mobile layout, and screen schedule passed.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
