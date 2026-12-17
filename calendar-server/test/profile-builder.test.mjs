import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM, VirtualConsole } from 'jsdom';

const html=await readFile(new URL('../../admin.html',import.meta.url),'utf8');
const layoutScript=await readFile(new URL('../../dashboard-layout.js',import.meta.url),'utf8');
const script=await readFile(new URL('../../admin.js',import.meta.url),'utf8');
const names=['Clock','Weather','Calendar','Now Playing','MyVoyageBoard','Home Energy','Photos','Birthdays & Holidays','Stocks','Sports','Services'];
const slots=[{id:0,widgets:['Sports','Clock'],seconds:75},{id:1,widgets:['Weather'],seconds:30},{id:2,widgets:['Calendar'],seconds:30},{id:3,widgets:['Photos'],seconds:30}];
const settings={name:'Andrew',widgets:names,hidden:['Sports'],tileSizes:{Calendar:'large'},tvSlots:slots,tvBrowserStyle:false,bottomStripEnabled:false,bottomStripMode:'facts',bottomStripSeconds:45,weatherRotateInterval:'20'};
const profile={id:'existing',name:'Existing layout',description:'Keep unchanged',revision:3,settings,appearance:{backgroundColor:'#07111f',textColor:'#edf6ff'}};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function eventually(fn){for(let i=0;i<100;i++){if(fn())return;await sleep(10)}assert.fail('UI did not settle')}
test('profile builder: new layout, card selection, bottom strip, save, and legacy profile preservation',async()=>{
 const errors=[],console=new VirtualConsole();console.on('jsdomError',error=>errors.push(error.message));
 const dom=new JSDOM(html,{url:'https://dashboard.test/admin#profiles',runScripts:'outside-only',virtualConsole:console});
 const {window}=dom,doc=window.document,$=id=>doc.getElementById(id);
 const profiles=[structuredClone(profile)],saved=[],drafts=[];
 window.confirm=()=>true;
 window.fetch=async(url,options={})=>{
  const route=url.replace('/api/calendar','');
  let data;
  if(route==='/status')data={authenticated:true,user:{id:'admin',username:'asis85',role:'system-admin'}};
  else if(route==='/display/devices')data={devices:[]};
  else if(route==='/dashboard-sync/settings')data={initialized:true,revision:2,settings:structuredClone(settings)};
  else if(route==='/dashboard-profiles/draft-preview'){drafts.push(JSON.parse(options.body));data={previewId:'draft-1'}}
  else if(route==='/dashboard-profiles'&&options.method==='POST'){
   const body=JSON.parse(options.body);saved.push(body);
   const newProfile={...body,id:'new',revision:1};profiles.push(newProfile);data={profile:newProfile};
  }else if(route==='/dashboard-profiles')data={profiles};
  else throw Error('Unexpected request: '+route);
  return {ok:true,json:async()=>structuredClone(data)};
 };
 const change=(el,value)=>{el.value=value;el.dispatchEvent(new window.Event('change',{bubbles:true}))};
 const input=(el,value)=>{el.value=value;el.dispatchEvent(new window.Event('input',{bubbles:true}))};
 try{
  window.eval(layoutScript);window.eval(script);
  await eventually(()=>$('page-profiles').hidden===false&&$('profileScreenGrid').children.length===5);
  assert.equal($('profileLayoutMode'),null);
  assert.equal($('profileClassicWidgets'),null);
  assert.equal($('profileTickerStyle').value,'detailed');
  assert.equal($('profileTickerMovement').value,'scroll');
  change($('profileTickerSpeed'),'fast');
  change($('profileClockLeft'),'event');change($('profileClockRight'),'voyage');
  $('profileReminderEnabled').click();change($('profileReminderLead'),'15');
  $('profileTickerCharts').click();
  input($('profileTickerSymbols'),'NCLH,AAPL');
  assert.deepEqual([...$('profileScreenGrid').querySelectorAll('.profile-card-label')].map(e=>e.textContent),['Clock',"Today's Weather",'Calendar','Photos']);
  assert.equal($('profileScreenGrid').querySelector('.profile-sample-bottom strong').textContent,'Stocks');
  assert.match($('profileScreen').querySelector('.profile-preview-greeting').textContent,/Andrew/);
  $('profileScreenGrid').querySelector('[data-preview-slot="2"]').click();
  assert.equal($('profileTVSlots').querySelector('[data-profile-slot]').dataset.profileSlot,'2');
  const sports=$('profileTVSlots').querySelector('[data-tv-widget="Sports"]');sports.click();
  assert.match($('profileTVSlots').querySelector('.profile-slot-order').textContent,/Calendar → Sports/);
  change($('profileTVSlots').querySelector('[data-tv-rotate]'),'60');
  // Browser-only weather options can occupy independently selected slots.
  $('profileScreenGrid').querySelector('[data-preview-slot="1"]').click();
  assert.equal($('profileTVSlots').querySelector('[data-tv-widget="Weather"]'),null);
  assert.equal($('profileLegacyWeather').hidden,true);
  const weekly=$('profileTVSlots').querySelector('[data-tv-widget="7-Day Forecast"]');
  weekly.click();
  assert.match($('profileTVSlots').querySelector('.profile-slot-order').textContent,/^Today's Weather$/);
  $('profileTVSlots').querySelector('[data-tv-widget="7-Day Forecast"]').click();
  assert.match($('profileTVSlots').querySelector('.profile-slot-order').textContent,/Today's Weather → 7-Day Forecast/);
  change($('profileBottomStripMode'),'both');
  change($('profileBottomStripHeight'),'18');
  assert.equal($('profileScreenGrid').children.length,5);
  // The modal uses a fixed-size actual dashboard iframe, not another diagram.
  Object.defineProperty($('profilePreviewAvailable'),'clientWidth',{value:960,configurable:true});
  Object.defineProperty($('profilePreviewAvailable'),'clientHeight',{value:540,configurable:true});
  $('profilePreviewFull').focus();$('profilePreviewFull').click();
  assert.equal($('profileTVModal').hidden,false);
  await eventually(()=>$('profileLiveFrame').getAttribute('src')==='/?previewDraft=draft-1&fitPreview=1');
  assert.equal(drafts[0].settings.bottomStripMode,'both');
  assert.equal($('profileLiveFrame').style.width,'1920px');
  assert.equal($('profileLiveFrame').style.height,'1080px');
  assert.equal($('profileLiveFrame').style.transform,'scale(0.5)');
  assert.equal($('profilePreviewStage').style.width,'960px');
  assert.equal($('profilePreviewStage').style.height,'540px');
  change($('profilePreviewResolution'),'3840x2160');
  assert.equal($('profileLiveFrame').style.width,'3840px');
  assert.equal($('profileLiveFrame').style.transform,'scale(0.25)');
  change($('profilePreviewResolution'),'custom');
  change($('profilePreviewWidth'),'1600');
  change($('profilePreviewHeight'),'900');
  assert.equal($('profileLiveFrame').style.width,'1600px');
  assert.equal($('profileLiveFrame').style.transform,'scale(0.6)');
  window.document.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal($('profileTVModal').hidden,true);
  assert.equal($('profileLiveFrame').hasAttribute('src'),false);
  assert.equal(doc.activeElement,$('profilePreviewFull'));
  assert.equal(saved.length,0);
  input($('profileName'),'Living Room');
  $('profileSave').click();
  await eventually(()=>saved.length===1&&$('profileAssignmentSection').hidden===false);
  assert.equal(saved[0].settings.tvBrowserStyle,true);
  assert.equal(saved[0].settings.clockInfoLeft,'event');assert.equal(saved[0].settings.clockInfoRight,'voyage');
  assert.equal(saved[0].settings.eventReminderEnabled,true);assert.equal(saved[0].settings.eventReminderLead,'15');
  assert.deepEqual(saved[0].settings.tvSlots[2],{id:2,widgets:['Calendar','Sports'],seconds:60});
  assert.deepEqual(saved[0].settings.tvBrowserSlots[1].widgets,["Today's Weather",'7-Day Forecast']);
  assert.deepEqual(saved[0].settings.tvSlots[1].widgets,['Weather']);
  assert.equal(saved[0].settings.bottomStripMode,'both');
  assert.equal(saved[0].settings.bottomStripEnabled,true);
  assert.equal(saved[0].settings.bottomStripHeight,18);
  assert.equal(saved[0].settings.stockTickerSpeed,'fast');
  assert.equal(saved[0].settings.stockTickerCharts,false);
  assert.equal(saved[0].settings.stockSymbols,'NCLH,AAPL');
  // The unified browser layout reuses legacy native slots and strip choices.
  // Opening a draft does not write anything to its saved profile.
  change($('profileSelect'),'existing');
  assert.equal($('profileScreenGrid').children.length,5);
  assert.equal($('profileTVSlots').querySelector('[data-tv-rotate]').value,'75');
  assert.equal($('profileBottomStripSeconds').value,'45');
  assert.equal($('profileScreenGrid').querySelector('.profile-sample-bottom strong').textContent,'Random facts');
  assert.equal(profiles[0].settings.tvBrowserStyle,false);
  assert.equal(profiles[0].settings.bottomStripEnabled,false);
  assert.equal(saved.length,1);
  change($('profilePreset'),'balanced');
  assert.deepEqual([...$('profileScreenGrid').querySelectorAll('.profile-card-label')].map(e=>e.textContent),['Clock',"Today's Weather",'Calendar','Photos']);
  $('profilePreviewFull').click();
  await eventually(()=>$('profileLiveFrame').getAttribute('src')==='/?previewDraft=draft-1&fitPreview=1');
  $('profileClosePreview').click();
  assert.equal($('profileDiagram').hidden,false);
  assert.deepEqual(errors,[]);
 }finally{window.close()}
});
