import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMyVoyageBoardService,installMyVoyageBoard,normalizeVoyageFeed,voyageEndpoint,VOYAGE_SYNC_MS} from '../myvoyageboard.mjs';

const endpoint='https://myvoyageboard.com/api/dashboard-feed.php?timezone=America%2FLos_Angeles';
const token='mvbcc_fixture.'+'a'.repeat(64),token2='mvbcc_other.'+'b'.repeat(64);
const first={name:'First cruise',startDate:'2031-02-01',ship:'Norwegian Aqua',port:'Seattle'};
const second={name:'Second cruise',startDate:'2031-03-01',ship:'Norwegian Bliss',port:'Miami'};
const feed=voyages=>({ok:true,schemaVersion:1,voyage:voyages[0]||null,voyages});
const response=(voyages=[first,second])=>Response.json(feed(voyages));
const fakeError=status=>Response.json({error:token},{status});

function fixture(){
 let time=Date.parse('2031-01-01T12:00:00Z'),requests=[],persisted=null,saveFails=false,active=true,handler=()=>response();
 const tenant={},other={};const service=createMyVoyageBoardService({
  now:()=>time,active:t=>active&&(t===tenant||t===other),
  fetcher:async(url,opts)=>{requests.push({url,opts});return handler(url,opts)},
  save:()=>{if(saveFails)throw Error('disk full');persisted=JSON.stringify([tenant,other])}
 });
 return {tenant,other,service,requests,advance:(ms=VOYAGE_SYNC_MS)=>time+=ms,handle:fn=>handler=fn,persisted:()=>persisted,failSave:v=>saveFails=v,deactivate:()=>active=false};
}
test('strict endpoint allowlist and timezone; no arbitrary URLs, secrets, redirects or query parameters',()=>{
 assert.equal(voyageEndpoint(endpoint),endpoint);
 assert.equal(voyageEndpoint('https://www.myvoyageboard.com/api/dashboard-feed.php'),'https://www.myvoyageboard.com/api/dashboard-feed.php?timezone=UTC');
 for(const invalid of ['http://myvoyageboard.com/api/dashboard-feed.php','https://myvoyageboard.com.evil.test/api/dashboard-feed.php','https://127.0.0.1/api/dashboard-feed.php','https://myvoyageboard.com:8443/api/dashboard-feed.php','https://myvoyageboard.com@evil.test/api/dashboard-feed.php','https://user:secret@myvoyageboard.com/api/dashboard-feed.php','https://myvoyageboard.com/api/login.php','https://myvoyageboard.com/api/dashboard-feed.php?token=abc','https://myvoyageboard.com/api/dashboard-feed.php?timezone=UTC&timezone=UTC','https://myvoyageboard.com/api/dashboard-feed.php?timezone=Invalid/Zone','https://myvoyageboard.com/api/dashboard-feed.php#secret']){
  assert.throws(()=>voyageEndpoint(invalid),{status:400});
 }
});
test('strict schema and approved fields only; date validation; earliest first',()=>{
 const data=normalizeVoyageFeed(feed([{...second,cabin:'private',bookingNumber:'private',notes:'private'},first]));
 assert.deepEqual(data,[first,second]);
 assert.throws(()=>normalizeVoyageFeed({ok:true,schemaVersion:2,voyages:[]}));
 assert.throws(()=>normalizeVoyageFeed(feed([{...first,startDate:'2031-02-30'}])));
 assert.throws(()=>normalizeVoyageFeed(feed([{...first,name:'',bookingNumber:'secret'}])));
 assert.throws(()=>normalizeVoyageFeed(feed(Array(21).fill(first))));
});
test('test and save per tenant, no token in either response, refresh deduplicated, restart reads saved snapshot',async()=>{
 const f=fixture();const {service,tenant,other,requests}=f;
 const result=await service.connect(tenant,{endpoint,token});
 assert.equal(result.status,'connected');assert.deepEqual(result.voyages,[first,second]);assert.equal(result.endpoint,endpoint);
 assert.equal(requests[0].opts.headers.Authorization,'Bearer '+token);
 assert.equal(requests[0].opts.redirect,'error');
 assert(!JSON.stringify(result).includes(token));
 assert(!JSON.stringify(service.display(tenant)).includes(token));
 assert(!('endpoint' in service.display(tenant)));
 assert.equal(service.display(other).connected,false);
 assert(f.persisted().includes(token),'the enclosing server encrypts this tenant record on disk');
 await service.refresh(tenant);assert.equal(requests.length,1);
 f.advance();await Promise.all(Array.from({length:10},()=>service.refresh(tenant)));assert.equal(requests.length,2);
 const restored=JSON.parse(f.persisted())[0];
 const restarted=createMyVoyageBoardService({now:()=>Date.parse('2031-01-01T12:06:00Z'),save:()=>{},fetcher:()=>{throw Error('No fetch needed')}});
 assert.deepEqual(restarted.display(restored).voyages,[first,second]);
});
test('empty response replaces last good, stale failures retain upcoming only, authorization failure clears cache',async()=>{
 const f=fixture();const {service,tenant}=f;
 await service.connect(tenant,{endpoint,token});
 f.advance();f.handle(()=>fakeError(503));let v=await service.refresh(tenant);
 assert.equal(v.status,'stale');assert.deepEqual(v.voyages,[first,second]);assert(v.error&&!v.error.includes(token));
 f.advance();f.handle(()=>fakeError(429));assert.deepEqual((await service.refresh(tenant)).voyages,[first,second]);
 f.advance();f.handle(()=>response([]));v=await service.refresh(tenant);assert.equal(v.status,'connected');assert.deepEqual(v.voyages,[]);assert.equal(v.voyage,null);
 f.advance();f.handle(()=>response());await service.refresh(tenant);
 f.advance();f.handle(()=>fakeError(401));v=await service.refresh(tenant);
 assert.equal(v.status,'reauth_required');assert.equal(v.lastSuccessfulSync,null);assert.deepEqual(v.voyages,[]);assert.deepEqual(tenant.myVoyageBoard.voyages,[]);
 f.advance();f.handle(()=>response([second]));assert.equal((await service.refresh(tenant)).status,'connected');
 f.advance(100*86400000);
 assert.deepEqual(service.display(tenant).voyages,[],'cached departed voyages never displayed');
});
test('failed replacement test or save retains prior credential; disconnect removes configuration',async()=>{
 const f=fixture();const {service,tenant}=f;
 await service.connect(tenant,{endpoint,token});
 f.advance();f.handle(()=>fakeError(403));
 await assert.rejects(service.connect(tenant,{endpoint,token:token2}),{status:422});
 assert.equal(tenant.myVoyageBoard.token,token);
 f.advance();f.handle(()=>response());f.failSave(true);
 await assert.rejects(service.connect(tenant,{endpoint,token:token2}),{status:503});assert.equal(tenant.myVoyageBoard.token,token);
 await assert.rejects(async()=>service.disconnect(tenant),{status:503});
 assert.equal(tenant.myVoyageBoard.token,token);
 f.failSave(false);
 assert.equal(service.disconnect(tenant).connected,false);assert.equal(tenant.myVoyageBoard,undefined);assert(!f.persisted().includes(token));
});
test('revoked token is hidden even if encrypted save fails; malformed and oversized response never replace good feed',async()=>{
 const f=fixture();const {service,tenant}=f;
 await service.connect(tenant,{endpoint,token});f.advance();
 f.handle(()=>Response.json({ok:true,schemaVersion:1,voyages:[{...first,name:'x'.repeat(66000)}]}));
 assert.equal((await service.refresh(tenant)).status,'stale');assert.deepEqual(service.display(tenant).voyages,[first,second]);
 f.advance();f.handle(()=>fakeError(403));f.failSave(true);
 await assert.rejects(service.refresh(tenant),{status:503});assert.equal(service.display(tenant).status,'reauth_required');assert.deepEqual(service.display(tenant).voyages,[]);
});
test('disconnect and replacement cannot restore late in-flight credentials or voyages; deleted tenant is denied',async()=>{
 const f=fixture();const {service,tenant}=f;
 await service.connect(tenant,{endpoint,token});
 f.advance();let finish;f.handle(()=>new Promise(r=>finish=r));
 const pending=service.refresh(tenant);service.disconnect(tenant);finish(response());await pending;
 assert.equal(service.display(tenant).connected,false);
 f.advance();let complete;f.handle(()=>new Promise(r=>complete=r));
 const connect=service.connect(tenant,{endpoint,token});service.disconnect(tenant);complete(response());
 await assert.rejects(connect,{status:409});assert.equal(service.display(tenant).connected,false);
 f.advance();f.handle(()=>response());await service.connect(tenant,{endpoint,token});f.deactivate();
 assert.throws(()=>service.display(tenant),{status:409});
});
test('routes: admin only management, tenant scoped paired read, explicit credential precedence, no token exposure',async()=>{
 const f=fixture();const {service,tenant,other}=f;
 await service.connect(tenant,{endpoint,token});
 const routes={};const app=Object.fromEntries(['get','put','post','delete'].map(method=>[method,(path,...handlers)=>routes[method+' '+path]=handlers]));
 const guard=(req,res,next)=>req.admin?next():res.status(401).json({error:'Sign in'});
 installMyVoyageBoard(app,{service,guard,dashboardRole:req=>req.role||'none',preview:id=>id==='valid',profile:id=>id==='valid'});
 async function invoke(method,path,req){
  let status=200,body;const res={status(n){status=n;return this},json(x){body=x;return this}};
  const handlers=routes[method+' '+path];let i=0;await (async function next(){return handlers[i++](req,res,next)})();
  return {status,body};
 }
 const request={owner:{tenant,id:'owner'},role:'display',admin:false,params:{}};
 let r=await invoke('get','/dashboard-sync/myvoyageboard',request);
 assert.equal(r.status,200);assert.equal(r.body.accountId,'owner');assert.deepEqual(r.body.voyages,[first,second]);assert(!JSON.stringify(r).includes(token));assert(!('endpoint' in r.body));
 r=await invoke('get','/dashboard-sync/myvoyageboard',{...request,owner:{tenant:other,id:'other'}});assert.equal(r.body.connected,false);
 r=await invoke('get','/dashboard-sync/myvoyageboard',{...request,owner:null,role:'none'});assert.equal(r.status,401);
 for(const [method,path] of [['get','/integrations/myvoyageboard'],['put','/integrations/myvoyageboard'],['post','/integrations/myvoyageboard/refresh'],['delete','/integrations/myvoyageboard']]){
  r=await invoke(method,path,request);assert.equal(r.status,401);
 }
 r=await invoke('get','/dashboard-profiles/:id/myvoyageboard',{...request,admin:true,params:{id:'invalid'}});assert.equal(r.status,404);
 r=await invoke('get','/dashboard-profiles/:id/myvoyageboard',{...request,admin:true,params:{id:'valid'}});assert.deepEqual(r.body.voyages,[first,second]);
});
