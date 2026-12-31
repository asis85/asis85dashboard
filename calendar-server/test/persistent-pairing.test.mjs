import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const script=readFileSync(new URL('../../display-heartbeat.js',import.meta.url),'utf8');
const app=readFileSync(new URL('../../app.js',import.meta.url),'utf8');
const index=readFileSync(new URL('../../index.html',import.meta.url),'utf8');
const A='a'.repeat(64),B='b'.repeat(64);

function browser({search='?pair=1&dxos=1',disk={token:null},initial={},available=true,dropReads=0,dropWrites=false}={}){
 const storage=new Map(Object.entries(initial)),messages=[],notice={hidden:true};
 const window={location:{search},localStorage:{
  getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)
 },addEventListener(){},setInterval(){}};
 if(available)window.chrome={runtime:{sendMessage(id,message,reply){
  messages.push(message);
  let result={ok:true};
  if(message.op==='pairing-read'){if(dropReads-->0){reply({ok:false});return;}result.token=disk.token;}
  if(message.op==='pairing-save'&&!dropWrites)disk.token=message.token;
  if(message.op==='pairing-clear'){
   if(disk.token&&disk.token!==message.token)result={ok:false};else disk.token=null;
  }
  reply(result);
 }}};
 class XHR{open(){}setRequestHeader(){}send(){}}
 vm.runInNewContext(script,{window,document:{addEventListener(){},getElementById:()=>notice},XMLHttpRequest:XHR,screen:{width:1920,height:1080},setTimeout,clearTimeout});
 return {window,storage,messages,disk,notice,bridge:window.digitaloxidePairing};
}

test('Home OS restores the same approved token before dashboard boot after browser data loss',async()=>{
 const first=browser();
 first.storage.set('dx-device-token',A);
 await first.bridge.save(A);
 assert.equal(first.disk.token,A);
 const reboot=browser({disk:first.disk,initial:{'dx-display-key':B}});
 await reboot.bridge.restore();
 assert.equal(reboot.storage.get('dx-device-token'),A);
 assert.equal(reboot.storage.has('dx-display-key'),false);
 assert.deepEqual(reboot.messages.map(m=>m.op),['pairing-read']);
 assert.match(index,/digitaloxidePairing\.restore\(\)\.then\(function\(\)\{loadApp\('\/app\.js'\)/);
 assert.match(app,/has\('pair'\)\)\&\&!pairedDeviceToken/);
});

test('validated existing browser token is backed up; disconnect clears both stores',async()=>{
 const first=browser({initial:{'dx-device-token':A}});
 await first.bridge.restore();
 assert.equal(first.messages.length,0);
 await first.bridge.save(A);
 await first.bridge.save(A);
 assert.deepEqual(first.messages.map(m=>m.op),['pairing-save','pairing-read']);
 assert.equal(await first.bridge.clear(A),true);
 assert.equal(first.disk.token,null);
 const reboot=browser({disk:first.disk});
 await reboot.bridge.restore();
 assert.equal(reboot.storage.has('dx-device-token'),false);
});

test('failed clear of a known native backup does not allow disconnect',async()=>{
 const b=browser({available:false,initial:{'dx-device-token':A,'dx-native-pairing':'1'}});
 assert.equal(await b.bridge.clear(A),false);
 assert.equal(b.storage.get('dx-device-token'),A);
});

test('older Home OS, normal browsers and previews preserve compatibility',async()=>{
 const old=browser({available:false});
 await old.bridge.restore();await old.bridge.save(A);
 assert.equal(await old.bridge.clear(A),true);
 for(const search of ['', '?pair=1','?dxos=1&previewProfile=abc']){
  const b=browser({search,disk:{token:A}});
  assert.equal(b.bridge,undefined);assert.equal(b.messages.length,0);
 }
});

test('Home OS heartbeat keeps token on generic 401, 503 or network errors; confirmed revocation disconnects',async()=>{
 const code=app.slice(app.indexOf('async function heartbeatDisplay(){'),app.indexOf('const profilePicker='));
 for(const [status,body,throws,expected] of [[401,{},false,0],[503,{},false,0],[0,{},true,0],[401,{code:'DISPLAY_REVOKED'},false,1],[200,{deviceId:'id'},false,0]]){
  let disconnected=0,saved=0,request;
  const report={id:'100-1-abc',code:'photo-retry'};
  const context={isProfilePreview:false,pairedDeviceToken:A,scheduleHeartbeatBusy:false,disconnectingDisplay:false,
   homeOSPrefs:{enabled:true},scheduleBridge:async()=>null,screen:{width:1920,height:1080},
   AbortController,setTimeout,clearTimeout,recoveryNativeAwake:null,recoveryNativeSeen:0,recoveryReports:[report],
   DASHBOARD_VERSION:"4.10.2",dashboardUpdate:{target:"",state:"current"},frameLibraryReport:null,remoteScreenSchedule:null,
   fetch:async(_url,opts)=>{request=opts;if(throws)throw Error('offline');return {status,ok:status===200,json:async()=>body}},
   disconnectDisplay:async()=>{disconnected++},window:{digitaloxidePairing:{save:async key=>{assert.equal(key,A);saved++}}},
   deviceName:'Wall',dimWeatherReport:()=>null,dashboardMaintenanceSafe:()=>false,showNativeAlerts(){},applyRemoteControls(){},syncScreenSchedule:async()=>{}};
  vm.createContext(context);vm.runInContext(code,context);
  await vm.runInContext('heartbeatDisplay()',context);
  assert.ok(request?.signal instanceof AbortSignal);assert.deepEqual(JSON.parse(request.body).recoveryEvents,[report]);
  assert.equal(disconnected,expected);assert.equal(saved,status===200?1:0);
  assert.equal(context.scheduleHeartbeatBusy,false);
  assert.equal(context.recoveryReports.length,status===200?0:1);
 }
});

test('native wake status triggers recovery only on observed sleep-to-wake transition',async()=>{
 const code=app.slice(app.indexOf('async function heartbeatDisplay(){'),app.indexOf('const profilePicker='));
 let nativeStatus={ok:true,screenAwake:false},wakes=0;
 const context={isProfilePreview:false,pairedDeviceToken:A,scheduleHeartbeatBusy:false,disconnectingDisplay:false,
  homeOSPrefs:{enabled:true},scheduleBridge:async()=>nativeStatus,screen:{width:1920,height:1080},
  AbortController,setTimeout,clearTimeout,recoveryNativeAwake:null,recoveryNativeSeen:0,recoveryReports:[],
  DASHBOARD_VERSION:'4.15.8',dashboardUpdate:{target:'',state:'current'},frameLibraryReport:null,remoteScreenSchedule:null,
  recoverWidgets:reason=>{assert.equal(reason,'native-wake');wakes++},
  fetch:async()=>({status:200,ok:true,json:async()=>({})}),window:{},
  deviceName:'Wall',dimWeatherReport:()=>null,dashboardMaintenanceSafe:()=>false,showNativeAlerts(){},applyRemoteControls(){},syncScreenSchedule:async()=>{}};
 vm.createContext(context);vm.runInContext(code,context);
 async function heartbeat(){await vm.runInContext('heartbeatDisplay()',context);assert.equal(context.scheduleHeartbeatBusy,false)}
 await heartbeat();assert.equal(context.recoveryNativeAwake,false);assert.equal(wakes,0);
 nativeStatus=null;await heartbeat();assert.equal(context.recoveryNativeAwake,false);
 nativeStatus={ok:true,screenAwake:true};await heartbeat();assert.equal(wakes,1);
 await heartbeat();assert.equal(wakes,1);
 nativeStatus={ok:true,screenAwake:false};await heartbeat();assert.equal(wakes,1);
 nativeStatus={ok:true,screenAwake:true};await heartbeat();assert.equal(wakes,2);
});

test('temporarily unavailable native host is retried before startup can start pairing',async()=>{
 const reboot=browser({disk:{token:A},dropReads:2});
 await reboot.bridge.restore();
 assert.equal(reboot.storage.get('dx-device-token'),A);
 assert.equal(reboot.messages.length,3);
});

test('native write acknowledgement without durable readback does not claim persistence',async()=>{
 const b=browser({initial:{'dx-device-token':A},dropWrites:true});
 assert.equal(await b.bridge.save(A),false);
 assert.equal(b.notice.hidden,false);
 assert.equal(b.storage.has('dx-native-pairing'),false);
 assert.equal(b.storage.get('dx-device-token'),A);
 assert.equal(b.disk.token,null);
 // On the next heartbeat a working host can recover without a new pairing.
 b.disk.token=A;
 assert.equal(await b.bridge.save(A),true);
 assert.equal(b.notice.hidden,true);
 assert.equal(b.storage.get('dx-native-pairing'),'1');
});

const strictSearch='?pair=1&dxos=1&dxos_pairing=2';
test('v1.5.6 native token overrides stale Chromium token and authoritatively restores identity',async()=>{
 const b=browser({search:strictSearch,disk:{token:A},initial:{'dx-device-token':B}});
 assert.equal(await b.bridge.restore(),true);
 assert.equal(b.storage.get('dx-device-token'),A);
 assert.equal(b.disk.token,A);
 assert.equal(b.window.digitaloxideNativePairingRequired,true);
});
test('v1.5.6 distinguishes unavailable storage from an empty store and retains identity',async()=>{
 const b=browser({search:strictSearch,disk:{token:A},dropReads:3});
 assert.equal(await b.bridge.restore(),false);
 assert.equal(b.storage.has('dx-device-token'),false);
 assert.equal(await b.bridge.restore(),true);
 assert.equal(b.storage.get('dx-device-token'),A);
 const firstBoot=browser({search:strictSearch});
 assert.equal(await firstBoot.bridge.restore(),true);
 assert.equal(firstBoot.storage.has('dx-device-token'),false);
 assert.equal(await browser({search:strictSearch,available:false}).bridge.clear(A),false);
 assert.match(index,/if\(ready\)\{restoreNotice.hidden=true;loadApp\('\/app\.js'\);\}/);
});
test('v1.5.6 holds pairing approval until native readback succeeds, without consuming a second code',async()=>{
 const code=app.slice(app.indexOf('async function checkTvPairing(){'),app.indexOf('function updateSharedSyncBadge(){'));
 let fetches=0,saves=0,refreshes=0,heartbeats=0,clears=0;
 const nodes=Object.fromEntries(['tvPairCode','tvPairMessage','tvPairNew','tvPairOverlay'].map(k=>[k,{hidden:false,disabled:false,textContent:''}]));
 const storage=new Map();
 const context={
  pairData:{pairId:'id',pairSecret:'secret',expiresAt:Date.now()+1000},pairPolling:1,
  $:id=>nodes[id],clearInterval:()=>clears++,
  fetch:async()=>{fetches++;return {json:async()=>({status:'approved',deviceToken:A})}},
  window:{digitaloxideNativePairingRequired:true,digitaloxidePairing:{save:async key=>{assert.equal(key,A);return ++saves>1}}},
  localStorage:{setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  pairedDeviceToken:'',homeOSPrefs:{enabled:true},syncKey:'',syncVersion:0,syncConfigTag:'',syncUpdatedAt:0,
  refreshSharedSync:async()=>refreshes++,heartbeatDisplay:async()=>heartbeats++
 };
 vm.createContext(context);vm.runInContext(code,context);
 await vm.runInContext('checkTvPairing()',context);
 assert.equal(context.pairedDeviceToken,'');
 assert.equal(nodes.tvPairOverlay.hidden,false);
 assert.equal(nodes.tvPairNew.disabled,true);
 assert.match(nodes.tvPairMessage.textContent,/Retrying automatically/);
 assert.equal(storage.has('dx-device-token'),false);
 context.pairData.expiresAt=0;
 await vm.runInContext('checkTvPairing()',context);
 assert.equal(fetches,1);assert.equal(saves,2);assert.equal(refreshes,1);assert.equal(heartbeats,1);assert.equal(clears,1);
 assert.equal(storage.get('dx-device-token'),A);
 assert.equal(nodes.tvPairOverlay.hidden,true);
 assert.equal(nodes.tvPairNew.disabled,false);
});
