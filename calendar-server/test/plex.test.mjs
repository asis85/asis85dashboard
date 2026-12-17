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
