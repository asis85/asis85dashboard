import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

const app=await readFile(new URL('../../app.js',import.meta.url),'utf8');
const bridge=await readFile(new URL('../../display-heartbeat.js',import.meta.url),'utf8');
test('profile preview uses a clean draft and account-scoped calendar, and never sends device heartbeat',async()=>{
 const dom=new JSDOM('<body></body>',{url:'https://dashboard.test/?previewDraft=0123456789abcdef0123456789abcdef&fitPreview=1',runScripts:'outside-only'});
 const {window}=dom;
 try{
  window.localStorage.setItem('dx-device-token','a'.repeat(64));
  window.localStorage.setItem('dx-display-key','b'.repeat(64));
  window.localStorage.setItem('dxhome',JSON.stringify({name:'Private TV cache'}));
  window.localStorage.setItem('dxhome-local',JSON.stringify({name:'Local browser cache'}));
  window.sessionStorage.setItem('dx-calendar-lastgood','previous cache');
  const config=app.slice(0,app.indexOf('// Preserve existing widget ordering'));
  const tokens=app.slice(app.indexOf('let syncKey='),app.indexOf('let lastDeviceRevision='));
  window.eval(await readFile(new URL('../appearance-palettes.js',import.meta.url),'utf8'));
  window.eval(config+tokens+`window.previewIdentity={name:s.name,pairedDeviceToken,syncKey};`);
  assert.equal(window.previewIdentity.name,'');
  assert.equal(window.previewIdentity.pairedDeviceToken,'');
  assert.equal(window.previewIdentity.syncKey,'');
  assert.match(window.localStorage.getItem('dxhome'),/Private TV cache/);
  assert.equal(window.sessionStorage.getItem('dx-calendar-lastgood'),'previous cache');
  let network=0;
  window.XMLHttpRequest=function(){network++;throw Error('Preview must not send device heartbeat')};
  window.eval(bridge);assert.equal(network,0);
  const refresh=app.slice(app.indexOf('async function refreshCalendars('),app.indexOf("window.addEventListener('storage'"));
  window.eval(`const isProfilePreview=true;let profilePreviewReady=false,calendarEvents=[],calendarError='',calendarStale=false,ecoStatus={},ecoData=null,ecoError='';
   const requests=[];
   async function syncRequest(route){requests.push(route);return route==='calendar'?{events:[{title:'Account event'}],errors:{}}:{connected:true,readings:{percent:50}}}
   function render(){}
   `+refresh+`window.previewData=async()=>{await refreshCalendars();if(requests.length)throw Error('Fetched before draft authentication');profilePreviewReady=true;await refreshCalendars();return {requests,calendarEvents,ecoData,calendarError}}`);
  const data=await window.previewData();
  assert.deepEqual([...data.requests],['calendar','energy']);
  assert.equal(data.calendarEvents[0].title,'Account event');
  assert.equal(data.ecoData.percent,50);
  assert.equal(data.calendarError,'');
 }finally{window.close()}
});
