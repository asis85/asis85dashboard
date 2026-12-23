import {randomUUID} from 'node:crypto';

const limits={UPS:50,FedEx:50,DHL:100,Ship24:10};
const HOUR=3600000, DAY=24*HOUR;
const validNumber=n=>typeof n==='string'&&/^[A-Z0-9]{10,22}$/.test(n);
const text=(v,max=140)=>typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,max):'';
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(v)&&Number.isFinite(Date.parse(v))?v.slice(0,10):'';
const compactDate=v=>typeof v==='string'&&/^\d{8}$/.test(v)?date(v.slice(0,4)+'-'+v.slice(4,6)+'-'+v.slice(6)):date(v);
const city=a=>[text(a?.city||a?.addressLocality,60),text(a?.stateOrProvinceCode||a?.stateProvince||a?.addressRegion||a?.countryCode,30)].filter(Boolean).join(', ');
const labels={label:'Label created',transit:'In transit',out:'Out for delivery',delivered:'Delivered',exception:'Delivery issue',pickup:'Ready for pickup',pending:'Awaiting carrier update'};
const milestone={info_received:'label',in_transit:'transit',out_for_delivery:'out',delivered:'delivered',exception:'exception',failed_attempt:'exception',available_for_pickup:'pickup',pending:'pending'};
export function normalize(provider,data){
 let status, detail, eta, location, deliveredDate;
 if(provider==='UPS'){
  const p=data?.trackResponse?.shipment?.[0]?.package?.[0];
  if(!p||p.trackingNumber===undefined||!p.currentStatus&&!p.activity?.length)throw Error('No carrier result');
  const a=p.activity?.[0],s=p.currentStatus||a?.status||{};
  status=({D:'delivered',I:'transit',P:'label',X:'exception',M:'label'})[s.type||a?.status?.type];
  if(/out for delivery/i.test(s.description||''))status='out';
  detail=s.description; location=city(a?.location?.address);
  eta=compactDate(p.deliveryDate?.find(x=>x.type==='SDD'||x.type==='RDD')?.date);
  deliveredDate=compactDate(p.deliveryDate?.find(x=>x.type==='DEL')?.date);
 }else if(provider==='FedEx'){
  const p=data?.output?.completeTrackResults?.[0]?.trackResults?.[0],s=p?.latestStatusDetail;
  if(!s||p.error)throw Error('No carrier result');
  status=({DL:'delivered',OD:'out',IT:'transit',AR:'transit',DP:'transit',PU:'transit',OC:'label',DE:'exception',SE:'exception',HL:'pickup',RS:'exception'})[s.derivedCode||s.code];
  detail=s.description;location=city(s.scanLocation);
  eta=p.dateAndTimes?.find(x=>x.type==='ESTIMATED_DELIVERY')?.dateTime;
  deliveredDate=p.dateAndTimes?.find(x=>x.type==='ACTUAL_DELIVERY')?.dateTime;
 }else if(provider==='DHL'){
  const p=data?.shipments?.[0],s=p?.status;if(!s)throw Error('No carrier result');
  status=({pre_transit:'label',transit:'transit',delivered:'delivered',failure:'exception',unknown:'pending'})[s.statusCode];
  if(/out for delivery/i.test(s.description||''))status='out';
  detail=s.description;location=city(s.location?.address);eta=p.estimatedTimeOfDelivery;
  if(status==='delivered')deliveredDate=s.timestamp;
 }else if(provider==='Ship24'){
  const p=data?.data?.trackings?.[0],s=p?.shipment;if(!s)throw Error('No carrier result');
  status=milestone[s.statusMilestone];eta=s.delivery?.estimatedDeliveryDate||s.estimatedDeliveryDate;
  // Do not expose raw locations or delivery addresses from the aggregator.
  detail=labels[status];
  deliveredDate=s.delivery?.deliveredAt;
 }else throw Error('Unknown carrier');
 return {status:status||'pending',label:labels[status]||labels.pending,detail:text(detail),eta:date(eta),location:location||'',deliveredDate:date(deliveredDate)};
}
export function newTracking(){return {providers:{},records:{},usage:{},hideDeliveredHours:24}}
export function settingsView(cfg,now=Date.now()){
 const day=new Date(now).toISOString().slice(0,10),month=day.slice(0,7);
 return {freeOnly:true,hideDeliveredHours:cfg?.hideDeliveredHours??24,providers:Object.fromEntries(Object.entries(limits).map(([name,limit])=>{
  const p=cfg?.providers?.[name],u=cfg?.usage?.[name],period=name==='Ship24'?month:day;
  return [name,{enabled:!!p?.enabled,configured:!!p?.secret&&(name==='DHL'||name==='Ship24'||!!p.id),limit,used:u?.period===period?u.count:0,period:name==='Ship24'?'month':'day'}];
 }))};
}
export function configureTracking(cfg,body){
 if(!body||typeof body!=='object')throw Error('Invalid package tracking settings');
 const next=structuredClone(cfg||newTracking());
 if(body.hideDeliveredHours!==undefined){
  if(![0,24,48,72,168].includes(body.hideDeliveredHours))throw Error('Invalid delivered retention');
  next.hideDeliveredHours=body.hideDeliveredHours;
 }
 if(body.provider!==undefined){
  const name=body.provider;if(!Object.hasOwn(limits,name)||typeof body.enabled!=='boolean')throw Error('Invalid carrier');
  const old=next.providers[name]||{},p={...old,enabled:body.enabled};
  for(const field of ['id','secret']){
   if(body[field]!==undefined&&(typeof body[field]!=='string'||body[field].length>1024||/[\r\n]/.test(body[field])))throw Error('Invalid carrier credentials');
   if(body[field])p[field]=body[field].trim();
  }
  if(body.remove===true){delete next.providers[name];for(const r of Object.values(next.records)){if(r.provider===name){delete r.snapshot;delete r.provider;delete r.trackerId;r.lastAttempt=0}}}
  else{
   if(p.enabled&&(!p.secret||(['UPS','FedEx'].includes(name)&&!p.id)))throw Error('Enter carrier credentials');
   if(p.enabled&&body.confirmFree!==true)throw Error('Confirm a free carrier plan with no paid overage');
   next.providers[name]=p;
   if(p.secret!==old.secret||p.id!==old.id){for(const r of Object.values(next.records)){if(r.provider===name){delete r.snapshot;delete r.trackerId;r.lastAttempt=0}}}
  }
 }
 return next;
}

export function createTrackingService({fetcher=globalThis.fetch,write=()=>{},clock=Date.now}={}){
 const jobs=new WeakSet(),tokens=new WeakMap(),lastCall=new Map();
 async function request(url,options={}){
  const response=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Carrier request failed ('+response.status+')');
  return response.json();
 }
 async function bearer(p,name){
  const saved=tokens.get(p);if(saved&&saved.expires>clock())return saved.token;
  const ups=name==='UPS',form=new URLSearchParams({grant_type:'client_credentials'});
  const headers={'Content-Type':'application/x-www-form-urlencoded'};
  if(ups)headers.Authorization='Basic '+Buffer.from(p.id+':'+p.secret).toString('base64');
  else{form.set('client_id',p.id);form.set('client_secret',p.secret)}
  const data=await request(ups?'https://onlinetools.ups.com/security/v1/oauth/token':'https://apis.fedex.com/oauth/token',{method:'POST',headers,body:form});
  if(!data.access_token)throw Error('Carrier authentication failed');
  tokens.set(p,{token:data.access_token,expires:clock()+Math.max(0,Math.min(3600,Number(data.expires_in)||300)-60)*1000});
  return data.access_token;
 }
 function charge(cfg,name){
  const period=new Date(clock()).toISOString().slice(0,name==='Ship24'?7:10);
  const u=cfg.usage[name];if(u?.period===period&&u.count>=limits[name])return false;
  cfg.usage[name]={period,count:u?.period===period?u.count+1:1};write();return true;
 }
 async function lookup(cfg,p,name,n,r){
  if(name==='Ship24'){
   const headers={Authorization:'Bearer '+p.secret,'Content-Type':'application/json'},base='https://api.ship24.com/public/v1';
   if(!r.trackerId){
    if(!charge(cfg,name))throw Error('Free shipment limit reached');
    const data=await request(base+'/trackers',{method:'POST',headers,body:JSON.stringify({trackingNumber:n})});
    const id=data?.data?.tracker?.trackerId;
    if(typeof id!=='string'||!/^[a-zA-Z0-9-]{1,100}$/.test(id))throw Error('Missing tracker identifier');
    r.trackerId=id;write();
   }
   return request(base+'/trackers/'+encodeURIComponent(r.trackerId)+'/results',{headers});
  }
  if(!charge(cfg,name))throw Error('Daily request limit reached');
  if(name==='DHL')return request('https://api-eu.dhl.com/track/shipments?trackingNumber='+encodeURIComponent(n),{headers:{'DHL-API-Key':p.secret}});
  const Authorization='Bearer '+await bearer(p,name);
  if(name==='UPS')return request('https://onlinetools.ups.com/api/track/v1/details/'+encodeURIComponent(n),{headers:{Authorization,transId:randomUUID(),transactionSrc:'Digitaloxide'}});
  return request('https://apis.fedex.com/track/v1/trackingnumbers',{method:'POST',headers:{Authorization,'Content-Type':'application/json'},body:JSON.stringify({includeDetailedScans:true,trackingInfo:[{trackingNumberInfo:{trackingNumber:n}}]})});
 }
 const chosen=(cfg,item)=>{
  const direct=Object.keys(limits).find(n=>n.toLowerCase()===String(item.carrierHint).toLowerCase());
  if(direct&&cfg.providers[direct]?.enabled)return direct;
  // Amazon consumer tracking is private; never send its IDs to an aggregator.
  if(direct!=='Ship24'&&item.carrierHint!=='Amazon Logistics'&&cfg.providers.Ship24?.enabled)return 'Ship24';
  return '';
 };
 async function refresh(cfg,items){
  if(!cfg||jobs.has(cfg))return;
  jobs.add(cfg);
  try{
   const now=clock(),active=new Set(items.map(x=>x.trackingNumber));
   for(const [n,r] of Object.entries(cfg.records))if(!active.has(n)&&now-(r.lastSeen||0)>30*DAY){delete cfg.records[n];write()}
   const due=items.filter(i=>validNumber(i.trackingNumber)&&chosen(cfg,i)).sort((a,b)=>(cfg.records[a.trackingNumber]?.lastAttempt||0)-(cfg.records[b.trackingNumber]?.lastAttempt||0));
   let count=0;
   for(const item of due){
    const n=item.trackingNumber,name=chosen(cfg,item),p=cfg.providers[name];
    const r=cfg.records[n]||={};r.lastSeen=now;
    if(r.provider!==name){delete r.snapshot;delete r.trackerId;r.lastAttempt=0;r.provider=name}
    if(r.snapshot?.status==='delivered'||now-(r.lastAttempt||0)<(r.snapshot?.status==='out'?0.5*HOUR:2*HOUR))continue;
    if(count>=4)break;
    // Space requests globally per provider even across different households.
    const previous=lastCall.get(name)||0;if(clock()-previous<1100)continue;
    lastCall.set(name,clock());count++;r.lastAttempt=clock();write();
    try{
     const snapshot=normalize(name,await lookup(cfg,p,name,n,r));
     r.snapshot={...snapshot,observedAt:clock(),deliveredAt:snapshot.status==='delivered'?(r.snapshot?.deliveredAt||clock()):0};r.failed=false;
    }catch{r.failed=true}
    write();
   }
  }finally{jobs.delete(cfg)}
 }
 function decorate(cfg,items){
  return items.flatMap(item=>{
   const r=cfg?.records?.[item.trackingNumber],name=cfg&&chosen(cfg,item);
   const s=name&&r?.provider===name?r.snapshot:null;
   if(!s)return [item];
   if(s.status==='delivered'&&clock()-s.deliveredAt>=(cfg.hideDeliveredHours??24)*HOUR)return [];
   return [{...item,tracking:{...s,stale:!!r.failed||s.status!=='delivered'&&clock()-s.observedAt>6*HOUR,provider:name}}];
  });
 }
 return {refresh,decorate,busy:cfg=>!!cfg&&jobs.has(cfg)};
}
