import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import crypto from 'node:crypto';
import net from 'node:net';

const origin='https://dashboard.test';
const password='long-test-password-123';
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const encryptionKey=crypto.randomBytes(32);
const token='a'.repeat(64),displayKey='b'.repeat(64),deviceId='c'.repeat(24),profileId='d'.repeat(24);
function encrypt(data){
 const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',encryptionKey,iv);
 const encrypted=Buffer.concat([cipher.update(JSON.stringify(data)),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64');
}
function decrypt(raw){
 const b=Buffer.from(raw,'base64'),d=crypto.createDecipheriv('aes-256-gcm',encryptionKey,b.subarray(0,12));d.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]));
}
async function freePort(){
 const s=net.createServer();await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));const port=s.address().port;await new Promise(resolve=>s.close(resolve));return port;
}
async function launch(dir,env={}){
 const port=await freePort();
 const mock=join(dir,'mock.mjs');
 await writeFile(mock,`globalThis.fetch=async (url,options)=>{
  if(String(url).startsWith('https://news.google.com/rss')){
   const q=new URL(url).searchParams.get('q')||'Top stories';
   return new Response('<rss><channel><item><title>'+q.replace(/&/g,'&amp;')+' - Test Publisher</title><link>https://news.google.com/rss/articles/test</link><pubDate>'+new Date().toUTCString()+'</pubDate><source>Test Publisher</source></item></channel></rss>');
  }
  if(String(url).startsWith('https://www.googleapis.com/calendar/v3/calendars/')){
   await new Promise(r=>setTimeout(r,30));
   return Response.json({items:[{summary:'Private legacy event',start:{dateTime:new Date().toISOString()}}]});
  }
  if(String(url).startsWith('https://query1.finance.yahoo.com/v8/finance/chart/')){
   return Response.json({chart:{result:[{meta:{regularMarketPrice:103,fiftyTwoWeekHigh:150,fiftyTwoWeekLow:70,chartPreviousClose:90,currency:'USD',exchangeTimezoneName:'America/New_York',marketState:'CLOSED',regularMarketTime:1765918800},timestamp:[1765809000,1765812600,1765895400,1765899000],indicators:{quote:[{open:[95,99,101,102],close:[99,100,102,103],high:[100,101,103,104],low:[94,98,100,101]}]}}]}});
  }
  if(String(url).includes('/football/nfl/summary?event=')||String(url).includes('/leagues/nfl/events/')){
   const address=new URL(url);
   const id=address.searchParams.get('event')||address.pathname.split('/').at(-2);
   const competitors=[{homeAway:'away',team:{id:'26',abbreviation:'SEA'}},{homeAway:'home',team:{id:'21',abbreviation:'PHI'}}];
   const core={
    '5001':{downDistanceText:'1st & 10 at SEA 39',possession:26},
    '5002':{downDistanceText:'1st & 10 at SEA 39',possession:{$ref:'https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/teams/21?lang=en'}},
    '5003':{downDistanceText:'2nd &amp; 5 at PHI 32',possession:{abbreviation:'SEA'}},
    '5004':{downDistanceText:'2nd & 5 at SEA 38'},
    '5005':{downDistanceText:'1st & 10 at SEA 39'},
    '5006':{downDistanceText:'3rd & Goal at PHI 4',possession:{team:{id:'26'}}},
    '5007':{downDistanceText:'1st & 10 at SEA 39',possession:'999'},
    '5008':{downDistanceText:'2nd & 10 at PHI 5',possession:'SEA'},
    '5009':{downDistanceText:'2nd & 0 at SEA 45',possession:'SEA'},
    '5010':{downDistanceText:'1st & 10 at midfield'},
    '5011':{downDistanceText:'2nd & 5 at SEA 38',possessionTeamId:'21'}
   }[id];
   if(!core)throw Error('Unknown NFL fixture '+id);
   if(address.hostname==='sports.core.api.espn.com')return Response.json(core);
   const drive=id==='5004'?{team:{id:'26'},plays:[]}:id==='5005'?{team:{id:'26'},result:'PUNT',isComplete:true}:id==='5007'?{team:{id:'26'}}:id==='5002'?{team:{id:'26'}}:{};
   const situation=id==='5010'?{...core,possession:'21'}:{};
   return Response.json({header:{competitions:[{competitors,situation,status:{type:{state:'in'},period:2,displayClock:'4:45'}}]},drives:{current:drive}});
  }
  throw Error('Unexpected external request: '+url);
 };`);
 const child=spawn(process.execPath,['--import',mock,new URL('../server.js',import.meta.url).pathname],{env:{...process.env,PORT:String(port),PUBLIC_URL:origin,CALENDAR_DATA_FILE:join(dir,'store.enc'),CALENDAR_ENCRYPTION_KEY:encryptionKey.toString('hex'),CALENDAR_ADMIN_PASSWORD:'',CALENDAR_ADMIN_USERNAME:'asis85',...env},stdio:['ignore','pipe','pipe']});
 let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
 for(let i=0;i<100;i++){
  if(logs.includes('Calendar Connect listening'))break;
  if(child.exitCode!==null)throw Error(logs);
  await new Promise(r=>setTimeout(r,30));
 }
 assert.match(logs,/Calendar Connect listening/);
 async function req(route,{method='GET',cookie,body,rawBody,headers={},status=200,withOrigin=true}={}){
  const r=await fetch('http://127.0.0.1:'+port+route,{method,headers:{...(withOrigin?{Origin:origin}:{}),'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...headers},...(rawBody!==undefined?{body:rawBody}:body!==undefined?{body:JSON.stringify(body)}:{})});
  const data=await r.json();
  assert.equal(r.status,status,route+': '+JSON.stringify(data));
  return {data,cookie:r.headers.get('set-cookie')?.split(';')[0],rawCookie:r.headers.get('set-cookie')};
 }
 return {req,logs,close:()=>new Promise(resolve=>{child.once('exit',resolve);child.kill()})};
}
test('legacy migration, invite registration, scoped APIs, existing TV credentials, and restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'dx-multiuser-'));
 let server;
 try{
  const salt='test-salt';
  await writeFile(join(dir,'store.enc'),encrypt({
   settings:{passwordHash:salt+':'+crypto.scryptSync(password,salt,64).toString('hex'),google:{id:'legacy-client',secret:'legacy-secret'}},
   accounts:{google:{token:{access_token:'private-token',expires_at:Date.now()+3600000},calendars:[{id:'legacy',name:'Private calendar'}],selected:['legacy']}},
   dashboardSync:{config:{name:'Andrew',theme:'dark',plexMode:'takeover',widgets:['Clock','Calendar'],events:[{title:'Private imported event'}]},revision:4,updatedAt:1,displayKeyHash:digest(displayKey)},
   displayDevices:{[deviceId]:{id:deviceId,name:'Living Room TV',tokenHash:digest(token),createdAt:1,controls:{revision:1,layoutMode:'tv'},profileId}},
   dashboardProfiles:{[profileId]:{id:profileId,name:'Living room',settings:{name:'Andrew TV',theme:'dark',plexMode:'card',bottomStripWidgets:['news'],newsCategories:['custom'],newsKeywords:'Andrew cruise'},appearance:{backgroundColor:'#07111F',textColor:'#EDF6FF'},revision:1,updatedAt:1}},
   ecoflow:{accessKey:'private-key',secretKey:'private-secret',devices:[],fields:{}}
  }));
  server=await launch(dir);let {req}=server;
  const initial=(await req('/status')).data;assert.equal(initial.authenticated,false);assert.equal(initial.registration,'invite-only');
  const quote=(await req('/public/stocks?symbols=TEST')).data.quotes[0];
  assert.equal(quote.yearHigh,150);assert.equal(quote.yearLow,70);
  assert.equal(quote.previous,100);assert.equal(quote.openPrice,101);assert.equal(quote.dayHigh,104);assert.equal(quote.dayLow,100);assert.deepEqual(quote.chart,[102,103]);
  await req('/login',{method:'POST',body:{password},status:401});
  const login=await req('/login',{method:'POST',body:{username:'asis85',password}});
  const admin=login.cookie;assert.match(login.rawCookie,/HttpOnly/i);assert.match(login.rawCookie,/Secure/i);
  assert.equal(login.data.user.role,'system-admin');

  assert.equal((await req('/dashboard-sync/settings',{cookie:admin})).data.settings.name,'Andrew');
  assert.equal((await req('/provider-config',{cookie:admin})).data.google.id,'legacy-client');
  assert.equal((await req('/calendars',{cookie:admin})).data.google.calendars[0].name,'Private calendar');
  assert.equal((await req('/energy/ecoflow/status',{cookie:admin})).data.connected,true);
  const tvHeaders={'X-Digitaloxide-Device-Token':token};
  assert.equal((await req('/dashboard-sync/settings',{headers:tvHeaders})).data.settings.name,'Andrew TV');
  assert.equal((await req('/dashboard-sync/settings',{headers:{'X-Digitaloxide-Display-Key':displayKey}})).data.settings.name,'Andrew');
  await req('/display/heartbeat',{method:'POST',headers:tvHeaders,body:{width:1920,height:1080},withOrigin:false});
  await req('/register',{method:'POST',body:{username:'guest',password},status:401});
  const {data:invite}=await req('/invites',{method:'POST',cookie:admin,body:{role:'user'},status:201});
  const {cookie:user,data:registered}=await req('/register',{method:'POST',body:{username:'guest',password,invite:invite.code}});
  await req('/register',{method:'POST',body:{username:'other',password,invite:invite.code},status:401});
  // Only a compatible paired Home OS display can use its own revisioned schedule.
  const schedule={enabled:true,wake:'06:00',sleep:'21:00',zone:'America/Los_Angeles'};
  const scheduleRoute='/display/devices/'+deviceId+'/screen-schedule';
  await req(scheduleRoute,{method:'PUT',cookie:admin,body:{revision:0,schedule},status:409});
  const linked=(await req('/display/heartbeat',{method:'POST',headers:tvHeaders,body:{client:'home-os',supportsScreenSchedule:true}})).data.screenSchedule;
  assert.equal(linked.revision,0);assert.equal(linked.schedule.enabled,false);
  const adminSchedule=(await req(scheduleRoute,{method:'PUT',cookie:admin,body:{revision:0,schedule}})).data.screenSchedule;
  assert.equal(adminSchedule.revision,1);assert.deepEqual(adminSchedule.schedule,schedule);
  await req(scheduleRoute,{method:'PUT',cookie:user,body:{revision:1,schedule},status:404});
  await req('/display/screen-schedule',{method:'PUT',cookie:user,body:{revision:1,schedule},status:401});
  await req('/display/screen-schedule',{method:'PUT',headers:tvHeaders,withOrigin:false,body:{revision:1,schedule},status:403});
  await req('/display/screen-schedule',{method:'PUT',headers:tvHeaders,body:{revision:0,schedule},status:409});
  await req('/display/screen-schedule',{method:'PUT',headers:tvHeaders,body:{revision:1,schedule:{...schedule,sleep:'06:00'}},status:400});
  const localSchedule={...schedule,sleep:'22:00'};
  const local=(await req('/display/screen-schedule',{method:'PUT',cookie:user,headers:tvHeaders,body:{revision:1,schedule:localSchedule}})).data.screenSchedule;
  assert.equal(local.revision,2);assert.deepEqual(local.schedule,localSchedule);
  const adminDevices=(await req('/display/devices',{cookie:admin})).data.devices;
  assert.deepEqual(adminDevices.find(d=>d.id===deviceId).screenSchedule.schedule,localSchedule);
  assert.equal((await req('/display/devices',{cookie:user})).data.devices.length,0);
  const heartbeatSchedule=(await req('/display/heartbeat',{method:'POST',headers:tvHeaders,body:{client:'home-os'}})).data.screenSchedule;
  assert.equal(heartbeatSchedule.revision,2);assert.deepEqual(heartbeatSchedule.schedule,localSchedule);

  assert.equal(registered.user.role,'user');
  // Shared time zone is tenant-scoped and independent of dashboard revisions.
  const initialZone=(await req('/account/time-zone',{cookie:admin})).data;
  assert.equal(initialZone.timeZone,'local');assert.ok(initialZone.timeZones.includes('America/Los_Angeles'));
  assert.equal((await req('/dashboard-sync/status',{headers:tvHeaders})).data.effectiveTimeZone,'local');
  await req('/account/time-zone',{method:'PUT',cookie:admin,body:{timeZone:'Mars/Olympus'},status:400});
  await req('/account/time-zone',{method:'PUT',cookie:admin,body:{timeZone:'America/Los_Angeles'},withOrigin:false,status:403});
  await req('/account/time-zone',{method:'PUT',headers:tvHeaders,body:{timeZone:'UTC'},status:401});
  const prevTimeStatus=(await req('/dashboard-sync/status',{headers:tvHeaders})).data;
  await req('/account/time-zone',{method:'PUT',cookie:admin,body:{timeZone:'America/Los_Angeles'}});
  await req('/account/time-zone',{method:'PUT',cookie:user,body:{timeZone:'America/New_York'}});
  const pacific=(await req('/dashboard-sync/status',{headers:tvHeaders,cookie:user})).data;
  assert.equal(pacific.effectiveTimeZone,'America/Los_Angeles');assert.equal(pacific.syncTag,prevTimeStatus.syncTag);
  assert.ok(Math.abs(pacific.serverTime-Date.now())<5000);
  assert.equal((await req('/dashboard-sync/settings',{cookie:user})).data.effectiveTimeZone,'America/New_York');
  assert.equal((await req('/dashboard-sync/status')).data.effectiveTimeZone,'local');
  const temp=(await req('/dashboard-profiles',{method:'POST',cookie:admin,body:{name:'Eastern display',settings:{timeZone:'America/New_York'}},status:201})).data.profile;
  assert.equal(temp.effectiveTimeZone,'America/New_York');
  await req('/dashboard-profiles/'+temp.id+'/assign',{method:'POST',cookie:admin,body:{deviceIds:[deviceId]}});
  assert.equal((await req('/dashboard-sync/status',{headers:tvHeaders})).data.effectiveTimeZone,'America/New_York');
  const deviceRoute='/display/devices/'+deviceId;
  await req(deviceRoute,{method:'PATCH',cookie:user,body:{displayTimeZone:'UTC'},status:404});
  await req(deviceRoute,{method:'PATCH',cookie:admin,body:{displayTimeZone:'Mars/Olympus'},status:400});
  const changed=(await req(deviceRoute,{method:'PATCH',cookie:admin,body:{displayTimeZone:'UTC'}})).data.device;
  assert.equal(changed.assignedTimeZone,'America/New_York');
  assert.equal(changed.effectiveTimeZone,'UTC');
  assert.equal(changed.screenSchedule.effectiveZone,'UTC');
  assert.equal(changed.screenSchedule.schedule.zone,'America/Los_Angeles');
  assert.equal(changed.photoFrame.effectiveZone,'UTC');
  assert.equal((await req('/dashboard-sync/status',{headers:tvHeaders})).data.displayTimeZone,'UTC');
  assert.equal((await req('/dashboard-sync/settings',{headers:tvHeaders})).data.effectiveTimeZone,'UTC');
  assert.equal((await req('/display/heartbeat',{method:'POST',headers:tvHeaders,body:{client:'home-os'}})).data.screenSchedule.effectiveZone,'UTC');
  await req(deviceRoute,{method:'PATCH',cookie:admin,body:{displayTimeZone:'inherit'}});
  assert.equal((await req('/dashboard-sync/status',{headers:tvHeaders})).data.effectiveTimeZone,'America/New_York');
  await req('/dashboard-profiles/'+profileId+'/assign',{method:'POST',cookie:admin,body:{deviceIds:[deviceId]}});
  await req('/dashboard-profiles/'+temp.id,{method:'DELETE',cookie:admin});
  assert.equal((await req('/dashboard-sync/status',{headers:tvHeaders})).data.effectiveTimeZone,'America/Los_Angeles');
  await req('/dashboard-profiles/draft-preview',{method:'POST',cookie:admin,body:{settings:{timeZone:'Mars/Olympus'}},status:400});
  const timeDraft=(await req('/dashboard-profiles/draft-preview',{method:'POST',cookie:admin,body:{settings:{timeZone:'UTC'}},status:201})).data;
  assert.equal((await req('/dashboard-profiles/draft-preview/'+timeDraft.previewId,{cookie:admin})).data.effectiveTimeZone,'UTC');

  assert.deepEqual((await req('/dashboard-sync/profile-selection',{headers:tvHeaders})).data,{enabled:false,current:profileId,profiles:[]});
  await req('/dashboard-sync/profile-selection',{method:'POST',headers:tvHeaders,body:{profileId:'master'},status:403});
  await req('/dashboard-sync/profile-selection',{cookie:admin,status:401});
  await req('/display/devices/'+deviceId,{method:'PATCH',cookie:admin,body:{allowLocalProfileSwitch:true,localProfileIds:['master',profileId]}});
  const allowed=(await req('/dashboard-sync/profile-selection',{cookie:user,headers:tvHeaders})).data;
  assert.deepEqual(allowed.profiles.map(p=>p.id),['master',profileId]);
  await req('/dashboard-sync/profile-selection',{method:'POST',headers:tvHeaders,body:{profileId:'not-allowed'},status:403});
  await req('/dashboard-sync/profile-selection',{method:'POST',cookie:user,headers:tvHeaders,body:{profileId:'master'}});
  assert.equal((await req('/dashboard-sync/settings',{headers:tvHeaders})).data.settings.name,'Andrew');
  await req('/dashboard-sync/profile-selection',{method:'POST',headers:tvHeaders,body:{profileId},withOrigin:false,status:403});
  await req('/dashboard-sync/profile-selection',{method:'POST',headers:tvHeaders,body:{profileId}});
  assert.equal((await req('/dashboard-sync/settings',{headers:tvHeaders})).data.settings.name,'Andrew TV');
  await req('/display/devices/'+deviceId,{method:'PATCH',cookie:admin,body:{allowLocalProfileSwitch:false}});
  // News resolves the paired TV's profile, not the active browser login or an arbitrary query parameter.
  await req('/dashboard-sync/news',{status:401});
  const tvNews=(await req('/dashboard-sync/news?newsKeywords=override',{cookie:user,headers:tvHeaders})).data;
  assert.equal(tvNews.articles[0].title,'Andrew cruise');assert.equal(tvNews.articles[0].category,'custom');
  assert.deepEqual((await req('/dashboard-sync/news',{cookie:user})).data.articles,[]);
  await req('/dashboard-profiles/'+profileId+'/news',{cookie:user,status:404});
  assert.equal((await req('/dashboard-profiles/'+profileId+'/news',{cookie:admin})).data.articles[0].title,'Andrew cruise');
  const newsDraft=(await req('/dashboard-profiles/draft-preview',{method:'POST',cookie:user,body:{settings:{bottomStripWidgets:['news'],newsCategories:['local'],newsLocation:'Guest city',newsStyle:'list',newsRotateSeconds:30,newsRefreshMinutes:5,newsMaxAgeHours:12,newsShowSource:true,newsShowTime:false}},status:201})).data;
  assert.equal((await req('/dashboard-profiles/draft-preview/'+newsDraft.previewId+'/news',{cookie:user})).data.articles[0].title,'Guest city local news');
  await req('/dashboard-profiles/draft-preview/'+newsDraft.previewId+'/news',{cookie:admin,status:404});
  await req('/dashboard-profiles/draft-preview',{method:'POST',cookie:user,body:{settings:{newsCategories:['invalid']}},status:400});
  await req('/dashboard-sync/news?deviceId='+deviceId,{cookie:user,status:404});
  await req('/dashboard-sync/news?deviceId='+deviceId,{headers:tvHeaders,status:403});

  await req('/dashboard-profiles/draft-preview',{method:'POST',cookie:admin,body:{settings:{nflTeams:['SEA','SEA']}},status:400});
  await req('/dashboard-profiles/draft-preview',{method:'POST',cookie:admin,body:{settings:{mlbTeams:['BAD']}},status:400});
  await req('/dashboard-profiles/draft-preview',{method:'POST',cookie:admin,body:{settings:{nflTeams:['SEA','KC'],mlbTeams:['SEA','ATL'],sportsDisplayMode:'scoreboard'}},status:201});

  // The URL is independently revocable and playback stays in the owner's tenant.
  await req('/dashboard-sync/plex',{status:401});
  const hook=(await req('/integrations/plex/rotate',{cookie:admin,method:'POST'})).data.url;
  const hookPath=new URL(hook).pathname.replace('/api/calendar','');
  assert.equal((await req('/integrations/plex',{cookie:admin})).data.configured,true);
  assert.equal((await req('/integrations/plex',{cookie:user})).data.configured,false);
  const event={event:'media.play',Account:{id:12,title:'Andrew'},Player:{uuid:'player',title:'Living room'},Server:{uuid:'server'},Metadata:{ratingKey:'123',type:'movie',title:'Movie night',duration:600000,viewOffset:120000}};
  async function send(eventName,path=hookPath,status=200){
   const form=new FormData();form.set('payload',JSON.stringify({...event,event:eventName}));
   const request=new Request('https://example.test',{method:'POST',body:form});
   return req(path,{method:'POST',withOrigin:false,rawBody:Buffer.from(await request.arrayBuffer()),headers:{'Content-Type':request.headers.get('content-type')},status});
  }
  await send('media.play','/webhooks/plex/'+'0'.repeat(64),404);
  await send('media.play');
  assert.equal((await req('/dashboard-sync/plex',{cookie:admin})).data.playback.title,'Movie night');
  assert.equal((await req('/dashboard-sync/plex',{cookie:admin})).data.playback.progress.duration,600000);
  assert.equal((await req('/dashboard-sync/plex',{cookie:user})).data.playback,null);
  assert.equal((await req('/dashboard-sync/plex',{cookie:user,headers:tvHeaders})).data.playback.title,'Movie night');
  const plexDraft=(await req('/dashboard-profiles/draft-preview',{method:'POST',cookie:admin,body:{settings:{plexMode:'full'}},status:201})).data;
  assert.equal((await req('/dashboard-profiles/draft-preview/'+plexDraft.previewId+'/plex',{cookie:admin})).data.playback.title,'Movie night');
  await req('/dashboard-profiles/draft-preview/'+plexDraft.previewId+'/plex',{cookie:user,status:404});
  await send('media.pause');
  assert.equal((await req('/dashboard-sync/plex',{cookie:admin})).data.playback.status,'paused');
  await send('media.resume');
  assert.equal((await req('/dashboard-sync/plex',{cookie:admin})).data.playback.status,'playing');
  await send('media.stop');
  assert.equal((await req('/dashboard-sync/plex',{cookie:admin})).data.playback,null);
  await req('/integrations/plex',{method:'DELETE',cookie:admin});
  await send('media.play',hookPath,404);
  const restartHook=(await req('/integrations/plex/rotate',{cookie:admin,method:'POST'})).data.url;
  const restartHookPath=new URL(restartHook).pathname.replace('/api/calendar','');
  await req('/integrations/plex/source',{method:'PUT',cookie:admin,body:{origin:'http://127.0.0.1',token:'secret123'},status:400});
  await req('/integrations/plex/source',{method:'PUT',body:{tmdbToken:'secret-token-1234567890'},status:401});
  await req('/integrations/plex/source',{method:'PUT',cookie:user,body:{tmdbToken:'secret-token-1234567890'}});
  const sourceStatus=(await req('/integrations/plex',{cookie:user})).data.source;
  assert.equal(sourceStatus.tmdbConfigured,true);assert.equal(sourceStatus.tmdbToken,undefined);
  assert.equal((await req('/integrations/plex',{cookie:admin})).data.source.tmdbConfigured,false);


  assert.equal((await req('/dashboard-sync/settings',{cookie:user})).data.initialized,false);
  assert.deepEqual((await req('/display/devices',{cookie:user})).data.devices,[]);
  assert.deepEqual((await req('/dashboard-profiles',{cookie:user})).data.profiles,[]);
  assert.deepEqual((await req('/calendars',{cookie:user})).data,{});
  assert.equal((await req('/energy/ecoflow/status',{cookie:user})).data.connected,false);
  await req('/users',{cookie:user,status:403});
  await req('/invites',{method:'POST',cookie:user,body:{},status:403});
  await req('/provider-config/google',{method:'POST',cookie:user,body:{id:'other',secret:'other'},status:403});
  await req('/display/devices/'+deviceId,{method:'PATCH',cookie:user,body:{name:'Hijack'},status:404});
  await req('/dashboard-profiles/'+profileId,{method:'DELETE',cookie:user,status:404});
  await req('/dashboard-sync/settings?deviceId='+deviceId,{cookie:user,status:404});
  await req('/dashboard-sync/settings?deviceId='+deviceId,{headers:tvHeaders,status:403});
  await req('/dashboard-sync/settings',{method:'PUT',headers:tvHeaders,body:{revision:4,settings:{}},status:401});
  await req('/dashboard-sync/settings',{method:'PUT',cookie:user,headers:{'X-Digitaloxide-Account':'admin'},body:{revision:0,settings:{}},status:409});
  await req('/dashboard-sync/settings',{method:'PUT',cookie:user,body:{revision:0,settings:{bottomStripHeight:99}},status:400});
  const save=await req('/dashboard-sync/settings',{method:'PUT',cookie:user,body:{revision:0,settings:{name:'Guest',theme:'light',bottomStripHeight:18,widgets:['Clock'],tvSlots:[{id:0,widgets:['Weather'],seconds:30},{id:1,widgets:[],seconds:0},{id:2,widgets:[],seconds:0},{id:3,widgets:[],seconds:0}],tvBrowserSlots:[{id:0,widgets:["Today's Weather",'7-Day Forecast'],seconds:30},{id:1,widgets:[],seconds:0},{id:2,widgets:[],seconds:0},{id:3,widgets:[],seconds:0}],stockTickerStyle:'detailed',stockTickerMovement:'scroll',stockTickerSpeed:'fast',stockTickerCharts:false,stockTickerOpen:true,stockTickerRange:true,stockTickerNames:true,stockTickerLayout:'balanced',stockTickerSymbol:false,stockTickerPrice:true,stockTickerDollarChange:false,stockTickerPercentChange:true,stockTickerPrevious:true,stockTickerYearRange:true,stockTickerMarket:false,stockTickerUpdated:true,viewingDistance:'room',viewingDistanceFeet:7,viewingScreenInches:14,stockLogos:false,stockLogoSize:125,appearanceTheme:'ocean',cardOpacity:35,browserLayoutMode:'information',browserLayoutSplit:60,browserLayoutSlots:{information:Array.from({length:6},(_,id)=>({id,widgets:id===5?['MyVoyageBoard']:[],seconds:0}))},cardAppearance:{'4':{opacity:0,textColor:'#f4d78a',fontScale:150},'5':{opacity:10},'6':{opacity:20}},cardHeaderMode:'custom',widgetHeaders:{Clock:'hidden',Photos:'icon',Stocks:'title'}}}});
  assert.deepEqual(save.data.settings.tvBrowserSlots[0].widgets,["Today's Weather",'7-Day Forecast']);assert.deepEqual(save.data.settings.tvSlots[0].widgets,['Weather']);
  assert.equal(save.data.settings.bottomStripHeight,18);assert.equal(save.data.settings.viewingDistance,'room');assert.equal(save.data.settings.viewingScreenInches,14);assert.equal(save.data.settings.stockLogos,false);assert.equal(save.data.settings.stockLogoSize,125);assert.equal(save.data.settings.cardAppearance['4'].fontScale,150);
  assert.equal(save.data.settings.appearanceTheme,'ocean');assert.equal(save.data.settings.cardOpacity,35);assert.equal(save.data.settings.cardAppearance['4'].opacity,0);assert.equal(save.data.settings.cardHeaderMode,'custom');assert.deepEqual(save.data.settings.widgetHeaders,{Clock:'hidden',Photos:'icon',Stocks:'title'});
  for(const settings of [{browserLayoutMode:'invalid'},{browserLayoutSplit:99},{browserLayoutSlots:{information:[]}},{browserLayoutSlots:{dual:[{id:0,widgets:['Unknown'],seconds:0},{id:1,widgets:[],seconds:0}]}},{viewingDistance:'invalid'},{viewingDistanceFeet:0},{viewingScreenInches:3},{stockLogos:'yes'},{stockLogoSize:200},{cardAppearance:{'4':{fontScale:200}}},{cardHeaderMode:'title'},{widgetHeaders:null},{widgetHeaders:[]},{widgetHeaders:{Clock:'invalid'}},{widgetHeaders:{Unknown:'hidden'}},{appearanceTheme:'invalid'},{cardOpacity:101},{cardAppearance:{'7':{opacity:10}}},{cardAppearance:{'1':{backgroundColor:'url(evil)'}}},{cardAppearance:{'0':{opacity:-1}}}])await req('/dashboard-sync/settings',{method:'PUT',cookie:user,body:{revision:1,settings},status:400});
  assert.equal(save.data.settings.stockTickerLayout,'balanced');assert.equal(save.data.settings.stockTickerSymbol,false);assert.equal(save.data.settings.stockTickerDollarChange,false);assert.equal(save.data.settings.stockTickerYearRange,true);assert.equal(save.data.settings.stockTickerMarket,false);
  for(const settings of [{stockTickerLayout:'classic'},{stockTickerYearRange:'yes'},{stockTickerPrice:1},{stockTickerPrevious:null}])await req('/dashboard-sync/settings',{method:'PUT',cookie:user,body:{revision:1,settings},status:400});
  assert.equal(save.data.settings.theme,'light');assert.equal(save.data.settings.stockTickerSpeed,'fast');assert.equal(save.data.settings.stockTickerCharts,false);
  await req('/dashboard-sync/settings',{method:'PUT',cookie:user,body:{revision:1,settings:{stockTickerSpeed:'nonsense'}},status:400});
  assert.equal((await req('/dashboard-sync/settings',{cookie:admin})).data.settings.name,'Andrew');
  // A wall display's token keeps it in its original tenant despite another user's cookie.
  assert.equal((await req('/dashboard-sync/settings',{headers:tvHeaders,cookie:user})).data.settings.name,'Andrew TV');
  const [legacyEvents,guestEvents]=await Promise.all([req('/events',{cookie:admin}),req('/events',{cookie:user})]);
  assert.equal(legacyEvents.data.events[0].title,'Private legacy event');assert.deepEqual(guestEvents.data.events,[]);
  assert.deepEqual((await req('/dashboard-sync/calendar',{cookie:user})).data.events,[]);
  const draft=(await req('/dashboard-profiles/draft-preview',{method:'POST',cookie:admin,body:{name:'Private draft',settings:{name:'Andrew'}},status:201})).data;
  await req('/dashboard-profiles/draft-preview/'+draft.previewId,{cookie:user,status:404});
  const pair=(await req('/display/pair/start',{method:'POST',body:{},status:201})).data;
  const approval=(await req('/display/pair/approve',{method:'POST',cookie:user,body:{code:pair.code,name:'Guest TV'}})).data;
  const claim=(await req('/display/pair/status/'+pair.pairId,{headers:{'X-Digitaloxide-Pair-Secret':pair.pairSecret}})).data;
  assert.equal(claim.deviceId,approval.device.id);
  const guestDisplay=(await req('/dashboard-sync/settings',{headers:{'X-Digitaloxide-Device-Token':claim.deviceToken}})).data.settings;
  assert.equal(guestDisplay.name,'Guest');
  assert.equal(guestDisplay.bottomStripHeight,18);assert.equal(guestDisplay.cardHeaderMode,'custom');assert.deepEqual(guestDisplay.widgetHeaders,save.data.settings.widgetHeaders);
  assert.deepEqual(guestDisplay.tvSlots,save.data.settings.tvSlots);
   assert.equal(guestDisplay.browserLayoutMode,'information');assert.equal(guestDisplay.browserLayoutSlots.information.length,6);assert.equal(guestDisplay.cardAppearance['6'].opacity,20);
   const layoutRoute='/display/devices/'+approval.device.id+'/layout-schedule',guestHeaders={'X-Digitaloxide-Device-Token':claim.deviceToken};
   const layoutSchedule={enabled:true,entries:[{time:'18:00',layout:'fullscreen'},{time:'06:00',layout:'featured-left'}]};
   await req(layoutRoute,{method:'PUT',cookie:admin,body:{revision:0,schedule:layoutSchedule},status:404});
   await req(layoutRoute,{method:'PUT',headers:guestHeaders,body:{revision:0,schedule:layoutSchedule},status:401});
   await req(layoutRoute,{method:'PUT',cookie:user,body:{revision:0,schedule:{enabled:true,entries:[{time:'25:00',layout:'dual'}]}},status:400});
   const layoutSaved=(await req(layoutRoute,{method:'PUT',cookie:user,body:{revision:0,schedule:layoutSchedule}})).data;
   assert.deepEqual(layoutSaved.schedule.entries,layoutSchedule.entries.slice().reverse());assert.equal(layoutSaved.revision,1);
   await req(layoutRoute,{method:'PUT',cookie:user,body:{revision:0,schedule:layoutSchedule},status:409});
   assert.deepEqual((await req('/dashboard-sync/status',{headers:guestHeaders})).data.deviceControls.layoutSchedule,layoutSaved.schedule);
   assert.equal((await req('/dashboard-sync/status',{headers:tvHeaders})).data.deviceControls.layoutSchedule,undefined);
   assert.equal((await req('/dashboard-sync/settings',{cookie:user})).data.settings.browserLayoutMode,'information');
  assert.equal((await req('/display/devices',{cookie:admin})).data.devices.length,1);
  await req('/account',{method:'PATCH',cookie:user,body:{username:'guest-renamed',password}});
  await req('/logout',{method:'POST',cookie:user,body:{}});
  await req('/calendars',{cookie:user,status:401});
  const renamed=(await req('/login',{method:'POST',body:{username:'guest-renamed',password}})).cookie;
  const persisted=decrypt(await readFile(join(dir,'store.enc'),'utf8'));
  assert.equal(persisted.users.admin.tenant.accounts.google.token.access_token,'private-token');
  assert.equal(persisted.accounts,undefined);
  await server.close();server=await launch(dir);req=server.req;
  assert.equal((await req('/dashboard-sync/settings',{cookie:renamed})).data.settings.name,'Guest');assert.deepEqual((await req('/dashboard-sync/settings',{cookie:renamed})).data.settings.widgetHeaders,{Clock:'hidden',Photos:'icon',Stocks:'title'});
  assert.equal((await req('/dashboard-sync/settings',{headers:tvHeaders})).data.settings.name,'Andrew TV');
  assert.equal((await req('/users',{cookie:admin})).data.users.length,2);
  // The hook capability and artwork-provider credential must be preserved by
  // the encrypted persistent database, not by a container's in-memory cache.
  assert.equal((await req('/integrations/plex',{cookie:admin})).data.configured,true);
  assert.equal((await req('/integrations/plex',{cookie:renamed})).data.source.tmdbConfigured,true);
  assert.equal((await req('/integrations/plex',{cookie:renamed})).data.source.tmdbToken,undefined);
  assert.equal((await req('/dashboard-sync/plex',{cookie:admin})).data.playback,null);
  await send('media.play',restartHookPath);
  assert.equal((await req('/dashboard-sync/plex',{cookie:admin})).data.playback.title,'Movie night');
 }finally{if(server)await server.close();await rm(dir,{recursive:true,force:true})}
});
test('fresh setup creates first administrator and disables setup permanently',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'dx-setup-'));let server;
 try{
  server=await launch(dir);
  const code=server.logs.match(/FIRST SETUP CODE: (\S+)/)[1];
  const {req}=server;
  assert.equal((await req('/status')).data.needsSetup,true);
  const result=await req('/setup',{method:'POST',body:{username:'asis85',password,setupCode:code}});
  assert.equal(result.data.user.role,'system-admin');
  await req('/setup',{method:'POST',body:{username:'second',password,setupCode:code},status:409});
 }finally{if(server)await server.close();await rm(dir,{recursive:true,force:true})}
});


test('NFL live endpoint returns the first-down line in the reported offensive direction',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'dx-nfl-firstdown-'));
 let server;
 try{
  server=await launch(dir);
  const cases=[
   ['5001',39,49,'SEA','event situation'], // away moving right
   ['5002',39,29,'PHI','event situation'], // home moving left, overrides old drive
   ['5003',68,73,'SEA','event situation'], // escaped ampersand, opponent territory
   ['5004',38,43,'SEA','current drive'], // no explicit possession
   ['5005',39,null,'','unavailable'], // completed drive must not imply possession
   ['5006',96,null,'SEA','event situation'], // goal-to-go
   ['5007',39,null,'','unavailable'], // unknown ID cannot inherit stale drive
   ['5008',95,null,'SEA','event situation'], // beyond goal line
   ['5009',45,null,'SEA','event situation'], // zero distance
   ['5010',50,40,'PHI','event situation'], // summary possession
   ['5011',38,33,'PHI','event situation'] // explicit possessionTeamId
  ];
  for(const [id,yards,firstDownYards,possession,source] of cases){
   const {data}=await server.req('/public/nfl/live?eventId='+id);
   assert.equal(data.live,true,id);
   assert.equal(data.possession,possession,id);
   assert.equal(data.possessionSource,source,id);
   assert.deepEqual(data.field,{away:'SEA',home:'PHI',yards,spot:data.fieldPosition.toUpperCase(),possession,firstDownYards,source:'current situation'},id);
  }
 }finally{if(server)await server.close();await rm(dir,{recursive:true,force:true});}
});
