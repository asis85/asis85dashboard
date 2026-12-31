import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validatedDimClock,dimDefaults,weatherSample,freshWeather,validatedConfig,defaults,sanitizeTelemetry,healthAlerts,commandObservation} from '../home-os-management.mjs';
test('native telemetry bounds, safe defaults and alert routing',()=>{
 assert.equal(defaults.autoInstall,false);
 assert.deepEqual(validatedConfig({...defaults}),defaults);
 for(const cfg of [{...defaults,autoInstall:'true'},{...defaults,extra:'shell'},{...defaults,maintenanceStart:'25:01'}])assert.throws(()=>validatedConfig(cfg));
 const t=sanitizeTelemetry({alpha:6,protocol:1,version:'2.0.0 Alpha 3 Trial 8',cpuTemp:86,root:{total:9*1024**3,free:123},wifiSignal:25,
  secret:'must never be returned',updates:[{time:100,status:'Promoted',detail:'private'}],recovery:[{time:100,action:'Wi-Fi reconnect requested',detail:'private'}]});
 assert.equal(t.secret,undefined);assert.equal(t.updates[0].detail,undefined);
 assert.equal(t.recovery[0].action,'Wi-Fi reconnect requested');
 assert.deepEqual(healthAlerts(t).map(x=>x.code),['temperature','root-storage','wifi']);
 assert.equal(sanitizeTelemetry({alpha:5,protocol:1,cpuTemp:999}).cpuTemp,null);
 assert.throws(()=>sanitizeTelemetry({alpha:4,protocol:1}));
});

test('live evidence confirms only the corresponding command and safe terminal states',()=>{
 const id='a'.repeat(32),boot='01234567-89ab-cdef-0123-456789abcdef',newBoot='11234567-89ab-cdef-0123-456789abcdef',gen='b'.repeat(32);
 const baseline={boot,check:gen,version:'2.0.0 Alpha 3 Trial 7',target:'2.0.0 Alpha 3 Trial 9'};
 const sample={alpha:5,protocol:1,dashboard:'healthy',busy:false,active:'B',stable:'B',slots:{A:'2.0.0 Alpha 4 Storage Pilot',B:'Incomplete'},live:{boot,restart:id,check:{generation:gen,state:'current'},progress:{phase:'Writing root partition',done:4,total:8}}};
 const t=sanitizeTelemetry(sample);
 assert.equal(t.slots.A,'2.0.0 Alpha 4 Storage Pilot');assert.equal(t.slots.B,'Incomplete');
 assert.equal(t.live.progress.percent,50);
 const observe=(action,telemetry)=>commandObservation({id,action,state:'started',baseline,updated:100000},telemetry);
 assert.equal(observe('restart-chromium',t).state,'completed');
 assert.equal(observe('restart-chromium',{...t,live:{...t.live,restart:'c'.repeat(32)}}),null);
 assert.equal(observe('restart-chromium',{...t,dashboard:'unresponsive'}),null);
 assert.equal(observe('restart-os',t),null);
 assert.equal(observe('restart-os',{...t,live:{...t.live,boot:newBoot}}).result,'reboot-observed');
 assert.equal(observe('check-updates',t),null);
 assert.equal(observe('check-updates',{...t,live:{...t.live,check:{generation:'c'.repeat(32),state:'failed'}}}).state,'failed');
 assert.equal(observe('install-update',{...t,version:baseline.target,trial:true}),null);
 assert.equal(observe('install-update',{...t,version:baseline.target}).result,'update-promoted');
 assert.equal(observe('install-update',{...t,updates:[{time:101,status:'Rolled back'}]}).result,'update-rolled-back');
 assert.equal(observe('install-update',{...t,updates:[{time:99,status:'Rolled back'}]}),null);
 for(const action of ['shutdown','factory-reset'])assert.equal(observe(action,t),null);
 assert.equal(observe('restart-os',{...t,live:null}),null);
 const invalid=sanitizeTelemetry({...sample,live:{boot:'invalid',restart:'invalid',check:{generation:gen,state:'secret'},progress:{phase:'private path',done:9,total:8}}});
 assert.deepEqual(invalid.live,{boot:null,restart:null,check:null,progress:null});
});

test('Alpha 7 reboot requires a correlated receipt and can reconcile a delayed return',()=>{
 const id='a'.repeat(32),boot='01234567-89ab-cdef-0123-456789abcdef',next='11234567-89ab-cdef-0123-456789abcdef';
 const c={id,action:'restart-os',state:'outcome-unknown',baseline:{boot}};
 const sample={alpha:7,protocol:1,dashboard:'healthy',live:{boot:next,rebootReceipt:{id,before:boot}}};
 assert.equal(commandObservation(c,sanitizeTelemetry(sample)).result,'reboot-observed');
 for(const live of [{boot:next},{boot:next,rebootReceipt:{id:'b'.repeat(32),before:boot}},{boot,rebootReceipt:{id,before:boot}}])
  assert.equal(commandObservation(c,sanitizeTelemetry({...sample,live})),null);
 assert.equal(commandObservation({...c,state:'started'},sanitizeTelemetry({...sample,live:{boot:next}})),null);
 assert.equal(commandObservation(c,sanitizeTelemetry({...sample,dashboard:'starting'})),null);
});

test('dim clock options and per-display weather expire without changing the old agent config',()=>{
 assert.deepEqual(validatedDimClock(dimDefaults),dimDefaults);
 for(const bad of [{...dimDefaults,brightness:100},{...dimDefaults,brightness:5.5},{...dimDefaults,showDate:1},{...dimDefaults,other:true}])assert.throws(()=>validatedDimClock(bad));
 const sample=weatherSample({temperature:45,unit:'F',ageSeconds:10},100000);
 assert.deepEqual(freshWeather(sample,101000),{temperature:45,unit:'F',ageSeconds:11});
 assert.equal(freshWeather(sample,2800000),null);
 assert.equal(weatherSample({temperature:45,unit:'K',ageSeconds:10},100000),null);
 assert.equal(sanitizeTelemetry({alpha:7,protocol:1,live:{dimClock:true}}).live.dimClock,true);
 assert.deepEqual(validatedConfig(defaults),defaults);
});

test('standby synchronization is separate from legacy config and bounded',async()=>{
 const {validatedSlotSyncDays,sanitizeSlotSync,installHomeOSManagement}=await import('../home-os-management.mjs');
 for(const days of [0,3,7,14])assert.equal(validatedSlotSyncDays(days),days);
 for(const bad of [null,1,30,'14',true,{},-7])assert.throws(()=>validatedSlotSyncDays(bad));
 assert.deepEqual(validatedConfig(defaults),defaults);
 const slotSync={state:'monitoring',days:14,seconds:7*86400,candidate:'private'};
 assert.deepEqual(sanitizeSlotSync(slotSync),{state:'monitoring',days:14,seconds:7*86400});
 assert.equal(sanitizeSlotSync({...slotSync,seconds:-1}),null);
 assert.equal(sanitizeSlotSync({...slotSync,state:'invalid'}),null);
 assert.equal(sanitizeTelemetry({alpha:7,protocol:1,live:{slotSync}}).live.slotSync.seconds,7*86400);
 const routes={};const app={post:(url,...fn)=>routes['POST '+url]=fn.at(-1),put:(url,...fn)=>routes['PUT '+url]=fn.at(-1),get:(url,...fn)=>routes['GET '+url]=fn.at(-1)};
 const d={id:'one'},other={id:'two'},state={displayDevices:{one:d,two:other}};let saves=0;
 const opts={state,guard:()=>{},persist:()=>saves++,deviceFromRequest:req=>req.device,checkPassword:()=>true,rate:()=>({}),bad:()=>{},screenScheduleFor:()=>({}),displayHeartbeats:new Map()};
 installHomeOSManagement(app,opts);
 let response;const res={status(code){this.code=code;return this},json(body){response=body;return body}};
 const poll=routes['POST /display/os-agent/poll'],put=routes['PUT /display/devices/:id/slot-sync'];
 put({params:{id:'one'},body:{days:14}},res);assert.equal(res.code,409);
 poll({device:d,body:{telemetry:{alpha:7,protocol:1,live:{slotSync}}}},res);
 assert.equal(response.slotSyncDays,7);assert.deepEqual(response.config,defaults);
 put({params:{id:'one'},body:{days:14}},res);assert.equal(response.management.slotSyncDays,14);
 assert.equal(d.slotSyncDays,14);assert.equal(other.slotSyncDays,undefined);
 put({params:{id:'one'},body:{days:'7'}},res);assert.equal(res.code,400);assert.equal(d.slotSyncDays,14);
 poll({device:d,body:{telemetry:{alpha:7,protocol:1,live:{slotSync}}}},res);
 assert.equal(response.slotSyncDays,14);assert.deepEqual(response.config,defaults);assert.ok(saves>0);
});

test('Software Updates shows the retention options and capability-gates older OS versions',async()=>{
 const fs=await import('node:fs'),vm=await import('node:vm');
 const source=fs.readFileSync(new URL('../../admin.js',import.meta.url),'utf8');
 const section=source.slice(source.indexOf('function slotSyncStatus('),source.indexOf('function updatesPanel('));
 const context={esc:x=>String(x)};vm.createContext(context);vm.runInContext(section,context);
 const d={management:{online:true,slotSyncDays:14,telemetry:{live:{slotSync:{state:'monitoring',days:14,seconds:7*86400}}}}};
 const html=context.slotSyncPanel(d);
 assert.match(html,/value="7"[^>]*>7 healthy days \(default\)/);
 assert.match(html,/value="14" selected>14 healthy days/);
 assert.match(html,/value="0"[^>]*>Disabled/);
 assert.match(html,/7d 0h of healthy time remaining/);
 assert.match(html,/Save synchronization setting/);
 assert.doesNotMatch(context.slotSyncPanel({management:{telemetry:{live:{dimClock:true}}}}),/data-slot-sync-days/);
});
