import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parsePlex, applyPlex,currentPlex} from '../plex.mjs';
const payload={event:'media.play',Account:{id:1,title:'Viewer'},Player:{uuid:'player',title:'TV'},Server:{uuid:'server'},Metadata:{ratingKey:'a',type:'episode',grandparentTitle:'The Show',title:'Pilot',index:1,parentIndex:2,summary:'Description'}};
test('Plex multipart payload and bounded JPEG, session matching, pause, resume, stop and expiry',async()=>{
 const form=new FormData();form.set('payload',JSON.stringify(payload));form.set('thumb',new Blob([Uint8Array.of(255,216,255,217)],{type:'image/jpeg'}),'thumb.jpg');
 const req=new Request('https://example.test',{method:'POST',body:form});
 const parsed=parsePlex(Buffer.from(await req.arrayBuffer()),req.headers.get('content-type'));
 assert.deepEqual(parsed.payload,payload);assert.match(parsed.art,/^data:image\/jpeg;base64,/);
 assert.throws(()=>parsePlex(Buffer.from('bad'),'multipart/form-data; boundary=x'));
 const sessions=new Map();assert.equal(applyPlex(sessions,payload,parsed.art,100),true);
 assert.equal(currentPlex(sessions,{plexPlayer:'tv',plexAccount:'Viewer'},100).title,'The Show');
 assert.equal(currentPlex(sessions,{plexPlayer:'other'},100),null);
 assert.equal(applyPlex(sessions,{...payload,event:'media.pause'},'',101),true);
 assert.equal(currentPlex(sessions,{},101).status,'paused');
 assert.equal(currentPlex(sessions,{},101).art,parsed.art);
 assert.equal(applyPlex(sessions,{...payload,event:'media.resume'},'',102),true);
 assert.equal(applyPlex(sessions,{...payload,event:'media.stop',Metadata:{...payload.Metadata,ratingKey:'old'}},'',103),false);
 assert.equal(currentPlex(sessions,{},103).status,'playing');
 assert.equal(applyPlex(sessions,{...payload,event:'media.stop'},'',104),true);
 assert.equal(currentPlex(sessions,{},104),null);
 applyPlex(sessions,payload,'',105);assert.equal(currentPlex(sessions,{},105+9*3600000),null);
});

import {publicIPv4,plexOrigin,mediaPath,findSession,playbackProgress,progressAt,imageData,plexArtwork,tmdbArtwork,tmdbMatch} from '../plex-source.mjs';
test('Plex timing advances, freezes and accepts seek samples, while invalid timing stays unknown',()=>{
 const sessions=new Map(),play={...payload,Metadata:{...payload.Metadata,duration:600000,viewOffset:120000}};
 applyPlex(sessions,play,'',1000);
 assert.equal(progressAt(currentPlex(sessions,{},11000),11000).offset,130000);
 applyPlex(sessions,{...payload,event:'media.pause'},'',11000);
 assert.equal(progressAt(currentPlex(sessions,{},21000),21000).offset,130000);
 applyPlex(sessions,{...play,event:'media.resume',Metadata:{...play.Metadata,viewOffset:300000}},'',21000);
 assert.equal(progressAt(currentPlex(sessions,{},31000),31000).offset,310000);
 assert.equal(playbackProgress({duration:10,viewOffset:11}),null);
 assert.equal(playbackProgress({duration:100}),null);
});
test('Plex source only accepts public HTTPS and matching authenticated session details',async()=>{
 for(const ip of ['127.0.0.1','10.0.0.1','172.16.1.1','192.168.1.1','169.254.169.254','100.64.0.1','::1','0.0.0.0','192.0.2.1'])assert.equal(publicIPv4(ip),false,ip);
 assert.equal(publicIPv4('8.8.8.8'),true);
 for(const origin of ['http://example.com','https://127.0.0.1','https://example.com/x','https://user:pw@example.com','https://example.com:22','https://example.com?x=y'])assert.throws(()=>plexOrigin(origin));
 assert.equal(plexOrigin('https://example.com:32400'),'https://example.com:32400');
 assert.equal(mediaPath('/library/metadata/12/thumb/123'),'/library/metadata/12/thumb/123');
 assert.equal(mediaPath('https://internal.example/art'),'');
 assert.equal(mediaPath('/library/metadata/12/thumb/../identity'),'');
 const session={ratingKey:'a',User:{id:1},Player:{machineIdentifier:'player'}};
 assert.equal(findSession({MediaContainer:{Metadata:[session]}},{ratingKey:'a',accountId:'1',playerId:'player'}),session);
 assert.equal(findSession({MediaContainer:{Metadata:[session]}},{ratingKey:'a',accountId:'2',playerId:'player'}),undefined);
 const seen=[],read=async(url,headers)=>{seen.push([url,headers]);return Buffer.from([255,216,255,217])};
 const art=await plexArtwork({origin:'https://example.com',token:'secret'},{type:'episode',grandparentThumb:'/library/metadata/12/thumb/1',grandparentArt:'/library/metadata/12/art/2',thumb:'https://bad.example/art'},read);
 assert.match(art.poster,/^data:image\/jpeg;base64,/);assert.match(art.backdrop,/^data:image\/jpeg;base64,/);assert.equal(art.episodeArt,'');assert.equal(seen.length,2);assert.ok(seen.every(([u,h])=>u.startsWith('https://example.com/')&&h['X-Plex-Token']==='secret'));
 assert.equal(imageData(Buffer.from('<svg>')),'');
});
test('TMDB fallback matches exact titles and years, rejects ambiguous results, and keeps token off artwork requests',async()=>{
 const movie={title:'Christmas Vacation',type:'movie',year:1989};
 const item={title:movie.title,release_date:'1989-12-01',poster_path:'/poster.jpg',backdrop_path:'/background.jpg'};
 assert.equal(tmdbMatch([item,{...item,release_date:'2020-01-01'}],movie),item);
 assert.equal(tmdbMatch([item,item],movie),null);
 const calls=[],read=async(url,headers)=>{calls.push([url,headers]);return url.includes('api.themoviedb.org')?Buffer.from(JSON.stringify({results:[item]})):Buffer.from([255,216,255,217])};
 const art=await tmdbArtwork('token',movie,read);
 assert.ok(art.poster&&art.backdrop);
 assert.equal(calls[0][1].Authorization,'Bearer token');
 assert.ok(calls.slice(1).every(([u,h])=>u.startsWith('https://image.tmdb.org/')&&!h.Authorization));
});
test('Plex attachment accepts PNG and generic binary thumbnail without trusting declared MIME',async()=>{
 const form=new FormData();form.set('payload',JSON.stringify(payload));
 form.set('thumb',new Blob([Uint8Array.of(137,80,78,71,13,10,26,10,0)],{type:'application/octet-stream'}),'thumb.png');
 const req=new Request('https://example.test',{method:'POST',body:form});
 assert.match(parsePlex(Buffer.from(await req.arrayBuffer()),req.headers.get('content-type')).art,/^data:image\/png;base64,/);
});

import {plexMediaMetadata,recoverPlexArtwork} from '../plex-source.mjs';
test('poster and backdrop recover from authenticated metadata after a thumbnail-free webhook or restart',async()=>{
 const cfg={origin:'https://example.com',token:'secret',serverId:'server'};
 const p={serverId:'server',ratingKey:'123',type:'movie'};
 const calls=[];
 const read=async(url,headers)=>{
  calls.push([url,headers]);
  if(url.endsWith('/library/metadata/123'))return Buffer.from(JSON.stringify({MediaContainer:{Metadata:[{ratingKey:'123',type:'movie',thumb:'/library/metadata/123/thumb/1',art:'/library/metadata/123/art/2'}]}}));
  return Buffer.from([255,216,255,217]);
 };
 const art=await recoverPlexArtwork(cfg,p,null,read);
 assert.match(art.poster,/^data:image\/jpeg;base64,/);assert.match(art.backdrop,/^data:image\/jpeg;base64,/);
 assert.equal(calls.length,3);
 assert.ok(calls.every(([url,h])=>url.startsWith(cfg.origin+'/')&&h['X-Plex-Token']==='secret'));
 const sessions=new Map();applyPlex(sessions,{...payload,event:'media.resume',Metadata:{type:'movie',title:'Movie',ratingKey:'123'}},'');
 assert.equal(currentPlex(sessions).art,'');
 assert.ok(art.poster&&art.backdrop);
 calls.length=0;
 assert.deepEqual(await recoverPlexArtwork(cfg,{...p,serverId:'different'},null,read),{});
 assert.equal(await plexMediaMetadata(cfg,'../../identity',read),null);
 assert.equal(calls.length,0);
});
test('partial Plex session artwork recovers the missing backdrop without replacing the poster',async()=>{
 const cfg={origin:'https://example.com',token:'secret',serverId:'server'},p={serverId:'server',ratingKey:'123',type:'movie'};
 const read=async(url)=>{
  if(url.endsWith('/library/metadata/123'))return Buffer.from(JSON.stringify({MediaContainer:{Metadata:[{ratingKey:'123',type:'movie',art:'/library/metadata/123/art/2'}]}}));
  return Buffer.from(decodeURIComponent(url).includes('/thumb/')?[255,216,255,1]:[255,216,255,2]);
 };
 const art=await recoverPlexArtwork(cfg,p,{type:'movie',thumb:'/library/metadata/123/thumb/1'},read);
 assert.equal(art.poster,imageData(Buffer.from([255,216,255,1])));
 assert.equal(art.backdrop,imageData(Buffer.from([255,216,255,2])));
});
test('artwork retries smaller transcode if first response is oversized or invalid',async()=>{
 const calls=[],read=async(url)=>{calls.push(url);if(url.includes('width=600'))throw Error('Response too large');return Buffer.from([255,216,255,217])};
 const art=await plexArtwork({origin:'https://example.com',token:'secret'},{type:'movie',thumb:'/library/metadata/123/thumb/1'},read);
 assert.ok(art.poster);assert.equal(calls.length,2);assert.match(calls[1],/width=300&height=450/);
});

import {tmdbNeeded,refreshTMDB} from '../plex-source.mjs';
test('TMDB only does not mistake Plex art for a successful TMDB fetch; partial cache retries',async()=>{
 const p={title:'Example Movie',type:'movie',year:2020,art:'plex-webhook'};
 const settings={plexArtworkSource:'tmdb',plexMode:'full'};
 const entry={};
 const item={title:p.title,release_date:'2020-01-01',poster_path:'/poster.jpg',backdrop_path:'/backdrop.jpg'};
 let pass=0,calls=0;
 const read=async(url)=>{
  calls++;
  if(url.includes('api.themoviedb.org'))return Buffer.from(JSON.stringify({results:[item]}));
  if(url.includes('poster.jpg')&&pass===0)throw Error('Response too large');
  return Buffer.from([255,216,255,217]);
 };
 assert.equal(tmdbNeeded(settings,entry,p),true);
 await refreshTMDB(entry,'token',p,read,100000);
 assert.equal(entry.tmdb.poster,undefined);
 assert.ok(entry.tmdb.backdrop);
 assert.equal(entry.tmdbStatus,'Matched title; partial artwork');
 assert.equal(tmdbNeeded(settings,entry,p),true);
 const before=calls;
 await refreshTMDB(entry,'token',p,read,101000);
 assert.equal(calls,before);
 pass=1;
 await refreshTMDB(entry,'token',p,read,161001);
 assert.ok(entry.tmdb.poster&&entry.tmdb.backdrop);
 assert.equal(tmdbNeeded(settings,entry,p),false);
 assert.equal(tmdbNeeded({plexArtworkSource:'plex',plexMode:'full'},{},p),false);
 assert.equal(tmdbNeeded({plexArtworkSource:'auto',plexMode:'card'},{},p),false);
});
test('TMDB retries empty search and reports safe authentication errors',async()=>{
 const entry={},p={title:'Example Movie',type:'movie',year:2020};
 await refreshTMDB(entry,'token',p,async()=>Buffer.from('{"results":[]}'),100000);
 assert.equal(entry.tmdbStatus,'No unique title/year match');
 assert.equal(tmdbNeeded({plexArtworkSource:'tmdb'},entry,p),true);
 await refreshTMDB(entry,'token',p,async()=>{throw Error('HTTP 401')},161001);
 assert.equal(entry.tmdbStatus,'TMDB rejected access token');
 await refreshTMDB(entry,'token',p,async()=>{throw Error('secret-token')},222002);
 assert.equal(entry.tmdbStatus,'TMDB request failed; will retry');
});
test('TMDB artwork retries smaller bounded image sizes',async()=>{
 const calls=[],p={title:'Example Movie',type:'movie',year:2020};
 const art=await tmdbArtwork('token',p,async(url)=>{
  calls.push(url);
  if(url.includes('api.themoviedb.org'))return Buffer.from(JSON.stringify({results:[{title:p.title,release_date:'2020-01-01',poster_path:'/poster.jpg'}]}));
  if(url.includes('/w500/'))throw Error('Response too large');
  return Buffer.from([255,216,255,217]);
 });
 assert.ok(art.poster);
 assert.ok(calls.some(url=>url.includes('/w342/')));
});

test('start webhook with runtime but missing offset displays estimated progress immediately',()=>{
 const sessions=new Map();
 const start={...payload,event:'media.play',Metadata:{...payload.Metadata,duration:600000}};
 applyPlex(sessions,start,'',1000);
 let p=currentPlex(sessions,{},1000);
 assert.deepEqual(p.progress,{duration:600000,offset:0,sampledAt:1000});
 assert.equal(p.progressSource,'estimated');
 assert.equal(progressAt(p,11000).offset,10000);
 // Duplicate start event without a position must not rewind.
 applyPlex(sessions,{...start,event:'playback.started'},'',11000);
 assert.equal(currentPlex(sessions,{},11000).progress.offset,10000);
 // An actual pause position corrects the estimated start (including resumed movies).
 applyPlex(sessions,{...start,event:'media.pause',Metadata:{...payload.Metadata,viewOffset:180000}},'',12000);
 p=currentPlex(sessions,{},22000);
 assert.equal(p.progressSource,'webhook');assert.equal(progressAt(p,22000).offset,180000);
 applyPlex(sessions,{...start,event:'media.resume'},'',23000);
 assert.equal(progressAt(currentPlex(sessions,{},33000),33000).offset,190000);
 // A different movie cannot inherit the previous movie's duration or position.
 applyPlex(sessions,{...start,Metadata:{...payload.Metadata,ratingKey:'next',duration:900000}},'',34000);
 assert.equal(currentPlex(sessions,{},34000).progress.offset,0);
});
test('missing runtime, invalid offsets and first resume/pause do not invent progress',()=>{
 for(const [event,metadata] of [
  ['media.play',{}],['media.play',{duration:600000,viewOffset:-1}],
  ['media.play',{duration:600000,viewOffset:'bad'}],
  ['media.resume',{duration:600000}],['media.pause',{duration:600000}]
 ]){
  const sessions=new Map();applyPlex(sessions,{...payload,event,Metadata:{...payload.Metadata,...metadata}},'',1000);
  assert.equal(currentPlex(sessions,{},1000).progress,null);
 }
 assert.deepEqual(playbackProgress({duration:'600000',viewOffset:'120000'},1000),{duration:600000,offset:120000,sampledAt:1000});
 assert.equal(playbackProgress({duration:'600000',viewOffset:''}),null);
 assert.equal(playbackProgress({duration:'600000',viewOffset:false}),null);
});
