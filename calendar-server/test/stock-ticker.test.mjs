import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

const app=await readFile(new URL('../../app.js',import.meta.url),'utf8');
const layout=await readFile(new URL('../../dashboard-layout.js',import.meta.url),'utf8');
const ticker=app.slice(app.indexOf('let bottomFacts=[]'),app.indexOf('const previewParams='));
const sparkline=app.slice(app.indexOf('function stockSparkline('),app.indexOf('function replaceWidgetOnly('));
const delay=()=>new Promise(resolve=>setTimeout(resolve,45));
test('detailed ticker shows all quote fields, keeps a stable track, supports paging and facts',async()=>{
 const dom=new JSDOM('<body><div id="grid"></div></body>',{pretendToBeVisual:true,runScripts:'outside-only'});
 const {window}=dom,doc=window.document;
 try{
  window.matchMedia=()=>({matches:false,addEventListener(){}});
  Object.defineProperty(window.HTMLElement.prototype,'clientWidth',{get(){return this.classList.contains('ticker-viewport')?450:0}});
  Object.defineProperty(window.HTMLElement.prototype,'scrollWidth',{get(){return this.classList.contains('ticker-group')?this.children.length*218:0}});
  window.eval(layout);
  window.eval(`const $=id=>document.getElementById(id);
   const esc=x=>String(x??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
   let s={bottomStripEnabled:true,bottomStripMode:'stocks',stockTickerStyle:'detailed',stockTickerMovement:'scroll',stockTickerSpeed:'medium'};
   let isProfilePreview=false,profilePreviewReady=false,marketError='',marketData={quotes:[
    {symbol:'ABC',name:'Example & Co',price:103,previous:100,openPrice:101,dayHigh:104,dayLow:99,currency:'USD',state:'CLOSED',chart:[101,102,103]},
    {symbol:'XYZ',price:18,previous:20,currency:'USD',state:'REGULAR',stale:true},
    {symbol:'NONE',error:'Quote unavailable'}
   ]};function browserFourCardActive(){return true} function applySlotAppearance(){}
   `+sparkline+ticker+`window.changeTicker=(values)=>{Object.assign(s,values);renderBrowserBottomStrip()};window.setQuotes=quotes=>{marketData.quotes=quotes;renderBrowserBottomStrip()};window.advanceTicker=()=>{tickerPageLast=0;rotateBrowserBottomStrip()};`);
  window.eval('renderBrowserBottomStrip()');await delay();
  const track=doc.querySelector('.ticker-track');
  assert.equal(track.classList.contains('ticker-moving'),true);
  assert.equal(track.querySelector('.ticker-copy').getAttribute('aria-hidden'),'true');
  const cards=track.querySelectorAll('.ticker-group:not(.ticker-copy) .ticker-card');
  assert.equal(cards.length,3);
  assert.match(cards[0].textContent,/ABC.*Example & Co.*\$103.00.*\+\$3.00.*3.00%.*Open \$101.00.*High \$104.00.*Low \$99.00/s);
  assert.ok(cards[0].querySelector('.stock-sparkline svg'));
  assert.ok(cards[0].querySelector('.stock-up'));
  assert.ok(cards[1].querySelector('.stock-down'));
  assert.match(cards[1].textContent,/Saved quote/);
  assert.match(cards[2].textContent,/Change unavailable/);
  assert.doesNotMatch(cards[2].textContent,/\$0.00/);
  window.eval('renderBrowserBottomStrip()');
  assert.equal(doc.querySelector('.ticker-track'),track,'unchanged data must not restart the animation');
  window.setQuotes([{symbol:"ABC",price:103}]);await delay();
  const short=doc.querySelector('.ticker-track');
  assert.equal(short.classList.contains('ticker-moving'),true,'one symbol still scrolls');
  assert.ok(short.querySelectorAll('.ticker-copy').length>=3,'repeat enough to cover viewport');
  assert.equal(short.style.getPropertyValue('--ticker-distance'),'-218px');
  window.setQuotes([{symbol:"ABC",price:103},{symbol:"XYZ",price:18},{symbol:"NONE"}]);await delay();
  window.changeTicker({stockTickerMovement:'rotate'});await delay();
  assert.equal(doc.querySelector('.ticker-copy'),null);
  assert.equal(doc.querySelectorAll('.ticker-card').length,2);
  window.advanceTicker();await delay();
  assert.match(doc.querySelector('.ticker-group').textContent,/NONE/);
  window.changeTicker({stockTickerStyle:'compact',stockTickerNames:false});await delay();
  assert.equal(doc.querySelector('.ticker-stats'),null);
  assert.equal(doc.querySelector('.stock-sparkline'),null);
  window.changeTicker({bottomStripMode:'facts'});
  assert.match(doc.getElementById('browserBottomStrip').textContent,/DID YOU KNOW/);
  assert.equal(doc.querySelector('#browserBottomStrip a'),null);
  window.changeTicker({bottomStripEnabled:false});
  assert.equal(doc.getElementById('browserBottomStrip'),null);
  assert.equal(doc.body.classList.contains('browser-has-fifth-strip'),false);
  window.changeTicker({bottomStripEnabled:true});assert.ok(doc.getElementById('browserBottomStrip'));
 }finally{window.close()}
});
