import {randomBytes} from 'node:crypto';
export const readabilityDefaults=Object.freeze({viewingDistance:'standard',viewingDistanceFeet:7,viewingScreenInches:0,displayTextScale:100});
export function readability(raw={},strict=false){
 const valid={viewingDistance:v=>['standard','close','room','far','custom'].includes(v),viewingDistanceFeet:v=>Number.isInteger(v)&&v>=1&&v<=30,viewingScreenInches:v=>Number.isInteger(v)&&(v===0||v>=7&&v<=120),displayTextScale:v=>Number.isInteger(v)&&v>=80&&v<=160};
 const result={};
 for(const [k,test] of Object.entries(valid)){if(test(raw[k]))result[k]=raw[k];else if(strict&&Object.hasOwn(raw,k))throw Error('Invalid '+k);else if(!strict)result[k]=readabilityDefaults[k]}
 return result;
}
export function migrateReadability(tenant){
 let changed=false;
 for(const d of Object.values(tenant.displayDevices||{})){
  d.controls||={};
  if(d.readabilityMigrated===true)continue;
  const legacy=d.dashboardSettings?.config||tenant.dashboardProfiles?.[d.profileId]?.settings||tenant.dashboardSync?.config||{};
  Object.assign(d.controls,readability({...legacy,...d.controls}));d.readabilityMigrated=true;
  d.controls.revision=(Number(d.controls.revision)||0)+1;changed=true;
 }
 return changed;
}
const DAY=86400000,WINDOW=5*60000;
const dateKey=d=>d.toISOString().slice(0,10);
const parseDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00Z'))&&dateKey(new Date(s+'T12:00:00Z'))===s;
const dayShift=(s,n)=>dateKey(new Date(Date.parse(s+'T12:00:00Z')+n*DAY));
const clampDate=(y,m,d)=>dateKey(new Date(Date.UTC(y,m-1,Math.min(d,new Date(Date.UTC(y,m,0)).getUTCDate()),12)));
const clock=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const text=(s,max,required=true)=>{if(typeof s!=='string'||s.trim().length>max||required&&!s.trim())throw Error('Invalid text');return s.trim()};
const bool=(v,d=false)=>{if(v===undefined)return d;if(typeof v!=='boolean')throw Error('Invalid option');return v};
const choice=(v,list)=>{if(!list.includes(v))throw Error('Invalid option');return v};
const int=(v,min,max)=>{if(!Number.isInteger(v)||v<min||v>max)throw Error('Invalid number');return v};
const zoneFormats=new Map();
function zoneFormat(zone){
 if(typeof zone!=='string'||zone.length>100||zone==='local'||zone==='inherit')return null;
 if(zoneFormats.has(zone))return zoneFormats.get(zone);
 try{const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});if(zoneFormats.size>=128)zoneFormats.clear();zoneFormats.set(zone,fmt);return fmt}catch{return null}
}
export function validZone(zone){return !!zoneFormat(zone)}
export function zonedParts(now,zone){
 const parts=Object.fromEntries((zoneFormat(zone)||zoneFormat('UTC')).formatToParts(now).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
 return {day:parts.year+'-'+parts.month+'-'+parts.day,time:parts.hour+':'+parts.minute};
}
function targets(value,devices){
 if(value===null)return null;
 if(!Array.isArray(value)||!value.length||value.length>100||value.some(id=>typeof id!=='string'||!Object.hasOwn(devices,id)))throw Error('Choose one or more owned displays');
 return [...new Set(value)];
}
function appearance(x){return {style:choice(x.style??'full',['full','banner']),duration:choice(x.duration??30,[15,30,60,300]),priority:choice(x.priority??'normal',['normal','high']),interruptLive:bool(x.interruptLive),color:typeof x.color==='string'&&/^#[\da-f]{6}$/i.test(x.color)?x.color:'#38bdf8',icon:choice(x.icon??'message',['message','birthday','heart','star','bell','party'])}}
function validateMessage(x,devices){
 const repeat=choice(x.repeat,['once','daily','weekly','monthly','annual']);
 if(!parseDate(x.start)||!clock(x.time)||!validZone(x.zone)||x.end!==null&&(!parseDate(x.end)||x.end<x.start))throw Error('Choose a valid schedule and time zone');
 const weekdays=repeat==='weekly'?[...new Set(Array.isArray(x.weekdays)?x.weekdays.map(n=>int(n,0,6)):[])]:[];
 if(repeat==='weekly'&&!weekdays.length)throw Error('Select weekdays');
 return {title:text(x.title,80),message:text(x.message,600),enabled:bool(x.enabled,true),targets:targets(x.targets,devices),repeat,start:x.start,end:x.end,time:x.time,zone:x.zone,weekdays,...appearance(x)};
}
function validateOccasion(x,devices){
 const type=choice(x.type,['birthday','anniversary','event','holiday']);
 const annual=bool(x.annual,true),year=x.year===null?null:int(x.year,1900,2200),month=int(x.month,1,12),day=int(x.day,1,31);
 if(!annual&&year===null)throw Error('One-time dates require a year');
 if(day>new Date(Date.UTC(year??2000,month,0)).getUTCDate())throw Error('Invalid calendar date');
 if(x.popup&&(!clock(x.time)||!validZone(x.zone)))throw Error('Choose a valid celebration time and time zone');
 return {name:text(x.name,80),type,annual,year,month,day,showAge:year!==null&&bool(x.showAge),half:type==='birthday'&&annual&&bool(x.half),calendar:bool(x.calendar),enabled:bool(x.enabled,true),targets:targets(x.targets,devices),popup:bool(x.popup),time:clock(x.time)?x.time:'08:00',zone:validZone(x.zone)?x.zone:'UTC'};
}
export function occasionDates(item,from,to){
 const result=[];
 const fy=Number(from.slice(0,4)),ty=Number(to.slice(0,4));
 for(let y=fy-1;y<=ty;y++){
  if(item.year!==null&&y<item.year||!item.annual&&y!==item.year)continue;
  const date=clampDate(y,item.month,item.day);
  const age=item.showAge&&item.year!==null?y-item.year:null;
  const title=item.type==='birthday'?item.name+'’s Birthday':item.type==='anniversary'?item.name+' Anniversary':item.name;
  const detail=age!==null&&['birthday','anniversary'].includes(item.type)?(item.type==='birthday'?'Turning '+age:age+' years'):'';
  const add=(d,t,half=false)=>{if(d>=from&&d<=to)result.push({id:item.id+(half?'-half':''),date:d,title:t,type:half?'birthday':item.type,detail:half?'Half-birthday':detail,calendar:item.calendar,half})};
  add(date,title);
  if(item.half){const offset=item.month+5,halfYear=y+Math.floor(offset/12),halfMonth=offset%12+1;add(clampDate(halfYear,halfMonth,item.day),item.name+'’s Half-Birthday',true)}
 }
 return result;
}
export function scheduleMatches(item,day,time){
 if(day<item.start||item.end&&day>item.end||time!==item.time)return false;
 const d=new Date(day+'T12:00:00Z'),start=new Date(item.start+'T12:00:00Z');
 if(item.repeat==='once')return day===item.start;
 if(item.repeat==='daily')return true;
 if(item.repeat==='weekly')return item.weekdays.includes(d.getUTCDay());
 if(item.repeat==='monthly')return day===clampDate(d.getUTCFullYear(),d.getUTCMonth()+1,start.getUTCDate());
 return day===clampDate(d.getUTCFullYear(),start.getUTCMonth()+1,start.getUTCDate());
}
export function screenAwake(schedule,zone,now){
 if(!schedule?.enabled)return true;
 const time=zonedParts(now,zone).time;
 return schedule.wake<schedule.sleep?time>=schedule.wake&&time<schedule.sleep:time>=schedule.wake||time<schedule.sleep;
}
function dueMinutes(now,zone){
 return Array.from({length:5},(_,i)=>{const stamp=Math.floor(now/60000)*60000-i*60000;return {...zonedParts(stamp,zone),stamp}});
}
export function householdFeed(data,deviceId,now,zone,awake=true){
 const allowed=item=>item.enabled&&(item.targets===null||!!deviceId&&item.targets.includes(deviceId));
 const today=zonedParts(now,zone).day,end=dayShift(today,65);
 const occasions=[],messages=[],minutesByZone=new Map();
 const minutes=zone=>{if(!minutesByZone.has(zone))minutesByZone.set(zone,dueMinutes(now,zone));return minutesByZone.get(zone)};
 for(const item of data.occasions.filter(allowed)){
  occasions.push(...occasionDates(item,today,end));
  if(awake&&item.popup)for(const p of minutes(item.zone)){
   if(p.time!==item.time)continue;
   for(const event of occasionDates(item,p.day,p.day)){
    messages.push({key:'occasion:'+event.id+':'+p.day+':'+p.time,title:event.title,message:event.detail||'Celebrate this special day!',style:'full',duration:30,priority:'normal',interruptLive:false,color:'#38bdf8',icon:item.type==='birthday'?'birthday':'party',expiresAt:p.stamp+WINDOW});
   }
  }
 }
 if(awake)for(const item of data.messages.filter(allowed)){
  const {title,message,style,duration,priority,interruptLive,color,icon}=item;
  const base={title,message,style,duration,priority,interruptLive,color,icon};
  for(const p of minutes(item.zone))if(scheduleMatches(item,p.day,p.time)){
   messages.push({...base,key:'message:'+item.id+':'+p.day+':'+p.time,expiresAt:p.stamp+WINDOW});break;
  }
  if(item.showAt&&now>=item.showAt&&now<item.showAt+WINDOW)messages.push({...base,key:'manual:'+item.id+':'+item.showAt,expiresAt:item.showAt+WINDOW});
 }
 return {occasions:occasions.sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title)),messages:[...new Map(messages.map(m=>[m.key,m])).values()].sort((a,b)=>(b.priority==='high')-(a.priority==='high')||a.expiresAt-b.expiresAt),serverTime:now};
}
function records(state){return state.householdDates||{occasions:[],messages:[]}}
export function installHouseholdDates(app,{state,guard,persist,dashboardRole,deviceFromRequest,accountTimeZone,screenScheduleFor,displayZone}){
 app.get('/household-dates',guard,(_req,res)=>res.json(records(state)));
 for(const [kind,validate] of [['occasions',validateOccasion],['messages',validateMessage]]){
  const route='/household-dates/'+kind;
  app.post(route,guard,(req,res)=>{try{
   const data=records(state);if(data[kind].length>=150)throw Error('Maximum 150 entries');
   const item={...validate(req.body||{},state.displayDevices),id:randomBytes(12).toString('hex'),revision:1};data[kind].push(item);state.householdDates=data;persist();res.status(201).json(item);
  }catch(e){res.status(400).json({error:e.message})}});
  app.put(route+'/:id',guard,(req,res)=>{const data=records(state),i=data[kind].findIndex(x=>x.id===req.params.id);if(i<0)return res.status(404).json({error:'Entry not found'});const old=data[kind][i];if(req.body?.revision!==old.revision)return res.status(409).json({error:'Entry changed elsewhere. Reload before saving.'});try{const item={...validate(req.body,state.displayDevices),id:old.id,revision:old.revision+1};data[kind][i]=item;state.householdDates=data;persist();res.json(item)}catch(e){res.status(400).json({error:e.message})}});
  app.delete(route+'/:id',guard,(req,res)=>{const data=records(state),i=data[kind].findIndex(x=>x.id===req.params.id);if(i<0)return res.status(404).json({error:'Entry not found'});data[kind].splice(i,1);state.householdDates=data;persist();res.json({ok:true})});
 }
 app.post('/household-dates/messages/:id/show-now',guard,(req,res)=>{const data=records(state),item=data.messages.find(x=>x.id===req.params.id);if(!item)return res.status(404).json({error:'Message not found'});if(!item.enabled)return res.status(409).json({error:'Enable the message first'});item.showAt=Date.now();state.householdDates=data;persist();res.json({ok:true})});
 app.get('/dashboard-sync/household-dates',(req,res)=>{
  if(dashboardRole(req)==='none')return res.status(401).json({error:'Pair or sign in'});
  const device=deviceFromRequest(req),now=Date.now(),account=accountTimeZone();
  const effective=displayZone(req)||account;
  const zone=validZone(effective)?effective:validZone(req.query.zone)?req.query.zone:'UTC';
  const screen=device?screenScheduleFor(device):null,screenZone=screen?.schedule.zone==='inherit'?screen.effectiveZone:screen?.schedule.zone;
  res.json(householdFeed(records(state),device?.id,now,zone,screenAwake(screen?.schedule,validZone(screenZone)?screenZone:zone,now)));
 });
}
