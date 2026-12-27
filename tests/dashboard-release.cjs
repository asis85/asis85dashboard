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
