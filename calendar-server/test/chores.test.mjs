import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {board,due,assignments,complete} from '../chores.mjs';

test('household timezone, scheduled window, recurring chores, rotating assignment and idempotency',()=>{
 const members=[{id:'a',name:'A',active:true,color:'#123456'},{id:'b',name:'B',active:true,color:'#123456'}];
 const task={id:'t',title:'Dishes',members:['a','b'],mode:'rotate',frequency:'weekly',weekdays:[1],start:'2026-12-21',time:'17:00',points:5,approval:true};
 const d={members,tasks:[task],records:[],schedule:{enabled:true,zone:'America/Los_Angeles',times:['17:00'],minutes:2}};
 assert.equal(due(task,'2026-12-21'),true);assert.equal(due(task,'2026-12-22'),false);
 assert.equal(due({...task,frequency:'once'},'2026-12-28'),false);
 assert.equal(due({...task,frequency:'monthly',monthDay:28},'2026-12-28'),true);
 assert.deepEqual(assignments(task,'2026-12-28',members),['b']);
 const now=new Date('2026-12-22T01:00:30Z'),b=board(d,now);
 assert.equal(b.day,'2026-12-21');assert.equal(b.schedule.remaining,90);assert.equal(b.tasks[0].memberId,'a');
 assert.equal(board(d,new Date('2026-12-22T01:02:00Z')).schedule,null);
 assert.equal(board(d,now,'b').tasks.length,0);
 assert.equal(complete(d,'b','t',b.day,now),null);
 assert.equal(complete(d,'a','t','2026-12-20',now),null);
 const r=complete(d,'a','t',b.day,now);assert.equal(r.status,'pending');
 assert.equal(complete(d,'a','t',b.day,now).id,r.id);assert.equal(d.records.length,1);
});
const origin='https://dashboard.test',password='test-long-password-1234';
async function start(dir){
 const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const port=s.address().port;await new Promise(r=>s.close(r));
 const child=spawn(process.execPath,[new URL('../server.js',import.meta.url).pathname],{env:{...process.env,PORT:String(port),PUBLIC_URL:origin,CALENDAR_DATA_FILE:join(dir,'store.enc'),CALENDAR_ADMIN_PASSWORD:password,CALENDAR_ADMIN_USERNAME:'asis85'},stdio:['ignore','pipe','pipe']});
 let log='';child.stdout.on('data',x=>log+=x);child.stderr.on('data',x=>log+=x);
 for(let i=0;i<100&&!log.includes('Calendar Connect listening');i++)await new Promise(r=>setTimeout(r,30));
 assert.match(log,/Calendar Connect listening/);
 async function req(route,{method='GET',cookie,body,headers={},status=200,withOrigin=true}={}){
  const r=await fetch('http://127.0.0.1:'+port+route,{method,headers:{...(withOrigin?{Origin:origin}:{}),'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const data=await r.json();assert.equal(r.status,status,route+': '+JSON.stringify(data));return {data,cookie:r.headers.get('set-cookie')?.split(';')[0],setCookie:r.headers.get('set-cookie')};
 }
 return {req,stop:()=>new Promise(r=>{child.once('exit',r);child.kill()})};
}
test('private child sessions, scoped tenant admin, PIN-protected display completion, persistence',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'dx-chores-'));let server;
 try{
  server=await start(dir);let req=server.req;
  const admin=(await req('/login',{method:'POST',body:{username:'asis85',password}})).cookie;
  const inv=(await req('/invites',{method:'POST',cookie:admin,body:{},status:201})).data;
  const other=(await req('/register',{method:'POST',body:{username:'second',password,invite:inv.code},status:200})).cookie;
  const m=(await req('/chores/admin/members',{method:'POST',cookie:admin,body:{name:'Alex',color:'#123456',pin:'123456'},status:201})).data;
  const sibling=(await req('/chores/admin/members',{method:'POST',cookie:admin,body:{name:'Sibling',color:'#123456',pin:'0987654321'},status:201})).data;
  assert.equal(m.pinHash,undefined);assert.equal(m.sessions,undefined);
  const initial=(await req('/chores/admin',{cookie:admin})).data;const day=initial.board.day;
  const task=(await req('/chores/admin/tasks',{method:'POST',cookie:admin,body:{title:'Dishes',frequency:'daily',start:day,time:'17:00',mode:'each',members:[m.id],points:10,approval:true},status:201})).data;
  const task2=(await req('/chores/admin/tasks',{method:'POST',cookie:admin,body:{title:'Private sibling chore',frequency:'daily',start:day,time:'18:00',mode:'each',members:[sibling.id],points:5,approval:false},status:201})).data;
  assert.equal((await req('/chores/admin',{cookie:other})).data.members.length,0);
  await req('/chores/admin/members/'+m.id,{method:'PATCH',cookie:other,body:{pin:'111111'},status:404});
  await req('/chores/child/login',{method:'POST',body:{memberId:m.id,pin:'000000'},status:401});
  const child=await req('/chores/child/login',{method:'POST',body:{memberId:m.id,pin:'123456'}});
  assert.match(child.setCookie,/HttpOnly/);assert.match(child.setCookie,/Secure/);assert.match(child.setCookie,/SameSite=Strict/i);
  const me=(await req('/chores/child/me',{cookie:child.cookie})).data;assert.equal(me.tasks.length,1);assert.equal(me.members.length,1);
  await req('/chores/admin',{cookie:child.cookie,status:401});
  await req('/dashboard-sync/chores',{cookie:child.cookie,status:401});
  await req('/chores/child/complete',{method:'POST',cookie:child.cookie,body:{taskId:task2.id,day},status:409});
  await req('/chores/child/complete',{method:'POST',cookie:child.cookie,body:{taskId:task.id,day},status:403,withOrigin:false});
  const record=(await req('/chores/child/complete',{method:'POST',cookie:child.cookie,body:{taskId:task.id,day}})).data;
  assert.equal(record.status,'pending');
  assert.equal((await req('/chores/child/complete',{method:'POST',cookie:child.cookie,body:{taskId:task.id,day}})).data.id,record.id);
  assert.equal((await req('/chores/child/me',{cookie:child.cookie})).data.points,0);
  await req('/chores/admin/approve/'+record.id,{method:'POST',cookie:other,body:{},status:404});
  await req('/chores/admin/approve/'+record.id,{method:'POST',cookie:admin,body:{}});
  assert.equal((await req('/chores/child/me',{cookie:child.cookie})).data.points,10);
  const display=(await req('/dashboard-sync/display-key',{method:'POST',cookie:admin,body:{}})).data;
  const displayKey=display.displayKey||display.key;
  assert.ok(displayKey);
  const headers={'X-Digitaloxide-Display-Key':displayKey};
  assert.equal((await req('/dashboard-sync/chores',{headers,cookie:other})).data.members.length,2);
  await req('/dashboard-sync/chores/complete',{method:'POST',headers,body:{memberId:sibling.id,taskId:task2.id,day,pin:'987654'},status:401});
  await req('/dashboard-sync/chores/complete',{method:'POST',headers,body:{memberId:sibling.id,taskId:task2.id,day,pin:'0987654321'}});
  await req('/dashboard-sync/chores/complete',{method:'POST',cookie:other,body:{memberId:m.id,taskId:task.id,day,pin:'123456'},status:401});
  await server.stop();server=await start(dir);req=server.req;
  assert.equal((await req('/chores/child/me',{cookie:child.cookie})).data.points,10);
  assert.equal((await req('/dashboard-sync/chores',{headers})).data.tasks.filter(t=>t.status==='complete').length,2);
  await req('/chores/admin/members/'+m.id,{method:'PATCH',cookie:admin,body:{pin:'654321'}});
  await req('/chores/child/me',{cookie:child.cookie,status:401});
 }finally{if(server)await server.stop();await rm(dir,{recursive:true,force:true})}
});
