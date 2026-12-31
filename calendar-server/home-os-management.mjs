// Account-scoped native Home OS protocol. No arbitrary command, URL, shell, or
// executable arguments are accepted. Device tokens never authorize enrollment
// of commands; the browser and native agent have independent heartbeats.
import crypto from 'node:crypto';
import {recordHealth,healthHistory,historyRanges} from './health-history.mjs';
export const actions=Object.freeze(['restart-chromium','restart-os','shutdown','factory-reset','check-updates','install-update']);
export const defaults=Object.freeze({sleepMode:'power-save',alertMode:'critical',networkRecovery:true,maintenanceEnabled:false,maintenanceStart:'02:00',maintenanceEnd:'04:00',autoInstall:false});
export const dimDefaults=Object.freeze({showDate:true,showTemperature:false,brightness:25});
export function validatedDimClock(value){
 if(!value||Array.isArray(value)||Object.keys(value).sort().join(',')!==Object.keys(dimDefaults).sort().join(',')||
 typeof value.showDate!=='boolean'||typeof value.showTemperature!=='boolean'||!Number.isInteger(value.brightness)||value.brightness<5||value.brightness>50)throw Error('Invalid dim clock settings');
 return {showDate:value.showDate,showTemperature:value.showTemperature,brightness:value.brightness};
}
export function weatherSample(value,now){
 if(!value||number(value.temperature,-150,150)===null||!['F','C'].includes(value.unit)||number(value.ageSeconds,0,2700)===null)return null;
 return {temperature:value.temperature,unit:value.unit,reportedAt:now-value.ageSeconds*1000};
}
export function freshWeather(sample,now){
 if(!sample)return null;
 const ageSeconds=(now-sample.reportedAt)/1000;
 if(!Number.isFinite(ageSeconds)||ageSeconds<0||ageSeconds>=2700)return null;
 return {temperature:sample.temperature,unit:sample.unit,ageSeconds};
}
const hhmm=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const ident=/^[a-f0-9]{32}$/;
const versions=/^2\.0\.0 Alpha [23567](?: Trial [1-9]\d{0,5})?$/;
const number=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max?v:null;
const enumValue=(v,allowed)=>allowed.includes(v)?v:null;
const version=v=>typeof v==='string'&&(versions.test(v)||v==='2.0.0 Alpha 4 Storage Pilot')?v:null;
const slotVersion=v=>v==='Incomplete'?v:version(v);
const time=v=>Number.isSafeInteger(v)&&v>=0&&v<=4102444800?v:null;
const storage=v=>{const total=number(v?.total,1,2**50),free=number(v?.free,0,total??0);return total!==null&&free!==null?{total,free}:null};
export const slotSyncDays=Object.freeze([0,3,7,14]);
export const validatedSlotSyncDays=value=>{if(!slotSyncDays.includes(value))throw Error('Invalid standby synchronization period');return value};
const updateStates=['Slot sync installing','Slot synchronized','Slot sync deferred','Slot sync cancelled','Installing','Trial queued','Promoted','Rolled back','Health check failed','Update refused','Update failed'];
const recoveryStates=['Requested dashboard refresh','Restarted Chromium after missing heartbeat','Dashboard heartbeat restored','Remote Chromium restart','Wi-Fi reconnect requested','Network restored'];
export function validatedConfig(value){
 if(!value||Array.isArray(value)||Object.keys(value).sort().join(',')!==Object.keys(defaults).sort().join(','))throw Error('Invalid management settings');
 if(!['power-save','black','night-clock'].includes(value.sleepMode)||!['admin','critical','all'].includes(value.alertMode)||
 !['networkRecovery','maintenanceEnabled','autoInstall'].every(k=>typeof value[k]==='boolean')||
 !hhmm.test(value.maintenanceStart)||!hhmm.test(value.maintenanceEnd)||value.maintenanceStart===value.maintenanceEnd)throw Error('Invalid management settings');
 return Object.fromEntries(Object.keys(defaults).map(k=>[k,value[k]]));
}
const bootId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const phases=new Set(['Checking for signed OTA updates','Preparing signed OTA update','Preparing signed USB update','Verifying OTA manifest signature','Verifying USB signature','Checking inactive root filesystem','Assigning unique root filesystem UUID','Verifying inactive root filesystem','Checking inactive boot filesystem','Preparing trial boot','Preparing standby slot','Preparing standby synchronization','Restarting into trial slot','Update failed','Downloading changed blocks','Using full signed package',
 ...['root','boot'].flatMap(kind=>['Comparing '+kind+' partition','Downloading and checking '+kind+' package','Copying and checking '+kind+' package','Writing '+kind+' partition','Syncing '+kind+' partition','Verifying '+kind+' partition'])]);
export function sanitizeSlotSync(value){
 if(!value||!['disabled','waiting','monitoring','ready','synchronized','newer-update'].includes(value.state)||!slotSyncDays.includes(value.days)
    ||!Number.isInteger(value.seconds)||value.seconds<0||value.seconds>14*86400)return null;
 return {state:value.state,days:value.days,seconds:value.seconds};
}
function sanitizeLive(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const check=value.check,progress=value.progress,receipt=value.rebootReceipt,slotSync=sanitizeSlotSync(value.slotSync);
 const rebootReceipt=receipt&&typeof receipt.id==='string'&&ident.test(receipt.id)&&typeof receipt.before==='string'&&bootId.test(receipt.before)?{id:receipt.id,before:receipt.before}:null;
 const result=check&&typeof check.generation==='string'&&ident.test(check.generation)&&['available','current','checking','failed'].includes(check.state)?{generation:check.generation,state:check.state}:null;
 const total=number(progress?.total,1,2**40),done=number(progress?.done,0,total??0);
 return {boot:typeof value.boot==='string'&&bootId.test(value.boot)?value.boot:null,
  ...(rebootReceipt?{rebootReceipt}:{}),...(slotSync?{slotSync}:{}),...(value.dimClock===true?{dimClock:true}:{}),
  restart:typeof value.restart==='string'&&ident.test(value.restart)?value.restart:null,check:result,
  progress:phases.has(progress?.phase)?{phase:progress.phase,percent:total!==null&&done!==null?Math.floor(100*done/total):null,...(total!==null&&done!==null?{done,total}:{})}:null};
}
// Dispatch expiry is independent of time allowed to observe the result.
const observationMs={'restart-chromium':180000,'restart-os':300000,'check-updates':240000,'install-update':130*60000,'shutdown':90000,'factory-reset':90000};
const pendingStates=['queued','dispatched','accepted','started'];
const deadline=c=>c.state==='started'?(c.observeUntil||c.expires):c.expires;
const effectiveState=(c,now)=>pendingStates.includes(c.state)&&deadline(c)<=now?(c.state==='queued'?'expired':'outcome-unknown'):c.state;
export function commandObservation(c,t){
 const base=c.baseline,live=t.live||{};
 if(c.action==='restart-os'&&['started','outcome-unknown'].includes(c.state)&&base&&live.rebootReceipt?.id===c.id&&
    base.boot===live.rebootReceipt.before&&live.boot&&live.boot!==base.boot&&t.dashboard==='healthy')
  return {state:'completed',result:'reboot-observed'};
 if(c.state!=='started'||!base)return null;
 if(c.action==='restart-chromium'&&live.restart===c.id&&t.dashboard==='healthy')return {state:'completed',result:'chromium-healthy'};
 if(c.action==='restart-os'&&t.alpha<7&&base.boot&&live.boot&&base.boot!==live.boot)return {state:'completed',result:'reboot-observed'};
 if(c.action==='check-updates'&&live.check&&live.check.generation!==base.check&&live.check.state!=='checking')
  return {state:live.check.state==='failed'?'failed':'completed',result:'check-'+live.check.state};
 if(c.action==='install-update'){
  if(base.target&&base.target!==base.version&&t.version===base.target&&t.active&&t.active===t.stable&&!t.trial)
   return {state:'completed',result:'update-promoted'};
  // Do not treat old update history, an unfinished trial, or loss of contact as failure.
  const last=t.updates?.at(-1);
  if(!t.busy&&!t.trial&&last&&last.time>=Math.floor(c.updated/1000)&&JSON.stringify(last)!==base.lastUpdate){
   if(last.status==='Rolled back')return {state:'failed',result:'update-rolled-back'};
   if(['Update failed','Update refused'].includes(last.status))return {state:'failed',result:'update-failed'};
  }
 }
 // Loss of contact alone can never confirm shutdown or reset.
 return null;
}
export function sanitizeTelemetry(b){
 const history=(rows,allowed,key)=>Array.isArray(rows)?rows.slice(-12).filter(x=>x&&allowed.includes(x[key])&&time(x.time)!==null).map(x=>({time:x.time,[key]:x[key],...(version(x.version)?{version:x.version}:{})})):[];
 if(!b||![5,6,7].includes(b.alpha)||b.protocol!==1)throw Error('Unsupported native agent protocol');
 return {protocol:1,alpha:b.alpha,version:version(b.version),active:enumValue(b.active,['A','B']),stable:enumValue(b.stable,['A','B']),trial:b.trial===true,
  uptime:number(b.uptime,0,2**31),cpuTemp:number(b.cpuTemp,-20,150),memoryPercent:number(b.memoryPercent,0,100),wifiSignal:number(b.wifiSignal,0,100),
  root:storage(b.root),shared:storage(b.shared),undervoltage:b.undervoltage===true,network:enumValue(b.network,['connected','disconnected','unknown']),
  dashboard:enumValue(b.dashboard,['healthy','unresponsive','starting','unknown']),busy:b.busy!==false,
  available:version(b.available),slots:{A:slotVersion(b.slots?.A),B:slotVersion(b.slots?.B)},live:sanitizeLive(b.live),
  recovery:history(b.recovery,recoveryStates,'action'),updates:history(b.updates,updateStates,'status')};
}
export function healthAlerts(t){
 if(!t)return [];
 const a=[];
 if(t.cpuTemp!==null&&t.cpuTemp>=80)a.push({code:'temperature',severity:t.cpuTemp>=85?'critical':'warning'});
 if(t.root&&t.root.free<1024**3)a.push({code:'root-storage',severity:t.root.free<512*1024**2?'critical':'warning'});
 if(t.shared&&t.shared.free<1024**3)a.push({code:'shared-storage',severity:t.shared.free<512*1024**2?'critical':'warning'});
 if(t.wifiSignal!==null&&t.wifiSignal<35)a.push({code:'wifi',severity:'warning'});
 if(t.undervoltage)a.push({code:'undervoltage',severity:'critical'});
 if(t.network==='disconnected')a.push({code:'network',severity:'critical'});
 if(t.dashboard==='unresponsive')a.push({code:'dashboard',severity:'warning'});
 return a;
}
// Only keep recent telemetry in memory, rather than rewriting the encrypted
// store every polling interval. Settings and bounded action audit are durable.
export function installHomeOSManagement(app,{state,guard,persist,persistHealth=persist,deviceFromRequest,checkPassword,rate,bad,screenScheduleFor,displayHeartbeats}){
 const agents=new Map();
 let lastHealthFlush=0;
 const current=d=>agents.get(d.id);
 const onlineWindow=r=>r?.data?.live?20000:75000;
 const config=d=>{try{return validatedConfig(d.managementConfig)}catch{return {...defaults}}};
 const syncDays=d=>slotSyncDays.includes(d.slotSyncDays)?d.slotSyncDays:7;
 const dimClock=d=>{try{return validatedDimClock(d.dimClock)}catch{return {...dimDefaults}}};
 function expire(d,now){
  const c=d.managementCommand;
  if(c&&effectiveState(c,now)!==c.state){c.state=effectiveState(c,now);c.updated=now;audit(d,c)}
 }
 function view(d){
  const now=Date.now(),r=current(d),online=!!r&&now-r.at<onlineWindow(r);
  return {supported:!!r||!!d.managementConfig,online,lastSeen:r?.at||null,telemetry:r?.data||null,alerts:online?healthAlerts(r.data):[],config:config(d),slotSyncDays:syncDays(d),dimClock:dimClock(d),
   command:d.managementCommand?publicCommand(d.managementCommand,now):null,history:(d.managementAudit||[]).slice(-12)};
 }
 function publicCommand(c,now){return {id:c.id,action:c.action,created:c.created,expires:c.expires,state:effectiveState(c,now),updated:c.updated,result:c.result||null}}
 function audit(d,c){d.managementAudit=[...(d.managementAudit||[]).filter(x=>x.id!==c.id),publicCommand(c,Date.now())].slice(-24);persist()}
 app.post('/display/os-agent/poll',(req,res)=>{
  const d=deviceFromRequest(req);if(!d)return res.status(401).json({error:'Paired device required'});
  let data;try{data=sanitizeTelemetry(req.body?.telemetry)}catch(e){return res.status(400).json({error:e.message})}
  const now=Date.now();agents.set(d.id,{at:now,data});
  const heartbeat=displayHeartbeats.get(d.id);
  const sampled=recordHealth(d,data,now,healthAlerts(data),onlineWindow(current(d)),!!heartbeat&&now-heartbeat.lastSeen<75000);
  if(sampled&&now-lastHealthFlush>=5*60000){persistHealth();lastHealthFlush=now}
  if(!d.managementConfig){d.managementConfig={...defaults};persist()}
  expire(d,now);const c=d.managementCommand;
  const ack=req.body?.ack;let acknowledged=null;
  if(c&&ack&&ack.id===c.id&&ident.test(ack.id)&&deadline(c)>now&&((c.state==='dispatched'&&['accepted','refused'].includes(ack.state))||(c.state==='accepted'&&['started','refused','failed'].includes(ack.state))||(c.state==='started'&&ack.state==='failed'))){
   c.state=ack.state;c.updated=now;
   if(c.state==='started'){
    c.baseline={boot:data.live?.boot,check:data.live?.check?.generation||null,version:data.version,target:data.available,lastUpdate:JSON.stringify(data.updates.at(-1)||null)};
    if(data.live)c.observeUntil=now+observationMs[c.action];
   }
   audit(d,c);acknowledged=c.id;
  }
  if(c&&['started','outcome-unknown'].includes(c.state)&&!ack&&now-c.created<=86400000){
   const observed=commandObservation(c,data);
   if(observed){Object.assign(c,observed,{updated:now});audit(d,c)}
  }
  let command=null;
  if(c?.state==='queued'&&c.expires>now){
   // One dispatch only, persisted before responding. If transport is lost the
   // operator sees outcome unknown; the device never repeats the action.
   if(c.action==='factory-reset'&&d.controls?.factoryResetLocked===true){c.state='refused';c.updated=now;audit(d,c)}
   else {c.state='dispatched';c.updated=now;audit(d,c);command={id:c.id,action:c.action,expires:c.expires};}
  }
  const hb=displayHeartbeats.get(d.id);
  res.json({deviceId:d.id,serverTime:now,command,acknowledged,config:config(d),slotSyncDays:syncDays(d),screenSchedule:screenScheduleFor(d),dimClock:dimClock(d),dimWeather:dimClock(d).showTemperature?freshWeather(hb?.dimWeather,now):null,
   maintenanceSafe:!!hb&&now-hb.lastSeen<45000&&hb.maintenanceSafe===true});
 });
 app.get('/display/devices/:id/health-history',guard,(req,res)=>{
  const d=state.displayDevices[req.params.id];if(!d)return res.status(404).json({error:'Display not found'});
  const range=req.query.range||'24h';if(!historyRanges.includes(range))return res.status(400).json({error:'Invalid history range'});
  res.json(healthHistory(d,range,Date.now()));
 });
 app.put('/display/devices/:id/management',guard,(req,res)=>{
  const d=state.displayDevices[req.params.id];if(!d)return res.status(404).json({error:'Display not found'});
  if(!current(d)&&!d.managementConfig)return res.status(409).json({error:'Command Center OS agent has not connected'});
  try{const {dimClock:rawDim,...rawConfig}=req.body||{};const cfg=validatedConfig(rawConfig),dim=rawDim===undefined?undefined:validatedDimClock(rawDim);d.managementConfig=cfg;if(dim!==undefined)d.dimClock=dim;persist();res.json({management:view(d)})}catch(e){res.status(400).json({error:e.message})}
 });
 app.put('/display/devices/:id/slot-sync',guard,(req,res)=>{
  const d=state.displayDevices[req.params.id];if(!d)return res.status(404).json({error:'Display not found'});
  if(!current(d)?.data?.live?.slotSync)return res.status(409).json({error:'A synchronization-capable OS agent must connect first'});
  try{d.slotSyncDays=validatedSlotSyncDays(req.body?.days);persist();res.json({management:view(d)})}
  catch(e){res.status(400).json({error:e.message})}
 });
 app.post('/display/devices/:id/os-command',guard,(req,res)=>{
  const d=state.displayDevices[req.params.id];if(!d)return res.status(404).json({error:'Display not found'});
  const action=req.body?.action,now=Date.now(),agent=current(d);
  if(!actions.includes(action)||req.body?.confirm!==true)return res.status(400).json({error:'Confirm a supported device command'});
  if(!agent||now-agent.at>=Math.min(45000,onlineWindow(agent)))return res.status(409).json({error:'Command Center OS agent is not connected'});
  if(agent.data.busy||agent.data.trial)return res.status(409).json({error:'Device maintenance or trial is active'});
  if(action==='install-update'&&(!displayHeartbeats.get(d.id)?.maintenanceSafe||now-displayHeartbeats.get(d.id).lastSeen>=45000))return res.status(409).json({error:'Wait until the dashboard is idle'});
  if(action==='factory-reset'&&d.controls?.factoryResetLocked===true)return res.status(409).json({error:'Factory Reset is locked'});
  if(action!=='check-updates'){
   const a=rate(req);if(a.blocked)return res.status(429).json({error:'Too many confirmation attempts; try later'});
   if(!checkPassword(req.account,req.body?.password)){bad(a);return res.status(401).json({error:'Incorrect current account password'})}
  }
  expire(d,now);
  if(d.managementCommand&&pendingStates.includes(effectiveState(d.managementCommand,now)))return res.status(409).json({error:'Wait for the previous command to expire'});
  d.managementCommand={id:crypto.randomBytes(16).toString('hex'),action,created:now,expires:now+90000,state:'queued',updated:now};
  audit(d,d.managementCommand);res.status(202).json({command:publicCommand(d.managementCommand,now)});
 });
 return {view,remove:id=>agents.delete(id),displayAlerts:d=>{
  const r=current(d),mode=config(d).alertMode;
  return !r||Date.now()-r.at>=onlineWindow(r)||mode==='admin'?[]:healthAlerts(r.data).filter(a=>mode==='all'||a.severity==='critical');
 }};
}
