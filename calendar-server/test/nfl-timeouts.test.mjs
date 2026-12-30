// Standalone public NFL feed test: no accounts, credentials or device tokens.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';

test('NFL timeout snapshots preserve zero, validate limits, and never invent missing counts',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'dx-nfl-timeouts-'));
 const socket=net.createServer();
 await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
 const port=socket.address().port;
 await new Promise(resolve=>socket.close(resolve));
 const mock=join(dir,'mock.mjs');
 await writeFile(mock,`globalThis.fetch=async url=>{
  const address=new URL(url),id=address.searchParams.get('event')||address.pathname.split('/').at(-2);
  const competitors=[{homeAway:'home',team:{id:'21',abbreviation:'PHI'},score:'21'},{homeAway:'away',team:{id:'26',abbreviation:'SEA'},score:'24'}];
  const status={type:{state:id==='5018'?'post':'in'},period:['5014','5015','5016'].includes(id)?5:id==='5017'?3:2,displayClock:'4:45'};
  const season={type:id==='5015'?3:2};
  if(address.pathname.endsWith('/scoreboard'))return Response.json({events:[{id:'5012',date:new Date().toISOString(),season,status,competitions:[{competitors,situation:{homeTimeouts:0,awayTimeouts:2}}]}]});
  const core={
   '5012':{homeTimeouts:{timeoutsRemainingCurrent:0},awayTimeouts:{timeoutsRemainingCurrent:'2'}},
   '5013':{homeTimeouts:9,awayTimeouts:false},
   '5014':{homeTimeouts:{timeoutsRemainingCurrent:2},awayTimeouts:0},
   '5015':{homeTimeouts:3,awayTimeouts:1},
   '5016':{homeTimeouts:{timeoutsRemainingCurrent:3},awayTimeouts:3},
   '5017':{homeTimeouts:null,awayTimeouts:null},
   '5018':{homeTimeouts:1,awayTimeouts:0}
  }[id];
  if(!core)throw Error('Unexpected external request: '+url);
  if(address.hostname==='sports.core.api.espn.com')return Response.json(core);
  const situation=id==='5013'?{homeTimeouts:'1',awayTimeouts:null}:{};
  return Response.json({header:{season,competitions:[{competitors,situation,status}]},drives:{current:{}}});
 };`);
 const child=spawn(process.execPath,['--import',mock,new URL('../server.js',import.meta.url).pathname],{
  env:{PATH:process.env.PATH,PORT:String(port),PUBLIC_URL:'http://localhost:'+port,CALENDAR_DATA_FILE:join(dir,'store.enc')},stdio:['ignore','pipe','pipe']
 });
 let logs='';
 child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
 try{
  for(let i=0;i<150&&!logs.includes('Calendar Connect listening');i++){
   if(child.exitCode!==null)throw Error(logs);
   await new Promise(r=>setTimeout(r,30));
  }
  assert.match(logs,/Calendar Connect listening/);
  const req=async path=>{
   const r=await fetch('http://127.0.0.1:'+port+path);
   assert.equal(r.status,200,path);return r.json();
  };
  const board=await req('/public/nfl?team=SEA');
  assert.deepEqual(board.game.timeouts,{away:2,home:0,limit:3});
  for(const [id,expected] of [
   ['5012',{away:2,home:0,limit:3}],
   ['5013',{away:null,home:1,limit:3}],
   ['5014',{away:0,home:2,limit:2}],
   ['5015',{away:1,home:3,limit:3}],
   ['5016',{away:null,home:null,limit:2}],
   ['5017',{away:null,home:null,limit:3}],
   ['5018',null]
  ]){
   const data=await req('/public/nfl/live?eventId='+id);
   assert.deepEqual(data.timeouts,expected,id);
  }
 }finally{
  if(child.exitCode===null)await new Promise(resolve=>{child.once('exit',resolve);child.kill()});
  await rm(dir,{recursive:true,force:true});
 }
});
