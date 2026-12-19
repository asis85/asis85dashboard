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
