// Plex sends JSON metadata and optional JPEG as multipart/form-data.
// Webhook metadata cannot direct outbound network requests.
import {imageData,playbackProgress,progressAt} from "./plex-source.mjs";
const clean=(v,n=180)=>typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,'').slice(0,n):'';
const maxArt=1024*1024;
export function parsePlex(body,type){
 if(!Buffer.isBuffer(body))throw Error('Expected multipart body');
 const m=/^multipart\/form-data\s*;\s*boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(type||'');
 const boundary=m?.[1]||m?.[2];
 if(!boundary||boundary.length>70||/[\r\n]/.test(boundary))throw Error('Invalid multipart boundary');
 const start=Buffer.from('--'+boundary),delim=Buffer.from('\r\n--'+boundary);
 let pos=0,payload,art='',count=0;
 if(!body.subarray(0,start.length).equals(start))throw Error('Invalid multipart body');
 pos=start.length;
 while(++count<=8){
  if(body.subarray(pos,pos+2).toString()==='--'){if(!payload)throw Error('Missing payload');return {payload,art}}
  if(body.subarray(pos,pos+2).toString()!=='\r\n')throw Error('Invalid multipart');
  pos+=2;
  const end=body.indexOf('\r\n\r\n',pos);
  if(end<0||end-pos>4096)throw Error('Invalid part headers');
  const headers=body.subarray(pos,end).toString('utf8');
  const next=body.indexOf(delim,end+4);
  if(next<0)throw Error('Unterminated multipart');
  const bytes=body.subarray(end+4,next);
  if(/content-disposition:[^\r\n]*;\s*name="payload"(?:;|\r|$)/im.test(headers)){
   if(payload||bytes.length>128*1024)throw Error('Invalid payload');
   payload=JSON.parse(bytes.toString('utf8'));
   if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('Invalid payload');
  }else if(/content-disposition:[^\r\n]*;\s*name="(?:thumb|poster|art)"(?:;|\r|$)/im.test(headers)||/content-type:\s*image\/(?:jpeg|jpg|png)(?:[;\s]|$)/im.test(headers)){
   art=imageData(bytes,maxArt)||art;
  }
  pos=next+delim.length;
 }
 throw Error('Too many parts');
}
export function currentPlex(sessions,settings={},now=Date.now()){
 for(const [key,item] of sessions)if(now-Math.max(item.updatedAt,item.confirmedAt||0)>(item.status==='paused'?2:8)*3600000)sessions.delete(key);
 const matches=(filter,id,name)=>!filter||filter.toLowerCase()===id.toLowerCase()||filter.toLowerCase()===name.toLowerCase();
 return [...sessions.values()].filter(p=>matches(settings.plexAccount,p.accountId,p.account)&&matches(settings.plexPlayer,p.playerId,p.player)).sort((a,b)=>b.updatedAt-a.updatedAt)[0]||null;
}
export function applyPlex(sessions,payload,art='',now=Date.now()){
 const event=payload.event;
 if(!['media.play','media.pause','media.resume','media.stop','playback.started'].includes(event))return false;
 const m=payload.Metadata||{},player=payload.Player||{},account=payload.Account||{},server=payload.Server||{};
 const playerId=clean(player.uuid,100),accountId=clean(String(account.id??''),100),serverId=clean(server.uuid,100),ratingKey=clean(String(m.ratingKey??m.key??''),160);
 if(!playerId||!serverId||!accountId||!ratingKey||!['movie','episode'].includes(m.type))return false;
 const key=JSON.stringify([serverId,playerId,accountId]),old=sessions.get(key);
 if(event==='media.stop'){
  if(old?.ratingKey===ratingKey){sessions.delete(key);return true}return false;
 }
 if(event==='media.pause'&&old&&old.ratingKey!==ratingKey)return false;
 const same=old?.ratingKey===ratingKey;
 // A start webhook often includes the full runtime but not viewOffset.
 // Use a visibly estimated start only for a new play/start; do not invent a
 // position for a first resume or pause. Real samples replace estimates.
 const duration=m.duration==null&&same?old.progress?.duration:m.duration;
 const sample=playbackProgress({duration,viewOffset:m.viewOffset},now);
 const carried=same?progressAt(old,now):null;
 const estimate=!same&&(event==='media.play'||event==='playback.started')&&m.viewOffset==null?
  playbackProgress({duration,viewOffset:0},now):null;
 const progress=sample||carried||estimate;
 const progressSource=sample?'webhook':progress?'estimated':null;
 const title=clean(m.type==='episode'?m.grandparentTitle:m.title)||clean(m.title)||'Unknown title';
 const item={ratingKey,playerId,accountId,serverId,player:clean(player.title),account:clean(account.title),title,
  episode:m.type==='episode'?clean(m.title):'',type:m.type,season:Number.isInteger(m.parentIndex)?m.parentIndex:null,episodeNumber:Number.isInteger(m.index)?m.index:null,
  year:Number.isInteger(m.year)?m.year:null,rating:clean(m.contentRating,24),summary:clean(m.summary,600),status:event==='media.pause'?'paused':'playing',art:art||(same?old.art:''),progress,progressSource,updatedAt:now};
 sessions.set(key,item);
 if(sessions.size>12)sessions.delete([...sessions.entries()].sort((a,b)=>a[1].updatedAt-b[1].updatedAt)[0][0]);
 return true;
}
