// Outbound Plex requests are restricted to configured public HTTPS hosts, with
// pinned IPv4 DNS resolution, no redirects, bounded responses and timeouts.
import https from 'node:https';
import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
export function publicIPv4(ip){
 if(isIP(ip)!==4)return false;
 const [a,b,c]=ip.split('.').map(Number);
 return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&b===168||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19)||a===192&&b===0||a===192&&b===2||a===198&&b===51&&c===100||a===203&&b===0&&c===113);
}
export function plexOrigin(value){
 const u=new URL(value);
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||!['','443','32400'].includes(u.port)||!u.hostname.includes('.')||isIP(u.hostname)&&!publicIPv4(u.hostname))throw Error('Use a public HTTPS Plex server address (port 443 or 32400).');
 return u.origin;
}
export async function boundedHTTPS(url,headers={},limit=2*1024*1024){
 const u=new URL(url);
 if(u.protocol!=='https:'||u.username||u.password)throw Error('HTTPS required');
 let timer;const addresses=await Promise.race([lookup(u.hostname,{all:true,family:4}),new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('DNS timeout')),3500))]).finally(()=>clearTimeout(timer));
 if(!addresses.length||addresses.some(x=>!publicIPv4(x.address)))throw Error('Public server required');
 const ip=addresses[0].address;
 return new Promise((resolve,reject)=>{
  const req=https.request(u,{headers,agent:false,autoSelectFamily:false,family:4,lookup:(_h,_o,cb)=>cb(null,ip,4)},res=>{
   if(res.statusCode!==200){res.resume();req.destroy();reject(Error('HTTP '+res.statusCode));return}
   const chunks=[];let size=0;
   res.on('data',b=>{size+=b.length;if(size>limit)req.destroy(Error('Response too large'));else chunks.push(b)});
   res.on('error',reject);res.on('end',()=>resolve(Buffer.concat(chunks)));
  });
  const deadline=setTimeout(()=>req.destroy(Error('Request timeout')),6000);
  req.on('error',reject);req.on('close',()=>clearTimeout(deadline));req.end();
 });
}
export const plexJSON=async(cfg,path,read=boundedHTTPS)=>JSON.parse((await read(cfg.origin+path,{'X-Plex-Token':cfg.token,Accept:'application/json'})).toString('utf8'));
export function imageData(buf,max=1024*1024){
 if(!Buffer.isBuffer(buf)||buf.length>max||buf.length<4)return '';
 const mime=buf[0]===255&&buf[1]===216&&buf[2]===255?'jpeg':buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'png':'';
 return mime?'data:image/'+mime+';base64,'+buf.toString('base64'):'';
}
export function mediaPath(v){return typeof v==='string'&&/^\/library\/metadata\/\d+\/(?:thumb|art)(?:\/-?\d+)?$/.test(v)?v:''}
export function findSession(doc,p){
 return (Array.isArray(doc?.MediaContainer?.Metadata)?doc.MediaContainer.Metadata:[]).find(m=>String(m.ratingKey)===p.ratingKey&&String(m.User?.id)===p.accountId&&String(m.Player?.machineIdentifier??m.Player?.uuid)===p.playerId);
}
// Plex JSON may encode millisecond measurements as numbers or digit strings.
export function plexMilliseconds(value){
 if(typeof value==='string'&&/^\d{1,11}$/.test(value))value=Number(value);
 return Number.isSafeInteger(value)&&value>=0?value:NaN;
}
export function playbackProgress(m,now=Date.now()){
 const duration=plexMilliseconds(m?.duration),offset=plexMilliseconds(m?.viewOffset);
 if(!Number.isFinite(duration)||duration<=0||duration>86400000||!Number.isFinite(offset)||offset<0||offset>duration)return null;
 return {duration,offset,sampledAt:now};
}
export function progressAt(p,now=Date.now()){
 if(!p?.progress)return null;
 const {duration,offset,sampledAt}=p.progress;
 return {duration,offset:Math.min(duration,offset+(p.status==='playing'?Math.max(0,now-sampledAt):0)),sampledAt:now};
}
const normal=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function tmdbMatch(results,p){
 const exact=(Array.isArray(results)?results:[]).filter(v=>{
  if(v.adult===true)return false;
  const title=p.type==='movie'?v.title:v.name,date=p.type==='movie'?v.release_date:v.first_air_date;
  return [title,p.type==='movie'?v.original_title:v.original_name].some(t=>normal(t)===normal(p.title))&&(!p.year||p.type==='episode'||String(date||'').startsWith(String(p.year)));
 });
 return exact.length===1?exact[0]:null;
}
export const tmdbImagePath=v=>typeof v==='string'&&/^\/[a-zA-Z0-9_-]+\.(?:jpg|png)$/.test(v)?v:'';
export async function tmdbArtwork(token,p,read=boundedHTTPS){
 const type=p.type==='episode'?'tv':'movie';
 const query=new URLSearchParams({query:p.title,include_adult:'false'});
 if(type==='movie'&&p.year)query.set('year',String(p.year));
 const doc=JSON.parse((await read('https://api.themoviedb.org/3/search/'+type+'?'+query,{'Authorization':'Bearer '+token,Accept:'application/json'},512*1024)).toString('utf8'));
 const m=tmdbMatch(doc.results,p);if(!m)return {status:'No unique title/year match'};
 const load=async(path,sizes)=>{const safe=tmdbImagePath(path);if(!safe)return '';for(const size of sizes){try{const image=imageData(await read('https://image.tmdb.org/t/p/'+size+safe,{},1024*1024));if(image)return image}catch{}}return ''};
 const [poster,backdrop]=await Promise.all([load(m.poster_path,['w500','w342','w185']),load(m.backdrop_path,['w1280','w780','w300'])]);
 return {poster,backdrop,status:poster&&backdrop?'Artwork ready':!poster&&!backdrop?'Matched title; artwork unavailable':'Matched title; partial artwork'};
}
export function tmdbNeeded(settings,entry,p){
 const source=settings.plexArtworkSource||'auto';
 if(source==='plex')return false;
 const poster=settings.plexPoster!==false&&!entry.tmdb?.poster&&(source==='tmdb'||!(entry.plex?.poster||p.art));
 const backdrop=settings.plexMode==='full'&&settings.plexBackdrop!==false&&!entry.tmdb?.backdrop&&(source==='tmdb'||!entry.plex?.backdrop);
 return poster||backdrop;
}
export async function refreshTMDB(entry,token,p,read=boundedHTTPS,now=Date.now()){
 if(entry.tmdbAttempt!==undefined&&now-entry.tmdbAttempt<=60000)return;
 entry.tmdbAttempt=now;
 entry.tmdbStatus='Checking TMDB';
 try{
  const result=await tmdbArtwork(token,p,read);
  entry.tmdb={...entry.tmdb};for(const name of ['poster','backdrop'])if(result[name])entry.tmdb[name]=result[name];
  entry.tmdbStatus=entry.tmdb.poster&&entry.tmdb.backdrop?'Artwork ready':result.status;
 }catch(error){
  entry.tmdbStatus=/^HTTP (401|403)$/.test(error.message)?'TMDB rejected access token':error.message==='HTTP 429'?'TMDB rate limited; will retry':'TMDB request failed; will retry';
 }
}
// Recover artwork from the authenticated library even when Plex did not attach
// a thumbnail to a pause/resume webhook or the exact live session is unavailable.
export async function plexMediaMetadata(cfg,ratingKey,read=boundedHTTPS){
 const key=String(ratingKey??'');
 if(!/^\d{1,20}$/.test(key))return null;
 const doc=await plexJSON(cfg,'/library/metadata/'+key,read);
 const metadata=doc?.MediaContainer?.Metadata;
 if(!Array.isArray(metadata))return null;
 return metadata.find(m=>String(m.ratingKey)===key&&['movie','episode'].includes(m.type))||null;
}
export async function plexArtwork(cfg,m,read=boundedHTTPS){
 const load=async(path,width=600,height=900)=>{
  const safe=mediaPath(path);if(!safe)return '';
  const headers={'X-Plex-Token':cfg.token};
  // A large PNG or high-resolution poster can exceed the bounded response size.
  // Retry at a smaller size before falling back to the original image.
  for(const [w,h] of [[width,height],[Math.floor(width/2),Math.floor(height/2)]]){
   try{const resized=imageData(await read(cfg.origin+'/photo/:/transcode?width='+w+'&height='+h+'&minSize=1&url='+encodeURIComponent(safe),headers,1024*1024));if(resized)return resized}catch{}
  }
  try{return imageData(await read(cfg.origin+safe,headers,1024*1024))}catch{return ''}
 };
 const episode=m.type==='episode';
 const [poster,backdrop,episodeArt,seasonArt]=await Promise.all([load(episode?m.grandparentThumb||m.parentThumb||m.thumb:m.thumb),load(episode?m.grandparentArt||m.art:m.art,1280,720),episode?load(m.thumb,800,450):'',episode?load(m.parentThumb):'']);
 return {poster,backdrop,episodeArt,seasonArt};
}
export async function recoverPlexArtwork(cfg,p,session,read=boundedHTTPS){
 // Do not use metadata paths supplied by an untrusted webhook. Require the
 // webhook's server ID to match the configured, authenticated Plex server.
 if(!cfg?.token||!cfg.serverId||cfg.serverId!==p.serverId)return {};
 const result=session?await plexArtwork(cfg,session,read):{};
 const missing=!result.poster||!result.backdrop||(p.type==='episode'&&(!result.episodeArt||!result.seasonArt));
 if(!missing)return result;
 try{
  const metadata=await plexMediaMetadata(cfg,p.ratingKey,read);
  if(!metadata)return result;
  const recovered=await plexArtwork(cfg,metadata,read);
  for(const [key,value] of Object.entries(recovered))if(value&&!result[key])result[key]=value;
 }catch{}
 return result;
}
