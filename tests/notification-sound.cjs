const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'app.js'),'utf8');
const start=source.indexOf("async function playReminderSound(");
const end=source.indexOf("function hideEventReminder",start);
assert.ok(start>=0&&end>start);
const bridgeCalls=[];
let browserCalls=0;
const context={URLSearchParams, location:{search:'?dxos_sound=1'},homeOSPrefs:{enabled:true},
 isProfilePreview:false, s:{notificationVolume:'50'}, document:{hidden:false,body:{classList:{contains:()=>false}}},
 scheduleBridge:async m=>{bridgeCalls.push({...m});return null},
 window:{AudioContext:class{constructor(){browserCalls++;this.state='suspended'}close(){return Promise.resolve()}}}};
vm.createContext(context);
vm.runInContext(source.slice(start,end),context);
(async()=>{
 await context.playReminderSound('calendar');
 assert.deepEqual(bridgeCalls,[{op:'sound',event:'calendar',volume:50}]);
 assert.equal(browserCalls,0,'Native failure must not bypass mute via browser playback');
 context.s.notificationVolume='0';await context.playReminderSound('sports');assert.equal(bridgeCalls.length,1);
 context.s.notificationVolume='100';context.document.hidden=true;await context.playReminderSound('message');assert.equal(bridgeCalls.length,1);
 context.document.hidden=false;context.isProfilePreview=true;await context.playReminderSound('complete');assert.equal(bridgeCalls.length,1);
 context.isProfilePreview=false;context.location.search='';await context.playReminderSound('sports');assert.equal(browserCalls,1);
 const admin=fs.readFileSync(path.join(root,'admin.html'),'utf8');
 for(const id of ['profileNotificationVolume','profileChoreReminderSound','profileChoreCompleteSound','profileFamilyMessageSound'])assert.ok(admin.includes('id="'+id+'"'));
 console.log('Notification sound routing, mute, preview and compatibility passed');
})().catch(e=>{console.error(e);process.exitCode=1});
