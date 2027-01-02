const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
const script = source.slice(source.indexOf('// Managed Pi displays use the native Device Control'),source.indexOf("$('close').onclick"));
function fixture(enabled, result){
 const nodes = Object.fromEntries(['settings','dlg','syncStatus'].map(id=>[id,{
  disabled:false,open:false,attributes:{},setAttribute(name,value){this.attributes[name]=value},
  showModal(){this.open=true},
 }]));
 const calls=[];
 const ctx=vm.createContext({$:id=>nodes[id],homeOSPrefs:{enabled},Date,location:{href:'/'},tab:'General',
   nativeSettingsHoldUntil:0,panel:()=>calls.push('panel'),scheduleBridge:async msg=>{calls.push(msg.op);return result}});
 vm.runInContext(script,ctx);
 return {ctx,nodes,calls};
}
(async()=>{
 const native=fixture(true,{ok:true});
 await native.nodes.settings.onclick();
 assert.deepEqual(native.calls,['open-settings']);
 assert.equal(native.nodes.dlg.open,false);
 assert.equal(native.nodes.settings.attributes['aria-label'],'Open Device Control');
 assert.ok(native.ctx.nativeSettingsHoldUntil>Date.now());
 await native.nodes.syncStatus.onclick();
 assert.deepEqual(native.calls,['open-settings','open-settings']);
 assert.equal(native.ctx.tab,'General');
 const legacy=fixture(true,null);
 await legacy.nodes.settings.onclick();
 assert.equal(legacy.ctx.location.href,'digitaloxide-settings://open');
 assert.equal(legacy.nodes.dlg.open,false);
 assert.equal(legacy.nodes.settings.disabled,false);
 const standalone=fixture(false,null);
 await standalone.nodes.settings.onclick();
 assert.equal(standalone.nodes.dlg.open,true);
 assert.deepEqual(standalone.calls,['panel']);
 standalone.nodes.syncStatus.onclick();
 assert.equal(standalone.ctx.tab,'Dashboard Sync');
 const pending=fixture(true,new Promise(resolve=>setTimeout(()=>resolve({ok:true}),20)));
 const first=pending.nodes.settings.onclick();
 await pending.nodes.settings.onclick();
 await first;
 assert.deepEqual(pending.calls,['open-settings']);
 console.log('Device settings: direct native entry, duplicate-click guard, fallback, sync entry, standalone settings and maintenance protection passed.');
})().catch(error=>{console.error(error);process.exitCode=1});
