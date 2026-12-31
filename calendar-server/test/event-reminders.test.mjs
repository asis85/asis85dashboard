import {test} from 'node:test';
import {validateNewsSetting} from '../news.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
const timeScript=await readFile(new URL('../../dashboard-time.js',import.meta.url),'utf8');
const app=await readFile(new URL('../../app.js',import.meta.url),'utf8');
const clock=app.slice(app.indexOf('function clockInfoHTML()'),app.indexOf('function widget(n)'));
const reminder=app.slice(app.indexOf('function handsFreeDisplay()'),app.indexOf('// A single arbitration state'));
const dates=app.slice(app.indexOf('function localDayKey('),app.indexOf('function shortDayLabel('));
test('clock options and timed reminders: data, deduplication, repeats, opt-in and hands-free behavior',()=>{
 const dom=new JSDOM('<body><div id="morningOverlay" hidden></div><div id="gameTakeover" hidden></div><div id="eventReminderOverlay" hidden></div></body>',{url:'https://dashboard.test',runScripts:'outside-only',pretendToBeVisual:true});
 const {window}=dom;
 try{
  window.eval(timeScript);
  window.eval(`const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/</g,'&lt;').replace(/"/g,'&quot;');
  let s={eventReminderEnabled:true,eventReminderLead:'30',eventReminderSeconds:'15',clockInfoLeft:'event',clockInfoRight:'voyage',unit:'F'};
  let now=new Date(2026,11,16,8,15).getTime();Date.now=()=>now;
  const displayClock=DashboardTime.create({wall:()=>now}),dashboardNow=()=>new Date(displayClock.now()),dashboardEpoch=()=>displayClock.now(),displayFormat=(date,opts,locale)=>displayClock.format(date,opts,locale);
  let isProfilePreview=false,syncIdentityKnown=true,layoutEditing=false,syncRole='display',dedicatedDisplay=true,pairedDeviceToken='test-device',syncKey='',syncAccountId='account';
  let reminderMemory=new Map(),reminderTimer=0,reminderEndsAt=0,reminderDuration=0,morningTimer=0,morningEndsAt=0,morningDuration=0;
  let remote={},weather=null,nflData=null,mlbData=null,experienceStartedAt=0;
  const browserFourCardActive=()=>true,homeOSPrefs={enabled:false};
  const event={title:'Team <meeting>',date:new Date(now+30*60000).toISOString()};
  const upcomingCalendarEvents=()=>[event];
  const displayVoyages=()=>[{name:'Future cruise',startDate:'2027-01-20'},{name:'Earlier cruise',startDate:'2027-01-15'}];
  const upcomingOccasions=()=>[{title:'Christmas Day',date:'2026-12-25'}],shortDayLabel=x=>x;
  `+dates+reminder+clock+`
  window.due=(events=[event])=>dueEventReminder(events,now,reminderHistory(now));
  window.show=()=>maybeShowEventReminder();window.hide=()=>hideEventReminder();
  window.advance=ms=>now+=ms;window.enableRepeat=()=>s.eventReminderRepeat=true;
  window.homeOS=v=>homeOSPrefs.enabled=v;window.preview=v=>isProfilePreview=v;window.disable=()=>s.eventReminderEnabled=false;
  window.allDay=v=>s.eventReminderAllDay=v;window.clock=(a,b)=>{s.clockInfoLeft=a;s.clockInfoRight=b;return clockCardHTML()};
  window.briefing=()=>morningBriefingHTML();window.testEvent=event;window.scope=()=>reminderScope();
  `);
  assert.match(window.clock('event','voyage'),/Team &lt;meeting>.*Earlier cruise/s);
  assert.match(window.clock('event','voyage'),/ title=/);window.homeOS(true);assert.doesNotMatch(window.clock('event','voyage'),/ title=/);window.homeOS(false);
  assert.match(window.clock('occasion','none'),/Christmas Day/);
  assert.doesNotMatch(window.clock('none','none'),/clock-info-box/);
  assert.doesNotMatch(window.briefing(),/Continue to dashboard/);
  assert.ok(window.due());window.preview(true);window.show();assert.equal(window.document.getElementById('eventReminderOverlay').hidden,true);
  window.preview(false);window.document.getElementById('morningOverlay').hidden=false;window.show();assert.equal(window.document.getElementById('eventReminderOverlay').hidden,true);
  window.document.getElementById('morningOverlay').hidden=true;window.show();
  const overlay=window.document.getElementById('eventReminderOverlay');assert.equal(overlay.hidden,false);assert.match(overlay.textContent,/STARTING IN 30 MINUTES/);
  assert.match(overlay.innerHTML,/Team &lt;meeting&gt;/);
  assert.doesNotMatch(window.localStorage.getItem(window.scope()),/meeting/);
  window.hide();assert.equal(window.due(),undefined);
  window.enableRepeat();window.advance(25*60000);assert.ok(window.due());window.show();assert.match(overlay.textContent,/STARTING IN 5 MINUTES/);window.hide();
  assert.equal(window.due(),undefined);window.advance(5*60000);assert.equal(window.due(),undefined);
  const allDay={title:'All day',date:'2026-12-16',allDay:true};assert.equal(window.due([allDay]),undefined);window.allDay(true);assert.ok(window.due([allDay]));
  window.disable();window.show();assert.equal(overlay.hidden,true);
 }finally{window.close()}
});

test('server validates reminder and clock configuration',async()=>{
 const server=await readFile(new URL('../server.js',import.meta.url),'utf8');
 const keys=server.slice(server.indexOf('const dashboardConfigKeys='),server.indexOf('const dashboardLocalOnly='));
 const sanitize=server.slice(server.indexOf('function sanitizeDashboardConfig('),server.indexOf('// Remote Display Manager:',server.indexOf('function sanitizeDashboardConfig(')));
 const validate=new Function('Buffer','validateNewsSetting',keys+sanitize+'return sanitizeDashboardConfig')(Buffer,validateNewsSetting);
 const input={dashboardTitle:'Smouse Home',dashboardSubtitle:'Living Room',dashboardSubtitleVisible:false,dashboardTitleColor:'#ffb454',dashboardSubtitleColor:'#b5f0ef',clockInfoLeft:'event',clockInfoRight:'voyage',eventReminderEnabled:true,eventReminderLead:'30',eventReminderSeconds:'15',eventReminderStyle:'full',eventReminderSound:false,eventReminderAllDay:false,eventReminderRepeat:true};
 assert.deepEqual({...validate(input)},input);
 for(const invalid of [{dashboardTitle:'x'.repeat(49)},{dashboardSubtitle:12},{dashboardSubtitleVisible:'true'},{dashboardTitleColor:'red'},{dashboardSubtitleColor:'#123'},{dashboardTitleColor:'url(javascript:alert(1))'},{dashboardSubtitleColor:null},{clockInfoLeft:'unknown'},{eventReminderLead:'999'},{eventReminderSeconds:'99'},{eventReminderEnabled:'yes'},{eventReminderStyle:'unknown'}])assert.throws(()=>validate(invalid));
});
