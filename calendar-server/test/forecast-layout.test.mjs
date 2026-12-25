import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateNewsSetting} from '../news.mjs';

test('forecast layout is optional for older profiles and validates both supported styles',async()=>{
 const server=await readFile(new URL('../server.js',import.meta.url),'utf8');
 const keys=server.slice(server.indexOf('const dashboardConfigKeys='),server.indexOf('const dashboardLocalOnly='));
 const start=server.indexOf('function sanitizeDashboardConfig(');
 const sanitize=server.slice(start,server.indexOf('// Remote Display Manager:',start));
 const validate=new Function('Buffer','validateNewsSetting',keys+sanitize+'return sanitizeDashboardConfig')(Buffer,validateNewsSetting);
 const legacy={unit:'F',weatherRotateInterval:'20'};
 assert.deepEqual({...validate(legacy)},legacy);
 for(const forecastLayout of ['list','cards']){
  const settings={...legacy,forecastLayout};
  assert.deepEqual({...validate(settings)},settings);
 }
 for(const forecastLayout of [null,{},[],true,'horizontal','unknown']){
  assert.throws(()=>validate({...legacy,forecastLayout}),/Invalid 7-day forecast layout/);
 }
});
