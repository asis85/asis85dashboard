import {test} from 'node:test';
import assert from 'node:assert/strict';
import DashboardTime from '../../dashboard-time.js';
test('server clock corrects an incorrect device clock and advances offline',()=>{
 let wall=Date.parse('2001-01-01T00:00:00Z'),mono=100;
 const clock=DashboardTime.create({wall:()=>wall,monotonic:()=>mono});
 clock.setZone('America/Los_Angeles');
 const instant=Date.parse('2026-12-20T03:56:00Z');
 mono+=200;assert.equal(clock.sync(instant-100,100),true);
 assert.equal(clock.now(),instant);
 assert.equal(clock.dayKey(clock.now()),'2026-12-19');
 assert.equal(clock.parts(clock.now()).hour,19);
 wall+=3600000;mono+=120000;assert.equal(clock.now(),instant+120000);
 assert.equal(clock.setZone('America/New_York'),true);
 assert.equal(clock.parts(clock.now()).hour,22);
 assert.equal(clock.sync(instant,mono-11000),false);
 assert.equal(clock.now(),instant+120000);
});
test('Pacific DST, civil reminders, and weather location times',()=>{
 const clock=DashboardTime.create();
 clock.setZone('America/Los_Angeles');
 assert.equal(clock.parts(Date.parse('2026-03-08T09:59:00Z')).hour,1);
 assert.equal(clock.parts(Date.parse('2026-03-08T10:00:00Z')).hour,3);
 assert.equal(clock.parts(Date.parse('2026-11-01T09:00:00Z')).hour,1);
 assert.equal(clock.civilEpoch('2026-03-08',8),Date.parse('2026-03-08T15:00:00Z'));
 assert.equal(clock.civilEpoch('2026-11-01',8),Date.parse('2026-11-01T16:00:00Z'));
 assert.equal(clock.civilEpoch('2026-03-09',0)-clock.civilEpoch('2026-03-08',0),23*3600000);
 assert.equal(clock.civilEpoch('2026-11-02',0)-clock.civilEpoch('2026-11-01',0),25*3600000);
 assert.equal(clock.shiftDay('2026-12-31',1),'2027-01-01');
 assert.equal(clock.weatherTime('2026-12-18T07:53:00',{hour:'numeric',minute:'2-digit',hour12:true}).replace(/\s/g,''),'7:53AM');
 assert.equal(clock.setZone('Mars/Olympus'),true);assert.equal(clock.getZone(),'local');
});
test('household notes use the selected civil day, not the Pi day',async()=>{
 const {default:layout}=await import('../../dashboard-layout.js');
 const clock=DashboardTime.create();clock.setZone('America/Los_Angeles');
 const now=new Date('2026-12-20T03:56:00Z');
 const notes=[{title:'Tonight',allDay:true,day:'2026-12-19',endDay:'2026-12-20'},{title:'Tomorrow',allDay:true,day:'2026-12-20',endDay:'2026-12-21'}];
 assert.deepEqual(layout.activeFamilyMessages(notes,now,clock.dayKey(now)).map(n=>n.title),['Tonight']);
});

test('Home OS launch choices are opt-in, validated, and ignored by profile previews',()=>{
 const opted=DashboardTime.devicePreferences('?pair=1&dxos=1&dxos_tz=America%2FNew_York&dxos_clock=24',false);
 assert.deepEqual(opted,{enabled:true,zone:'America/New_York',clockFormat:'24'});
 assert.deepEqual(DashboardTime.devicePreferences('?dxos_tz=Asia%2FTokyo&dxos_clock=24',false),
  {enabled:false,zone:null,clockFormat:null});
 assert.deepEqual(DashboardTime.devicePreferences('?dxos=1&dxos_tz=../../etc/passwd&dxos_clock=0',false),
  {enabled:true,zone:null,clockFormat:null});
 assert.deepEqual(DashboardTime.devicePreferences('?dxos=1&dxos_tz=Asia%2FTokyo&dxos_clock=24',true),
  {enabled:false,zone:null,clockFormat:null});
 const clock=DashboardTime.create();
 clock.setZone(opted.zone);
 assert.equal(clock.parts(Date.parse('2026-12-20T03:00:00Z')).hour,22);
});
