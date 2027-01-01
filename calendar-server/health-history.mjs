// Account-owned, bounded history of actual native-agent observations.
// A missing sample is not a zero reading or proof the hardware was powered off.
const MIN=60000,DAY=1440*MIN;
const resolutions={ '1h':[60*MIN,MIN,'minute'], '24h':[DAY,MIN,'minute'], '7d':[7*DAY,15*MIN,'quarter'], '30d':[30*DAY,60*MIN,'hour'] };
export const historyRanges=Object.freeze(Object.keys(resolutions));
export const metricKeys=['cpuTemp','memoryPercent','wifiSignal','rootFreePercent','sharedFreePercent'];
const metricValues=t=>[t.cpuTemp,t.memoryPercent,t.wifiSignal,t.root?100*t.root.free/t.root.total:null,t.shared?100*t.shared.free/t.shared.total:null];
const bucket=(rows,t,step,values)=>{
 const start=Math.floor(t/step)*step;
 let row=rows.at(-1);
 if(!row||row[0]!==start){row=[start,...values.map(()=>[0,0,null,null])];rows.push(row)}
 values.forEach((v,i)=>{if(v==null||!Number.isFinite(v))return;const m=row[i+1];m[0]++;m[1]+=v;m[2]=m[2]===null?v:Math.min(m[2],v);m[3]=m[3]===null?v:Math.max(m[3],v)});
};
function prune(h,now){
 for(const [key,ms,step] of [['minute',DAY,MIN],['quarter',7*DAY,15*MIN],['hour',30*DAY,60*MIN]])h[key]=h[key].filter(x=>x[0]>=now-ms-step).slice(-(Math.ceil(ms/step)+2));
 h.events=h.events.filter(e=>e.at>=now-30*DAY).slice(-3000);
}
// Fixed codes only, authenticated by the display heartbeat. No album URLs,
 // captions, credentials or arbitrary diagnostic text are accepted.
const dashboardRecoveryLabels=Object.freeze({
 'native-wake':'Dashboard widgets refreshed after screen wake',
 'scheduled-wake':'Dashboard widgets refreshed after scheduled wake',
 'browser-wake':'Dashboard widgets refreshed after browser wake',
 'network-restored':'Dashboard widgets refreshed after network recovery',
 'photo-retry':'Photo card recovery started',
 'photo-restored':'Photo card recovered',
 'dashboard-reload':'Dashboard recovery refresh requested'
});
export function recordDashboardRecovery(device,reports,now){
 if(!Array.isArray(reports)||!reports.length)return false;
 let changed=false;
 for(const r of reports.slice(0,12)){
  if(!r||typeof r.id!=='string'||!/^\d{1,16}-\d{1,10}-[a-z0-9]{1,12}$/.test(r.id)||!Object.hasOwn(dashboardRecoveryLabels,r.code))continue;
  const h=device.healthHistory||={started:now,minute:[],quarter:[],hour:[],events:[],last:null};
  const label=dashboardRecoveryLabels[r.code];
  // Deduplicate retransmissions and limit writes even from a malfunctioning client.
  if(h.events.some(e=>e.recoveryId===r.id||e.label===label&&now-e.at<60000))continue;
  h.events.push({at:now,type:'recovery',label,detail:'',recoveryId:r.id});changed=true;
 }
 if(changed)prune(device.healthHistory,now);
 return changed;
}
export function recordHealth(device,t,now,alerts,windowMs,browserOnline){
 const h=device.healthHistory||=( {started:now,minute:[],quarter:[],hour:[],events:[],last:null} );
 const prev=h.last;
 const event=(at,type,label,detail='')=>{
  if(at<h.started||at>now)return;
  if(h.events.some(e=>e.at===at&&e.type===type&&e.label===label&&e.detail===detail))return;
  h.events.push({at,type,label,detail});
 };
 if(prev){
  if(now-prev.at>prev.windowMs){
   event(prev.at+prev.windowMs,'offline','OS agent contact lost');
   event(now,'reconnect','OS agent contact restored');
  }
  if(t.live?.boot&&prev.boot&&t.live.boot!==prev.boot)
   event(now,'reboot','OS reboot observed');
  else if(!t.live?.boot&&t.uptime!=null&&prev.uptime!=null&&t.uptime<prev.uptime)
   event(now,'reboot','Uptime reset observed');
  if(browserOnline!==prev.browserOnline)event(now,browserOnline?'reconnect':'offline',browserOnline?'Dashboard browser contact restored':'Dashboard browser contact lost');
 }
 const currentAlerts=alerts.map(a=>a.code+':'+a.severity);
 for(const a of currentAlerts)if(!prev?.alerts.includes(a))event(now,'alert',a);
 for(const a of prev?.alerts||[])if(!currentAlerts.includes(a))event(now,'alert-cleared',a);
 for(const x of t.updates||[])event(x.time*1000,'update',x.status,x.version||'');
 for(const x of t.recovery||[])event(x.time*1000,'recovery',x.action);
 const minute=Math.floor(now/MIN)*MIN;
 const sampled=h.minute.at(-1)?.[0]!==minute;
 if(sampled){const values=metricValues(t);bucket(h.minute,now,MIN,values);bucket(h.quarter,now,15*MIN,values);bucket(h.hour,now,60*MIN,values);prune(h,now)}
 h.last={at:now,windowMs,boot:t.live?.boot||null,uptime:t.uptime,browserOnline,alerts:currentAlerts};
 return sampled;
}
export function healthHistory(device,range,now){
 const [duration,step,key]=resolutions[range]||resolutions['24h'];
 const h=device.healthHistory,from=now-duration,events=(h?.events||[]).filter(e=>e.at>=from&&e.at<=now);
 if(h?.last&&now-h.last.at>h.last.windowMs&&h.last.at+h.last.windowMs>=from)
  events.push({at:h.last.at+h.last.windowMs,type:'offline',label:'OS agent contact lost',detail:''});
 return {range,from,to:now,step,started:h?.started||null,metrics:metricKeys,
  samples:(h?.[key]||[]).filter(r=>r[0]+step>from&&r[0]<=now).map(r=>({at:r[0],values:r.slice(1).map(m=>m[0]?Math.round(m[1]/m[0]*10)/10:null),min:r.slice(1).map(m=>m[2]),max:r.slice(1).map(m=>m[3])})),
  events:events.sort((a,b)=>a.at-b.at).map(({at,type,label,detail})=>({at,type,label,detail}))};
}
