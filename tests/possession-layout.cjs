// Exercise Game Day in Chromium, with a real turnover and a provider fallback.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const base='http://possession.test';
const config={name:'Example home',theme:'dark',sportsNFL:false,sportsMLB:false,widgets:['Clock','Sports'],hidden:[],experienceGameDay:false};
const competitors=[
 {team:{id:'14',abbreviation:'LAR'},homeAway:'away'},
 {team:{id:'26',abbreviation:'SEA'},homeAway:'home'}
];
const summary={header:{competitions:[{competitors,status:{type:{state:'in'},period:2,displayClock:'15:00'}}]},drives:{current:{team:{id:'14'},isComplete:true,result:'Punt',plays:[]}}};
let playbackFixture=null,detailFixture=null,core={possession:{id:'26'},downDistanceText:'1st & 10 at LAR 24',possessionText:'LAR 24',homeTimeouts:{timeoutsRemainingCurrent:0},awayTimeouts:{timeoutsRemainingCurrent:2}};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720},hasTouch:true});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.hostname==='site.api.espn.com'&&url.pathname.endsWith('/scoreboard'))return route.fulfill({json:{events:[{id:'123',date:new Date().toISOString(),season:{type:2},status:{type:{state:'in'},period:2,displayClock:'5:00'},competitions:[{competitors:[{...competitors[0],score:'7'},{...competitors[1],score:'3'}],situation:{homeTimeouts:0,awayTimeouts:2}}]}]}});
   if(url.hostname==='site.api.espn.com'&&url.pathname.endsWith('/summary'))return route.fulfill({json:summary});
   if(url.hostname==='sports.core.api.espn.com'&&url.pathname.endsWith('/situation'))return route.fulfill({json:core});
   if(url.origin!==base)return route.fulfill({status:503,json:{}});
   if(url.pathname.startsWith('/api/calendar/')){
    const endpoint=url.pathname.slice('/api/calendar'.length);
    if(endpoint==='/public/nfl/live')return detailFixture?route.fulfill({json:detailFixture}):route.fulfill({status:502,json:{}});
    if(endpoint==='/status')return route.fulfill({json:{authenticated:true,configured:true,user:{id:'example',username:'Example home',role:'system-admin'},connected:[]}});
    if(endpoint==='/dashboard-sync/status')return route.fulfill({json:{role:'admin',initialized:true,revision:1,accountId:'example'}});
    if(endpoint==='/dashboard-sync/plex')return route.fulfill({json:{playback:playbackFixture}});
    if(endpoint==='/dashboard-sync/settings')return route.fulfill({json:{initialized:true,revision:1,settings:config}});
    return route.fulfill({json:{}});
   }
   const file=path.resolve(__dirname,'..',url.pathname==='/'?'index.html':url.pathname.slice(1));
   if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
   return route.fulfill({path:file,contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.html')?'text/html':undefined});
  });
  await page.goto(base+'/?dxos=1');
  await page.waitForFunction(()=>typeof refreshGameTakeover==='function'&&document.getElementById('greeting').textContent.includes('Example home'));
  await page.evaluate(()=>{
   s.sportsNFL=true;s.experienceGameDay=true;s.sportsBranding='full';s.sportsBrandLogos=false;s.sportsDisplayMode='single';
   const game={id:'123',teams:[{abbr:'LAR',name:'Los Angeles Rams',home:false,score:7,record:'8-6'},{abbr:'SEA',name:'Seattle Seahawks',home:true,score:3,record:'9-5'}],status:{state:'live',detail:'15:00 - 2nd',period:2}};
   nflData={team:'SEA',teamName:'Seattle Seahawks',game,updatedAt:Date.now()};favoriteFeeds.nfl=[nflData];
   nflLiveDetail={eventId:'123',live:true,updatedAt:Date.now(),possession:'LAR',period:2,clock:'15:00',playClock:24,timeouts:{away:2,home:1,limit:3},drive:{team:'LAR',description:'6 plays, 42 yards, 2:09',plays:6},lastPlay:'A completed pass for seven yards to midfield. The next play is reported by the live feed.',downDistance:'3rd & 17',fieldPosition:'LAR 24',field:{away:'LAR',home:'SEA',yards:24,firstDownYards:41,spot:'LAR 24',possession:'LAR'}};
   refreshGameTakeover('nfl:123');
  });
  const overlay=page.locator('#gameTakeover'),ball=overlay.locator('.nfl-possession-ball');
  const scorePanels=overlay.locator('.experience-score-line>div');
  async function possession(team){
   assert.equal(await ball.count(),team?1:0);
   if(team){
    assert.equal(await ball.getAttribute('aria-label'),team+' has possession');
    assert.equal(await ball.evaluate(el=>el.closest('strong').classList.contains('game-team-score')),true);
   }
  }
  await possession('Los Angeles Rams');
  const timeoutRows=overlay.locator('.nfl-timeouts');
  assert.deepEqual(await timeoutRows.locator('.nfl-timeout-label').allTextContents(),['2 TO left','1 TO left']);
  assert.equal(await timeoutRows.first().locator('.nfl-timeout-bar.available').count(),2);
  assert.equal(await timeoutRows.last().locator('.nfl-timeout-bar').count(),3);
  assert.equal(await timeoutRows.last().locator('.nfl-timeout-bar.available').count(),1);
  await page.evaluate(()=>{nflLiveDetail.timeouts.home=0;refreshGameTakeover('nfl:123')});
  assert.equal(await timeoutRows.last().locator('.nfl-timeout-label').textContent(),'0 TO left');
  assert.equal(await timeoutRows.last().locator('.nfl-timeout-bar.available').count(),0);
  assert.equal(await timeoutRows.last().locator('.nfl-timeout-bar').count(),3);
  // The indicators themselves must sit below each score.
  const scoreRect=await scorePanels.first().locator('.game-score-number').boundingBox();
  const timeoutRect=await timeoutRows.first().boundingBox();
  assert.ok(timeoutRect.y>=scoreRect.y+scoreRect.height-1);

  assert.equal(await overlay.locator('.nfl-field-ball').count(),1);
  assert.equal(await overlay.locator('.nfl-field-firstdown').evaluate(el=>el.style.left),'41%');
  assert.deepEqual(await overlay.locator('.nfl-metric-value').allTextContents(),['15:00','3rd & 17','LAR']);
  assert.match(await overlay.locator('.nfl-metric-note').first().textContent(),/Play clock: 24/);
  assert.match(await overlay.locator('.nfl-metric-note').last().textContent(),/6 plays · 42 yds/);
  assert.equal(await overlay.locator('.nfl-field-arrow').getAttribute('data-direction'),'right');
  assert.equal(await overlay.locator('.nfl-red-zone').count(),0);
  assert.match(await overlay.locator('.nfl-last-play').textContent(),/completed pass/);
  const before=await scorePanels.first().locator('.game-score-number').boundingBox();
  await page.evaluate(()=>{nflLiveDetail.possession='SEA';nflLiveDetail.field.possession='SEA';nflLiveDetail.field.firstDownYards=14;refreshGameTakeover('nfl:123')});
  await possession('Seattle Seahawks');
  assert.equal(await overlay.locator('.nfl-field-firstdown').evaluate(el=>el.style.left),'14%');
  assert.equal(await overlay.locator('.nfl-field-arrow').getAttribute('data-direction'),'left');
  assert.equal(await overlay.locator('.nfl-metric-note').last().textContent(),'Drive not reported');
  // Both attacking red zones, including exact 20-yard boundary.
  await page.evaluate(()=>{nflLiveDetail.field={...nflLiveDetail.field,yards:20,spot:'LAR 20'};nflLiveDetail.fieldPosition='LAR 20';refreshGameTakeover('nfl:123')});
  assert.equal(await overlay.locator('.nfl-red-zone-left').count(),1);
  assert.match(await overlay.locator('.nfl-metric-redzone').textContent(),/RED ZONE/);
  await page.evaluate(()=>{nflLiveDetail.possession='LAR';nflLiveDetail.field={...nflLiveDetail.field,possession:'LAR',yards:80,spot:'SEA 20'};nflLiveDetail.fieldPosition='SEA 20';refreshGameTakeover('nfl:123')});
  assert.equal(await overlay.locator('.nfl-red-zone-right').count(),1);
  await page.evaluate(()=>{nflLiveDetail.possession='SEA';nflLiveDetail.field={...nflLiveDetail.field,possession:'SEA',yards:24,spot:'LAR 24',firstDownYards:14};nflLiveDetail.fieldPosition='LAR 24';nflLiveDetail.drive={team:'SEA',plays:4,yards:32};refreshGameTakeover('nfl:123')});
  const after=await scorePanels.first().locator('.game-score-number').boundingBox();
  assert.ok(Math.abs(before.x-after.x)<1,'score must not shift when the football moves');
  for(const [width,height] of [[1920,1080],[1280,720],[1700,680],[1024,600],[800,480],[390,844]]){
   await page.setViewportSize({width,height});
   const geometry=await overlay.evaluate(el=>{
    const containing=el.querySelector('.nfl-possession-ball').closest('.experience-score-line>div');
    const rect=containing.getBoundingClientRect();
    const indicator=containing.querySelector('.nfl-possession-ball').getBoundingClientRect();
    const numbers=[...el.querySelectorAll('.game-score-number')].map(e=>e.getBoundingClientRect());
    return {within:indicator.left>=rect.left-1&&indicator.right<=rect.right+1&&indicator.top>=rect.top-1&&indicator.bottom<=rect.bottom+1,overflow:el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1,field:el.querySelector('.nfl-field-layout').getBoundingClientRect().height,lastPlay:el.querySelector('.nfl-last-play').getBoundingClientRect().bottom,numbers:numbers.map(r=>r.width)};
   });
   assert.ok(geometry.within&&!geometry.overflow&&geometry.field>=85&&geometry.lastPlay<=height+1,JSON.stringify({width,height,geometry}));
  }
  await page.setViewportSize({width:1280,height:720});
  for(const invalid of [{stale:true},{updatedAt:0},{eventId:'999'},{possession:'XYZ'},{possession:''}]){
   await page.evaluate(invalid=>{nflLiveDetail={...nflLiveDetail,stale:false,eventId:'123',possession:'SEA',updatedAt:Date.now(),...invalid};refreshGameTakeover('nfl:123')},invalid);
   await possession(null);
   assert.equal(await overlay.locator('.nfl-field-arrow').count(),0);
   assert.equal(await overlay.locator('.nfl-red-zone').count(),0);
   assert.equal(await overlay.locator('.nfl-metric-value').last().textContent(),'—');
  }
  assert.deepEqual(await page.evaluate(async()=>(await nflBrowserFallback('SEA')).game.timeouts),{away:2,home:0,limit:3});
  // Simulate direct ESPN fallback after the calendar VPS route fails. LAR's
  // territory is not the same as possession; a completed drive is not current.
  await page.evaluate(async()=>{nflLiveDetail=null;nflLiveBusy=false;await refreshNFLLiveDetail();refreshGameTakeover('nfl:123')});
  await possession('Seattle Seahawks');
  assert.equal(await page.evaluate(()=>nflLiveDetail.eventId),'123');
  assert.deepEqual(await page.evaluate(()=>nflLiveDetail.timeouts),{away:2,home:0,limit:3});
  assert.deepEqual(await timeoutRows.locator('.nfl-timeout-label').allTextContents(),['2 TO left','0 TO left']);
  assert.equal(await page.evaluate(()=>nflLiveDetail.field.possession),'SEA');
  assert.equal(await page.evaluate(()=>nflLiveDetail.field.firstDownYards),14);
  assert.equal(await overlay.locator('.nfl-metric-note').last().textContent(),'Drive not reported');
  summary.drives.current={team:{id:'26'},description:'3 plays, 21 yards, 1:04',plays:[{}, {}, {}]};
  core.playClock='18';
  await page.evaluate(async()=>{await refreshNFLLiveDetail();refreshGameTakeover('nfl:123')});
  assert.match(await overlay.locator('.nfl-metric-note').last().textContent(),/3 plays · 21 yds/);
  assert.match(await overlay.locator('.nfl-metric-note').first().textContent(),/Play clock: 18/);
  summary.drives.current.isComplete=true;
  core={downDistanceText:'1st & 10 at LAR 24',possessionText:'LAR 24'};
  await page.evaluate(async()=>{await refreshNFLLiveDetail();refreshGameTakeover('nfl:123')});
  await possession(null);
  detailFixture={eventId:'123',live:true,possession:'LAR',updatedAt:Date.now(),field:{away:'LAR',home:'SEA',yards:24,firstDownYards:34,spot:'LAR 24',possession:'LAR'}};
  await page.evaluate(async()=>{await refreshNFLLiveDetail();refreshGameTakeover('nfl:123')});
  await possession('Los Angeles Rams');
  await page.evaluate(()=>{nflLiveDetail.statusLabel='Halftime';nflLiveDetail.clock='0:00';nflLiveDetail.playClock=null;refreshGameTakeover('nfl:123')});
  assert.match(await overlay.locator('.nfl-metric-note').first().textContent(),/Halftime/);
  assert.doesNotMatch(await overlay.locator('.nfl-metric-note').first().textContent(),/Play clock:/);
  // The same source also drives the Sports tile and multi-game scoreboard.
  const compact=await page.evaluate(()=>{sportsLeague='nfl';return widget('Sports')});
  assert.match(compact,/Los Angeles Rams has possession/);
  assert.doesNotMatch(compact,/Seattle Seahawks has possession/);
  assert.doesNotMatch(compact,/nfl-game-metrics|nfl-field-arrow/);
  const multi=await page.evaluate(()=>favoriteScoreboardHTML());
  assert.match(multi,/Los Angeles Rams has possession/);
  // Board fallback, halftime boundary, stale data, wrong game and OT capacity.
  const counts=await page.evaluate(()=>{
   const now=Date.now(),game=nflData.game,side=game.teams[0];
   game.timeouts={away:2,home:0,limit:3};
   const feed={updatedAt:now};
   const detail={eventId:game.id,live:true,period:2,updatedAt:now+1,timeouts:{away:1,home:1,limit:3}};
   const board=nflScoreTimeouts(game,side,null,feed,now);
   const latest=nflScoreTimeouts(game,side,detail,feed,now);
   const wrongGame=nflScoreTimeouts(game,side,{...detail,eventId:'999'},feed,now);
   const stale=nflScoreTimeouts(game,side,{...detail,stale:true},{updatedAt:now-100000},now);
   const half=nflScoreTimeouts(game,side,{...detail,period:3,timeouts:{away:null,home:null,limit:3}},feed,now);
   const reset=nflScoreTimeouts(game,side,{...detail,period:3,timeouts:{away:3,home:3,limit:3}},feed,now);
   const overtime=nflScoreTimeouts(game,side,{...detail,period:5,timeouts:{away:2,home:1,limit:2}},feed,now);
   const unknownOT=nflScoreTimeouts(game,side,{...detail,period:5,timeouts:{away:2,home:1,limit:null}},feed,now);
   const final=nflScoreTimeouts({...game,status:{state:'final',period:4}},side,detail,feed,now);
   return {board,latest,wrongGame,stale,half,reset,overtime,unknownOT,final};
  });
  assert.deepEqual(counts,{board:{remaining:2,limit:3},latest:{remaining:1,limit:3},wrongGame:{remaining:2,limit:3},stale:null,half:null,reset:{remaining:3,limit:3},overtime:{remaining:2,limit:2},unknownOT:{remaining:2,limit:null},final:null});
  const multiCounts=await page.evaluate(()=>{
   nflData.updatedAt=Date.now();nflLiveDetail.updatedAt=nflData.updatedAt+1;nflLiveDetail.timeouts={away:1,home:0,limit:3};nflLiveDetail.period=2;
   const other={...nflData,team:'PHI',game:{...nflData.game,id:'456',timeouts:{away:3,home:2,limit:3}}};
   favoriteFeeds.nfl=[nflData,other];const html=favoriteScoreboardHTML();favoriteFeeds.nfl=[nflData];return html;
  });
  assert.match(multiCounts,/1 TO left/);assert.match(multiCounts,/0 TO left/);assert.match(multiCounts,/3 TO left/);assert.match(multiCounts,/2 TO left/);
  assert.match(await page.evaluate(()=>widget('Sports')),/1 TO left/);
  // Actual header shortcuts: use the same dismissal and coordinator as the kiosk.
  const sports=page.locator('#resumeSports'),movie=page.locator('#resumeMovie'),plex=page.locator('#plexOverlay');
  assert.equal(await sports.isVisible(),false);
  assert.equal(await movie.isVisible(),false);
  await page.locator('#gameDismiss').click();
  assert.equal(await overlay.isVisible(),false);
  assert.equal(await sports.isVisible(),true);
  await page.evaluate(()=>updateTakeovers());
  assert.equal(await overlay.isVisible(),false,'dismissal must survive the refresh tick');
  await sports.tap();
  assert.equal(await overlay.isVisible(),true);
  assert.equal(await sports.isVisible(),false);
  await page.keyboard.press('Escape');
  assert.equal(await sports.isVisible(),true);
  // Plex starts while sports is dismissed. Both shortcuts are independently restored.
  playbackFixture={title:'Example movie',player:'Living room',status:'playing'};
  await page.evaluate(()=>{
   s.plexMode='full';s.takeoverPriority='plex';plexScope=plexScopeKey();
   plexPlayback={title:'Example movie',player:'Living room',status:'playing'};plexLastSuccess=Date.now();
   updateTakeovers();
  });
  await plex.waitFor({state:'visible'});
  await page.locator('#plexDismiss').click();
  assert.equal(await plex.isVisible(),false);
  assert.equal(await sports.isVisible(),true);
  assert.equal(await movie.isVisible(),true);
  for(const [width,height] of [[1280,720],[800,480],[390,844]]){
   await page.setViewportSize({width,height});
   assert.ok(await page.locator('header').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'header must not overflow');
  }
  await page.setViewportSize({width:1280,height:720});
  await movie.tap();
  assert.equal(await plex.isVisible(),true);
  await page.keyboard.press('Escape');
  assert.equal(await movie.isVisible(),true);
  await sports.tap();
  assert.equal(await overlay.isVisible(),true);
  // A new playback is not dismissed; explicit Sports resume holds until
  // dismissed or ended even when the configured Plex priority would win.
  playbackFixture={...playbackFixture,title:'Next movie'};
  await page.evaluate(()=>{plexPlayback={...plexPlayback,title:'Next movie'};updateTakeovers()});
  assert.equal(await overlay.isVisible(),true);
  assert.equal(await plex.isVisible(),false);
  assert.equal(await movie.evaluate(el=>el.hidden),true);
  await page.evaluate(()=>{nflData.game.status.state='final';updateTakeovers()});
  assert.equal(await plex.isVisible(),true);
  await page.locator('#plexDismiss').click();
  assert.equal(await sports.isVisible(),false);
  playbackFixture=null;
  await page.evaluate(()=>{plexPlayback=null;updateTakeovers()});
  assert.equal(await movie.isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('Possession: away/home turnover, responsive score alignment, field/first down, freshness, event isolation and ESPN fallback passed.');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
