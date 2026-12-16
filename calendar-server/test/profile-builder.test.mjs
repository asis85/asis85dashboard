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
 const profiles=[structuredClone(profile)],saved=[];
 window.confirm=()=>true;
 window.fetch=async(url,options={})=>{
  const route=url.replace('/api/calendar','');
  let data;
  if(route==='/status')data={authenticated:true,user:{id:'admin',username:'asis85',role:'system-admin'}};
  else if(route==='/display/devices')data={devices:[]};
  else if(route==='/dashboard-sync/settings')data={initialized:true,revision:2,settings:structuredClone(settings)};
  else if(route==='/dashboard-profiles/draft-preview')data={previewId:'draft-1'};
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
  assert.deepEqual([...$('profileScreenGrid').querySelectorAll('.profile-card-label')].map(e=>e.textContent),['Clock','Weather','Calendar','Photos']);
  assert.equal($('profileScreenGrid').querySelector('.profile-sample-bottom strong').textContent,'Stocks');
  assert.match($('profileScreen').querySelector('.profile-preview-greeting').textContent,/Andrew/);
  $('profileScreenGrid').querySelector('[data-preview-slot="2"]').click();
  assert.equal($('profileTVSlots').querySelector('[data-profile-slot]').dataset.profileSlot,'2');
  const sports=$('profileTVSlots').querySelector('[data-tv-widget="Sports"]');sports.click();
  assert.match($('profileTVSlots').querySelector('.profile-slot-order').textContent,/Calendar → Sports/);
  change($('profileTVSlots').querySelector('[data-tv-rotate]'),'60');
  change($('profileBottomStripMode'),'both');
  change($('profileBottomStripHeight'),'18');
  assert.equal($('profileScreenGrid').children.length,5);
  $('profilePreviewFull').click();
  assert.equal($('profileFullGrid').children.length,5);
  assert.equal($('profileFullGrid').querySelector('.profile-sample-bottom strong').textContent,'Stocks + facts');
  $('profileClosePreview').click();
  input($('profileName'),'Living Room');
  $('profileSave').click();
  await eventually(()=>saved.length===1&&$('profileAssignmentSection').hidden===false);
  assert.equal(saved[0].settings.tvBrowserStyle,true);
  assert.deepEqual(saved[0].settings.tvSlots[2],{id:2,widgets:['Calendar','Sports'],seconds:60});
  assert.equal(saved[0].settings.bottomStripMode,'both');
  assert.equal(saved[0].settings.bottomStripEnabled,true);
  assert.equal(saved[0].settings.bottomStripHeight,18);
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
  assert.deepEqual([...$('profileScreenGrid').querySelectorAll('.profile-card-label')].map(e=>e.textContent),['Clock','Weather','Calendar','Photos']);
  $('profileLiveInline').click();
  await eventually(()=>$('profileLiveFrame').getAttribute('src')==='/?previewDraft=draft-1');
  $('profileCloseLive').click();
  assert.equal($('profileDiagram').hidden,false);
  assert.deepEqual(errors,[]);
 }finally{window.close()}
});
