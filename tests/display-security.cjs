// Exercise the actual Admin UI with per-display mock API records.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const base='http://dashboard.test';
const profileId='a'.repeat(24);
const release=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../dashboard-version.json'),'utf8')).version;
const previousRelease='4.10.2';
const settings={name:'Example household',widgets:['Clock','Weather'],hidden:[]};
const profile={id:profileId,name:'Shared layout',settings,appearance:{},revision:1};
const displays=[
 {id:'kitchen',name:'Kitchen',client:'home-os',online:true,dashboardVersion:previousRelease,dashboardUpdate:{target:release,state:'live'},profileId,supportsScreenSchedule:true,controls:{factoryResetLocked:false,displayMode:true},screenSchedule:{revision:1,schedule:{enabled:false,wake:'06:00',sleep:'21:00',zone:'inherit'}}},
 {id:'hall',name:'Hall',client:'home-os',online:false,dashboardVersion:release,profileId,controls:{factoryResetLocked:false}},
 {id:'tablet',name:'Tablet',client:'apple-ipados-native',online:false,controls:{}}
];
const writes=[];
const household={occasions:[],messages:[]};
const albumId='e'.repeat(24),photoId='f'.repeat(64);
const library={albums:[],photos:[],bytes:0,limits:{photos:null,bytes:null}};
const storage=value=>({mode:value==='default'?'default':value===null?'unlimited':'custom',limitBytes:value==='default'?524288000:value,usedBytes:0,defaultLimitBytes:524288000,overLimit:false});
let users=[{id:'owner',username:'Example owner',role:'system-admin',photoStorage:storage(null)},{id:'guest',username:'Example guest',role:'user',photoStorage:storage('default')}];
let existingCalendar=false,deleteFailure=true;
const deletionPassword=require('node:crypto').randomBytes(20).toString('hex');
let failNext=false,liveRequests=0,liveFail=false;
const commandPassword=require('node:crypto').randomBytes(20).toString('hex');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];page.on('pageerror',e=>errors.push(e.stack||String(e)));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base)return route.abort();
   if(url.pathname.startsWith('/api/calendar/')){
    const p=url.pathname.slice('/api/calendar'.length),method=route.request().method();
    let body={};
    if(p==='/status')body={authenticated:true,configured:true,user:{id:'owner',username:'Example owner',role:'system-admin'},connected:[]};
    else if(p==='/photo-library')body=library;
    else if(p==='/photo-library/albums'&&method==='POST'){library.albums.push({id:albumId,name:route.request().postDataJSON().name,photoIds:[],coverId:null});body={albumId,library}}
    else if(p==='/photo-library/albums/'+albumId+'/photos'&&method==='POST'){
     assert.equal(route.request().headers()['content-type'],'image/jpeg');const bytes=route.request().postDataBuffer();assert.equal(bytes.readUInt16BE(0),0xffd8);
     library.photos.push({id:photoId,bytes:bytes.length,created:Date.now()});library.albums[0].photoIds.push(photoId);library.albums[0].coverId=photoId;library.bytes=bytes.length;body=library;
    }
    else if(p==='/account/time-zone')body={timeZone:'America/Los_Angeles',timeZones:['America/Los_Angeles'],serverTime:Date.now()};
    else if(p==='/dashboard-sync/settings')body={initialized:true,revision:1,settings};
    else if(p==='/dashboard-profiles')body={profiles:[profile]};
    else if(p==='/display/devices')body={devices:displays};
    else if(p==='/display/devices/hall/management'&&method==='PUT'){const {dimClock,...config}=route.request().postDataJSON();displays[1].management.config=config;if(dimClock)displays[1].management.dimClock=dimClock;writes.push({management:config});body={management:displays[1].management};}
    else if(p.endsWith('/health-history')){const now=Date.now();body={from:now-86400000,to:now,step:60000,samples:[{at:now-60000,values:[78,30,90,45,80],min:[78,30,90,45,80],max:[78,30,90,45,80]}],events:[{at:now-90000,type:'offline',label:'OS agent contact lost'},{at:now-60000,type:'reconnect',label:'OS agent contact restored'},{at:now-60000,type:'reboot',label:'OS reboot observed'},...['update','alert','recovery','alert-cleared'].map(type=>({at:now-90000,type,label:'test:'+type}))]}}
    else if(p==='/display/devices/hall/os-command'&&method==='POST'){const payload=route.request().postDataJSON();assert.equal(payload.password,commandPassword);assert.equal(payload.confirm,true);writes.push({command:payload.action});body={command:{id:'new-command',action:payload.action,state:'queued'}};displays[1].management.command=body.command;}
    else if(p==='/display/devices/hall/management-status'){liveRequests++;if(liveFail)return route.fulfill({status:503,json:{error:'Temporary failure'}});body={device:displays[1]};}
    else if(p==='/household-dates')body=household;
    else if(p.startsWith('/household-dates/')&&method==='POST'){
     const kind=p.split('/')[2],data=route.request().postDataJSON();
     if(p.endsWith('/show-now'))body={ok:true};
     else {body={...data,id:kind+'-1',revision:1};household[kind].push(body)}
    }
    else if(p==='/integrations/package-tracking')body={providers:{}};
    else if(p==='/users')body={users};
    else if(p.endsWith('/photo-quota')&&method==='PATCH'){
     const user=users.find(u=>p==='/users/'+u.id+'/photo-quota'),{limitBytes}=route.request().postDataJSON();
     assert.ok(user);writes.push({quota:limitBytes,id:user.id});
     user.photoStorage=storage(limitBytes);body={user};
    }
    else if(p==='/invites'&&method==='POST'){
     const {role,photoQuotaBytes}=route.request().postDataJSON();writes.push({inviteQuota:photoQuotaBytes});
     body={code:'test-invitation',role,photoStorage:storage(photoQuotaBytes)};
    }
    else if(p==='/users/guest'&&method==='DELETE'){
     const payload=route.request().postDataJSON();writes.push({userDelete:payload.confirmUsername});
     assert.equal(payload.password,deletionPassword);
     if(deleteFailure){deleteFailure=false;return route.fulfill({status:401,json:{error:'Incorrect current administrator password'}})}
     users=users.filter(u=>u.id!=='guest');body={ok:true,deletedId:'guest'};
    }
    else if(p==='/calendars')body=existingCalendar?{google:{calendars:[{id:'existing',name:'Existing calendar'}],selected:['existing']}}:{};
    else if(p==='/chores/admin')body={members:[],tasks:[],records:[],schedule:{enabled:false,zone:'America/Los_Angeles',times:['17:00'],minutes:2},board:{day:'2026-12-25'}};
    else if(p.startsWith('/display/devices/')&&method==='PATCH'){
     const d=displays.find(x=>p==='/display/devices/'+x.id),patch=route.request().postDataJSON();
     assert.ok(d);
     writes.push({id:d.id,patch});
     if(failNext){failNext=false;return route.fulfill({status:503,json:{error:'Temporarily unavailable'}})}
     if(patch.name!==undefined)d.name=patch.name;
     for(const [key,value] of Object.entries(patch))if(key!=='name')d.controls[key]=value;
     if(patch.displayTimeZone!==undefined){d.displayTimeZone=patch.displayTimeZone;d.assignedTimeZone='America/Los_Angeles';d.effectiveTimeZone=patch.displayTimeZone==='inherit'?d.assignedTimeZone:patch.displayTimeZone;}
     body={device:d};
    }else if(p==='/display/devices/kitchen/photo-frame'&&method==='PUT'){
     const payload=route.request().postDataJSON();displays[0].photoFrame={revision:1,config:payload.config,effectiveZone:'UTC'};body={photoFrame:displays[0].photoFrame};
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
  const kitchen=page.locator('#displayDetailView [data-id="kitchen"]'),hall=page.locator('#displayDetailView [data-id="hall"]'),tablet=page.locator('#displayDetailView [data-id="tablet"]');
  const row=id=>page.locator('#devices [data-id="'+id+'"]');
  const chip=card=>row(card).locator('[data-device="manage-security"]');
  const lock=card=>card.locator('[data-device="save-factory-reset"]');
  const tab=(card,section)=>card.locator('[data-device-section="'+section+'"]');
  const visiblePanel=card=>card.locator('[data-device-panel]:visible');
  const close=card=>card.locator('[data-device="close"]').click();
  await page.locator('#page-displays').waitFor();
  await chip('kitchen').waitFor();
  assert.equal(await chip('kitchen').textContent(),'Reset lock off');
  await page.locator('#dashboardReleaseStatus').getByText('Deployed dashboard: v'+release).waitFor();
  assert.match(await row('kitchen').locator('[data-dashboard-version]').innerText(),/v4.10.2 · Waiting for sports or movie/);
  assert.equal(await row('hall').locator('[data-dashboard-version]').innerText(),'Dashboard v'+release+' · Offline');
  assert.match(await row('tablet').locator('[data-dashboard-version]').innerText(),/Native app/);
  // A split-screen Admin window has a narrow display list despite a desktop viewport.
  for(const width of [1280,1050,390]){
   await page.setViewportSize({width,height:720});
   const bounds=await row('kitchen').evaluate(el=>({
    select:el.querySelector('[data-device-profile]').getBoundingClientRect().width,
    row:el.clientWidth,scroll:el.scrollWidth,document:document.documentElement.scrollWidth,viewport:innerWidth
   }));
   assert.ok(bounds.select>=(width===390?90:150)&&bounds.scroll<=bounds.row+1&&bounds.document<=bounds.viewport+1,JSON.stringify(bounds));
  }
  await page.setViewportSize({width:1280,height:720});
  await page.locator('[data-page="photo-library"]').click();
  await page.locator('#libraryNewName').fill('Bandit');
  await page.locator('#libraryCreate button').click();
  await page.locator('#libraryEditor').waitFor();
  await page.locator('#libraryFiles').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYhsAAAAASUVORK5CYII=','base64')});
  await page.locator('#libraryUpload').click();
  await page.locator('#libraryStatus').filter({hasText:'1 of 1 photos uploaded.'}).waitFor();
  assert.equal(library.photos.length,1);
  assert.match(await page.locator('#libraryUsage').innerText(),/Unlimited/);
  assert.equal(await page.locator('#libraryQuotaProgress').isVisible(),false);
  await page.locator('[data-page="displays"]').click();
  await row('kitchen').locator('[data-device="manage"]').click();
  assert.match(page.url(),/#displays\/kitchen\/device$/);
  assert.equal(await page.locator('#displayListView').isVisible(),false);
  assert.equal(await page.locator('dialog:visible').count(),0);
  if(process.env.DX_ADMIN_SCREENSHOTS)await page.screenshot({path:'/tmp/dx49-desktop.png'});
  assert.equal(await visiblePanel(kitchen).getAttribute('data-device-panel'),'device');
  // General's profile selector and action must have breathing room at every width.
  for(const width of [1280,1050,768,390]){
   await page.setViewportSize({width,height:720});
   const bounds=await visiblePanel(kitchen).locator('.device-profile').evaluate(el=>{
    const select=el.querySelector('[data-device-profile]').getBoundingClientRect();
    const button=el.querySelector('[data-device="apply-profile"]').getBoundingClientRect();
    const container=el.getBoundingClientRect();
    return {gap:button.top-select.bottom,select:select.width,container:container.width,button:button.width,document:document.documentElement.scrollWidth,viewport:innerWidth};
   });
   assert.ok(bounds.gap>=12 && Math.abs(bounds.select-bounds.container)<=1 && bounds.button>0 && bounds.button<=bounds.container && bounds.document<=bounds.viewport+1,width+': '+JSON.stringify(bounds));
  }
  await page.setViewportSize({width:1280,height:720});
  await tab(kitchen,'photo-frame').click();
  await kitchen.locator('[data-library-album][value="'+albumId+'"]').check();
  await kitchen.locator('[data-frame=includeIcloud]').uncheck();
  await kitchen.locator('[data-library-schedule]').check();
  await kitchen.locator('[data-library-alt-album][value="'+albumId+'"]').check();
  await kitchen.locator('[data-frame=enabled]').check();
  await kitchen.locator('[data-frame=position]').selectOption('top-right');
  await kitchen.locator('[data-frame=temperature]').check();
  await kitchen.locator('[data-device=save-photo-frame]').click();
  await kitchen.locator('[data-frame-feedback]').filter({hasText:'Saved.'}).waitFor();
  assert.equal(displays[0].photoFrame.config.position,'top-right');
  assert.equal(displays[0].photoFrame.config.temperature,true);
  assert.deepEqual(displays[0].photoFrame.config.albumIds,[albumId]);
  assert.equal(displays[0].photoFrame.config.includeIcloud,false);
  assert.deepEqual(displays[0].photoFrame.config.albumSchedule.albumIds,[albumId]);
  await tab(kitchen,'device').click();
  await kitchen.locator('.device-label').fill('Kitchen renamed');
  await tab(kitchen,'security').click();
  assert.equal(await visiblePanel(kitchen).getAttribute('data-device-panel'),'security');
  await lock(kitchen).click();
  await kitchen.locator('[data-reset-feedback]').filter({hasText:'Factory Reset lock saved.'}).waitFor();
  assert.deepEqual(writes[0],{id:'kitchen',patch:{factoryResetLocked:true}});
  assert.equal(await chip('kitchen').textContent(),'Reset lock on');
  assert.equal(await chip('hall').textContent(),'Reset lock off');
  assert.equal(await lock(kitchen).textContent(),'Unlock Factory Reset');
  // A lock action never saves other pending device edits. Switching tabs preserves them.
  await tab(kitchen,'device').click();
  assert.equal(await kitchen.locator('.device-label').inputValue(),'Kitchen renamed');
  assert.equal(displays[0].name,'Kitchen');
  await tab(kitchen,'device').click();
  assert.equal(await kitchen.locator('[data-local-profile-restrictions]').isVisible(),false);
  await kitchen.locator('[data-tv-option="allowLocalProfileSwitch"]').check();
  await kitchen.locator('[data-profile-restrict]').check();
  assert.equal(await kitchen.locator('.local-profile-list').isVisible(),true);
  await tab(kitchen,'appearance').click();
  assert.equal(await kitchen.locator('[data-tv-color="backgroundColor"]').isVisible(),true);
  assert.equal(await kitchen.locator('[data-tv-color="backgroundColor"]').isDisabled(),true);
  await kitchen.locator('[data-readability="viewingDistance"]').selectOption('standard');
  assert.equal(await kitchen.locator('[data-custom-distance]').isVisible(),false);
  assert.equal(await kitchen.locator('[data-readability="viewingScreenInches"]').isEnabled(),false);
  await kitchen.locator('[data-readability="viewingDistance"]').selectOption('custom');
  assert.equal(await kitchen.locator('[data-custom-distance]').isVisible(),true);
  await kitchen.locator('[data-readability="viewingDistanceFeet"]').fill('7');
  await kitchen.locator('[data-readability="viewingScreenInches"]').fill('15.6');
  assert.equal(await kitchen.locator('[data-readability="viewingScreenInches"]').evaluate(el=>el.validity.valid),true);
  await kitchen.locator('[data-readability="displayTextScale"]').selectOption('120');
  await kitchen.locator('[data-device="save"]').click();
  await page.waitForFunction(()=>document.querySelector('[data-device-dirty]')?.textContent==='Saved settings');
  assert.equal(writes[1].patch.name,'Kitchen renamed');
  assert.equal(writes[1].patch.viewingDistance,'custom');assert.equal(writes[1].patch.viewingDistanceFeet,7);assert.equal(writes[1].patch.viewingScreenInches,15.6);assert.equal(writes[1].patch.displayTextScale,120);assert.equal(displays[1].controls.viewingDistance,undefined);
  assert.ok(!Object.hasOwn(writes[1].patch,'factoryResetLocked'));
  assert.equal(displays[0].controls.factoryResetLocked,true);
  await close(kitchen);
  // The row status is a shortcut to Security, including on an offline display.
  await chip('hall').click();
  assert.equal(await visiblePanel(hall).getAttribute('data-device-panel'),'security');
  failNext=true;await lock(hall).click();
  await hall.locator('[data-reset-feedback]').filter({hasText:'Could not confirm'}).waitFor();
  assert.equal(await chip('hall').textContent(),'Reset lock off');
  await lock(hall).click();
  await hall.locator('[data-reset-feedback]').filter({hasText:'Factory Reset lock saved.'}).waitFor();
  assert.equal(displays[1].controls.factoryResetLocked,true);
  await close(hall);
  await chip('kitchen').click();
  await lock(kitchen).click();
  await kitchen.locator('[data-reset-feedback]').filter({hasText:'Factory Reset unlocked.'}).waitFor();
  assert.equal(displays[0].controls.factoryResetLocked,false);
  assert.equal(displays[1].controls.factoryResetLocked,true);
  // Cancelling navigation keeps the current unsaved draft and tab.
  await tab(kitchen,'device').click();
  await kitchen.locator('.device-label').fill('Unsaved name');
  page.once('dialog',d=>d.dismiss());
  await close(kitchen);
  assert.equal(await kitchen.locator('.device-label').inputValue(),'Unsaved name');
  assert.match(page.url(),/#displays\/kitchen\/device$/);
  page.once('dialog',d=>d.accept());
  await close(kitchen);
  await chip('kitchen').click();
  await tab(kitchen,'device').click();
  assert.equal(await kitchen.locator('.device-label').inputValue(),'Kitchen renamed');
  // Mobile detail is a page, not a modal; the tabs and content fit the screen.
  await page.setViewportSize({width:390,height:620});
  for(const section of ['device','security','appearance','schedule','health','updates','management']){
   await tab(kitchen,section).click();
   assert.equal(await visiblePanel(kitchen).getAttribute('data-device-panel'),section);
   const bounds=await kitchen.evaluate(el=>({
    width:document.documentElement.scrollWidth, viewport:innerWidth,
    content:el.querySelector('.device-editor-body').scrollWidth,
    client:el.querySelector('.device-editor-body').clientWidth
   }));
   assert.ok(bounds.width<=bounds.viewport+1 && bounds.content<=bounds.client+1,section+': '+JSON.stringify(bounds));
   if(process.env.DX_ADMIN_SCREENSHOTS&&section==='security')await page.screenshot({path:'/tmp/dx49-mobile.png'});
  }
  await tab(kitchen,'device').click();
  await kitchen.locator('[data-display-zone]').selectOption('America/New_York');
  await kitchen.locator('[data-device=save]').click();
  await page.waitForFunction(()=>document.querySelector('[data-device-dirty]')?.textContent==='Saved settings');
  assert.equal(displays[0].displayTimeZone,'America/New_York');
  await tab(kitchen,'schedule').click();
  assert.match(await kitchen.locator('[data-screen-zone-hint]').innerText(),/Eastern Time/);
  assert.equal(await kitchen.locator('[data-screen-zone]').isVisible(),false);
  await kitchen.locator('[data-screen-schedule-enabled]').check();
  await kitchen.locator('[data-screen-wake]').fill('07:00');
  await kitchen.locator('[data-device="save-screen-schedule"]').click();
  await page.waitForFunction(()=>document.querySelector('[data-device-dirty]')?.textContent==='Saved settings');
  assert.equal(displays[0].screenSchedule.schedule.wake,'07:00');
  await close(kitchen);
  await chip('tablet').click();
  assert.match(await visiblePanel(tablet).innerText(),/only a compatible Command Center OS installation enforces it/);
  await close(tablet);
  await page.locator('#refreshDevices').click();
  await page.waitForFunction(()=>document.querySelector('[data-id="hall"] [data-device="manage-security"]')?.textContent==='Reset lock on');
  assert.equal(await chip('kitchen').textContent(),'Reset lock off');
  // All workspaces use the same full-page structure and routeable tabs.
  await page.setViewportSize({width:1280,height:720});
  const nav=page.locator('#adminSidebar');
  await nav.locator('[data-page="profiles"]').click();
  await page.locator('#profileDirectory').waitFor();
  if(process.env.DX_ADMIN_SCREENSHOTS)await page.screenshot({path:'/tmp/dx49-directory.png'});
  await page.locator('#profileDirectoryList [data-open-profile="'+profileId+'"]').click();
  await page.locator('#profileEditorView').waitFor();
  assert.equal(await page.locator('[data-tv-widget="Services"]').count(),0);
  assert.deepEqual(await page.evaluate(()=>DashboardLayout.browserSlots({tvBrowserSlots:[{id:0,widgets:['Clock','Services'],seconds:30},{id:1,widgets:['Services'],seconds:30},{id:2,widgets:['Calendar'],seconds:30},{id:3,widgets:['Photos'],seconds:30}]}).map(s=>s.widgets)),[['Clock'],[],['Calendar'],['Photos']]);
  await page.locator('[data-profile-tab="widgets"]').click();
  assert.equal(await page.locator('[data-widget-choice="links"]').count(),0);
  await page.locator('[data-profile-tab="layout"]').click();
  if(process.env.DX_ADMIN_SCREENSHOTS)await page.screenshot({path:'/tmp/dx49-profile.png'});
  await page.locator('#profileName').fill('Pending layout name');
  await nav.locator('[data-page="displays"]').click();
  await page.locator('#resumeProfileDraft').click();
  assert.equal(await page.locator('#profileName').inputValue(),'Pending layout name');
  await page.locator('#profileDirectoryBack').click();
  await page.locator('#profileDirectory').waitFor();
  page.once('dialog',d=>d.dismiss());
  await page.locator('#profileDirectoryNew').click();
  assert.equal(await page.locator('#profileDirectory').isVisible(),true);
  page.once('dialog',d=>d.accept());
  await page.locator('#profileDirectoryNew').click();
  await page.locator('#profileEditorView').waitFor();
  assert.notEqual(await page.locator('#profileName').inputValue(),'Pending layout name');
  for(const [section,tabs] of Object.entries({account:['general','time'],chores:['members','tasks','schedule','history'],users:['accounts','invites']})){
   await nav.locator('[data-page="'+section+'"]').click();
   for(const tab of tabs){
    await page.locator('#page-'+section+' [data-workspace-tab="'+tab+'"]').click();
    assert.equal(await page.locator('#page-'+section+' [data-workspace-panel="'+tab+'"]').isVisible(),true);
    assert.equal(await page.locator('#page-'+section+' [data-workspace-panel]:visible').count(),1);
   }
  }
  await page.locator('[data-workspace-tab="accounts"]').click();
  await page.locator('[data-delete-user="guest"]').waitFor();
  assert.equal(await page.locator('[data-delete-user="owner"]').count(),0);
  // The original administrator can edit their own quota, but cannot delete themselves.
  await page.locator('[data-photo-quota="owner"]').click();
  assert.equal(await page.locator('#photoQuotaMode').inputValue(),'unlimited');
  await page.locator('#photoQuotaCancel').click();
  await page.setViewportSize({width:390,height:720});
  await page.locator('[data-photo-quota="guest"]').click();
  assert.equal(await page.locator('#photoQuotaMode').inputValue(),'default');
  await page.locator('#photoQuotaMode').selectOption('custom');
  await page.locator('#photoQuotaMiB').fill('2048');
  await page.locator('#photoQuotaSave').click();
  await page.locator('#photoQuotaDialog').waitFor({state:'hidden'});
  await page.locator('.user-account-row').filter({hasText:'Example guest'}).getByText('0 MiB used · 2 GiB limit').waitFor();
  assert.equal(writes.find(w=>w.id==='guest'&&w.quota!==undefined).quota,2147483648);
  await page.locator('[data-photo-quota="guest"]').click();
  await page.locator('#photoQuotaMode').selectOption('unlimited');
  await page.locator('#photoQuotaSave').click();
  await page.locator('.user-account-row').filter({hasText:'Example guest'}).getByText('0 MiB used · Unlimited').waitFor();
  await page.locator('[data-photo-quota="guest"]').click();
  await page.locator('#photoQuotaMode').selectOption('default');
  await page.locator('#photoQuotaSave').click();
  await page.locator('.user-account-row').filter({hasText:'Example guest'}).getByText('0 MiB used · 500 MiB limit (default)').waitFor();
  await page.locator('[data-workspace-tab="invites"]').click();
  await page.locator('#inviteQuotaMode').selectOption('custom');
  await page.locator('#inviteQuotaMiB').fill('1024');
  await page.locator('#inviteForm button[type="submit"]').click();
  await page.locator('#inviteQuotaResult').getByText('Photo storage: 1 GiB').waitFor();
  assert.equal(writes.find(w=>w.inviteQuota!==undefined).inviteQuota,1073741824);
  await page.locator('[data-workspace-tab="accounts"]').click();
  await page.setViewportSize({width:1280,height:720});
  await page.locator('[data-delete-user="guest"]').click();
  const deleteDialog=page.locator('#deleteUserDialog');
  await deleteDialog.waitFor();
  assert.equal(await page.locator('#deleteUserSubmit').isEnabled(),false);
  await page.locator('#deleteUserConfirm').fill('Wrong name');
  await page.locator('#deleteUserPassword').fill(deletionPassword);
  assert.equal(await page.locator('#deleteUserSubmit').isEnabled(),false);
  await page.locator('#deleteUserCancel').click();
  assert.equal(writes.filter(w=>w.userDelete).length,0);
  await page.locator('[data-delete-user="guest"]').click();
  await page.locator('#deleteUserConfirm').fill('Example guest');
  await page.locator('#deleteUserPassword').fill(deletionPassword);
  await page.locator('#deleteUserSubmit').click();
  await page.locator('#deleteUserStatus').filter({hasText:'Incorrect current administrator password'}).waitFor();
  assert.equal(await page.locator('#deleteUserPassword').inputValue(),'');
  assert.equal(users.length,2);
  await page.locator('#deleteUserPassword').fill(deletionPassword);
  await page.locator('#deleteUserSubmit').click();
  await deleteDialog.waitFor({state:'hidden'});
  await page.locator('[data-delete-user="guest"]').waitFor({state:'detached'});
  assert.equal(users.length,1);
  assert.equal(writes.filter(w=>w.userDelete).length,2);
  await nav.locator('[data-page="services"]').click();
  for(const tab of ['plex','calendars','voyage']){
   await page.locator('[data-service-section="'+tab+'"]').click();
   assert.equal(await page.locator('[data-service-panel="'+tab+'"]').isVisible(),true);
  }
  await page.locator('[data-service-section="calendars"]').click();
  await page.locator('[data-calendar-provider="icloud"]').waitFor();
  assert.equal(await page.locator('[data-calendar-provider="google"],[data-calendar-provider="microsoft"]').count(),0);
  assert.equal(await page.getByRole('heading',{name:'Smart Package Tracking'}).count(),0);
  existingCalendar=true;
  await page.locator('[data-calendar-action="refresh"]').click();
  const existing=page.locator('details').filter({has:page.locator('summary',{hasText:'Existing calendar connections'})});
  await existing.waitFor();
  assert.equal(await existing.locator('[data-calendar-provider="google"]').isVisible(),false);
  await existing.locator('summary').click();
  assert.equal(await existing.locator('[data-calendar-action="disconnect"][data-provider="google"]').isVisible(),true);
  assert.equal(await existing.locator('[data-calendar-client="google"]').count(),0);
  await page.locator('[data-service-section=""]').click();
  assert.equal(await page.locator('#serviceGrid').isVisible(),true);
  await nav.locator('[data-page="dates"]').click();
  await page.locator('#dateZone option').first().waitFor({state:'attached'});
  await page.locator('#dateName').fill('Alex');await page.locator('#dateMonth').fill('2');await page.locator('#dateDay').fill('29');
  await page.locator('#dateHalf').check();await page.locator('#dateAll').uncheck();await page.locator('#dateTargets input[value="kitchen"]').check();
  await page.locator('#dateForm button[type="submit"]').click();await page.locator('#dateList').getByText('Alex',{exact:true}).waitFor();
  assert.equal(household.occasions[0].half,true);assert.deepEqual(household.occasions[0].targets,['kitchen']);
  await nav.locator('[data-page="messages"]').click();
  await page.locator('#msgZone option').first().waitFor({state:'attached'});
  await page.locator('#msgTitle').fill('Garbage night');await page.locator('#msgBody').fill('Take out the bins');await page.locator('#msgRepeat').selectOption('weekly');await page.locator('#msgWeekdays input[value="0"]').check();
  await page.locator('#msgStyle').selectOption('banner');await page.locator('#msgDuration').selectOption('60');
  assert.match(await page.locator('#msgPreview').innerText(),/Garbage night.*Take out the bins/s);
  await page.locator('#msgForm button[type="submit"]').click();await page.locator('#msgList').getByText('Garbage night',{exact:true}).waitFor();
  assert.deepEqual(household.messages[0].weekdays,[0]);assert.equal(household.messages[0].duration,60);
  page.once('dialog',d=>d.accept());await page.locator('[data-show-msg]').click();await page.locator('#msgStatus').filter({hasText:'queued'}).waitFor();
  // Deep link and back/forward navigation restore the exact display and tab.
  await page.goto(base+'/admin#displays/hall/security');
  await hall.locator('[data-device-panel="security"]').waitFor();
  await tab(hall,'appearance').click();
  await page.goBack();
  await hall.locator('[data-device-panel="security"]').waitFor();
  assert.match(page.url(),/#displays\/hall\/security$/);
  // Live native telemetry updates without saving or replacing the editor.
  displays[1].management={supported:true,online:true,lastSeen:Date.now(),telemetry:{alpha:5,version:'2.0.0 Alpha 3 Trial 7',busy:false,trial:false,active:'B',stable:'B',uptime:0,slots:{A:'2.0.0 Alpha 4 Storage Pilot'}},config:{sleepMode:'power-save',alertMode:'critical',networkRecovery:true,maintenanceStart:'02:00',maintenanceEnd:'04:00',maintenanceEnabled:false,autoInstall:false},command:{action:'restart-os',state:'started'},history:[]};
  await tab(hall,'management').click();
  await hall.locator('[data-os-action=restart-os]').waitFor();
  assert.equal(await hall.locator('[data-os-status]').getByText('Slot A',{exact:true}).count(),0);
  assert.equal(await hall.locator('[data-maintenance-options]').isVisible(),false);
  await tab(hall,'updates').click();
  await hall.locator('[data-update-status]').getByText('2.0.0 Alpha 4 Storage Pilot',{exact:true}).waitFor();
  await tab(hall,'management').click();
  await tab(hall,'schedule').click();
  await hall.locator('[data-hdmi-mode]').selectOption('black');
  await tab(hall,'management').click();
  assert.equal(await hall.locator('[data-os-action=restart-os]').isEnabled(),false);
  displays[1].management.command={action:'restart-os',state:'completed',result:'reboot-observed'};
  displays[1].management.telemetry.uptime=123;
  await hall.locator('[data-device-panel=management] [data-os-command-status]').filter({hasText:'Command Center OS reboot confirmed'}).waitFor();
  assert.equal(await hall.locator('[data-os-action=restart-os]').isEnabled(),true);
  assert.equal(await hall.locator('[data-hdmi-mode]').inputValue(),'black');
  assert.equal(await hall.locator('[data-device-panel=management] [data-os-password]').count(),0);
  assert.equal(await hall.locator('[data-device-panel=management] [data-os-action=factory-reset]').count(),0);
  await hall.locator('[data-os-action=restart-os]').click();
  await page.locator('#osCommandPassword').fill(commandPassword);
  await page.locator('#osCommandDialog button[value=cancel]').click();
  await page.waitForFunction(()=>document.getElementById('osCommandPassword').value==='');
  assert.equal(writes.some(x=>x.command),false);
  await hall.locator('[data-os-action=restart-os]').click();
  await page.locator('#osCommandPassword').fill(commandPassword);
  await page.locator('#osCommandDialog button[value=confirm]').click();
  await page.waitForFunction(()=>document.querySelector('[data-device-panel=management] [data-os-feedback]')?.textContent.includes('Command submitted'));
  assert.equal(writes.at(-1).command,'restart-os');
  await page.waitForFunction(()=>document.getElementById('osCommandPassword').value==='');
  displays[1].management.command={action:'restart-os',state:'completed',result:'reboot-observed'};
  displays[1].management.telemetry.updates=Array.from({length:8},(_,i)=>({status:i%2?'Promoted':'Installing',time:Math.floor(Date.now()/1000)-60*(8-i)}));
  displays[1].management.history=Array.from({length:7},(_,i)=>({action:'restart-os',state:'completed',updated:Date.now()-60000*(7-i)}));
  await tab(hall,'updates').click();
  const updateHistory=hall.locator('[data-history-toggle=updates]');
  await updateHistory.waitFor({state:'visible'});
  assert.equal(await hall.locator('[data-update-status] > .history-row').count(),5);
  await updateHistory.locator('summary').click();
  assert.equal(await updateHistory.locator('.history-row:visible').count(),3);
  displays[1].management.telemetry.live={check:{state:'current'}};
  await hall.locator('[data-update-status]').getByText('Up to date',{exact:true}).waitFor();
  assert.equal(await updateHistory.evaluate(el=>el.open),true);
  await tab(hall,'management').click();
  const commandHistory=hall.locator('[data-history-toggle=commands]');
  assert.equal(await commandHistory.evaluate(el=>el.open),false);
  await commandHistory.locator('summary').first().click();
  assert.equal(await commandHistory.locator(':scope > .history-row:visible').count(),5);
  await tab(hall,'security').click();
  assert.equal(await hall.locator('[data-os-action=factory-reset]').isEnabled(),false);
  await tab(hall,'schedule').click();
  await hall.locator('[data-device=save-hdmi-mode]').click();
  await hall.locator('[data-hdmi-feedback]').filter({hasText:'HDMI behavior saved'}).waitFor();
  assert.equal(displays[1].management.config.sleepMode,'black');
  assert.equal(displays[1].management.config.maintenanceStart,'02:00');
  await hall.locator('[data-hdmi-mode]').selectOption('night-clock');
  assert.equal(await hall.locator('[data-dim-clock]').isVisible(),true);
  await hall.locator('[data-dim-date]').uncheck();
  await hall.locator('[data-dim-temperature]').check();
  await hall.locator('[data-dim-brightness]').fill('35');
  assert.equal(await hall.locator('[data-dim-brightness-value]').textContent(),'35%');
  await hall.locator('[data-device=save-hdmi-mode]').click();
  await hall.locator('[data-hdmi-feedback]').filter({hasText:'HDMI behavior saved'}).waitFor();
  assert.deepEqual(displays[1].management.dimClock,{showDate:false,showTemperature:true,brightness:35});
  assert.equal(displays[1].management.config.sleepMode,'night-clock');
  assert.equal(displays[1].management.config.maintenanceStart,'02:00');
  await tab(hall,'management').click();
  liveFail=true;
  await hall.locator('[data-device-panel=management] [data-os-live]').filter({hasText:'Retrying automatically'}).waitFor();
  assert.equal(await hall.locator('[data-os-action=restart-os]').isEnabled(),false);
  liveFail=false;
  await hall.locator('[data-device-panel=management] [data-os-live]').filter({hasText:'Live status'}).waitFor();
  await tab(hall,'health').click();
  const slotA=hall.locator('[data-health-status] [data-health-slot="A"]');
  const slotB=hall.locator('[data-health-status] [data-health-slot="B"]');
  await slotB.getByText('Active · Default',{exact:true}).waitFor();
  assert.match(await slotA.innerText(),/2.0.0 Alpha 4 Storage Pilot.*Standby/s);
  assert.match(await slotB.innerText(),/Unknown.*Active · Default/s);
  // All slot states come from live telemetry, not the displayed OS release or
  // inferred parity. Trial and default can point to different partitions.
  const telemetry=displays[1].management.telemetry;
  Object.assign(telemetry,{slots:{A:'2.0.0 Alpha 3 Trial 17',B:'2.0.0 Alpha 3 Trial 15'},version:'2.0.0 Alpha 3 Trial 17',active:'A',stable:'B',trial:true});
  await slotA.getByText('Active · Trial',{exact:true}).waitFor();
  assert.match(await slotA.innerText(),/Sequence 17/);
  assert.match(await slotB.innerText(),/Sequence 15.*Default · Rollback/s);
  assert.ok(await slotA.evaluate(el=>el.classList.contains('trial')));
  assert.ok(!(await slotB.evaluate(el=>el.classList.contains('active'))));
  displays[1].management.online=false;
  await hall.locator('[data-health-status]').getByText('Last reported slot status · OS agent not connected',{exact:true}).waitFor();
  assert.equal(await hall.locator('[data-health-status] .os-slot-card.active, [data-health-status] .os-slot-card.trial').count(),0);
  assert.match(await slotA.innerText(),/Sequence 17.*Active · Trial/s);
  displays[1].management.online=true;
  Object.assign(telemetry,{active:'B',stable:'B',trial:false,slots:{A:'Incomplete',B:'2.0.0 Alpha 3 Trial 15'}});
  await slotA.locator('.os-slot-role').getByText('Incomplete',{exact:true}).waitFor();
  assert.match(await slotB.innerText(),/Sequence 15.*Active · Default/s);
  assert.ok(await slotB.evaluate(el=>el.classList.contains('active')));
  Object.assign(telemetry,{active:'A',stable:'A',trial:false,slots:{A:'2.0.0 Alpha 3 Trial 17',B:'2.0.0 Alpha 3 Trial 15'}});
  await slotA.getByText('Active · Default',{exact:true}).waitFor();
  assert.match(await slotB.innerText(),/Sequence 15.*Standby/s);
  // An unreported device must not show fabricated slot information.
  Object.assign(telemetry,{active:null,stable:null,slots:{}});
  await slotA.waitFor({state:'detached'});
  Object.assign(telemetry,{active:'B',stable:'B',slots:{A:'2.0.0 Alpha 3 Trial 13',B:'2.0.0 Alpha 3 Trial 15'}});
  await slotB.getByText('Active · Default',{exact:true}).waitFor();
  await hall.locator('[data-health-graphs] svg').first().waitFor();
  assert.equal(await hall.locator('[data-health-graphs] svg').count(),5);
  const older=hall.locator('[data-older-events]');
  assert.equal(await hall.locator('[data-health-graphs] > .event-row').count(),5);
  assert.match(await older.locator('summary').innerText(),/2 older events/);
  assert.equal(await older.locator('.event-row').first().isVisible(),false);
  await older.locator('summary').click();
  assert.equal(await older.locator('.event-row').first().isVisible(),true);
  await page.evaluate(()=>refreshHealthHistory(true));
  assert.equal(await older.evaluate(el=>el.open),true);
  // A reboot and reconnect at the same timestamp remain individually visible.
  for(const width of [1280,390]){
   await page.setViewportSize({width,height:720});
   for(const slot of [slotA,slotB])assert.ok(await slot.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1}),'Slot card fits at '+width+'px');
   const charts=await hall.locator('.health-chart svg').evaluateAll(svgs=>svgs.map(svg=>{
    const sym=type=>svg.querySelector('[data-event-type="'+type+'"]');
    const position=type=>sym(type).transform.baseVal.getItem(0).matrix;
    const reboot=position('reboot'),offline=position('offline'),reconnect=position('reconnect');
    const lines=[...svg.querySelectorAll('.health-event-line')];
    return {sameTime:reboot.e===reconnect.e,earlier:offline.e<reboot.e,lanes:new Set([reboot.f,offline.f,reconnect.f]).size,
     glyphs:[sym('reboot').querySelector('path')!==null,sym('offline').querySelector('rect')!==null,sym('reconnect').querySelector('circle')!==null],
     strokes:lines.map(l=>[l.getAttribute('stroke-width'),l.getAttribute('vector-effect')]),shared:lines.some(l=>l.getAttribute('stroke')==='#e2e8f0'&&l.textContent.includes('OS reboot observed')&&l.textContent.includes('OS agent contact restored')),
     inside:svg.getBoundingClientRect().right<=innerWidth+1};
   }));
   assert.equal(charts.length,5);
   for(const c of charts){
    assert.ok(c.sameTime&&c.earlier&&c.lanes===3&&c.glyphs.every(Boolean)&&c.shared&&c.inside,JSON.stringify(c));
    assert.deepEqual(c.strokes,[['2.5','non-scaling-stroke'],['2.5','non-scaling-stroke']]);
   }
   if(process.env.DX_ADMIN_SCREENSHOTS)await hall.locator('.health-chart').first().screenshot({path:'/tmp/dx-health-marker-'+width+'.png'});
  }
  await page.setViewportSize({width:1280,height:720});
  await hall.locator('[data-health-range]').selectOption('7d');
  await tab(hall,'updates').click();
  await hall.locator('[data-update-status]').getByText('Active slot',{exact:true}).waitFor();
  await tab(hall,'security').click();
  const count=liveRequests;
  await page.waitForTimeout(2300);
  assert.ok(liveRequests>count,'Security refreshes availability of remote factory reset');
  await tab(hall,'appearance').click();
  const appearanceRequests=liveRequests;
  await page.waitForTimeout(2300);
  assert.equal(liveRequests,appearanceRequests);
  await hall.locator('[data-color-source]').selectOption('palette');
  assert.equal(await hall.locator('[data-device-palettes] [data-palette-choice]').count(),16);
  await hall.locator('[data-palette-choice="royal-purple"]').click();
  await hall.locator('[data-palette-schedule]').check();
  await hall.locator('[data-scheduled-palette="day"]').selectOption('arctic');
  await hall.locator('[data-scheduled-palette="night"]').selectOption('night-vision');
  await hall.locator('[data-device="save"]').click();
  await page.waitForFunction(()=>document.querySelector('[data-device-dirty]')?.textContent==='Saved settings');
  assert.equal(displays[1].controls.displayAppearance.palette,'royal-purple');
  assert.equal(displays[1].controls.displayAppearance.schedule.nightPalette,'night-vision');
  assert.equal(displays[0].controls.displayAppearance,undefined);
  assert.deepEqual(errors,[]);
  console.log('Unified Admin: display security, separate saves, draft navigation, routeable workspace tabs, profile directory, mobile layout, confirmed user deletion, deferred integrations and screen schedule passed.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
