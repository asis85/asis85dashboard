import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {photoFrameDefaults,validatePhotoFrame} from '../photo-frame.mjs';
const source=readFileSync(new URL('../../app.js',import.meta.url),'utf8');
const active=new Function(source.slice(source.indexOf('function frameScheduleActive('),source.indexOf('function setPhotoFrame('))+';return frameScheduleActive')();
test('frame schedules use selected weekdays, separate weekend times and overnight carryover',()=>{
 const config={...photoFrameDefaults,enabled:true,weekdays:[1,5],start:'18:00',end:'02:00',weekendStart:'20:00',weekendEnd:'23:00'};
 const at=(date,zone='UTC')=>active(config,new Date(date),zone);
 assert.equal(at('2026-12-28T18:00Z'),true);
 assert.equal(at('2026-12-29T01:59Z'),true);
 assert.equal(at('2026-12-29T02:00Z'),false);
 assert.equal(at('2026-12-29T18:00Z'),false);
 assert.equal(at('2026-12-28T23:00Z','America/Los_Angeles'),false);
 assert.equal(at('2026-12-29T02:00Z','America/Los_Angeles'),true);
 assert.equal(at('2027-01-02T01:00Z'),true);
 assert.equal(at('2027-01-02T20:30Z'),false);
 assert.equal(active({...config,weekdays:[6]},new Date('2027-01-02T20:30Z'),'UTC'),true);
});
test('strict configuration validation rejects wrong types, extra parameters and invalid schedules',()=>{
 const validZone=z=>['inherit','local','UTC'].includes(z);
 assert.equal(validatePhotoFrame({...photoFrameDefaults},validZone).clock,true);
 for(const value of [{...photoFrameDefaults,enabled:'true'},{...photoFrameDefaults,weekdays:[]},{...photoFrameDefaults,weekdays:[1,1]},{...photoFrameDefaults,end:'18:00'},{...photoFrameDefaults,position:'bad'},{...photoFrameDefaults,interval:1},{...photoFrameDefaults,zone:'bad'},{...photoFrameDefaults,extra:true}])assert.throws(()=>validatePhotoFrame(value,validZone));
});
