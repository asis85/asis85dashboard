import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validatedConfig,defaults,sanitizeTelemetry,healthAlerts} from '../home-os-management.mjs';
test('native telemetry bounds, safe defaults and alert routing',()=>{
 assert.equal(defaults.autoInstall,false);
 assert.deepEqual(validatedConfig({...defaults}),defaults);
 for(const cfg of [{...defaults,autoInstall:'true'},{...defaults,extra:'shell'},{...defaults,maintenanceStart:'25:01'}])assert.throws(()=>validatedConfig(cfg));
 const t=sanitizeTelemetry({alpha:6,protocol:1,version:'2.0.0 Alpha 3 Trial 8',cpuTemp:86,root:{total:9*1024**3,free:123},wifiSignal:25,
  secret:'must never be returned',updates:[{time:100,status:'Promoted',detail:'private'}],recovery:[{time:100,action:'Wi-Fi reconnect requested',detail:'private'}]});
 assert.equal(t.secret,undefined);assert.equal(t.updates[0].detail,undefined);
 assert.equal(t.recovery[0].action,'Wi-Fi reconnect requested');
 assert.deepEqual(healthAlerts(t).map(x=>x.code),['temperature','root-storage','wifi']);
 assert.equal(sanitizeTelemetry({alpha:5,protocol:1,cpuTemp:999}).cpuTemp,null);
 assert.throws(()=>sanitizeTelemetry({alpha:4,protocol:1}));
});
