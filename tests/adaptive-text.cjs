// Actual browser geometry, not just computed font sizes or DOM text.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const layout=require('../dashboard-layout');
const base='http://adaptive.test';
const now=Date.now();
const short='Local news update';
const long=('Western Washington residents prepare for extended weather advisories and changing travel conditions throughout the region. ').repeat(2).trim();
const unbroken='W'.repeat(240);
const description=('Remember the household tasks, prepare the supplies and leave everything ready for tomorrow morning. ').repeat(8).trim();
const logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYhsAAAAASUVORK5CYII=';
const settings={zip:'98501',theme:'dark',place:{name:'Olympia',lat:47,lon:-123},viewingDistance:'room',viewingScreenInches:14,cardAppearance:{0:{fontScale:160},4:{fontScale:160}},tvBrowserSlots:layout.positions.map((_,id)=>({id,widgets:[['News','Household Messages','Stocks','Calendar'][id]],seconds:0})),bottomStripEnabled:true,bottomStripWidgets:['news'],bottomStripHeight:14,newsStyle:'headline',newsRotateSeconds:15,newsCategories:['local'],newsShowSource:true,stockSymbols:'AAPL',stockLogos:true,showStockCharts:true,sportsNFL:false,sportsMLB:false};
const articles=[short,long,unbroken].map((title,i)=>({title,source:'Local publisher',category:'local',logoIndex:0,url:'https://news.google.com/rss/articles/example'+i,publishedAt:now-i*1000}));
const messages=[{title:'Household reminder',description,date:new Date(now-60000).toISOString(),end:new Date(now+3600000).toISOString()}];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1024,height:600}});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base)return route.fulfill({status:503,json:{}});
   if(url.pathname.startsWith('/api/calendar/')){
    const p=url.pathname;let body={};
    if(p==='/api/calendar/status')body={configured:true,authenticated:true,connected:[]};
    else if(p.endsWith('/dashboard-sync/status'))body={role:'admin',initialized:true,revision:1,accountId:'test-account'};
    else if(p.endsWith('/dashboard-sync/settings'))body={initialized:true,revision:1,settings};
    else if(p.endsWith('/news'))body={articles,publisherLogos:[logo],updatedAt:now,stale:false,unavailableCategories:[]};
    else if(p.endsWith('/family-calendar'))body={messages,trackingCandidates:[]};
    else if(p.endsWith('/public/facts'))body={facts:[{text:short,source:'Useless Facts'}]};
    else if(p.endsWith('/public/stocks'))body={quotes:[{symbol:'AAPL',name:'Example issuer',price:100,previous:98,openPrice:99,logoAvailable:true,chart:[98,99,100],state:'REGULAR'}]};
    else if(p.endsWith('/public/stock-logo'))return route.fulfill({contentType:'image/png',body:Buffer.from(logo.split(',')[1],'base64')});
    else if(p.endsWith('/calendar')||p.endsWith('/events'))body={events:[{title:'Calendar fixture',date:new Date(now+600000).toISOString()}]};
    return route.fulfill({json:body});
   }
   const file=path.resolve(__dirname,'..',url.pathname==='/'?'index.html':url.pathname.slice(1));
   if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
   return route.fulfill({path:file,contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.html')?'text/html':undefined});
  });
  await page.goto(base+'/?dxos=1');
  const tile=page.locator('[data-widget="News"] .widget-content');
  const strip=page.locator('#browserBottomStrip');
  const family=page.locator('[data-widget="Household Messages"] .widget-content');
  await tile.getByText(short,{exact:true}).waitFor();
  await family.getByText(description,{exact:true}).waitFor();
  const frames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
  await frames();
  async function check(container,selector){
   return container.evaluate((el,selector)=>{
    const box=el.getBoundingClientRect();
    const out=[...el.querySelectorAll(selector)].map(text=>{
     const range=document.createRange();range.selectNodeContents(text);
     const rects=[...range.getClientRects()];
     return {box:box.toJSON(),rects:rects.map(r=>r.toJSON()),text:text.textContent,font:parseFloat(getComputedStyle(text).fontSize),fits:rects.length>0&&rects.every(r=>r.top>=box.top-1&&r.bottom<=box.bottom+1&&r.left>=box.left-1&&r.right<=box.right+1)};
    });
    return {out,overflow:el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1};
   },selector).then(result=>{assert.ok(result.out.length&&!result.overflow&&result.out.every(x=>x.fits),JSON.stringify(result));return result.out[0].font});
  }
  const large=await check(tile,'.news-headline');
  const bottomLarge=await check(strip,'.news-headline');
  await check(family,'.family-title,.family-description');
  assert.equal(await tile.locator('.news-publisher-logo').count(),1);
  const stock=page.locator('[data-widget="Stocks"]');
  const calendar=page.locator('[data-widget="Calendar"]');
  const protectedLayout=()=>page.evaluate(()=>[...document.querySelectorAll('[data-widget="Stocks"] .stock-line strong,[data-widget="Calendar"] .tv-calendar-row')].map(e=>getComputedStyle(e).fontSize));
  const protectedFonts=await protectedLayout();
  await page.evaluate(()=>{newsLastRotate=0;rotateNews()});await frames();
  assert.equal(await tile.locator('.news-headline').textContent(),long);
  const small=await check(tile,'.news-headline');
  assert.ok(small<large,'Long news must shrink at the same viewport');
  assert.ok(await check(strip,'.news-headline')<bottomLarge);
  assert.deepEqual(await protectedLayout(),protectedFonts);
  assert.equal(await stock.locator('.stock-sparkline').count()>0,true);
  assert.equal(await stock.locator('[data-stock-logo]').count(),1);
  assert.equal(await calendar.count(),1);
  // Container-only change (no window resize) must trigger ResizeObserver.
  await tile.evaluate(el=>{el.style.flex='none';el.style.height='100px'});
  await frames();
  assert.ok(await check(tile,'.news-headline')<small);
  await tile.evaluate(el=>{el.style.flex='';el.style.height=''});
  await frames();
  assert.ok(Math.abs(await check(tile,'.news-headline')-small)<1);
  await page.evaluate(()=>{newsLastRotate=0;rotateNews()});await frames();
  assert.equal(await tile.locator('.news-headline').textContent(),unbroken);
  await check(tile,'.news-headline');await check(strip,'.news-headline');
  await page.evaluate(()=>{newsLastRotate=0;rotateNews()});await frames();
  assert.ok(Math.abs(await check(tile,'.news-headline')-large)<1,'Short title must restore preferred size');
  await page.evaluate(()=>{s.cardAppearance[0].fontScale=100;render()});await frames();
  assert.ok(await check(tile,'.news-headline')<large);
  await page.evaluate(()=>{s.cardAppearance[0].fontScale=160;s.newsStyle='list';render()});await frames();
  assert.equal(await tile.locator('.news-list article').count(),3);await check(tile,'.news-headline');
  await page.evaluate(({short,long})=>{s.newsStyle='headline';s.bottomStripWidgets=['facts'];bottomStripFace=0;bottomFacts=[{text:short,source:'Useless Facts'},{text:long,source:'Useless Facts'}];bottomFactCurrentKey='';bottomFactHistory=[];render()},{short,long:long.slice(0,225)});await frames();
  const factLarge=await check(strip,'.bottom-fact');
  await page.evaluate(()=>{bottomStripLast=0;rotateBrowserBottomStrip()});await frames();
  assert.equal(await strip.locator('.bottom-fact').textContent(),long.slice(0,225).trim());
  assert.ok(await check(strip,'.bottom-fact')<factLarge);
  await page.setViewportSize({width:800,height:480});await frames();
  await check(tile,'.news-headline');await check(family,'.family-title,.family-description');await check(strip,'.bottom-fact');
  await page.setViewportSize({width:1920,height:1080});await frames();
  await check(tile,'.news-headline');await check(family,'.family-title,.family-description');await check(strip,'.bottom-fact');
  // Normal phone browsers grow text cards vertically instead of shrinking to a TV slot.
  await page.evaluate(()=>{document.documentElement.classList.remove('home-os-display');s.bottomStripWidgets=['news'];bottomStripFace=0;newsCursor=1;render()});
  await page.setViewportSize({width:390,height:844});await frames();
  await check(tile,'.news-headline');await check(family,'.family-title,.family-description');await check(strip,'.news-headline');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.evaluate(()=>{s.bottomStripWidgets=['news'];s.newsStyle='ticker';render()});await frames();
  assert.equal(await strip.locator('.news-ticker').count(),1);
  assert.deepEqual(errors,[]);
  console.log('Adaptive News, facts and household messages: rotation, resize observer, room preference, list, low-resolution Home OS, ticker and unchanged stock/calendar fonts passed.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
