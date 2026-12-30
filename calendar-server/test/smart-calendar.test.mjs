import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import crypto from 'node:crypto';
import net from 'node:net';
import {validateCalendarSelection,selectedCalendars,connectionSelection,trackingCandidates,familyFeed,calendarSnapshot,sameCalendarSnapshot} from '../smart-calendar.mjs';

test('calendar purpose is explicit, validated and retained by older clients',()=>{
 const account={calendars:[{id:'work'},{id:'family'},{id:'new'}],selected:['work','family']};
 assert.deepEqual(selectedCalendars(account).map(c=>c.id),['work','family']);
 Object.assign(account,validateCalendarSelection(account,{selected:['work','family'],familyCalendarIds:['family']}));
 assert.deepEqual(selectedCalendars(account).map(c=>c.id),['work']);
 assert.deepEqual(selectedCalendars(account,'family').map(c=>c.id),['family']);
 Object.assign(account,validateCalendarSelection(account,{selected:['work']}));
 Object.assign(account,validateCalendarSelection(account,{selected:['work','family']}));
 assert.deepEqual(account.familyCalendarIds,['family']);
 assert.throws(()=>validateCalendarSelection(account,{selected:['work'],familyCalendarIds:['unknown']}),/Invalid family/);
 assert.throws(()=>validateCalendarSelection(account,{selected:['__proto__']}),/Invalid calendar/);
 assert.deepEqual(connectionSelection(undefined,account.calendars),{selected:[],familyCalendarIds:[]});
 assert.deepEqual(connectionSelection(account,[{id:'family'},{id:'another'}]),{selected:['family'],familyCalendarIds:['family']});
 const snapshot=calendarSnapshot({google:account});assert.ok(sameCalendarSnapshot(snapshot,{google:account}));
 Object.assign(account,validateCalendarSelection(account,{selected:['work','family'],familyCalendarIds:[]}));
 assert.ok(!sameCalendarSnapshot(snapshot,{google:account}));
 assert.deepEqual(selectedCalendars(account).map(c=>c.id),['work','family']);
});
test('bare tracking numbers, optional carrier, multiple numbers, deduplication and plain message schedule',()=>{
 const ups='1Z999AA10123456784',numeric='123456789012';
 assert.deepEqual(trackingCandidates(ups+'\n'+numeric+'\n'+ups),[{trackingNumber:ups,carrierHint:'UPS'},{trackingNumber:numeric,carrierHint:''}]);
 assert.deepEqual(trackingCandidates('Tracking: 1234567890\nCarrier: DHL'),[{trackingNumber:'1234567890',carrierHint:'DHL'}]);
 assert.deepEqual(trackingCandidates('Call 123456789012 today\n2026-12-18\n1234567890\nhttps://example.test/'+ups),[]);
 const message={title:'Dinner',description:'Dinner at 6',date:'2026-12-18T18:00:00Z',end:'2026-12-18T19:00:00Z',source:'google',calendar:'Home'};
 const pack={title:'',description:ups,date:message.date,source:'google',calendar:'Home'};
 assert.deepEqual(familyFeed([message,pack,pack]),{messages:[message],trackingCandidates:[{trackingNumber:ups,carrierHint:'UPS',source:'google',calendar:'Home'}]});
});

test('family tracking candidates accept a calendar title or description without duplicating household messages',()=>{
 const ups='1Z999AA10123456784',other='1Z123BB10123456789';
 const base={source:'google',calendar:'Family',allDay:true,date:'2026-12-22'};
 const message={...base,title:'Call 123456789012 today',description:'Please remember dinner'};
 const titleOnly={...base,title:ups,description:''};
 const duplicate={...base,title:ups,description:ups};
 const descriptionOnly={...base,title:'Delivery',description:other};
 const labeled={...base,title:'Tracking: 1234567890',description:'Carrier: DHL'};
 const feed=familyFeed([message,titleOnly,duplicate,descriptionOnly,labeled]);
 assert.deepEqual(feed.messages,[message]);
 assert.deepEqual(feed.trackingCandidates,[
  {trackingNumber:ups,carrierHint:'UPS',source:'google',calendar:'Family'},
  {trackingNumber:other,carrierHint:'UPS',source:'google',calendar:'Family'},
  {trackingNumber:'1234567890',carrierHint:'DHL',source:'google',calendar:'Family'}
 ]);
});

const origin='https://dashboard.test',password='long-test-password-123',key=crypto.randomBytes(32),token='a'.repeat(64),deviceId='b'.repeat(24),displayKey='c'.repeat(64);
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const icloud='https://caldav.icloud.com/family/';
function encrypt(data){const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);const encrypted=Buffer.concat([cipher.update(JSON.stringify(data)),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64')}
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function launch(dir){
 const port=await freePort(),mock=join(dir,'mock.mjs');
 await writeFile(mock,`
 import {writeFileSync} from 'node:fs';
 const start=new Date(Date.now()+3600000).toISOString(),end=new Date(Date.now()+7200000).toISOString();
 const compact=s=>s.replace(/[-:]/g,'').replace(/\\.\\d{3}/,'');
 const event=(summary,description)=>({summary,description,start:{dateTime:start},end:{dateTime:end}});
 globalThis.fetch=async (target,options={})=>{
  const url=new URL(String(target));
  if(url.hostname==='oauth2.googleapis.com'||url.hostname==='login.microsoftonline.com'){
   const params=new URLSearchParams(options.body);
   if(!params.get('code_verifier')||params.get('code')==='fail')return Response.json({error:'invalid_grant'},{status:400});
   return Response.json({access_token:'mock-token',refresh_token:'mock-refresh',expires_in:3600});
  }
  if(url.pathname.endsWith('/calendarList'))return Response.json({items:[{id:'work',summary:'Work'},{id:'family',summary:'Family'},{id:'new',summary:'New calendar'}]});
  if(url.pathname==='/v1.0/me/calendars')return Response.json({value:[{id:'outlook-home',name:'Outlook Home'}]});
  if(url.hostname==='www.googleapis.com'&&url.pathname.includes('/calendars/')){
   const id=url.pathname.split('/')[4];
   if(id==='family'){
    writeFileSync(${JSON.stringify(join(dir,'family-fetch'))},'1');await new Promise(r=>setTimeout(r,170));
    return Response.json({items:[event('Family message','<p>PRIVATE Family note</p>'),event('1Z999AA10123456784',undefined),event('Delivery','1Z999AA10123456784')]});
   }
   return Response.json({items:[event('Work meeting','PRIVATE standard description')]});
  }
  if(url.hostname==='graph.microsoft.com')return Response.json({value:[{subject:'Outlook family',start:{dateTime:start.slice(0,-1)},end:{dateTime:end.slice(0,-1)},body:{content:'<b>Outlook message</b>'}}]});
  if(url.hostname==='caldav.icloud.com'){
   const ics=['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:family-event','DTSTART:'+compact(start),'DTEND:'+compact(end),'SUMMARY:iCloud family','DESCRIPTION:Household note','RRULE:FREQ=DAILY;COUNT=2','END:VEVENT','END:VCALENDAR'].join('\\r\\n');
   return new Response('<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:response><d:propstat><d:prop><c:calendar-data><![CDATA['+ics+']]></c:calendar-data></d:prop></d:propstat></d:response></d:multistatus>');
  }
  throw Error('Unexpected provider request '+url);
 };`);
 const child=spawn(process.execPath,['--import',mock,new URL('../server.js',import.meta.url).pathname],{env:{...process.env,PORT:String(port),PUBLIC_URL:origin,CALENDAR_DATA_FILE:join(dir,'store.enc'),CALENDAR_ENCRYPTION_KEY:key.toString('hex'),CALENDAR_ADMIN_PASSWORD:'',GOOGLE_CLIENT_ID:'google-client',GOOGLE_CLIENT_SECRET:'google-secret',MICROSOFT_CLIENT_ID:'microsoft-client',MICROSOFT_CLIENT_SECRET:'microsoft-secret'},stdio:['ignore','pipe','pipe']});
 let logs='';child.stdout.on('data',x=>logs+=x);child.stderr.on('data',x=>logs+=x);
 for(let i=0;i<100&&!logs.includes('Calendar Connect listening');i++){if(child.exitCode!==null)throw Error(logs);await delay(30)}
 assert.match(logs,/Calendar Connect listening/);
 async function req(path,{method='GET',cookie,body,headers={},status=200}={}){
  const r=await fetch('http://127.0.0.1:'+port+path,{method,redirect:'manual',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  const content=await r.text();assert.equal(r.status,status,path+': '+content);
  return {data:r.headers.get('content-type')?.includes('json')?JSON.parse(content):null,cookie:r.headers.get('set-cookie')?.split(';')[0],location:r.headers.get('location')};
 }
 return {req,close:()=>new Promise(r=>{child.once('exit',r);child.kill()})};
}
test('Google/Microsoft connect, explicit purpose, iCloud recurrence, cache race, isolation and restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'dx-smart-calendar-'));let server;
 try{
  const salt='test-salt';
  await writeFile(join(dir,'store.enc'),encrypt({
   settings:{passwordHash:salt+':'+crypto.scryptSync(password,salt,64).toString('hex')},
   accounts:{icloud:{username:'test@example.test',password:'test-password',calendars:[{id:icloud,name:'iCloud Family'}],selected:[icloud],familyCalendarIds:[icloud]}},
   dashboardSync:{config:{name:'Existing dashboard'},revision:1,displayKeyHash:hash(displayKey)},
   displayDevices:{[deviceId]:{id:deviceId,name:'Existing TV',tokenHash:hash(token),controls:{revision:1}}},
   dashboardProfiles:{}
  }));
  server=await launch(dir);let {req}=server;
  let admin=(await req('/login',{method:'POST',body:{username:'asis85',password}})).cookie;
  const invite=(await req('/invites',{method:'POST',cookie:admin,body:{role:'user'},status:201})).data.code;
  const guest=(await req('/register',{method:'POST',body:{username:'guest',password,invite},status:200})).cookie;
  const device={'X-Digitaloxide-Device-Token':token};
  async function connect(provider,code='ok',cookie=admin){
   const authorization=new URL((await req('/'+provider+'/start?returnTo=admin',{cookie,status:302})).location);
   assert.equal(authorization.searchParams.get('code_challenge_method'),'S256');
   assert.ok(authorization.searchParams.get('code_challenge'));
   assert.ok(authorization.searchParams.get('prompt').includes('select_account'));
   const state=authorization.searchParams.get('state');
   await req('/'+provider+'/callback?state='+state+'&code='+code,{cookie:guest,status:400});
   const response=await req('/'+provider+'/callback?state='+state+'&code='+code,{cookie,status:302});
   assert.equal(response.location,origin+'/admin?calendar='+(code==='fail'?'failed':'connected'));
   await req('/'+provider+'/callback?state='+state+'&code='+code,{cookie,status:400});
  }
  await connect('google');
  await connect('microsoft');
  let accounts=(await req('/calendars',{cookie:admin})).data;
  assert.deepEqual(accounts.google.selected,[]);assert.deepEqual(accounts.microsoft.selected,[]);
  assert.deepEqual((await req('/events',{cookie:admin})).data.events,[]);
  const select=(provider,body,status=200)=>req('/calendars/'+provider+'/selection',{method:'POST',cookie:admin,body,status});
  await select('google',{selected:['work','family'],familyCalendarIds:['family']});
  await select('microsoft',{selected:['outlook-home'],familyCalendarIds:['outlook-home']});
  await select('google',{selected:['work','family'],familyCalendarIds:['missing']},400);
  const standard=(await req('/events',{cookie:admin})).data;
  assert.deepEqual(standard.events.map(e=>e.title),['Work meeting']);
  assert.ok(!JSON.stringify(standard).includes('PRIVATE'));
  assert.deepEqual((await req('/dashboard-sync/calendar',{headers:device,cookie:guest})).data.events.map(e=>e.title),['Work meeting']);
  const month=new Date().toISOString().slice(0,7),gridPath='/dashboard-sync/calendar-grid?month='+month;
  await req(gridPath,{status:401});
  await req('/dashboard-sync/calendar-grid?month=bad',{cookie:admin,status:400});
  await req('/dashboard-sync/calendar-grid?month=1900-01',{cookie:admin,status:400});
  const grid=(await req(gridPath,{headers:device,cookie:guest})).data;
  assert.equal(grid.month,month);assert.deepEqual(grid.events.map(e=>e.title),['Work meeting']);
  assert.ok(grid.events[0].end);assert.ok(!JSON.stringify(grid).includes('PRIVATE'));
  assert.deepEqual((await req(gridPath,{cookie:guest})).data.events,[]);
  assert.deepEqual((await req(gridPath,{cookie:admin})).data.events,grid.events);
  // A cached month is invalidated on calendar purpose changes, too.
  await select('google',{selected:['work','family'],familyCalendarIds:['work','family']});
  assert.deepEqual((await req(gridPath,{headers:device})).data.events,[]);
  await select('google',{selected:['work','family'],familyCalendarIds:['family']});
  const family=(await req('/family-calendar',{cookie:admin})).data;
  assert.deepEqual(new Set(family.messages.map(e=>e.title)),new Set(['Family message','Outlook family','iCloud family']));
  assert.equal(family.messages.filter(e=>e.title==='iCloud family').length,2);
  assert.equal(family.messages.find(e=>e.title==='Outlook family').description,'Outlook message');
  assert.ok(family.messages.every(e=>e.end));
  assert.deepEqual(family.trackingCandidates.map(x=>x.trackingNumber),['1Z999AA10123456784']);
  assert.deepEqual((await req('/dashboard-sync/family-calendar',{headers:device,cookie:guest})).data.trackingCandidates,family.trackingCandidates);
  assert.deepEqual((await req('/family-calendar',{cookie:guest})).data.messages,[]);
  assert.deepEqual((await req('/events',{cookie:guest})).data.events,[]);
  await req('/family-calendar',{headers:device,status:401});
  await req('/dashboard-sync/family-calendar',{status:401});
  const familySettings={name:'Existing dashboard',tvBrowserSlots:[
   {id:0,widgets:['Clock','Household Messages','Package Tracking'],seconds:30},
   {id:1,widgets:['Weather'],seconds:0},{id:2,widgets:['Calendar'],seconds:0},{id:3,widgets:['Photos'],seconds:0}
  ],familyMessagesSkipEmpty:false,packageTrackingSkipEmpty:true,cardHeaderMode:'custom',widgetHeaders:{'Household Messages':'hidden','Package Tracking':'icon'}};
  await req('/dashboard-sync/settings',{method:'PUT',cookie:admin,body:{revision:1,settings:{...familySettings,packageTrackingSkipEmpty:'false'}},status:400});
  const updated=(await req('/dashboard-sync/settings',{method:'PUT',cookie:admin,body:{revision:1,settings:familySettings}})).data;
  assert.equal(updated.settings.familyMessagesSkipEmpty,false);
  assert.equal(updated.settings.packageTrackingSkipEmpty,true);
  const effective=(await req('/dashboard-sync/settings',{headers:device})).data.settings;
  assert.deepEqual(effective.tvBrowserSlots,familySettings.tvBrowserSlots);
  assert.deepEqual(effective.widgetHeaders,familySettings.widgetHeaders);
  assert.equal(effective.familyMessagesSkipEmpty,false);

  // Older selection calls cannot silently reclassify a family calendar.
  await select('google',{selected:['work']});await select('google',{selected:['work','family']});
  assert.deepEqual((await req('/calendars',{cookie:admin})).data.google.familyCalendarIds,['family']);
  await connect('google');accounts=(await req('/calendars',{cookie:admin})).data;
  assert.deepEqual(accounts.google.selected,['work','family']);assert.deepEqual(accounts.google.familyCalendarIds,['family']);
  await req('/calendars/google/discover',{method:'POST',cookie:admin,body:{}});
  assert.deepEqual((await req('/calendars',{cookie:admin})).data.google.familyCalendarIds,['family']);
  await connect('google','fail');assert.deepEqual((await req('/calendars',{cookie:admin})).data.google.selected,['work','family']);
  // In-flight ordinary refresh must drop results after changing purpose.
  await select('google',{selected:['work','family'],familyCalendarIds:[]});
  await rm(join(dir,'family-fetch'),{force:true});
  const inflight=req('/events?refresh=1',{cookie:admin});
  for(let i=0;i<100;i++){try{await readFile(join(dir,'family-fetch'));break}catch{await delay(5)}}
  await select('google',{selected:['work','family'],familyCalendarIds:['family']});
  const stale=(await inflight).data;assert.equal(stale.stale,true);assert.deepEqual(stale.events,[]);
  assert.deepEqual((await req('/dashboard-sync/calendar',{headers:device})).data.events.map(e=>e.title),['Work meeting']);
  await server.close();server=await launch(dir);({req}=server);
  admin=(await req('/login',{method:'POST',body:{username:'asis85',password}})).cookie;
  assert.deepEqual((await req('/calendars',{cookie:admin})).data.google.familyCalendarIds,['family']);
  assert.deepEqual((await req('/dashboard-sync/calendar',{headers:device})).data.events.map(e=>e.title),['Work meeting']);
  const persisted=(await req('/dashboard-sync/settings',{headers:device})).data.settings;
  assert.equal(persisted.name,'Existing dashboard');assert.equal(persisted.familyMessagesSkipEmpty,false);assert.equal(persisted.packageTrackingSkipEmpty,true);assert.deepEqual(persisted.tvBrowserSlots,familySettings.tvBrowserSlots);
  await req('/disconnect/google',{method:'POST',cookie:admin,body:{}});
  assert.deepEqual((await req('/events',{cookie:admin})).data.events,[]);
  assert.deepEqual((await req('/family-calendar',{cookie:admin})).data.trackingCandidates,[]);
 }finally{if(server)await server.close();await rm(dir,{recursive:true,force:true})}
});
