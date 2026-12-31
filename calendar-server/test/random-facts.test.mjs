import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {createPublicFacts,factKey,fallbackFacts} from '../random-facts.mjs';

test('shared fact pool accumulates and deduplicates, bounds upstream calls, survives failures',async()=>{
 let clock=1000,calls=0,mode='duplicate';
 const providerFact='The example online trivia has enough characters.';
 const service=createPublicFacts({now:()=>clock,refreshMs:100,batchSize:4,maxOnline:5,fetcher:async(_url,options)=>{
  const i=++calls;assert.equal(options.cache,'no-store');
  if(mode==='fail')throw Error('provider offline');
  return {ok:true,json:async()=>({text:mode==='duplicate'?(i%2?providerFact:providerFact.toUpperCase()):mode==='invalid'?'<script>invalid text that must never be displayed</script>':'A distinct example trivia entry, number '+i+'.'})};
 }});
 assert.ok(fallbackFacts.length>=60);
 const [first,second]=await Promise.all([service.load(),service.load()]);
 assert.equal(calls,4);assert.deepEqual(first,second);
 assert.equal(first.facts.length,fallbackFacts.length+1);
 assert.equal(first.facts.filter(f=>factKey(f.text)===factKey(providerFact)).length,1);
 const same=await service.load();assert.equal(calls,4);assert.deepEqual(same,first);
 mode='new';clock+=100;
 const next=await service.load();assert.equal(next.facts.length,fallbackFacts.length+5);
 assert.ok(next.facts.some(f=>factKey(f.text)===factKey(providerFact)));
 mode='invalid';clock+=100;
 const invalid=await service.load();assert.deepEqual(invalid,next);
 mode='fail';clock+=100;
 const failed=await service.load();assert.deepEqual(failed,next);
 await service.load();assert.equal(calls,16,'failure must not trigger a retry storm');
 mode='new';clock+=100;
 const recovered=await service.load();assert.equal(recovered.facts.length,fallbackFacts.length+5);
 assert.equal(new Set(recovered.facts.map(f=>factKey(f.text))).size,recovered.facts.length);
});

const app=await readFile(new URL('../../app.js',import.meta.url),'utf8');
const client=app.slice(app.indexOf('let bottomFacts=[]'),app.indexOf("let tickerSignature="));
const refresh=app.slice(app.indexOf('async function refreshBottomStripFacts(){'),app.indexOf('function rotateBrowserBottomStrip(){'));
test('client avoids repeats across rotation, render, refresh, browser restart and provider outage',async()=>{
 const url='https://dashboard.test';
 function launch(saved,preview=false){
  const dom=new JSDOM('',{url,runScripts:'outside-only'});
  const w=dom.window;
  if(saved)w.localStorage.setItem('dx-public-facts-v2',saved);
  w.eval('const previewRequested='+preview+'; function renderBrowserBottomStrip(){};'+client+refresh+
   ';window.pick=()=>selectBottomFact().text;window.next=()=>{bottomFactCurrentKey="";return window.pick()};window.refresh=refreshBottomStripFacts;window.size=()=>bottomFacts.length;');
  return {dom,w};
 }
 const original=[...fallbackFacts.slice(0,20),{text:'A sample fresh online fact.',source:'Useless Facts'}];
 let {dom,w}=launch();
 try{
  w.fetch=async()=>({ok:true,json:async()=>({facts:[...original,original[0],{text:original[1].text.toUpperCase(),source:'Useless Facts'},{text:'Unlicensed fact source',source:'FactFacts'}]})});
  await w.refresh();assert.equal(w.size(),original.length);
  const first=w.pick();assert.equal(first,w.pick());
  const shown=[first];for(let i=1;i<original.length;i++)shown.push(w.next());
  assert.equal(new Set(shown).size,original.length);
  assert.equal(w.next(),first,'after all facts, reuse the oldest one');
  const current=w.pick();
  w.fetch=async()=>({ok:true,json:async()=>({facts:[original[1],{text:'A brand new fact that was not shown previously.',source:'Useless Facts'}]})});
  await w.refresh();assert.equal(w.pick(),current);assert.equal(w.size(),original.length+1);
  const newFact=w.next();assert.match(newFact,/brand new/);
  const saved=w.localStorage.getItem('dx-public-facts-v2');dom.window.close();
  ({dom,w}=launch(saved));assert.notEqual(w.pick(),newFact);
  w.fetch=async()=>{throw Error('offline')};await w.refresh();
  assert.equal(w.size(),original.length+1);
  const seen=new Set([w.pick()]);for(let i=1;i<original.length+1;i++)seen.add(w.next());
  assert.equal(seen.size,original.length+1);
  const before=w.localStorage.getItem('dx-public-facts-v2');dom.window.close();
  ({dom,w}=launch(before,true));w.next();assert.equal(w.localStorage.getItem('dx-public-facts-v2'),before);
 }finally{dom.window.close()}
 const offline=launch();try{
  const seen=new Set([offline.w.pick()]);for(let i=0;i<11;i++)seen.add(offline.w.next());
  assert.equal(seen.size,12);assert.equal(offline.w.pick(),offline.w.pick());
 }finally{offline.dom.window.close()}
});
