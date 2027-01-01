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
const MAX_BYTES=768*1024, LOGO_BYTES=64*1024, TTL=5*60000, STALE=60*60000, LOGO_TTL=6*3600000, LOGO_RETRY=30*60000;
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
async function fetchPublicAsset(raw,{signal=AbortSignal.timeout(8000),maxBytes=MAX_BYTES,accept='application/rss+xml, application/atom+xml, application/xml, text/xml'}={}){
 // The checked DNS answer is used by both feed and logo connections.
 // Only IPv4 is supported here; pin the checked IP instead of performing a
 // second DNS lookup. Revalidate even same-host redirects. Never send cookies,
 // authorization headers, or any other tenant secrets.
 let url=publicFeedURL(raw);
 for(let redirects=0;redirects<=2;redirects++){
  const address=await Promise.race([resolvePublicFeed(url),new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('RSS timeout')),{once:true}))]);
  signal.throwIfAborted();
  const result=await new Promise((resolve,reject)=>{
   const req=request(url,{family:4,agent:false,signal,headers:{Accept:accept,'Accept-Encoding':'identity','User-Agent':'DigitaloxideHome/4.8.2'},
    lookup:(_hostname,options,callback)=>options.all?callback(null,[{address,family:4}]):callback(null,address,4)
   },res=>{
    res.on('error',reject);
    const status=res.statusCode||0;
    if([301,302,303,307,308].includes(status)&&res.headers.location){resolve({redirect:res.headers.location});res.destroy();return}
    if(status!==200||Number(res.headers['content-length'])>maxBytes||res.headers['content-encoding']&&res.headers['content-encoding']!=='identity'){reject(Error('RSS feed unavailable'));res.destroy();return}
    const chunks=[];let size=0;
    res.on('data',chunk=>{size+=chunk.length;if(size>maxBytes){reject(Error('Feed or logo too large'));res.destroy();return}chunks.push(chunk)});
    res.on('end',()=>resolve({bytes:Buffer.concat(chunks),contentType:String(res.headers['content-type']||'').split(';')[0].trim().toLowerCase()}));
   });req.on('error',reject);req.end();
  });
  if(!result.redirect)return result;
  url=publicFeedURL(new URL(result.redirect,url).href);
 }
 throw Error('Too many RSS redirects');
}
async function fetchPublicFeed(raw){
 return (await fetchPublicAsset(raw)).bytes.toString('utf8');
}
export async function fetchPublicLogo(raw,signal){
 return fetchPublicAsset(raw,{signal,maxBytes:LOGO_BYTES,accept:'image/png,image/jpeg,image/webp,image/x-icon,image/vnd.microsoft.icon'});
}
// Accept bounded raster images, never HTML, SVG, or arbitrary external image
// URLs in the browser. Check magic bytes, declared geometry, and MIME type.
function logoGeometry(bytes){
 if(bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.toString('ascii',12,16)==='IHDR')
  return ['png',bytes.readUInt32BE(16),bytes.readUInt32BE(20)];
 if(bytes.length>=4&&bytes[0]===255&&bytes[1]===216){
  let pos=2;
  while(pos+4<=bytes.length){
   if(bytes[pos++]!==255)return null;
   while(bytes[pos]===255)pos++;
   const marker=bytes[pos++];if(marker===0xda||marker===0xd9||pos+2>bytes.length)return null;
   if(marker===0x01||marker>=0xd0&&marker<=0xd7)continue;
   const len=bytes.readUInt16BE(pos);if(len<2||pos+len>bytes.length)return null;
   if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&len>=8)
    return ['jpeg',bytes.readUInt16BE(pos+5),bytes.readUInt16BE(pos+3)];
   pos+=len;
  }
 }
 if(bytes.length>=30&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'){
  const type=bytes.toString('ascii',12,16);
  if(type==='VP8X'&&!(bytes[20]&2))return ['webp',1+bytes.readUIntLE(24,3),1+bytes.readUIntLE(27,3)];
  if(type==='VP8L'&&bytes[20]===0x2f){const bits=bytes.readUInt32LE(21);return ['webp',1+(bits&0x3fff),1+((bits>>>14)&0x3fff)]}
  if(type==='VP8 '&&bytes.subarray(23,26).equals(Buffer.from([0x9d,0x01,0x2a])))return ['webp',bytes.readUInt16LE(26)&0x3fff,bytes.readUInt16LE(28)&0x3fff];
 }
 if(bytes.length>=22&&bytes.readUInt16LE(0)===0&&bytes.readUInt16LE(2)===1){
  const count=bytes.readUInt16LE(4);if(count<1||count>16||6+16*count>bytes.length)return null;
  for(let i=0;i<count;i++){
   const pos=6+i*16,len=bytes.readUInt32LE(pos+8),offset=bytes.readUInt32LE(pos+12);
   if(!len||offset<6+16*count||offset+len>bytes.length)return null;
   const width=bytes[pos]||256,height=bytes[pos+1]||256;
   const embedded=bytes.subarray(offset,offset+len);
   if(embedded.length>=24&&embedded.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))){
    const g=logoGeometry(embedded);if(!g||g[0]!=='png'||g[1]!==width||g[2]!==height)return null;
   }else{
    // Standard ICO DIBs include both XOR and AND masks in the height.
    if(embedded.length<40||embedded.readUInt32LE(0)<40||embedded.readUInt32LE(0)>embedded.length||
     embedded.readInt32LE(4)!==width||Math.abs(embedded.readInt32LE(8))!==height*2)return null;
   }
  }
  return ['x-icon',256,256];
 }
 return null;
}
export function safePublisherLogo(asset){
 const bytes=asset?.bytes;
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>LOGO_BYTES)return '';
 const geometry=logoGeometry(bytes);if(!geometry)return '';
 const [type,width,height]=geometry;
 if(!width||!height||width>2048||height>2048||width*height>2*1024*1024)return '';
 const mime='image/'+type;
 if(asset.contentType!==mime&&!(type==='x-icon'&&['image/vnd.microsoft.icon','image/ico','image/icon'].includes(asset.contentType))&&asset.contentType!=='application/octet-stream')return '';
 return 'data:'+mime+';base64,'+bytes.toString('base64');
}
function publicCandidate(raw,base){
 try{if(typeof raw!=='string'||!raw.trim())return '';return publicFeedURL(new URL(raw.trim(),base).href)}catch{return ''}
}
function faviconCandidate(raw,base){
 const url=publicCandidate(raw,base);return url?new URL('/favicon.ico',url).href:'';
}
const uniqueCandidates=values=>[...new Set(values.filter(Boolean))].slice(0,4);
function cleanPublisher(value){
 return text(value,100).replace(/\s*(?:[-–—|:]\s*)?\b(?:RSS(?:\s+Feed)?|Atom\s+Feed)\b.*$/i,'').replace(/\s*[-–—|:]\s*$/,'').trim();
}
function atomAlternate(links){
 return (Array.isArray(links)?links:[links]).find(l=>l&&typeof l==='object'&&(!l['@_rel']||l['@_rel']==='alternate'))?.['@_href'];
}
function rssLabels(channel,atom,feedURL){
 const rawTitle=text(objectText(channel?.title||atom?.title),100);
 const host=new URL(feedURL).hostname.toLowerCase();
 const homepage=channel?objectText(channel.link):atomAlternate(atom?.link);
 let homeHost='';try{homeHost=new URL(homepage,feedURL).hostname.toLowerCase()}catch{}
 const king=[host,homeHost].some(h=>h==='king5.com'||h.endsWith('.king5.com'));
 const section=rawTitle.match(/\b(?:RSS(?:\s+Feed)?|Atom\s+Feed)\s*[:|–—-]\s*(.+)$/i)?.[1]?.trim()||'';
 const autoCategory=king?'Local News':/local/i.test(section)?'Local News':/weather/i.test(section)?'Weather':/sports/i.test(section)?'Sports':'News';
 return {source:king?'KING 5':cleanPublisher(rawTitle)||host,categoryLabel:autoCategory,
  logoCandidates:uniqueCandidates([publicCandidate(objectText(channel?.image?.url||atom?.logo),feedURL),publicCandidate(objectText(atom?.icon),feedURL),faviconCandidate(homepage,feedURL)||faviconCandidate(feedURL)])};
}
export function validateNewsSetting(key,value){
 if(key==='newsCategories'&&(!Array.isArray(value)||!value.length||value.length>allowed.length||new Set(value).size!==value.length||value.some(v=>!allowed.includes(v))))throw Error('Select at least one valid news category');
 if(['newsLocation','newsKeywords'].includes(key)&&(typeof value!=='string'||value.length>120||/[\u0000-\u001f\u007f]/.test(value)))throw Error('Invalid news location or keywords');
 if(key==='newsRSSFeeds'){
  if(!Array.isArray(value)||value.length>5||new Set(value).size!==value.length)throw Error('Enter up to five distinct RSS feed URLs');
  for(const url of value)try{publicFeedURL(url)}catch{throw Error('Invalid RSS URL: use a public HTTPS feed without credentials')}
 }
 if(key==='newsRSSBranding'){
  if(!Array.isArray(value)||value.length>5)throw Error('Invalid RSS branding settings');
  const seen=new Set();
  for(const entry of value){
   if(!entry||typeof entry!=='object'||Array.isArray(entry)||Object.keys(entry).some(k=>!['url','name','categoryLabel','logoURL','showLogo'].includes(k)))throw Error('Invalid RSS branding settings');
   let url;try{url=publicFeedURL(entry.url)}catch{throw Error('Invalid RSS branding feed URL')}
   if(seen.has(url))throw Error('Duplicate RSS branding feed');seen.add(url);
   for(const [field,max] of [['name',100],['categoryLabel',40]])if(entry[field]!==undefined&&(typeof entry[field]!=='string'||entry[field].length>max||/[\u0000-\u001f\u007f]/.test(entry[field])))throw Error('Invalid publisher name or category');
   if(entry.logoURL!==undefined&&entry.logoURL!=='')try{publicFeedURL(entry.logoURL)}catch{throw Error('Logo URL must be a public HTTPS image without credentials')}
   if(entry.showLogo!==undefined&&typeof entry.showLogo!=='boolean')throw Error('Invalid publisher logo preference');
  }
 }
 if(key==='newsStyle'&&!['headline','list','ticker'].includes(value))throw Error('Invalid news display style');
 if(key==='newsCategoryOrder'&&!['mixed','category'].includes(value))throw Error('Invalid news category order');
 if(key==='newsRotateSeconds'&&![10,15,30,60].includes(value))throw Error('Invalid news rotation interval');
 if(key==='newsRefreshMinutes'&&![5,15,30,60].includes(value))throw Error('Invalid news refresh interval');
 if(key==='newsMaxAgeHours'&&![6,12,24,48].includes(value))throw Error('Invalid news story age');
 if(['newsShowSource','newsShowLogo','newsShowTime'].includes(key)&&typeof value!=='boolean')throw Error('Invalid news label option');
 if(key==='bottomStripWidgets'&&(!Array.isArray(value)||!value.length||value.length>3||new Set(value).size!==value.length||value.some(v=>!['stocks','facts','news'].includes(v))))throw Error('Invalid bottom card content');
}
export function newsEnabled(settings={}){
 const hasNews=slots=>Array.isArray(slots)&&slots.some(slot=>Array.isArray(slot?.widgets)&&slot.widgets.includes('News'));
 const saved=settings.browserLayoutSlots||{};
 // A display may switch layouts on its own daily schedule. Do not limit
 // eligibility to the profile's default mode or the old four-card array.
 if(hasNews(settings.tvBrowserSlots)||Object.values(saved).some(hasNews)||settings.bottomStripEnabled!==false&&settings.bottomStripWidgets?.includes('news'))return true;
 // The shared dashboard layout rules also seed extra unsaved Information
 // Grid / Pro cards with unused widgets. Account for News in those defaults,
 // including a scheduled layout that hasn't been individually customized.
 const classic=Array.isArray(settings.tvBrowserSlots)&&settings.tvBrowserSlots.length===4?settings.tvBrowserSlots:
  Array.isArray(settings.tvSlots)&&settings.tvSlots.length===4?settings.tvSlots:null;
 const legacyNames=['Clock','Weather','Calendar','Now Playing','MyVoyageBoard','Home Energy','Photos','Birthdays & Holidays','Stocks','Sports'];
 const legacyOrder=Array.isArray(settings.widgets)?settings.widgets.filter(w=>legacyNames.includes(w)):legacyNames;
 const used=new Set(classic?classic.flatMap(slot=>Array.isArray(slot?.widgets)?slot.widgets:[]):legacyOrder.filter(w=>w!=='Stocks'&&!(Array.isArray(settings.hidden)&&settings.hidden.includes(w))));
 const extras=['Mini Calendar','MyVoyageBoard','Birthdays & Holidays','Photos','News'].filter(w=>!used.has(w));
 if(!settings.browserLayoutMode&&!settings.browserLayoutSlots&&!classic)return false;
 const isSaved=(mode,count)=>Array.isArray(saved[mode])&&saved[mode].length===count&&saved[mode].every(slot=>Array.isArray(slot?.widgets));
 return !isSaved('information',6)&&extras.slice(0,2).includes('News')||!isSaved('pro',5)&&extras[0]==='News';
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
 const branding=rssLabels(channel,atom,feedURL);
 return (Array.isArray(items)?items:[items]).slice(0,60).flatMap(item=>{
  if(!item||typeof item!=='object')return [];
  const title=text(objectText(item.title),300);
  const source=branding.source==='KING 5'?branding.source:cleanPublisher(text(objectText(item.source?.title||item.source),100))||branding.source;
  const links=Array.isArray(item.link)?item.link:[item.link];
  const raw=channel?objectText(item.link):links.find(l=>l&&typeof l==='object'&&(!l['@_rel']||l['@_rel']==='alternate'))?.['@_href'];
  let url;try{if(typeof raw!=='string'||!raw)return [];url=publicFeedURL(new URL(raw,feedURL).href)}catch{return []}
  const publishedAt=Date.parse(objectText(item.pubDate||item.published||item.updated||item['dc:date']));
  if(!title||!Number.isFinite(publishedAt)||publishedAt>now+5*60000)return [];
  return [{title,source,url,publishedAt,category:'rss',categoryLabel:branding.categoryLabel,logoCandidates:branding.logoCandidates}];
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
  const logoCandidates=uniqueCandidates([faviconCandidate(item.source?.['@_url'])]);
  return [{title,source:cleanPublisher(source)||source,url,publishedAt,category,logoCandidates}];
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
// Limit memory, concurrent upstream requests and retries. Fetch only validated
// feed URLs and raster publisher artwork, never article pages.
export function createNewsService({fetcher=fetch,customFetcher=fetchPublicFeed,logoFetcher=fetchPublicLogo,now=Date.now}={}){
 const tenants=new WeakMap(),logoTenants=new WeakMap();let active=0,activeLogos=0;
 async function logo(tenant,url,signal){
  let cache=logoTenants.get(tenant);if(!cache){cache=new Map();logoTenants.set(tenant,cache)}
  let entry=cache.get(url);
  if(entry?.pending)return entry.pending;
  if(entry&&now()-entry.checked<(entry.data?LOGO_TTL:LOGO_RETRY))return entry.data;
  if(activeLogos>=8||signal.aborted)return '';
  if(cache.size>=96&&!entry){const evict=[...cache].find(([,v])=>!v.pending);if(!evict)return '';cache.delete(evict[0])}
  entry={checked:now(),data:''};cache.set(url,entry);activeLogos++;
  entry.pending=Promise.resolve().then(async()=>{
   try{entry.data=safePublisherLogo(await logoFetcher(url,signal))}catch{entry.data=''}
   finally{entry.checked=now();entry.pending=null;activeLogos--}
   return entry.data;
  });
  return entry.pending;
 }
 async function brandArticles(tenant,articles,settings){
  const publicArticles=articles.map(({logoCandidates,...article})=>article),publisherLogos=[];
  if(settings.newsShowLogo===false||settings.newsShowSource===false)return {articles:publicArticles,publisherLogos};
  const groups=new Map();
  // Configured feeds get first access to the bounded logo budget.
  const order=articles.map((a,i)=>i).sort((a,b)=>Number(articles[b].category==='rss')-Number(articles[a].category==='rss'));
  for(const i of order){
   const candidates=articles[i].logoCandidates||[];
   if(!candidates.length)continue;
   const key=JSON.stringify(candidates);
   if(groups.has(key))groups.get(key).indices.push(i);
   else if(groups.size<12)groups.set(key,{indices:[i],candidates});
  }
  const signal=AbortSignal.timeout(5000),jobs=[...groups.values()];
  for(let i=0;i<jobs.length&&!signal.aborted;i+=4){
   await Promise.all(jobs.slice(i,i+4).map(async group=>{
    for(const url of group.candidates){
     if(signal.aborted)break;
     const data=await logo(tenant,url,signal);
     if(!data)continue;
     let logoIndex=publisherLogos.indexOf(data);if(logoIndex<0){logoIndex=publisherLogos.length;publisherLogos.push(data)}
     for(const index of group.indices)publicArticles[index].logoIndex=logoIndex;
     break;
    }
   }));
  }
  return {articles:publicArticles,publisherLogos};
 }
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
    let branding;
    if(category==='rss'&&batch[j].url&&Array.isArray(settings.newsRSSBranding)){
     branding=settings.newsRSSBranding.find(b=>{try{return publicFeedURL(b.url)===batch[j].url}catch{return false}});
    }
    // Apply overrides only to this response, not the tenant's shared feed cache.
    groups.push(entry.items.filter(a=>a.publishedAt>=cutoff).map(a=>{
     if(category!=='rss'||!branding)return {...a,category};
     return {...a,category,source:text(branding.name,100)||a.source,categoryLabel:text(branding.categoryLabel,40)||a.categoryLabel,
      logoCandidates:branding.showLogo===false?[]:uniqueCandidates([publicCandidate(branding.logoURL),...(a.logoCandidates||[])])};
    }).sort((a,b)=>b.publishedAt-a.publishedAt).slice(0,10));
   });
  }
  const articles=[],seen=new Set();
  const add=a=>{const key=a.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();if(!seen.has(key)){seen.add(key);articles.push(a)}};
  if(settings.newsCategoryOrder==='category')groups.forEach(g=>g.forEach(add));
  else for(let i=0;i<10;i++)groups.forEach(g=>{if(g[i])add(g[i])});
  return {...await brandArticles(tenant,articles.slice(0,60),settings),updatedAt,unavailableCategories,stale};
 };
}
