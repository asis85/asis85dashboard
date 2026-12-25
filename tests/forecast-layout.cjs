// Real browser geometry, profile setting round-trip, and weather rotation.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const layout=require('../dashboard-layout');
const base='http://forecast.test';
const alerts=['Coastal Flood Advisory','Coastal Flood Warning','Special Weather Statement'];
const weather={current:{time:'2026-12-25T10:00',temperature_2m:48,apparent_temperature:44,relative_humidity_2m:85,weather_code:61},daily:{time:['2026-12-25','2026-12-26','2026-12-27','2026-12-28','2026-12-29','2026-12-30','2026-12-31'],weather_code:[61,61,61,61,61,61,3],temperature_2m_max:[48,47,48,40,48,45,45],temperature_2m_min:[36,36,37,35,37,37,37],precipitation_probability_max:[79,93,47,64,68,46,39],sunrise:['2026-12-25T07:55'],sunset:['2026-12-25T16:26']}};
const settings={zip:'Olympia',place:{name:'Olympia, Washington',lat:47,lon:-123},theme:'dark',viewingDistance:'room',viewingScreenInches:14,forecastLayout:'cards',widgets:layout.names,tvBrowserSlots:layout.positions.map((_,id)=>({id,widgets:[['7-Day Forecast','Clock',"Today's Weather",'Calendar'][id]],seconds:0})),bottomStripEnabled:true,bottomStripWidgets:['facts'],sportsNFL:false,sportsMLB:false};
let saved;
async function routePage(page){
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='api.open-meteo.com')return route.fulfill({json:weather});
  if(url.hostname==='api.weather.gov')return route.fulfill({json:{features:alerts.map(event=>({properties:{event}}))}});
  if(url.origin!==base)return route.fulfill({status:503,json:{}});
  if(url.pathname.startsWith('/api/calendar/')){
   const p=url.pathname.slice('/api/calendar'.length);let body={};
   if(p==='/status')body={authenticated:true,configured:true,user:{id:'profile-owner',username:'Example user',role:'system-admin'},connected:[]};
   else if(p==='/dashboard-sync/status')body={role:'admin',initialized:true,revision:1,accountId:'profile-owner'};
   else if(p==='/dashboard-sync/settings'){
    if(route.request().method()==='PUT')saved=route.request().postDataJSON().settings;
    body={initialized:true,revision:1,settings:saved||settings};
   }else if(p==='/dashboard-profiles')body={profiles:[]};
   else if(p==='/display/devices')body={devices:[]};
   else if(p.endsWith('/public/facts'))body={facts:[{text:'Example fact',source:'Useless Facts'}]};
   else if(p==='/events'||p.endsWith('/calendar'))body={events:[]};
   return route.fulfill({json:body});
  }
  const file=path.resolve(__dirname,'..',url.pathname==='/'?'index.html':url.pathname==='/admin'?'admin.html':url.pathname.slice(1));
  if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
  return route.fulfill({path:file,contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.html')?'text/html':undefined});
 });
 return errors;
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=await routePage(page);
  await page.goto(base+'/?dxos=1');
  const tile=page.locator('[data-widget="7-Day Forecast"] .widget-content');
  await tile.locator('.tv-forecast-card').last().waitFor();
  await tile.locator('.tv-weather-alert').waitFor();
  const frames=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));
  async function check(fixed=true,columns=7){
   await frames();
   const result=await tile.evaluate((el,{fixed,columns})=>{
    const cards=[...el.querySelectorAll('.tv-forecast-card')],box=el.getBoundingClientRect(),range=document.createRange();
    const inside=(r,b)=>r.left>=b.left-1&&r.right<=b.right+1&&(!fixed||r.top>=b.top-1&&r.bottom<=b.bottom+1);
    const violations=[];
    for(const card of cards){
     const b=card.getBoundingClientRect();
     if(!inside(b,box)||card.scrollWidth>card.clientWidth+1||fixed&&card.scrollHeight>card.clientHeight+1)violations.push({card:card.textContent,b:b.toJSON()});
     for(const node of card.children){range.selectNodeContents(node);if(![...range.getClientRects()].every(r=>inside(r,b)))violations.push({text:node.textContent,rect:range.getBoundingClientRect().toJSON(),b:b.toJSON()});}
    }
    const alert=el.querySelector('.tv-weather-alert');
    if(alert){range.selectNodeContents(alert);if(![...range.getClientRects()].every(r=>inside(r,box)))violations.push({alert:alert.textContent});}
    const first=cards[0].getBoundingClientRect();
    return {violations,count:cards.length,firstRow:cards.filter(c=>Math.abs(c.getBoundingClientRect().top-first.top)<1).length,font:parseFloat(getComputedStyle(cards[0].querySelector('.tv-forecast-high')).fontSize),overflow:el.scrollWidth>el.clientWidth+1||fixed&&el.scrollHeight>el.clientHeight+1,pageOverflow:document.documentElement.scrollWidth>innerWidth+1||fixed&&document.documentElement.scrollHeight>innerHeight+1,box:box.toJSON()};
   },{fixed,columns});
   assert.equal(result.count,7);
   assert.equal(result.firstRow,columns);
   assert.ok(!result.overflow&&!result.pageOverflow&&!result.violations.length,JSON.stringify(result));
   return result.font;
  }
  assert.equal(await tile.locator('[aria-current="date"]').count(),1);
  assert.equal(await tile.locator('.tv-forecast-high').first().textContent(),'48°');
  assert.equal(await tile.locator('.tv-forecast-rain').last().textContent(),'39%');
  assert.equal(await tile.locator('.tv-weather-alert').textContent(),alerts.join(', '));
  let room=await check();
  for(const [width,height] of [[1920,1080],[1280,720],[1024,600],[800,480],[1700,680]]){
   await page.setViewportSize({width,height});
   console.log(width,height,'high font',await check());
  }
  await page.setViewportSize({width:1280,height:1080});room=await check();
  await page.evaluate(()=>{s.viewingDistance='standard';render()});
  assert.ok(await check()<room,'Viewing distance should enlarge highs where space allows');
  await page.evaluate(()=>{s.viewingDistance='room';render()});await check();
  await page.setViewportSize({width:1280,height:720});room=await check();
  await tile.evaluate(el=>{el.style.flex='none';el.style.height='90px'});
  assert.ok(await check()<room,'Card-only resize must refit');
  await tile.evaluate(el=>{el.style.flex='';el.style.height=''});await check();
  await page.evaluate(()=>{weather.alert='Long regional alert '.repeat(12).trim();render()});await check();
  await page.evaluate(()=>{weather.alert='Coastal Flood Advisory';weather.daily.precipitation_probability_max[0]=null;render()});
  await check();assert.equal(await tile.locator('.tv-forecast-rain').first().textContent(),'—');
  await page.evaluate(()=>{s.forecastLayout='list';render()});
  assert.equal(await tile.locator('.tv-weather-day').count(),7);
  assert.equal(await tile.locator('.tv-forecast-card').count(),0);
  await page.evaluate(()=>{s.forecastLayout='cards';render()});await check();
  await page.evaluate(()=>{s.tvBrowserSlots[0].widgets=["Today's Weather","7-Day Forecast"];browserTVSlide[0]=0;render()});
  assert.equal(await page.locator('[data-tv-slot="0"] .tv-weather-today').count(),1);
  await page.evaluate(()=>{browserTVSlide[0]=1;render()});await check();
  await page.setViewportSize({width:390,height:844});
  await check(false,4);
  assert.deepEqual(errors,[]);
  await page.close();
  const admin=await browser.newPage({viewport:{width:1440,height:900}});
  const adminErrors=await routePage(admin);
  await admin.goto(base+'/admin#settings/widgets');
  await admin.waitForFunction(()=>document.getElementById('profileSelect').value==='__default__');
  await admin.locator('[data-profile-tab="widgets"]').click();
  await admin.locator('[data-widget-choice="weather"]').click();
  assert.equal(await admin.locator('#profileForecastLayout').inputValue(),'cards');
  await admin.locator('#profileForecastLayout').selectOption('list');
  await admin.locator('#profileSave').click();
  await admin.waitForFunction(()=>document.getElementById('profileDirty').textContent==='Saved profile');
  assert.equal(saved.forecastLayout,'list');
  await admin.locator('#profileForecastLayout').selectOption('cards');
  await admin.locator('#profileSave').click();
  await admin.waitForFunction(()=>document.getElementById('profileDirty').textContent==='Saved profile');
  assert.equal(saved.forecastLayout,'cards');
  assert.deepEqual(adminErrors,[]);
  console.log('Forecast cards: 7-day fit, acute resizing, phone fallback, alerts, missing values, font preferences, weather rotation, and Admin save passed.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
