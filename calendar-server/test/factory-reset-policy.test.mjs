import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';

test('factory reset is device-scoped, account-owned, persisted and independent of profile settings',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'dx-reset-policy-'));
 const password=randomBytes(24).toString('hex');
 const encryptionKey=randomBytes(32).toString('hex');
 const origin='https://dashboard.test';
 let server;
 async function launch(){
  const socket=net.createServer();
  await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
  const port=socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  const child=spawn(process.execPath,[new URL('../server.js',import.meta.url).pathname],{
   env:{...process.env,PORT:String(port),PUBLIC_URL:origin,CALENDAR_DATA_FILE:join(dir,'store.enc'),CALENDAR_ENCRYPTION_KEY:encryptionKey,CALENDAR_ADMIN_PASSWORD:'',CALENDAR_ADMIN_USERNAME:'admin'},stdio:['ignore','pipe','pipe']});
  let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
  server={close:()=>new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once('exit',resolve);child.kill()})};
  for(let i=0;i<100&&!logs.includes('Calendar Connect listening');i++){if(child.exitCode!==null)throw Error('Test server exited');await new Promise(r=>setTimeout(r,30))}
  assert.match(logs,/Calendar Connect listening/);
  const req=async(route,{method='GET',cookie,headers={},body,status=200}={})=>{
   const r=await fetch('http://127.0.0.1:'+port+route,{method,headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});
   const data=await r.json();assert.equal(r.status,status,route);
   return {data,cookie:r.headers.get('set-cookie')?.split(';')[0]};
  };
  return {req,logs};
 }
 try{
  let {req,logs}=await launch();
  const setupCode=logs.match(/FIRST SETUP CODE: (\S+)/)[1];
  const {cookie:owner}=await req('/setup',{method:'POST',body:{username:'admin',password,setupCode}});
  const invite=(await req('/invites',{method:'POST',cookie:owner,body:{role:'user'},status:201})).data;
  const {cookie:other}=await req('/register',{method:'POST',body:{username:'guest',password,invite:invite.code}});
  async function pair(cookie,name){
   const pair=(await req('/display/pair/start',{method:'POST',body:{},status:201})).data;
   const approval=(await req('/display/pair/approve',{method:'POST',cookie,body:{code:pair.code,name}})).data;
   const claim=(await req('/display/pair/status/'+pair.pairId,{headers:{'X-Digitaloxide-Pair-Secret':pair.pairSecret}})).data;
   return {id:approval.device.id,headers:{'X-Digitaloxide-Device-Token':claim.deviceToken}};
  }
  const first=await pair(owner,'Kitchen'),second=await pair(owner,'Hall'),foreign=await pair(other,'Guest room');
  const policy='/dashboard-sync/factory-reset-policy',route='/display/devices/'+first.id;
  async function locked(d,value){assert.deepEqual((await req(policy,{headers:d.headers})).data,{locked:value})}
  await locked(first,false);
  await req(policy,{status:401});
  await req(policy,{cookie:owner,status:401});
  await req(route,{method:'PATCH',cookie:other,body:{factoryResetLocked:true},status:404});
  await req(route,{method:'PATCH',headers:first.headers,body:{factoryResetLocked:true},status:401});
  await req(route,{method:'PATCH',cookie:owner,body:{factoryResetLocked:'true'},status:400});
  await req(route,{method:'PATCH',cookie:owner,body:{factoryResetLocked:true}});
  await locked(first,true);await locked(second,false);await locked(foreign,false);
  await req(route,{method:'PATCH',cookie:owner,body:{name:'Renamed Kitchen'}});
  await req(route+'/dashboard-source',{method:'POST',cookie:owner,body:{source:'master'}});
  await locked(first,true);
  const devices=(await req('/display/devices',{cookie:owner})).data.devices;
  assert.equal(devices.find(d=>d.id===first.id).controls.factoryResetLocked,true);
  const poll='/display/os-agent/poll',command=route+'/os-command',telemetry={alpha:5,protocol:1,busy:false,trial:false,version:'2.0.0 Alpha 3 Trial 5',dashboard:'unresponsive',live:{boot:'01234567-89ab-cdef-0123-456789abcdef'}};
  await req(poll,{method:'POST',body:{telemetry},status:401});
  await req(poll,{method:'POST',headers:first.headers,body:{telemetry:{...telemetry,cpuTemp:82.8}}});
  const historyRoute=route+'/health-history?range=24h';
  await req(historyRoute,{cookie:other,status:404});
  await req(historyRoute,{headers:first.headers,status:401});
  await req(route+'/health-history?range=bad',{cookie:owner,status:400});
  const hist=(await req(historyRoute,{cookie:owner})).data;
  assert.equal(hist.samples[0].values[0],82.8);
  assert.equal(hist.events[0].type,'alert');
  await req(command,{method:'POST',cookie:other,body:{action:'restart-chromium',confirm:true,password},status:404});
  await req(command,{method:'POST',headers:first.headers,body:{action:'restart-chromium',confirm:true,password},status:401});
  await req(command,{method:'POST',cookie:owner,body:{action:'factory-reset',confirm:true,password},status:409});
  await req(command,{method:'POST',cookie:owner,body:{action:'restart-chromium',confirm:true,password:'wrong'},status:401});
  await req(command,{method:'POST',cookie:owner,body:{action:'shell',confirm:true,password},status:400});
  const queued=(await req(command,{method:'POST',cookie:owner,body:{action:'restart-chromium',confirm:true,password},status:202})).data.command;
  const cross=(await req(poll,{method:'POST',headers:second.headers,body:{telemetry}})).data;
  assert.equal(cross.command,null);
  const dispatched=(await req(poll,{method:'POST',headers:first.headers,body:{telemetry}})).data.command;
  assert.equal(dispatched.id,queued.id);
  assert.equal((await req(poll,{method:'POST',headers:first.headers,body:{telemetry}})).data.command,null);
  const accepted=(await req(poll,{method:'POST',headers:first.headers,body:{telemetry,ack:{id:queued.id,state:'accepted'}}})).data;
  assert.equal(accepted.acknowledged,queued.id);
  const started=(await req(poll,{method:'POST',headers:first.headers,body:{telemetry,ack:{id:queued.id,state:'started'}}})).data;
  assert.equal(started.acknowledged,queued.id);
  await req(command,{method:'POST',cookie:owner,body:{action:'shutdown',confirm:true,password},status:409});
  const agent=(await req('/display/devices',{cookie:owner})).data.devices.find(d=>d.id===first.id);
  assert.equal(agent.management.online,true);assert.equal(agent.online,false);assert.equal(agent.management.command.state,'started');
  const liveRoute=route+'/management-status';
  await req(liveRoute,{cookie:other,status:404});
  await req(liveRoute,{headers:first.headers,status:401});
  assert.equal((await req(liveRoute,{cookie:owner})).data.device.management.command.state,'started');
  await req(poll,{method:'POST',headers:first.headers,body:{telemetry:{...telemetry,dashboard:'healthy',live:{...telemetry.live,restart:queued.id}}}});
  const confirmed=(await req(liveRoute,{cookie:owner})).data.device.management;
  assert.equal(confirmed.command.state,'completed');assert.equal(confirmed.command.result,'chromium-healthy');
  assert.equal(confirmed.history.at(-1).state,'completed');
  await server.close();({req}=await launch());
  await locked(first,true);
  // Log in again after restart if sessions are stored in memory.
  const login=await req('/login',{method:'POST',body:{username:'admin',password}});
  assert.equal((await req(historyRoute,{cookie:login.cookie})).data.samples[0].values[0],82.8);
  await req(route,{method:'PATCH',cookie:login.cookie,body:{backgroundColor:'#123456',textColor:'#ABCDEF'}});
  const profile=(await req('/dashboard-profiles',{method:'POST',cookie:login.cookie,body:{name:'Palette',settings:{name:'Palette'},appearance:{backgroundColor:'#010203',textColor:'#FFFFFF'}},status:201})).data.profile;
  await req('/dashboard-profiles/'+profile.id+'/assign',{method:'POST',cookie:login.cookie,body:{deviceIds:[first.id]}});
  const palette=(await req(route+'/management-status',{cookie:login.cookie})).data.device;
  assert.equal(palette.displayColorOverride,true);assert.equal(palette.controls.backgroundColor,'#123456');
  const inherited=(await req(route,{method:'PATCH',cookie:login.cookie,body:{backgroundColor:'',textColor:''}})).data.device;
  assert.equal(inherited.displayColorOverride,false);assert.equal(inherited.controls.backgroundColor,'#010203');
  await req(route,{method:'PATCH',cookie:login.cookie,body:{factoryResetLocked:false}});
  await locked(first,false);
  await req(route,{method:'DELETE',cookie:login.cookie});
  await req(policy,{headers:first.headers,status:401});
 }finally{if(server)await server.close();await rm(dir,{recursive:true,force:true})}
});
