// Profile schedules use the assigned display zone, never the selected profile's
// zone. A selected profile cannot move its own schedule boundary.
const TIME=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const ALL_DAYS=[0,1,2,3,4,5,6];
const DAY=86400000, MINUTE=60000;
export const ASSIGNED='assigned', DEFAULT_LAYOUT='default';
export function isProfileSchedule(schedule){return schedule?.version===2}
export function validateProfileSchedule(input,layouts,profiles){
 if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.enabled!=='boolean'||!Array.isArray(input.entries)||input.entries.length>12)throw Error('Invalid layout schedule');
 if(input.enabled&&!input.entries.length)throw Error('Add at least one scheduled layout');
 const enriched=input.version===2||input.entries.some(e=>e&&typeof e==='object'&&('profileId' in e||'days' in e||e.layout===DEFAULT_LAYOUT));
 if(input.version!==undefined&&input.version!==2)throw Error('Invalid schedule version');
 const seen=new Set();
 const entries=input.entries.map(e=>{
  if(!e||typeof e!=='object'||Array.isArray(e)||typeof e.time!=='string'||!TIME.test(e.time)||(!Object.hasOwn(layouts,e.layout)&&!(enriched&&e.layout===DEFAULT_LAYOUT)))throw Error('Choose valid times and layouts');
  const profileId=e.profileId??ASSIGNED,days=e.days??ALL_DAYS;
  if(!enriched){
   if(seen.has(e.time))throw Error('Choose unique times and valid layouts');
   seen.add(e.time);return {time:e.time,layout:e.layout};
  }
  if(typeof profileId!=='string'||(profileId!==ASSIGNED&&profileId!=='master'&&!Object.hasOwn(profiles||{},profileId)))throw Error('Choose an existing dashboard profile');
  if(!Array.isArray(days)||!days.length||days.length>7||days.some(d=>!Number.isInteger(d)||d<0||d>6)||new Set(days).size!==days.length)throw Error('Choose at least one valid day');
  for(const d of days){const key=d+':'+e.time;if(seen.has(key))throw Error('Choose unique start times on each day');seen.add(key)}
  return {time:e.time,profileId,layout:e.layout,days:[...days].sort((a,b)=>a-b)};
 }).sort((a,b)=>a.time.localeCompare(b.time)||String(a.days||'').localeCompare(String(b.days||'')));
 return {enabled:input.enabled,entries,...(enriched?{version:2}:{})};
}
const formatters=new Map();
function wall(epoch,zone){
 let f=formatters.get(zone);
 if(!f){f=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});formatters.set(zone,f)}
 const p=Object.fromEntries(f.formatToParts(epoch).map(p=>[p.type,p.value]));
 return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute);
}
// Resolve the first instance of an ambiguous fall-back time. For a skipped
// spring-forward time, shift by the size of the gap (e.g. 02:30 -> 03:30).
function instant(local,zone){
 const offsets=new Set([-2*DAY,0,2*DAY].map(delta=>wall(local+delta,zone)-(local+delta)));
 const possibilities=[...offsets].map(offset=>local-offset).sort((a,b)=>a-b);
 return possibilities.find(t=>wall(t,zone)===local)??possibilities.filter(t=>wall(t,zone)>local).sort((a,b)=>wall(a,zone)-wall(b,zone)||a-b)[0]??possibilities[0];
}
export function profileSchedulePlan(schedule,zone,now=Date.now()){
 if(!zone||zone==='local'||!isProfileSchedule(schedule)||!schedule.enabled||!schedule.entries.length)return {current:null,next:null};
 const local=wall(now,zone),midnight=Math.floor(local/DAY)*DAY;
 let current=null,next=null;
 // Scan one week either side, including the boundary day. Real timestamps
 // (rather than modulo wall-clock minutes) prevent re-switches at fall-back.
 for(let day=-7;day<=7;day++){
  const date=midnight+day*DAY,weekday=new Date(date).getUTCDay();
  for(const entry of schedule.entries){
   if(!entry.days.includes(weekday))continue;
   const [h,m]=entry.time.split(':').map(Number),at=instant(date+(h*60+m)*MINUTE,zone);
   const occurrence={entry,at,day:weekday,time:entry.time};
   if(at<=now&&(!current||at>current.at))current=occurrence;
   if(at>now&&(!next||at<next.at))next=occurrence;
  }
 }
 return {current,next};
}
export function scheduleTarget(schedule,override,zone,now=Date.now()){
 const plan=profileSchedulePlan(schedule,zone,now);
 const manual=!!(isProfileSchedule(schedule)&&schedule.enabled&&override?.entry&&Number.isFinite(override.until)&&now<override.until);
 return {...plan,entry:manual?override.entry:plan.current?.entry||null,manual};
}
export function selectionKey(entry){return entry?'scheduled:'+entry.profileId+':'+entry.layout:'assigned'}

// A test is an in-memory overlay, not a saved assignment or schedule override.
export const DISPLAY_TEST_DURATIONS=[30,60,120,300];
export function displayTestActive(test){return !!test&&['pending','running','restoring'].includes(test.state)}
export function advanceDisplayTest(test,now,safe=false,end=false){
 if(!displayTestActive(test))return test;
 if(test.state==='pending'){
  if(end||now>=test.queueUntil)return {...test,state:end?'cancelled':'expired',finishedAt:now};
  if(safe)return {...test,state:'running',startedAt:now,endsAt:now+test.durationSeconds*1000};
 }
 if(test.state==='running'&&(end||now>=test.endsAt))test={...test,state:'restoring',endReason:end?'cancelled':'completed'};
 if(test.state==='restoring'&&safe)return {...test,state:test.endReason||'completed',finishedAt:now};
 return test;
}
