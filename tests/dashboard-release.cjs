const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const file=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const {version}=JSON.parse(file('dashboard-version.json'));
assert.match(version,/^\d{1,4}\.\d{1,4}\.\d{1,4}$/);
for(const name of ['app.js','calendar-server/server.js'])assert.ok(file(name).includes("DASHBOARD_VERSION='"+version+"'"),name+' must match dashboard-version.json');
assert.ok(file('index.html').includes('<meta name="digitaloxide-dashboard-version" content="'+version+'">'));
assert.ok(file('admin.html').includes('v'+version));
assert.ok(file('Dockerfile').includes('COPY dashboard-version.json '));
assert.ok(file('nginx.conf').includes('location = /dashboard-version.json'));
// Execute the installed service worker with a synthetic scope. Only public
// assets may be intercepted, and the release manifest must always hit the network.
const vm=require('node:vm'),handlers={};
vm.runInNewContext(file('sw.js'),{URL,Set,fetch:()=>Promise.resolve({ok:true}),self:{location:{href:'https://dashboard.test/sw.js'},addEventListener:(event,handler)=>handlers[event]=handler}});
for(const pathname of ['/api/calendar/dashboard-sync/calendar','/api/calendar/health','/dashboard-version.json','/admin','/pair','/chores','/index.html?private=1']){
 let intercepted=false;handlers.fetch({request:{method:'GET',url:'https://dashboard.test'+pathname,headers:{has:()=>false}},respondWith:()=>{intercepted=true}});
 assert.equal(intercepted,false,pathname);
}
let intercepted=false;handlers.fetch({request:{method:'GET',url:'https://dashboard.test/'+file('sw.js').match(/app\.js\?v=\d+/)[0],headers:{has:()=>false}},respondWith:()=>{intercepted=true}});
assert.equal(intercepted,true);
console.log('Dashboard release identities and deployment metadata match.');

const layout=require('../dashboard-layout');
const classic={tvBrowserSlots:layout.positions.map((_,id)=>({id,widgets:[['Clock','Weather','Calendar','Photos'][id]],seconds:0}))};
assert.equal(layout.layoutMode(classic),'classic');
assert.equal(layout.browserSlots(classic).length,4);
const counts={classic:4,'featured-left':3,'featured-right':3,'featured-top':4,dual:2,information:6,pro:5,fullscreen:1};
for(const [mode,count] of Object.entries(counts)){
 const cfg={...classic,browserLayoutMode:mode};
 const slots=layout.browserSlots(cfg);
 assert.equal(slots.length,count,mode);
 assert.equal(new Set(slots.flatMap(x=>x.widgets)).has('Photos'),true,mode+' preserves classic widgets in rotation');
 assert.equal(layout.layoutGeometry(mode,60).positions.length,count);
 assert.equal(layout.choose(cfg,[]).length,count);
}
// Adaptive sizing follows the allocated card, not a global viewport or saved setting.
const small=layout.widgetGeometry(250,350,1,true),normal=layout.widgetGeometry(500,350,1,true),large=layout.widgetGeometry(1000,650,1,true);
assert.equal(small.mode,'compact');assert.equal(small.stackInfo,true);
assert.equal(normal.mode,'standard');assert.equal(normal.stackInfo,false);
assert.equal(large.mode,'fullscreen');assert.ok(large.base>normal.base&&large.preferredScale>normal.preferredScale);
assert.equal(layout.widgetGeometry(1000,140,1,true).mode,'compact');
assert.equal(layout.widgetGeometry(800,420,1,true).mode,'featured');
assert.equal(layout.widgetGeometry(250,350,1,false).mode,'flow');
assert.ok(layout.widgetGeometry(500,350,1.3,true).base>normal.base);
for(const [mode,l] of Object.entries(layout.layouts)){
 const grid=layout.layoutGeometry(mode,70),weights=Array.from(grid.columns.matchAll(/([\d.]+)fr/g),m=>+m[1]),sum=weights.reduce((a,b)=>a+b,0);
 for(let i=0;i<l.positions.length;i++){
  const letter=String.fromCharCode(97+i),cells=l.areas.map(row=>row.split(' '));
  const cols=weights.map((_,j)=>cells.some(row=>row[j]===letter)?j:-1).filter(j=>j>=0);
  const rows=cells.filter(row=>row.includes(letter)).length;
  const fit=layout.widgetGeometry(1920*cols.reduce((a,j)=>a+weights[j],0)/sum-36,900*rows/grid.rows-48,1,true);
  assert.ok(Number.isFinite(fit.base)&&fit.base>0&&fit.width>0&&fit.height>0,mode+' '+letter);
 }
}
console.log('Adaptive widget geometry: all eight layouts, compact stacking, featured sizing, flow and existing readability preference.');
const cfg={...classic,browserLayoutMode:'dual',browserLayoutSlots:{dual:[{id:0,widgets:['MyVoyageBoard'],seconds:0},{id:1,widgets:['News'],seconds:0}]}};
assert.deepEqual(layout.choose(cfg,[]),['MyVoyageBoard','News']);
assert.deepEqual(layout.choose(cfg,[],[],'classic'),['Clock','Weather','Calendar','Photos']);
assert.equal(layout.slotId(4),5);assert.equal(layout.slotIndex(4),-1);assert.equal(layout.slotIndex(6),5);
const schedule={enabled:true,entries:[{time:'18:00',layout:'fullscreen'},{time:'06:00',layout:'featured-left'}]};
assert.equal(layout.scheduledLayout(cfg,schedule,0),'fullscreen');
assert.equal(layout.scheduledLayout(cfg,schedule,360),'featured-left');
assert.equal(layout.scheduledLayout(cfg,schedule,1079),'featured-left');
assert.equal(layout.scheduledLayout(cfg,schedule,1080),'fullscreen');
assert.equal(layout.scheduledLayout(cfg,{...schedule,enabled:false},0),'dual');
// Server-side validation is also exercised without starting the service.
const server=file('calendar-server/server.js');
const validators=vm.runInNewContext(server.slice(server.indexOf('const browserLayoutCounts='),server.indexOf('function sanitizeDashboardConfig('))+';({validateLayoutSchedule,validBrowserSlotList})',{validateProfileSchedule:require('../calendar-server/profile-schedule.mjs').validateProfileSchedule,state:{dashboardProfiles:{}}});
assert.deepEqual(JSON.parse(JSON.stringify(validators.validateLayoutSchedule(schedule))),{enabled:true,entries:schedule.entries.slice().reverse()});
assert.throws(()=>validators.validateLayoutSchedule({enabled:true,entries:[]}));
assert.throws(()=>validators.validateLayoutSchedule({enabled:true,entries:[{time:'25:00',layout:'dual'}]}));
assert.throws(()=>validators.validateLayoutSchedule({enabled:true,entries:[...schedule.entries,schedule.entries[0]]}));
assert.throws(()=>validators.validateLayoutSchedule({enabled:true,entries:[{time:'06:00',layout:'unknown'}]}));
assert.equal(validators.validBrowserSlotList(cfg.browserLayoutSlots.dual,2),true);
assert.equal(validators.validBrowserSlotList(cfg.browserLayoutSlots.dual,6),false);
console.log('All eight layout templates, native fallback, stored slots, and per-display schedule validation passed.');

// Weekly/profile validation and time-zone/DST reference cases.
const {validateProfileSchedule,profileSchedulePlan,scheduleTarget}=require('../calendar-server/profile-schedule.mjs');
const prof='a'.repeat(24),profiles={[prof]:{name:'Work'}},layouts=layout.layouts;
const weekly=validateProfileSchedule({enabled:true,version:2,entries:[
 {time:'06:00',profileId:'master',layout:'default',days:[1,2,3,4,5]},
 {time:'08:00',profileId:prof,layout:'information',days:[1,2,3,4,5]},
 {time:'17:00',profileId:'assigned',layout:'featured-left',days:[1,2,3,4,5]},
 {time:'06:00',profileId:'assigned',layout:'dual',days:[0,6]}
]},layouts,profiles);
const plan=(stamp,zone='America/Los_Angeles')=>profileSchedulePlan(weekly,zone,Date.parse(stamp));
assert.equal(plan('2027-01-04T14:59:00Z').current.entry.profileId,'master');
assert.equal(plan('2027-01-04T16:00:00Z').current.entry.profileId,prof);
assert.equal(plan('2027-01-05T01:00:00Z').current.entry.layout,'featured-left');
assert.equal(plan('2027-01-03T15:00:00Z').current.entry.layout,'dual');
assert.equal(plan('2027-01-05T05:00:00Z').current.entry.layout,'featured-left');
assert.equal(plan('2027-01-04T13:00:00Z').current.entry.layout,'dual');
assert.equal(plan('2027-01-04T15:00:00Z').next.at,Date.parse('2027-01-04T16:00:00Z'));
assert.equal(plan('2027-01-04T15:00:00Z','America/New_York').current.entry.profileId,prof);
assert.equal(profileSchedulePlan({...weekly,enabled:false},'UTC').current,null);
assert.equal(profileSchedulePlan(weekly,null).current,null);
assert.throws(()=>validateProfileSchedule({enabled:true,version:2,entries:[{...weekly.entries[0],profileId:'unknown'}]},layouts,profiles));
assert.throws(()=>validateProfileSchedule({enabled:true,version:2,entries:[{...weekly.entries[0],days:[]}]},layouts,profiles));
assert.throws(()=>validateProfileSchedule({enabled:true,version:2,entries:[{...weekly.entries[0]},{...weekly.entries[0]}]},layouts,profiles));
const overridden={entry:weekly.entries.find(e=>e.profileId===prof),until:Date.parse('2027-01-04T16:00:00Z')};
assert.equal(scheduleTarget(weekly,overridden,'America/Los_Angeles',Date.parse('2027-01-04T15:00:00Z')).manual,true);
assert.equal(scheduleTarget(weekly,overridden,'America/Los_Angeles',overridden.until).manual,false);
const dst=validateProfileSchedule({version:2,enabled:true,entries:[{time:'01:30',profileId:prof,layout:'default',days:[0]},{time:'02:30',profileId:'master',layout:'dual',days:[0]}]},layouts,profiles);
assert.equal(profileSchedulePlan(dst,'America/Los_Angeles',Date.parse('2027-11-07T09:15:00Z')).current.entry.profileId,prof,'fall-back repeated hour does not undo the first 01:30 change');
assert.equal(profileSchedulePlan(dst,'America/Los_Angeles',Date.parse('2027-03-14T10:29:00Z')).current.entry.profileId,prof);
assert.equal(profileSchedulePlan(dst,'America/Los_Angeles',Date.parse('2027-03-14T10:30:00Z')).current.entry.profileId,'master','skipped 02:30 moves to 03:30');
console.log('PASS: weekly boundaries, weekends, per-zone selection, validation, manual expiration and DST transitions.');

// Exercise the real server's selection/document functions with two independent
// display records and two tenant runtimes, without provider/network dependencies.
const mod=require('../calendar-server/profile-schedule.mjs');
const device={id:'display-1',profileId:prof,controls:{layoutSchedule:weekly,revision:1}};
const second={id:'display-2',controls:{layoutSchedule:weekly,revision:1}};
let tenant={dashboardProfiles:{[prof]:{id:prof,name:'Work',settings:{name:'Work',browserLayoutMode:'classic',photoAlbum:'work'},appearance:{backgroundColor:'#111111'},revision:1}},displayDevices:{'display-1':device,'display-2':second}};
let runtime={};
let now=Date.parse('2027-01-04T16:00:00Z');
const ctx={...mod,state:tenant,tenantRuntime:()=>runtime,deviceTimeZone:()=> 'America/Los_Angeles',
 displayZoneOverride:()=>null,validTimeZone:()=>true,accountTimeZone:()=> 'America/Los_Angeles',
 dashboardDocument:()=>({initialized:true,revision:4,updatedAt:4,settings:{name:'Base',browserLayoutMode:'classic',photoAlbum:'base'}}),
 upgradeSportsSettings:x=>x,deviceFromRequest:req=>req.device||null,logged:req=>!!req.admin,
 Date:class extends Date{static now(){return now}},
};
const f=vm.runInNewContext(server.slice(server.indexOf('function profileForDevice('),server.indexOf('function publicDashboardProfile('))+
 server.slice(server.indexOf('function scopedDashboardDocument('),server.indexOf('// Read-only policy:'))+
 ';({updateScheduledSelection,scopedDashboardDocument,deviceEffectiveControls,scheduleStatus,displayTestRuntime,displayTestView,dashboardDocumentForDevice})',ctx);
const pair=(d,blocked)=>({device:d,query:{scheduleBlocked:blocked,scheduleZone:'America/Los_Angeles'},owner:{id:'tenant'}});
f.updateScheduledSelection(pair(device,'0'),device);
let view=f.scopedDashboardDocument(pair(device,'0'));
assert.equal(view.settings.name,'Work');assert.equal(view.settings.browserLayoutMode,'information');
assert.match(view.syncTag,/:scheduled:/);assert.equal(f.deviceEffectiveControls(device,true).layoutSchedule,null);
assert.equal(f.scopedDashboardDocument(pair(second,'0')).settings.name,'Base','second display is not switched by first');
now=Date.parse('2027-01-05T01:00:00Z');
f.updateScheduledSelection(pair(device,'1'),device);
assert.equal(f.scopedDashboardDocument(pair(device,'1')).settings.browserLayoutMode,'information','blocked retains active layout');
assert.equal(f.scheduleStatus(device).pending,true);
f.updateScheduledSelection(pair(device,'0'),device);
assert.equal(f.scopedDashboardDocument(pair(device,'0')).settings.browserLayoutMode,'featured-left');
assert.equal(device.profileId,prof,'assignment has not been changed');
assert.equal(tenant.dashboardProfiles[prof].settings.browserLayoutMode,'classic','saved profile not mutated');
device.controls.layoutSchedule={...weekly,enabled:false};
f.updateScheduledSelection(pair(device,'1'),device);
assert.equal(f.scopedDashboardDocument(pair(device,'1')).settings.browserLayoutMode,'featured-left','disable also waits');
f.updateScheduledSelection(pair(device,'0'),device);
assert.equal(f.scopedDashboardDocument(pair(device,'0')).settings.browserLayoutMode,'classic');
assert.equal(f.scopedDashboardDocument({admin:true,query:{deviceId:device.id}}).settings.browserLayoutMode,'classic','admin editor always edits base assignment');
runtime={};
assert.equal(f.scopedDashboardDocument(pair(device,'0')).settings.browserLayoutMode,'classic');
console.log('PASS: server-side scoped profile and layout, blocked transitions, disable fallback and no mutation of assignments.');

// Temporary tests must never mutate saved assignments or overrides, nor leak
// into another display or tenant. The normal plan is recalculated on return.
device.supportsProfileSchedules=true;device.controls.layoutSchedule=weekly;
now=Date.parse('2027-01-05T00:59:45Z');f.updateScheduledSelection(pair(device,'0'),device);
const beforeTest=JSON.stringify(device),beforeProfiles=JSON.stringify(tenant.dashboardProfiles);
const test={id:'test123',entry:{profileId:'master',layout:'dual'},state:'pending',durationSeconds:30,requestedAt:now,queueUntil:now+120000};
f.displayTestRuntime().set(device.id,test);
f.updateScheduledSelection(pair(device,'1'),device);
assert.equal(f.displayTestView(device).state,'pending');
assert.equal(f.scopedDashboardDocument(pair(device,'1')).settings.name,'Work');
const asleep=pair(device,'0');asleep.query.testBlocked='1';f.updateScheduledSelection(asleep,device);
assert.equal(f.displayTestView(device).state,'pending');
f.updateScheduledSelection(pair(device,'0'),device);
assert.equal(f.displayTestView(device).state,'running');
assert.equal(f.displayTestView(device).endsAt,now+30000);
assert.equal(f.scopedDashboardDocument(pair(device,'0')).settings.browserLayoutMode,'dual');
assert.match(f.scopedDashboardDocument(pair(device,'0')).syncTag,/:scheduled:master:dual:test:test123$/);
assert.match(f.deviceEffectiveControls(device,true).scheduleSelectionKey,/:test:test123$/);
assert.equal(f.scopedDashboardDocument(pair(second,'0')).settings.name,'Base');
assert.equal(f.scopedDashboardDocument({admin:true,query:{deviceId:device.id}}).settings.name,'Work');
const testRuntime=runtime;runtime={};
assert.equal(f.displayTestView(device),null);runtime=testRuntime;
now+=31000;f.updateScheduledSelection(pair(device,'1'),device);
assert.equal(f.displayTestView(device).state,'restoring');
assert.equal(f.scopedDashboardDocument(pair(device,'1')).settings.browserLayoutMode,'dual');
f.updateScheduledSelection(pair(device,'0'),device);
assert.equal(f.displayTestView(device).state,'completed');
assert.equal(f.scopedDashboardDocument(pair(device,'0')).settings.browserLayoutMode,'featured-left');
assert.doesNotMatch(f.scopedDashboardDocument(pair(device,'0')).syncTag,/:test:/);
assert.equal(JSON.stringify(device),beforeTest);assert.equal(JSON.stringify(tenant.dashboardProfiles),beforeProfiles);
assert.equal(mod.advanceDisplayTest(test,test.queueUntil,true).state,'expired');
assert.equal(mod.advanceDisplayTest(test,test.requestedAt,false,true).state,'cancelled');
const running=mod.advanceDisplayTest(test,test.requestedAt,true);
const ending=mod.advanceDisplayTest(running,now,false,true);
assert.equal(ending.state,'restoring');
assert.equal(mod.advanceDisplayTest(ending,now,true).state,'cancelled');
console.log('PASS: queued, sleeping, timed test, blocked return, schedule boundary, cancellation, expiration and display/tenant isolation.');
