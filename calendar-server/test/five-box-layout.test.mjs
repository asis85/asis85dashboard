import {test} from 'node:test';
import assert from 'node:assert/strict';
import layout from '../../dashboard-layout.js';

test('new browser dashboards show four primary positions, retaining extra widgets in rotation',()=>{
 const settings={widgets:layout.names,hidden:[]};
 assert.deepEqual(layout.choose(settings,[0,0,0,0]),['Clock','Weather','Calendar','Photos']);
 const slots=layout.slots(settings);
 assert.equal(slots.length,4);
 assert.equal(slots.flatMap(s=>s.widgets).length,layout.names.length-1);
 assert.ok(slots.every(s=>s.widgets.length===1||s.seconds===60));
 assert.ok(!slots.flatMap(s=>s.widgets).includes('Stocks'));
});
test('legacy visibility and order are retained without mutating saved settings',()=>{
 const config={widgets:['Weather','Clock','Sports','Photos','Calendar','Stocks'],hidden:['Sports']};
 const saved=JSON.stringify(config);
 assert.deepEqual(layout.choose(config,[0,0,0,0]),['Weather','Clock','Photos','Calendar']);
 assert.equal(JSON.stringify(config),saved);
});
test('existing native tvSlots remain valid and take precedence over obsolete layout toggles',()=>{
 const tvSlots=[
  {id:0,widgets:['Sports','Clock'],seconds:30},
  {id:1,widgets:['Clock','Weather'],seconds:0},
  {id:2,widgets:['Calendar'],seconds:10},
  {id:3,widgets:['Photos'],seconds:0}
 ];
 const settings={tvSlots,tvBrowserStyle:false,bottomStripEnabled:false};
 assert.deepEqual(layout.slots(settings),tvSlots);
 assert.deepEqual(layout.choose(settings,[0,0,0,0]),['Sports','Clock','Calendar','Photos']);
 assert.deepEqual(layout.choose(settings,[1,0,0,0]),['Clock','Weather','Calendar','Photos']);
 assert.deepEqual(layout.choose(settings,[0,0,0,0],['Sports']),['Clock','Weather','Calendar','Photos']);
 assert.equal(layout.bottomMode(settings),'stocks');
});
test('five-box settings default and validate rotation and height',()=>{
 assert.equal(layout.bottomHeight({}),14);
 assert.equal(layout.bottomHeight({bottomStripHeight:100}),14);
 assert.equal(layout.bottomHeight({bottomStripHeight:18}),18);
 assert.equal(layout.bottomSeconds({bottomStripSeconds:1}),30);
 assert.equal(layout.bottomSeconds({bottomStripSeconds:60}),60);
 assert.equal(layout.bottomMode({bottomStripMode:'both'}),'both');
 assert.equal(layout.bottomMode({bottomStripMode:'unknown'}),'stocks');
});
test('full width stock pages show all tickers without skipping or duplicating',()=>{
 const quotes=['AAPL','MSFT','NVDA','AMZN','GOOG','TSLA'];
 assert.deepEqual(layout.stockPage(quotes,0,4),quotes.slice(0,4));
 assert.deepEqual(layout.stockPage(quotes,1,4),quotes.slice(4));
 assert.deepEqual(layout.stockPage(quotes,2,4),quotes.slice(0,4));
 assert.deepEqual(layout.stockPage(quotes,2,2),quotes.slice(4));
 assert.deepEqual(layout.stockPage([],0,4),[]);
});

test('card header modes default to the existing layout and follow widget identities across rotation',()=>{
 const config={cardHeaderMode:'custom',widgetHeaders:{Clock:'hidden',"Today's Weather":'hidden','7-Day Forecast':'title','Photos':'icon','Now Playing':'hidden','Random facts':'icon',News:'hidden',Stocks:'title'}};
 const original=JSON.stringify(config);
 for(const widget of layout.headerWidgets)assert.equal(layout.headerMode({},widget),'full');
 assert.equal(layout.headerMode(config,'Clock'),'hidden');
 assert.equal(layout.headerMode(config,'Weather'),'hidden');
 assert.equal(layout.headerMode(config,'7-Day Forecast'),'title');
 assert.equal(layout.headerMode(config,'Plex Now Playing'),'hidden');
 assert.equal(layout.headerMode(config,'facts'),'icon');
 assert.equal(layout.headerMode(config,'news'),'hidden');
 assert.equal(layout.headerMode(config,'stocks'),'title');
 assert.equal(layout.headerMode(config,'Calendar'),'full');
 assert.equal(layout.headerMode({...config,cardHeaderMode:'icon'},'Clock'),'icon');
 assert.equal(layout.headerMode({...config,cardHeaderMode:'hidden'},'Photos'),'hidden');
 assert.equal(layout.headerMode({...config,cardHeaderMode:'full'},'Clock'),'full');
 assert.equal(layout.headerMode({cardHeaderMode:'custom',widgetHeaders:{Clock:'bad'}},'Clock'),'full');
 assert.equal(layout.headerMode({cardHeaderMode:'bad'},'Clock'),'full');
 assert.equal(JSON.stringify(config),original);
});

test('family widgets are opt-in and skip empty slots without disturbing the original rotation order',()=>{
 const family='Household Messages',packages='Package Tracking';
 assert.ok(!layout.names.includes(family)); // no surprise on legacy dashboards
 const config={tvBrowserSlots:[{id:0,widgets:['Clock',family,'News',packages,'Calendar'],seconds:30},
 {id:1,widgets:['Weather'],seconds:0},{id:2,widgets:[family],seconds:30},{id:3,widgets:['Photos'],seconds:0}]};
 const excluded=[family,packages];
 assert.deepEqual(layout.choose(config,[0,0,0,0],excluded),['Clock','Weather',null,'Photos']);
 const items=config.tvBrowserSlots[0].widgets;
 const next=layout.nextEligibleIndex(items,0,excluded);
 assert.equal(next,2);
 assert.equal(layout.choose(config,[next,0,0,0],excluded)[0],'News');
 assert.equal(layout.nextEligibleIndex(items,next,excluded),4);
 assert.equal(layout.nextEligibleIndex(items,4,excluded),0);
 assert.equal(layout.choose(config,[1,0,0,0],[])[0],family);
 assert.equal(layout.familySkip(config,family),true);
 assert.equal(layout.familySkip({...config,familyMessagesSkipEmpty:false},family),false);
 assert.equal(layout.familySkip({...config,packageTrackingSkipEmpty:false},packages),false);
 assert.equal(layout.headerMode({cardHeaderMode:'custom',widgetHeaders:{[family]:'hidden',[packages]:'icon'}},family),'hidden');
});
test('family messages appear only during event windows, with exclusive end dates for all-day notes',()=>{
 const now=new Date(2026,11,18,12,0,0);
 const note=(title,date,end,extra={})=>({title,date,end,...extra});
 const entries=[
 note('active',new Date(+now-1000).toISOString(),new Date(+now+1000).toISOString()),
 note('starts now',now.toISOString(),new Date(+now+1000).toISOString()),
 note('ends now',new Date(+now-1000).toISOString(),now.toISOString()),
 note('upcoming',new Date(+now+1000).toISOString(),new Date(+now+2000).toISOString()),
 note('today','2026-12-18','2026-12-19',{allDay:true,day:'2026-12-18',endDay:'2026-12-19'}),
 note('multi-day','2026-12-16','2026-12-19',{allDay:true,day:'2026-12-16',endDay:'2026-12-19'}),
 note('yesterday','2026-12-17','2026-12-18',{allDay:true,day:'2026-12-17',endDay:'2026-12-18'}),
 note('invalid','junk','junk')
 ];
 assert.deepEqual(layout.activeFamilyMessages(entries,now).map(e=>e.title),['active','starts now','today','multi-day']);
});
