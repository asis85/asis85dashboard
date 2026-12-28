import {photoFrameDefaults} from '../photo-frame.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';

test('pairing explicitly assigns an owned profile, defaults for legacy callers, and persists after restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'dx-pair-profile-'));
 const password=randomBytes(24).toString('hex');
 const encryptionKey=randomBytes(32).toString('hex');
 const origin='https://dashboard.test';
 let server;
 async function launch(){
  const socket=net.createServer();
  await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
  const port=socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  const child=spawn(process.execPath,[new URL('../server.js',import.meta.url).pathname],{env:{...process.env,PORT:String(port),PUBLIC_URL:origin,CALENDAR_DATA_FILE:join(dir,'store.enc'),CALENDAR_ENCRYPTION_KEY:encryptionKey,CALENDAR_ADMIN_PASSWORD:'',CALENDAR_ADMIN_USERNAME:'admin'},stdio:['ignore','pipe','pipe']});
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
  const {cookie:admin}=await req('/setup',{method:'POST',body:{username:'admin',password,setupCode}});
  const foreign=(await req('/dashboard-profiles',{method:'POST',cookie:admin,body:{name:'Admin profile',settings:{name:'Admin wall'}},status:201})).data.profile.id;
  const invite=(await req('/invites',{method:'POST',cookie:admin,body:{role:'user'},status:201})).data;
  const {cookie:user}=await req('/register',{method:'POST',body:{username:'guest',password,invite:invite.code}});
  await req('/dashboard-sync/settings',{method:'PUT',cookie:user,body:{revision:0,settings:{name:'Guest default'}}});
  const feeds=['https://news.example.com/rss.xml'];
  const branding=[{url:feeds[0],name:'Local publisher',categoryLabel:'Local News',logoURL:'https://news.example.com/logo.png',showLogo:true}];
  const profile=(await req('/dashboard-profiles',{method:'POST',cookie:user,body:{name:'Guest wall',settings:{name:'Guest wall',newsCategories:['rss'],newsRSSFeeds:feeds,newsRSSBranding:branding,newsShowLogo:true}},status:201})).data.profile;
  await req('/dashboard-profiles',{method:'POST',cookie:user,body:{name:'Bad feed',settings:{newsRSSFeeds:['https://127.0.0.1/rss']}},status:400});
  async function pair(profileId){
   const pair=(await req('/display/pair/start',{method:'POST',body:{},status:201})).data;
   if(profileId===profile.id){
    await req('/display/pair/approve',{method:'POST',cookie:user,body:{code:pair.code,name:'Guest wall TV',profileId:foreign},status:404});
    await req('/display/pair/approve',{method:'POST',cookie:user,body:{code:pair.code,name:'Guest wall TV',profileId:'invalid'},status:400});
    const pending=(await req('/display/pair/status/'+pair.pairId,{headers:{'X-Digitaloxide-Pair-Secret':pair.pairSecret}})).data;
    assert.equal(pending.status,'waiting');
   }
   const approval=(await req('/display/pair/approve',{method:'POST',cookie:user,body:{code:pair.code,name:'Guest wall TV',...(profileId!==undefined?{profileId}:{})}})).data;
   const claim=(await req('/display/pair/status/'+pair.pairId,{headers:{'X-Digitaloxide-Pair-Secret':pair.pairSecret}})).data;
   assert.equal(claim.deviceId,approval.device.id);
   return {device:approval.device,headers:{'X-Digitaloxide-Device-Token':claim.deviceToken}};
  }
  const legacy=await pair();assert.equal(legacy.device.profileId,null);
  assert.equal((await req('/dashboard-sync/settings',{headers:legacy.headers})).data.settings.name,'Guest default');
  const defaultPair=await pair('master');assert.equal(defaultPair.device.profileId,null);
  const chosen=await pair(profile.id);
  assert.equal(chosen.device.profileId,profile.id);assert.equal(chosen.device.profileName,'Guest wall');
  const wall=(await req('/dashboard-sync/settings',{headers:chosen.headers})).data.settings;
  assert.equal(wall.name,'Guest wall');assert.deepEqual(wall.newsRSSFeeds,feeds);assert.deepEqual(wall.newsRSSBranding,branding);assert.equal(wall.newsShowLogo,true);
  const config={...photoFrameDefaults,enabled:true,weekdays:[1,2,3,4,5],start:'19:00',end:'23:00',temperature:true};
  const path='/display/devices/'+chosen.device.id+'/photo-frame';
  await req(path,{method:'PUT',cookie:admin,body:{revision:0,config},status:404});
  await req(path,{method:'PUT',headers:chosen.headers,body:{revision:0,config},status:401});
  await req(path,{method:'PUT',cookie:user,body:{revision:0,config:{...config,start:'25:00'}},status:400});
  assert.equal((await req(path,{method:'PUT',cookie:user,body:{revision:0,config}})).data.photoFrame.revision,1);
  await req(path,{method:'PUT',cookie:user,body:{revision:0,config},status:409});
  assert.equal((await req('/display/heartbeat',{method:'POST',headers:legacy.headers,body:{}})).data.photoFrame.config.enabled,false);
  const saved=(await req('/dashboard-profiles',{cookie:user})).data.profiles;
  assert.deepEqual(saved.find(p=>p.id===profile.id).assignedDevices,[{id:chosen.device.id,name:'Guest wall TV'}]);
  assert.deepEqual((await req('/display/devices',{cookie:admin})).data.devices,[]);
  await server.close();({req}=await launch());
  assert.equal((await req('/dashboard-sync/settings',{headers:chosen.headers})).data.settings.name,'Guest wall');
  const bootHeartbeat=await req('/display/heartbeat',{method:'POST',headers:chosen.headers,body:{client:'home-os',width:1920,height:1080}});
  assert.equal(bootHeartbeat.data.deviceId,chosen.device.id);
  assert.deepEqual(bootHeartbeat.data.photoFrame.config,config);
  const devices=(await req('/display/devices',{cookie:user})).data.devices;
  assert.equal(devices.length,3);
  assert.equal(devices.find(d=>d.id===chosen.device.id).profileId,profile.id);
  await req('/display/devices/'+chosen.device.id,{method:'DELETE',cookie:user});
  const revoked=await req('/display/heartbeat',{method:'POST',headers:chosen.headers,body:{client:'home-os'},status:401});
  assert.equal(revoked.data.code,'DISPLAY_REVOKED');
  assert.equal((await req('/display/heartbeat',{method:'POST',headers:legacy.headers,body:{client:'tvos'}})).data.deviceId,legacy.device.id);
 }finally{if(server)await server.close();await rm(dir,{recursive:true,force:true})}
});
