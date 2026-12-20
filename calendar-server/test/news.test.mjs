import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNewsService,parseHeadlines,validateNewsSetting,newsFeedURL,newsEnabled,parseCustomHeadlines,publicFeedURL,publicIPv4,resolvePublicFeed} from '../news.mjs';
import layout from '../../dashboard-layout.js';
const now=Date.parse('2026-12-18T12:00:00Z');
const item=(title,id='1',date=now-60000,source='Example News',link='https://news.google.com/rss/articles/'+id)=>'<item><title>'+title+' - '+source+'</title><link>'+link+'</link><pubDate>'+new Date(date).toUTCString()+'</pubDate><source url="https://example.com">'+source+'</source><description>Do not expose full article or HTML</description></item>';
const feed=(...items)=>'<rss version="2.0"><channel>'+items.join('')+'</channel></rss>';
test('news layout extends browser slots while preserving native wire format and legacy fifth card',()=>{
 const original=layout.positions.map((_,id)=>({id,widgets:[['Clock','Weather','Calendar','Photos'][id]],seconds:30}));
 const config={tvSlots:original,tvBrowserSlots:original.map((s,i)=>i===1?{...s,widgets:['News']}:s),bottomStripMode:'both',bottomStripWidgets:['stocks','news','facts']};
 assert.deepEqual(layout.slots(config),original);
 assert.equal(layout.choose(config,[0,0,0,0])[1],'News');
 assert.deepEqual(layout.bottomWidgets(config),['stocks','news','facts']);
 assert.deepEqual(layout.bottomWidgets({bottomStripMode:'both'}),['stocks','facts']);
 assert.equal(layout.bottomMode(config),'both');
 assert.equal(newsEnabled(config),true);assert.equal(!!newsEnabled({bottomStripEnabled:false,bottomStripWidgets:['news']}),false);
});
test('Google News settings validate values and retain a fixed Google upstream',()=>{
 for(const [k,v] of Object.entries({newsCategories:['local','custom'],newsLocation:'Lacey, WA',newsKeywords:'Plex OR cruises',newsStyle:'headline',newsRotateSeconds:15,newsRefreshMinutes:5,newsMaxAgeHours:24,newsShowSource:true,newsShowTime:false,newsCategoryOrder:'mixed',bottomStripWidgets:['news','stocks']}))assert.doesNotThrow(()=>validateNewsSetting(k,v));
 for(const [k,v] of [['newsCategories',[]],['newsCategories',['local','local']],['newsCategories',['unsupported']],['newsLocation','x'.repeat(121)],['newsKeywords','x\n'],['newsRotateSeconds',0],['newsRefreshMinutes',1],['newsMaxAgeHours',999],['newsShowSource','yes'],['newsStyle','unknown'],['bottomStripWidgets',['facts','facts']]])assert.throws(()=>validateNewsSetting(k,v));
 let url=new URL(newsFeedURL('local',{newsLocation:'https://127.0.0.1/?test=yes'}));assert.equal(url.origin,'https://news.google.com');assert.match(url.searchParams.get('q'),/127.0.0.1/);
 url=new URL(newsFeedURL('custom',{newsKeywords:'Travel & Cruises'}));assert.equal(url.searchParams.get('q'),'Travel & Cruises');
 assert.equal(newsFeedURL('custom',{}),null);
});
test('local news follows weather ZIP and locality; explicit overrides and city-only profiles still work',async()=>{
 const query=settings=>new URL(newsFeedURL('local',settings)).searchParams.get('q');
 const weather={zip:'98503',place:{name:'Lacey, Washington'}};
 assert.equal(query(weather),'"98503" OR "Lacey, Washington"');
 assert.equal(query({...weather,newsLocation:'  '}),query(weather));
 assert.equal(query({...weather,newsLocation:'Seattle, WA'}),'Seattle, WA local news');
 assert.equal(query({zip:'98501'}),'98501 local news');
 assert.equal(query({zip:'Portland',place:{name:'Portland, Oregon'}}),'Portland, Oregon local news');
 assert.equal(query({place:{name:'Olympia, Washington'}}),'Olympia, Washington local news');
 assert.equal(newsFeedURL('local',{}),null);
 const calls=[];
 const service=createNewsService({now:()=>now,fetcher:async url=>{
  calls.push(new URL(url).searchParams.get('q'));return new Response(feed(item('Local headline')));
 }});
 const tenant={},settings={...weather,bottomStripWidgets:['news'],newsCategories:['local']};
 const first=await service(tenant,settings);
 assert.deepEqual(first.articles.map(a=>a.category),['local']);
 assert.deepEqual(calls,[query(weather)]);
 const changed={...settings,zip:'97201',place:{name:'Portland, Oregon'}};
 await service(tenant,changed);assert.deepEqual(calls,[query(weather),query(changed)]);
});
test('headline parsing is bounded and drops unsafe, malformed and future entries',()=>{
 const articles=parseHeadlines(feed(item('News &amp; updates'),item('Unsafe','2',now-1000,'News','javascript:alert(1)'),item('Future','3',now+3600000),item('Bad host','4',now-1000,'News','https://news.google.com.evil.test/rss/articles/4')),'top',now);
 assert.equal(articles.length,1);assert.deepEqual(articles[0],{title:'News & updates',source:'Example News',url:'https://news.google.com/rss/articles/1',publishedAt:now-60000,category:'top'});
 assert.throws(()=>parseHeadlines('<!DOCTYPE rss [<!ENTITY x "x">]><rss/>','top',now));
 assert.throws(()=>parseHeadlines('x'.repeat(800000),'top',now));
});
test('tenant-scoped feed cache, mixed categories, deduplication, freshness and stale recovery',async()=>{
 let time=now,calls=0,fail=false;
 const service=createNewsService({now:()=>time,fetcher:async(url,options)=>{
  calls++;assert.equal(new URL(url).origin,'https://news.google.com');assert.equal(options.redirect,'error');
  if(fail)throw Error('upstream unavailable');
  const keyword=new URL(url).searchParams.get('q');
  return new Response(feed(item('Shared headline','1'),item(keyword?'Second topic':'Top topic','2'),item('Old','3',time-50*3600000)));
 }});
 const a={},b={},settings={bottomStripWidgets:['news'],newsCategories:['top','technology'],newsMaxAgeHours:24};
 const first=await service(a,settings);assert.deepEqual(first.articles.map(x=>x.title),['Shared headline','Top topic','Second topic']);assert.equal(calls,2);
 await service(a,settings);assert.equal(calls,2);
 await service(b,settings);assert.equal(calls,4);
 time+=6*60000;fail=true;const stale=await service(a,settings);
 assert.equal(stale.stale,true);assert.deepEqual(stale.unavailableCategories,['top','technology']);assert.equal(stale.articles.length,3);
 time+=61*60000;const expired=await service(a,settings);assert.equal(expired.articles.length,0);
 const disabled=await service(a,{bottomStripWidgets:['news'],bottomStripEnabled:false});assert.deepEqual(disabled.articles,[]);
});

test('custom feeds accept public HTTPS RSS/Atom, refuse local addresses and unsafe DNS results',async()=>{
 const url='https://news.example.com/rss.xml';
 assert.equal(publicFeedURL(url),url);
 for(const bad of ['http://news.example.com/rss','https://localhost/rss','https://test.local/rss','https://127.0.0.1/rss','https://0177.0.0.1/rss','https://[::1]/rss','https://a:b@news.example.com/rss','https://news.example.com:8080/rss'])assert.throws(()=>publicFeedURL(bad));
 for(const bad of ['127.0.0.1','10.0.0.1','172.16.0.2','192.168.1.1','169.254.169.254','100.64.0.1','224.1.1.1','::ffff:127.0.0.1','192.0.2.1','198.18.0.1','0.0.0.0'])assert.equal(publicIPv4(bad),false);
 assert.equal(await resolvePublicFeed(url,async()=>[{address:'93.184.215.14',family:4}]),'93.184.215.14');
 await assert.rejects(resolvePublicFeed(url,async()=>[{address:'93.184.215.14',family:4},{address:'127.0.0.1',family:4}]));
 assert.throws(()=>validateNewsSetting('newsRSSFeeds',[url,url]));
 assert.throws(()=>validateNewsSetting('newsRSSFeeds',Array.from({length:6},(_,i)=>url+'?'+i)));
 assert.doesNotThrow(()=>validateNewsSetting('newsRSSFeeds',[url]));
 const date=new Date(now-60000).toISOString();
 const rss='<rss><channel><title>Custom publisher</title><item><title>RSS headline</title><link>https://news.example.com/article</link><pubDate>'+date+'</pubDate></item><item><title>Unsafe</title><link>javascript:alert(1)</link><pubDate>'+date+'</pubDate></item></channel></rss>';
 assert.deepEqual(parseCustomHeadlines(rss,url,now),[{title:'RSS headline',source:'Custom publisher',url:'https://news.example.com/article',publishedAt:now-60000,category:'rss'}]);
 const atom='<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom publisher</title><entry><title>Atom headline</title><link rel="alternate" href="https://news.example.com/article2"/><updated>'+date+'</updated></entry></feed>';
 assert.equal(parseCustomHeadlines(atom,url,now)[0].title,'Atom headline');
 assert.throws(()=>parseCustomHeadlines('<!DOCTYPE rss><rss/>',url,now));
 let requests=0;
 const service=createNewsService({now:()=>now,customFetcher:async requested=>{assert.equal(requested,url);requests++;return rss}});
 const settings={bottomStripWidgets:['news'],newsCategories:['rss'],newsRSSFeeds:[url]};
 const tenant={};
 assert.equal((await service(tenant,settings)).articles[0].title,'RSS headline');
 await service(tenant,settings);assert.equal(requests,1);
 await service({},settings);assert.equal(requests,2);
 assert.deepEqual((await service(tenant,{...settings,newsRSSFeeds:['https://127.0.0.1/']})).unavailableCategories,['rss']);
});
