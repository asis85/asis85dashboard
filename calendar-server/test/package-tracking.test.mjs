import assert from 'node:assert/strict';
import {test} from 'node:test';
import {familyFeed,trackingCandidates} from '../smart-calendar.mjs';
import {createTrackingService,configureTracking,settingsView,normalize,newTracking} from '../package-tracking.mjs';
const now=Date.parse('2026-12-23T16:00:00Z');
const item={trackingNumber:'1Z1234567890123456',carrierHint:'UPS'};
const mock=data=>({ok:true,json:async()=>data});
const enabled=(name,previous)=>configureTracking(previous,{provider:name,enabled:true,confirmFree:true,id:'id',secret:'private'});
test('Amazon and labeled carriers detected without guessing overlapping numbers',()=>{
 assert.deepEqual(trackingCandidates('TBA123456789012'),[{trackingNumber:'TBA123456789012',carrierHint:'Amazon Logistics'}]);
 assert.equal(trackingCandidates('Carrier: FedEx\n123456789012')[0].carrierHint,'FedEx');
 assert.equal(trackingCandidates('123456789012')[0].carrierHint,'');
 assert.equal(familyFeed([{title:'TBA123456789012'}]).messages.length,0);
});
test('free opt-in and redacted configuration, disabling and removal',()=>{
 assert.throws(()=>configureTracking(null,{provider:'UPS',enabled:true,id:'id',secret:'private'}),/free/);
 assert.throws(()=>configureTracking(null,{provider:'Unknown',enabled:true}),/carrier/);
 let c=enabled('UPS');assert.ok(!JSON.stringify(settingsView(c)).includes('private'));
 c=configureTracking(c,{provider:'UPS',enabled:false});assert.equal(c.providers.UPS.secret,'private');
 c=configureTracking(c,{provider:'UPS',enabled:false,remove:true});assert.equal(c.providers.UPS,undefined);
});
test('provider status normalization, dates and pending fallback',()=>{
 assert.equal(normalize('UPS',{trackResponse:{shipment:[{package:[{trackingNumber:item.trackingNumber,currentStatus:{type:'I',description:'Out for Delivery'},deliveryDate:[{type:'SDD',date:'20261223'}]}]}]}}).status,'out');
 assert.equal(normalize('FedEx',{output:{completeTrackResults:[{trackResults:[{latestStatusDetail:{code:'DL',scanLocation:{city:'Olympia',streetLines:['private']}},dateAndTimes:[{type:'ACTUAL_DELIVERY',dateTime:'2026-12-23T09:00:00-08:00'}]}]}]}}).deliveredDate,'2026-12-23');
 assert.equal(normalize('DHL',{shipments:[{status:{statusCode:'transit'},estimatedTimeOfDelivery:'2026-12-24'}]}).eta,'2026-12-24');
 assert.equal(normalize('Ship24',{data:{trackings:[{shipment:{statusMilestone:'out_for_delivery'}}]}}).status,'out');
 assert.throws(()=>normalize('DHL',{}),/No carrier result/);
});
test('shared cache, durable usage, stale result after failure, tenant isolation',async()=>{
 let time=now,requests=0,writes=0,fail=false;
 const service=createTrackingService({clock:()=>time,write:()=>writes++,fetcher:async(url,opt)=>{
  requests++;assert.equal(opt.redirect,'error');
  if(url.includes('/oauth/'))return mock({access_token:'token',expires_in:3600});
  if(fail)return {ok:false,status:429};
  return mock({trackResponse:{shipment:[{package:[{trackingNumber:item.trackingNumber,currentStatus:{type:'I',description:'In transit'}}]}]}});
 }});
 const cfg=enabled('UPS'),other=newTracking();
 await Promise.all([service.refresh(cfg,[item]),service.refresh(cfg,[item])]);
 assert.equal(requests,2);assert.equal(settingsView(cfg,time).providers.UPS.used,1);
 assert.equal(service.decorate(cfg,[item])[0].tracking.status,'transit');
 assert.equal(service.decorate(other,[item])[0].tracking,undefined);
 await service.refresh(cfg,[item]);assert.equal(requests,2);
 time+=3*3600000;fail=true;await service.refresh(cfg,[item]);
 assert.equal(service.decorate(cfg,[item])[0].tracking.stale,true);assert.ok(writes>0);
 const restored=JSON.parse(JSON.stringify(cfg));assert.equal(service.decorate(restored,[item])[0].tracking.status,'transit');
});
test('Ship24 caps new tracker attempts, reuses tracker ID, never sends Amazon ID',async()=>{
 let time=now,creates=0,reads=0;
 const svc=createTrackingService({clock:()=>time,fetcher:async(url,opt)=>{
  if(opt.method==='POST'){creates++;return mock({data:{tracker:{trackerId:'example-id'}}})}
  reads++;return mock({data:{trackings:[{shipment:{statusMilestone:'in_transit'}}]}});
 }});
 const c=enabled('Ship24'),unknown={trackingNumber:'123456789012',carrierHint:''};
 await svc.refresh(c,[{trackingNumber:'TBA123456789012',carrierHint:'Amazon Logistics'},unknown]);
 assert.equal(creates,1);assert.equal(reads,1);
 c.usage.Ship24.count=10;time+=3*3600000;await svc.refresh(c,[unknown]);
 assert.equal(creates,1);assert.equal(reads,2);
 time+=3*3600000;await svc.refresh(c,[{trackingNumber:'123456789013',carrierHint:'USPS'}]);
 assert.equal(creates,1);assert.equal(settingsView(c,time).providers.Ship24.used,10);
});
test('hide delivered only when configured provider has confirmed status',()=>{
 const c=enabled('UPS');c.records[item.trackingNumber]={provider:'UPS',snapshot:{status:'delivered',observedAt:now-25*3600000,deliveredAt:now-25*3600000}};
 const svc=createTrackingService({clock:()=>now});
 assert.deepEqual(svc.decorate(c,[item]),[]);
 c.providers.UPS.enabled=false;assert.deepEqual(svc.decorate(c,[item]),[item]);
});
