// Headlines only, from a fixed HTTPS origin. No article scraping or user-supplied URLs.
import { XMLParser } from 'fast-xml-parser';

export const NEWS_CATEGORIES=Object.freeze({
 top:'Top stories',local:'Local news',national:'U.S. news',world:'World',technology:'Technology',sports:'Sports',business:'Business & finance',science:'Science',entertainment:'Entertainment',travel:'Travel & cruises',gaming:'Gaming',custom:'Custom topics'
});
const topics={national:'US news',world:'world news',technology:'technology OR AI OR cybersecurity',sports:'sports news',business:'business OR finance OR markets',science:'science OR research',entertainment:'entertainment OR movies OR television',travel:'travel OR cruise OR airlines',gaming:'video games OR gaming'};
const allowed=Object.keys(NEWS_CATEGORIES);
const parser=new XMLParser({ignoreAttributes:false,parseTagValue:false,trimValues:true});
const MAX_BYTES=768*1024, TTL=5*60000, STALE=60*60000;
const text=(v,max)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';
const objectText=v=>typeof v==='object'&&v?v['#text']:v;
export function validateNewsSetting(key,value){
 if(key==='newsCategories'&&(!Array.isArray(value)||!value.length||value.length>allowed.length||new Set(value).size!==value.length||value.some(v=>!allowed.includes(v))))throw Error('Select at least one valid news category');
 if(['newsLocation','newsKeywords'].includes(key)&&(typeof value!=='string'||value.length>120||/[\u0000-\u001f\u007f]/.test(value)))throw Error('Invalid news location or keywords');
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
 if(!allowed.includes(category))return null;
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
export function createNewsService({fetcher=fetch,now=Date.now}={}){
 const tenants=new WeakMap();let active=0;
 function cacheFor(tenant){let cache=tenants.get(tenant);if(!cache){cache=new Map();tenants.set(tenant,cache)}return cache}
 async function load(cache,url,category){
  const time=now();let entry=cache.get(url);
  if(entry?.pending)return entry.pending;
  if(entry&&time-entry.checkedAt<TTL)return entry;
  if(active>=8)return entry&&time-entry.fetchedAt<=STALE?{...entry,failed:true}:{items:[],failed:true};
  if(cache.size>=64&&!entry){const evict=[...cache].find(([,v])=>!v.pending);if(!evict)return {items:[],failed:true};cache.delete(evict[0])}
  entry=entry||{items:[],fetchedAt:0};cache.set(url,entry);active++;
  entry.pending=Promise.resolve().then(async()=>{
   try{
    const response=await fetcher(url,{headers:{Accept:'application/rss+xml, application/xml, text/xml','User-Agent':'DigitaloxideHome/4.4'},redirect:'error',signal:AbortSignal.timeout(8000)});
    entry.items=parseHeadlines(await readBounded(response),category,now());entry.fetchedAt=now();entry.failed=false;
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
  for(let i=0;i<categories.length;i+=4){
   const batch=categories.slice(i,i+4);
   const results=await Promise.all(batch.map(async c=>{const url=newsFeedURL(c,settings);return url?await load(cache,url,c):{items:[],failed:true}}));
   results.forEach((entry,j)=>{
    const category=batch[j];if(entry.failed){unavailableCategories.push(category);if(entry.items.length)stale=true}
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
