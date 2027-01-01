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
const validators=vm.runInNewContext(server.slice(server.indexOf('const browserLayoutCounts='),server.indexOf('function sanitizeDashboardConfig('))+';({validateLayoutSchedule,validBrowserSlotList})');
assert.deepEqual(JSON.parse(JSON.stringify(validators.validateLayoutSchedule(schedule))),{enabled:true,entries:schedule.entries.slice().reverse()});
assert.throws(()=>validators.validateLayoutSchedule({enabled:true,entries:[]}));
assert.throws(()=>validators.validateLayoutSchedule({enabled:true,entries:[{time:'25:00',layout:'dual'}]}));
assert.throws(()=>validators.validateLayoutSchedule({enabled:true,entries:[...schedule.entries,schedule.entries[0]]}));
assert.throws(()=>validators.validateLayoutSchedule({enabled:true,entries:[{time:'06:00',layout:'unknown'}]}));
assert.equal(validators.validBrowserSlotList(cfg.browserLayoutSlots.dual,2),true);
assert.equal(validators.validBrowserSlotList(cfg.browserLayoutSlots.dual,6),false);
console.log('All eight layout templates, native fallback, stored slots, and per-display schedule validation passed.');
