import '../appearance-palettes.js';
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
  const req=async(route,{method='GET',cookie,headers={},body,rawBody,binary=false,status=200}={})=>{
   const r=await fetch('http://127.0.0.1:'+port+route,{method,headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...headers},...(rawBody!==undefined?{body:rawBody}:body!==undefined?{body:JSON.stringify(body)}:{})});
   const data=binary?Buffer.from(await r.arrayBuffer()):await r.json();assert.equal(r.status,status,route);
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
  const Appearance=globalThis.DigitaloxideAppearance;
  const devicePath='/display/devices/'+chosen.device.id;
  const appearance={...Appearance.defaults(Appearance.preset('digitaloxide')),source:'palette',palette:'royal-purple',schedule:{enabled:true,dayStart:'06:00',nightStart:'21:00',dayPalette:'arctic',nightPalette:'night-vision'}};
  await req(devicePath,{method:'PATCH',cookie:admin,body:{displayAppearance:appearance},status:404});
  await req(devicePath,{method:'PATCH',headers:chosen.headers,body:{displayAppearance:appearance},status:401});
  await req(devicePath,{method:'PATCH',cookie:user,body:{displayAppearance:{...appearance,palette:'constructor'}},status:400});
  await req(devicePath,{method:'PATCH',cookie:user,body:{displayAppearance:{...appearance,schedule:{...appearance.schedule,nightStart:'06:00'}}},status:400});
  await req('/display/devices/'+legacy.device.id,{method:'PATCH',cookie:user,body:{backgroundColor:'#123456'}});
  const result=await req(devicePath,{method:'PATCH',cookie:user,body:{displayAppearance:appearance}});
  assert.deepEqual(result.data.device.displayAppearance,appearance);
  const hb=(await req('/display/heartbeat',{method:'POST',headers:chosen.headers,body:{}})).data.controls;
  assert.deepEqual(hb.displayAppearance,appearance);assert.equal(hb.backgroundColor,'#201332');
  assert.equal((await req('/display/heartbeat',{method:'POST',headers:legacy.headers,body:{}})).data.controls.backgroundColor,'#123456');
  const config={...photoFrameDefaults,enabled:true,weekdays:[1,2,3,4,5],start:'19:00',end:'23:00',temperature:true};
  const path='/display/devices/'+chosen.device.id+'/photo-frame';
  await req(path,{method:'PUT',cookie:admin,body:{revision:0,config},status:404});
  await req(path,{method:'PUT',headers:chosen.headers,body:{revision:0,config},status:401});
  await req(path,{method:'PUT',cookie:user,body:{revision:0,config:{...config,start:'25:00'}},status:400});
  assert.equal((await req(path,{method:'PUT',cookie:user,body:{revision:0,config}})).data.photoFrame.revision,1);
  await req(path,{method:'PUT',cookie:user,body:{revision:0,config},status:409});
  assert.equal((await req('/display/heartbeat',{method:'POST',headers:legacy.headers,body:{}})).data.photoFrame.config.enabled,false);
  // The uploaded photo library is tenant-private and only assigned albums are accessible to a paired display.
  const jpeg=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAADAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwBKKKK+qPgj/9k=','base64');
  const create=async(name,cookie=user)=>(await req('/photo-library/albums',{method:'POST',cookie,body:{name}})).data.albumId;
  const album=await create('Bandit'),alternate=await create('Vacation'),foreignAlbum=await create('Private',admin);
  const upload=(id,rawBody=jpeg)=>req('/photo-library/albums/'+id+'/photos',{method:'POST',cookie:user,headers:{'Content-Type':'image/jpeg'},rawBody});
  await req('/photo-library',{status:401});
  await req('/photo-library/albums/'+album+'/photos',{method:'POST',cookie:user,headers:{'Content-Type':'image/jpeg'},rawBody:Buffer.from('<svg/>'),status:400});
  await req('/photo-library/albums/'+foreignAlbum+'/photos',{method:'POST',cookie:user,headers:{'Content-Type':'image/jpeg'},rawBody:jpeg,status:404});
  const uploaded=(await upload(album)).data,photo=uploaded.photos[0].id;
  assert.equal(uploaded.photos.length,1);assert.equal(uploaded.albums.find(a=>a.id===album).coverId,photo);
  assert.equal((await upload(album)).data.photos.length,1);
  assert.equal((await upload(alternate)).data.photos.length,1);
  assert.deepEqual((await req('/photo-library',{cookie:admin})).data.photos,[]);
  await req('/photo-library/photos/'+photo,{cookie:admin,status:404});
  await req('/dashboard-sync/photo-library',{cookie:user,status:401});
  await req('/dashboard-sync/photo-library/'+photo,{headers:legacy.headers,status:404});
  await req(path,{method:'PUT',cookie:user,body:{revision:1,config:{...config,albumIds:[foreignAlbum]}},status:400});
  Object.assign(config,{albumIds:[album],includeIcloud:false,albumSchedule:{enabled:true,start:'20:00',end:'21:00',includeIcloud:false,albumIds:[alternate]}});
  await req(path,{method:'PUT',cookie:user,body:{revision:1,config}});
  const manifest=(await req('/dashboard-sync/photo-library',{headers:chosen.headers})).data;
  assert.deepEqual(manifest.albums.map(a=>a.id),[album,alternate]);
  assert.equal(manifest.photos.length,1);
  assert.deepEqual((await req('/dashboard-sync/photo-library/'+photo,{headers:chosen.headers,binary:true})).data,jpeg);
  const saved=(await req('/dashboard-profiles',{cookie:user})).data.profiles;
  assert.deepEqual(saved.find(p=>p.id===profile.id).assignedDevices,[{id:chosen.device.id,name:'Guest wall TV'}]);
  assert.deepEqual((await req('/display/devices',{cookie:admin})).data.devices,[]);
  await server.close();({req}=await launch());
  assert.equal((await req('/dashboard-sync/settings',{headers:chosen.headers})).data.settings.name,'Guest wall');
  const bootHeartbeat=await req('/display/heartbeat',{method:'POST',headers:chosen.headers,body:{client:'home-os',width:1920,height:1080}});
  assert.equal(bootHeartbeat.data.deviceId,chosen.device.id);
  assert.deepEqual(bootHeartbeat.data.photoFrame.config,config);
  assert.deepEqual(bootHeartbeat.data.controls.displayAppearance,appearance);
  assert.equal((await req('/display/heartbeat',{method:'POST',headers:legacy.headers,body:{}})).data.controls.backgroundColor,'#123456');
  const devices=(await req('/display/devices',{cookie:user})).data.devices;
  assert.equal(devices.length,3);
  assert.equal(devices.find(d=>d.id===chosen.device.id).profileId,profile.id);
  assert.deepEqual((await req('/dashboard-sync/photo-library/'+photo,{headers:chosen.headers,binary:true})).data,jpeg);
  await req('/photo-library/albums/'+album,{method:'DELETE',cookie:user});
  assert.equal((await req('/dashboard-sync/photo-library',{headers:chosen.headers})).data.photos.length,1);
  await req('/photo-library/albums/'+alternate+'/photos/'+photo,{method:'DELETE',cookie:user});
  assert.equal((await req('/dashboard-sync/photo-library',{headers:chosen.headers})).data.photos.length,0);
  await req('/dashboard-sync/photo-library/'+photo,{headers:chosen.headers,status:404});
  await req('/display/devices/'+chosen.device.id,{method:'DELETE',cookie:user});
  const revoked=await req('/display/heartbeat',{method:'POST',headers:chosen.headers,body:{client:'home-os'},status:401});
  assert.equal(revoked.data.code,'DISPLAY_REVOKED');
  assert.equal((await req('/display/heartbeat',{method:'POST',headers:legacy.headers,body:{client:'tvos'}})).data.deviceId,legacy.device.id);
 }finally{if(server)await server.close();await rm(dir,{recursive:true,force:true})}
});
