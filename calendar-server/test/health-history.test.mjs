import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recordHealth,healthHistory} from '../health-history.mjs';
const minute=60000,base=1700006400000,t={cpuTemp:76,memoryPercent:30,wifiSignal:80,root:{free:3,total:8},shared:null,uptime:500,live:{boot:'a'}};
test('collect actual samples, preserve gaps, correlate reboot and update events and roll up min/max',()=>{
 const d={};
 recordHealth(d,t,base,[],20000,true);
 recordHealth(d,{...t,cpuTemp:99},base+5000,[],20000,true);
 recordHealth(d,{...t,cpuTemp:84,live:{boot:'b'},updates:[{time:(base+minute)/1000,status:'Promoted'}]},base+minute,[{code:'temperature',severity:'warning'}],20000,false);
 recordHealth(d,{...t,cpuTemp:70,live:{boot:'b'},updates:[{time:(base+minute)/1000,status:'Promoted'}]},base+3*minute,[],20000,true);
 const h=healthHistory(d,'24h',base+3*minute);
 assert.deepEqual(h.samples.map(x=>x.values[0]),[76,84,70]);
 assert.equal(h.samples[0].values[4],null);assert.equal(h.samples[2].at-h.samples[1].at,2*minute);
 assert.equal(h.events.filter(x=>x.type==='update').length,1);
 assert.ok(h.events.some(x=>x.type==='reboot'));
 assert.ok(h.events.some(x=>x.type==='offline'));
 assert.ok(h.events.some(x=>x.type==='reconnect'));
 assert.ok(h.events.some(x=>x.type==='alert-cleared'));
 const q=healthHistory(d,'7d',base+3*minute);assert.equal(q.samples[0].max[0],84);assert.equal(q.samples[0].min[0],70);assert.equal(q.samples[0].values[0],76.7);
 assert.ok(healthHistory(d,'1h',base+4*minute).events.some(x=>x.label==='OS agent contact lost'&&x.at===base+3*minute+20000));
});
test('samples and rollups remain bounded across 31 days and no cross-device history',()=>{
 const d={};
 for(let i=0;i<=31*1440;i+=15)recordHealth(d,t,base+i*minute,[],20000,true);
 assert.ok(d.healthHistory.minute.length<=1442);assert.ok(d.healthHistory.quarter.length<=674);assert.ok(d.healthHistory.hour.length<=722);assert.ok(d.healthHistory.events.length<=3000);
 assert.equal(healthHistory({},'24h',base).samples.length,0);
 const h=healthHistory(d,'30d',base+31*1440*minute);assert.ok(h.samples.length<=721);assert.ok(h.samples[0].at+h.step>h.from);
});
