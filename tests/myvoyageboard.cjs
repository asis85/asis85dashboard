// Exercise the actual dashboard and Admin UI functions without browser dependencies.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const app=read('app.js'),admin=read('admin.js'),html=read('admin.html');
const voyage={name:'Alaska Adventure',startDate:'2031-08-01',ship:'Norwegian Aqua',port:'Seattle'};
const next={name:'Caribbean Voyage',startDate:'2031-09-01',ship:'Norwegian Bliss',port:'Miami'};
const feed=(voyages=[voyage,next],extra={})=>({connected:true,status:'connected',stale:false,voyages,...extra,accountId:'household'});
const escape=x=>String(x??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const section=(source,start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
let answer=()=>feed(),updates=0,time=Date.parse('2031-01-01T12:00:00Z');
const ctx=vm.createContext({
 Date:{now:()=>time},AbortController,setTimeout,clearTimeout,document:{hidden:false},navigator:{onLine:true},
 isProfilePreview:false,profilePreviewReady:false,draftPreviewId:'',profilePreviewId:'',syncIdentityKnown:true,syncRole:'display',
 syncAccountId:'household',pairedDeviceToken:'paired',syncKey:'',recoveryNativeAwake:true,
 s:{voyageName:'Manual voyage',voyageDate:'2031-07-01',voyageShip:'Manual ship',voyagePort:'Manual port'},
 remote:{voyage:{name:'Legacy voyage',startDate:'2031-06-01'}},esc:escape,shipPhotoHTML:ship=>'<img alt="'+escape(ship)+'">',
 syncRequest:async route=>{assert.equal(route,'myvoyageboard');return answer()},replaceWidgetOnly:name=>{assert.equal(name,'MyVoyageBoard');updates++},
 tick(){},localDayKey:()=>new Date(time).toISOString().slice(0,10),dashboardNow:()=>new Date(time),browserFourCardActive:()=>true,
 $:()=>({querySelector:sel=>sel==='[data-widget="MyVoyageBoard"]'?{}:null}),calendarPages:1
});
const run=code=>vm.runInContext(code,ctx);
run(section(app,'let voyageSlide=0','let calendarStatus=')+section(app,'function managedVoyageScopeKey()','function browserCardHTML('));
(async()=>{
 await run('refreshVoyages(true)');assert.equal(run('displayVoyages()[0].name'),voyage.name);
 assert.match(run('compactVoyageHTML(displayVoyages()[0])'),/Norwegian Aqua/);
 assert.match(run('compactVoyageHTML(displayVoyages()[0])'),/class="tv-voyage stacked" data-photo-layout="stacked"/);
 run("s.voyagePhotoLayout='side'");
 assert.match(run('compactVoyageHTML(displayVoyages()[0])'),/class="tv-voyage" data-photo-layout="side"/);
 run("s.voyagePhotoLayout='auto'");
 assert.match(run('compactVoyageHTML(displayVoyages()[0])'),/data-photo-layout="auto"/);
 assert.equal(run("resolveVoyageLayout('auto',800,420,true)"),'stacked');
 assert.equal(run("resolveVoyageLayout('auto',800,220,true)"),'side');
 assert.equal(run("resolveVoyageLayout('auto',390,200,false)"),'stacked');
 assert.equal(run("resolveVoyageLayout('side',390,600,true)"),'side');
 assert.equal(run("resolveVoyageLayout('stacked',900,200,true)"),'stacked');
 run("s.voyagePhotoLayout='invalid'");assert.equal(run('voyagePhotoLayout()'),'stacked');
 run("delete s.voyagePhotoLayout");

 assert.match(run('compactVoyageHTML(displayVoyages()[0])'),/1 of 2 voyages/);
 run('voyageLast=Date.now()-31000;rotateCompactCards()');
 assert.equal(run('voyageSlide'),1);assert.match(run('compactVoyageHTML(displayVoyages()[1])'),/2 of 2 voyages/);
 assert.match(run('compactVoyageHTML(displayVoyages()[0])'),/id="countdown"/);
 run("s.voyageShowPhoto=false;s.voyageShowCountdown=false;s.voyageRotateSeconds='0'");
 assert.equal(run('voyageIndex(displayVoyages())'),0);
 assert.match(run('compactVoyageHTML(displayVoyages()[0])'),/no-photo/);
 assert.doesNotMatch(run('compactVoyageHTML(displayVoyages()[0])'),/<img|id="countdown"|of 2 voyages/);
 assert.match(run('compactVoyageHTML(displayVoyages()[0])'),/Sails 2031-08-01/);
 run('voyageSlide=0;voyageLast=Date.now()-120000;rotateCompactCards()');assert.equal(run('voyageSlide'),0);
 run("s.voyageRotateSeconds='60';voyageLast=Date.now()-31000;rotateCompactCards()");assert.equal(run('voyageSlide'),0);
 run('voyageLast=Date.now()-61000;rotateCompactCards()');assert.equal(run('voyageSlide'),1);
 run("delete s.voyageShowPhoto;delete s.voyageShowCountdown;delete s.voyageRotateSeconds");
 answer=()=>{throw Error('offline')};await run('refreshVoyages(true)');
 assert.equal(run('displayVoyages()[0].name'),voyage.name);
 assert.match(run('compactVoyageHTML(displayVoyages()[0])'),/Last synced voyages/);
 answer=()=>feed([]);await run('refreshVoyages(true)');assert.equal(run('displayVoyages().length'),0);assert.match(run('emptyVoyageHTML()'),/No upcoming voyages/);
 answer=()=>feed([],{status:'reauth_required',stale:true});await run('refreshVoyages(true)');assert.match(run('emptyVoyageHTML()'),/needs reconnection/);
 answer=()=>feed([],{connected:false,status:'not_connected'});await run('refreshVoyages(true)');assert.equal(run('displayVoyages()[0].name'),'Legacy voyage');
 run('remote={}');assert.equal(run('displayVoyages()[0].name'),'Manual voyage');
 let release;answer=()=>new Promise(r=>release=r);
 const pending=run('refreshVoyages(true)');run("syncAccountId='different';resetManagedVoyageScope()");release(feed());await pending;
 assert.equal(run('managedVoyageFeed'),null,'never apply an old tenant response');
 answer=()=>feed();await run('refreshVoyages(true)');assert.equal(run('managedVoyageFeed'),null,'reject mismatched account id');
 run("syncAccountId='household';resetManagedVoyageScope()");await run('refreshVoyages(true)');assert.equal(run('displayVoyages()[0].name'),voyage.name);
 time=Date.parse('2031-08-02T00:00:00Z');assert.equal(run('displayVoyages()[0].name'),next.name);
 ctx.navigator.onLine=false;await run('refreshVoyages(true)');assert.match(run('compactVoyageHTML(displayVoyages()[0])'),/Last synced/);
 assert(updates>0);
 console.log('MyVoyageBoard dashboard: rotation, stale recovery, empty/revoked feed, manual fallback, date filtering and tenant isolation passed.');
 // Admin setup and secret hygiene.
 const ids=[...html.matchAll(/id="([^"]+)"/g)].map(m=>m[1]);
 const elements=Object.fromEntries(ids.map(id=>[id,{textContent:'',innerHTML:'',value:'',disabled:false,classList:{toggle(){}},addEventListener(){}}]));
 const $=id=>{assert(elements[id],id);return elements[id]};
 let connected=false;const token='mvbcc_fixture.'+'a'.repeat(64),endpoint='https://myvoyageboard.com/api/dashboard-feed.php';
 const api=async(route,opts={})=>{
  if(opts.method==='PUT'){assert.equal(opts.body.endpoint,endpoint);assert.equal(opts.body.token,token);connected=true}
  if(opts.method==='DELETE')connected=false;
  return {connected,status:connected?'connected':'not_connected',stale:false,lastSuccessfulSync:connected?time:null,voyages:connected?[voyage]:[],endpoint:connected?endpoint:'',error:''};
 };
 const adminCtx=vm.createContext({$,esc:escape,URL,Intl,Date,api,account:{id:'household'},activeService:'voyage',activePage:'services',document:{hidden:false},window:{addEventListener(){}},setInterval(){},confirm:()=>true});
 vm.runInContext(section(admin,'let voyageAdminReady=false','let activeService='),adminCtx);
 const ar=code=>vm.runInContext(code,adminCtx);
 await ar('loadVoyageAdmin()');assert.equal($('voyageConnectionStatus').textContent,'Not connected');
 $('voyageEndpoint').value=endpoint;$('voyageAccessToken').value=token;
 await ar("voyageAction('connect')");assert.equal($('voyageAccessToken').value,'');assert.equal($('voyageConnectionStatus').textContent,'Connected');assert.match($('voyageUpcoming').innerHTML,/Alaska Adventure/);
 ar('renderProfileVoyageStatus()');assert.equal($('profileVoyageStatus').textContent,'Connected');
 assert.match($('profileVoyageUpcoming').innerHTML,/Alaska Adventure/);
 assert.equal(ar("profileVoyageSample({voyageName:'Saved manual'})[1]"),voyage.name);
 await ar("voyageAction('refresh')");assert.equal($('voyageActionMessage').textContent,'Voyages synchronized.');
 await ar("voyageAction('disconnect')");assert.equal($('voyageConnectionStatus').textContent,'Not connected');assert(!JSON.stringify(elements).includes(token));
 ar('renderProfileVoyageStatus()');assert.match($('profileVoyageSource').textContent,/Manual fallback/);
 assert.equal(ar("profileVoyageSample({voyageName:'Saved manual'})[1]"),'Saved manual');
 ar("account={id:'other'}");assert.equal(ar("profileVoyageSample({voyageName:'Saved manual'})[1]"),'Checking MyVoyageBoard…');
 await ar('loadProfileVoyage()');assert.equal(ar("profileVoyageSample({voyageName:'Saved manual'})[1]"),'Saved manual');
 assert.match(html,/<details id="profileVoyageManual"><summary>Manual voyage fallback/);
 console.log('MyVoyageBoard Admin: load, connect and test, clear secret, sync now, disconnect passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
