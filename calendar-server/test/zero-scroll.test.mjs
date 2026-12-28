import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
const timeScript=await readFile(new URL('../../dashboard-time.js',import.meta.url),'utf8');
const app=await readFile(new URL('../../app.js',import.meta.url),'utf8');
const compact=app.slice(app.indexOf('function pagedCalendarHTML()'),app.indexOf('function widget(n)'));
test('fixed weather views, chronological calendar pages, independent voyage rotation and measured capacity',()=>{
 const dom=new JSDOM('<body><div id="grid"><section class="browser-four-card" data-widget="Calendar"><div class="widget-content"></div></section><section data-widget="MyVoyageBoard"></section></div></body>',{runScripts:'outside-only',pretendToBeVisual:true});
 const {window}=dom,doc=window.document;
 try{
  window.eval(timeScript);
  window.eval(`const $=id=>document.getElementById(id),esc=x=>String(x??'').replace(/</g,'&lt;').replace(/"/g,'&quot;');
  let s={weatherRotateInterval:'20',unit:'F',place:{name:'Olympia'},voyageName:'Manual',voyageDate:'2027-01-01'},weatherSlide=0;
  const homeOSPrefs={enabled:false};
  let calendarPage=0,calendarPageSize=3,calendarPages=1,calendarPageLast=0,calendarListSignature='',calendarStale=false,calendarEvents=[],calendarStatus={authenticated:true},syncRole='display',calendarError='';
  let voyageSlide=0,voyageLast=0,remote={voyages:[{name:'Caribbean',ship:'Viva',startDate:'2027-01-01'},{name:'Alaska',ship:'Bliss',startDate:'2027-06-01'}]};
  const displayClock=DashboardTime.create(),dashboardNow=()=>new Date(displayClock.now()),dashboardEpoch=()=>displayClock.now(),displayFormat=(date,opts,locale)=>displayClock.format(date,opts,locale);
  const today=dashboardNow(), localDayKey=d=>displayClock.dayKey(d);
  const eventDayKey=e=>e.date,shortDayLabel=d=>d,isDisplayAllDay=()=>true;
  const events=Array.from({length:9},(_,i)=>({date:localDayKey(today),title:'Event '+(i+1)}));
  const upcomingCalendarEvents=()=>events;
  let weather={current:{temperature_2m:43,weather_code:0,apparent_temperature:39,relative_humidity_2m:87},daily:{time:Array.from({length:7},(_,i)=>'2026-12-'+(15+i)),weather_code:Array(7).fill(0),temperature_2m_max:Array(7).fill(49),temperature_2m_min:Array(7).fill(40)}};
  const ico=()=> '☀️',weatherDescription=()=> 'Clear',shipPhotoHTML=()=>'<div class="ship-photo-wrap">Ship photo</div>';
  const browserFourCardActive=()=>true,widget=()=>'',tick=()=>{};
  function replaceWidgetOnly(name){if(name==='Calendar')document.querySelector('.widget-content').innerHTML=pagedCalendarHTML()}
  `+compact+`window.todayHTML=()=>compactWeatherHTML("Today's Weather");window.weekHTML=()=>compactWeatherHTML('7-Day Forecast');
  window.advance=()=>{calendarPageLast=0;voyageLast=0;rotateCompactCards()};
  window.voyage=()=>compactVoyageHTML(displayVoyages()[voyageSlide%displayVoyages().length]);
  window.calendar=()=>pagedCalendarHTML();window.homeOS=enabled=>{homeOSPrefs.enabled=enabled};window.setWeatherSlide=()=>{weatherSlide=1};
  window.fit=()=>fitBrowserCards();`);
  const content=doc.querySelector('.widget-content');
  content.innerHTML=window.calendar();
  assert.match(content.textContent,/Event 1.*Event 2.*Event 3/s);
  assert.doesNotMatch(content.textContent,/Event 4/);
  assert.match(content.textContent,/Page 1 of 4/);
  assert.equal(content.querySelector('.tv-calendar-row span').getAttribute('title'),'Event 1');
  window.homeOS(true);content.innerHTML=window.calendar();
  assert.equal(content.querySelectorAll('[title]').length,0);
  assert.match(content.textContent,/Event 1.*Event 2.*Event 3/s);
  window.homeOS(false);content.innerHTML=window.calendar();
  assert.equal(content.querySelector('.tv-calendar-row span').getAttribute('title'),'Event 1');
  window.advance();content.innerHTML=window.calendar();
  assert.match(content.textContent,/Event 4.*Event 6/s);
  assert.match(window.voyage(),/Alaska/);
  window.advance();window.advance();content.innerHTML=window.calendar();
  assert.match(content.textContent,/Tomorrow/);
  assert.match(window.todayHTML(),/43°F/);
  assert.match(window.todayHTML(),/High 49° \/ Low 40°/);
  const wrapper=doc.createElement('div');wrapper.innerHTML=window.weekHTML();
  assert.equal(wrapper.querySelectorAll('.tv-weather-day').length,7);
  window.setWeatherSlide();assert.match(window.todayHTML(),/43°F/);assert.equal(window.weekHTML(),wrapper.innerHTML);
  // Simulate measurable TV card height, then ensure the page expands to fit.
  Object.defineProperty(window,'innerWidth',{value:1920});Object.defineProperty(window,'innerHeight',{value:1080});
  Object.defineProperty(window.HTMLElement.prototype,'offsetHeight',{get(){return this.classList.contains('tv-calendar-row')?40:this.classList.contains('tv-calendar-footer')?20:0}});
  Object.defineProperty(content,'clientHeight',{value:264});window.fit();
  assert.equal(content.querySelectorAll('.tv-calendar-row').length,6);
 }finally{window.close()}
});
