import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createDecipheriv} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';

test('system administrator household deletion is authenticated, isolated, persistent and revokes access',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'dx-user-removal-'));
 const password=randomBytes(24).toString('hex'),key=randomBytes(32),origin='https://dashboard.test';
 let server;
 async function launch(){
  const socket=net.createServer();await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
  const port=socket.address().port;await new Promise(resolve=>socket.close(resolve));
  const child=spawn(process.execPath,[new URL('../server.js',import.meta.url).pathname],{
   env:{...process.env,PORT:String(port),PUBLIC_URL:origin,CALENDAR_DATA_FILE:join(dir,'store.enc'),CALENDAR_ENCRYPTION_KEY:key.toString('hex'),CALENDAR_ADMIN_PASSWORD:'',CALENDAR_ADMIN_USERNAME:'admin'},stdio:['ignore','pipe','pipe']});
  let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
  server={close:()=>new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once('exit',resolve);child.kill()})};
  for(let i=0;i<100&&!logs.includes('Calendar Connect listening');i++){if(child.exitCode!==null)throw Error('Test server exited');await new Promise(r=>setTimeout(r,30))}
  assert.match(logs,/Calendar Connect listening/);
  const req=async(route,{method='GET',cookie,headers={},body,status=200,withOrigin=true}={})=>{
   const r=await fetch('http://127.0.0.1:'+port+route,{method,headers:{...(withOrigin?{Origin:origin}:{}),'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});
   const json=await r.json();assert.equal(r.status,status,route+': '+JSON.stringify(json));
   return {data:json,cookie:r.headers.get('set-cookie')?.split(';')[0]};
  };return {req,logs};
 }
 async function persisted(){
  const b=Buffer.from(await readFile(join(dir,'store.enc'),'utf8'),'base64'),d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(12,28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8'));
 }
 try{
  let {req,logs}=await launch();
  const setupCode=logs.match(/FIRST SETUP CODE: (\S+)/)[1];
  const {cookie:owner,data:admin}=await req('/setup',{method:'POST',body:{username:'admin',password,setupCode}});
  async function register(username,role='user'){
   const invite=(await req('/invites',{method:'POST',cookie:owner,body:{role},status:201})).data;
   return req('/register',{method:'POST',body:{username,password,invite:invite.code}});
  }
  const guest=await register('guest','system-admin'),other=await register('other');
  const id=guest.data.user.id,route='/users/'+id,body={confirmUsername:'guest',password};
  async function pair(cookie,name,claim=true){
   const pair=(await req('/display/pair/start',{method:'POST',body:{},status:201})).data;
   const approval=(await req('/display/pair/approve',{method:'POST',cookie,body:{code:pair.code,name}})).data;
   const headers={'X-Digitaloxide-Pair-Secret':pair.pairSecret};
   if(!claim)return {pair,headers};
   const result=(await req('/display/pair/status/'+pair.pairId,{headers})).data;
   return {id:approval.device.id,headers:{'X-Digitaloxide-Device-Token':result.deviceToken}};
  }
  const guestDisplay=await pair(guest.cookie,'Guest screen'),ownerDisplay=await pair(owner,'Owner screen');
  const pending=await pair(guest.cookie,'Unclaimed guest screen',false);
  await req('/dashboard-profiles',{method:'POST',cookie:guest.cookie,body:{name:'Guest profile',settings:{name:'Guest'}},status:201});
  const legacySlots=[{id:0,widgets:['Clock','Services'],seconds:30},{id:1,widgets:['Weather'],seconds:30},{id:2,widgets:['Services'],seconds:30},{id:3,widgets:['Photos'],seconds:30}];
  const saved=(await req('/dashboard-profiles',{method:'POST',cookie:owner,body:{name:'Owner profile',settings:{name:'Owner',widgets:['Clock','Services','Weather'],hidden:['Services'],services:'Example|https://example.test',tvSlots:legacySlots,tvBrowserSlots:legacySlots,widgetHeaders:{Services:'hidden',Clock:'icon'},tileSizes:{Services:'small',Clock:'medium'}}},status:201})).data.profile.settings;
  assert.ok(!Object.hasOwn(saved,'services'));assert.ok(!saved.widgets.includes('Services'));assert.ok(!saved.hidden.includes('Services'));
  assert.deepEqual(saved.tvSlots.map(s=>s.widgets),[['Clock'],['Weather'],[],['Photos']]);
  assert.deepEqual(saved.tvBrowserSlots,saved.tvSlots);assert.deepEqual(saved.widgetHeaders,{Clock:'icon'});assert.deepEqual(saved.tileSizes,{Clock:'medium'});
  await req('/chores/admin/members',{method:'POST',cookie:guest.cookie,body:{name:'Example member',color:'#abcdef',pin:String(100000+randomBytes(2).readUInt16BE())},status:201});
  const hook=(await req('/integrations/plex/rotate',{method:'POST',cookie:guest.cookie})).data.url;
  const unclaimedInvite=(await req('/invites',{method:'POST',cookie:guest.cookie,body:{role:'user'},status:201})).data;
  const guestSecond=(await req('/login',{method:'POST',body:{username:'guest',password}})).cookie;
  const before=await persisted();assert.ok(before.users[id].tenant.dashboardProfiles);assert.ok(before.users[id].tenant.chores);
  await req(route,{method:'DELETE',body,status:401});
  await req(route,{method:'DELETE',cookie:other.cookie,body,status:403});
  await req(route,{method:'DELETE',cookie:owner,body,withOrigin:false,status:403});
  await req('/users/'+admin.user.id,{method:'DELETE',cookie:owner,body:{confirmUsername:'admin',password},status:409});
  await req(route,{method:'DELETE',cookie:owner,body:{confirmUsername:'not-guest',password},status:400});
  await req(route,{method:'DELETE',cookie:owner,body:{confirmUsername:'guest',password:randomBytes(24).toString('hex')},status:401});
  await req('/users/__proto__',{method:'DELETE',cookie:owner,body,status:404});
  assert.ok((await req('/users',{cookie:owner})).data.users.some(u=>u.id===id));
  assert.deepEqual((await req(route,{method:'DELETE',cookie:owner,body})).data,{ok:true,deletedId:id});
  await req(route,{method:'DELETE',cookie:owner,body,status:404});
  assert.ok(!(await req('/users',{cookie:owner})).data.users.some(u=>u.id===id));
  for(const cookie of [guest.cookie,guestSecond]){
   assert.equal((await req('/status',{cookie})).data.authenticated,false);
   await req('/dashboard-profiles',{cookie,status:401});
  }
  await req('/dashboard-sync/factory-reset-policy',{headers:guestDisplay.headers,status:401});
  await req('/display/pair/status/'+pending.pair.pairId,{headers:pending.headers,status:404});
  await req(new URL(hook).pathname.replace('/api/calendar',''),{method:'POST',withOrigin:false,status:404});
  await req('/register',{method:'POST',body:{username:'uninvited',password,invite:unclaimedInvite.code},status:401});
  await req('/login',{method:'POST',body:{username:'guest',password},status:401});
  assert.equal((await req('/dashboard-profiles',{cookie:owner})).data.profiles[0].name,'Owner profile');
  assert.equal((await req('/status',{cookie:other.cookie})).data.authenticated,true);
  assert.deepEqual((await req('/dashboard-sync/factory-reset-policy',{headers:ownerDisplay.headers})).data,{locked:false});
  const after=await persisted();assert.equal(after.users[id],undefined);
  assert.ok(Object.values(after.sessions).every(session=>session.userId!==id));
  assert.ok(Object.values(after.invites).every(invite=>invite.issuedBy!==id));
  assert.deepEqual(after.users[admin.user.id].tenant,before.users[admin.user.id].tenant);
  await server.close();({req}=await launch());
  assert.equal((await req('/status',{cookie:guestSecond})).data.authenticated,false);
  await req('/dashboard-sync/factory-reset-policy',{headers:guestDisplay.headers,status:401});
  assert.equal((await req('/status',{cookie:owner})).data.authenticated,true);
  assert.ok(!(await req('/users',{cookie:owner})).data.users.some(u=>u.id===id));
 }finally{if(server)await server.close();await rm(dir,{recursive:true,force:true})}
});
