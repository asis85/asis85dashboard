import {test} from 'node:test';
import assert from 'node:assert/strict';
import {migrateReadability,readability,scheduleMatches,occasionDates,householdFeed,screenAwake,zonedParts} from '../household-dates.mjs';
import layout from '../../dashboard-layout.js';
const birthday={id:'birth',name:'Alex',type:'birthday',annual:true,year:2000,month:2,day:29,showAge:true,half:true,calendar:true,enabled:true,targets:null,popup:true,time:'08:00',zone:'America/Los_Angeles'};
const message={id:'msg',title:'Reminder',message:'Hello',enabled:true,targets:['kitchen'],repeat:'weekly',start:'2026-12-01',end:null,time:'08:00',zone:'America/Los_Angeles',weekdays:[0],priority:'normal',duration:30,style:'full',interruptLive:false,color:'#38bdf8',icon:'message'};
test('legacy per-device effective readability is migrated once, never affected by another profile',()=>{
 const t={dashboardSync:{config:{viewingDistance:'close'}},dashboardProfiles:{p:{settings:{viewingDistance:'room',viewingScreenInches:15.6}}},displayDevices:{a:{profileId:'p',controls:{}},b:{dashboardSettings:{config:{viewingDistance:'far'}},controls:{}},c:{controls:{}}}};
 assert.equal(migrateReadability(t),true);assert.equal(t.displayDevices.a.controls.viewingDistance,'room');assert.equal(t.displayDevices.a.controls.viewingScreenInches,15.6);assert.equal(t.displayDevices.b.controls.viewingDistance,'far');assert.equal(t.displayDevices.c.controls.viewingDistance,'close');
 t.displayDevices.a.profileId=null;assert.equal(migrateReadability(t),false);assert.equal(t.displayDevices.a.controls.viewingDistance,'room');
 assert.deepEqual(readability({displayTextScale:120},true),{displayTextScale:120});assert.throws(()=>readability({viewingScreenInches:4},true));assert.equal(layout.readabilityScale({displayTextScale:120},0,'Clock'),1.2);
});
test('leap birthdays, half birthdays, ages, cross-year half birthdays and one-time dates',()=>{
 const events=occasionDates(birthday,'2025-01-01','2025-12-31');
 assert.deepEqual(events.map(x=>[x.date,x.detail]),[['2025-02-28','Turning 25'],['2025-08-29','Half-birthday']]);
 assert.equal(occasionDates({...birthday,month:10,day:31},'2027-04-01','2027-05-01')[0].date,'2027-04-30');
 assert.equal(occasionDates({...birthday,annual:false,half:false},'2025-01-01','2026-01-01').length,0);
});
test('weekly, daily, monthly and annual recurrences use civil dates and honor bounds',()=>{
 assert.equal(scheduleMatches(message,'2026-12-27','08:00'),true);
 assert.equal(scheduleMatches(message,'2026-12-28','08:00'),false);
 assert.equal(scheduleMatches({...message,repeat:'daily',end:'2026-12-20'},'2026-12-27','08:00'),false);
 assert.equal(scheduleMatches({...message,repeat:'monthly',start:'2026-01-31'},'2026-02-28','08:00'),true);
 assert.equal(scheduleMatches({...message,repeat:'annual',start:'2024-02-29'},'2026-02-28','08:00'),true);
});
test('targeting, five-minute expiry, manual sends, sleep, priority and fall DST deduplication',()=>{
 const now=Date.parse('2026-12-27T16:02:00Z'),data={occasions:[birthday],messages:[message,{...message,id:'high',priority:'high',targets:null}]};
 assert.deepEqual(householdFeed(data,'kitchen',now,'America/Los_Angeles').messages.map(x=>x.key),['message:high:2026-12-27:08:00','message:msg:2026-12-27:08:00']);
 assert.equal(householdFeed(data,'hall',now,'America/Los_Angeles').messages.length,1);
 assert.equal(householdFeed(data,'kitchen',now,'America/Los_Angeles',false).messages.length,0);
 assert.equal(householdFeed(data,'kitchen',now+3*60000,'America/Los_Angeles').messages.length,0);
 const manual={...message,time:'09:00',showAt:now-1000};assert.match(householdFeed({occasions:[],messages:[manual]},'kitchen',now,'UTC').messages[0].key,/manual:/);
 const fall={...message,repeat:'daily',time:'01:30',start:'2026-01-01'};
 const a=householdFeed({occasions:[],messages:[fall]},'kitchen',Date.parse('2026-11-01T08:31:00Z'),'UTC').messages[0];
 const b=householdFeed({occasions:[],messages:[fall]},'kitchen',Date.parse('2026-11-01T09:31:00Z'),'UTC').messages[0];
 assert.equal(a.key,b.key);
 assert.equal(zonedParts(now,'America/Los_Angeles').time,'08:02');
 assert.equal(screenAwake({enabled:true,wake:'06:00',sleep:'21:00'},'America/Los_Angeles',now),true);
 assert.equal(screenAwake({enabled:true,wake:'21:00',sleep:'06:00'},'America/Los_Angeles',now),false);
});

import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
test('authenticated CRUD, per-display configuration, target isolation, restart persistence, and show now',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'dx-dates-')),password=randomBytes(24).toString('hex'),key=randomBytes(32).toString('hex'),origin='https://dashboard.test';
 let child;
 async function stop(){if(child&&child.exitCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill();await exited}}
 async function launch(){
  const socket=net.createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));const port=socket.address().port;await new Promise(r=>socket.close(r));
  child=spawn(process.execPath,[new URL('../server.js',import.meta.url).pathname],{env:{...process.env,PORT:String(port),PUBLIC_URL:origin,CALENDAR_DATA_FILE:join(dir,'store.enc'),CALENDAR_ENCRYPTION_KEY:key,CALENDAR_ADMIN_PASSWORD:'',CALENDAR_ADMIN_USERNAME:'admin'},stdio:['ignore','pipe','pipe']});
  let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
  for(let i=0;i<100&&!logs.includes('Calendar Connect listening');i++)await new Promise(r=>setTimeout(r,30));assert.match(logs,/Calendar Connect listening/);
  return {logs,req:async(path,{method='GET',cookie,headers={},body,status=200}={})=>{const r=await fetch('http://127.0.0.1:'+port+path,{method,headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});const data=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(data));return {data,cookie:r.headers.get('set-cookie')?.split(';')[0]}}};
 }
 try{
  let {logs,req}=await launch();
  const {cookie}=await req('/setup',{method:'POST',body:{setupCode:logs.match(/FIRST SETUP CODE: (\S+)/)[1],username:'admin',password}});
  const invite=(await req('/invites',{method:'POST',cookie,body:{role:'user'},status:201})).data;
  const {cookie:other}=await req('/register',{method:'POST',body:{username:'guest',password,invite:invite.code}});
  const profile=(await req('/dashboard-profiles',{method:'POST',cookie,body:{name:'Shared profile',settings:{name:'Test'}},status:201})).data.profile;
  async function pair(name,owner=cookie,profileId=profile.id){const p=(await req('/display/pair/start',{method:'POST',body:{},status:201})).data;const d=(await req('/display/pair/approve',{method:'POST',cookie:owner,body:{code:p.code,name,profileId}})).data.device;const claim=(await req('/display/pair/status/'+p.pairId,{headers:{'X-Digitaloxide-Pair-Secret':p.pairSecret}})).data;return {id:d.id,headers:{'X-Digitaloxide-Device-Token':claim.deviceToken}}}
  const a=await pair('Kitchen'),b=await pair('Hall'),c=await pair('Guest',other,'master');
  assert.equal((await req('/health')).data.dashboardVersion,JSON.parse(await readFile(new URL('../../dashboard-version.json',import.meta.url),'utf8')).version);
  const report={client:'home-os',dashboardVersion:'4.10.2',dashboardUpdate:{target:'4.10.3',state:'live'}};
  await req('/display/heartbeat',{method:'POST',headers:a.headers,body:report});
  // The bridge's independent heartbeat must not erase the running app version or deferral.
  await req('/display/heartbeat',{method:'POST',headers:a.headers,body:{client:'home-os'}});
  const deviceList=async owner=>(await req('/display/devices',{cookie:owner})).data.devices;
  let tracked=(await deviceList(cookie)).find(d=>d.id===a.id);
  assert.equal(tracked.dashboardVersion,'4.10.2');assert.equal(tracked.dashboardUpdate.state,'live');
  assert.ok(!(await deviceList(other)).some(d=>d.id===a.id));
  await req('/display/heartbeat',{method:'POST',headers:a.headers,body:{...report,dashboardVersion:'<invalid>'}});
  assert.equal((await deviceList(cookie)).find(d=>d.id===a.id).dashboardVersion,'4.10.2');
  await req('/display/heartbeat',{method:'POST',headers:a.headers,body:{...report,dashboardVersion:'4.10.3',dashboardUpdate:{target:'',state:'current'}}});
  tracked=(await deviceList(cookie)).find(d=>d.id===a.id);assert.equal(tracked.dashboardVersion,'4.10.3');assert.equal(tracked.dashboardUpdate.state,'current');
  await req('/display/devices/'+a.id,{method:'PATCH',cookie,body:{viewingDistance:'room',viewingScreenInches:15.6,displayTextScale:120}});
  await req('/display/devices/'+a.id,{method:'PATCH',cookie,body:{viewingDistanceFeet:32},status:400});
  await req('/display/devices/'+a.id,{method:'PATCH',cookie,body:{viewingScreenInches:121},status:400});
  await req('/display/devices/'+a.id,{method:'PATCH',cookie,body:{viewingScreenInches:3.5},status:400});
  assert.equal((await req('/dashboard-sync/settings',{headers:a.headers})).data.settings.viewingScreenInches,15.6);
  assert.equal((await req('/dashboard-sync/settings',{headers:a.headers})).data.settings.displayTextScale,120);
  assert.equal((await req('/dashboard-sync/settings',{headers:b.headers})).data.settings.displayTextScale,100);
  await req('/dashboard-profiles/'+profile.id+'/assign',{method:'POST',cookie,body:{deviceIds:[a.id,b.id]}});
  assert.equal((await req('/dashboard-sync/settings',{headers:a.headers})).data.settings.viewingDistance,'room');
  const draft={...message,start:'2026-01-01',repeat:'once',enabled:true,targets:[a.id]};
  await req('/household-dates/messages',{method:'POST',cookie,body:{...draft,targets:[c.id]},status:400});
  const saved=(await req('/household-dates/messages',{method:'POST',cookie,body:draft,status:201})).data;
  const occasion=(await req('/household-dates/occasions',{method:'POST',cookie,body:{...birthday,targets:[a.id]},status:201})).data;
  await req('/household-dates/messages/'+saved.id,{method:'PUT',cookie,body:{...draft,revision:0},status:409});
  await req('/household-dates/messages/'+saved.id+'/show-now',{method:'POST',cookie:other,body:{},status:404});
  await req('/household-dates/messages/'+saved.id+'/show-now',{method:'POST',cookie,body:{}});
  const feed=async d=>(await req('/dashboard-sync/household-dates?zone=UTC',{headers:d.headers})).data;
  assert.equal((await feed(a)).messages[0].title,'Reminder');assert.equal((await feed(b)).messages.length,0);assert.equal((await feed(c)).messages.length,0);
  await req('/household-dates',{headers:a.headers,status:401});await req('/dashboard-sync/household-dates',{status:401});
  assert.deepEqual((await req('/household-dates',{cookie:other})).data,{occasions:[],messages:[]});
  await stop();({req}=await launch());
  tracked=(await deviceList(cookie)).find(d=>d.id===a.id);assert.equal(tracked.dashboardVersion,'4.10.3');assert.equal(tracked.dashboardUpdate,null);
  assert.equal((await req('/household-dates',{cookie})).data.occasions[0].id,occasion.id);
  assert.equal((await req('/dashboard-sync/settings',{headers:a.headers})).data.settings.displayTextScale,120);
  assert.equal((await req('/dashboard-sync/settings',{headers:a.headers})).data.settings.viewingScreenInches,15.6);
  await req('/household-dates/messages/'+saved.id,{method:'DELETE',cookie});
  assert.equal((await feed(a)).messages.length,0);
 }finally{await stop();await rm(dir,{recursive:true,force:true})}
});
