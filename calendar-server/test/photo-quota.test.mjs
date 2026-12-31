import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';

test('photo storage quotas migrate, inherit invitations, enforce bytes and persist securely',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'dx-photo-quota-'));
 const password=randomBytes(24).toString('hex');
 const encryptionKey=randomBytes(32).toString('hex');
 const origin='https://dashboard.test';
 let server;
 async function launch(){
  const socket=net.createServer();
  await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
  const port=socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  const child=spawn(process.execPath,[new URL('../server.js',import.meta.url).pathname],{env:{...process.env,PORT:String(port),PUBLIC_URL:origin,CALENDAR_DATA_FILE:join(dir,'store.enc'),CALENDAR_ENCRYPTION_KEY:encryptionKey,CALENDAR_ADMIN_PASSWORD:'',CALENDAR_ADMIN_USERNAME:'admin'},stdio:['ignore','pipe','pipe']});
  let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
  server={close:()=>new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once('exit',resolve);child.kill()})};
  for(let i=0;i<100&&!logs.includes('Calendar Connect listening');i++){if(child.exitCode!==null)throw Error('Test server exited');await new Promise(r=>setTimeout(r,30))}
  assert.match(logs,/Calendar Connect listening/);
  const req=async(route,{method='GET',cookie,headers={},body,rawBody,binary=false,status=200}={})=>{
   const r=await fetch('http://127.0.0.1:'+port+route,{method,headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...headers},...(rawBody!==undefined?{body:rawBody}:body!==undefined?{body:JSON.stringify(body)}:{})});
   const data=binary?Buffer.from(await r.arrayBuffer()):await r.json();assert.equal(r.status,status,route);
   return {data,cookie:r.headers.get('set-cookie')?.split(';')[0]};
  };
  return {req,logs};
 }
 try{
  let {req,logs}=await launch();
  const setupCode=logs.match(/FIRST SETUP CODE: (\S+)/)[1];
  const {cookie:admin}=await req('/setup',{method:'POST',body:{username:'asis85',password,setupCode}});
  const MiB=1048576,quotaDefault=500*MiB;
  const lib=async cookie=>(await req('/photo-library',{cookie})).data;
  const directory=async()=>(await req('/users',{cookie:admin})).data.users;
  const patch=async(id,limitBytes,cookie=admin,status=200)=>req('/users/'+id+'/photo-quota',{method:'PATCH',cookie,body:{limitBytes},status});
  const invite=async(photoQuotaBytes,role='user')=>(await req('/invites',{method:'POST',cookie:admin,body:{role,...(photoQuotaBytes===undefined?{}:{photoQuotaBytes})},status:201})).data;
  const register=async(username,inv)=>req('/register',{method:'POST',body:{username,password,invite:inv.code,photoQuotaBytes:null}});
  assert.equal((await lib(admin)).limits.bytes,null);
  const guest=await register('guest',await invite(undefined));
  const unlimited=await register('unlimited-guest',await invite(null));
  const custom=await register('custom-guest',await invite(1024*MiB));
  const g=guest.cookie,id=guest.data.user.id;
  assert.equal((await lib(g)).limits.bytes,quotaDefault);
  assert.equal((await lib(unlimited.cookie)).limits.bytes,null);
  assert.equal((await lib(custom.cookie)).limits.bytes,1024*MiB);
  const outstanding=await invite(undefined);
  // Simulate a previous-version encrypted database with no quota policy marker.
  await server.close();
  const store=join(dir,'store.enc'),key=Buffer.from(encryptionKey,'hex');
  const encrypted=Buffer.from(await readFile(store,'utf8'),'base64');
  const dec=createDecipheriv('aes-256-gcm',key,encrypted.subarray(0,12));dec.setAuthTag(encrypted.subarray(12,28));
  const old=JSON.parse(Buffer.concat([dec.update(encrypted.subarray(28)),dec.final()]).toString());
  delete old.settings.photoQuotaPolicyVersion;delete old.users.admin.photoQuotaBytes;
  const iv=randomBytes(12),enc=createCipheriv('aes-256-gcm',key,iv);
  const bytes=Buffer.concat([enc.update(JSON.stringify(old)),enc.final()]);
  await writeFile(store,Buffer.concat([iv,enc.getAuthTag(),bytes]).toString('base64'));
  ({req}=await launch());
  assert.equal((await lib(admin)).storage.mode,'unlimited');
  assert.equal((await lib(g)).storage.mode,'default');
  assert.equal((await lib((await register('legacy-invite',outstanding)).cookie)).limits.bytes,quotaDefault);
  await patch(id,null,g,403);await patch('admin',null,g,403);
  await req('/users',{cookie:g,status:403});
  await req('/invites',{method:'POST',cookie:g,body:{photoQuotaBytes:null},status:403});
  await patch('__proto__',null,admin,404);
  for(const value of [-1,1.5,'unlimited',{},true,Number.MAX_SAFE_INTEGER+1,undefined]){
   await patch(id,value,admin,400);
   if(value!==undefined)await req('/invites',{method:'POST',cookie:admin,body:{photoQuotaBytes:value},status:400});
  }
  const jpeg=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAADAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwBKKKK+qPgj/9k=','base64');
  const distinct=n=>Buffer.concat([jpeg.subarray(0,-2),Buffer.from([0xff,0xfe,0,3,n]),jpeg.subarray(-2)]);
  const create=async(name,cookie=g)=>(await req('/photo-library/albums',{method:'POST',cookie,body:{name}})).data.albumId;
  const first=await create('First'),second=await create('Second'),ownAlbum=await create('Owner',admin);
  const upload=(album,rawBody=jpeg,status=200,cookie=g)=>req('/photo-library/albums/'+album+'/photos',{method:'POST',cookie,headers:{'Content-Type':'image/jpeg'},rawBody,status});
  await patch(id,jpeg.length);
  const result=(await upload(first)).data,photo=result.photos[0].id;
  assert.equal(result.bytes,jpeg.length);assert.equal(result.storage.usedBytes,jpeg.length);
  assert.equal((await upload(second)).data.bytes,jpeg.length);
  await upload(first,distinct(1),409);
  await upload(ownAlbum,distinct(1),200,admin);
  assert.equal((await directory()).find(u=>u.id===id).photoStorage.usedBytes,jpeg.length);
  await patch(id,0);assert.equal((await lib(g)).storage.overLimit,true);
  assert.equal((await upload(second)).data.photos.length,1);
  await req('/photo-library/albums/'+first+'/photos/'+photo,{method:'DELETE',cookie:g});
  assert.equal((await lib(g)).bytes,jpeg.length);
  await req('/photo-library/albums/'+second+'/photos/'+photo,{method:'DELETE',cookie:g});
  assert.equal((await lib(g)).bytes,0);
  await upload(first,jpeg,409);
  await patch(id,distinct(1).length);
  const two=await Promise.all([fetchUpload(1),fetchUpload(2)]);
  assert.deepEqual(two.sort(),[200,409]);
  async function fetchUpload(n){
   try{await upload(first,distinct(n));return 200}catch(e){assert.equal(e.actual,409);return 409}
  }
  await patch(id,null);await upload(first,distinct(3));assert.equal((await lib(g)).photos.length,2);
  await patch(id,'default');assert.equal((await lib(g)).limits.bytes,quotaDefault);
  await patch('admin','default');assert.equal((await lib(admin)).limits.bytes,quotaDefault);
  await patch(custom.data.user.id,2048*MiB);
  await server.close();({req}=await launch());
  assert.equal((await lib(admin)).storage.mode,'default');
  assert.equal((await lib(g)).storage.mode,'default');
  assert.equal((await lib(custom.cookie)).limits.bytes,2048*MiB);
  assert.equal((await lib(unlimited.cookie)).limits.bytes,null);
  await patch('admin',null);
 }finally{if(server)await server.close();await rm(dir,{recursive:true,force:true})}
});
