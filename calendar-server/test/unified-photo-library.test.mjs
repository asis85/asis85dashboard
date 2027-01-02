import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {AsyncLocalStorage} from 'node:async_hooks';
import {installPhotoLibrary,parseSharedAlbum,validateWidgetAlbumIds,widgetAlbumManifest} from '../photo-library.mjs';

test('linked album validation and manifest',()=>{
 assert.equal(parseSharedAlbum('https://photos.icloud.com/shared/album/Album12345'),'Album12345');
 assert.equal(parseSharedAlbum('https://www.icloud.com/sharedalbum/#Album12345'),'Album12345');
 for(const unsafe of ['http://photos.icloud.com/shared/album/Album12345','https://example.com/shared/album/Album12345','https://photos.icloud.com.evil.test/shared/album/Album12345'])assert.equal(parseSharedAlbum(unsafe),'');
 assert.throws(()=>validateWidgetAlbumIds(['not-an-id']));
 assert.throws(()=>validateWidgetAlbumIds(['a'.repeat(24),'a'.repeat(24)]));
 assert.deepEqual(widgetAlbumManifest({albums:[],photos:[]},['a'.repeat(24)]),{albums:[],photos:[]});
});

test('photo library keeps linked albums reusable and uploaded bytes private to assigned dashboards',async()=>{
 const root=await mkdtemp(join(tmpdir(),'dx-photo-widget-')),app=express(),contexts=new AsyncLocalStorage();
 const account=id=>({id,tenant:{photoLibrary:{albums:[],photos:[]}}});
 const users={a:account('a'),b:account('b')},devices={one:{owner:'a',ids:[],frame:[]},two:{owner:'a',ids:[],frame:[]},other:{owner:'b',ids:[],frame:[]}};
 app.use(express.json());
 app.use((req,res,next)=>{
  const d=devices[req.get('X-Digitaloxide-Device-Token')],admin=users[req.get('X-Test-Admin')];
  req.owner=d?users[d.owner]:admin;req.account=admin;
  contexts.run(req.owner||users.a,next);
 });
 const state=new Proxy({},{get(_,key){return contexts.getStore().tenant[key]},set(_,key,value){contexts.getStore().tenant[key]=value;return true},deleteProperty(_,key){delete contexts.getStore().tenant[key];return true}});
 const guard=(req,res,next)=>req.account?next():res.status(401).json({error:'Sign in'});
 installPhotoLibrary(app,{state,guard,persist(){},deviceFromRequest:req=>devices[req.get('X-Digitaloxide-Device-Token')],root,key:Buffer.alloc(32,7),photoFrameFor:d=>({config:{albumIds:d.frame,albumSchedule:{enabled:false}}}),accountForId:id=>users[id],widgetSettings:(req,d)=>({photoWidgetAlbumIds:d.ids})});
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const request=(path,{admin,device,method='GET',body,jpeg}={})=>fetch(base+path,{method,headers:{...(admin?{'X-Test-Admin':admin}:{}),...(device?{'X-Digitaloxide-Device-Token':device}:{}),'Content-Type':jpeg?'image/jpeg':'application/json'},body:jpeg|| (body?JSON.stringify(body):undefined)});
 try{
  const create=(name,source='uploaded',url)=>request('/photo-library/albums',{admin:'a',method:'POST',body:{name,source,url}}).then(r=>r.json());
  const linked=await create('Family iCloud','icloud','https://photos.icloud.com/shared/album/AlbumToken123');
  const again=await create('Duplicate','icloud','AlbumToken123');
  assert.equal(linked.albumId,again.albumId);
  const invalid=await request('/photo-library/albums',{admin:'a',method:'POST',body:{name:'Invalid',source:'icloud',url:'https://example.test/album'}});
  assert.equal(invalid.status,400);
  const local=await create('Uploads'),other=await create('Private other album');
  const jpeg=Buffer.from([0xff,0xd8,0xff,0xc0,0x00,0x08,0x08,0x00,0x01,0x00,0x01,0x01,0xff,0xda,0x00,0x02,0xff,0xd9]);
  assert.equal((await request('/photo-library/albums/'+linked.albumId+'/photos',{admin:'a',method:'POST',jpeg})).status,400);
  const upload=await request('/photo-library/albums/'+local.albumId+'/photos',{admin:'a',method:'POST',jpeg});
  assert.equal(upload.status,200);const data=await upload.json(),id=data.albums.find(a=>a.id===local.albumId).photoIds[0];
  devices.one.ids=[local.albumId,linked.albumId];devices.two.ids=[other.albumId];
  const path='/dashboard-sync/widget-photo-library';
  const manifest=await request(path+'?albums='+other.albumId,{device:'one'}).then(r=>r.json());
  assert.deepEqual(manifest.albums.map(a=>a.id),devices.one.ids);assert.equal(manifest.albums[1].token,'AlbumToken123');assert.equal(manifest.photos[0].id,id);
  assert.deepEqual(Buffer.from(await (await request(path+'/'+id,{device:'one'})).arrayBuffer()),jpeg);
  assert.equal((await request(path+'/'+id,{device:'two'})).status,404);
  assert.equal((await request(path+'/'+id,{device:'other'})).status,404);
  assert.equal((await request(path)).status,401);
  assert.equal((await request(path+'?albums='+linked.albumId,{admin:'a'}).then(r=>r.json())).albums.length,1);
  assert.equal((await request(path+'?albums='+linked.albumId,{admin:'b'}).then(r=>r.json())).albums.length,0);
  devices.one.ids=[linked.albumId];assert.equal((await request(path+'/'+id,{device:'one'})).status,404);
  devices.one.frame=[linked.albumId,local.albumId];
  const frame=await request('/dashboard-sync/photo-library',{device:'one'}).then(r=>r.json());
  assert.equal(frame.albums[0].token,'AlbumToken123');assert.deepEqual(Object.keys(frame.albums[1]).sort(),['id','photoIds']);
  assert.equal((await request('/dashboard-sync/photo-library/'+id,{device:'one'})).status,200);
  assert.equal((await request('/photo-library/albums/'+linked.albumId,{admin:'a',method:'DELETE'})).status,200);
  assert.deepEqual((await request(path,{device:'one'}).then(r=>r.json())).albums,[]);
 }finally{server.close();await rm(root,{recursive:true,force:true})}
});
