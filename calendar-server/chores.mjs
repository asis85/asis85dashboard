import crypto from 'node:crypto';
const uid=()=>crypto.randomBytes(16).toString('hex');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const idOK=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const pinOK=x=>typeof x==='string'&&/^\d{6,10}$/.test(x);
const timeOK=x=>typeof x==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
const dateOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const fail=(res,status,error)=>res.status(status).json({error});
const pinHash=pin=>{const salt=uid();return salt+':'+crypto.scryptSync(pin,salt,32).toString('hex')};
function pinMatches(member,pin){
 if(!member||!pinOK(pin))return false;
 const [salt,expected]=member.pinHash.split(':');
 return crypto.timingSafeEqual(crypto.scryptSync(pin,salt,32),Buffer.from(expected,'hex'));
}
const memberPublic=m=>({id:m.id,name:m.name,color:m.color,active:m.active});
function empty(tenant){
 let zone=tenant?.timeZone||'UTC';
 try{if(zone==='local')zone='UTC';new Intl.DateTimeFormat('en-US',{timeZone:zone})}catch{zone='UTC'}
 return {members:[],tasks:[],records:[],schedule:{enabled:false,zone,times:['17:00'],minutes:2}};
}
function data(tenant){return tenant.chores||empty(tenant)}
function writable(tenant){return tenant.chores||=empty(tenant)}
export function clockParts(zone,now=new Date()){
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));
 return {day:p.year+'-'+p.month+'-'+p.day,seconds:Number(p.hour)*3600+Number(p.minute)*60+Number(p.second)};
}
const dayNumber=day=>Math.floor(Date.parse(day+'T00:00:00Z')/86400000);
export function due(task,day){
 if(task.archived||day<task.start)return false;
 if(task.frequency==='once')return day===task.start;
 if(task.frequency==='daily')return true;
 if(task.frequency==='weekly')return task.weekdays.includes(new Date(day+'T00:00:00Z').getUTCDay());
 return Number(day.slice(-2))===task.monthDay;
}
export function assignments(task,day,members){
 const ids=task.members.filter(id=>members.some(m=>m.id===id&&m.active));
 if(!ids.length)return [];
 if(task.mode==='rotate')return [ids[Math.floor((dayNumber(day)-dayNumber(task.start))/7)%ids.length]];
 return ids;
}
export function board(d,now=new Date(),memberId=null){
 const {day,seconds}=clockParts(d.schedule.zone,now);
 const members=d.members.filter(m=>m.active&&(!memberId||memberId===m.id)).map(memberPublic);
 const tasks=[],records=new Map(d.records.filter(r=>r.day===day).map(r=>[r.taskId+':'+r.memberId,r]));
 for(const task of d.tasks.filter(t=>due(t,day))){
  for(const id of assignments(task,day,d.members).filter(id=>!memberId||id===memberId)){
   const record=records.get(task.id+':'+id);
   tasks.push({id:task.id,memberId:id,title:task.title,time:task.time,points:task.points,approval:task.approval,status:record?.status||'open'});
  }
 }
 tasks.sort((a,b)=>a.time.localeCompare(b.time)||a.title.localeCompare(b.title));
 const active=d.schedule.enabled&&d.schedule.times.find(t=>{const [h,m]=t.split(':').map(Number),delta=seconds-h*3600-m*60;return delta>=0&&delta<d.schedule.minutes*60});
 return {day,members,tasks,schedule:active?{key:day+':'+active,remaining:d.schedule.minutes*60-(seconds-(Number(active.slice(0,2))*3600+Number(active.slice(3))*60))}:null};
}
export function complete(d,memberId,taskId,day,now=new Date()){
 const current=board(d,now,memberId);
 if(day!==current.day||!current.tasks.some(t=>t.id===taskId))return null;
 let record=d.records.find(r=>r.day===day&&r.taskId===taskId&&r.memberId===memberId);
 if(record)return record;
 const task=current.tasks.find(t=>t.id===taskId);
 if(d.records.length>=50000)return null;
 record={id:uid(),day,taskId,memberId,title:task.title,points:task.points,status:task.approval?'pending':'complete',at:now.toISOString()};
 d.records.push(record);return record;
}
function validateTask(body,d){
 const title=typeof body.title==='string'?body.title.trim():'';
 const {frequency,start,time,mode,weekdays,monthDay,points,approval}=body;
 const members=Array.isArray(body.members)?[...new Set(body.members)]:[];
 if(!title||title.length>100||!['once','daily','weekly','monthly'].includes(frequency)||!dateOK(start)||!timeOK(time)||!['each','rotate'].includes(mode)||!members.length||members.some(id=>!d.members.some(m=>m.id===id&&m.active))||!Number.isInteger(points)||points<0||points>1000||typeof approval!=='boolean')throw Error('Choose a title, valid schedule, points and household members');
 if(frequency==='weekly'&&(!Array.isArray(weekdays)||!weekdays.length||weekdays.some(x=>!Number.isInteger(x)||x<0||x>6)))throw Error('Choose weekly days');
 if(frequency==='monthly'&&(!Number.isInteger(monthDay)||monthDay<1||monthDay>31))throw Error('Choose a monthly day');
 return {title,frequency,start,time,mode,members,weekdays:frequency==='weekly'?[...new Set(weekdays)]:[],monthDay:frequency==='monthly'?monthDay:1,points,approval};
}
export function installChores(app,{guard,users,persist,dashboardRole}){
 // Separate child capability: it never becomes an account or display session.
 const attempts=new Map();
 const now=()=>Date.now();
 function limited(key,max){
  const t=now();for(const [k,v] of attempts)if(v.until<=t)attempts.delete(k);
  if(attempts.size>=10000&&!attempts.has(key))return true;
  const v=attempts.get(key)||{n:0,until:t+15*60000};
  if(v.n>=max)return true;v.n++;attempts.set(key,v);return false;
 }
 function lookup(id){if(!idOK(id))return null;for(const u of Object.values(users())){const d=data(u.tenant),member=d.members.find(m=>m.id===id&&m.active);if(member)return {u,d,member}}return null}
 function authorizedPin(req,found,pin){
  if(limited('ip:'+req.ip,35)||found&&limited('member:'+found.member.id,8))return 'limited';
  if(!found||!pinMatches(found.member,pin))return 'invalid';
  attempts.delete('member:'+found.member.id);return 'ok';
 }
 function cookie(req){return (req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('dxchore='))?.slice(8)||''}
 const options={httpOnly:true,secure:true,sameSite:'strict',path:'/api/calendar/chores/child'};
 function child(req){const raw=cookie(req);if(!/^[a-f0-9]{64}$/.test(raw))return null;
  const digest=hash(raw);for(const u of Object.values(users())){const d=data(u.tenant),member=d.members.find(m=>m.active&&m.sessions?.some(s=>s.digest===digest&&s.expires>now()));if(member)return {u,d,member,digest}}return null;
 }
 function pinError(res,status){return fail(res,status==='limited'?429:401,status==='limited'?'Too many attempts. Try again in 15 minutes.':'Incorrect member or PIN')}
 const childGuard=(req,res,next)=>{req.choreChild=child(req);if(!req.choreChild)return fail(res,401,'Sign in to your chores');next()};
 app.get('/chores/admin',guard,(req,res)=>{
  const d=data(req.account.tenant);res.json({members:d.members.map(memberPublic),tasks:d.tasks,records:d.records.slice(-300).reverse(),schedule:d.schedule,board:board(d)});
 });
 app.post('/chores/admin/members',guard,(req,res)=>{
  const d=writable(req.account.tenant),name=typeof req.body.name==='string'?req.body.name.trim():'',color=req.body.color,pin=req.body.pin;
  if(!name||name.length>40||!/^#[a-f0-9]{6}$/i.test(color||'')||!pinOK(pin))return fail(res,400,'Enter a name, color and a 6–10 digit PIN');
  if(d.members.length>=50)return fail(res,409,'Household member limit reached');
  const member={id:uid(),name,color,active:true,pinHash:pinHash(pin),sessions:[]};d.members.push(member);persist();res.status(201).json(memberPublic(member));
 });
 app.patch('/chores/admin/members/:id',guard,(req,res)=>{
  const d=writable(req.account.tenant),m=d.members.find(m=>m.id===req.params.id);
  if(!m)return fail(res,404,'Member not found');
  if(req.body.pin!==undefined&&!pinOK(req.body.pin))return fail(res,400,'Use a 6–10 digit PIN');
  if(req.body.active!==undefined&&typeof req.body.active!=='boolean')return fail(res,400,'Invalid member status');
  if(req.body.pin!==undefined){m.pinHash=pinHash(req.body.pin);m.sessions=[]}
  if(req.body.active!==undefined){m.active=req.body.active;if(!m.active)m.sessions=[]}
  persist();res.json(memberPublic(m));
 });
 app.post('/chores/admin/tasks',guard,(req,res)=>{
  const d=writable(req.account.tenant);if(d.tasks.length>=1000)return fail(res,409,'Chore limit reached');
  let task;try{task={id:uid(),...validateTask(req.body,d)}}catch(e){return fail(res,400,e.message)}
  d.tasks.push(task);persist();res.status(201).json(task);
 });
 app.patch('/chores/admin/tasks/:id',guard,(req,res)=>{
  const d=writable(req.account.tenant),task=d.tasks.find(x=>x.id===req.params.id);
  if(!task)return fail(res,404,'Chore not found');
  if(req.body.archived===true){task.archived=true;persist();return res.json(task)}
  return fail(res,400,'Archive this chore and create a replacement to change its schedule');
 });
 app.put('/chores/admin/schedule',guard,(req,res)=>{
  const {enabled,zone,times,minutes}=req.body;
  try{new Intl.DateTimeFormat('en-US',{timeZone:zone});if(!zone||typeof zone!=='string'||zone.length>80)throw Error()}catch{return fail(res,400,'Choose a valid household time zone')}
  if(typeof enabled!=='boolean'||!Array.isArray(times)||!times.length||times.length>8||times.some(t=>!timeOK(t))||!Number.isInteger(minutes)||minutes<1||minutes>15)return fail(res,400,'Choose up to eight times and a duration of 1–15 minutes');
  const d=writable(req.account.tenant);d.schedule={enabled,zone,times:[...new Set(times)].sort(),minutes};persist();res.json(d.schedule);
 });
 app.post('/chores/admin/approve/:id',guard,(req,res)=>{
  const d=writable(req.account.tenant),r=d.records.find(r=>r.id===req.params.id);
  if(!r||r.status!=='pending')return fail(res,404,'Pending completion not found');
  r.status='complete';persist();res.json(r);
 });
 app.post('/chores/child/login',(req,res)=>{
  const found=lookup(req.body.memberId),status=authorizedPin(req,found,req.body.pin);
  if(status!=='ok')return pinError(res,status);
  const {member}=found,raw=crypto.randomBytes(32).toString('hex'),maxAge=30*86400000;
  member.sessions=(member.sessions||[]).filter(s=>s.expires>now()).slice(-7);member.sessions.push({digest:hash(raw),expires:now()+maxAge});persist();
  res.cookie('dxchore',raw,{...options,maxAge}).json({member:memberPublic(member)});
 });
 app.post('/chores/child/logout',childGuard,(req,res)=>{const {member,digest}=req.choreChild;member.sessions=member.sessions.filter(s=>s.digest!==digest);persist();res.clearCookie('dxchore',options).json({ok:true})});
 app.get('/chores/child/me',childGuard,(req,res)=>{
  const {d,member}=req.choreChild,b=board(d,new Date(),member.id),records=d.records.filter(r=>r.memberId===member.id&&r.status==='complete');
  const recent=records.filter(r=>dayNumber(b.day)-dayNumber(r.day)<7);res.json({...b,member:memberPublic(member),points:records.reduce((n,r)=>n+r.points,0),weekCompleted:recent.length,history:records.slice(-30).reverse()});
 });
 app.post('/chores/child/complete',childGuard,(req,res)=>{
  const {d,member}=req.choreChild,r=complete(d,member.id,req.body.taskId,req.body.day);if(!r)return fail(res,409,'This chore is no longer available');persist();res.json(r);
 });
 app.get('/dashboard-sync/chores',(req,res)=>{
  if(dashboardRole(req)==='none')return fail(res,401,'Pair or sign in to view chores');
  const b=board(data(req.owner.tenant));res.json({...b,schedule:dashboardRole(req)==='display'?b.schedule:null});
 });
 app.post('/dashboard-sync/chores/complete',(req,res)=>{
  if(dashboardRole(req)==='none')return fail(res,401,'Pair or sign in to view chores');
  const d=data(req.owner.tenant),member=d.members.find(m=>m.id===req.body.memberId&&m.active),status=authorizedPin(req,member?{member}:null,req.body.pin);
  if(status!=='ok')return pinError(res,status);
  const r=complete(d,member.id,req.body.taskId,req.body.day);if(!r)return fail(res,409,'This chore is no longer available');persist();res.json(r);
 });
}
