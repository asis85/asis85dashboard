import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const libraryLimits={bytes:500*1024*1024,photos:null,albums:50,upload:2*1024*1024};
// A quota counts the unique compressed JPEG bytes stored for this household.
export const validPhotoQuota=value=>value==='default'||value===null||(Number.isSafeInteger(value)&&value>=0);
export function photoStorage(account){
 const override=account?.photoQuotaBytes;
 const configured=override===null||(Number.isSafeInteger(override)&&override>=0);
 const limitBytes=configured?override:libraryLimits.bytes;
 const usedBytes=(account?.tenant?.photoLibrary?.photos||[]).reduce((n,p)=>n+p.bytes,0);
 return {mode:configured?(limitBytes===null?'unlimited':'custom'):'default',defaultLimitBytes:libraryLimits.bytes,limitBytes,usedBytes,overLimit:limitBytes!==null&&usedBytes>limitBytes};
}
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const empty=()=>({albums:[],photos:[]});
const validId=id=>typeof id==='string'&&/^[a-f0-9]{24}$/.test(id);
const validPhoto=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
const nameOf=value=>typeof value==='string'?value.trim().slice(0,80):'';
export function parseSharedAlbum(value){
 try{
  const raw=String(value||'').trim();
  if(/^[A-Za-z0-9]{8,40}$/.test(raw))return raw;
  const u=new URL(raw);if(u.protocol!=='https:')return '';
  let token='';
  if(['www.icloud.com','icloud.com'].includes(u.hostname)&&/^\/sharedalbum\/?$/.test(u.pathname))token=decodeURIComponent(u.hash.replace(/^#/,'').split(/[;?]/)[0]);
  else if(u.hostname==='photos.icloud.com'&&/^\/shared\/album\/[A-Za-z0-9]{8,40}\/?$/.test(u.pathname))token=u.pathname.split('/')[3];
  return /^[A-Za-z0-9]{8,40}$/.test(token)?token:'';
 }catch{return ''}
}
export function validateWidgetAlbumIds(value){
 if(!Array.isArray(value)||value.length>libraryLimits.albums||value.some(id=>!validId(id))||new Set(value).size!==value.length)throw Error('Choose valid Photo Library albums');
 return value;
}
export function widgetAlbumManifest(library,ids){
 const albums=(ids||[]).map(id=>library?.albums?.find(a=>a.id===id)).filter(Boolean).map(a=>({id:a.id,name:a.name,photoIds:a.photoIds,source:a.source==='icloud'?'icloud':'uploaded',...(a.source==='icloud'?{token:a.token}:{})}));
 const photos=new Set(albums.flatMap(a=>a.photoIds));
 return {albums,photos:(library?.photos||[]).filter(p=>photos.has(p.id))};
}
export function selectedAlbums(config){return [...new Set([...(config?.albumIds||[]),...(config?.albumSchedule?.enabled?config.albumSchedule.albumIds:[])])]}
export function filterAlbumIds(config,library){
 const ids=new Set((library?.albums||[]).map(a=>a.id));
 return {...config,albumIds:config.albumIds.filter(id=>ids.has(id)),albumSchedule:{...config.albumSchedule,albumIds:config.albumSchedule.albumIds.filter(id=>ids.has(id))}};
}
// Accept only bounded JPEGs produced by the upload client, never active content.
export function jpegDimensions(b){
 if(!Buffer.isBuffer(b)||b.length<12||b.length>libraryLimits.upload||b.readUInt16BE(0)!==0xffd8||b.readUInt16BE(b.length-2)!==0xffd9)return null;
 let dimensions=null;
 for(let i=2;i+4<b.length;){
  if(b[i++]!==0xff)return null;
  while(b[i]===0xff)i++;
  const marker=b[i++];
  if(marker===0xda)return dimensions;
  if(marker===0xd9||i+2>b.length)return null;
  const length=b.readUInt16BE(i);
  if(length<2||i+length>b.length)return null;
  if([0xc0,0xc1,0xc2].includes(marker)){
   if(length<8)return null;
   const height=b.readUInt16BE(i+3),width=b.readUInt16BE(i+5);
   if(!width||!height||width>2160||height>2160)return null;
   dimensions={width,height};
  }
  i+=length;
 }
 return null;
}
export function installPhotoLibrary(app,{state,guard,persist,deviceFromRequest,root,key,photoFrameFor,accountForId,widgetSettings=()=>({})}){
 const dirFor=id=>path.join(root,hash(id));
 const blobFor=(id,photo)=>path.join(dirFor(id),photo+'.enc');
 const derived=id=>crypto.createHmac('sha256',key).update('digitaloxide-photo-library:'+id).digest();
 const library=()=>state.photoLibrary||empty();
 const view=req=>{const l=library(),storage=photoStorage(accountForId(req.account.id));return {...l,bytes:storage.usedBytes,limits:{...libraryLimits,bytes:storage.limitBytes},storage}};
 const change=(req,fn)=>{const old=state.photoLibrary,l=structuredClone(library());fn(l);state.photoLibrary=l;try{persist()}catch(e){if(old)state.photoLibrary=old;else delete state.photoLibrary;throw e}return view(req)};
 const fail=(res,status,error)=>res.status(status).json({error});
 const route=fn=>(req,res)=>{try{fn(req,res)}catch(e){console.error('Photo library operation failed:',e.message);fail(res,503,'Photo storage unavailable. Please retry.')}};
 const getAlbum=(id)=>validId(id)?library().albums.find(a=>a.id===id):null;
 function erase(id,files){for(const file of files)try{fs.rmSync(blobFor(id,file),{force:true})}catch(e){console.error('Photo cleanup failed:',e.message)}}
 function removeUnused(l){const used=new Set(l.albums.flatMap(a=>a.photoIds));const orphan=l.photos.filter(p=>!used.has(p.id)).map(p=>p.id);l.photos=l.photos.filter(p=>used.has(p.id));return orphan}
 function serve(req,res,id,photo){
  if(!validPhoto(photo)||!library().photos.some(p=>p.id===photo))return fail(res,404,'Photo not found');
  const data=fs.readFileSync(blobFor(id,photo)),dec=crypto.createDecipheriv('aes-256-gcm',derived(id),data.subarray(0,12));
  dec.setAuthTag(data.subarray(12,28));const bytes=Buffer.concat([dec.update(data.subarray(28)),dec.final()]);
  if(hash(bytes)!==photo)throw Error('Photo integrity check failed');
  res.set('Content-Type','image/jpeg').set('Cache-Control','private, no-store').send(bytes);
 }
 app.get('/photo-library',guard,route((req,res)=>res.json(view(req))));
 app.post('/photo-library/albums',guard,route((req,res)=>{
  const name=nameOf(req.body?.name);if(!name)return fail(res,400,'Enter an album name');
  const linked=req.body?.source==='icloud',token=linked?parseSharedAlbum(req.body?.url):'';
  if(linked&&!token)return fail(res,400,'Enter a valid iCloud Public Website Shared Album link');
  const existing=linked&&library().albums.find(a=>a.source==='icloud'&&a.token===token);
  if(existing)return res.json({albumId:existing.id,library:view(req)});
  if(library().albums.length>=libraryLimits.albums)return fail(res,409,'Album limit reached');
  const id=crypto.randomBytes(12).toString('hex');res.json({albumId:id,library:change(req,l=>l.albums.push({id,name,photoIds:[],coverId:null,...(linked?{source:'icloud',token}:{})}))});
 }));
 app.patch('/photo-library/albums/:album',guard,route((req,res)=>{
  const a=getAlbum(req.params.album);if(!a)return fail(res,404,'Album not found');
  const name=req.body?.name===undefined?a.name:nameOf(req.body.name),cover=req.body?.coverId===undefined?a.coverId:req.body.coverId;
  if(!name||(cover!==null&&!a.photoIds.includes(cover)))return fail(res,400,'Invalid name or cover');
  const order=req.body?.photoIds;
  if(order!==undefined&&(!Array.isArray(order)||order.length!==a.photoIds.length||new Set(order).size!==order.length||order.some(id=>!a.photoIds.includes(id))))return fail(res,400,'Invalid album order');
  res.json(change(req,l=>Object.assign(l.albums.find(x=>x.id===a.id),{name,coverId:cover,photoIds:order||a.photoIds})));
 }));
 app.post('/photo-library/albums/:album/photos',guard,express.raw({type:'image/jpeg',limit:libraryLimits.upload}),route((req,res)=>{
  // The raw body parser can yield; recheck the live account and quota after it finishes.
  const account=accountForId(req.account.id);if(!account)return fail(res,401,'Sign in to Digitaloxide Home');
  const a=getAlbum(req.params.album);if(!a)return fail(res,404,'Album not found');
  if(a.source==='icloud')return fail(res,400,'Manage linked album photos in iCloud');
  const dimensions=jpegDimensions(req.body);if(!dimensions)return fail(res,400,'Upload a JPEG no larger than 2160 px and 2 MiB');
  const id=hash(req.body),known=library().photos.some(p=>p.id===id),owner=req.account.id;
  if(a.photoIds.includes(id))return res.json(view(req));
  const quota=photoStorage(account);
  if(!known&&quota.limitBytes!==null&&quota.usedBytes+req.body.length>quota.limitBytes)return fail(res,409,'Photo storage limit reached. Delete photos or ask your administrator to increase your limit.');
  const file=blobFor(owner,id);
  if(!known){fs.mkdirSync(dirFor(owner),{recursive:true,mode:0o700});
   const iv=crypto.randomBytes(12),enc=crypto.createCipheriv('aes-256-gcm',derived(owner),iv),data=Buffer.concat([enc.update(req.body),enc.final()]);
   fs.writeFileSync(file+'.tmp',Buffer.concat([iv,enc.getAuthTag(),data]),{mode:0o600});fs.renameSync(file+'.tmp',file)}
  try{res.json(change(req,l=>{if(!known)l.photos.push({id,bytes:req.body.length,created:Date.now(),...dimensions});const album=l.albums.find(x=>x.id===a.id);album.photoIds.push(id);album.coverId||=id}))}
  catch(e){if(!known)erase(owner,[id]);throw e}
 }));
 app.post('/photo-library/albums/:album/photos/:photo/move',guard,route((req,res)=>{
  const a=getAlbum(req.params.album),b=getAlbum(req.body?.albumId),id=req.params.photo;
  if(!a||!b||a.source==='icloud'||b.source==='icloud'||!a.photoIds.includes(id)||a.id===b.id)return fail(res,400,'Choose a different album');
  res.json(change(req,l=>{const from=l.albums.find(x=>x.id===a.id),to=l.albums.find(x=>x.id===b.id);if(!to.photoIds.includes(id))to.photoIds.push(id);to.coverId||=id;
   if(req.body.copy!==true){from.photoIds=from.photoIds.filter(x=>x!==id);if(from.coverId===id)from.coverId=from.photoIds[0]||null}}));
 }));
 app.delete('/photo-library/albums/:album/photos/:photo',guard,route((req,res)=>{
  const a=getAlbum(req.params.album),id=req.params.photo;if(!a||!a.photoIds.includes(id))return fail(res,404,'Photo not found');
  let unused;const result=change(req,l=>{const album=l.albums.find(x=>x.id===a.id);album.photoIds=album.photoIds.filter(x=>x!==id);if(album.coverId===id)album.coverId=album.photoIds[0]||null;unused=removeUnused(l)});erase(req.account.id,unused);res.json(result);
 }));
 app.delete('/photo-library/albums/:album',guard,route((req,res)=>{
  const a=getAlbum(req.params.album);if(!a)return fail(res,404,'Album not found');
  let unused;const result=change(req,l=>{l.albums=l.albums.filter(x=>x.id!==a.id);unused=removeUnused(l)});erase(req.account.id,unused);res.json(result);
 }));
 app.get('/photo-library/photos/:photo',guard,route((req,res)=>serve(req,res,req.account.id,req.params.photo)));
 function assigned(device){const config=photoFrameFor(device).config,ids=selectedAlbums(config);return ids.map(id=>getAlbum(id)).filter(Boolean)}
 app.get('/dashboard-sync/photo-library',route((req,res)=>{
  const d=deviceFromRequest(req);if(!d)return fail(res,401,'Paired display required');
  const manifest=widgetAlbumManifest(library(),assigned(d).map(a=>a.id));
  res.set('Cache-Control','private, no-store').json({...manifest,albums:manifest.albums.map(a=>a.source==='icloud'?a:{id:a.id,photoIds:a.photoIds})});
 }));
 app.get('/dashboard-sync/photo-library/:photo',route((req,res)=>{
  const d=deviceFromRequest(req);if(!d)return fail(res,401,'Paired display required');
  if(!assigned(d).some(a=>a.photoIds.includes(req.params.photo)))return fail(res,404,'Photo not assigned to this display');
  serve(req,res,req.owner.id,req.params.photo);
 }));
 // Widget access is scoped to the actual active profile, including scheduled
 // dashboards and temporary display tests. Never trust a paired client's IDs.
 function widgetAssigned(req,d){return widgetAlbumManifest(library(),widgetSettings(req,d)?.photoWidgetAlbumIds||[])}
 app.get('/dashboard-sync/widget-photo-library',route((req,res)=>{
  const d=deviceFromRequest(req);
  if(d)return res.set('Cache-Control','private, no-store').json(widgetAssigned(req,d));
  if(req.get('X-Digitaloxide-Device-Token'))return fail(res,401,'Paired display required');
  guard(req,res,()=>{try{const ids=validateWidgetAlbumIds(String(req.query.albums||'').split(',').filter(Boolean));res.set('Cache-Control','private, no-store').json(widgetAlbumManifest(library(),ids))}catch(e){fail(res,400,e.message)}});
 }));
 app.get('/dashboard-sync/widget-photo-library/:photo',route((req,res)=>{
  const d=deviceFromRequest(req);if(!d)return fail(res,401,'Paired display required');
  const allowed=widgetAssigned(req,d).photos.some(p=>p.id===req.params.photo);
  if(!allowed)return fail(res,404,'Photo not assigned to this dashboard');
  serve(req,res,req.owner.id,req.params.photo);
 }));
 return {removeAccount(id){try{fs.rmSync(dirFor(id),{recursive:true,force:true})}catch(e){console.error('Account photo cleanup failed:',e.message)}}};
}
