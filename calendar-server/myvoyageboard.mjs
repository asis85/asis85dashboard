// Tenant-scoped, read-only MyVoyageBoard API v1 connector.
// The caller persists the tenant in the existing encrypted database.
export const VOYAGE_SYNC_MS=5*60*1000;
const MIN_MANUAL_MS=5000,MAX_BYTES=65536;
const origins=new Set(['https://myvoyageboard.com','https://www.myvoyageboard.com']);
const errorText={
 unavailable:'MyVoyageBoard is temporarily unavailable.',
 unauthorized:'Access token rejected or revoked. Generate a new token in MyVoyageBoard.',
 rate_limited:'MyVoyageBoard is rate limiting requests. Retry later.',
 invalid_response:'MyVoyageBoard returned an unexpected API response.'
};
class VoyageError extends Error{
 constructor(code,status=502,message=errorText[code]||'MyVoyageBoard request failed.'){super(message);this.code=code;this.status=status}
}
function bad(message){return new VoyageError('invalid_config',400,message)}
export function voyageEndpoint(value){
 if(typeof value!=='string'||value.length>512)throw bad('Enter the HTTPS connector URL from MyVoyageBoard.');
 let u;try{u=new URL(value.trim())}catch{throw bad('Enter a valid HTTPS connector URL.')}
 if(!origins.has(u.origin)||u.username||u.password||u.hash||u.pathname!=='/api/dashboard-feed.php')
  throw bad('Use the dashboard-feed.php HTTPS URL on myvoyageboard.com or www.myvoyageboard.com.');
 const keys=[...u.searchParams.keys()];
 if(keys.length>1||keys.some(k=>k!=='timezone'))throw bad('Only the optional timezone parameter is supported.');
 const zone=u.searchParams.get('timezone')||'UTC';
 if(!/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+.-]+)+)$/.test(zone)||zone.length>80)
  throw bad('Use a valid IANA time zone in the connector URL.');
 try{new Intl.DateTimeFormat('en-US',{timeZone:zone})}catch{throw bad('Use a valid IANA time zone in the connector URL.')}
 u.searchParams.set('timezone',zone);
 return u.href;
}
function voyageToken(value){
 if(typeof value!=='string'||!/^mvbcc_[a-z0-9]{1,32}\.[a-f0-9]{64}$/.test(value.trim()))throw bad('Paste a valid Command Center access token, not your MyVoyageBoard password.');
 return value.trim();
}
function validDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date=new Date(value+'T00:00:00Z');
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
function text(value,max,required=false){
 if(typeof value!=='string'||value.length>max||(required&&!value.trim()))throw new VoyageError('invalid_response');
 return value.trim();
}
export function normalizeVoyageFeed(data){
 if(!data||data.ok!==true||data.schemaVersion!==1||!Array.isArray(data.voyages)||data.voyages.length>20)throw new VoyageError('invalid_response');
 return data.voyages.map(v=>{
  if(!v||!validDate(v.startDate))throw new VoyageError('invalid_response');
  // Never retain any other field, even if an upstream service sends it.
  return {name:text(v.name,240,true),startDate:v.startDate,ship:text(v.ship,160,true),port:text(v.port,160)};
 }).sort((a,b)=>a.startDate.localeCompare(b.startDate)||a.name.localeCompare(b.name)||a.ship.localeCompare(b.ship));
}
function todayAt(endpoint,now){
 const zone=new URL(endpoint).searchParams.get('timezone')||'UTC';
 const f=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
 const p=Object.fromEntries(f.formatToParts(new Date(now)).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day;
}
async function readJSON(response){
 if(!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')||Number(response.headers.get('content-length'))>MAX_BYTES||!response.body)throw new VoyageError('invalid_response');
 const reader=response.body.getReader(),parts=[];let size=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BYTES)throw new VoyageError('invalid_response');parts.push(value)}
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
 }catch(e){if(e instanceof VoyageError)throw e;throw new VoyageError('invalid_response')}
 finally{try{await reader.cancel()}catch{}reader.releaseLock()}
}
async function fetchVoyages(fetcher,endpoint,token){
 let response;
 try{
  // Never send a credential to arbitrary origins or redirects.
  response=await fetcher(voyageEndpoint(endpoint),{method:'GET',headers:{Authorization:'Bearer '+voyageToken(token),Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(12000),cache:'no-store'});
 }catch(e){if(e instanceof VoyageError)throw e;throw new VoyageError('unavailable')}
 if(!response.ok){
  try{await response.body?.cancel()}catch{}
  if(response.status===401||response.status===403)throw new VoyageError('unauthorized',422);
  if(response.status===429)throw new VoyageError('rate_limited',429);
  throw new VoyageError('unavailable');
 }
 return normalizeVoyageFeed(await readJSON(response));
}
export function createMyVoyageBoardService({fetcher=fetch,now=Date.now,save,active=()=>true}={}){
 if(typeof save!=='function')throw Error('Voyage storage callback required');
 const controls=new WeakMap();
 const control=t=>{if(!controls.has(t))controls.set(t,{generation:0,connecting:false,refresh:null,lastConnectAttempt:-Infinity,authBlocked:false});return controls.get(t)};
 const ensure=t=>{if(!active(t))throw new VoyageError('account_changed',409,'Account changed. Sign in again.')};
 function replace(t,value){
  ensure(t);
  const old=t.myVoyageBoard;
  if(value)t.myVoyageBoard=value;else delete t.myVoyageBoard;
  try{save()}catch{if(old)t.myVoyageBoard=old;else delete t.myVoyageBoard;throw new VoyageError('storage',503,'Could not save the connection. Existing settings are unchanged.')}
 }
 function display(t){
  ensure(t);
  const cfg=t.myVoyageBoard;
  if(!cfg)return {connected:false,status:'not_connected',stale:false,lastSuccessfulSync:null,voyage:null,voyages:[]};
  let voyages=[];
  const blocked=control(t).authBlocked||cfg.error==='unauthorized';
  if(!blocked){
   try{const today=todayAt(cfg.endpoint,now());voyages=normalizeVoyageFeed({ok:true,schemaVersion:1,voyages:cfg.voyages||[]}).filter(v=>v.startDate>=today)}catch{}
  }
  const status=blocked?'reauth_required':cfg.error||!cfg.lastSuccessfulSync||now()-cfg.lastSuccessfulSync>VOYAGE_SYNC_MS*2?'stale':'connected';
  return {connected:true,status,stale:status!=='connected',lastSuccessfulSync:cfg.lastSuccessfulSync||null,voyage:voyages[0]||null,voyages};
 }
 function status(t){
  const cfg=t.myVoyageBoard,view=display(t);
  return {...view,endpoint:cfg?.endpoint||'',lastAttempt:cfg?.lastAttempt||null,error:view.status==='reauth_required'?errorText.unauthorized:cfg?.error?errorText[cfg.error]||errorText.unavailable:''};
 }
 async function connect(t,body){
  ensure(t);const endpoint=voyageEndpoint(body?.endpoint),token=voyageToken(body?.token),c=control(t);
  if(c.connecting)throw new VoyageError('busy',409,'A connection test is already running.');
  if(now()-c.lastConnectAttempt<MIN_MANUAL_MS)throw new VoyageError('rate_limited',429,'Wait a few seconds before testing again.');
  c.lastConnectAttempt=now();c.connecting=true;
  const generation=++c.generation,started=now();
  try{
   const voyages=await fetchVoyages(fetcher,endpoint,token);
   ensure(t);if(c.generation!==generation)throw new VoyageError('account_changed',409,'Connection changed. Try again.');
   replace(t,{endpoint,token,voyages,lastSuccessfulSync:now(),lastAttempt:started,error:null});
   c.authBlocked=false;return status(t);
  }finally{c.connecting=false}
 }
 async function refresh(t,{force=false}={}){
  ensure(t);const cfg=t.myVoyageBoard,c=control(t);
  if(!cfg||c.connecting)return status(t);
  if(c.refresh)return c.refresh;
  if(now()-(cfg.lastAttempt||0)<(force?MIN_MANUAL_MS:VOYAGE_SYNC_MS))return status(t);
  const generation=c.generation,started=now();
  const task=(async()=>{
   let voyages,error=null;
   try{voyages=await fetchVoyages(fetcher,cfg.endpoint,cfg.token)}catch(e){error=e instanceof VoyageError?e.code:'unavailable'}
   if(!active(t)||c.generation!==generation||t.myVoyageBoard!==cfg)return status(t);
   const updated={...cfg,lastAttempt:started,error};
   if(!error){updated.voyages=voyages;updated.lastSuccessfulSync=now()}
   else if(error==='unauthorized'){c.authBlocked=true;updated.voyages=[];updated.lastSuccessfulSync=null}
   replace(t,updated);if(!error)c.authBlocked=false;
   return status(t);
  })();
  c.refresh=task;
  try{return await task}finally{if(c.refresh===task)c.refresh=null}
 }
 function disconnect(t){
  ensure(t);const c=control(t);c.generation++;
  if(t.myVoyageBoard)replace(t,null);
  c.authBlocked=false;return status(t);
 }
 return {status,display,connect,refresh,disconnect};
}
// Admin routes require the existing signed-in tenant guard and write-origin
// protection. Display routes reuse the same owner resolver as calendars/Plex.
export function installMyVoyageBoard(app,{service,guard,dashboardRole,preview,profile}){
 const admin='/integrations/myvoyageboard';
 const safe=fn=>async(req,res)=>{try{await fn(req,res)}catch(e){
  const known=e instanceof VoyageError;res.status(known?e.status:503).json({error:known?e.message:'MyVoyageBoard connection temporarily unavailable.'});
 }};
 const tenant=req=>req.owner?.tenant;
 app.get(admin,guard,safe((req,res)=>res.json(service.status(tenant(req)))));
 app.put(admin,guard,safe(async(req,res)=>res.json(await service.connect(tenant(req),req.body))));
 app.post(admin+'/refresh',guard,safe(async(req,res)=>res.json(await service.refresh(tenant(req),{force:true}))));
 app.delete(admin,guard,safe((req,res)=>res.json(service.disconnect(tenant(req)))));
 async function send(req,res){
  const t=tenant(req);
  // Background sync normally keeps the encrypted snapshot fresh. A newly
  // opened display can also trigger an overdue sync; requests are deduplicated.
  try{await service.refresh(t)}catch{}
  if(dashboardRole(req)==='none')return res.status(401).json({error:'Pair or sign in to view voyages'});
  res.json({...service.display(t),accountId:req.owner.id});
 }
 app.get('/dashboard-sync/myvoyageboard',safe(async(req,res)=>{
  if(!req.owner||dashboardRole(req)==='none')return res.status(401).json({error:'Pair or sign in to view voyages'});
  await send(req,res);
 }));
 app.get('/dashboard-profiles/draft-preview/:id/myvoyageboard',guard,safe(async(req,res)=>{
  if(!preview(req.params.id))return res.status(404).json({error:'Preview expired'});
  await send(req,res);
 }));
 app.get('/dashboard-profiles/:id/myvoyageboard',guard,safe(async(req,res)=>{
  if(!profile(req.params.id))return res.status(404).json({error:'Profile not found'});
  await send(req,res);
 }));
}
