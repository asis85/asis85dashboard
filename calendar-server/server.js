import './appearance-palettes.js';
import {validateProfileSchedule,isProfileSchedule,scheduleTarget,selectionKey,ASSIGNED,DEFAULT_LAYOUT,DISPLAY_TEST_DURATIONS,displayTestActive,advanceDisplayTest} from './profile-schedule.mjs';
const Appearance=globalThis.DigitaloxideAppearance;
import {installPhotoLibrary,filterAlbumIds,photoStorage,validPhotoQuota,validateWidgetAlbumIds} from './photo-library.mjs';
import {photoFrameDefaults,validatePhotoFrame} from './photo-frame.mjs';
import express from 'express';
import {recordDashboardRecovery} from './health-history.mjs';
import {installHomeOSManagement,weatherSample} from './home-os-management.mjs';
import {createTrackingService,configureTracking,settingsView} from './package-tracking.mjs';
import {installHouseholdDates,readability,migrateReadability,readabilityDefaults} from './household-dates.mjs';
import {installChores} from './chores.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { XMLParser } from 'fast-xml-parser';
import ICAL from 'ical.js';
import {calendarProviders, familyCalendarIds, selectedCalendars, validateCalendarSelection, connectionSelection, calendarSnapshot, sameCalendarSnapshot, plainCalendarText, familyFeed} from './smart-calendar.mjs';
import {createNewsService,validateNewsSetting} from './news.mjs';
import {createPublicFacts} from './random-facts.mjs';
import {createMyVoyageBoardService,installMyVoyageBoard} from './myvoyageboard.mjs';
import {knownStockLogo,createStockLogoService} from './stock-logos.mjs';
import {parsePlex,currentPlex,applyPlex} from './plex.mjs';
import {plexOrigin,plexJSON,findSession,playbackProgress,recoverPlexArtwork,tmdbNeeded,refreshTMDB} from './plex-source.mjs';

const app=express();
const getDashboardNews=createNewsService();
app.set('trust proxy',1);
app.disable('x-powered-by');
app.use(express.json({limit:'180kb'}));
const port=Number(process.env.PORT||3001);
const base=(process.env.PUBLIC_URL||'https://dashboard.digitaloxide.online').replace(/\/$/,'');
const storeFile=process.env.CALENDAR_DATA_FILE||'/data/calendar-connections.enc';
fs.mkdirSync(path.dirname(storeFile),{recursive:true,mode:0o700});
const keyFile=path.join(path.dirname(storeFile),'calendar-local-key');
let key;
if(/^[a-f\d]{64}$/i.test(process.env.CALENDAR_ENCRYPTION_KEY||''))key=Buffer.from(process.env.CALENDAR_ENCRYPTION_KEY,'hex');
else if(fs.existsSync(keyFile)){key=Buffer.from(fs.readFileSync(keyFile,'utf8'),'hex');if(key.length!==32)throw Error('Invalid encryption key')}
else{key=crypto.randomBytes(32);fs.writeFileSync(keyFile,key.toString('hex'),{mode:0o600})}
const google={id:'',secret:'',authorize:'https://accounts.google.com/o/oauth2/v2/auth',token:'https://oauth2.googleapis.com/token',scopes:'https://www.googleapis.com/auth/calendar.events.readonly https://www.googleapis.com/auth/calendar.calendarlist.readonly'};
const microsoft={id:'',secret:'',authorize:'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',token:'https://login.microsoftonline.com/common/oauth2/v2.0/token',scopes:'offline_access Calendars.Read'};
const providers={google,microsoft};
const xml=new XMLParser({ignoreAttributes:false,attributeNamePrefix:'@_',removeNSPrefix:true,parseTagValue:false,trimValues:true,isArray:(tag)=>['response','propstat'].includes(tag)});
const pending=new Map(),attempts=new Map();
let database={accounts:{},settings:{}};
function decrypt(raw){const b=Buffer.from(raw,'base64'),d=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8'))}
function encrypt(x){const iv=crypto.randomBytes(12),e=crypto.createCipheriv('aes-256-gcm',key,iv);const encrypted=Buffer.concat([e.update(JSON.stringify(x),'utf8'),e.final()]);return Buffer.concat([iv,e.getAuthTag(),encrypted]).toString('base64')}
if(fs.existsSync(storeFile)){try{database=decrypt(fs.readFileSync(storeFile,'utf8'))}catch(e){console.error('Unable to decrypt saved calendars:',e.message);process.exit(1)}}
// The encrypted volume remains the single source of truth. Move legacy data
// into the initial administrator once, retaining device hashes and OAuth tokens.
const own=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);
function passwordHash(password){
 const salt=crypto.randomBytes(16).toString('hex');
 return salt+':'+crypto.scryptSync(password,salt,64).toString('hex');
}
function newTenant(){return {accounts:Object.create(null),displayDevices:Object.create(null),dashboardProfiles:Object.create(null)}}
database.settings||={};
let migrated=false;
if(!database.users){
 const legacy=database.settings.passwordHash||(process.env.CALENDAR_ADMIN_PASSWORD?.length>=16?passwordHash(process.env.CALENDAR_ADMIN_PASSWORD):null);
 const tenant=newTenant();
 for(const field of ['accounts','displayDevices','dashboardProfiles','dashboardSync','ecoflow']){
  if(own(database,field)){tenant[field]=database[field];delete database[field]}
 }
 database.users={};database.sessions={};database.invites={};
 database.bootstrapTenant=tenant;
 if(legacy){
  if(!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(process.env.CALENDAR_ADMIN_USERNAME?.trim().toLowerCase()||'asis85'))throw Error('Invalid CALENDAR_ADMIN_USERNAME');
  database.users.admin={id:'admin',username:process.env.CALENDAR_ADMIN_USERNAME?.trim().toLowerCase()||'asis85',role:'system-admin',passwordHash:legacy,tenant};
  delete database.bootstrapTenant;
 }
 delete database.settings.passwordHash;
 migrated=true;
}
database.sessions||={};database.invites||={};
// One-time upgrade: the original system administrator starts with unlimited
// photo storage. Subsequent explicit choices (including Default) survive restarts.
if(!database.settings.photoQuotaPolicyVersion){
 if(database.users.admin&&!own(database.users.admin,'photoQuotaBytes'))database.users.admin.photoQuotaBytes=null;
 database.settings.photoQuotaPolicyVersion=1;migrated=true;
}
for(const tenant of [...Object.values(database.users).map(u=>u.tenant),database.bootstrapTenant].filter(Boolean)){
 for(const field of ['accounts','displayDevices','dashboardProfiles'])tenant[field]=Object.assign(Object.create(null),tenant[field]||{});
 if(migrateReadability(tenant))migrated=true;
}
const context=new AsyncLocalStorage();
const anonymous=newTenant();
const state=new Proxy({},{
 get(_target,k){return (context.getStore()?.tenant||anonymous)[k]},
 set(_target,k,v){(context.getStore()?.tenant||anonymous)[k]=v;return true},
 deleteProperty(_target,k){return delete (context.getStore()?.tenant||anonymous)[k]}
});
const runtime=new WeakMap();
function tenantRuntime(){
 const tenant=context.getStore()?.tenant||anonymous;
 if(!runtime.has(tenant))runtime.set(tenant,{cache:{time:0,events:[]},ecoCache:{time:0,selected:'',payload:null},previews:new Map()});
 return runtime.get(tenant);
}
function scopedCache(name){return new Proxy({},{
 get(_t,k){return tenantRuntime()[name][k]},
 set(_t,k,v){tenantRuntime()[name][k]=v;return true}
})}
const cache=scopedCache('cache'),ecoCache=scopedCache('ecoCache');
for(const p of Object.keys(providers)){providers[p].id=database.settings[p]?.id||process.env[p==='google'?'GOOGLE_CLIENT_ID':'MICROSOFT_CLIENT_ID']||'';providers[p].secret=database.settings[p]?.secret||process.env[p==='google'?'GOOGLE_CLIENT_SECRET':'MICROSOFT_CLIENT_SECRET']||''}
const ready=()=>Boolean(base.startsWith('https://')&&Object.keys(database.users).length);
function persist(){cache.time=0;cache.events=[];cache.errors={};cache.snapshot=null;tenantRuntime().familyCache=null;writeDatabase()}
function writeDatabase(next=database){const tmp=storeFile+'.tmp';fs.writeFileSync(tmp,encrypt(next),{mode:0o600});fs.renameSync(tmp,storeFile)}
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
const equal=(a,b)=>{const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&crypto.timingSafeEqual(x,y)};
const cookies=req=>Object.fromEntries((req.headers.cookie||'').split(';').map(x=>x.trim().split(/=(.*)/s).slice(0,2)).filter(x=>x.length===2));
const normalizeUsername=x=>typeof x==='string'?x.trim().toLowerCase():'';
const validUsername=x=>/^[a-z0-9][a-z0-9._-]{2,39}$/.test(x);
const validPassword=x=>typeof x==='string'&&x.length>=16&&x.length<=256;
const publicUser=u=>({id:u.id,username:u.username,role:u.role});
const adminUser=u=>({...publicUser(u),photoStorage:photoStorage(u)});
function sessionUser(req){
 const raw=cookies(req).dxcalendar||'';
 if(!/^[a-f0-9]{64}$/.test(raw))return null;
 const session=database.sessions[digest(raw)];
 return session&&session.expires>Date.now()?database.users[session.userId]||null:null;
}
function checkPassword(user,pwd){
 if(typeof pwd!=='string'||pwd.length>256)return false;
 const [salt,expected]=user.passwordHash.split(':');
 return equal(crypto.scryptSync(pwd,salt,64).toString('hex'),expected);
}
function displayOwner(req){
 const token=String(req.get('X-Digitaloxide-Device-Token')||'');
 const key=String(req.get('X-Digitaloxide-Display-Key')||'');
 if(!/^[a-f0-9]{64}$/i.test(token)&&!(/^[a-f0-9]{64}$/i.test(key)))return null;
 const tokenHash=digest(token),keyHash=digest(key);
 return Object.values(database.users).find(u=>/^[a-f0-9]{64}$/i.test(token)?
  Object.values(u.tenant.displayDevices||{}).some(d=>d.tokenHash===tokenHash):
  u.tenant.dashboardSync?.displayKeyHash===keyHash)||null;
}
app.use((req,res,next)=>{
 const user=sessionUser(req);
 // Explicit device credentials take precedence on display-only endpoints,
 // even if a browser also happens to have a different user's session cookie.
 const displayRoute=req.path==='/dashboard-sync/chores/complete'||req.path==='/display/heartbeat'||req.path==='/display/os-agent/poll'||req.path==='/display/screen-schedule'||req.path==='/public/sports/relay'||req.path==='/dashboard-sync/profile-selection'||
  (req.method==='GET'&&req.path.startsWith('/dashboard-sync/'));
 const hasDisplayCredentials=!!(req.get('X-Digitaloxide-Device-Token')||req.get('X-Digitaloxide-Display-Key'));
 const display=displayRoute&&hasDisplayCredentials;
 const owner=display?displayOwner(req):user;
 req.account=display?null:user;
 req.owner=owner;
 if(!display&&req.get('X-Digitaloxide-Account')&&req.path!=='/status'&&req.path!=='/logout'&&req.get('X-Digitaloxide-Account')!==user?.id)return res.status(409).json({error:'Account changed. Reload before continuing.'});
 context.run({tenant:owner?.tenant||newTenant()},next);
});
function logged(req){return ready()&&!!req.account}
function guard(req,res,next){if(!ready())return res.status(503).json({error:'Complete first-time setup'});if(!logged(req))return res.status(401).json({error:'Sign in to Digitaloxide Home'});if(req.get('X-Digitaloxide-Account')&&req.get('X-Digitaloxide-Account')!==req.account.id)return res.status(409).json({error:'Account changed. Reload before continuing.'});next()}
function systemGuard(req,res,next){guard(req,res,()=>req.account.role==='system-admin'?next():res.status(403).json({error:'System administrator required'}))}
if(migrated)persist();
app.use((req,res,next)=>{res.set('Cache-Control','no-store');res.set('X-Content-Type-Options','nosniff');res.set('Referrer-Policy','no-referrer');if(['POST','PUT','PATCH','DELETE'].includes(req.method)&&req.headers.origin!==base){
 // Some Samsung TV browsers omit Origin on same-origin XHR requests.
 // Only the device-token-authenticated heartbeat may use this exception.
 const legacyHeartbeat=req.method==='POST'&&req.path==='/display/heartbeat'&&!req.headers.origin&&!!deviceFromRequest(req);
 const plexHook=req.method==='POST'&&/^\/webhooks\/plex\/[a-f0-9]{64}$/.test(req.path)&&!req.headers.origin;
 if(!legacyHeartbeat&&!plexHook)return res.status(403).json({error:'Invalid origin'});
}next()});
const setupCode=ready()?null:crypto.randomBytes(18).toString('base64url');
if(setupCode)console.log('\nDIGITALOXIDE CALENDAR FIRST SETUP CODE: '+setupCode+'\nEnter this code in Dashboard > Settings > Calendars; do not share it.\n');
function rate(req){const ip=req.ip||'unknown',now=Date.now();for(const [key,v] of attempts)if(v.until<now&&v.start+15*60000<now)attempts.delete(key);const a=attempts.get(ip)||{count:0,until:0,start:now};if(a.until<now&&a.start+15*60000<now){a.count=0;a.start=now}return {blocked:a.until>now,a,ip}}
function bad(v){v.a.count++;if(v.a.count>=5){v.a.until=Date.now()+15*60000;v.a.count=0}attempts.set(v.ip,v.a)}
function issueSession(req,res,user){
 const old=cookies(req).dxcalendar||'';
 if(/^[a-f0-9]{64}$/.test(old))delete database.sessions[digest(old)];
 for(const [id,session] of Object.entries(database.sessions))if(session.expires<=Date.now())delete database.sessions[id];
 const raw=crypto.randomBytes(32).toString('hex'),maxAge=30*86400000;
 database.sessions[digest(raw)]={userId:user.id,expires:Date.now()+maxAge};persist();
 return res.cookie('dxcalendar',raw,{httpOnly:true,secure:true,sameSite:'lax',maxAge,path:'/api/calendar'}).json({authenticated:true,user:publicUser(user)});
}
// Must match the static dashboard release manifest; clients wait for both deployments.
const DASHBOARD_VERSION='4.15.23';
app.get('/health',(_req,res)=>res.json({ok:true,configured:ready(),dashboardVersion:DASHBOARD_VERSION}));
app.get('/status',(req,res)=>res.json({configured:ready(),needsSetup:!ready(),authenticated:logged(req),user:logged(req)?publicUser(req.account):null,registration:'invite-only',available:{google:!!(google.id&&google.secret),microsoft:!!(microsoft.id&&microsoft.secret),icloud:true},connected:logged(req)?Object.keys(state.accounts):[]}));
app.post('/setup',(req,res)=>{
 if(!base.startsWith('https://'))return res.status(503).json({error:'Configure a public HTTPS origin first'});
 if(ready()||!setupCode)return res.status(409).json({error:'Already configured'});
 const r=rate(req);if(r.blocked)return res.status(429).json({error:'Try later'});
 if(!equal(req.body?.setupCode||'',setupCode)){bad(r);return res.status(401).json({error:'Incorrect setup code'})}
 const username=normalizeUsername(req.body?.username),password=req.body?.password;
 if(!validUsername(username)||!validPassword(password))return res.status(400).json({error:'Choose a 3–40 character username and a password of 16–256 characters'});
 const user={id:'admin',username,role:'system-admin',photoQuotaBytes:null,passwordHash:passwordHash(password),tenant:database.bootstrapTenant||newTenant()};
 database.users.admin=user;delete database.bootstrapTenant;attempts.delete(r.ip);
 return issueSession(req,res,user);
});
app.post('/login',(req,res)=>{
 if(!ready())return res.status(503).json({error:'Complete first-time setup'});
 const r=rate(req);if(r.blocked)return res.status(429).json({error:'Too many attempts'});
 const username=normalizeUsername(req.body?.username);
 const user=Object.values(database.users).find(u=>u.username===username);
 if(!user||!checkPassword(user,req.body?.password)){bad(r);return res.status(401).json({error:'Incorrect username or password'})}
 attempts.delete(r.ip);return issueSession(req,res,user);
});
app.post('/logout',(req,res)=>{
 const raw=cookies(req).dxcalendar||'';
 if(/^[a-f0-9]{64}$/.test(raw)){delete database.sessions[digest(raw)];persist()}
 res.clearCookie('dxcalendar',{path:'/api/calendar',httpOnly:true,secure:true,sameSite:'lax'}).json({ok:true});
});
app.get('/users',systemGuard,(_req,res)=>res.json({users:Object.values(database.users).map(adminUser)}));
app.patch('/users/:id/photo-quota',systemGuard,(req,res)=>{
 const id=req.params.id,target=own(database.users,id)?database.users[id]:null;
 if(!target)return res.status(404).json({error:'User not found'});
 const value=req.body?.limitBytes;
 if(!validPhotoQuota(value))return res.status(400).json({error:'Choose a valid photo storage limit'});
 const updated={...target};
 if(value==='default')delete updated.photoQuotaBytes;else updated.photoQuotaBytes=value;
 const next={...database,users:{...database.users,[id]:updated}};
 try{writeDatabase(next)}catch(error){console.error('Photo quota could not be saved:',error.message);return res.status(503).json({error:'Could not save photo storage limit'})}
 database=next;res.json({user:adminUser(updated)});
});
// Only a system administrator can permanently delete another household.
// Re-authenticate and confirm the current username; never delete the caller.
app.delete('/users/:id',systemGuard,(req,res)=>{
 const id=String(req.params.id||''),target=own(database.users,id)?database.users[id]:null;
 if(!target)return res.status(404).json({error:'User not found'});
 if(target.id===req.account.id)return res.status(409).json({error:'You cannot delete your own account'});
 if(target.role==='system-admin'&&Object.values(database.users).filter(u=>u.role==='system-admin').length<=1)return res.status(409).json({error:'At least one system administrator must remain'});
 if(req.body?.confirmUsername!==target.username)return res.status(400).json({error:'Enter the exact username to confirm deletion'});
 const r=rate(req);if(r.blocked)return res.status(429).json({error:'Try later'});
 if(!checkPassword(req.account,req.body?.password)){bad(r);return res.status(401).json({error:'Incorrect current administrator password'})}
 attempts.delete(r.ip);
 const users={...database.users};delete users[id];
 const revoked=new Set(Object.keys(database.sessions).filter(key=>database.sessions[key].userId===id));
 const sessions=Object.fromEntries(Object.entries(database.sessions).filter(([key])=>!revoked.has(key)));
 const invites=Object.fromEntries(Object.entries(database.invites).filter(([,invite])=>invite.issuedBy!==id));
 const next={...database,users,sessions,invites};
 // Commit atomically before switching the live database. A failed disk write
 // must not leave an apparently deleted account which returns after reboot.
 try{writeDatabase(next)}catch(error){console.error('User deletion could not be saved:',error.message);return res.status(503).json({error:'Could not save deletion. No account was removed.'})}
 database=next;
 photoLibrary.removeAccount(id);
 for(const [nonce,rec] of pending)if(revoked.has(digest(rec.session||'')))pending.delete(nonce);
 const devices=target.tenant.displayDevices||{};
 for(const [pairId,pair] of pairingRequests)if(pair.approved&&own(devices,pair.deviceId))pairingRequests.delete(pairId);
 for(const deviceId of Object.keys(devices))displayHeartbeats.delete(deviceId);
 runtime.delete(target.tenant);
 res.json({ok:true,deletedId:id});
});
app.post('/invites',systemGuard,(req,res)=>{
 const role=req.body?.role==='system-admin'?'system-admin':'user';
 const quota=own(req.body||{},'photoQuotaBytes')?req.body.photoQuotaBytes:'default';
 if(!validPhotoQuota(quota))return res.status(400).json({error:'Choose a valid photo storage limit'});
 for(const [id,invite] of Object.entries(database.invites))if(invite.expires<=Date.now())delete database.invites[id];
 if(Object.keys(database.invites).length>=100)return res.status(409).json({error:'Too many outstanding invitations'});
 const code=crypto.randomBytes(32).toString('hex'),expires=Date.now()+7*86400000;
 database.invites[digest(code)]={role,expires,issuedBy:req.account.id,...(quota==='default'?{}:{photoQuotaBytes:quota})};persist();
 res.status(201).json({code,expires,role,photoStorage:photoStorage(database.invites[digest(code)])});
});
app.post('/register',(req,res)=>{
 if(!ready())return res.status(503).json({error:'Administrator setup required'});
 const r=rate(req);if(r.blocked)return res.status(429).json({error:'Try later'});
 const code=String(req.body?.invite||''),id=digest(code),invite=database.invites[id];
 if(!/^[a-f0-9]{64}$/.test(code)||!invite||invite.expires<=Date.now()){bad(r);return res.status(401).json({error:'Invalid or expired invitation'})}
 const username=normalizeUsername(req.body?.username),password=req.body?.password;
 if(!validUsername(username)||!validPassword(password))return res.status(400).json({error:'Choose a 3–40 character username and a password of 16–256 characters'});
 if(Object.values(database.users).some(u=>u.username===username))return res.status(409).json({error:'Username is already in use'});
 const user={id:crypto.randomBytes(16).toString('hex'),username,role:invite.role,passwordHash:passwordHash(password),tenant:newTenant()};
 if(own(invite,'photoQuotaBytes')&&validPhotoQuota(invite.photoQuotaBytes)&&invite.photoQuotaBytes!=='default')user.photoQuotaBytes=invite.photoQuotaBytes;
 database.users[user.id]=user;delete database.invites[id];attempts.delete(r.ip);
 return issueSession(req,res,user);
});
app.patch('/account',guard,(req,res)=>{
 const username=normalizeUsername(req.body?.username);
 if(!validUsername(username))return res.status(400).json({error:'Choose a 3–40 character username'});
 const r=rate(req);if(r.blocked)return res.status(429).json({error:'Try later'});
 if(!checkPassword(req.account,req.body?.password)){bad(r);return res.status(401).json({error:'Incorrect current password'})}
 attempts.delete(r.ip);
 if(Object.values(database.users).some(u=>u.id!==req.account.id&&u.username===username))return res.status(409).json({error:'Username is already in use'});
 req.account.username=username;persist();res.json({user:publicUser(req.account)});
});
app.get('/provider-config',guard,(_req,res)=>res.json(Object.fromEntries(Object.keys(providers).map(p=>[p,{id:providers[p].id,hasSecret:!!providers[p].secret}]))));
app.post('/provider-config/:provider',systemGuard,(req,res)=>{const p=req.params.provider,c=own(providers,p)?providers[p]:null;if(!c)return res.status(404).json({error:'Unknown provider'});const id=String(req.body?.id||'').trim(),secret=String(req.body?.secret||'');if(id.length<5||id.length>500||secret.length>1000||(!secret&&!c.secret))return res.status(400).json({error:'Enter valid client ID and client secret'});c.id=id;if(secret)c.secret=secret;database.settings[p]={id:c.id,secret:c.secret};persist();res.json({ok:true})});
const callback=p=>base+'/api/calendar/'+p+'/callback';
function oauthURL(p,req){
 const c=providers[p];if(!c?.id||!c?.secret)throw Error('Provider not configured');
 const now=Date.now();for(const [id,attempt] of pending)if(attempt.expiry<now)pending.delete(id);
 if(pending.size>=1000)throw Error('Too many outstanding authorization attempts');
 const nonce=crypto.randomBytes(24).toString('hex'),verifier=crypto.randomBytes(32).toString('base64url');
 const challenge=crypto.createHash('sha256').update(verifier).digest('base64url');
 pending.set(nonce,{p,expiry:now+600000,session:cookies(req).dxcalendar,returnTo:req.query.returnTo==='admin'?'admin':'dashboard',verifier});
 const u=new URL(c.authorize);
 for(const [k,v] of Object.entries({client_id:c.id,redirect_uri:callback(p),response_type:'code',scope:c.scopes,state:nonce,code_challenge:challenge,code_challenge_method:'S256'}))u.searchParams.set(k,v);
 if(p==='google'){u.searchParams.set('access_type','offline');u.searchParams.set('prompt','consent select_account')}
 else u.searchParams.set('prompt','select_account');
 return u.toString();
}
for(const p of Object.keys(providers)){
 app.get('/'+p+'/start',guard,(req,res)=>{try{res.redirect(oauthURL(p,req))}catch(e){res.status(503).send(e.message)}});
 app.get('/'+p+'/callback',guard,async(req,res)=>{
  const n=String(req.query.state||''),rec=pending.get(n);
  if(!rec||rec.expiry<Date.now()||rec.p!==p||!equal(rec.session,cookies(req).dxcalendar))return res.status(400).send('Invalid or expired authorization attempt. Start again from Calendar Settings.');
  pending.delete(n);
  if(req.query.error||!req.query.code)return res.redirect(base+'/admin?calendar=cancelled');
  const previous=state.accounts[p];
  try{
   const tok=await tokenRequest(p,{grant_type:'authorization_code',code:String(req.query.code),redirect_uri:callback(p),code_verifier:rec.verifier});
   const list=await listCalendars(p,tok.access_token);
   if(state.accounts[p]!==previous)return res.status(409).send('Calendar connection changed. Start again from Connected Services.');
   state.accounts[p]={token:tok,calendars:list,...connectionSelection(previous,list),updated:Date.now()};
   persist();res.redirect(base+'/admin?calendar=connected');
  }catch(e){console.error('Calendar OAuth:',p,e.message);res.redirect(base+'/admin?calendar=failed')}
 });
}
async function tokenRequest(p,fields){const c=providers[p];const data=new URLSearchParams({...fields,client_id:c.id,client_secret:c.secret});const r=await fetch(c.token,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:data,signal:AbortSignal.timeout(15000)});const out=await r.json();if(!r.ok||!out.access_token)throw Error(p+' authorization returned HTTP '+r.status);return {...out,expires_at:Date.now()+Number(out.expires_in||3600)*1000}}
async function access(p){const acc=state.accounts[p];if(!acc)throw Error('Calendar is disconnected');let t=acc.token;if(t.expires_at>Date.now()+60000)return t.access_token;if(!t.refresh_token)throw Error('Reconnect '+p+' to restore access');const newer=await tokenRequest(p,{grant_type:'refresh_token',refresh_token:t.refresh_token});acc.token={...newer,refresh_token:newer.refresh_token||t.refresh_token};persist();return acc.token.access_token}
async function getJSON(url,token,headers={}){const r=await fetch(url,{headers:{Authorization:'Bearer '+token,...headers},signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Calendar API HTTP '+r.status);return r.json()}
async function listCalendars(p,accessToken){if(p==='icloud')return icloudCalendars();const token=accessToken||await access(p);if(p==='google'){const v=await getJSON('https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=250',token);return (v.items||[]).map(c=>({id:c.id,name:c.summary||c.id,color:c.backgroundColor||''}))}const v=await getJSON('https://graph.microsoft.com/v1.0/me/calendars?$top=100',token);return (v.value||[]).map(c=>({id:c.id,name:c.name||'Calendar',color:c.hexColor||''}))}
function graphDate(value){return typeof value==='string'&&value ? (/Z$|[+-]\d\d:\d\d$/.test(value)?value:value+'Z') : null}
function familyEvent(event,description,end,endDay){
 const title=plainCalendarText(event.title==='Untitled event'?'':event.title,180);
 return {...event,title,description:plainCalendarText(description),end:typeof end==='string'?end:null,...(endDay?{endDay}:{})};
}
async function fetchEvents(p,start,end,purpose='standard',a=state.accounts[p],grid=false){
 if(!a)return [];
 const selected=selectedCalendars(a,purpose);
 if(!selected.length)return [];
 if(p==='icloud')return icloudEvents(start,end,purpose,a,selected,grid);
 const token=await access(p),events=[];
 if(state.accounts[p]!==a)throw Error('Calendar connection changed');
 for(const cal of selected){
  let url;
  if(p==='google'){
   const params=new URLSearchParams({timeMin:start,timeMax:end,singleEvents:'true',orderBy:'startTime',maxResults:'250'});
   if(purpose==='standard')params.set('fields',grid?'items(summary,start,end,status),nextPageToken':'items(summary,start,status),nextPageToken');
   url='https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(cal.id)+'/events?'+params.toString();
  }else{
   const params=new URLSearchParams({startDateTime:start,endDateTime:end,$top:'250'});
   params.set('$select',purpose==='family'?'subject,start,end,isAllDay,isCancelled,body':grid?'subject,start,end,isAllDay,isCancelled':'subject,start,isAllDay,isCancelled');
   url='https://graph.microsoft.com/v1.0/me/calendars/'+encodeURIComponent(cal.id)+'/calendarView?'+params.toString();
  }
  const headers=p==='microsoft'?{Prefer:purpose==='family'?'outlook.timezone="UTC", outlook.body-content-type="text"':'outlook.timezone="UTC"'}:{};
  // Month views may contain many more events than the ordinary upcoming feed.
  // Follow provider cursors only on the bounded grid path; fail rather than
  // silently presenting a truncated month as empty.
  for(let page=0;url;page++){
   const v=await getJSON(url,token,headers);
   for(const e of (p==='google'?v.items:v.value)||[]){
   if(e.isCancelled||e.status==='cancelled')continue;
   const date=p==='google'?(e.start?.dateTime||e.start?.date):graphDate(e.start?.dateTime);
   if(!date||!Number.isFinite(Date.parse(date)))continue;
   const event={title:p==='google'?e.summary||'Untitled event':e.subject||'Untitled event',date,source:p,calendar:cal.name,allDay:p==='google'?!e.start?.dateTime:!!e.isAllDay,day:p==='google'&&e.start?.date?e.start.date:(p==='microsoft'&&e.isAllDay?String(e.start?.dateTime||'').slice(0,10):undefined)};
   if(purpose==='family'){
    const endDate=p==='google'?(e.end?.dateTime||e.end?.date):graphDate(e.end?.dateTime);
    const endDay=event.allDay?(p==='google'?e.end?.date:String(e.end?.dateTime||'').slice(0,10)):undefined;
    events.push(familyEvent(event,p==='google'?e.description:e.body?.content,endDate,endDay));
   }else if(grid){
    const endDate=p==='google'?(e.end?.dateTime||e.end?.date):graphDate(e.end?.dateTime);
    events.push({...event,end:endDate||null,endDay:event.allDay?(p==='google'?e.end?.date:String(e.end?.dateTime||'').slice(0,10)):undefined});
   }else events.push(event);
   }
   if(!grid)break;
   if(p==='google'&&v.nextPageToken){const next=new URL(url);next.searchParams.set('pageToken',v.nextPageToken);url=next.toString()}
   else if(p==='microsoft'&&v['@odata.nextLink']){
    const next=new URL(v['@odata.nextLink']);if(next.origin!=='https://graph.microsoft.com')throw Error('Invalid calendar page');url=next.toString();
   }else url=null;
   if(url&&page>=9)throw Error('Calendar month exceeds page limit');
  }
 }
 return events;
}
const findProps=x=>{const a=x?.propstat||[];for(const p of a){const v=p?.prop;if(v)return v}return x?.prop||{}};
const first=x=>Array.isArray(x)?x[0]:x;
const href=x=>{if(typeof x==='string')return x;return first(x?.href)||''};
const extractHref=x=>href(first(x?.href))||href(x);
function secureDav(url){const u=new URL(url);if(u.protocol!=='https:'||!(u.hostname==='caldav.icloud.com'||u.hostname.endsWith('.icloud.com')))throw Error('Unsafe CalDAV server address');return u.toString()}
async function dav(url,body,method='PROPFIND',depth='0',a=state.accounts.icloud){const auth=Buffer.from(a.username+':'+a.password).toString('base64');let current=secureDav(url);for(let hop=0;hop<4;hop++){const r=await fetch(current,{method,headers:{Authorization:'Basic '+auth,Depth:depth,'Content-Type':'application/xml; charset=utf-8'},body,redirect:'manual',signal:AbortSignal.timeout(20000)});if([301,302,307,308].includes(r.status)){const loc=r.headers.get('location');if(!loc)throw Error('iCloud redirect lacks a destination');current=secureDav(new URL(loc,current));continue}if(!r.ok)throw Error('iCloud CalDAV HTTP '+r.status);return xml.parse(await r.text())?.multistatus}throw Error('iCloud CalDAV redirected too many times')}
const propBody=props=>'<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop>'+props+'</d:prop></d:propfind>';
async function discoverDav(a){const root='https://caldav.icloud.com/';const x=await dav(root,propBody('<d:current-user-principal/>'),'PROPFIND','0',a);const principal=extractHref(findProps(first(x?.response))['current-user-principal']);if(!principal)throw Error('iCloud principal unavailable');const principalURL=secureDav(new URL(principal,root));const y=await dav(principalURL,propBody('<c:calendar-home-set/>'),'PROPFIND','0',a);const home=extractHref(findProps(first(y?.response))['calendar-home-set']);if(!home)throw Error('iCloud calendar home unavailable');return secureDav(new URL(home,principalURL))}
async function icloudCalendars(a=state.accounts.icloud){const home=await discoverDav(a);a.home=home;const x=await dav(home,propBody('<d:displayname/><d:resourcetype/>'),'PROPFIND','1',a);const out=[];for(const item of x?.response||[]){const props=findProps(item);if(!props.resourcetype||!Object.prototype.hasOwnProperty.call(props.resourcetype,'calendar'))continue;const u=secureDav(new URL(extractHref(item.href),home));out.push({id:u,name:typeof props.displayname==='string'?props.displayname:'iCloud Calendar'})}return out}
function parseICS(raw,source,calendar,purpose='standard',rangeStart=Date.now()-86400000,rangeEnd=Date.now()+35*86400000,grid=false){
 const out=[];
 try{
  const parsed=new ICAL.Component(ICAL.parse(raw));
  const components=parsed.getAllSubcomponents('vevent');
  for(const v of components){
   try{
    const uid=v.getFirstPropertyValue('uid');
    const exceptions=components.filter(component=>component.hasProperty('recurrence-id')&&component.getFirstPropertyValue('uid')===uid);
    if((purpose==='family'||grid)&&v.hasProperty('recurrence-id')&&components.some(component=>!component.hasProperty('recurrence-id')&&component.getFirstPropertyValue('uid')===uid))continue;
    const ev=(purpose==='family'||grid)&&!v.hasProperty('recurrence-id')?new ICAL.Event(v,{exceptions,strictExceptions:true}):new ICAL.Event(v);
    if((purpose==='family'||grid)&&String(v.getFirstPropertyValue('status')||'').toUpperCase()==='CANCELLED')continue;
    const originalAllDay=Boolean(ev.startDate?.isDate);
    const makeEvent=t=>({
     title:ev.summary||'Untitled event',
     date:t.toJSDate().toISOString(),
     source,calendar,allDay:originalAllDay,
     day:originalAllDay?t.toString().slice(0,10):undefined
    });
    if(purpose==='family'||grid){
     const append=(t,item=ev,end=item.endDate)=>{
      if(String(item.component.getFirstPropertyValue('status')||'').toUpperCase()==='CANCELLED')return;
      const startTime=t.toJSDate().getTime(),endTime=end.toJSDate().getTime();
      if(startTime<=rangeEnd&&Math.max(startTime,endTime)>=rangeStart)
       {
        const event={title:item.summary||'Untitled event',date:t.toJSDate().toISOString(),source,calendar,allDay:t.isDate,day:t.isDate?t.toString().slice(0,10):undefined};
        const endDay=t.isDate?end.toString().slice(0,10):undefined;
        out.push(grid?{...event,end:end.toJSDate().toISOString(),endDay}:familyEvent(event,item.description,end.toJSDate().toISOString(),endDay));
       }
     };
     if(ev.isRecurring()){
      const it=ev.iterator();for(let i=0;i<12000;i++){const t=it.next();if(!t||t.toJSDate().getTime()>rangeEnd)break;const detail=ev.getOccurrenceDetails(t);append(detail.startDate,detail.item,detail.endDate)}
     }else append(ev.startDate);
    }else if(ev.isRecurring()){
     const it=ev.iterator(),limit=12000;
     for(let i=0;i<limit;i++){
      const t=it.next();if(!t)break;
      const start=t.toJSDate();
      if(start.getTime()>Date.now()+35*86400000)break;
      if(start.getTime()>=Date.now()-86400000)out.push(makeEvent(t));
     }
    }else out.push(makeEvent(ev.startDate));
   }catch(e){console.warn('Skipping one invalid iCloud event:',e.message)}
  }
 }catch(e){console.error('Could not parse calendar response:',e.message)}
 return out;
}
async function icloudEvents(start,end,purpose='standard',a=state.accounts.icloud,selected=selectedCalendars(a,purpose),grid=false){
 const items=[];
 for(const cal of selected){
  const body='<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="'+start.replace(/[-:]/g,'').replace('.000','')+'" end="'+end.replace(/[-:]/g,'').replace('.000','')+'"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>';
  const x=await dav(cal.id,body,'REPORT','1',a);
  for(const r of x?.response||[]){const data=findProps(r)['calendar-data'];if(typeof data==='string')items.push(...parseICS(data,'icloud',cal.name,purpose,Date.parse(start),Date.parse(end),grid))}
 }
 return purpose==='family'||grid?items:items.filter(e=>new Date(e.date)>=new Date(start)&&new Date(e.date)<=new Date(end));
}
app.get('/calendars',guard,(_req,res)=>{
 const result={};
 for(const p of calendarProviders){const acc=state.accounts[p];if(acc)result[p]={calendars:acc.calendars||[],selected:acc.selected||[],familyCalendarIds:familyCalendarIds(acc),updated:acc.updated||0}}
 res.json(result);
});
app.post('/calendars/:provider/discover',guard,async(req,res)=>{
 const p=req.params.provider,a=calendarProviders.includes(p)?state.accounts[p]:null;
 if(!a)return res.status(404).json({error:'Provider not connected'});
 try{
  const calendars=p==='icloud'?await icloudCalendars(a):await listCalendars(p);
  if(state.accounts[p]!==a)return res.status(409).json({error:'Calendar connection changed; try again.'});
  Object.assign(a,connectionSelection(a,calendars),{calendars,updated:Date.now()});
  persist();res.json({ok:true,count:calendars.length});
 }catch{res.status(502).json({error:'Unable to discover calendars. Reconnect this provider if authorization has expired.'})}
});
app.post('/calendars/:provider/selection',guard,(req,res)=>{
 const p=req.params.provider,a=calendarProviders.includes(p)?state.accounts[p]:null;
 if(!a)return res.status(404).json({error:'Provider not connected'});
 try{Object.assign(a,validateCalendarSelection(a,req.body));persist();res.json({ok:true})}
 catch(e){res.status(400).json({error:e.message})}
});
app.post('/icloud/connect',guard,async(req,res)=>{
 const username=String(req.body?.username||'').trim(),password=String(req.body?.password||'');
 if(!/^\S+@\S+\.\S+$/.test(username)||password.length<8||password.length>200)return res.status(400).json({error:'Enter Apple Account email and an app-specific password'});
 const previous=state.accounts.icloud,candidate={username,password,selected:[],calendars:[]};
 try{
  const calendars=await icloudCalendars(candidate);
  if(state.accounts.icloud!==previous)return res.status(409).json({error:'Calendar connection changed; try again.'});
  Object.assign(candidate,{calendars,...connectionSelection(previous,calendars),updated:Date.now()});
  state.accounts.icloud=candidate;persist();res.json({ok:true,calendars:calendars.length});
 }catch(e){console.error('iCloud connect:',e.message);res.status(502).json({error:'iCloud authorization or calendar discovery failed. Check your app-specific password.'})}
});
app.post('/disconnect/:provider',guard,(req,res)=>{if(!['google','microsoft','icloud'].includes(req.params.provider))return res.status(400).json({error:'Unsupported provider'});delete state.accounts[req.params.provider];persist();res.json({ok:true})});

// Independent purpose-scoped feeds with a snapshot check before serving or
// caching results. A reclassification/disconnect during an upstream request
// must never repopulate the ordinary feed with newly private family entries.
async function readCalendarFeed(purpose,force=false){
 const snapshot=calendarSnapshot(state.accounts),runtime=tenantRuntime();
 const saved=purpose==='family'?runtime.familyCache:runtime.cache;
 const valid=saved?.snapshot&&sameCalendarSnapshot(saved.snapshot,state.accounts);
 if(valid&&!force&&Date.now()-saved.time<120000)return {events:saved.events,errors:saved.errors||{},refreshedAt:saved.time,stale:!!Object.keys(saved.errors||{}).length};
 const now=Date.now(),days=purpose==='family'?60:1,endDays=purpose==='family'?60:35;
 const start=new Date(now-days*86400000).toISOString(),end=new Date(now+endDays*86400000).toISOString();
 const events=[],errors={};
 for(const {provider,account} of snapshot){
  try{events.push(...await fetchEvents(provider,start,end,purpose,account))}
  catch(e){errors[provider]='Sync unavailable';console.warn('Calendar refresh:',provider,e.message)}
 }
 if(!sameCalendarSnapshot(snapshot,state.accounts))return {events:[],errors:{selection:'Calendar selection changed; refreshing'},refreshedAt:0,stale:true};
 const stale=!!Object.keys(errors).length;
 // Use cached values only for this exact set of connections and purposes.
 const result=events.length||!stale?events.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(0,purpose==='family'?1000:400):valid?saved.events:[];
 const next={events:result,errors,time:Date.now(),snapshot};
 if(purpose==='family')runtime.familyCache=next;else runtime.cache=next;
 return {events:result,errors,refreshedAt:next.time,stale};
}
app.get('/events',guard,async(req,res)=>res.json({...await readCalendarFeed('standard',Boolean(req.query.refresh)),authoritative:true}));
const packageTracking=createTrackingService({write:writeDatabase});
function enrichedFamily(result){
 const feed=familyFeed(result.events),cfg=state.packageTracking;
 if(!result.stale&&!Object.keys(result.errors||{}).length&&cfg){
  packageTracking.refresh(cfg,feed.trackingCandidates).catch(()=>{});
 }
 return {...feed,trackingCandidates:packageTracking.decorate(cfg,feed.trackingCandidates),errors:result.errors,refreshedAt:result.refreshedAt,stale:result.stale};
}
app.get('/integrations/package-tracking',guard,(req,res)=>res.json(settingsView(state.packageTracking)));
app.put('/integrations/package-tracking',guard,(req,res)=>{
 if(packageTracking.busy(state.packageTracking))return res.status(409).json({error:'A carrier check is in progress. Try again in a moment.'});
 try{state.packageTracking=configureTracking(state.packageTracking,req.body);writeDatabase();res.json(settingsView(state.packageTracking))}
 catch(e){res.status(400).json({error:e.message})}
});
app.get('/family-calendar',guard,async(req,res)=>{
 const result=await readCalendarFeed('family',Boolean(req.query.refresh));
 res.json(enrichedFamily(result));
});

/* EcoFlow official Open API. Read-only: no device control endpoints are exposed. */
const ecoHost='https://api.ecoflow.com';

function ecoConfig(){return state.ecoflow||null}
async function ecoRequest(endpoint,params={},cfg=ecoConfig()){
 if(!cfg?.accessKey||!cfg?.secretKey)throw Error('EcoFlow is not connected');
 const nonce=String(crypto.randomInt(100000,999999));
 const timestamp=String(Date.now());
 const pairs=Object.entries(params).map(([k,v])=>k+'='+String(v)).sort();
 const canonical=[...pairs,'accessKey='+cfg.accessKey,'nonce='+nonce,'timestamp='+timestamp].join('&');
 const sign=crypto.createHmac('sha256',cfg.secretKey).update(canonical).digest('hex');
 const query=new URLSearchParams(params).toString();
 const response=await fetch(ecoHost+endpoint+(query?'?'+query:''),{
   headers:{accessKey:cfg.accessKey,nonce,timestamp,sign},
   redirect:'error',signal:AbortSignal.timeout(16000)
 });
 if(!response.ok)throw Error('EcoFlow API HTTP '+response.status);
 const result=await response.json();
 if(String(result.code)!=='0')throw Error('EcoFlow API rejected request (code '+String(result.code).slice(0,20)+')');
 return result.data;
}
async function ecoDevices(cfg){const list=await ecoRequest('/iot-open/sign/device/list',{},cfg);if(!Array.isArray(list))throw Error('EcoFlow device list was not valid');return list.filter(d=>d&&typeof d.sn==='string').slice(0,60).map(d=>({sn:d.sn,name:String(d.deviceName||d.productName||'EcoFlow device').slice(0,100),online:d.online===1||d.online==='1',product:String(d.productName||'').slice(0,100)}))}
function ecoFlat(input,prefix='',output={},depth=0){
 if(depth>8||Object.keys(output).length>=500)return output;
 if(input&&typeof input==='object'){
  for(const [k,v] of Object.entries(input)){if(Object.keys(output).length>=500)break;ecoFlat(v,prefix?prefix+'.'+k:k,output,depth+1)}
 }else if(typeof input==='number'&&Number.isFinite(input)&&prefix.length<=200)output[prefix]=input;
 return output;
}
const ecoMetricNames=['percent','load','solar','input','output'];
function ecoSummary(flat,fields={}){
 const metrics={};
 for(const metric of ecoMetricNames){const key=fields[metric];if(key&&Object.prototype.hasOwnProperty.call(flat,key))metrics[metric]=flat[key]}
 return metrics;
}
app.get('/energy/ecoflow/status',guard,(req,res)=>{
 const cfg=ecoConfig();
 res.json({connected:!!cfg,selected:cfg?.selected||'',devices:cfg?.devices||[],fields:cfg?.fields||{},connectedAt:cfg?.connectedAt||null});
});
app.post('/energy/ecoflow/connect',guard,async(req,res)=>{
 const accessKey=String(req.body?.accessKey||'').trim(),secretKey=String(req.body?.secretKey||'').trim();
 if(accessKey.length<8||accessKey.length>200||secretKey.length<8||secretKey.length>300)return res.status(400).json({error:'Enter valid EcoFlow developer access and secret keys'});
 try{
  const candidate={accessKey,secretKey,selected:'',fields:{},connectedAt:Date.now()};
  candidate.devices=await ecoDevices(candidate);
  candidate.selected=candidate.devices[0]?.sn||'';
  state.ecoflow=candidate;ecoCache.time=0;ecoCache.payload=null;persist();
  res.json({ok:true,devices:candidate.devices,selected:candidate.selected});
 }catch(e){console.error('EcoFlow connect failed:',e.message);res.status(502).json({error:'EcoFlow connection failed: '+e.message})}
});
app.post('/energy/ecoflow/configure',guard,(req,res)=>{
 const cfg=ecoConfig();if(!cfg)return res.status(404).json({error:'Connect EcoFlow first'});
 const selected=String(req.body?.selected||''),fields=req.body?.fields||{};
 if(!cfg.devices.some(d=>d.sn===selected))return res.status(400).json({error:'Choose a listed EcoFlow device'});
 if(typeof fields!=='object'||Array.isArray(fields))return res.status(400).json({error:'Invalid sensor mapping'});
 const filtered={};
 for(const m of ecoMetricNames){const v=fields[m];if(v!==undefined&&v!==''&&(typeof v!=='string'||v.length>200))return res.status(400).json({error:'Invalid sensor mapping'});if(typeof v==='string'&&v)filtered[m]=v}
 cfg.selected=selected;cfg.fields=filtered;ecoCache.time=0;ecoCache.payload=null;persist();res.json({ok:true});
});
app.get('/energy/ecoflow/readings',guard,async(req,res)=>{
 const cfg=ecoConfig();if(!cfg)return res.status(404).json({error:'EcoFlow is not connected'});
 if(!cfg.selected)return res.json({readings:{},sensors:{},message:'No supported devices returned by EcoFlow API'});
 const selected=cfg.selected,now=Date.now();
 if(!req.query.refresh&&ecoCache.selected===selected&&ecoCache.payload&&now-ecoCache.time<60000)return res.json(ecoCache.payload);
 try{
  const data=await ecoRequest('/iot-open/sign/device/quota/all',{sn:selected},cfg);
  const sensors=ecoFlat(data);
  const readings=ecoSummary(sensors,cfg.fields);
  const device=cfg.devices.find(d=>d.sn===selected)||{};
  const payload={device:device.name||'EcoFlow device',online:device.online,sensors,readings,updatedAt:Date.now(),mapped:cfg.fields};
  ecoCache.selected=selected;ecoCache.time=now;ecoCache.payload=payload;
  res.json(payload);
 }catch(e){console.error('EcoFlow readings:',e.message);res.status(502).json({error:'Unable to read EcoFlow device: '+e.message})}
});
app.post('/energy/ecoflow/disconnect',guard,(_req,res)=>{
 delete state.ecoflow;ecoCache.time=0;ecoCache.payload=null;persist();res.json({ok:true});
});


// Read-only public iCloud Shared Album bridge. The photo API is undocumented.
// Only Apple sharedstreams hosts are contacted; never accept a remote host from input.
const albumCache=new Map(),albumInflight=new Map(),albumRefreshAttempts=new Map();
const albumIdPattern=/^[A-Za-z0-9_-]{10,100}$/;
const appleAlbumHost=/^p\d{1,4}-sharedstreams\.icloud\.com$/;
function appleAlbumPartition(token){
 const chars='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
 const slice=token[0]==='A'?token.slice(1,2):token.slice(1,3);
 return [...slice].reduce((n,c)=>n*62+chars.indexOf(c),0);
}
async function appleAlbumCall(initialHost,token,operation,body){
 let host=initialHost;
 for(let attempt=0;attempt<4;attempt++){
  if(!appleAlbumHost.test(host))throw Error('Invalid Apple shared-stream host');
  const response=await fetch('https://'+host+'/'+encodeURIComponent(token)+'/sharedstreams/'+operation,{
   method:'POST',headers:{'Content-Type':'text/plain','Cache-Control':'no-cache','User-Agent':'Photos/5.0 (Macintosh; OS X 10.15.4) AppleWebKit/605.1.15'},
   body:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(45000)
  });
  if(response.status===330){
   let next=response.headers.get('x-apple-mme-host');
   if(!next)next=(await response.json().catch(()=>({})))['X-Apple-MMe-Host'];
   if(!appleAlbumHost.test(next||''))throw Error('Unexpected Apple album redirect');
   host=next;continue;
  }
  if([401,403,404].includes(response.status)){const error=new Error('Album not found or Public Website is off');error.status=404;throw error}
  if(!response.ok)throw Error('iCloud '+operation+' returned HTTP '+response.status);
  return {host,data:await response.json()};
 }
 throw Error('Apple redirected the album too many times');
}

/* Newer iCloud public Shared Albums use the anonymous CloudKit interface,
 * not the legacy sharedstreams API. Never send the short key anywhere but
 * Apple's fixed resolver endpoint; validate the returned partition hostname. */
const ckDatabase='database/1/com.apple.photos.cloud/production';
async function cloudkitPost(url,body){
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain','Origin':'https://www.icloud.com','User-Agent':'Mozilla/5.0'},body:JSON.stringify(body),signal:AbortSignal.timeout(35000),redirect:'error'});
 if(!response.ok)throw Error('iCloud CloudKit returned HTTP '+response.status);
 return response.json();
}
function ckField(record,name){return record?.fields?.[name]?.value}
function cloudkitResource(asset,master){
 for(const name of ['resJPEGMedRes','resJPEGLargeRes','resJPEGFullRes']){
  for(const record of [asset,master]){
   const value=ckField(record,name);
   if(typeof value?.downloadURL!=='string')continue;
   const fileType=String(ckField(record,name.replace('Res','FileType'))||'file');
   const raw=value.downloadURL.replace(/\$\{f\}/g,encodeURIComponent(fileType));
   try{
    const url=new URL(raw);
    if(url.protocol==='https:'&&url.hostname.endsWith('.icloud.com'))return url.href;
    if(url.protocol==='https:'&&/^(?:[a-z0-9.-]+\.)?icloud-content\.com$/i.test(url.hostname))return url.href;
    if(url.protocol==='https:'&&/^[a-z0-9.-]+\.apple\.com$/i.test(url.hostname))return url.href;
   }catch{}
  }
 }
 return '';
}
async function cloudkitAlbum(key){
 const query=new URLSearchParams({remapEnums:'true',sharing_url_key:key});
 const resolution=await cloudkitPost('https://ckdatabasews.icloud.com/'+ckDatabase+'/public/records/resolve?'+query.toString(),{shortGUIDs:[{value:key}]});
 const resolved=resolution?.results?.[0]||{};
 const access=resolved.anonymousPublicAccess||{};
 if(!access.token||!access.databasePartition||!resolved.zoneID)throw Error('CloudKit could not resolve public album');
 const partition=new URL(access.databasePartition);
 if(partition.protocol!=='https:'||!(/^(?:ckdatabasews|p\d{1,4}-ckdatabasews)\.icloud\.com$/.test(partition.hostname)))throw Error('Unexpected CloudKit host');
 const params=new URLSearchParams({remapEnums:'true',sharing_url_key:key,publicAccessAuthToken:access.token});
 const cloudURL=op=>partition.origin+'/'+ckDatabase+'/shared/'+op+'?'+params.toString();
 let records=[],start=0;
 try{
  for(let i=0;i<8;i++){
   const payload=await cloudkitPost(cloudURL('records/query'),{query:{recordType:'CPLAssetAndMasterByAssetDateWithoutHiddenOrDeleted',filterBy:[{fieldName:'startRank',comparator:'EQUALS',fieldValue:{type:'INT64',value:start}},{fieldName:'direction',comparator:'EQUALS',fieldValue:{type:'STRING',value:'ASCENDING'}}]},resultsLimit:100,zoneID:resolved.zoneID});
   const page=payload.records||[];
   records.push(...page);
   const count=page.filter(r=>r.recordType==='CPLAsset').length;
   if(!count)break;
   start+=count;
   if(start>=250)break;
  }
 }catch(e){
  console.warn('CloudKit album index query unavailable, using zone changes:',e.message);
  records=[];
 }
 if(!records.some(r=>r.recordType==='CPLAsset')){
  let syncToken;
  for(let i=0;i<8;i++){
   const zone={zoneID:resolved.zoneID,desiredRecordTypes:['CPLAsset','CPLMaster'],resultsLimit:200};
   if(syncToken)zone.syncToken=syncToken;
   const payload=await cloudkitPost(cloudURL('changes/zone'),{zones:[zone]});
   const data=payload.zones?.[0]||{};
   records.push(...(data.records||[]));
   if(!data.moreComing||!data.syncToken)break;
   syncToken=data.syncToken;
  }
 }
 const masters=new Map(records.filter(r=>r.recordType==='CPLMaster').map(r=>[r.recordName,r]));
 const photos=[];
 for(const asset of records){
  if(asset.recordType!=='CPLAsset'||asset.deleted||ckField(asset,'isHidden')||ckField(asset,'isDeleted')||ckField(asset,'isExpunged'))continue;
  const master=masters.get(ckField(asset,'masterRef')?.recordName);
  if(!master||master.deleted||ckField(master,'isHidden')||ckField(master,'isDeleted'))continue;
  const type=String(ckField(master,'itemType')||'');
  if(['com.apple.quicktime-movie','public.mpeg-4','public.movie','com.apple.m4v-video'].includes(type))continue;
  const url=cloudkitResource(asset,master);
  if(!url)continue;
  photos.push({url,caption:''});
  if(photos.length>=240)break;
 }
 return {name:'iCloud Shared Album',photos};
}

async function loadPhotoAlbum(token){
  if(token.length>=20){
   const value=await cloudkitAlbum(token);
   return value;
  }
  const partition=appleAlbumPartition(token);
  const host='p'+String(partition>=1&&partition<1000?partition:1).padStart(2,'0')+'-sharedstreams.icloud.com';
  const stream=await appleAlbumCall(host,token,'webstream',{streamCtag:null});
  const photos=(Array.isArray(stream.data?.photos)?stream.data.photos:[])
   .filter(p=>p&&p.mediaAssetType!=='video'&&typeof p.photoGuid==='string')
   .slice(0,240);
  if(!photos.length)return {name:String(stream.data?.streamName||'iCloud Photos').slice(0,90),photos:[]};
  const items={};
  for(let i=0;i<photos.length;i+=50){
   const result=await appleAlbumCall(stream.host,token,'webasseturls',{photoGuids:photos.slice(i,i+50).map(p=>p.photoGuid)});
   Object.assign(items,result.data?.items||{});
  }
  const result=[];
  for(const photo of photos){
   const derivatives=Object.entries(photo.derivatives||{})
    .filter(([size,d])=>/^\d+$/.test(size)&&d?.checksum)
    .sort((a,b)=>(Number(a[1].width)||Number(a[0]))*(Number(a[1].height)||1)-(Number(b[1].width)||Number(b[0]))*(Number(b[1].height)||1));
   const derivative=derivatives.at(-1)?.[1];
   const asset=derivative&&items[derivative.checksum];
   if(!asset?.url_location||!asset?.url_path)continue;
   const cdn=String(asset.url_location);
   const urlPath=String(asset.url_path);
   // Signed URLs are returned directly to the browser; never fetch the CDN here.
   if(!/^[a-z0-9.-]+$/i.test(cdn)||!urlPath.startsWith('/')||cdn.length>200||urlPath.length>3000)continue;
   result.push({url:'https://'+cdn+urlPath,caption:String(photo.caption||'').slice(0,160)});
  }
  const value={name:String(stream.data.streamName||'iCloud Photos').slice(0,90),photos:result};
  if(!result.length)console.warn('iCloud album returned photo records without usable image derivatives:',photos.length);
  return value;
}
app.get('/photos/icloud',async(req,res)=>{
 const token=String(req.query.album||'');
 if(!albumIdPattern.test(token))return res.status(400).json({error:'Invalid public Shared Album link'});
 const now=Date.now(),cached=albumCache.get(token),fresh=req.query.refresh==='1';
 // A display may ask for new signed URLs, but never hammer Apple per bad image.
 // Share in-flight requests and limit forced refresh to once/minute per album.
 let pending=albumInflight.get(token);
 if(!pending&&cached&&cached.expires>now&&(!fresh||now-(albumRefreshAttempts.get(token)||0)<60000))return res.json(cached.value);
 if(!pending){
  if(albumInflight.size>=30)return res.status(503).json({error:'Photo service busy. Retrying shortly.'});
  if(fresh&&now-(albumRefreshAttempts.get(token)||0)<60000)return res.status(503).json({error:'Photo service retry pending.'});
  albumRefreshAttempts.set(token,now);
  if(albumRefreshAttempts.size>100)albumRefreshAttempts.delete(albumRefreshAttempts.keys().next().value);
  pending=loadPhotoAlbum(token).then(value=>{
   albumCache.set(token,{expires:Date.now()+(token.length>=20?8:10)*60000,value});
   if(albumCache.size>30)albumCache.delete(albumCache.keys().next().value);
   return value;
  }).finally(()=>albumInflight.delete(token));
  albumInflight.set(token,pending);
 }
 try{res.json(await pending)}
 catch(error){
  console.error('Public iCloud album lookup failed:',error.message);
  res.status(error.status||502).json({error:error.status===404?'Album was not found. Check that Public Website is enabled and the shared link opens in a private browser window.':'iCloud photo service failed. Retrying automatically.'});
 }
});


/* Public, read-only market and NFL feeds. No credentials, no user-entered URLs.
 * These providers expose undocumented endpoints; responses are cached and
 * error statuses are surfaced instead of inventing a score or price. */
const marketCache=new Map(),nflCache=new Map();
// When the VPS cannot reach ESPN, retry over a separately hosted, cached
// gateway. Only known public NFL/MLB ESPN URLs are eligible, so this is not
// a general-purpose proxy or an SSRF endpoint.
function sportsGatewayURL(url){
 const baseURL=String(process.env.SPORTS_ESPN_PROXY_BASE||'').trim().replace(/\/$/,'');
 if(!baseURL)return null;
 let upstream,gateway;
 try{upstream=new URL(url);gateway=new URL(baseURL)}catch{return null}
 if(gateway.protocol!=='https:'||gateway.username||gateway.password||gateway.search||gateway.hash)return null;
 let path='';
 const site=upstream.pathname.match(/^\/apis\/site\/v2\/sports\/(football\/nfl|baseball\/mlb)(\/.*)$/);
 const standings=upstream.pathname.match(/^\/apis\/v2\/sports\/(football\/nfl|baseball\/mlb)\/standings$/);
 const core=upstream.pathname.match(/^\/v2\/sports\/football\/leagues\/nfl(\/events\/[0-9]+\/competitions\/[0-9]+\/situation)$/);
 if(upstream.hostname==='site.api.espn.com'&&site)path='/'+(site[1]==='football/nfl'?'nfl':'mlb')+site[2];
 else if(upstream.hostname==='site.api.espn.com'&&standings)path='/'+(standings[1]==='football/nfl'?'nfl':'mlb')+'/standings';
 else if(upstream.hostname==='sports.core.api.espn.com'&&core)path='/nfl/core'+core[1];
 if(!path)return null;
 const target=new URL(gateway.origin);
 target.pathname=path;
 target.search=upstream.search;
 return target.toString();
}
async function publicJSON(url,timeout=13000){
 const headers={'Accept':'application/json','User-Agent':'Mozilla/5.0 (compatible; DigitaloxideHome/2.2; market and football display)'};
 const proxy=sportsGatewayURL(url);
 const attempt=async destination=>{
  const response=await fetch(destination,{headers,redirect:'error',signal:AbortSignal.timeout(timeout)});
  if(!response.ok)throw Error('Upstream HTTP '+response.status);
  return response.json();
 };
 try{return await attempt(url)}
 catch(error){
  if(!proxy)throw error;
  try{return await attempt(proxy)}
  catch(gatewayError){throw Error('Sports sources unavailable: direct '+error.message+', gateway '+gatewayError.message)}
 }
}
const fresh=(cache,key,maxAge)=>{const hit=cache.get(key);return hit&&Date.now()-hit.saved<maxAge?hit.data:null};
function putCache(cache,key,data){cache.set(key,{saved:Date.now(),data});if(cache.size>70)cache.delete(cache.keys().next().value)}
// Shared trivia pool, with bounded refresh and a substantial offline selection.
const publicFacts=createPublicFacts();
app.get('/public/facts',async(_req,res)=>res.json(await publicFacts.load()));
const stockLogoService=createStockLogoService();
app.get('/public/stock-logo',async(req,res)=>{
 const symbol=typeof req.query.symbol==='string'?req.query.symbol.trim().toUpperCase():'';
 const asset=await stockLogoService(symbol);
 if(!asset)return res.set('Cache-Control','public, max-age=300').status(404).end();
 res.set('Cache-Control','public, max-age=86400').set('X-Content-Type-Options','nosniff').type(asset.mime).send(asset.bytes);
});
app.get('/public/stocks',async(req,res)=>{
 const raw=String(req.query.symbols||'').toUpperCase().split(',').map(v=>v.trim()).filter(Boolean);
 const symbols=[...new Set(raw)].slice(0,8);
 if(!symbols.length||raw.length>8||symbols.some(v=>!/^[$A-Z^][A-Z0-9.^=-]{0,13}$/.test(v)))return res.status(400).json({error:'Use up to eight valid market ticker symbols'});
 const result=await Promise.all(symbols.map(async symbol=>{
  const old=fresh(marketCache,symbol,60*1000);if(old)return old;
  try{
   const url='https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(symbol)+'?'+new URLSearchParams({range:'5d',interval:'5m',includePrePost:'false'}).toString();
   const payload=await publicJSON(url);
   const entry=payload?.chart?.result?.[0],meta=entry?.meta;
   const price=Number(meta?.regularMarketPrice);
   const positive=v=>v!=null&&Number.isFinite(Number(v))&&Number(v)>0?Number(v):null;
   if(!Number.isFinite(price)||price<=0)throw Error('Price unavailable');
   // Use the last observed regular trading session when markets are closed.
   // A 5-minute series is required; 1d candles cannot draw intraday trends.
   const timestamps=entry.timestamp||[];
   const quoteBars=entry.indicators?.quote?.[0]||{};
   const closes=quoteBars.close||[];
   const opens=quoteBars.open||[],highs=quoteBars.high||[],lows=quoteBars.low||[];
   let dayKey='',openingPrice=null,openingDay='',dayHigh=null,dayLow=null,previousSessionClose=null;
   let firstRegularBarMinute=Infinity;
   const points=[];
   const timezone=typeof meta?.exchangeTimezoneName==='string'?meta.exchangeTimezoneName:'America/New_York';
   for(let i=0;i<timestamps.length;i++){
    const close=Number(closes[i]),timestamp=Number(timestamps[i]);
    if(!Number.isFinite(close)||close<=0||!Number.isFinite(timestamp))continue;
    let dateKey;
    try{dateKey=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(timestamp*1000))}
    catch{dateKey=new Date(timestamp*1000).toISOString().slice(0,10)}
    if(dateKey!==dayKey){
     if(points.length)previousSessionClose=points[points.length-1];
     dayKey=dateKey;points.length=0;openingPrice=null;openingDay='';dayHigh=null;dayLow=null;firstRegularBarMinute=Infinity;
    }
    // Use the opening price of the first regular-session 5-minute candle,
    // never yesterday's closing price or a premarket trade.
    let regularMinute=null;
    try{
     const formatted=new Intl.DateTimeFormat('en-US',{timeZone:timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(timestamp*1000));
     regularMinute=Number(formatted.find(p=>p.type==='hour')?.value)*60+Number(formatted.find(p=>p.type==='minute')?.value);
    }catch{}
    const open=Number(opens[i]);
    if(regularMinute!==null&&regularMinute>=570&&regularMinute<960&&Number.isFinite(open)&&open>0&&regularMinute<firstRegularBarMinute){
     firstRegularBarMinute=regularMinute;openingPrice=open;openingDay=dateKey;
    }
    const high=positive(highs[i]),low=positive(lows[i]);
    if(high!==null)dayHigh=dayHigh===null?high:Math.max(dayHigh,high);
    if(low!==null)dayLow=dayLow===null?low:Math.min(dayLow,low);
    points.push(close);
   }
   const stride=Math.max(1,Math.ceil(points.length/36));
   const series=points.filter((_,i)=>i%stride===0||i===points.length-1).slice(-44).map(x=>Number(x.toFixed(4)));
   let state=String(meta?.marketState||'UNKNOWN').toUpperCase().slice(0,24);
   if(state==='UNKNOWN'){
    const nowSeconds=Date.now()/1000;
    const regular=meta?.currentTradingPeriod?.regular;
    const sinceQuote=nowSeconds-Number(meta?.regularMarketTime||0);
    if(regular?.start&&regular?.end){
     if(nowSeconds>=regular.start&&nowSeconds<=regular.end&&sinceQuote>=0&&sinceQuote<20*60)state='REGULAR';
     else if(nowSeconds>regular.end||nowSeconds<regular.start)state='CLOSED';
    }
   }
   // chartPreviousClose on a five-day request can refer to the day before
   // the entire range, not yesterday. Prefer an explicit regular close or
   // the last candle of the immediately preceding observed session.
   const previous=positive(meta?.regularMarketPreviousClose)??previousSessionClose;
   const quote={symbol,name:String(meta?.shortName||meta?.longName||symbol).slice(0,80),price,previous,openPrice:openingPrice,openingDay,dayHigh:positive(meta?.regularMarketDayHigh)??dayHigh,dayLow:positive(meta?.regularMarketDayLow)??dayLow,yearHigh:positive(meta?.fiftyTwoWeekHigh),yearLow:positive(meta?.fiftyTwoWeekLow),currency:String(meta?.currency||'').slice(0,5),marketTime:meta?.regularMarketTime||null,state,chart:series,chartDay:dayKey,source:'Yahoo Finance (unofficial, may be delayed)'};
   putCache(marketCache,symbol,quote);return quote;
  }catch(error){
   const stored=marketCache.get(symbol)?.data;
   return stored?{...stored,stale:true,error:'Quote currently unavailable'}:{symbol,error:'Quote unavailable',source:'Yahoo Finance (unofficial)'};
  }
 }));
 res.json({quotes:result.map(q=>({...q,logoAvailable:knownStockLogo(q.symbol)})),updatedAt:Date.now(),disclaimer:'Market quotes may be delayed. Not suitable for trading decisions.'});
});
const espnRoot='https://site.api.espn.com/apis/site/v2/sports/football/nfl/';
const teamAliases={JAC:'JAX',WSH:'WAS',LA:'LAR',OAK:'LV'};
const nflCodes=new Set(('ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LV LAC LAR MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS').split(' '));
function espnStatus(event){
 const comp=event?.competitions?.[0]||{},status=event?.status||comp.status||{};
 const raw=String(status?.type?.state||'pre');
 return {state:raw==='in'?'live':raw==='post'?'final':'scheduled',detail:String(status?.type?.shortDetail||status?.type?.detail||'').slice(0,60),clock:String(status?.displayClock||'').slice(0,15),period:Number(status?.period)||0};
}
function brandColor(value){
  var hex=typeof value==='string'?value.replace(/^#/,''):'';
  return hex.length===6&&/^[0-9a-f]{6}$/i.test(hex)?'#'+hex.toUpperCase():null;
 }
function brandLogo(value){
  if(typeof value!=='string'||value.length>400)return '';
  return /^https:\/\/a[0-9]?\.espncdn\.com\/i\/teamlogos\/[a-z0-9_\/-]+\.(?:png|jpe?g|webp)(?:\?[a-z0-9_=&%-]+)?$/i.test(value)?value:'';
 }
function brandMetadata(team){
  team=team||{};
  return {color:brandColor(team.color),alternateColor:brandColor(team.alternateColor),logo:brandLogo(team.logo||team.logos&&team.logos[0]&&team.logos[0].href)};
 }
// Use whole-season records only; home/away splits are not overall standings.
function seasonRecord(value){
 return typeof value==='string'&&/^[0-9]{1,3}-[0-9]{1,3}(?:-[0-9]{1,3})?$/.test(value.trim())?value.trim():null;
}
function competitorRecord(competitor){
 const records=Array.isArray(competitor?.records)?competitor.records:[];
 for(const record of records){
  if(['total','overall'].includes(String(record?.type||'').toLowerCase())||String(record?.name||'').toLowerCase()==='overall'){
   const summary=seasonRecord(record.summary);if(summary)return summary;
  }
 }
 return null;
}
function standingsRecords(root,aliases){
 const result=Object.create(null);
 function walk(node,depth=0){
  if(!node||typeof node!=='object'||depth>12)return;
  if(Array.isArray(node)){for(const child of node)walk(child,depth+1);return}
  if(Array.isArray(node.standings?.entries)){
   for(const entry of node.standings.entries){
    const code=aliases[entry.team?.abbreviation]||entry.team?.abbreviation;
    if(!/^[A-Z]{2,4}$/.test(code||''))continue;
    const stats=Array.isArray(entry.stats)?entry.stats:[];
    const record=stats.find(x=>['overall','record','winsLosses'].includes(x.name));
    const printed=seasonRecord(record?.displayValue);
    const number=name=>stats.find(x=>x.name===name)?.value;
    const wins=number('wins'),losses=number('losses'),ties=number('ties');
    if(printed)result[code]=printed;
    else if([wins,losses].every(n=>Number.isInteger(n)&&n>=0&&n<=999))
     result[code]=wins+'-'+losses+(Number.isInteger(ties)&&ties>0&&ties<=999?'-'+ties:'');
   }
  }
  for(const [key,value] of Object.entries(node))if(key!=='entries')walk(value,depth+1);
 }
 walk(root);return result;
}
function fillGameBrand(game,team,profile,record,records={}){
 if(!game)return game;
 const extra=brandMetadata(profile);
 return {...game,teams:game.teams.map(side=>{
  const selected=side.abbr===team;
  return {...side,record:seasonRecord(side.record)||seasonRecord(records[side.abbr])||(selected?seasonRecord(record):null),
   ...(selected?{color:side.color||extra.color,alternateColor:side.alternateColor||extra.alternateColor,logo:side.logo||extra.logo}:{})};
 })};
}
function espnMatch(event,team){
 const comp=event?.competitions?.[0];if(!comp)return null;
 const sides=(comp.competitors||[]).map(c=>({abbr:teamAliases[String(c.team?.abbreviation||'')]||String(c.team?.abbreviation||''),name:String(c.team?.displayName||''),score:c.score==null||event?.status?.type?.state==='pre'?null:(()=>{const n=Number(typeof c.score==='object'?c.score.value??c.score.displayValue:c.score);return Number.isFinite(n)?n:null})(),home:c.homeAway==='home',winner:c.winner===true,...brandMetadata(c.team),record:competitorRecord(c)}));
 if(sides.length<2||!sides.some(x=>x.abbr===team))return null;
 const status=espnStatus(event);
 return {id:String(event.id||''),date:event.date,opponent:sides.find(x=>x.abbr!==team)?.name||'',teams:sides,status,
  ...(status.state==='live'?{timeouts:nflTimeoutSnapshot([comp.situation],status.period,event.season?.type)}:{})};
}
const nflTeamFallback=[{"code":"ARI","name":"Arizona Cardinals"},{"code":"ATL","name":"Atlanta Falcons"},{"code":"BAL","name":"Baltimore Ravens"},{"code":"BUF","name":"Buffalo Bills"},{"code":"CAR","name":"Carolina Panthers"},{"code":"CHI","name":"Chicago Bears"},{"code":"CIN","name":"Cincinnati Bengals"},{"code":"CLE","name":"Cleveland Browns"},{"code":"DAL","name":"Dallas Cowboys"},{"code":"DEN","name":"Denver Broncos"},{"code":"DET","name":"Detroit Lions"},{"code":"GB","name":"Green Bay Packers"},{"code":"HOU","name":"Houston Texans"},{"code":"IND","name":"Indianapolis Colts"},{"code":"JAX","name":"Jacksonville Jaguars"},{"code":"KC","name":"Kansas City Chiefs"},{"code":"LV","name":"Las Vegas Raiders"},{"code":"LAC","name":"Los Angeles Chargers"},{"code":"LAR","name":"Los Angeles Rams"},{"code":"MIA","name":"Miami Dolphins"},{"code":"MIN","name":"Minnesota Vikings"},{"code":"NE","name":"New England Patriots"},{"code":"NO","name":"New Orleans Saints"},{"code":"NYG","name":"New York Giants"},{"code":"NYJ","name":"New York Jets"},{"code":"PHI","name":"Philadelphia Eagles"},{"code":"PIT","name":"Pittsburgh Steelers"},{"code":"SEA","name":"Seattle Seahawks"},{"code":"SF","name":"San Francisco 49ers"},{"code":"TB","name":"Tampa Bay Buccaneers"},{"code":"TEN","name":"Tennessee Titans"},{"code":"WAS","name":"Washington Commanders"}];
app.get('/public/nfl/teams',async(_req,res)=>{
 const old=fresh(nflCache,'teams',24*3600000);
 if(old)return res.json(old);
 try{
  const data=await publicJSON(espnRoot+'teams?limit=40');
  const teams=(data.sports?.[0]?.leagues?.[0]?.teams||[]).map(t=>t.team||t)
   .filter(t=>nflCodes.has(teamAliases[t.abbreviation]||String(t.abbreviation||'')))
   .map(t=>({id:String(t.id||''),code:teamAliases[t.abbreviation]||t.abbreviation,name:t.displayName,logo:t.logos?.[0]?.href||''}))
   .sort((a,b)=>a.name.localeCompare(b.name));
  if(!teams.length)throw Error('Teams missing');
  const result={teams};putCache(nflCache,'teams',result);res.json(result);
 }catch(e){console.warn('ESPN team list unavailable; using NFL team names:',e.message);res.json({teams:nflTeamFallback,stale:true})}
});
// ESPN supplies game situation in different places depending on game state
// and feed version. Prefer the official current situation, then the reported
// end-of-play state; never compute a new down or ball location from yardage.
function nflSituation(summary,competition,currentDrive,lastPlay,coreSituation){
 const direct=[coreSituation,competition?.situation,summary?.situation,summary?.header?.situation,
  summary?.boxscore?.situation,summary?.gameInfo?.situation];
 const latest=(currentDrive?.plays||[]).at(-1)||lastPlay||{};
 const recent=(summary?.plays||[]).at(-1)||{};
 const candidates=[
  ...direct.map(s=>({s,source:'current situation'})),
  {s:latest?.end,source:'last play end'},
  {s:recent?.end,source:'last play end'},
  {s:latest?.start,source:'last play start'},
  {s:recent?.start,source:'last play start'}
 ];
 const clean=v=>typeof v==='string'?v.replace(/&amp;/g,'&').trim():'';
 const spotFromText=t=>{
  const m=clean(t).match(/\b(?:at\s+)?([A-Z]{2,4}\s+-?\d{1,2}|midfield)\b/i);
  return m?m[1].replace(/^at\s+/i,''):'';
 };
 const downWord=n=>['','1st','2nd','3rd','4th'][Number(n)]||'';
 for(const {s,source} of candidates){
  if(!s||typeof s!=='object')continue;
  let text=clean(s.downDistanceText||s.shortDownDistanceText||s.text);
  const down=Number(s.down)||0;
  const distance=s.distance??s.yardsToGo;
  const yardText=clean(s.possessionText||s.fieldPositionText||s.yardLineText||s.spot);
  let fieldPosition=spotFromText(text)||spotFromText(yardText);
  if(!text&&down>=1&&down<=4&&distance!==undefined&&distance!==null){
   const num=Number(distance);
   if(Number.isFinite(num)&&num>=0&&num<=99)text=downWord(down)+' & '+(s.goalToGo===true?'Goal':num);
  }
  text=text.replace(/\b(and)\b/i,'&');
  if(!fieldPosition&&s.yardLine!==undefined&&s.team?.abbreviation){
   const num=Number(s.yardLine);
   if(Number.isInteger(num)&&num>=0&&num<=50)fieldPosition=String(s.team.abbreviation).toUpperCase()+' '+num;
  }
  // A play's "start" describes the preceding snap, not necessarily where
  // the ball is now. Never advertise that as the current down.
  if(source==='last play start')continue;
  if(text||fieldPosition){
   const parts=text.match(/^((?:1st|2nd|3rd|4th)\s*(?:&|and)\s*(?:Goal|\d+))(?:\s+at\s+(.+))?$/i);
   const downDistance=parts?parts[1].replace(/\band\b/i,'&'):text;
   if(parts?.[2]&&!fieldPosition)fieldPosition=clean(parts[2]);
   return {downDistance:downDistance.slice(0,80),fieldPosition:fieldPosition.slice(0,40),
    situationSource:source};
  }
 }
 return {downDistance:'',fieldPosition:'',situationSource:'unavailable'};
}
// Resolve the offense from the event's two competitors. ESPN can return an
// abbreviation, a numeric team ID, or a core API team reference. A labeled
// yardline (e.g. SEA 39) names field territory, not necessarily possession.
function nflPossession(competition,currentDrive,coreSituation,summary){
 const competitors=competition.competitors||[];
 const resolve=raw=>{
  if(raw==null)return '';
  const values=typeof raw==='object'?[raw.abbreviation,raw.id,raw.team?.abbreviation,raw.team?.id,raw.$ref,raw.team?.$ref]:[raw];
  for(const value of values){
   if(typeof value!=='string'&&typeof value!=='number')continue;
   const text=String(value).trim(),ref=text.match(/\/teams\/(\d+)(?:[/?#]|$)/i);
   const key=(ref?ref[1]:text).toUpperCase();
   if(!key)continue;
   const match=competitors.find(c=>String(c.team?.abbreviation||'').toUpperCase()===key||
    String(c.team?.id||c.id||'')===key);
   if(match)return String(match.team?.abbreviation||'').toUpperCase();
  }
  return '';
 };
 const sources=[coreSituation,competition.situation,summary?.situation,summary?.header?.situation,
  summary?.boxscore?.situation,summary?.gameInfo?.situation];
 const declared=sources.flatMap(x=>[x?.possession,x?.possessionTeam,x?.possessionTeamId]).filter(x=>x!=null&&x!=='');
 for(const raw of declared){
  const team=resolve(raw);
  if(team)return {team,source:'event situation'};
 }
 // A current, unfinished drive is a useful fallback only when the event
 // has not explicitly supplied possession. Never borrow a previous drive
 // or infer possession from the side of the field.
 if(!declared.length&&currentDrive?.isComplete!==true&&
  (!currentDrive?.result||/^in progress$/i.test(String(currentDrive.result)))){
  const team=resolve(currentDrive?.team);
  if(team)return {team,source:'current drive'};
 }
 return {team:'',source:'unavailable'};
}
function nflReportedInt(value,min,max){
 if(typeof value!=='number'&&(typeof value!=='string'||!/^[-]?\d+$/.test(value.trim())))return null;
 const n=Number(value);return Number.isInteger(n)&&n>=min&&n<=max?n:null;
}
// Site scoreboard uses numeric homeTimeouts/awayTimeouts; Core may nest
// timeoutsRemainingCurrent. A missing/invalid count is not zero.
function nflTimeoutSnapshot(sources,period,seasonType){
 const p=nflReportedInt(period,1,20),season=nflReportedInt(seasonType,1,3);
 const limit=p===null?null:p<=4?3:season===2?2:season===3?3:null;
 const count=side=>{
  for(const source of sources){
   const raw=source?.[side+'Timeouts'];
   const value=nflReportedInt(raw&&typeof raw==='object'?raw.timeoutsRemainingCurrent:raw,0,limit??3);
   if(value!==null)return value;
  }
  return null;
 };
 return {away:count('away'),home:count('home'),limit};
}
function nflDriveNumbers(d){
 const desc=String(d?.description||d?.summary||'');
 const totals=desc.match(/\b(\d+)\s+plays?\s*,\s*(-?\d+)\s+yards?\b/i);
 return {
  plays:nflReportedInt(d?.offensivePlays??d?.playCount??(Array.isArray(d?.plays)?null:d?.plays),0,200)??nflReportedInt(totals?.[1],0,200)??(Array.isArray(d?.plays)?nflReportedInt(d.plays.length,0,200):null),
  yards:nflReportedInt(d?.yards,-100,100)??nflReportedInt(totals?.[2],-100,100)
 };
}
function nflCurrentDrive(competition,drive,possession){
 if(!possession||!drive||nflPossession({competitors:competition.competitors},drive,null,null).team!==possession)return null;
 return {team:possession,description:String(drive.description||drive.summary||'').slice(0,120),...nflDriveNumbers(drive),result:String(drive.result||'').slice(0,80)};
}
function nflStatusLabel(status){
 const name=String(status?.type?.name||status?.type?.description||'').toUpperCase();
 return /HALFTIME/.test(name)?'Halftime':/END_PERIOD|END_QUARTER/.test(name)?'End of Q'+String(Number(status?.period)||'?'):/OVERTIME/.test(name)?'Overtime':/FINAL/.test(name)?'Final':String(status?.type?.detail||status?.type?.shortDetail||'').slice(0,90);
}
// Renderable field coordinates are absolute from the AWAY team's own goal
// line (0) toward the HOME goal line (100). Only labeled team yardlines or
// midfield are accepted. Never use an unlabeled numeric yardline.
function nflFieldPosition(situation,competition,possession){
 const teams=(competition.competitors||[]).map(c=>({
  code:String(c.team?.abbreviation||'').toUpperCase(),
  home:c.homeAway==='home'
 }));
 const away=teams.find(t=>!t.home)?.code||'';
 const home=teams.find(t=>t.home)?.code||'';
 if(!away||!home||away===home)return null;
 const raw=String(situation.fieldPosition||'').trim().toUpperCase();
 let yards=null;
 if(raw==='MIDFIELD')yards=50;
 else{
  const m=raw.match(/^([A-Z]{2,4})\s+(\d{1,2})$/);
  if(!m)return null;
  const n=Number(m[2]);
  if(n<0||n>50)return null;
  if(m[1]===away)yards=n;
  else if(m[1]===home)yards=100-n;
  else return null;
 }
 possession=possession===away||possession===home?possession:'';
 const down=String(situation.downDistance||'');
 const dist=down.match(/\b(?:1st|2nd|3rd|4th)\s*&\s*(\d{1,2})\b/i);
 // First-down line is only directional when the offense is identified.
 let firstDownYards=null;
 if(possession&&dist){
  const n=Number(dist[1]);
  const x=yards+(possession===away?n:-n);
  if(n>0&&x>0&&x<100)firstDownYards=x;
 }
 return {away,home,yards,spot:raw,possession,firstDownYards,
  source:String(situation.situationSource||'').slice(0,40)};
}
// Live NFL game details for browser and native TV clients.
// Mirrors ESPN's *reported* clock, never guesses elapsed game seconds.
const nflLiveCache=new Map();
app.get('/public/nfl/live',async(req,res)=>{
 const eventId=String(req.query.eventId||'');
 if(!/^\d{1,15}$/.test(eventId))return res.status(400).json({error:'A valid NFL event ID is required'});
 const cached=nflLiveCache.get(eventId);
 if(cached&&Date.now()-cached.saved<12000)return res.json(cached.value);
 try{
  const [summaryResult,coreResult]=await Promise.allSettled([
   publicJSON(espnRoot+'summary?event='+encodeURIComponent(eventId),12000),
   publicJSON('https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/'+encodeURIComponent(eventId)+'/competitions/'+encodeURIComponent(eventId)+'/situation',8500)
  ]);
  if(summaryResult.status!=='fulfilled')throw summaryResult.reason;
  const summary=summaryResult.value;
  const coreSituation=coreResult.status==='fulfilled'?coreResult.value:null;
  const competition=summary?.header?.competitions?.[0]||{};
  const currentDrive=summary?.drives?.current||{};
  const lastDrive=(summary?.drives?.previous||[]).slice(-1)[0]||{};
  const plays=currentDrive.plays||lastDrive.plays||[];
  const lastPlay=plays[plays.length-1]||{};
  // Previous-drive plays may be shown as the latest description, but they
  // must not place the CURRENT ball on the field.
  const hasCurrentDrive=Array.isArray(currentDrive.plays)&&currentDrive.plays.length>0;
  const situation=nflSituation(summary,competition,currentDrive,hasCurrentDrive?lastPlay:null,coreSituation);
  const offense=nflPossession(competition,currentDrive,coreSituation,summary);
  const possession=offense.team;
  const field=nflFieldPosition(situation,competition,possession);
  const competitors=competition.competitors||[];
  const lastScoring=lastPlay&&Number(lastPlay.scoreValue)>0?lastPlay:null;
  const scoringDescription=String(lastScoring?.type?.text||lastScoring?.text||'').toLowerCase();
  const scoreType=!lastScoring?'':/touchdown/.test(scoringDescription)?'touchdown':
   /field goal/.test(scoringDescription)?'field_goal':/safety/.test(scoringDescription)?'safety':
   /extra point|\bpat\b/.test(scoringDescription)?'extra_point':
   /two.point|2.point/.test(scoringDescription)?'two_point':'';
  const playTeamID=String(lastScoring?.team?.id||'');
  const scoreTeam=competitors.find(c=>String(c.team?.id||c.id)===playTeamID)?.team?.abbreviation||'';
  const drive=nflCurrentDrive(competition,currentDrive,possession);
  const statusLabel=nflStatusLabel(competition.status);
  // Only expose a real, explicitly reported play-clock snapshot.
  const playClock=nflReportedInt(coreSituation?.playClock??competition.situation?.playClock,0,40);
  const raw=competition.status||summary?.header?.competitions?.[0]?.status||{};
  const state=String(raw.type?.state||'pre');
  const live=state==='in';
  const value={
   eventId,live,updatedAt:Date.now(),
   period:Number(raw.period)||0,
   clock:live?String(raw.displayClock||'').slice(0,16):'',
   downDistance:live?situation.downDistance:'',
   fieldPosition:live?situation.fieldPosition:'',
   situationSource:live?situation.situationSource:'',
   field:live?field:null,
   possession:live?possession:'',
   possessionSource:live?offense.source:'',
   playClock:live?playClock:null,
   timeouts:live?nflTimeoutSnapshot([coreSituation,competition.situation,summary.situation,summary.header?.situation],raw.period,summary.header?.season?.type):null,
   drive:live?drive:null,
   statusLabel,
   scoring:live&&scoreType&&scoreTeam?{playId:String(lastScoring.id||''),kind:scoreType,team:String(scoreTeam).toUpperCase()}:null,
   lastPlay:live?String(lastPlay.text||situation.lastPlay?.text||'').slice(0,320):'',
   playId:live?String(lastPlay.id||'').slice(0,30):'',
   source:'ESPN game summary'
  };
  nflLiveCache.set(eventId,{saved:Date.now(),value});
  if(nflLiveCache.size>40)nflLiveCache.delete(nflLiveCache.keys().next().value);
  res.json(value);
 }catch(error){
  console.warn('NFL live detail unavailable:',error.message);
  if(cached)return res.json({...cached.value,stale:true});
  res.status(502).json({error:'Live play details temporarily unavailable'});
 }
});
app.get('/public/nfl',async(req,res)=>{
 let team=String(req.query.team||'SEA').toUpperCase();
 team=teamAliases[team]||team;
 if(!nflCodes.has(team))return res.status(400).json({error:'Unknown NFL team'});
 // Live games use a lightweight scoreboard-only refresh (~12 seconds) so
 // multiple Apple TVs do not repeatedly fetch standings and season schedules.
 const liveCache=nflCache.get('team:'+team);
 if(liveCache?.data?.game?.status?.state==='live'){
  if(Date.now()-liveCache.saved<12000)return res.json(liveCache.data);
  try{
   const board=await publicJSON(espnRoot+'scoreboard?limit=100',10000);
   const game=(board.events||[]).find(e=>String(e.id)===String(liveCache.data.game?.id));
   if(game){
    const updated=espnMatch(game,team);
    if(updated&&updated.teams?.some(t=>t.score!==null&&t.score!==undefined)){
     const next={...liveCache.data,game:updated,isLive:updated.status?.state==='live',updatedAt:Date.now()};
     putCache(nflCache,'team:'+team,next);
     return res.json(next);
    }
   }
  }catch(err){console.warn('Quick live NFL refresh unavailable:',err.message)}
  // Keep the known game visible, but identify the last report as delayed.
  if(Date.now()-liveCache.saved<60000)return res.json({...liveCache.data,stale:true});
 }
 const old=fresh(nflCache,'team:'+team,60000);
 if(old)return res.json(old);
 try{
  const [teamResult,scheduleResult,standingsResult,scoreboardResult]=await Promise.allSettled([
   publicJSON(espnRoot+'teams/'+encodeURIComponent(team)),
   publicJSON(espnRoot+'teams/'+encodeURIComponent(team)+'/schedule'),
   publicJSON('https://site.api.espn.com/apis/v2/sports/football/nfl/standings'),
   publicJSON(espnRoot+'scoreboard?limit=100')
  ]);
  // A team-profile request is optional. ESPN sometimes serves the scoreboard
  // while rejecting individual /teams/:code pages; show available game data.
  const tm=teamResult.status==='fulfilled'?(teamResult.value.team||{}):{};
  const boards=scoreboardResult.status==='fulfilled'?(scoreboardResult.value.events||[]):[];
  const scheduleEvents=scheduleResult.status==='fulfilled'?(scheduleResult.value.events||[]):[];
  if(!Object.keys(tm).length&&!boards.length&&!scheduleEvents.length&&standingsResult.status!=='fulfilled'){
   const failures=[teamResult,scheduleResult,standingsResult,scoreboardResult].map((r,i)=>r.status==='rejected'?['team','schedule','standings','scoreboard'][i]+': '+String(r.reason?.message||r.reason):'').filter(Boolean);
   console.error('NFL ESPN feeds all unavailable for '+team+': '+failures.join('; '));
   throw Error('All NFL sources unavailable');
  }
  const boardEntry=boards.flatMap(ev=>ev.competitions?.[0]?.competitors||[]).find(c=>(teamAliases[c.team?.abbreviation]||c.team?.abbreviation)===team);
  const teamLabel=tm.displayName||boardEntry?.team?.displayName||team;
  const teamLogo=tm.logos?.[0]?.href||boardEntry?.team?.logo||('https://a.espncdn.com/i/teamlogos/nfl/500/'+team.toLowerCase()+'.png');
  const details=tm.record?.items||[];
  const overall=details.find(r=>r.type==='total'||String(r.name||'').toLowerCase()==='overall')||details[0]||{};
  const stat=n=>overall.stats?.find(x=>x.name===n)?.value;
  const boardRecord=(boardEntry?.records||[]).find(r=>r.type==='total'||r.name==='overall')?.summary||(boardEntry?.records||[])[0]?.summary;
  const summary=overall.summary||boardRecord||([stat('wins'),stat('losses'),stat('ties')].every(x=>x!==undefined&&Number.isFinite(Number(x)))?[stat('wins'),stat('losses'),stat('ties')].join('-'):'Record unavailable');
  const events=scheduleResult.status==='fulfilled'?(scheduleResult.value.events||[]):[];
  const games=events.map(e=>espnMatch(e,team)).filter(Boolean).sort((a,b)=>new Date(a.date)-new Date(b.date));
  const scoreboardGames=scoreboardResult.status==='fulfilled'?(scoreboardResult.value.events||[]).map(e=>espnMatch(e,team)).filter(Boolean):[];
  const now=Date.now(),live=scoreboardGames.find(g=>g.status.state==='live')||games.find(g=>g.status.state==='live');
  const next=[...scoreboardGames,...games].filter(g=>g.status.state==='scheduled'&&new Date(g.date).getTime()>=now-12*3600000).sort((a,b)=>new Date(a.date)-new Date(b.date))[0];
  const last=[...scoreboardGames,...games].filter(g=>g.status.state==='final').sort((a,b)=>new Date(b.date)-new Date(a.date))[0];
  let division='',divisionRank=null,conferenceRank=null;
  if(standingsResult.status==='fulfilled'){
   const root=standingsResult.value;
   function scan(node,parents=[],depth=0){
    if(depth>12||!node||typeof node!=='object')return null;
    if(Array.isArray(node)){for(const x of node){const found=scan(x,parents,depth+1);if(found)return found}return null}
    const group=String(node.name||node.abbreviation||node.shortName||'');
    const trail=group?parents.concat(group):parents;
    if(Array.isArray(node.standings?.entries)){
     const found=node.standings.entries.find(x=>(teamAliases[x.team?.abbreviation]||x.team?.abbreviation)===team);
     if(found)return {entry:found,parents:trail};
    }
    for(const [key,value] of Object.entries(node)){
     if(key==='entries')continue;
     if(value&&typeof value==='object'){
      const found=scan(value,trail,depth+1);if(found)return found;
     }
    }
    return null;
   }
   const found=scan(root);
   if(found){
    const stats=found.entry.stats||[];
    const value=(...names)=>{const x=stats.find(q=>names.includes(q.name)||names.includes(q.abbreviation));return x?.displayValue??x?.value??null};
    division=found.parents.find(p=>/AFC|NFC/.test(p))||found.parents.at(-1)||'';
    divisionRank=value('divisionRank','divisionStanding');
    conferenceRank=value('conferenceRank','playoffSeed');
   }
  }
  const result={team,teamName:String(teamLabel),logo:teamLogo,record:String(summary),division,divisionRank,conferenceRank,
   game:fillGameBrand(live||(last&&now-new Date(last.date).getTime()<30*3600000?last:null)||next||last||null,team,tm,summary,standingsRecords(standingsResult.status==='fulfilled'?standingsResult.value:null,teamAliases)),isLive:Boolean(live),seasonKnown:scheduleResult.status==='fulfilled',updatedAt:Date.now(),source:'ESPN public scores (unofficial)'};
  putCache(nflCache,'team:'+team,result);res.json(result);
 }catch(e){
  console.error('NFL feed for '+team+' failed:',e.message);
  const stale=nflCache.get('team:'+team)?.data;
  if(stale)return res.json({...stale,stale:true});
  res.status(502).json({error:'NFL data currently unavailable. Please retry later.'});
 }
});


// MLB team tracker, using the same read-only ESPN backend and caching model as NFL.
// MLB can be out of season; no stale score is described as live.
const mlbRoot='https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/';
const mlbFallback=[
 ['ARI','Arizona Diamondbacks'],['ATL','Atlanta Braves'],['BAL','Baltimore Orioles'],['BOS','Boston Red Sox'],
 ['CHC','Chicago Cubs'],['CHW','Chicago White Sox'],['CIN','Cincinnati Reds'],['CLE','Cleveland Guardians'],
 ['COL','Colorado Rockies'],['DET','Detroit Tigers'],['HOU','Houston Astros'],['KC','Kansas City Royals'],
 ['LAA','Los Angeles Angels'],['LAD','Los Angeles Dodgers'],['MIA','Miami Marlins'],['MIL','Milwaukee Brewers'],
 ['MIN','Minnesota Twins'],['NYM','New York Mets'],['NYY','New York Yankees'],['ATH','Athletics'],
 ['PHI','Philadelphia Phillies'],['PIT','Pittsburgh Pirates'],['SD','San Diego Padres'],['SF','San Francisco Giants'],
 ['SEA','Seattle Mariners'],['STL','St. Louis Cardinals'],['TB','Tampa Bay Rays'],['TEX','Texas Rangers'],
 ['TOR','Toronto Blue Jays'],['WSH','Washington Nationals']
].map(([code,name])=>({code,name}));
const mlbCodes=new Set(mlbFallback.map(x=>x.code));
const mlbAliases={OAK:'ATH',CWS:'CHW',WAS:'WSH',AZ:'ARI'};
function parseMlbEvent(event,code){
 const competition=event?.competitions?.[0];if(!competition)return null;
 const teams=(competition.competitors||[]).map(c=>{
  const abbr=mlbAliases[c.team?.abbreviation]||c.team?.abbreviation||'';
  const state=event.status?.type?.state||competition.status?.type?.state||'pre';
  const raw=c.score,score=raw==null?null:Number(typeof raw==='object'?raw.value??raw.displayValue:raw);
  return {abbr,name:String(c.team?.displayName||abbr),home:c.homeAway==='home',
   score:state==='pre'||!Number.isFinite(score)?null:score,...brandMetadata(c.team),record:competitorRecord(c)};
 });
 if(teams.length!==2||!teams.some(c=>c.abbr===code))return null;
 const status=event.status||competition.status||{};
 const state=String(status.type?.state||'pre');
 return {id:String(event.id||''),date:event.date,teams,status:{
  state:state==='in'?'live':state==='post'?'final':'scheduled',
  detail:String(status.type?.shortDetail||status.type?.detail||'').slice(0,70),
  period:Number(status.period)||0,clock:String(status.displayClock||''),
  inningHalf:String(competition.situation?.description||'').slice(0,70)
 }};
}
app.get('/public/mlb/teams',async(_req,res)=>{
 const old=fresh(nflCache,'mlb:teams',24*3600000);
 if(old)return res.json(old);
 try{
  const data=await publicJSON(mlbRoot+'teams?limit=40');
  const teams=(data.sports?.[0]?.leagues?.[0]?.teams||[]).map(t=>t.team||t)
   .filter(t=>mlbCodes.has(mlbAliases[t.abbreviation]||t.abbreviation))
   .map(t=>({code:mlbAliases[t.abbreviation]||t.abbreviation,name:t.displayName,logo:t.logos?.[0]?.href||''}))
   .sort((a,b)=>a.name.localeCompare(b.name));
  if(!teams.length)throw Error('No MLB teams returned');
  const result={teams};putCache(nflCache,'mlb:teams',result);res.json(result);
 }catch(e){res.json({teams:mlbFallback,stale:true})}
});
// Live MLB diamond for the web Sports card and Game Day overlay.
// ESPN's scoreboard situation has the base occupancy, B/S/O count and latest play.
// Nullable values distinguish a missing upstream field from an empty base.
const mlbLiveCache=new Map();
function mlbLiveSituation(board,summary,eventId){
 const b=board?.competitions?.[0]||{},c=summary?.header?.competitions?.[0]||{};
 const active=b?.situation||c?.situation||summary?.situation||{};
 const firstPresent=Object.prototype.hasOwnProperty.call(active,'onFirst');
 const secondPresent=Object.prototype.hasOwnProperty.call(active,'onSecond');
 const thirdPresent=Object.prototype.hasOwnProperty.call(active,'onThird');
 const numeric=(v,max)=>v!==undefined&&v!==null&&Number.isInteger(Number(v))&&Number(v)>=0&&Number(v)<=max?Number(v):null;
 const gameStatus=board?.status||b.status||c.status||{};
 const st=String(gameStatus?.type?.state||'');
 const halfText=String(gameStatus?.type?.shortDetail||gameStatus?.type?.detail||'');
 const last=(summary?.plays||[]).at(-1)||{};
 const recent=active.lastPlay||{};
 const half=/\btop\b/i.test(halfText)?'Top':/\bbot(?:tom)?\b/i.test(halfText)?'Bottom':
   ['Top','Bottom'].includes(last.period?.type)?last.period.type:'';
 const playerName=x=>String(x?.athlete?.displayName||x?.athlete?.shortName||'').slice(0,75);
 const value={
  eventId,live:st==='in',updatedAt:Date.now(),
  inning:numeric(gameStatus.period,30),
  half,balls:numeric(active.balls,4),strikes:numeric(active.strikes,3),outs:numeric(active.outs,3),
  bases:{first:firstPresent?active.onFirst===true:null,
   second:secondPresent?active.onSecond===true:null,
   third:thirdPresent?active.onThird===true:null},
  batter:playerName(active.batter),pitcher:playerName(active.pitcher),
  latestPlay:String(recent.text||last.text||'').slice(0,360),
  scoring:(()=>{const play=[last,recent].find(p=>p?.id&&(p.scoringPlay===true||Number(p.scoreValue)>0));if(!play)return null;const competitors=c.competitors||b.competitors||[];const team=competitors.find(t=>String(t.team?.id)===String(play.team?.id))?.team?.abbreviation||play.team?.abbreviation;return team?{playId:String(play.id).slice(0,40),team:String(team).toUpperCase(),kind:/\bhomers?\b|home run/i.test(String(play.text||''))?'home_run':'run'}:null})(),
  source:'ESPN public MLB scoreboard'
 };
 if(value.live!==true){
  value.bases={first:null,second:null,third:null};
 }
 return value;
}
app.get('/public/mlb/live',async(req,res)=>{
 const id=String(req.query.eventId||'');
 if(!/^\d{1,15}$/.test(id))return res.status(400).json({error:'Valid MLB event ID required'});
 const cached=mlbLiveCache.get(id);
 if(cached&&Date.now()-cached.savedAt<12000)return res.json(cached.data);
 try{
  const results=await Promise.allSettled([
   publicJSON(mlbRoot+'scoreboard?limit=100',12000),
   publicJSON(mlbRoot+'summary?event='+encodeURIComponent(id),12000)
  ]);
  const boards=results[0].status==='fulfilled'?results[0].value?.events||[]:[];
  const board=boards.find(e=>String(e.id)===id);
  const summary=results[1].status==='fulfilled'?results[1].value:null;
  if(!board&&!summary)throw Error('Scoreboard and summary unavailable');
  const data=mlbLiveSituation(board,summary,id);
  mlbLiveCache.set(id,{savedAt:Date.now(),data});
  if(mlbLiveCache.size>40)mlbLiveCache.delete(mlbLiveCache.keys().next().value);
  return res.json(data);
 }catch(e){
  if(cached)return res.json({...cached.data,stale:true});
  console.warn('MLB live situation unavailable:',e.message);
  res.status(502).json({error:'MLB live situation temporarily unavailable'});
 }
});
app.get('/public/mlb',async(req,res)=>{
 const code=mlbAliases[String(req.query.team||'SEA').toUpperCase()]||String(req.query.team||'SEA').toUpperCase();
 if(!mlbCodes.has(code))return res.status(400).json({error:'Unknown MLB team'});
 const key='mlb:team:'+code;
 const old=fresh(nflCache,key,60000);
 if(old)return res.json(old);
 try{
  const now=Date.now(),year=new Date().getFullYear();
  const [profileResult,scheduleResult,scoreboardResult,standingsResult]=await Promise.allSettled([
   publicJSON(mlbRoot+'teams/'+encodeURIComponent(code)),
   publicJSON(mlbRoot+'teams/'+encodeURIComponent(code)+'/schedule'),
   publicJSON(mlbRoot+'scoreboard?limit=100'),
   publicJSON('https://site.api.espn.com/apis/v2/sports/baseball/mlb/standings')
  ]);
  const profile=profileResult.status==='fulfilled'?profileResult.value.team||{}:{};
  const boards=scoreboardResult.status==='fulfilled'?scoreboardResult.value.events||[]:[];
  const scheduled=scheduleResult.status==='fulfilled'?scheduleResult.value.events||[]:[];
  if(!Object.keys(profile).length&&!boards.length&&!scheduled.length&&standingsResult.status!=='fulfilled')throw Error('MLB sources unavailable');
  const boardEntry=boards.flatMap(x=>x.competitions?.[0]?.competitors||[])
   .find(t=>(mlbAliases[t.team?.abbreviation]||t.team?.abbreviation)===code);
  const games=[...boards,...scheduled].map(e=>parseMlbEvent(e,code)).filter(Boolean);
  const live=games.find(g=>g.status.state==='live');
  const next=games.filter(g=>g.status.state==='scheduled'&&new Date(g.date).getTime()>=now-3600000)
   .sort((a,b)=>new Date(a.date)-new Date(b.date))[0];
  const last=games.filter(g=>g.status.state==='final')
   .sort((a,b)=>new Date(b.date)-new Date(a.date))[0];
  const recentFinal=last&&now-new Date(last.date).getTime()<30*3600000?last:null;
  let division='',divisionRank=null,standingsRecord='';
  if(standingsResult.status==='fulfilled'){
   const root=standingsResult.value;
   const walk=(node,trail=[],depth=0)=>{
    if(!node||typeof node!=='object'||depth>12)return null;
    if(Array.isArray(node)){for(const item of node){const found=walk(item,trail,depth+1);if(found)return found}return null}
    const title=String(node.name||node.shortName||'');
    const path=title?[...trail,title]:trail;
    if(Array.isArray(node.standings?.entries)){
     const found=node.standings.entries.find(x=>(mlbAliases[x.team?.abbreviation]||x.team?.abbreviation)===code);
     if(found)return {entry:found,path};
    }
    for(const [k,v] of Object.entries(node)){if(k==='entries'||!v||typeof v!=='object')continue;const found=walk(v,path,depth+1);if(found)return found}
    return null;
   };
   const found=walk(root);
   if(found){
    division=found.path.find(v=>/East|West|Central/i.test(v))||found.path.at(-1)||'';
    const stats=found.entry.stats||[];
    const val=(...keys)=>stats.find(v=>keys.includes(v.name)||keys.includes(v.abbreviation))?.displayValue;
    divisionRank=val('divisionRank','divisionStanding')||null;
    standingsRecord=val('overall','record','winsLosses')||'';
   }
  }
  const record=profile.record?.items?.find(v=>v.type==='total')?.summary||
   boardEntry?.records?.find(v=>v.type==='total')?.summary||
   profile.record?.items?.[0]?.summary||standingsRecord||'Record unavailable';
  const result={team:code,teamName:String(profile.displayName||boardEntry?.team?.displayName||
   mlbFallback.find(t=>t.code===code)?.name||code),
   logo:profile.logos?.[0]?.href||boardEntry?.team?.logo||'',
   record:String(record),division,divisionRank,game:fillGameBrand(live||recentFinal||next||null,code,profile,record,standingsRecords(standingsResult.status==='fulfilled'?standingsResult.value:null,mlbAliases)),isLive:Boolean(live),seasonKnown:scheduleResult.status==='fulfilled',
   offseason:!live&&!recentFinal&&!next,updatedAt:Date.now(),source:'ESPN MLB public scores (unofficial)'};
  putCache(nflCache,key,result);res.json(result);
 }catch(e){
  const previous=nflCache.get(key)?.data;
  if(previous)return res.json({...previous,stale:true});
  res.status(502).json({error:'MLB game data is temporarily unavailable.'});
 }
});

// Sports relay: an already paired/authenticated browser can share the publicly
// available scores it successfully receives with native tvOS displays.
// Memory-only cache. Never accepts credentials, scripts, or private calendar data.
const sportsRelay=new Map();
function relayCode(raw){return /^[A-Z]{2,4}$/.test(String(raw||'').toUpperCase())?String(raw).toUpperCase():''}
app.post('/public/sports/relay',(req,res)=>{
 if(dashboardRole(req)==='none')return res.status(401).json({error:'Paired display or administrator required'});
 const league=String(req.body?.league||'').toLowerCase(),team=relayCode(req.body?.team);
 if(!['nfl','mlb'].includes(league)||!team)return res.status(400).json({error:'Unsupported team or league'});
 const input=req.body?.feed;
 if(!input||typeof input!=='object'||Array.isArray(input))return res.status(400).json({error:'Missing public game details'});
 const game=input.game;
 const validGame=game&&typeof game==='object'&&!Array.isArray(game)&&/^\d{1,15}$/.test(String(game.id||''))&&
  ['live','final','scheduled'].includes(String(game.status?.state||''))&&
  Array.isArray(game.teams)&&game.teams.length===2&&game.teams.some(t=>relayCode(t.abbr)===team);
 const cleanTeam=t=>({abbr:relayCode(t.abbr),name:String(t.name||'').slice(0,75),
  ...brandMetadata(t),home:t.home===true,record:seasonRecord(t.record),score:t.score!=null&&Number.isInteger(Number(t.score))&&Number(t.score)>=0&&Number(t.score)<1000?Number(t.score):null});
 const safeGame=validGame?{
  id:String(game.id),date:String(game.date||'').slice(0,40),
  teams:game.teams.map(cleanTeam),
  status:{state:String(game.status.state),
   detail:String(game.status.detail||'').slice(0,120),
   period:Number(game.status.period)||0,clock:String(game.status.clock||'').slice(0,20)}
 }:null;
 const feed={
  team,teamName:String(input.teamName||team).slice(0,100),
  logo:/^https:\/\//.test(input.logo||'')?String(input.logo).slice(0,400):'',
  record:seasonRecord(input.record),game:safeGame,
  isLive:safeGame?.status?.state==='live',source:'Digitaloxide paired web display'
 };
 let detail=null;
 if(league==='nfl'&&safeGame?.status.state==='live'&&req.body?.detail?.live===true&&
   String(req.body.detail.eventId||'')===safeGame.id){
  const d=req.body.detail;
  const field=d.field&&typeof d.field==='object'?d.field:null;
  const teams=safeGame.teams.map(x=>x.abbr);
  const y=field==null?null:Number(field.yards);
  const marker=field&&teams.includes(relayCode(field.away))&&teams.includes(relayCode(field.home))&&
   field.away!==field.home&&Number.isFinite(y)&&y>=0&&y<=100?{
    away:relayCode(field.away),home:relayCode(field.home),yards:y,
    spot:String(field.spot||'').slice(0,30),
    firstDownYards:field.firstDownYards!=null&&Number.isFinite(Number(field.firstDownYards))&&Number(field.firstDownYards)>=0&&Number(field.firstDownYards)<=100?Number(field.firstDownYards):null
   }:null;
  detail={
   eventId:safeGame.id,live:true,updatedAt:Number(d.updatedAt)||Date.now(),
   period:Number(d.period)||0,clock:String(d.clock||'').slice(0,20),
   downDistance:String(d.downDistance||'').slice(0,80),fieldPosition:String(d.fieldPosition||'').slice(0,30),
   lastPlay:String(d.lastPlay||'').slice(0,380),field:marker,
   stale:d.stale===true
  };
 }
 const key=req.owner.id+':'+league+':'+team;
 sportsRelay.set(key,{feed,detail,time:Date.now()});
 if(sportsRelay.size>100)sportsRelay.delete(sportsRelay.keys().next().value);
 res.json({ok:true});
});
app.get('/public/sports/relay',(req,res)=>{
 if(dashboardRole(req)==='none')return res.status(401).json({error:'Pair this display to receive Sports'});
 const league=String(req.query.league||'').toLowerCase(),team=relayCode(req.query.team);
 if(!['nfl','mlb'].includes(league)||!team)return res.status(400).json({error:'Unsupported team or league'});
 const found=sportsRelay.get(req.owner.id+':'+league+':'+team);
 if(!found||Date.now()-found.time>10*60000)return res.status(404).json({error:'No recent paired browser game data'});
 return res.json({...found,updatedAt:found.time,stale:Date.now()-found.time>90000});
});

// Shared Dashboard Sync v2.5. Stored with existing AES-256-GCM encrypted
// settings in the calendar_data volume; none of the calendar/OAuth secrets are
// returned to dashboard display clients.
// Time zone belongs to the signed-in account. Profile/custom overrides are optional.
const timeZones=['UTC',...Intl.supportedValuesOf('timeZone')];
function validTimeZone(value,allowInherit=false){
 if(value==='local'||(allowInherit&&value==='inherit'))return true;
 if(typeof value!=='string'||value.length>80||!(/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+.-]+)+)$/.test(value)))return false;
 try{new Intl.DateTimeFormat('en-US',{timeZone:value});return true}catch{return false}
}
function accountTimeZone(){return validTimeZone(state.timeZone)?state.timeZone:'local'}
function effectiveTimeZone(settings){const zone=settings?.timeZone;return validTimeZone(zone,true)&&zone!=='inherit'?zone:accountTimeZone()}
app.get('/account/time-zone',guard,(_req,res)=>res.json({timeZone:accountTimeZone(),timeZones,serverTime:Date.now()}));
app.put('/account/time-zone',guard,(req,res)=>{
 const value=req.body?.timeZone;
 if(!validTimeZone(value))return res.status(400).json({error:'Choose a valid IANA time zone or Device local time'});
 state.timeZone=value;persist();res.json({timeZone:value,serverTime:Date.now()});
});
const dashboardConfigKeys=new Set([
 'timeZone',
 'dashboardTitle','dashboardSubtitle','dashboardSubtitleVisible','dashboardTitleColor','dashboardSubtitleColor','appearanceTheme','cardOpacity','cardAppearance','cardHeaderMode','widgetHeaders','plexMode','plexSlot','plexAccount','plexPlayer','plexShowPaused','plexShowSummary','plexArtworkSource','plexPoster','plexBackdrop','plexDimming','plexProgress','plexFinish','plexEpisodeArt','dashboardBackgroundColor','dashboardTextColor','dashboardAccentColor',
 'familyMessagesSkipEmpty','packageTrackingSkipEmpty','newsCategories','newsLocation','newsKeywords','newsRSSFeeds','newsRSSBranding','newsStyle','newsCategoryOrder','newsRotateSeconds','newsRefreshMinutes','newsMaxAgeHours','newsShowSource','newsShowLogo','newsShowTime','bottomStripWidgets',
 'clockInfoLeft','clockInfoRight','eventReminderEnabled','eventReminderLead','eventReminderSeconds','eventReminderStyle','eventReminderSound','notificationVolume','choreReminderSound','choreCompleteSound','familyMessageSound','eventReminderAllDay','eventReminderRepeat',
 'name','theme','format','seconds','zip','unit','place','widgets','hidden',
 'tileSizes','tvSlots','tvBrowserSlots','browserLayoutMode','browserLayoutSlots','browserLayoutSplit','tvBrowserStyle','bottomStripEnabled','bottomStripMode','bottomStripSeconds','bottomStripHeight','stockTickerStyle','stockTickerMovement','stockTickerSpeed','stockTickerCharts','stockTickerOpen','stockTickerRange','stockTickerNames','stockTickerLayout','stockTickerSymbol','stockTickerPrice','stockTickerDollarChange','stockTickerPercentChange','stockTickerPrevious','stockTickerYearRange','stockTickerMarket','stockTickerUpdated','viewingDistance','viewingDistanceFeet','viewingScreenInches','stockLogos','stockLogoSize','photoAlbum','photoWidgetAlbumIds','photoInterval','weatherRotateInterval','forecastLayout','midnightAsAllDay','miniCalendarView','calendarWeekStart','calendarEventColors','showUSHolidays',
 'showBirthdayEvents','stockSymbols','showStockCharts','stockDisplayCount','stockRotateInterval','nflTeam','mlbTeam','nflTeams','mlbTeams','sportsBranding','sportsBrandLogos','sportsDisplayMode','sportsRotateInterval','sportsNFL','sportsMLB','sportsAutoSeason','experienceBackground','experienceMorning','experienceMorningSeconds','experienceGameDay','takeoverPriority','takeoverPlexSeconds','takeoverSportsSeconds','sportsNotify','sportsNotifySeconds','sportsNotifyPosition','sportsNotifySound','sportsNotifyTouchdown','sportsNotifyFieldGoal','sportsNotifySafety','sportsNotifyNFLStart','sportsNotifyHomeRun','sportsNotifyRuns','sportsNotifyMLBStart','sportsNotifyFinal','experienceReducedMotion',
 'events','voyageName','voyageDate','voyageShip','voyagePort','voyageShowPhoto','voyageShowCountdown','voyageRotateSeconds','voyagePhotoLayout',
 'energyCapacity','energyPercent','energyLoad','energySolar'
]);
const dashboardLocalOnly=['displayMode','fitScreen','connect'];
function displayAccess(req){
 const supplied=String(req.get('X-Digitaloxide-Display-Key')||'');
 const expected=state.dashboardSync?.displayKeyHash;
 return supplied.length===64&&/^[0-9a-f]{64}$/i.test(supplied)
  &&typeof expected==='string'&&equal(crypto.createHash('sha256').update(supplied).digest('hex'),expected);
}
function dashboardRole(req){return logged(req)?'admin':displayAccess(req)?'display':'none'}
// Retire shortcut-link tiles without changing any other slot, account integration, or profile.
function withoutServices(input){
 if(!input||typeof input!=='object'||Array.isArray(input))return input;
 const out={...input};delete out.services;
 for(const key of ['widgets','hidden'])if(Array.isArray(out[key]))out[key]=out[key].filter(w=>w!=='Services');
 for(const key of ['tvSlots','tvBrowserSlots'])if(Array.isArray(out[key]))out[key]=out[key].map(slot=>slot&&Array.isArray(slot.widgets)?{...slot,widgets:slot.widgets.filter(w=>w!=='Services')}:slot);
 for(const key of ['tileSizes','widgetHeaders'])if(out[key]&&typeof out[key]==='object'&&!Array.isArray(out[key])){out[key]={...out[key]};delete out[key].Services}
 return out;
}
function upgradeSportsSettings(input){
 if(!input||typeof input!=='object'||Array.isArray(input))return input;
 const out=withoutServices(input);
 if(Array.isArray(out.widgets)){
  const index=out.widgets.indexOf('NFL');
  out.widgets=out.widgets.filter(n=>n!=='NFL');
  if(!out.widgets.includes('Sports'))out.widgets.splice(index<0?out.widgets.length:Math.min(index,out.widgets.length),0,'Sports');
 }
 if(Array.isArray(out.hidden)){
  out.hidden=out.hidden.filter(n=>n!=='NFL');
  // Legacy NFL hidden state carries over to the combined Sports tile.
  if(input.hidden.includes('NFL')&&!out.hidden.includes('Sports'))out.hidden.push('Sports');
 }
 if(out.tileSizes&&typeof out.tileSizes==='object'){
  out.tileSizes={...out.tileSizes};
  if(out.tileSizes.NFL&&!out.tileSizes.Sports)out.tileSizes.Sports=out.tileSizes.NFL;
  delete out.tileSizes.NFL;
 }
 if(out.mlbTeam==null)out.mlbTeam='SEA';
 if(out.sportsRotateInterval==null)out.sportsRotateInterval='20';
 if(out.sportsNFL==null)out.sportsNFL=true;
 if(out.sportsMLB==null)out.sportsMLB=true;
 return out;
}
function dashboardDocument(){
 const data=state.dashboardSync||{};
 return {initialized:!!data.config,revision:Number(data.revision)||0,
  updatedAt:Number(data.updatedAt)||0,
  settings:data.config?upgradeSportsSettings(data.config):null};
}
const browserLayoutCounts={classic:4,'featured-left':3,'featured-right':3,'featured-top':4,dual:2,information:6,pro:5,fullscreen:1};
const browserLayoutWidgets=new Set(['Clock','Weather',"Today's Weather",'7-Day Forecast','Calendar','Mini Calendar','Now Playing','MyVoyageBoard','Home Energy','Photos','Birthdays & Holidays','Stocks','Sports','News','Household Messages','Package Tracking','Chores']);
function validBrowserSlotList(value,count){
 return Array.isArray(value)&&value.length===count&&value.every((slot,i)=>slot&&typeof slot==='object'&&!Array.isArray(slot)&&slot.id===i&&Array.isArray(slot.widgets)&&slot.widgets.length<=browserLayoutWidgets.size&&slot.widgets.every(w=>browserLayoutWidgets.has(w))&&new Set(slot.widgets).size===slot.widgets.length&&Number.isInteger(slot.seconds)&&slot.seconds>=0&&slot.seconds<=3600);
}
function validateLayoutSchedule(input){
 return validateProfileSchedule(input,browserLayoutCounts,state.dashboardProfiles);
}
function sanitizeDashboardConfig(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Expected a dashboard settings object');
 const clean=Object.create(null);
 for(const [key,value] of Object.entries(input)){
  if(!dashboardConfigKeys.has(key))continue;
  validateNewsSetting(key,value);
  if(key==='photoWidgetAlbumIds')validateWidgetAlbumIds(value);
  if(['voyageShowPhoto','voyageShowCountdown'].includes(key)&&typeof value!=='boolean')throw Error('Invalid voyage display preference');
  if(key==='voyageRotateSeconds'&&!['0','15','30','60','120'].includes(value))throw Error('Invalid voyage rotation interval');
  if(key==='voyagePhotoLayout'&&!['stacked','side','auto'].includes(value))throw Error('Invalid voyage photo layout');
  if(key==='forecastLayout'&&!['list','cards'].includes(value))throw Error('Invalid 7-day forecast layout');
  if(key==='timeZone'&&!validTimeZone(value,true))throw Error('Invalid dashboard time zone');
  if(key==='sportsBranding'&&!['full','subtle','neutral'].includes(value))throw Error('Invalid sports branding mode');
  if(key==='sportsBrandLogos'&&typeof value!=='boolean')throw Error('Invalid sports logo preference');
  if(['familyMessagesSkipEmpty','packageTrackingSkipEmpty'].includes(key)&&typeof value!=='boolean')throw Error('Invalid family widget skip setting');
  if(JSON.stringify(value)?.length>120000)throw Error('Dashboard value is too large');
  if(key==='widgets'||key==='hidden'){
   if(!Array.isArray(value)||value.length>50||value.some(v=>typeof v!=='string'||v.length>75))throw Error('Invalid widget settings');
  }
  if(['nflTeams','mlbTeams'].includes(key)){
   const allowed=(key==='nflTeams'?'ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LV LAC LAR MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS':'ARI ATL BAL BOS CHC CHW CIN CLE COL DET HOU KC LAA LAD MIA MIL MIN NYM NYY ATH PHI PIT SD SF SEA STL TB TEX TOR WSH').split(' ');
   if(!Array.isArray(value)||value.length<1||value.length>5||new Set(value).size!==value.length||value.some(v=>!allowed.includes(v)))throw Error('Choose one to five distinct teams per league');
  }
  if(key==='sportsDisplayMode'&&!['single','rotate','scoreboard'].includes(value))throw Error('Invalid sports display mode');
  if(key==='tileSizes'){
   if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>50||Object.values(value).some(v=>!['small','medium','large'].includes(v)))throw Error('Invalid tile sizes');
  }
  if(['clockInfoLeft','clockInfoRight'].includes(key)&&!['none','event','voyage','occasion'].includes(value))throw Error('Invalid clock information option');
  if(key==='eventReminderLead'&&!['5','10','15','30','60'].includes(value))throw Error('Invalid reminder lead time');
  if(key==='eventReminderSeconds'&&!['10','15','30','60'].includes(value))throw Error('Invalid reminder duration');
  if(key==='eventReminderStyle'&&!['full','banner'].includes(value))throw Error('Invalid reminder style');
  if(key==='notificationVolume'&&!['0','25','50','75','100'].includes(value))throw Error('Invalid notification volume');
  if(['choreReminderSound','choreCompleteSound','familyMessageSound','eventReminderEnabled','eventReminderSound','eventReminderAllDay','eventReminderRepeat'].includes(key)&&typeof value!=='boolean')throw Error('Invalid reminder toggle');
  if(['dashboardBackgroundColor','dashboardTextColor','dashboardAccentColor','dashboardTitleColor','dashboardSubtitleColor'].includes(key)&&(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value)))throw Error('Invalid dashboard color');
  if(key==='takeoverPriority'&&!['plex','sports','first','rotate','notify'].includes(value))throw Error('Invalid takeover priority');
  if(['takeoverPlexSeconds','takeoverSportsSeconds'].includes(key)&&!['15','30','60','120','300'].includes(value))throw Error('Invalid takeover duration');
  if(key==='sportsNotifySeconds'&&!['5','10','15','30'].includes(value))throw Error('Invalid sports notification duration');
  if(key==='sportsNotifyPosition'&&!['top','bottom','center'].includes(value))throw Error('Invalid sports notification position');
  if(['sportsNotify','sportsNotifySound','sportsNotifyTouchdown','sportsNotifyFieldGoal','sportsNotifySafety','sportsNotifyNFLStart','sportsNotifyHomeRun','sportsNotifyRuns','sportsNotifyMLBStart','sportsNotifyFinal'].includes(key)&&typeof value!=='boolean')throw Error('Invalid sports notification toggle');
  if(key==='plexMode'&&!['off','card','takeover','full'].includes(value))throw Error('Invalid Plex mode');
  if(key==='plexSlot'&&(!Number.isInteger(value)||value<0||value>3))throw Error('Invalid Plex card position');
  if(['plexAccount','plexPlayer'].includes(key)&&(typeof value!=='string'||value.length>100))throw Error('Invalid Plex filter');
  if(key==='plexArtworkSource'&&!['auto','plex','tmdb'].includes(value))throw Error('Invalid artwork source');
  if(key==='plexEpisodeArt'&&!['series','season','episode'].includes(value))throw Error('Invalid TV artwork');
  if(key==='plexDimming'&&(!Number.isInteger(value)||value<0||value>100))throw Error('Invalid backdrop dimming');
  if(['plexPoster','plexBackdrop','plexProgress','plexFinish','plexShowPaused','plexShowSummary'].includes(key)&&typeof value!=='boolean')throw Error('Invalid Plex toggle');
  if(key==='appearanceTheme'&&!Appearance.has(value)&&value!=='custom')throw Error('Invalid appearance theme');
  if(key==='cardOpacity'&&(!Number.isInteger(value)||value<0||value>100))throw Error('Invalid card opacity');
  if(key==='cardHeaderMode'&&!['full','hidden','icon','custom'].includes(value))throw Error('Invalid card header mode');
  if(key==='widgetHeaders'){
   const widgets=['Clock',"Today's Weather",'7-Day Forecast','Calendar','Mini Calendar','Photos','News','Stocks','Sports','MyVoyageBoard','Birthdays & Holidays','Random facts','Now Playing','Home Energy','Household Messages','Package Tracking','Chores'];
   if(!value||typeof value!=='object'||Array.isArray(value)||Object.entries(value).some(([widget,mode])=>!widgets.includes(widget)||!['full','title','icon','hidden'].includes(mode)))throw Error('Invalid widget header settings');
  }
  if(key==='cardAppearance'){
   if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['0','1','2','3','4','5','6'].includes(k)))throw Error('Invalid card appearance');
   for(const entry of Object.values(value)){
    if(!entry||typeof entry!=='object'||Array.isArray(entry))throw Error('Invalid card appearance');
    for(const [field,v] of Object.entries(entry))if(field==='fontScale'?(!Number.isInteger(v)||v<80||v>160):field==='opacity'?(!Number.isInteger(v)||v<0||v>100):(!['backgroundColor','textColor','titleColor','accentColor','borderColor'].includes(field)||typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v)))throw Error('Invalid card appearance value');
   }
  }
  if(key==='browserLayoutMode'&&!Object.hasOwn(browserLayoutCounts,value))throw Error('Invalid browser layout');
  if(key==='browserLayoutSplit'&&![50,60,70].includes(value))throw Error('Invalid featured card width');
  if(key==='browserLayoutSlots'&&(!value||typeof value!=='object'||Array.isArray(value)||Object.entries(value).some(([mode,slots])=>mode==='classic'||!Object.hasOwn(browserLayoutCounts,mode)||!validBrowserSlotList(slots,browserLayoutCounts[mode]))))throw Error('Invalid browser layout cards');
  if(key==='tvBrowserStyle'&&typeof value!=='boolean')throw Error('Invalid TV browser layout option');
  if(key==='bottomStripEnabled'&&typeof value!=='boolean')throw Error('Invalid bottom strip toggle');
  if(key==='bottomStripMode'&&!['stocks','facts','both'].includes(value))throw Error('Invalid bottom strip content type');
  if(key==='bottomStripHeight'&&![10,14,18].includes(value))throw Error('Invalid bottom strip height');
  if(key==='bottomStripSeconds'&&(!Number.isInteger(value)||value<10||value>3600))throw Error('Invalid bottom strip rotation interval');
  if(key==='viewingDistance'&&!['standard','close','room','far','custom'].includes(value))throw Error('Invalid viewing distance');
  if(key==='viewingDistanceFeet'&&(!Number.isInteger(value)||value<1||value>30))throw Error('Invalid viewing distance in feet');
  if(key==='viewingScreenInches'&&(!Number.isFinite(value)||(value!==0&&(value<7||value>120))))throw Error('Invalid screen size');
  if(key==='stockLogos'&&typeof value!=='boolean')throw Error('Invalid stock logo preference');
  if(key==='stockLogoSize'&&![80,100,125].includes(value))throw Error('Invalid stock logo size');
  if(key==='stockTickerLayout'&&!['auto','large','balanced','compact'].includes(value))throw Error('Invalid stock ticker layout');
  if(key==='stockTickerStyle'&&!['detailed','compact'].includes(value))throw Error('Invalid stock ticker style');
  if(key==='stockTickerMovement'&&!['scroll','rotate'].includes(value))throw Error('Invalid stock ticker movement');
  if(key==='stockTickerSpeed'&&!['slow','medium','fast'].includes(value))throw Error('Invalid stock ticker speed');
  if(['stockTickerCharts','stockTickerOpen','stockTickerRange','stockTickerNames','stockTickerSymbol','stockTickerPrice','stockTickerDollarChange','stockTickerPercentChange','stockTickerPrevious','stockTickerYearRange','stockTickerMarket','stockTickerUpdated'].includes(key)&&typeof value!=='boolean')throw Error('Invalid stock ticker toggle');
  if(key==='miniCalendarView'&&!['month','week','agenda'].includes(value))throw Error('Invalid mini calendar view');
  if(key==='calendarWeekStart'&&!['sunday','monday'].includes(value))throw Error('Invalid calendar week start');
  if(key==='calendarEventColors'&&typeof value!=='boolean')throw Error('Invalid calendar event colors');
  if(key==='tvSlots'||key==='tvBrowserSlots'){
   const allowed=new Set(['Clock','Weather','Calendar','Now Playing','MyVoyageBoard','Home Energy','Photos','Birthdays & Holidays','Stocks','Sports']);
   if(key==='tvBrowserSlots'){allowed.add("Today's Weather");allowed.add('7-Day Forecast');allowed.add('News');allowed.add('Mini Calendar');allowed.add('Household Messages');allowed.add('Package Tracking');allowed.add('Chores')}
   if(!Array.isArray(value)||value.length!==4||
      value.some((slot,i)=>!slot||typeof slot!=='object'||Array.isArray(slot)||
       slot.id!==i||!Array.isArray(slot.widgets)||slot.widgets.length>allowed.size||
       slot.widgets.some(w=>!allowed.has(w))||new Set(slot.widgets).size!==slot.widgets.length||
       !Number.isInteger(slot.seconds)||slot.seconds<0||slot.seconds>3600))
     throw Error('Invalid Apple TV card layout');
  }
  if(['dashboardTitle','dashboardSubtitle'].includes(key)&&(typeof value!=='string'||value.length>(key==='dashboardTitle'?48:60)||/[\u0000-\u001f\u007f]/.test(value)))throw Error('Invalid dashboard branding text');
  if(key==='dashboardSubtitleVisible'&&typeof value!=='boolean')throw Error('Invalid dashboard subtitle toggle');
  if(key==='name'&&(typeof value!=='string'||value.length>60))throw Error('Greeting name must be at most 60 characters');
  if(key==='theme'&&!['dark','light','auto'].includes(value))throw Error('Invalid dashboard theme');
  if(key==='place'&&(typeof value!=='object'||!value||Array.isArray(value)))throw Error('Invalid location');
  if(key==='events'&&(!Array.isArray(value)||value.length>1000))throw Error('Invalid events');
  clean[key]=value;
 }
 for(const league of ['nfl','mlb'])if(clean[league+'Teams'])clean[league+'Team']=clean[league+'Teams'][0];
 const size=Buffer.byteLength(JSON.stringify(clean));
 if(size>160000)throw Error('Dashboard configuration exceeds 160 KB');
 return clean;
}

// Remote Display Manager: short-lived pairing requests, long-lived device keys
// and administrator-only control. No wall display receives admin credentials.
const pairingRequests=new Map(),displayHeartbeats=new Map(),pairRate=new Map();
const pairTTL=5*60*1000;

function profileAppearance(raw){
 const value=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
 const valid=color=>typeof color==='string'&&/^#[0-9a-fA-F]{6}$/.test(color);
 return {
  backgroundColor:valid(value.backgroundColor)?value.backgroundColor.toUpperCase():'#07111F',
  textColor:valid(value.textColor)?value.textColor.toUpperCase():'#EDF6FF'
 };
}
function profileForDevice(device){
 return device?.profileId?state.dashboardProfiles?.[device.profileId]||null:null;
}
// Keep the applied selection scoped to this tenant and display. Only an
// authenticated capable client reporting a safe refresh can advance it.
function scheduleRuntime(){
 const rt=tenantRuntime();return rt.profileSchedules||=new Map();
}
function displayTestRuntime(){const rt=tenantRuntime();return rt.displayTests||=new Map()}
function currentDisplayTest(device,now=Date.now()){
 const tests=displayTestRuntime(),old=tests.get(device.id),test=advanceDisplayTest(old,now);
 if(test!==old)tests.set(device.id,test);
 return test;
}
function displayTestView(device){
 const now=Date.now(),test=currentDisplayTest(device,now);
 return test?{...test,serverTime:now,profileName:scheduleProfileName(device,test.entry)}:null;
}
function displaySelectionKey(device,entry){
 const id=scheduleRuntime().get(device.id)?.testId;
 return selectionKey(entry)+(id?':test:'+id:'');
}
function scheduleZone(device){
 const assigned=deviceTimeZone(device);return assigned==='local'?scheduleRuntime().get(device.id)?.zone||null:assigned;
}
function scheduledPlan(device,now=Date.now()){
 return scheduleTarget(device.controls.layoutSchedule,device.controls.profileScheduleOverride,scheduleZone(device),now);
}
function activeScheduleEntry(device){
 const entry=device&&scheduleRuntime().get(device.id)?.entry;
 return entry&&(entry.profileId===ASSIGNED||entry.profileId==='master'||Object.hasOwn(state.dashboardProfiles,entry.profileId))?entry:null;
}
function updateScheduledSelection(req,device){
 const blocked=req.query?.scheduleBlocked;
 if(!device||!['0','1'].includes(blocked))return;
 const runtime=scheduleRuntime(),previous=runtime.get(device.id)||{};
 const zone=req.query?.scheduleZone;
 if(typeof zone==='string'&&zone!=='local'&&validTimeZone(zone))runtime.set(device.id,{...previous,zone});
 // Do not change a running takeover, including when scheduling is disabled.
 const test=currentDisplayTest(device);
 if(blocked==='1')return;
 const now=Date.now(),plan=scheduledPlan(device,now);
 // Pending tests start only on safe paired check-in; a sleeping display is not woken.
 const sleeping=req.query?.testBlocked==='1'||device.controls.nightClock===true||(typeof displayHeartbeats!=='undefined'&&displayHeartbeats.get(device.id)?.dashboardUpdate?.state==='sleeping');
 const safe=device.supportsProfileSchedules===true&&!sleeping;
 const next=advanceDisplayTest(test,now,safe);
 if(next!==test)displayTestRuntime().set(device.id,next);
 const testing=next?.state==='running'||next?.state==='restoring'&&runtime.get(device.id)?.testId===next.id;
 runtime.set(device.id,{...runtime.get(device.id),entry:testing?next.entry:plan.entry,testId:testing?next.id:null,managed:isProfileSchedule(device.controls.layoutSchedule),at:now});
}
function effectiveScheduledProfile(device,entry=activeScheduleEntry(device)){
 if(entry&&entry.profileId!==ASSIGNED)return entry.profileId==='master'?null:state.dashboardProfiles[entry.profileId]||null;
 return profileForDevice(device);
}
function scheduleProfileName(device,entry){
 if(!entry||entry.profileId===ASSIGNED)return device.dashboardSettings?'Custom dashboard':profileForDevice(device)?.name||'Default Dashboard';
 return entry.profileId==='master'?'Default Dashboard':state.dashboardProfiles[entry.profileId]?.name||'Assigned profile';
}
function scheduleStatus(device){
 const schedule=device.controls.layoutSchedule,plan=scheduledPlan(device),runtime=scheduleRuntime().get(device.id),entry=activeScheduleEntry(device);
 const label=e=>({profileName:scheduleProfileName(device,e),layout:e?.layout||DEFAULT_LAYOUT});
 return {managed:isProfileSchedule(schedule),supported:device.supportsProfileSchedules===true,
  active:label(entry),activeKnown:!!runtime?.at,desired:label(plan.entry),pending:selectionKey(entry)!==selectionKey(plan.entry),
  next:plan.next?{...label(plan.next.entry),at:plan.next.at,day:plan.next.day,time:plan.next.time}:null,
  manual:plan.manual,zone:scheduleZone(device)||'local'};
}
function deviceEffectiveControls(device,paired=false){
 const entry=paired?activeScheduleEntry(device):null;
 const profile=paired?effectiveScheduledProfile(device,entry):profileForDevice(device);
 const controls=profile?{...profile.appearance,...device.controls,
  revision:(Number(device.controls.revision)||0)+(Number(profile.revision)||0)*1000000}:{...device.controls};
 // Separate inherited colors from the legacy compatibility fields.
 if(device.controls.displayAppearance)controls.inheritedAppearance=profile?.appearance||null;
 if(paired){
  // Enhanced schedules are resolved server-side. Legacy native/browser
  // clients must not independently select a layout from a weekly schedule.
  if(isProfileSchedule(device.controls.layoutSchedule)||entry)controls.layoutSchedule=null;
  controls.scheduleSelectionKey=displaySelectionKey(device,entry);
  const test=currentDisplayTest(device);if(scheduleRuntime().get(device.id)?.testId===test?.id&&test?.endsAt)controls.dashboardTestEndsAt=test.endsAt;
  delete controls.profileScheduleOverride;
 }
 return controls;
}
function publicDashboardProfile(profile){
 const usedBy=Object.values(state.displayDevices||{}).filter(d=>d.profileId===profile.id);
 return {id:profile.id,name:profile.name,description:profile.description||'',
  settings:withoutServices(profile.settings),effectiveTimeZone:effectiveTimeZone(profile.settings),appearance:profile.appearance,
  revision:profile.revision,updatedAt:profile.updatedAt,
  assignedDevices:usedBy.map(d=>({id:d.id,name:d.name}))};
}
// The profile library is administrator-only. Paired TVs receive only their
// assigned effective configuration through the existing sync endpoints.
// Short-lived, read-only live previews of unsaved profile drafts.
// Drafts are held in memory only and never assigned to a TV or persisted.

app.post('/dashboard-profiles/draft-preview',guard,(req,res)=>{
 let settings;
 try{settings=sanitizeDashboardConfig(upgradeSportsSettings(req.body?.settings))}
 catch(error){return res.status(400).json({error:error.message})}
 const appearance=profileAppearance(req.body?.appearance);
 res.status(201).json(makeDraftPreview(req.body?.name,settings,appearance));
});
function makeDraftPreview(name,settings,appearance,extra={}){
 const dashboardDraftPreviews=tenantRuntime().previews;
 const id=crypto.randomBytes(16).toString('hex');
 const expiresAt=Date.now()+15*60*1000;
 for(const [key,value] of dashboardDraftPreviews)if(value.expiresAt<Date.now())dashboardDraftPreviews.delete(key);
 if(dashboardDraftPreviews.size>=40)dashboardDraftPreviews.delete(dashboardDraftPreviews.keys().next().value);
 dashboardDraftPreviews.set(id,{name:String(name||'Unsaved dashboard draft').slice(0,60),settings,appearance,expiresAt,...extra});
 return {previewId:id,expiresAt};
}
app.get('/dashboard-profiles/draft-preview/:id',guard,(req,res)=>{
 const id=String(req.params.id||'');
 if(!/^[a-f0-9]{32}$/.test(id))return res.status(400).json({error:'Invalid preview reference'});
 const dashboardDraftPreviews=tenantRuntime().previews;
 const draft=dashboardDraftPreviews.get(id);
 if(!draft||draft.expiresAt<Date.now()){
  dashboardDraftPreviews.delete(id);
  return res.status(404).json({error:'Preview expired. Open a new live preview from Admin.'});
 }
 res.json({name:draft.name,settings:draft.settings,appearance:draft.appearance,expiresAt:draft.expiresAt,effectiveTimeZone:draft.effectiveTimeZone||effectiveTimeZone(draft.settings),displayAppearance:draft.displayAppearance||null,serverTime:Date.now()});
});
app.get('/dashboard-profiles',guard,(_req,res)=>{
 res.json({profiles:Object.values(state.dashboardProfiles).map(publicDashboardProfile)
  .sort((a,b)=>a.name.localeCompare(b.name)),serverTime:Date.now()});
});
app.post('/dashboard-profiles',guard,(req,res)=>{
 if(Object.keys(state.dashboardProfiles).length>=40)return res.status(400).json({error:'Maximum 40 dashboard profiles'});
 const name=String(req.body?.name||'').trim(),description=String(req.body?.description||'').trim();
 if(!name||name.length>60||description.length>240)return res.status(400).json({error:'Invalid profile name or description'});
 let settings;
 try{settings=sanitizeDashboardConfig(upgradeSportsSettings(req.body?.settings))}
 catch(error){return res.status(400).json({error:error.message})}
 const appearance=profileAppearance(req.body?.appearance);
 const id=crypto.randomBytes(12).toString('hex'),now=Date.now();
 const profile={id,name,description,settings,appearance,revision:1,updatedAt:now};
 state.dashboardProfiles[id]=profile;persist();
 res.status(201).json({profile:publicDashboardProfile(profile)});
});
app.put('/dashboard-profiles/:id',guard,(req,res)=>{
 const profile=state.dashboardProfiles[String(req.params.id||'')];
 if(!profile)return res.status(404).json({error:'Dashboard profile not found'});
 if(req.body?.revision!==profile.revision)return res.status(409).json({error:'Profile changed elsewhere. Reload before saving.'});
 const name=String(req.body?.name||'').trim(),description=String(req.body?.description||'').trim();
 if(!name||name.length>60||description.length>240)return res.status(400).json({error:'Invalid profile name or description'});
 let settings;
 try{settings=sanitizeDashboardConfig(upgradeSportsSettings(req.body?.settings))}
 catch(error){return res.status(400).json({error:error.message})}
 profile.name=name;profile.description=description;profile.settings=settings;
 profile.appearance=profileAppearance(req.body?.appearance);
 profile.revision++;profile.updatedAt=Date.now();persist();
 res.json({profile:publicDashboardProfile(profile)});
});
app.delete('/dashboard-profiles/:id',guard,(req,res)=>{
 const id=String(req.params.id||''),profile=state.dashboardProfiles[id];
 if(!profile)return res.status(404).json({error:'Dashboard profile not found'});
 if(Object.values(state.displayDevices||{}).some(d=>d.profileId===id||d.controls?.layoutSchedule?.entries?.some(e=>e.profileId===id)||(displayTestActive(currentDisplayTest(d))&&currentDisplayTest(d).entry.profileId===id)))
  return res.status(409).json({error:'Unassign this profile and remove it from display schedules before deleting it'});
 delete state.dashboardProfiles[id];persist();res.json({ok:true});
});
app.post('/dashboard-profiles/:id/assign',guard,(req,res)=>{
 const profile=state.dashboardProfiles[String(req.params.id||'')];
 if(!profile)return res.status(404).json({error:'Dashboard profile not found'});
 const deviceIds=req.body?.deviceIds;
 if(!Array.isArray(deviceIds)||deviceIds.length>100||!deviceIds.length||deviceIds.some(id=>typeof id!=='string'||!state.displayDevices[id]))
  return res.status(400).json({error:'Select one or more paired displays'});
 for(const id of new Set(deviceIds)){
  const device=state.displayDevices[id];
  device.profileId=profile.id;
  // An explicit assignment replaces a previous one-off custom dashboard.
  delete device.dashboardSettings;
  device.dashboardRevision=(Number(device.dashboardRevision)||0)+1;
  device.controls.revision=(Number(device.controls.revision)||0)+1;
 }
 persist();res.json({ok:true,profile:publicDashboardProfile(profile)});
});
app.post('/display/devices/:id/dashboard-source',guard,(req,res)=>{
 const device=state.displayDevices[String(req.params.id||'')];
 if(!device)return res.status(404).json({error:'Display not found'});
 const source=req.body?.source;
 if(source!=='master')return res.status(400).json({error:'Choose the shared master or assign a profile'});
 delete device.profileId;delete device.dashboardSettings;

 device.dashboardRevision=(Number(device.dashboardRevision)||0)+1;
 device.controls.revision=(Number(device.controls.revision)||0)+1;
 persist();res.json({device:safeDevice(device)});
});

function deviceFromRequest(req){
 const token=String(req.get('X-Digitaloxide-Device-Token')||'');
 if(!req.owner||!(/^[a-f0-9]{64}$/.test(token)))return null;
 const hashValue=crypto.createHash('sha256').update(token).digest('hex');
 for(const device of Object.values(state.displayDevices)){
  if(device.tokenHash&&equal(device.tokenHash,hashValue))return device;
 }
 return null;
}
dashboardRole=function(req){
 return logged(req)?'admin':deviceFromRequest(req)?'display':displayAccess(req)?'display':'none';
};
const defaultScreenSchedule=Object.freeze({enabled:false,wake:'06:00',sleep:'21:00',zone:'inherit'});
function validateScreenSchedule(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='enabled,sleep,wake,zone')throw Error('Invalid screen schedule');
 if(typeof value.enabled!=='boolean'||typeof value.wake!=='string'||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value.wake)||typeof value.sleep!=='string'||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value.sleep)||value.wake===value.sleep||!validTimeZone(value.zone,true))throw Error('Choose different wake/sleep times and a valid time zone');
 return {enabled:value.enabled,wake:value.wake,sleep:value.sleep,zone:value.zone};
}
function assignedDisplayZone(device){
 return effectiveTimeZone(device?.dashboardSettings?.config||profileForDevice(device)?.settings||dashboardDocument().settings);
}
function displayZoneOverride(device){const zone=device?.controls?.displayTimeZone;return validTimeZone(zone)?zone:null}
function deviceTimeZone(device){return displayZoneOverride(device)||assignedDisplayZone(device)}
function screenScheduleFor(device){
 const stored=device.screenSchedule;
 let schedule=defaultScreenSchedule;
 try{if(stored?.schedule)schedule=validateScreenSchedule(stored.schedule)}catch{}
 return {deviceId:device.id,revision:Number.isSafeInteger(stored?.revision)?stored.revision:0,schedule,
  effectiveZone:deviceTimeZone(device),serverTime:Date.now()};
}
function saveScreenSchedule(device,req,res){
 if(device.supportsScreenSchedule!==true)return res.status(409).json({error:'This display has not connected with a compatible Home OS build'});
 const current=screenScheduleFor(device);
 if(req.body?.revision!==current.revision)return res.status(409).json({error:'Screen schedule changed elsewhere. Reload and try again.'});
 let schedule;
 try{schedule=validateScreenSchedule(req.body.schedule)}catch(error){return res.status(400).json({error:error.message})}
 if(JSON.stringify(schedule)!==JSON.stringify(current.schedule)){
  device.screenSchedule={revision:current.revision+1,schedule};persist();
 }
 res.json({screenSchedule:screenScheduleFor(device)});
}
// Schedule layout modes per device, never per shared profile. Browser clients
// and native clients advertising layout support evaluate in their display zone.
app.put('/display/devices/:id/layout-schedule',guard,(req,res)=>{
 const device=state.displayDevices?.[String(req.params.id||'')];
 if(!device)return res.status(404).json({error:'Display not found'});
 const revision=Number(device.controls.layoutScheduleRevision)||0;
 if(req.body?.revision!==revision)return res.status(409).json({error:'Layout schedule changed elsewhere. Refresh and try again.'});
 let schedule;try{schedule=validateLayoutSchedule(req.body?.schedule)}catch(e){return res.status(400).json({error:e.message})}
 device.controls.layoutSchedule=schedule;delete device.controls.profileScheduleOverride;device.controls.layoutScheduleRevision=revision+1;
 device.controls.revision=(device.controls.revision||0)+1;persist();
 res.json({schedule,revision:revision+1,scheduleStatus:scheduleStatus(device)});
});
app.post('/display/devices/:id/layout-schedule/apply',guard,(req,res)=>{
 const device=state.displayDevices?.[String(req.params.id||'')];
 if(!device)return res.status(404).json({error:'Display not found'});
 const schedule=device.controls.layoutSchedule,revision=Number(device.controls.layoutScheduleRevision)||0;
 if(req.body?.revision!==revision)return res.status(409).json({error:'Schedule changed elsewhere. Refresh and try again.'});
 if(!isProfileSchedule(schedule)||!schedule.enabled)return res.status(400).json({error:'Enable and save a profile schedule first'});
 const index=req.body?.index,entry=Number.isInteger(index)?schedule.entries[index]:null,plan=scheduledPlan(device);
 if(!entry||!plan.next)return res.status(400).json({error:'Choose a saved schedule entry'});
 device.controls.profileScheduleOverride={entry,until:plan.next.at};
 device.controls.layoutScheduleRevision=revision+1;device.controls.revision=(Number(device.controls.revision)||0)+1;persist();
 res.json({schedule,revision:revision+1,scheduleStatus:scheduleStatus(device)});
});
// Admin-only, device-scoped tests. Use the same validated profile selection as schedules.
function validateTestEntry(body){
 return validateLayoutSchedule({version:2,enabled:true,entries:[{time:'00:00',days:[0],profileId:body?.profileId,layout:body?.layout}]}).entries[0];
}
app.post('/display/devices/:id/dashboard-preview',guard,(req,res)=>{
 const device=state.displayDevices?.[req.params.id];if(!device)return res.status(404).json({error:'Display not found'});
 try{
  const entry=validateTestEntry(req.body),doc=dashboardDocumentForDevice(req,device,entry,false,'');
  if(!doc.initialized||!doc.settings)return res.status(409).json({error:'Publish the dashboard first'});
  const profile=effectiveScheduledProfile(device,entry),controls=device.controls||{};
  const cfg={...withoutServices(doc.settings)};
  for(const k of ['viewingDistance','viewingDistanceFeet','viewingScreenInches','displayTextScale'])if(controls[k]!==undefined)cfg[k]=controls[k];
  const appearance=profileAppearance({...profile?.appearance,...Object.fromEntries(['backgroundColor','textColor'].filter(k=>controls[k]).map(k=>[k,controls[k]]))});
  const result=makeDraftPreview(scheduleProfileName(device,entry),cfg,appearance,{effectiveTimeZone:deviceTimeZone(device),displayAppearance:controls.displayAppearance||null});
  const hb=displayHeartbeats.get(device.id);
  res.status(201).json({...result,width:hb?.width||1920,height:hb?.height||1080});
 }catch(e){res.status(400).json({error:e.message})}
});
app.post('/display/devices/:id/dashboard-test',guard,(req,res)=>{
 const device=state.displayDevices?.[req.params.id];if(!device)return res.status(404).json({error:'Display not found'});
 const hb=displayHeartbeats.get(device.id),now=Date.now();
 if(!hb||now-hb.lastSeen>=75000||device.supportsProfileSchedules!==true)return res.status(409).json({error:'Connect a compatible display before testing (native Build 37 or newer)'});
 if(displayTestActive(currentDisplayTest(device,now)))return res.status(409).json({error:'End the current test before starting another'});
 try{
  const entry=validateTestEntry(req.body),durationSeconds=req.body?.durationSeconds;
  if(!DISPLAY_TEST_DURATIONS.includes(durationSeconds))throw Error('Choose 30, 60, 120 or 300 seconds');
  const doc=dashboardDocumentForDevice(req,device,entry,false,'');
  if(!doc.initialized||!doc.settings)throw Error('Publish the dashboard first');
  const test={id:crypto.randomBytes(12).toString('hex'),entry,durationSeconds,state:'pending',requestedAt:now,queueUntil:now+120000};
  displayTestRuntime().set(device.id,test);
  res.status(202).json({displayTest:displayTestView(device)});
 }catch(e){res.status(400).json({error:e.message})}
});
app.delete('/display/devices/:id/dashboard-test',guard,(req,res)=>{
 const device=state.displayDevices?.[req.params.id];if(!device)return res.status(404).json({error:'Display not found'});
 const test=currentDisplayTest(device);
 if(!test||test.id!==req.body?.testId)return res.status(409).json({error:'Test changed; refresh its status'});
 displayTestRuntime().set(device.id,advanceDisplayTest(test,Date.now(),false,true));
 res.json({displayTest:displayTestView(device)});
});
app.put('/display/devices/:id/screen-schedule',guard,(req,res)=>{
 const device=state.displayDevices[String(req.params.id||'')];
 if(!device)return res.status(404).json({error:'Display not found'});
 return saveScreenSchedule(device,req,res);
});
app.put('/display/screen-schedule',(req,res)=>{
 const device=deviceFromRequest(req);
 if(!device)return res.status(401).json({error:'Paired display required'});
 return saveScreenSchedule(device,req,res);
});
function photoFrameFor(device){
 const stored=device.photoFrame;
 let config=photoFrameDefaults;
 try{if(stored?.config)config=validatePhotoFrame(stored.config,validTimeZone)}catch{}
 return {revision:Number.isSafeInteger(stored?.revision)?stored.revision:0,config:filterAlbumIds(config,state.photoLibrary),effectiveZone:deviceTimeZone(device)};
}
app.put('/display/devices/:id/photo-frame',guard,(req,res)=>{
 const device=state.displayDevices[String(req.params.id||'')];
 if(!device)return res.status(404).json({error:'Display not found'});
 const current=photoFrameFor(device);
 if(req.body?.revision!==current.revision)return res.status(409).json({error:'Photo frame settings changed elsewhere. Reload and try again.'});
 let config;try{
  const raw=req.body.config;
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid photo frame settings');
  const {albumIds,includeIcloud,cacheLimit,albumSchedule}=current.config;
  config=validatePhotoFrame({albumIds,includeIcloud,cacheLimit,albumSchedule,...raw},validTimeZone);
 }catch(error){return res.status(400).json({error:error.message})}
 if(JSON.stringify(filterAlbumIds(config,state.photoLibrary))!==JSON.stringify(config))return res.status(400).json({error:'One or more selected albums no longer exist. Reload and try again.'});
 device.photoFrame={revision:current.revision+1,config};persist();
 res.json({photoFrame:photoFrameFor(device)});
});
const photoLibrary=installPhotoLibrary(app,{state,guard,persist,deviceFromRequest,root:path.join(path.dirname(storeFile),'photo-library'),key,photoFrameFor,widgetSettings:req=>scopedDashboardDocument(req).settings,accountForId:id=>own(database.users,id)?database.users[id]:null});
const management=installHomeOSManagement(app,{state,guard,persist,persistHealth:()=>writeDatabase(),deviceFromRequest,checkPassword,rate,bad,screenScheduleFor,displayHeartbeats});
function deviceProfilePalette(device){
 const p=profileForDevice(device),cfg=p?.settings||device.dashboardSettings?.config||dashboardDocument().settings||{};
 return Appearance.profile(cfg,p?.appearance,cfg.theme==='light');
}
function safeDevice(device){
 const heartbeat=displayHeartbeats.get(device.id);
 return {id:device.id,name:device.name,createdAt:device.createdAt,management:management.view(device),photoFrame:photoFrameFor(device),photoLibrarySync:heartbeat?.photoLibrarySync||null,
  lastSeen:heartbeat?.lastSeen||null,online:!!heartbeat&&Date.now()-heartbeat.lastSeen<75000,
  width:heartbeat?.width||null,height:heartbeat?.height||null,
  client:heartbeat?.client||device.client||null,dashboardVersion:device.dashboardVersion||null,
  supportsNativeLayouts:device.supportsNativeLayouts===true&&['apple-tvos-native','apple-ipados-native'].includes(heartbeat?.client||device.client),
  supportsProfileSchedules:device.supportsProfileSchedules===true,scheduleStatus:scheduleStatus(device),displayTest:displayTestView(device),
  dashboardUpdate:heartbeat?.dashboardUpdate&&Date.now()-heartbeat.dashboardUpdate.reportedAt<75000?heartbeat.dashboardUpdate:null,dashboardError:heartbeat?.dashboardError||'',controls:deviceEffectiveControls(device),
  displayTimeZone:displayZoneOverride(device)||'inherit',assignedTimeZone:assignedDisplayZone(device),effectiveTimeZone:deviceTimeZone(device),
  displayColorOverride:!!(device.controls.backgroundColor||device.controls.textColor),
  profilePalette:deviceProfilePalette(device),
  displayAppearance:device.controls.displayAppearance||Appearance.defaults(deviceProfilePalette(device),device.controls),
  profileId:device.profileId||null,profileName:profileForDevice(device)?.name||'',
  customDashboard:!!device.dashboardSettings,customUpdatedAt:device.dashboardSettings?.updatedAt||null,
  supportsScreenSchedule:device.supportsScreenSchedule===true,screenSchedule:device.supportsScreenSchedule===true?screenScheduleFor(device):null};
}
// Local profile selection is explicitly enabled by the account owner, and scoped to the authenticating display.
function selectableProfiles(device){
 const permitted=device.controls.localProfileIds;
 return [{id:'master',name:'Default Dashboard'},...Object.values(state.dashboardProfiles||{}).map(p=>({id:p.id,name:p.name}))].filter(p=>!Array.isArray(permitted)||permitted.includes(p.id));
}
app.get('/dashboard-sync/profile-selection',(req,res)=>{
 const device=deviceFromRequest(req);
 if(!device)return res.status(401).json({error:'Paired display required'});
 const enabled=device.controls.allowLocalProfileSwitch===true;
 res.json({enabled,current:device.dashboardSettings?'custom':device.profileId||'master',profiles:enabled?selectableProfiles(device):[]});
});
app.post('/dashboard-sync/profile-selection',(req,res)=>{
 const device=deviceFromRequest(req);
 if(!device)return res.status(401).json({error:'Paired display required'});
 if(device.controls.allowLocalProfileSwitch!==true)return res.status(403).json({error:'Profile switching disabled'});
 const id=req.body?.profileId;
 if(!selectableProfiles(device).some(p=>p.id===id))return res.status(403).json({error:'Profile not allowed on this display'});
 if(!device.dashboardSettings&&(device.profileId||'master')===id)return res.json({ok:true,current:id});
 if(id==='master')delete device.profileId;else device.profileId=id;
 delete device.dashboardSettings;
 device.dashboardRevision=(Number(device.dashboardRevision)||0)+1;
 device.controls.revision=(Number(device.controls.revision)||0)+1;
 persist();res.json({ok:true,current:id});
});
function cleanupPairing(){
 const now=Date.now();
 for(const [id,r] of pairingRequests)if(r.expiresAt<now)pairingRequests.delete(id);
}
app.post('/display/pair/start',(req,res)=>{
 cleanupPairing();
 const ip=req.ip||'unknown',now=Date.now();
 const r=pairRate.get(ip)||{start:now,count:0};
 if(now-r.start>15*60000){r.start=now;r.count=0}
 r.count++;pairRate.set(ip,r);
 if(r.count>12)return res.status(429).json({error:'Too many pairing attempts. Try again later.'});
 if(!ready())return res.status(503).json({error:'Administrator setup required'});
 if(pairingRequests.size>60)return res.status(429).json({error:'Too many pending displays'});
 const id=crypto.randomBytes(16).toString('hex');
 let code;do{code=String(crypto.randomInt(0,1000000)).padStart(6,'0')}while([...pairingRequests.values()].some(p=>p.code===code));
 const claim=crypto.randomBytes(32).toString('hex');
 pairingRequests.set(id,{id,code,claimHash:crypto.createHash('sha256').update(claim).digest('hex'),
  expiresAt:now+pairTTL,approved:false,deviceId:null,deviceToken:null});
 res.status(201).json({pairId:id,pairSecret:claim,code,expiresAt:now+pairTTL});
});
function lookupPair(req){
 const id=String(req.params.id||'');
 const r=pairingRequests.get(id);
 const secret=String(req.get('X-Digitaloxide-Pair-Secret')||'');
 if(!r||!(/^[a-f0-9]{64}$/.test(secret))||!equal(r.claimHash,crypto.createHash('sha256').update(secret).digest('hex')))return null;
 return r;
}
app.get('/display/pair/status/:id',(req,res)=>{
 cleanupPairing();
 const pair=lookupPair(req);if(!pair)return res.status(404).json({error:'Pairing expired or invalid'});
 if(pair.approved&&pair.deviceToken){
  // One-time token delivery: the pairing claim cannot be reused after success.
  const token=pair.deviceToken,deviceId=pair.deviceId;
  pairingRequests.delete(pair.id);
  return res.json({status:'approved',deviceToken:token,deviceId});
 }
 res.json({status:'waiting',expiresAt:pair.expiresAt});
});
app.get('/display/pair/pending',guard,(_req,res)=>{
 cleanupPairing();
 res.json({requests:[]});
});
app.post('/display/pair/approve',guard,(req,res)=>{
 cleanupPairing();
 const code=String(req.body?.code||'');
 if(!/^[0-9]{6}$/.test(code))return res.status(400).json({error:'Enter the six-digit pairing code'});
 const pair=[...pairingRequests.values()].find(p=>p.code===code&&!p.approved);
 if(!pair)return res.status(404).json({error:'Code not found or expired'});
 const profileId=req.body?.profileId===undefined?'master':req.body.profileId;
 if(typeof profileId!=='string'||(profileId!=='master'&&!/^[a-f0-9]{24}$/.test(profileId)))return res.status(400).json({error:'Invalid dashboard profile'});
 if(profileId!=='master'&&!Object.hasOwn(state.dashboardProfiles,profileId))return res.status(404).json({error:'Dashboard profile not found'});
 const name=String(req.body?.name||'Wall Display').trim().slice(0,60)||'Wall Display';
 const token=crypto.randomBytes(32).toString('hex'),id=crypto.randomBytes(12).toString('hex');
 state.displayDevices[id]={id,name,...(profileId==='master'?{}:{profileId}),tokenHash:crypto.createHash('sha256').update(token).digest('hex'),
  createdAt:Date.now(),readabilityMigrated:true,controls:{...readabilityDefaults,fitScreen:true,displayMode:true,nightClock:false,
   layoutMode:/living\s*room\s*tv/i.test(name)?'tv':'standard',compactSpacing:/living\s*room\s*tv/i.test(name),autoExpand:/living\s*room\s*tv/i.test(name),keepAwake:false,
   showNightButton:true,showFullscreenButton:true,showSettingsButton:true,
   revision:1,refreshNonce:0}};
 pair.deviceId=id;pair.deviceToken=token;pair.approved=true;
 persist();
 res.json({ok:true,device:safeDevice(state.displayDevices[id])});
});
app.get('/display/devices',guard,(_req,res)=>{
 res.json({devices:Object.values(state.displayDevices).map(safeDevice).sort((a,b)=>(b.lastSeen||b.createdAt)-(a.lastSeen||a.createdAt))});
});
// Lightweight live detail refresh; same account guard as the device list.
app.get('/display/devices/:id/management-status',guard,(req,res)=>{
 const d=state.displayDevices[req.params.id];
 if(!d)return res.status(404).json({error:'Display not found'});
 res.set('Cache-Control','no-store').json({device:safeDevice(d)});
});
app.patch('/display/devices/:id',guard,(req,res)=>{
 const device=state.displayDevices[String(req.params.id||'')];
 if(!device)return res.status(404).json({error:'Device not found'});
 const input=req.body||{};
 if(input.displayTimeZone!==undefined&&!validTimeZone(input.displayTimeZone,true))return res.status(400).json({error:'Choose a valid display time zone'});
 for(const [key,values] of Object.entries({calendarDisplayMode:['dashboard','calendar','rotate','hybrid'],calendarView:['month','week','agenda'],calendarRotateSeconds:[30,60,120,300],calendarQuickAccess:[true,false]})){
  if(input[key]!==undefined&&!values.includes(input[key]))return res.status(400).json({error:'Invalid '+key});
 }
 let appearance;try{if(input.displayAppearance!==undefined)appearance=Appearance.validate(input.displayAppearance)}catch(e){return res.status(400).json({error:e.message})}
 let read;try{read=readability(input,true)}catch(e){return res.status(400).json({error:e.message})}
 if(input.factoryResetLocked!==undefined&&typeof input.factoryResetLocked!=='boolean')return res.status(400).json({error:'Invalid factory reset lock'});
 if(input.allowLocalProfileSwitch!==undefined&&typeof input.allowLocalProfileSwitch!=='boolean')return res.status(400).json({error:'Invalid profile switch toggle'});
 if(input.localProfileIds!==undefined&&input.localProfileIds!==null&&(!Array.isArray(input.localProfileIds)||input.localProfileIds.length>100||input.localProfileIds.some(id=>typeof id!=='string'||(id!=='master'&&!Object.hasOwn(state.dashboardProfiles,id)))))return res.status(400).json({error:'Invalid allowed profiles'});
 if(input.name!==undefined){
  if(typeof input.name!=='string'||!input.name.trim()||input.name.length>60)return res.status(400).json({error:'Invalid display name'});
  device.name=input.name.trim();
 }
 for(const key of ['fitScreen','displayMode','nightClock','compactSpacing','autoExpand','keepAwake','showNightButton','showFullscreenButton','showSettingsButton']){
  if(input[key]!==undefined){
   if(typeof input[key]!=='boolean')return res.status(400).json({error:'Invalid display setting'});
   device.controls[key]=input[key];
  }
 }
 if(input.layoutMode!==undefined){
  if(!['standard','tv','minimal'].includes(input.layoutMode))return res.status(400).json({error:'Invalid layout mode'});
  device.controls.layoutMode=input.layoutMode;
 }
 // Device-specific appearance overrides. Hex-only values are safe to use in
 // CSS and native tvOS color constructors. Empty input clears an override.
 for(const key of ['backgroundColor','textColor']){
  if(input[key]===undefined)continue;
  if(typeof input[key]!=='string'||(input[key]!==''&&!/^#[0-9a-fA-F]{6}$/.test(input[key])))
   return res.status(400).json({error:'Invalid '+key+' (expected #RRGGBB)'});
  if(input[key])device.controls[key]=input[key].toUpperCase();
  else delete device.controls[key];
 }
 if(appearance){
  device.controls.displayAppearance=appearance;
  // Older native clients retain the selected static colors; schedules are web-only.
  for(const key of ['backgroundColor','textColor'])delete device.controls[key];
  if(appearance.source!=='profile'){
   const colors=Appearance.resolve(deviceProfilePalette(device),{...appearance,schedule:{enabled:false}},0);
   device.controls.backgroundColor=colors.backgroundColor.toUpperCase();device.controls.textColor=colors.textColor.toUpperCase();
  }
 }else if(input.backgroundColor!==undefined||input.textColor!==undefined)delete device.controls.displayAppearance;
 if(input.factoryResetLocked!==undefined)device.controls.factoryResetLocked=input.factoryResetLocked;
 if(input.allowLocalProfileSwitch!==undefined)device.controls.allowLocalProfileSwitch=input.allowLocalProfileSwitch;
 if(input.localProfileIds!==undefined){if(input.localProfileIds===null)delete device.controls.localProfileIds;else device.controls.localProfileIds=[...new Set(input.localProfileIds)]}
 if(input.displayTimeZone!==undefined){if(input.displayTimeZone==='inherit')delete device.controls.displayTimeZone;else device.controls.displayTimeZone=input.displayTimeZone}
 for(const key of ['calendarDisplayMode','calendarView','calendarRotateSeconds','calendarQuickAccess'])if(input[key]!==undefined)device.controls[key]=input[key];
 Object.assign(device.controls,read);
 if(input.refresh===true)device.controls.refreshNonce=(device.controls.refreshNonce||0)+1;
 device.controls.revision=(device.controls.revision||0)+1;
 persist();
 res.json({device:safeDevice(device)});
});
app.delete('/display/devices/:id',guard,(req,res)=>{
 const id=String(req.params.id||'');
 if(!state.displayDevices[id])return res.status(404).json({error:'Device not found'});
 delete state.displayDevices[id];displayHeartbeats.delete(id);scheduleRuntime().delete(id);displayTestRuntime().delete(id);management.remove(id);persist();res.json({ok:true});
});
app.post('/display/heartbeat',(req,res)=>{
 if(!ready())return res.status(503).json({error:'Display service not configured'});
 const device=deviceFromRequest(req);
 if(!device)return res.status(401).json({error:'Display authorization expired',code:'DISPLAY_REVOKED'});
 const b=req.body||{},width=Number(b.width),height=Number(b.height);
 const client=String(b.client||device.client||'dashboard').slice(0,30);
 if(device.client!==client){device.client=client;persist()}
 if(b.supportsScreenSchedule===true&&client==='home-os'&&device.supportsScreenSchedule!==true){device.supportsScreenSchedule=true;persist()}
 // Capability is reported on each native heartbeat; a downgrade clears it.
 if(['apple-tvos-native','apple-ipados-native'].includes(client)){
  const supportsNativeLayouts=b.supportsNativeLayouts===true;
  if(device.supportsNativeLayouts!==supportsNativeLayouts){device.supportsNativeLayouts=supportsNativeLayouts;persist()}
 }else if(device.supportsNativeLayouts===true){device.supportsNativeLayouts=false;persist()}
 // The independent startup heartbeat does not carry release state. Preserve the latest app report.
 const previous=displayHeartbeats.get(device.id);
 if(b.supportsProfileSchedules===true||(b.dashboardVersion||['apple-tvos-native','apple-ipados-native'].includes(client))&&b.supportsProfileSchedules!==true){
  const capable=b.supportsProfileSchedules===true;
  if(device.supportsProfileSchedules!==capable){device.supportsProfileSchedules=capable;persist();if(!capable){scheduleRuntime().delete(device.id);displayTestRuntime().delete(device.id)}}
 }
 const validVersion=value=>typeof value==='string'&&/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(value);
 let dashboardUpdate=previous?.dashboardUpdate||null;
 if(validVersion(b.dashboardVersion)&&['home-os','dashboard','wall-display-bridge','browser'].includes(client)){
  if(device.dashboardVersion!==b.dashboardVersion){device.dashboardVersion=b.dashboardVersion;persist()}
  const update=b.dashboardUpdate;
  if(update&&['current','sleeping','device-busy','settings','busy','live','checking','server-not-ready','refresh-required','reloading'].includes(update.state)&&(update.target===''||validVersion(update.target))){
   dashboardUpdate={target:update.target,state:update.state,reportedAt:Date.now()};
  }else dashboardUpdate=null;
 }
 const now=Date.now();
 if(recordDashboardRecovery(device,b.recoveryEvents,now))persist();
 const ls=b.photoLibrarySync;
 const photoLibrarySync=ls&&['syncing','ready','limited','offline','unsupported'].includes(ls.state)&&['cached','total','bytes'].every(k=>Number.isSafeInteger(ls[k])&&ls[k]>=0)&&ls.cached<=ls.total&&ls.bytes<=500*1024*1024?{state:ls.state,cached:ls.cached,total:ls.total,bytes:ls.bytes,reportedAt:now}:previous?.photoLibrarySync||null;
 const dimWeather=client==='home-os'?(Object.hasOwn(b,'dimWeather')?weatherSample(b.dimWeather,now):previous?.dimWeather||null):null;
 displayHeartbeats.set(device.id,{lastSeen:now,dashboardUpdate,dimWeather,photoLibrarySync,maintenanceSafe:client==='home-os'&&b.maintenanceSafe===true,
  width:Number.isInteger(width)&&width>0&&width<15000?width:null,
  height:Number.isInteger(height)&&height>0&&height<15000?height:null,
  client,
  dashboardError:typeof b.dashboardError==='string'?b.dashboardError.slice(0,180):''});
 res.json({name:device.name,controls:deviceEffectiveControls(device,true),deviceId:device.id,nativeAlerts:management.displayAlerts(device),photoFrame:photoFrameFor(device),...(device.supportsScreenSchedule===true?{screenSchedule:screenScheduleFor(device)}:{})});
});

// A paired display may optionally have a dedicated configuration. By default
// it follows the master. No per-device update ever mutates the master document.
function scopedDashboardDocument(req){
 const requested=String(req.query?.deviceId||'').trim();
 const identified=deviceFromRequest(req);
 let device=null;
 if(requested){
  if(!logged(req))return {error:403,message:'Only administrators may choose a display'};
  device=state.displayDevices?.[requested];
  if(!device)return {error:404,message:'Display not found'};
 }else if(identified)device=identified;
 const entry=!requested&&identified?activeScheduleEntry(device):null;
 return dashboardDocumentForDevice(req,device,entry,!!requested,entry?':'+displaySelectionKey(device,entry):'');
}
function dashboardDocumentForDevice(req,device,entry,requested,suffix){
 const master=dashboardDocument();
 const override=(!entry||entry.profileId===ASSIGNED)?device?.dashboardSettings:null;
 const profile=entry?effectiveScheduledProfile(device,entry):profileForDevice(device);
 const adjust=settings=>entry&&entry.layout!==DEFAULT_LAYOUT?{...settings,browserLayoutMode:entry.layout}:settings;
 if(override?.config)return {
  initialized:true,revision:Number(device.dashboardRevision||override.revision)||0,updatedAt:override.updatedAt||0,
  settings:adjust(upgradeSportsSettings(override.config)),effectiveTimeZone:deviceTimeZone(device),displayTimeZone:displayZoneOverride(device),source:'device',deviceId:device.id,
  syncTag:'device:'+device.id+':'+(Number(device.dashboardRevision||override.revision)||0)+suffix
 };
 if(profile)return {
  initialized:true,revision:requested?(Number(device.dashboardRevision)||0):profile.revision,
  updatedAt:profile.updatedAt,settings:adjust(upgradeSportsSettings(profile.settings)),effectiveTimeZone:deviceTimeZone(device),displayTimeZone:displayZoneOverride(device),
  source:'profile',profileId:profile.id,profileName:profile.name,deviceId:device.id,
  syncTag:'profile:'+profile.id+':'+profile.revision+suffix
 };
 return {...master,settings:master.settings?adjust(master.settings):master.settings,effectiveTimeZone:device?deviceTimeZone(device):accountTimeZone(),displayTimeZone:displayZoneOverride(device),revision:requested?(Number(device?.dashboardRevision)||0):master.revision,source:'master',deviceId:device?.id||null,
  syncTag:'master:'+(req.owner?.id||'none')+':'+(Number(master.revision)||0)+suffix};
}
// Read-only policy: only an authenticated individual display can query its
// own lock. Account cookies, legacy shared display keys, and IDs are insufficient.
app.get('/dashboard-sync/factory-reset-policy',(req,res)=>{
 const device=deviceFromRequest(req);
 if(!device)return res.status(401).json({error:'Paired display required'});
 res.json({locked:device.controls?.factoryResetLocked===true});
});
app.get('/dashboard-sync/status',(req,res)=>{
 const role=dashboardRole(req),device=deviceFromRequest(req);
 if(device&&!req.query?.deviceId)updateScheduledSelection(req,device);
 const document=scopedDashboardDocument(req);
 if(document.error)return res.status(document.error).json({error:document.message});
 res.json({role,accountId:req.owner?.id||null,initialized:document.initialized,revision:document.revision,
  updatedAt:document.updatedAt,source:document.source,syncTag:document.syncTag,
  effectiveTimeZone:role==='none'?'local':document.effectiveTimeZone,displayTimeZone:role==='none'?null:document.displayTimeZone,serverTime:Date.now(),
  deviceId:device?.id||null,deviceControls:device?deviceEffectiveControls(device,true):null,
  hasDisplayKey:role==='admin'&&!!state.dashboardSync?.displayKeyHash});
});
// Read-only data for paired wall displays. Calendar passwords and EcoFlow
// developer keys never leave this server.
app.get('/dashboard-sync/calendar',async(req,res)=>{
 if(dashboardRole(req)==='none')return res.status(401).json({error:'Pair or sign in to view the calendar'});
 res.json({...await readCalendarFeed('standard'),authoritative:true});
});
// Read-only, tenant-scoped month data. Month padding covers leading/trailing
// week cells and extreme timezone offsets; the daily agenda remains unchanged.
app.get('/dashboard-sync/calendar-grid',async(req,res)=>{
 if(dashboardRole(req)==='none')return res.status(401).json({error:'Pair or sign in to view the calendar'});
 const month=String(req.query.month||'');
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return res.status(400).json({error:'Choose a valid month'});
 const year=Number(month.slice(0,4)),m=Number(month.slice(5))-1,now=new Date();
 if(Math.abs(year*12+m-(now.getUTCFullYear()*12+now.getUTCMonth()))>13)return res.status(400).json({error:'Month outside the available calendar range'});
 const start=new Date(Date.UTC(year,m,-7)).toISOString(),end=new Date(Date.UTC(year,m+1,9)).toISOString();
 const runtime=tenantRuntime(),snapshot=calendarSnapshot(state.accounts);
 runtime.gridCache||=new Map();runtime.gridInflight||=new Map();
 const saved=runtime.gridCache.get(month);
 const valid=saved&&sameCalendarSnapshot(saved.snapshot,state.accounts);
 if(valid&&Date.now()-saved.time<120000)return res.json(saved.payload);
 const current=runtime.gridInflight.get(month);
 if(current&&sameCalendarSnapshot(current.snapshot,state.accounts)){
  const payload=await current.promise;
  if(!payload||!sameCalendarSnapshot(snapshot,state.accounts))return res.status(409).json({error:'Calendar selection changed; refreshing'});
  return res.json(payload);
 }
 if(runtime.gridInflight.size>=4&&!current)return res.status(429).json({error:'Calendar is loading; try again shortly'});
 const promise=(async()=>{
 const events=[],errors={};
 for(const {provider,account} of snapshot){
  try{events.push(...await fetchEvents(provider,start,end,'standard',account,true))}
  catch{errors[provider]='Sync unavailable'}
 }
 if(!sameCalendarSnapshot(snapshot,state.accounts))return null;
 const stale=Object.keys(errors).length>0;
 if(events.length>2500)errors.limit='Too many events; only the first 2500 are shown';
 const payload={month,events:events.length||!stale?events.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(0,2500):valid?saved.payload.events:[],errors,stale:Object.keys(errors).length>0};
 runtime.gridCache.delete(month);
 runtime.gridCache.set(month,{snapshot,time:Date.now(),payload});
 while(runtime.gridCache.size>4)runtime.gridCache.delete(runtime.gridCache.keys().next().value);
 return payload;
 })();
 runtime.gridInflight.set(month,{snapshot,promise});
 try{
  const payload=await promise;
  if(!payload||!sameCalendarSnapshot(snapshot,state.accounts))return res.status(409).json({error:'Calendar selection changed; refreshing'});
  res.json(payload);
 }finally{if(runtime.gridInflight.get(month)?.promise===promise)runtime.gridInflight.delete(month)}
});
installChores(app,{guard,users:()=>database.users,persist,dashboardRole});
installHouseholdDates(app,{state,guard,persist,dashboardRole,deviceFromRequest,accountTimeZone,screenScheduleFor,displayZone:req=>scopedDashboardDocument(req).effectiveTimeZone});
app.get('/dashboard-sync/family-calendar',async(req,res)=>{
 if(dashboardRole(req)==='none')return res.status(401).json({error:'Pair or sign in to view family calendar data'});
 const result=await readCalendarFeed('family');
 res.json(enrichedFamily(result));
});
// The MyVoyageBoard token and last-good snapshot live within the existing
// encrypted tenant record; the dashboard only gets the allowlisted feed.
const voyageService=createMyVoyageBoardService({
 save:()=>writeDatabase(),
 active:tenant=>Object.values(database.users).some(u=>u.tenant===tenant)
});
installMyVoyageBoard(app,{service:voyageService,guard,dashboardRole,
 preview:id=>{const draft=tenantRuntime().previews.get(id);return !!draft&&draft.expiresAt>Date.now()},
 profile:id=>own(state.dashboardProfiles,id)
});
function refreshConnectedVoyages(){
 for(const {tenant} of Object.values(database.users)){
  if(tenant.myVoyageBoard)voyageService.refresh(tenant).catch(()=>{});
 }
}
// Check every 30 seconds; the service enforces the 5-minute upstream cadence.
setInterval(refreshConnectedVoyages,30000).unref();
refreshConnectedVoyages();
app.get('/dashboard-sync/energy',async(req,res)=>{
 if(dashboardRole(req)==='none')return res.status(401).json({error:'Pair or sign in to view energy data'});
 const cfg=ecoConfig();
 if(!cfg)return res.json({connected:false,readings:null});
 const status={connected:true,selected:cfg.selected||'',devices:(cfg.devices||[]).map(d=>({sn:d.sn,name:d.name,online:d.online})),fields:cfg.fields||{}};
 if(!cfg.selected)return res.json({...status,readings:null});
 const now=Date.now();
 try{
  if(ecoCache.selected!==cfg.selected||!ecoCache.payload||now-ecoCache.time>=60000){
   const data=await ecoRequest('/iot-open/sign/device/quota/all',{sn:cfg.selected},cfg);
   const readings=ecoSummary(ecoFlat(data),cfg.fields);
   const device=(cfg.devices||[]).find(d=>d.sn===cfg.selected)||{};
   ecoCache.payload={device:device.name||'EcoFlow device',online:device.online,readings,updatedAt:now};
   ecoCache.selected=cfg.selected;ecoCache.time=now;
  }
  // Only mapped summary readings; no secrets and no raw sensors.
  res.json({...status,readings:ecoCache.payload});
 }catch(e){res.json({...status,readings:ecoCache.payload||null,stale:true,error:'Energy service unavailable'})}
});

// Incoming hooks use an independent, high-entropy, revocable capability URL.
function plexRuntime(tenant){if(!runtime.has(tenant))runtime.set(tenant,{cache:{time:0,events:[]},ecoCache:{time:0,selected:'',payload:null},previews:new Map()});const r=runtime.get(tenant);return r.plex||=( {sessions:new Map(),history:[],rate:0,window:0,artwork:new Map(),polls:new Map()} )}
app.get('/integrations/plex',guard,(req,res)=>{
 const cfg=state.plexHook,r=plexRuntime(req.account.tenant);
 currentPlex(r.sessions);
 const sessions=[...r.sessions.values()].map(({art,summary,ratingKey,...p})=>{
  const cached=r.artwork.get(p.serverId+':'+ratingKey)||{};
  return {...p,webhookArtwork:!!art,posterAvailable:!!(art||cached.plex?.poster||cached.tmdb?.poster),backdropAvailable:!!(cached.plex?.backdrop||cached.tmdb?.backdrop),
   posterSources:{plex:!!(art||cached.plex?.poster),tmdb:!!cached.tmdb?.poster},
   backdropSources:{plex:!!cached.plex?.backdrop,tmdb:!!cached.tmdb?.backdrop},
   tmdbStatus:!state.plexSource?.tmdbToken?'TMDB not configured':cached.tmdbStatus||'Awaiting artwork request from a display using TMDB'};
 });
 res.json({configured:!!cfg?.hash,history:r.history,sessions,source:{plexConfigured:!!state.plexSource?.token,origin:state.plexSource?.origin||'',tmdbConfigured:!!state.plexSource?.tmdbToken,connection:r.connection||null}});
});
app.post('/integrations/plex/rotate',guard,(req,res)=>{
 const secret=crypto.randomBytes(32).toString('hex');state.plexHook={hash:digest(secret)};
 const r=plexRuntime(req.account.tenant);r.sessions.clear();r.artwork.clear();r.polls.clear();r.history=[];persist();
 res.json({url:base+'/api/calendar/webhooks/plex/'+secret});
});
app.delete('/integrations/plex',guard,(req,res)=>{
 delete state.plexHook;const r=plexRuntime(req.account.tenant);r.sessions.clear();r.artwork.clear();r.polls.clear();r.history=[];persist();res.json({ok:true});
});
// Credentials are stored only in the encrypted tenant record and never returned.
app.put('/integrations/plex/source',guard,async(req,res)=>{
 const tenant=req.account.tenant,r=plexRuntime(tenant),old=tenant.plexSource||{},b=req.body||{};
 if(r.configBusy)return res.status(409).json({error:'Connection update in progress'});
 if(r.configAt&&Date.now()-r.configAt<3000)return res.status(429).json({error:'Try again in a few seconds'});
 r.configBusy=true;r.configAt=Date.now();
 try{
  const next={...old};
  if(b.clearPlex===true){delete next.origin;delete next.token;delete next.serverId}
  else if(b.origin!==undefined||b.token!==undefined){
   const origin=plexOrigin(String(b.origin||old.origin||'')),token=String(b.token||old.token||'').trim();
   if(!/^[A-Za-z0-9_-]{8,256}$/.test(token))throw Error('Enter a valid Plex token');
   if(origin!==old.origin&&!b.token)throw Error('Enter a new token for this server address');
   const identity=await plexJSON({origin,token},'/identity');
   const serverId=identity?.MediaContainer?.machineIdentifier;
   if(typeof serverId!=='string'||!serverId||serverId.length>100)throw Error('Could not identify Plex server');
   // Identity can be public; verify credentials on the protected sessions endpoint.
   const sessions=await plexJSON({origin,token},'/status/sessions');
   if(!sessions?.MediaContainer)throw Error('Invalid Plex session response');
   Object.assign(next,{origin,token,serverId});
  }
  if(b.clearTMDB===true)delete next.tmdbToken;
  else if(b.tmdbToken){const token=String(b.tmdbToken).trim();if(!/^[A-Za-z0-9._-]{20,2048}$/.test(token))throw Error('Invalid TMDB read token');next.tmdbToken=token}
  tenant.plexSource=next;r.artwork.clear();r.polls.clear();r.connection=null;persist();
  res.json({ok:true,plexConfigured:!!next.token,tmdbConfigured:!!next.tmdbToken});
 }catch(e){res.status(400).json({error:'Unable to save connection. Check the public HTTPS address and token.'})}
 finally{r.configBusy=false}
});
function enrichPlex(tenant,settings,p){
 const cfg=tenant.plexSource,r=plexRuntime(tenant);
 if(!cfg||(!cfg.token&&!cfg.tmdbToken)||r.busy)return;
 const key=JSON.stringify([p.serverId,p.playerId,p.accountId]),artKey=p.serverId+':'+p.ratingKey;
 if(Date.now()-(r.polls.get(key)||0)<8000)return;
 r.polls.set(key,Date.now());while(r.polls.size>24)r.polls.delete(r.polls.keys().next().value);r.busy=true;
 const same=()=>tenant.plexSource===cfg&&r.sessions.get(key)===p;
 (async()=>{
  let entry=r.artwork.get(artKey);
  if(!entry||Date.now()-entry.time>86400000){entry={time:Date.now()};r.artwork.set(artKey,entry);while(r.artwork.size>8)r.artwork.delete(r.artwork.keys().next().value)}
  if(cfg.token&&cfg.serverId===p.serverId){
   let m=null,ended=false;
   try{
    const doc=await plexJSON(cfg,'/status/sessions');
    if(!doc?.MediaContainer)throw Error('Missing sessions');
    m=findSession(doc,p);
    if(!same())return;
    r.connection='Connected';
    const current=r.sessions.get(key);
    if(m){
     current.missed=0;
     const progress=playbackProgress(m);
     if(progress){current.progress=progress;current.progressSource='server'}
     if(['playing','paused'].includes(m.Player?.state))current.status=m.Player.state;
     current.confirmedAt=Date.now();
    }else if((current.missed=(current.missed||0)+1)>=2){ended=true}
   }catch{r.connection='Server unavailable; using webhooks'}
   if(!same())return;
   // An empty /status/sessions match is not an artwork failure. The
   // authenticated library metadata endpoint can recover both image types.
   // Retry partial caches (for example a poster but no cinematic backdrop).
   const old=entry.plex||{},missing=!old.poster||!old.backdrop||(p.type==='episode'&&(!old.episodeArt||!old.seasonArt));
   if(missing&&Date.now()-(entry.plexAttempt||0)>60000){
    entry.plexAttempt=Date.now();
    const art=await recoverPlexArtwork(cfg,p,m);
    if(!same())return;
    entry.plex={...old};for(const [name,value] of Object.entries(art))if(value)entry.plex[name]=value;
   }
   if(ended){r.sessions.delete(key);return}
  }else if(cfg.token){r.connection='Webhook server differs from configured Plex server'}
  if(!same())return;
  // Retry missing artwork, even when a previous search returned an empty
  // or partial result. Strict TMDB-only profiles never receive Plex images.
  if(cfg.tmdbToken&&tmdbNeeded(settings,entry,p))await refreshTMDB(entry,cfg.tmdbToken,p);
 })().catch(()=>{}).finally(()=>{r.busy=false});
}
function authorizePlex(req,res,next){
 const token=req.params.token;
 if(!/^[a-f0-9]{64}$/.test(token))return res.status(404).json({error:'Not found'});
 const hashed=digest(token),owner=Object.values(database.users).find(u=>u.tenant.plexHook?.hash&&equal(u.tenant.plexHook.hash,hashed));
 if(!owner)return res.status(404).json({error:'Not found'});
 const r=plexRuntime(owner.tenant),now=Date.now();
 if(now-r.window>=60000){r.window=now;r.rate=0}
 if(++r.rate>120)return res.status(429).json({error:'Too many events'});
 req.plexOwner=owner;next();
}
app.post('/webhooks/plex/:token',authorizePlex,express.raw({type:'multipart/form-data',limit:'1280kb'}),(req,res)=>{
 try{
  const {payload,art}=parsePlex(req.body,req.get('Content-Type')),r=plexRuntime(req.plexOwner.tenant);
  currentPlex(r.sessions);
  if(applyPlex(r.sessions,payload,art)){r.history.unshift({event:payload.event,time:Date.now()});r.history=r.history.slice(0,30)}
  res.json({ok:true});
 }catch{return res.status(400).json({error:'Invalid Plex webhook'})}
});
app.get('/dashboard-sync/plex',(req,res)=>{
 if(dashboardRole(req)==='none')return res.status(401).json({error:'Pair or sign in'});
 // The resolved display profile is authoritative; never accept arbitrary target/filter queries.
 const doc=scopedDashboardDocument(req);
 if(doc.error)return res.status(doc.error).json({error:doc.message});
 res.json({playback:visiblePlex(req.owner.tenant,doc.settings||{})});
});
function visiblePlex(tenant,settings){
 if(!tenant.plexHook?.hash||!['card','takeover','full'].includes(settings.plexMode))return null;
 const playback=currentPlex(plexRuntime(tenant).sessions,settings);
 if(!playback||playback.status==='paused'&&settings.plexShowPaused===false)return null;
 const r=plexRuntime(tenant);enrichPlex(tenant,settings,playback);
 const entry=r.artwork.get(playback.serverId+':'+playback.ratingKey)||{},source=settings.plexArtworkSource||'auto',pa=entry.plex||{},ta=entry.tmdb||{};
 const chosen=settings.plexEpisodeArt==='episode'?pa.episodeArt:settings.plexEpisodeArt==='season'?pa.seasonArt:pa.poster;
 const plexPoster=chosen||pa.poster||playback.art;
 const poster=source==='tmdb'?ta.poster:source==='plex'?plexPoster:plexPoster||ta.poster;
 const backdrop=source==='tmdb'?ta.backdrop:source==='plex'?pa.backdrop:pa.backdrop||ta.backdrop;
 const {accountId,serverId,playerId,ratingKey,account,art,missed,...safe}=playback;
 return {...safe,art:settings.plexPoster===false?'':poster||'',backdrop:settings.plexMode==='full'&&settings.plexBackdrop!==false?backdrop||'':'',artSource:(poster&&poster===ta.poster||backdrop&&backdrop===ta.backdrop)?'TMDB':'Plex'};
}
app.get('/dashboard-profiles/draft-preview/:id/plex',guard,(req,res)=>{
 const draft=tenantRuntime().previews.get(req.params.id);
 if(!draft||draft.expiresAt<Date.now())return res.status(404).json({error:'Preview expired'});
 res.json({playback:visiblePlex(req.account.tenant,draft.settings)});
});
app.get('/dashboard-profiles/:id/plex',guard,(req,res)=>{
 const profile=state.dashboardProfiles[req.params.id];
 if(!profile)return res.status(404).json({error:'Profile not found'});
 res.json({playback:visiblePlex(req.account.tenant,profile.settings)});
});
// Resolve news preferences from the authenticated tenant's effective dashboard,
 // not from a location/feed URL sent by the display.
app.get('/dashboard-sync/news',async(req,res)=>{
 if(dashboardRole(req)==='none')return res.status(401).json({error:'Pair or sign in'});
 const doc=scopedDashboardDocument(req);
 if(doc.error)return res.status(doc.error).json({error:doc.message});
 try{res.json(await getDashboardNews(req.owner.tenant,doc.settings||{}))}catch{res.status(503).json({error:'News temporarily unavailable'})}
});
app.get('/dashboard-profiles/draft-preview/:id/news',guard,async(req,res)=>{
 const draft=tenantRuntime().previews.get(req.params.id);
 if(!draft||draft.expiresAt<Date.now())return res.status(404).json({error:'Preview expired'});
 try{res.json(await getDashboardNews(req.owner.tenant,draft.settings))}catch{res.status(503).json({error:'News temporarily unavailable'})}
});
app.get('/dashboard-profiles/:id/news',guard,async(req,res)=>{
 const profile=state.dashboardProfiles[req.params.id];
 if(!profile)return res.status(404).json({error:'Profile not found'});
 try{res.json(await getDashboardNews(req.owner.tenant,profile.settings))}catch{res.status(503).json({error:'News temporarily unavailable'})}
});
app.get('/dashboard-sync/settings',(req,res)=>{
 if(dashboardRole(req)==='none')return res.status(401).json({error:'Sign in as admin or pair this wall display'});
 const device=deviceFromRequest(req);
 if(device&&!req.query?.deviceId)updateScheduledSelection(req,device);
 const doc=scopedDashboardDocument(req);
 if(doc.error)return res.status(doc.error).json({error:doc.message});
 res.json({...doc,...(device?{settings:{...doc.settings,...readability(device.controls)},deviceControls:deviceEffectiveControls(device,true)}:{}),serverTime:Date.now()});
});
app.put('/dashboard-sync/settings',guard,(req,res)=>{
 const expected=req.body?.revision;
 if(!Number.isSafeInteger(expected)||expected<0)return res.status(400).json({error:'Missing settings revision'});
 const deviceId=String(req.query?.deviceId||'').trim();
 const device=deviceId?state.displayDevices?.[deviceId]:null;
 if(deviceId&&!device)return res.status(404).json({error:'Target display not found'});
 if(deviceId&&!state.dashboardSync?.config)return res.status(409).json({error:'Publish the shared master dashboard first'});
 const previous=device?Number(device.dashboardRevision||device.dashboardSettings?.revision)||0:Number(state.dashboardSync?.revision)||0;
 if(expected!==previous)return res.status(409).json({error:'Settings changed on another screen. Reload before saving.',revision:previous});
 let settings;
 try{settings=sanitizeDashboardConfig(upgradeSportsSettings(req.body?.settings))}
 catch(e){return res.status(400).json({error:e.message})}
 if(device){
  device.dashboardRevision=previous+1;
  delete device.profileId; // Editing a TV directly intentionally switches it to custom.
  device.dashboardSettings={config:settings,revision:device.dashboardRevision,updatedAt:Date.now()};
 }else{
  state.dashboardSync||={};
  delete settings.timeZone;
  state.dashboardSync.config=settings;
  state.dashboardSync.revision=previous+1;
  state.dashboardSync.updatedAt=Date.now();
 }
 persist();
 res.json(scopedDashboardDocument(req));
});
// Clear only a selected device's override; it immediately inherits the master.
app.delete('/dashboard-sync/settings',guard,(req,res)=>{
 const id=String(req.query?.deviceId||'').trim();
 const device=id?state.displayDevices?.[id]:null;
 if(!device)return res.status(404).json({error:'Select a paired display'});
 device.dashboardRevision=(Number(device.dashboardRevision||device.dashboardSettings?.revision)||0)+1;
 delete device.dashboardSettings;
 delete device.profileId;
 persist();
 res.json(scopedDashboardDocument(req));
});
app.post('/dashboard-sync/display-key',guard,(_req,res)=>{
 const raw=crypto.randomBytes(32).toString('hex');
 state.dashboardSync||={};
 state.dashboardSync.displayKeyHash=crypto.createHash('sha256').update(raw).digest('hex');
 persist();
 // The raw key is only returned once to the authenticated admin.
 res.json({displayKey:raw});
});
app.delete('/dashboard-sync/display-key',guard,(_req,res)=>{
 if(state.dashboardSync)delete state.dashboardSync.displayKeyHash;
 persist();
 res.json({ok:true});
});

app.use((_req,res)=>res.status(404).json({error:'Not found'}));
app.listen(port,'0.0.0.0',()=>console.log('Calendar Connect listening on',port,'configured:',ready()));
