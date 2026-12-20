// Headlines only. Google feeds use a fixed origin; custom feeds use pinned, public HTTPS connections.
import { XMLParser } from 'fast-xml-parser';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { isIP } from 'node:net';

export const NEWS_CATEGORIES=Object.freeze({
 top:'Top stories',local:'Local news',national:'U.S. news',world:'World',technology:'Technology',sports:'Sports',business:'Business & finance',science:'Science',entertainment:'Entertainment',travel:'Travel & cruises',gaming:'Gaming',custom:'Custom topics',rss:'Custom RSS feeds'
});
const topics={national:'US news',world:'world news',technology:'technology OR AI OR cybersecurity',sports:'sports news',business:'business OR finance OR markets',science:'science OR research',entertainment:'entertainment OR movies OR television',travel:'travel OR cruise OR airlines',gaming:'video games OR gaming'};
const allowed=Object.keys(NEWS_CATEGORIES);
const parser=new XMLParser({ignoreAttributes:false,parseTagValue:false,trimValues:true});
const MAX_BYTES=768*1024, TTL=5*60000, STALE=60*60000;
const text=(v,max)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';
const objectText=v=>typeof v==='object'&&v?v['#text']:v;
// Public HTTPS domain names only, including links inside custom feeds. The DNS
// answer is independently validated and pinned for every upstream connection.
export function publicFeedURL(raw){
 if(typeof raw!=='string'||raw.length>2048||/[\s\u0000-\u001f\u007f]/.test(raw))throw Error('Invalid RSS feed URL');
 const u=new URL(raw);
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||isIP(u.hostname)||
  !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(u.hostname)||!/[a-z]/i.test(u.hostname.split('.').pop())||
  /\.(?:local|localhost|internal|lan|home|test|invalid|example|onion)$/i.test(u.hostname))throw Error('RSS feeds must use public HTTPS URLs');
 return u.href;
}
export function publicIPv4(address){
 if(isIP(address)!==4)return false;
 const [a,b,c]=address.split('.').map(Number);
 return !(a===0||a===10||a===127||a>=224||a===100&&b>=64&&b<=127||
 a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===88&&c===99)||
 a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);
}
export async function resolvePublicFeed(url,resolver=lookup){
 const hostname=new URL(publicFeedURL(url)).hostname;
 const answers=await resolver(hostname,{all:true,family:4});
 if(!answers.length||answers.some(a=>a.family!==4||!publicIPv4(a.address)))throw Error('RSS host is not public');
 return answers[0].address;
}
async function fetchPublicFeed(raw){
 const signal=AbortSignal.timeout(8000);
 // Only IPv4 is supported here; pin the checked IP instead of performing a
 // second DNS lookup. Revalidate even same-host redirects. Never send cookies,
 // authorization headers, or any other tenant secrets.
 let url=publicFeedURL(raw);
 for(let redirects=0;redirects<=2;redirects++){
  const address=await Promise.race([resolvePublicFeed(url),new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('RSS timeout')),{once:true}))]);
  signal.throwIfAborted();
  const result=await new Promise((resolve,reject)=>{
   const req=request(url,{family:4,agent:false,signal,headers:{Accept:'application/rss+xml, application/atom+xml, application/xml, text/xml','Accept-Encoding':'identity','User-Agent':'DigitaloxideHome/4.8.1'},
    lookup:(_hostname,options,callback)=>options.all?callback(null,[{address,family:4}]):callback(null,address,4)
   },res=>{
    res.on('error',reject);
    const status=res.statusCode||0;
    if([301,302,303,307,308].includes(status)&&res.headers.location){resolve({redirect:res.headers.location});res.destroy();return}
    if(status!==200||Number(res.headers['content-length'])>MAX_BYTES||res.headers['content-encoding']&&res.headers['content-encoding']!=='identity'){reject(Error('RSS feed unavailable'));res.destroy();return}
    const chunks=[];let size=0;
    res.on('data',chunk=>{size+=chunk.length;if(size>MAX_BYTES){reject(Error('RSS feed too large'));res.destroy();return}chunks.push(chunk)});
    res.on('end',()=>resolve({xml:Buffer.concat(chunks).toString('utf8')}));
   });req.on('error',reject);req.end();
  });
  if(!result.redirect)return result.xml;
  url=publicFeedURL(new URL(result.redirect,url).href);
 }
 throw Error('Too many RSS redirects');
}
export function validateNewsSetting(key,value){
 if(key==='newsCategories'&&(!Array.isArray(value)||!value.length||value.length>allowed.length||new Set(value).size!==value.length||value.some(v=>!allowed.includes(v))))throw Error('Select at least one valid news category');
 if(['newsLocation','newsKeywords'].includes(key)&&(typeof value!=='string'||value.length>120||/[\u0000-\u001f\u007f]/.test(value)))throw Error('Invalid news location or keywords');
 if(key==='newsRSSFeeds'){
  if(!Array.isArray(value)||value.length>5||new Set(value).size!==value.length)throw Error('Enter up to five distinct RSS feed URLs');
  for(const url of value)try{publicFeedURL(url)}catch{throw Error('Invalid RSS URL: use a public HTTPS feed without credentials')}
 }
 if(key==='newsStyle'&&!['headline','list','ticker'].includes(value))throw Error('Invalid news display style');
 if(key==='newsCategoryOrder'&&!['mixed','category'].includes(value))throw Error('Invalid news category order');
 if(key==='newsRotateSeconds'&&![10,15,30,60].includes(value))throw Error('Invalid news rotation interval');
 if(key==='newsRefreshMinutes'&&![5,15,30,60].includes(value))throw Error('Invalid news refresh interval');
 if(key==='newsMaxAgeHours'&&![6,12,24,48].includes(value))throw Error('Invalid news story age');
 if(['newsShowSource','newsShowTime'].includes(key)&&typeof value!=='boolean')throw Error('Invalid news label option');
 if(key==='bottomStripWidgets'&&(!Array.isArray(value)||!value.length||value.length>3||new Set(value).size!==value.length||value.some(v=>!['stocks','facts','news'].includes(v))))throw Error('Invalid bottom card content');
}
export function newsEnabled(settings={}){
 return settings.tvBrowserSlots?.some(slot=>slot.widgets?.includes('News'))||settings.bottomStripEnabled!==false&&settings.bottomStripWidgets?.includes('news');
}
export function newsFeedURL(category,settings={}){
 if(!allowed.includes(category)||category==='rss')return null;
 const url=new URL('https://news.google.com/rss');
 if(category!=='top'){
  let q=topics[category];
  if(category==='local'){
   const override=text(settings.newsLocation,120),weatherZip=text(settings.zip,120),place=text(settings.place?.name,120);
   if(override)q=override+' local news';
   else if(/^\d{5}$/.test(weatherZip)){
    // Search the configured weather ZIP plus its already-selected city/state.
    // An OR lets local publishers omit postal codes from their headlines.
    const city=place.replace(/"/g,'').trim();
    q=city&&city!==weatherZip?'"'+weatherZip+'" OR "'+city+'"':weatherZip+' local news';
   }else if(place||weatherZip)q=(place||weatherZip)+' local news';
   else return null;
  }
  if(category==='custom'){q=text(settings.newsKeywords,120);if(!q)return null}
  url.pathname='/rss/search';url.searchParams.set('q',q);
 }
 for(const [k,v] of Object.entries({hl:'en-US',gl:'US',ceid:'US:en'}))url.searchParams.set(k,v);
 return url.href;
}
export function parseCustomHeadlines(xml,feedURL,now=Date.now()){
 if(typeof xml!=='string'||Buffer.byteLength(xml)>MAX_BYTES||/<!\s*(DOCTYPE|ENTITY)/i.test(xml))throw Error('Invalid RSS feed');
 const doc=parser.parse(xml),channel=doc?.rss?.channel,atom=doc?.feed;
 const items=channel?.item||atom?.entry;
 if(!items)return [];
 const defaultSource=text(objectText(channel?.title||atom?.title),100)||new URL(feedURL).hostname;
 return (Array.isArray(items)?items:[items]).slice(0,60).flatMap(item=>{
  if(!item||typeof item!=='object')return [];
  const title=text(objectText(item.title),300);
  const source=text(objectText(item.source?.title||item.source),100)||defaultSource;
  const links=Array.isArray(item.link)?item.link:[item.link];
  const raw=channel?objectText(item.link):links.find(l=>l&&typeof l==='object'&&(!l['@_rel']||l['@_rel']==='alternate'))?.['@_href'];
  let url;try{if(typeof raw!=='string'||!raw)return [];url=publicFeedURL(new URL(raw,feedURL).href)}catch{return []}
  const publishedAt=Date.parse(objectText(item.pubDate||item.published||item.updated||item['dc:date']));
  if(!title||!Number.isFinite(publishedAt)||publishedAt>now+5*60000)return [];
  return [{title,source,url,publishedAt,category:'rss'}];
 });
}
function safeLink(raw){
 try{const u=new URL(raw);return u.origin==='https://news.google.com'&&!u.username&&!u.password&&/^\/(rss\/)?articles\//.test(u.pathname)?u.href:''}catch{return ''}
}
export function parseHeadlines(xml,category,now=Date.now()){
 if(typeof xml!=='string'||Buffer.byteLength(xml)>MAX_BYTES||/<!\s*(DOCTYPE|ENTITY)/i.test(xml))throw Error('Invalid news feed');
 const items=parser.parse(xml)?.rss?.channel?.item;
 if(!items)return [];
 return (Array.isArray(items)?items:[items]).slice(0,60).flatMap(item=>{
  if(!item||typeof item!=='object')return [];
  const source=text(objectText(item.source),100), rawTitle=text(objectText(item.title),300);
  const title=source&&rawTitle.endsWith(' - '+source)?rawTitle.slice(0,-source.length-3):rawTitle;
  const url=safeLink(objectText(item.link)),publishedAt=Date.parse(objectText(item.pubDate));
  if(!title||!url||!source||!Number.isFinite(publishedAt)||publishedAt>now+5*60000)return [];
  return [{title,source,url,publishedAt,category}];
 });
}
async function readBounded(response){
 if(!response.ok)throw Error('News feed unavailable');
 if(Number(response.headers.get('content-length'))>MAX_BYTES)throw Error('News feed too large');
 const reader=response.body?.getReader();if(!reader)throw Error('Empty news response');
 const chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BYTES)throw Error('News feed too large');chunks.push(Buffer.from(value))}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 return Buffer.concat(chunks).toString('utf8');
}
// Cache results privately by tenant (locations and keywords can be personal).
// Limit memory, concurrent upstream requests and retries; never fetch a link from a feed.
export function createNewsService({fetcher=fetch,customFetcher=fetchPublicFeed,now=Date.now}={}){
 const tenants=new WeakMap();let active=0;
 function cacheFor(tenant){let cache=tenants.get(tenant);if(!cache){cache=new Map();tenants.set(tenant,cache)}return cache}
 async function load(cache,url,category){
  const time=now(),key=category+":"+url;let entry=cache.get(key);
  if(entry?.pending)return entry.pending;
  if(entry&&time-entry.checkedAt<TTL)return entry;
  if(active>=8)return entry&&time-entry.fetchedAt<=STALE?{...entry,failed:true}:{items:[],failed:true};
  if(cache.size>=64&&!entry){const evict=[...cache].find(([,v])=>!v.pending);if(!evict)return {items:[],failed:true};cache.delete(evict[0])}
  entry=entry||{items:[],fetchedAt:0};cache.set(key,entry);active++;
  entry.pending=Promise.resolve().then(async()=>{
   try{
    if(category==='rss')entry.items=parseCustomHeadlines(await customFetcher(url),url,now());
    else {
     const response=await fetcher(url,{headers:{Accept:'application/rss+xml, application/xml, text/xml','User-Agent':'DigitaloxideHome/4.4'},redirect:'error',signal:AbortSignal.timeout(8000)});
     entry.items=parseHeadlines(await readBounded(response),category,now());
    }
    entry.fetchedAt=now();entry.failed=false;
   }catch{entry.failed=true;if(now()-entry.fetchedAt>STALE)entry.items=[]}
   finally{entry.checkedAt=now();entry.pending=null;active--}
   return entry;
  });
  return entry.pending;
 }
 return async function getNews(tenant,settings={}){
  if(!newsEnabled(settings))return {articles:[],unavailableCategories:[],stale:false};
  const categories=Array.isArray(settings.newsCategories)&&settings.newsCategories.length?settings.newsCategories.filter(c=>allowed.includes(c)):['top'];
  const cache=cacheFor(tenant),groups=[],unavailableCategories=[];
  let stale=false,updatedAt=0;
  // Small batches ensure one dashboard never overwhelms the upstream.
  const feeds=categories.flatMap(category=>{
   if(category!=='rss')return [{category,url:newsFeedURL(category,settings)}];
   const urls=[...new Set(Array.isArray(settings.newsRSSFeeds)?settings.newsRSSFeeds.slice(0,5):[])].flatMap(raw=>{try{return [publicFeedURL(raw)]}catch{return []}});
   return urls.length?urls.map(url=>({category,url})):[{category,url:null}];
  });
  for(let i=0;i<feeds.length;i+=4){
   const batch=feeds.slice(i,i+4);
   const results=await Promise.all(batch.map(async ({category,url})=>url?await load(cache,url,category):{items:[],failed:true}));
   results.forEach((entry,j)=>{
    const {category}=batch[j];if(entry.failed){if(!unavailableCategories.includes(category))unavailableCategories.push(category);if(entry.items.length)stale=true}
    updatedAt=Math.max(updatedAt,entry.fetchedAt||0);
    const cutoff=now()-([6,12,24,48].includes(settings.newsMaxAgeHours)?settings.newsMaxAgeHours:24)*3600000;
    groups.push(entry.items.filter(a=>a.publishedAt>=cutoff).map(a=>({...a,category})).sort((a,b)=>b.publishedAt-a.publishedAt).slice(0,10));
   });
  }
  const articles=[],seen=new Set();
  const add=a=>{const key=a.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();if(!seen.has(key)){seen.add(key);articles.push(a)}};
  if(settings.newsCategoryOrder==='category')groups.forEach(g=>g.forEach(add));
  else for(let i=0;i<10;i++)groups.forEach(g=>{if(g[i])add(g[i])});
  return {articles:articles.slice(0,60),updatedAt,unavailableCategories,stale};
 };
}
