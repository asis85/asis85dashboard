const tickerFieldControls=[['profileTickerNames', 'stockTickerNames'], ['profileTickerSymbol', 'stockTickerSymbol'], ['profileTickerPrice', 'stockTickerPrice'], ['profileTickerDollarChange', 'stockTickerDollarChange'], ['profileTickerPercentChange', 'stockTickerPercentChange'], ['profileTickerOpen', 'stockTickerOpen'], ['profileTickerPrevious', 'stockTickerPrevious'], ['profileTickerRange', 'stockTickerRange'], ['profileTickerYearRange', 'stockTickerYearRange'], ['profileTickerCharts', 'stockTickerCharts'], ['profileTickerMarket', 'stockTickerMarket'], ['profileTickerUpdated', 'stockTickerUpdated']];
const tickerDefault=(key,settings)=>['stockTickerPrevious','stockTickerYearRange'].includes(key)?settings[key]===true:settings[key]!==false;
'use strict';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const newsCategories={top:'Top stories',local:'Local news',national:'U.S. news',world:'World',technology:'Technology',sports:'Sports',business:'Business & finance',science:'Science',entertainment:'Entertainment',travel:'Travel & cruises',gaming:'Gaming',custom:'Custom topics',rss:'Custom RSS feeds'};
const bottomChoices={stocks:['stocks'],facts:['facts'],both:['stocks','facts'],news:['news'],'stocks-news':['stocks','news'],'facts-news':['facts','news'],all:['stocks','news','facts']};
const weatherChoices=["Today's Weather",'7-Day Forecast'];
const names=['Clock','Weather','Calendar','Now Playing','MyVoyageBoard','Home Energy','Photos','Birthdays & Holidays','Stocks','Sports'];
let account=null,authMode='login';
let accountTimeZone='local',availableZones=[],timeZoneReady=false;
const adminClock=DashboardTime.create();
const commonZones={'local':'Device local time (existing behavior)','America/Los_Angeles':'Pacific Time (Los Angeles)','America/Denver':'Mountain Time (Denver)','America/Chicago':'Central Time (Chicago)','America/New_York':'Eastern Time (New York)','America/Phoenix':'Arizona (Phoenix)','America/Anchorage':'Alaska','Pacific/Honolulu':'Hawaii','UTC':'Coordinated Universal Time (UTC)'};
function zoneLabel(zone){return commonZones[zone]||String(zone).replace(/_/g,' ')}
function zoneOptions(selected,inherit=false){
 const zones=[...new Set([...Object.keys(commonZones),...availableZones,...(selected&&selected!=='inherit'?[selected]:[])])];
 return (inherit?'<option value="inherit">Use account time zone · '+esc(zoneLabel(accountTimeZone))+'</option>':'')+zones.map(z=>'<option value="'+esc(z)+'">'+esc(zoneLabel(z))+'</option>').join('');
}
function profileEffectiveZone(){const selected=profileDraft?.settings?.timeZone;return activeProfileId===defaultProfileId||!selected||selected==='inherit'?accountTimeZone:selected}
function renderTimeZoneSettings(){
 const select=$('profileTimeZone'),selected=profileDraft?.settings?.timeZone||'inherit';
 select.innerHTML=zoneOptions(selected,true);select.value=selected;select.disabled=!timeZoneReady;
 $('profileTimeZoneField').hidden=activeProfileId===defaultProfileId;
 $('profileTimeZoneHint').textContent=activeProfileId===defaultProfileId?'Default Dashboard uses the shared account time zone: '+zoneLabel(accountTimeZone):'Effective time zone: '+zoneLabel(profileEffectiveZone());
}
async function loadAccountTimeZone(){
 try{
  const start=adminClock.mono(),data=await api('/account/time-zone');
  if(typeof data.timeZone!=='string'||!Array.isArray(data.timeZones))throw Error('Time zone settings are not available yet');
  accountTimeZone=data.timeZone;availableZones=data.timeZones;adminClock.sync(data.serverTime,start);timeZoneReady=true;
  $('accountTimeZone').innerHTML=zoneOptions(accountTimeZone);$('accountTimeZone').value=accountTimeZone;
  $('accountTimeZone').disabled=false;$('accountTimeZoneSave').disabled=false;
  if(profileDraft){renderTimeZoneSettings();renderProfilePreview()}
 }catch(e){$('accountTimeZoneStatus').textContent=e.message}
}

let config=null,initialized=false,devices=[],deployedDashboardVersion='';
let activePage='overview',activeRoute='#overview',activeDeviceId='',activeDeviceSection='device';
const deviceDirty=new Set();let deviceBusy=false;
let dashboardProfiles=[],activeProfileId='',profileDraft=null,profileChanged=false,profilesLoaded=false;
let profileSelectedSlot=0;
const profilePositions=DashboardLayout.positions,defaultProfileId='__default__';
const deviceProfileId=id=>typeof id==='string'&&id.startsWith('device:');
let profileTab='layout',profileSelectSequence=0;
let draftPreviewSequence=0,previewReturnFocus=null;
let calendarState=null,calendarLists={},calendarApps={},calendarEventsStatus=null,familyCalendarStatus=null,calendarBusy=false,calendarError='';
function message(value){$('message').textContent=value||''}
async function api(route,options={}){
 const response=await fetch('/api/calendar'+route,{method:options.method||'GET',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json',...(account?{'X-Digitaloxide-Account':account.id}:{})},...(options.body!==undefined?{body:JSON.stringify(options.body)}:{}),...(options.signal?{signal:options.signal}:{})});
 const result=await response.json().catch(()=>({}));
 if(!response.ok){const err=new Error(result.error||'Server request failed: '+response.status);err.status=response.status;throw err}
 return result;
}
function loginView(show){$('loginView').hidden=!show;$('appView').hidden=show;$('logout').hidden=show}
function setAuthMode(mode){
 authMode=mode;
 $('loginTitle').textContent=mode==='register'?'Create your account':mode==='setup'?'Set up Command Center':'Sign in to Command Center';
 $('loginHint').textContent=mode==='register'?'Enter an invitation from a system administrator. Choose a username and a password of at least 16 characters.':mode==='setup'?'Find the first-time setup code in the calendar service logs. Choose a username and a password of at least 16 characters.':'Existing administrators: use username asis85 and your existing password.';
 $('inviteField').hidden=mode!=='register';$('invite').required=mode==='register';
 $('setupField').hidden=mode!=='setup';$('setupCode').required=mode==='setup';
 $('toggleRegister').hidden=mode==='setup';$('toggleRegister').textContent=mode==='register'?'Back to sign in':'Create account with invite';
 $('password').autocomplete=mode==='login'?'current-password':'new-password';
 $('loginSubmit').textContent=mode==='login'?'Sign in':'Create account';
}
function showAccount(user){
 account=user;
 $('accountBadge').textContent='● '+user.username+' · '+(user.role==='system-admin'?'System admin':'User');
 $('accountUsername').value=user.username;
 $('usersNav').hidden=user.role!=='system-admin';
}
function notifyAccountChange(){
 try{localStorage.setItem('dx-account-change',String(Date.now()));sessionStorage.removeItem('dx-calendar-lastgood')}catch{}
}
async function boot(){
 try{
  const status=await api('/status');
  if(!status.authenticated){account=null;loginView(true);setAuthMode(status.needsSetup?'setup':'login');message('Sign in to manage your dashboards.');return}
  showAccount(status.user);
  loginView(false);await Promise.all([loadDevices(),loadSettings(),loadAccountTimeZone()]);await loadProfiles();
  const calendarReturn=new URLSearchParams(location.search).get('calendar');
  if(['connected','cancelled','failed'].includes(calendarReturn)){
   navigate('services','calendars',false);
   message(calendarReturn==='connected'?'Calendar account connected. Choose how each calendar is used, then save.':calendarReturn==='cancelled'?'Calendar sign-in was cancelled. Existing connections are unchanged.':'Calendar sign-in could not complete. Try again or review the provider setup.');
   history.replaceState(null,'',location.pathname+'#services/calendars');
  }else routeFromHash();

 }catch(e){loginView(true);message('Server unavailable: '+e.message)}
}
$('toggleRegister').onclick=()=>setAuthMode(authMode==='register'?'login':'register');
$('loginForm').onsubmit=async event=>{
 event.preventDefault();$('loginSubmit').disabled=true;
 try{
  await api('/'+authMode,{method:'POST',body:{username:$('username').value,password:$('password').value,invite:$('invite').value,setupCode:$('setupCode').value}});
  notifyAccountChange();location.reload();
 }catch(e){message('Unable to continue: '+e.message)}
 finally{$('loginSubmit').disabled=false;$('password').value=''}
};
$('logout').onclick=async()=>{
 try{await api('/logout',{method:'POST',body:{}});notifyAccountChange();location.replace('/admin')}
 catch(e){message('Sign out failed: '+e.message)}
};
$('accountForm').onsubmit=async e=>{
 e.preventDefault();
 try{const result=await api('/account',{method:'PATCH',body:{username:$('accountUsername').value,password:$('accountPassword').value}});showAccount(result.user);message('Username saved.')}
 catch(e){message('Unable to update username: '+e.message)}
 finally{$('accountPassword').value=''}
};
$('accountTimeZoneForm').onsubmit=async e=>{
 e.preventDefault();if(!timeZoneReady)return;
 $('accountTimeZoneSave').disabled=true;
 try{const start=adminClock.mono(),result=await api('/account/time-zone',{method:'PUT',body:{timeZone:$('accountTimeZone').value}});accountTimeZone=result.timeZone;adminClock.sync(result.serverTime,start);renderTimeZoneSettings();if(profileDraft){updateSettingsNavigation();renderProfilePreview()}$('accountTimeZoneStatus').textContent='Saved. Inheriting displays update automatically.'}
 catch(e){$('accountTimeZoneStatus').textContent='Unable to save: '+e.message}
 finally{$('accountTimeZoneSave').disabled=false}
};
$('profileTimeZone').onchange=e=>{if(!profileDraft||activeProfileId===defaultProfileId)return;profileDraft.settings.timeZone=e.target.value;renderTimeZoneSettings();markProfileChanged()};
$('profileAccountTimeLink').onclick=()=>navigate('account','time');
let userDirectory=[],deleteUserTarget=null,deleteUserBusy=false;
let quotaTarget=null,quotaBusy=false;
const quotaAmount=n=>n===null?'Unlimited':Number.isFinite(n)?(n>=1073741824?Number((n/1073741824).toFixed(2))+' GiB':Number((n/1048576).toFixed(2))+' MiB'):'Unavailable';
function quotaText(storage){return quotaAmount(storage.usedBytes)+' used · '+(storage.limitBytes===null?'Unlimited':quotaAmount(storage.limitBytes)+' limit')+(storage.mode==='default'?' (default)':'')+(storage.overLimit?' · Over limit':'')}
function quotaProgress(storage){return storage.limitBytes===null?'':'<progress aria-label="Photo storage used" max="'+Math.max(1,storage.limitBytes)+'" value="'+Math.min(storage.usedBytes,Math.max(1,storage.limitBytes))+'"></progress>'}
function syncQuotaEditor(prefix){
 const custom=$(prefix+'Mode').value==='custom';
 $(prefix+'Custom').hidden=!custom;$(prefix+'MiB').disabled=!custom;$(prefix+'MiB').required=custom;
}
function quotaEditorValue(prefix){
 const mode=$(prefix+'Mode').value;
 if(mode==='default')return 'default';if(mode==='unlimited')return null;
 const field=$(prefix+'MiB'),value=Math.round(Number(field.value)*1048576);
 if(!field.value.trim()||!Number.isSafeInteger(value)||value<0)throw Error('Enter a valid storage limit in MiB.');
 return value;
}
async function loadUsers(){
 try{
  const data=await api('/users');userDirectory=Array.isArray(data.users)?data.users:[];
  $('userList').innerHTML=userDirectory.map(u=>'<div class="user-account-row"><div><strong>'+esc(u.username)+'</strong><small>'+(u.role==='system-admin'?'System administrator':'Standard user')+'</small>'+
   (u.photoStorage?'<div class="user-quota-usage"><small>'+esc(quotaText(u.photoStorage))+'</small>'+quotaProgress(u.photoStorage)+'</div>':'<small>Photo storage unavailable</small>')+'</div><div class="user-account-actions">'+
   (u.photoStorage?'<button type="button" data-photo-quota="'+esc(u.id)+'" aria-label="Edit photo storage for '+esc(u.username)+'">Photo storage</button>':'')+
   (u.id===account.id?'<span class="pill">Your account</span>':'<button type="button" class="danger" data-delete-user="'+esc(u.id)+'" aria-label="Delete '+esc(u.username)+'">Delete user</button>')+'</div></div>').join('')||'<p>No users found.</p>';
 }catch(e){message('Unable to load users: '+e.message)}
}
function openPhotoQuota(id){
 const target=userDirectory.find(u=>u.id===id);if(!target?.photoStorage||quotaBusy)return;
 quotaTarget=target;$('photoQuotaTitle').textContent='Photo storage · '+target.username;
 $('photoQuotaUsage').textContent=quotaText(target.photoStorage);
 $('photoQuotaMode').value=target.photoStorage.mode;
 $('photoQuotaMiB').value=target.photoStorage.mode==='custom'?target.photoStorage.limitBytes/1048576:1024;
 $('photoQuotaStatus').textContent='';syncQuotaEditor('photoQuota');$('photoQuotaDialog').showModal();
}
$('photoQuotaMode').onchange=()=>syncQuotaEditor('photoQuota');
$('inviteQuotaMode').onchange=()=>syncQuotaEditor('inviteQuota');
$('photoQuotaCancel').onclick=()=>{if(!quotaBusy)$('photoQuotaDialog').close()};
$('photoQuotaDialog').addEventListener('cancel',e=>{if(quotaBusy)e.preventDefault()});
$('photoQuotaDialog').addEventListener('close',()=>{quotaTarget=null});
$('photoQuotaForm').onsubmit=async e=>{
 e.preventDefault();if(!quotaTarget||quotaBusy)return;
 const target=quotaTarget;quotaBusy=true;$('photoQuotaSave').disabled=true;$('photoQuotaCancel').disabled=true;
 try{
  const limitBytes=quotaEditorValue('photoQuota');$('photoQuotaStatus').textContent='Saving…';
  const result=await api('/users/'+encodeURIComponent(target.id)+'/photo-quota',{method:'PATCH',body:{limitBytes}});
  if(result.user?.id!==target.id||!result.user.photoStorage)throw Error('The server did not confirm the storage limit.');
  $('photoQuotaDialog').close();message('Photo storage limit saved for '+target.username+'.');await loadUsers();
 }catch(error){$('photoQuotaStatus').textContent=error.message}
 finally{quotaBusy=false;$('photoQuotaSave').disabled=false;$('photoQuotaCancel').disabled=false}
};
function updateDeleteUserButton(){
 $('deleteUserSubmit').disabled=deleteUserBusy||!deleteUserTarget||$('deleteUserConfirm').value!==deleteUserTarget.username||!$('deleteUserPassword').value;
}
$('userList').onclick=e=>{
 const quota=e.target.closest('[data-photo-quota]');if(quota){openPhotoQuota(quota.dataset.photoQuota);return}
 const button=e.target.closest('[data-delete-user]');if(!button||deleteUserBusy)return;
 const target=userDirectory.find(u=>u.id===button.dataset.deleteUser);if(!target||target.id===account.id)return;
 deleteUserTarget=target;$('deleteUserForm').reset();
 $('deleteUserWarning').textContent='Permanently delete '+target.username+'?';
 $('deleteUserStatus').textContent='';updateDeleteUserButton();$('deleteUserDialog').showModal();$('deleteUserConfirm').focus();
};
$('deleteUserForm').addEventListener('input',updateDeleteUserButton);
$('deleteUserDialog').addEventListener('cancel',e=>{if(deleteUserBusy)e.preventDefault()});
$('deleteUserDialog').addEventListener('close',()=>{deleteUserTarget=null;$('deleteUserForm').reset();$('deleteUserStatus').textContent='';updateDeleteUserButton()});
$('deleteUserCancel').onclick=()=>{if(!deleteUserBusy)$('deleteUserDialog').close()};
$('deleteUserForm').onsubmit=async e=>{
 e.preventDefault();
 if(deleteUserBusy||!deleteUserTarget||$('deleteUserSubmit').disabled)return;
 const target=deleteUserTarget,password=$('deleteUserPassword').value;
 deleteUserBusy=true;$('deleteUserPassword').value='';$('deleteUserCancel').disabled=true;updateDeleteUserButton();$('deleteUserStatus').textContent='Deleting…';
 try{
  const result=await api('/users/'+encodeURIComponent(target.id),{method:'DELETE',body:{confirmUsername:$('deleteUserConfirm').value,password}});
  if(result.deletedId!==target.id)throw Error('The server did not confirm the deletion. Refresh the user list to check.');
  $('deleteUserDialog').close();message('Deleted '+target.username+' and their Digitaloxide household data.');await loadUsers();
 }catch(error){$('deleteUserStatus').textContent=error.message}
 finally{deleteUserBusy=false;$('deleteUserCancel').disabled=false;updateDeleteUserButton()}
};
$('inviteForm').onsubmit=async e=>{
 e.preventDefault();
 try{const photoQuotaBytes=quotaEditorValue('inviteQuota');const result=await api('/invites',{method:'POST',body:{role:$('inviteRole').value,photoQuotaBytes}});$('inviteCode').value=result.code;$('inviteQuotaResult').textContent=result.photoStorage?'Photo storage: '+quotaAmount(result.photoStorage.limitBytes)+(result.photoStorage.mode==='default'?' (default)':''):'Photo storage limit not confirmed by server.';$('inviteResult').hidden=false;message('Invitation created. Share it privately.')}
 catch(e){message('Unable to invite user: '+e.message)}
};
$('copyInvite').onclick=async()=>{try{await navigator.clipboard.writeText($('inviteCode').value);message('Invitation copied.')}catch{$('inviteCode').select();message('Copy the selected invitation code.')}};
window.addEventListener('storage',e=>{if(e.key==='dx-account-change')location.reload()});
function cleanName(input){return String(input||'').slice(0,60)}
function hdmiBehaviorCard(d){
 const dim={showDate:true,showTemperature:false,brightness:25,...d.management?.dimClock};
 const mode=d.management?.config?.sleepMode||'power-save';
 return '<h4>HDMI sleep behavior</h4>'+
 (d.management?.supported?'<label>When the screen is scheduled to sleep<select data-hdmi-mode>'+[['power-save','Power save (DPMS) — monitor may sleep'],['black','Black screen — keep HDMI active'],['night-clock','Dim clock — keep HDMI active']].map(([v,l])=>'<option value="'+v+'" '+((d.management.config?.sleepMode||'power-save')===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
 '<p class="subtle">Black screen and dim clock keep the video signal active. Touch or a key press temporarily wakes the dashboard.</p>'+
 '<div data-dim-clock '+(mode==='night-clock'?'':'hidden')+'><h4>Dim clock options</h4>'+
 '<label class="check"><input type="checkbox" data-dim-date '+(dim.showDate?'checked':'')+'> Show date</label>'+
 '<label class="check"><input type="checkbox" data-dim-temperature '+(dim.showTemperature?'checked':'')+'> Show outdoor temperature</label>'+
 '<label>Clock text brightness: <output data-dim-brightness-value>'+dim.brightness+'%</output><input type="range" min="5" max="50" step="5" value="'+dim.brightness+'" data-dim-brightness></label>'+
 '<p class="subtle">The clock shifts position periodically. After waking, two minutes of inactivity returns to Dim Clock. Brightness changes the clock text, not the monitor backlight.</p>'+
 '<p class="subtle" data-dim-support '+(d.management.telemetry?.live?.dimClock?'hidden':'')+'>These options require the updated Command Center OS native agent. You can save them now.</p></div>'+
 '<button type="button" data-device="save-hdmi-mode">Save HDMI behavior</button><p data-hdmi-feedback role="status"></p>':'<p class="subtle">HDMI behavior requires the Command Center OS native management agent (Alpha 5 or later). Connect the device to enable this setting.</p>');
}
function updateDimClockEditor(card){
 const mode=card.querySelector('[data-hdmi-mode]'),panel=card.querySelector('[data-dim-clock]');
 if(!mode||!panel)return;
 panel.hidden=mode.value!=='night-clock';
 panel.querySelector('[data-dim-brightness-value]').textContent=panel.querySelector('[data-dim-brightness]').value+'%';
}
function displayZoneOptions(selected,assigned){
 const zones=[...new Set(['local','UTC','America/Los_Angeles','America/Denver','America/Chicago','America/New_York',...(selected&&selected!=='inherit'?[selected]:[]),...availableZones,...(typeof Intl.supportedValuesOf==='function'?Intl.supportedValuesOf('timeZone'):[])])];
 return '<option value="inherit" '+(selected==='inherit'?'selected':'')+'>Use assigned dashboard time zone'+(assigned?' · '+esc(zoneLabel(assigned)):'')+'</option>'+zones.map(z=>'<option value="'+esc(z)+'" '+(z===selected?'selected':'')+'>'+esc(zoneLabel(z))+'</option>').join('');
}
function displayZoneCard(d){
 const selected=d.displayTimeZone||'inherit',assigned=d.assignedTimeZone||d.screenSchedule?.effectiveZone||d.photoFrame?.effectiveZone||accountTimeZone;
 return '<h4>Date &amp; time</h4><label>Time zone<select data-display-zone>'+displayZoneOptions(selected,assigned)+'</select></label><p class="subtle" data-display-zone-effective></p><p class="subtle">Used by the dashboard, inherited screen and photo schedules, and day/night palettes. Command Center OS local time settings and native apps may differ; existing schedule overrides are preserved.</p>';
}
function updateDisplayZoneUI(card,d=devices.find(x=>x.id===card.dataset.id)){
 if(!d)return;
 const select=card.querySelector('[data-display-zone]');if(!select)return;
 const assigned=d.assignedTimeZone||d.screenSchedule?.effectiveZone||d.photoFrame?.effectiveZone||accountTimeZone;
 if(!deviceDirty.has('settings')){select.innerHTML=displayZoneOptions(d.displayTimeZone||'inherit',assigned)}
 const zone=select.value==='inherit'?assigned:select.value;
 card.querySelector('[data-display-zone-effective]').textContent='Effective time zone: '+zoneLabel(zone);
 const scheduleZone=card.querySelector('[data-screen-zone]'),hint=card.querySelector('[data-screen-zone-hint]');
 if(scheduleZone&&hint){
   const saved=d.effectiveTimeZone||d.screenSchedule?.effectiveZone||assigned;
   if(!deviceDirty.has('schedule')&&d.screenSchedule?.schedule)scheduleZone.value=d.screenSchedule.schedule.zone;
   const selected=scheduleZone.value;
   scheduleZone.options[0].textContent='Use display time zone · '+zoneLabel(saved);
   hint.textContent=selected==='inherit'?'Schedule uses '+zoneLabel(saved)+' · configured under General':'Schedule-specific time zone: '+zoneLabel(selected);
 }
}
function screenScheduleCard(d){
 if(!d.supportsScreenSchedule)return /home-os/i.test(d.client||'')?'<p class="subtle">Daily screen schedule requires Command Center OS v1.4 or later.</p>':'';
 const remote=d.screenSchedule||{},schedule=remote.schedule||{enabled:false,wake:'06:00',sleep:'21:00',zone:'inherit'};
 const zones=[...new Set(['inherit','local','UTC','America/Los_Angeles','America/Denver','America/Chicago','America/New_York',schedule.zone,...availableZones,...(typeof Intl.supportedValuesOf==='function'?Intl.supportedValuesOf('timeZone'):[])])];
 return '<div class="screen-schedule-settings"><h3>Daily screen schedule</h3><label class="check"><input type="checkbox" data-screen-schedule-enabled '+(schedule.enabled?'checked':'')+'> Enable scheduled wake and sleep</label>'+
 '<div class="field-grid"><label>Wake at<input type="time" data-screen-wake value="'+esc(schedule.wake)+'"></label>'+
 '<label>Sleep at<input type="time" data-screen-sleep value="'+esc(schedule.sleep)+'"></label></div>'+
 '<p class="subtle"><span data-screen-zone-hint></span> <button type="button" class="back-link" data-device="general-zone">Change in General</button></p>'+
 '<details class="older-events" '+(schedule.zone!=='inherit'?'open':'')+'><summary>Advanced: schedule-specific time zone</summary><label>Time zone override<select data-screen-zone>'+zones.map(z=>'<option value="'+esc(z)+'" '+(z===schedule.zone?'selected':'')+'>'+esc(z==='inherit'?'Use display time zone':zoneLabel(z))+'</option>').join('')+'</select></label><p class="subtle">Leave inherited unless this screen schedule needs a different time zone.</p></details>'+
 '<p class="subtle">Daily hours apply only to this display. The Raspberry Pi stays connected while the screen sleeps.</p>'+
  '<button type="button" data-device="save-screen-schedule">Save screen schedule</button>'+
 '</div>';
}
const scheduleDays=[['Sun',0],['Mon',1],['Tue',2],['Wed',3],['Thu',4],['Fri',5],['Sat',6]];
const allScheduleDays=[0,1,2,3,4,5,6];
const isNativeDisplay=d=>['Apple TV','iPad'].includes(displayPlatform(d));
const legacyScheduleOnly=d=>isNativeDisplay(d)&&d.supportsProfileSchedules!==true;
function assignedDashboardName(d){return d.customDashboard?'Custom dashboard':dashboardProfiles.find(p=>p.id===d.profileId)?.name||d.profileName||'Default Dashboard'}
function defaultDashboardId(d){return d.customDashboard?'device:'+d.id:!d.profileId||d.profileId==='master'?defaultProfileId:d.profileId}
function scheduledDashboardId(d,entry){return !entry.profileId||entry.profileId==='assigned'?defaultDashboardId(d):entry.profileId==='master'?defaultProfileId:entry.profileId}
function profileDashboardUsage(id){
 if(!id)return [];
 return devices.map(d=>({device:d,assigned:defaultDashboardId(d)===id,entries:(d.controls?.layoutSchedule?.entries||[]).filter(entry=>scheduledDashboardId(d,entry)===id),enabled:d.controls?.layoutSchedule?.enabled===true})).filter(u=>u.assigned||u.entries.length);
}
function scheduleDayLabel(days=allScheduleDays){
 const values=[...days].sort((a,b)=>a-b).join(',');
 return values==='0,1,2,3,4,5,6'?'Every day':values==='1,2,3,4,5'?'Mon–Fri':values==='0,6'?'Sat–Sun':scheduleDays.filter(([,d])=>days.includes(d)).map(([label])=>label).join(', ');
}
function scheduleCopySources(d){return devices.filter(source=>source.id!==d.id&&source.controls?.layoutSchedule?.entries?.length&&(!legacyScheduleOnly(d)||source.controls.layoutSchedule.version!==2))}
function scheduleCopyCard(d){
 const sources=scheduleCopySources(d);
 if(!sources.length)return '';
 return '<details class="schedule-copy"><summary>Copy schedule from another display</summary><div class="copy-controls"><label>Source display<select data-schedule-copy-source><option value="">Choose a display…</option>'+sources.map(source=>'<option value="'+esc(source.id)+'">'+esc(source.name)+' · '+source.controls.layoutSchedule.entries.length+' time slots</option>').join('')+'</select></label><button type="button" data-device="copy-dashboard-schedule">Copy to draft</button></div><p class="subtle">Copies saved start times, days, dashboards and layout overrides. “Assigned dashboard” follows this display’s own default. Review and save to apply; the source is unchanged.</p></details>';
}
function layoutScheduleRow(entry={time:'06:00',layout:'default',profileId:'assigned',days:[0,1,2,3,4,5,6]}){
 const profile=entry.profileId||'assigned',days=entry.days||[0,1,2,3,4,5,6];
 const profiles=[{id:'assigned',name:'Assigned dashboard'},{id:'master',name:'Default Dashboard'},...dashboardProfiles];
 const options=profiles.map(p=>'<option value="'+esc(p.id)+'" '+(profile===p.id?'selected':'')+'>'+esc(p.name)+'</option>').join('');
 const preset=days.length===7?'daily':JSON.stringify([...days].sort())==='[1,2,3,4,5]'?'weekdays':JSON.stringify([...days].sort())==='[0,6]'?'weekends':'custom';
 return '<div class="layout-schedule-row" data-layout-schedule-row><label>Start time<input type="time" required data-layout-time value="'+esc(entry.time)+'"></label><label>Dashboard<select data-layout-profile>'+options+'</select></label><label>Days<select data-layout-days>'+[['daily','Every day'],['weekdays','Mon–Fri'],['weekends','Sat–Sun'],['custom','Custom days']].map(([id,name])=>'<option value="'+id+'" '+(id===preset?'selected':'')+'>'+name+'</option>').join('')+'</select></label><button type="button" data-device="remove-layout-time" aria-label="Remove time slot">Remove</button><div class="schedule-custom-days" data-layout-custom-days '+(preset==='custom'?'':'hidden')+'>'+scheduleDays.map(([name,day])=>'<label><input type="checkbox" data-layout-day value="'+day+'" '+(days.includes(day)?'checked':'')+'> '+name+'</label>').join('')+'</div><details class="schedule-advanced" '+(entry.layout!=='default'?'open':'')+'><summary>Advanced · Layout override</summary><label>Layout override<select data-layout-mode><option value="default" '+(entry.layout==='default'?'selected':'')+'>Use dashboard default</option>'+DashboardLayout.layoutNames.map(mode=>'<option value="'+mode+'" '+(mode===entry.layout?'selected':'')+'>'+esc(DashboardLayout.layouts[mode].label)+'</option>').join('')+'</select></label><p class="subtle">Leave the default to follow the dashboard you built.</p></details><div class="schedule-slot-actions"><button type="button" data-device="preview-scheduled-profile">Preview dashboard</button><button type="button" data-device="test-scheduled-profile">Test on display</button><button type="button" data-device="apply-scheduled-profile">Apply now</button></div></div>';
}
function scheduleSummary(d){
 const st=d.scheduleStatus;
 if(!st)return '<p class="subtle">The active dashboard appears after the display checks in.</p>';
 const name=e=>esc(e?.profileName||'Assigned dashboard')+' · '+esc(DashboardLayout.layouts[e?.layout]?.label||'Dashboard default');
 return '<div class="schedule-summary"><div><small>Active dashboard</small><strong>'+name(st.active)+'</strong><span class="subtle">'+(st.pending?'Waiting for display / full-screen view to finish':st.activeKnown?'Last selected by display':'Assigned dashboard until next check-in')+'</span></div><div><small>Next scheduled change</small><strong>'+(st.next?name(st.next):'No scheduled change')+'</strong><span class="subtle">'+(st.next?esc(new Date(st.next.at).toLocaleString(undefined,{...(st.zone&&st.zone!=='local'?{timeZone:st.zone}:{}),weekday:'short',hour:'numeric',minute:'2-digit'})):'')+(st.manual?' · Temporary manual selection':'')+'</span></div></div>';
}
function displayTestControls(d){
 const t=d.displayTest,active=t&&['pending','running','restoring'].includes(t.state);
 const labels={pending:'Waiting for safe display check-in',running:'Test active',restoring:'Returning to scheduled dashboard',completed:'Test complete · Schedule selected',cancelled:'Test ended',expired:'Test expired before the display was available'};
 const supported=d.supportsProfileSchedules===true&&d.online;
 return '<div class="display-test-status" data-display-test-status><div><strong>'+esc(t?labels[t.state]||'Ready to test':'Ready to test')+'</strong><span class="subtle">'+(t?esc(t.profileName):'Temporary physical display preview')+'</span>'+(t?.state==='running'?'<strong data-test-countdown>—</strong>':'')+'</div>'+(active?'<button type="button" data-device="end-dashboard-test" data-test-id="'+esc(t.id)+'">End test</button>':'')+'</div><p class="subtle">'+(supported?'A test waits for a safe check-in and returns to the current schedule automatically.':d.online?'Update this display to a compatible dashboard or native Build 37+.':'This display is offline. Browser preview is still available.')+'</p>';
}
function updateDisplayTestUI(card,d){
 const box=card.querySelector('[data-display-test-controls]');if(!box)return;
 box.innerHTML=displayTestControls(d);
 const active=d.displayTest&&['pending','running','restoring'].includes(d.displayTest.state);
 for(const button of card.querySelectorAll('[data-device="test-scheduled-profile"]'))button.disabled=!!active||!d.online||d.supportsProfileSchedules!==true;
 updateDisplayTestCountdown(card,d);
}
function updateDisplayTestCountdown(card,d){
 const output=card?.querySelector('[data-test-countdown]'),t=d?.displayTest;if(!output||!t?.endsAt)return;
 const seconds=Math.max(0,Math.ceil((t.endsAt-adminClock.now())/1000));
 output.textContent=seconds?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' remaining':'Waiting for safe return';
}
function layoutScheduleCard(d){
 if(['Apple TV','iPad'].includes(displayPlatform(d))&&d.supportsNativeLayouts!==true)return '<h3>Dashboard schedule</h3><p class="subtle">Update the Apple TV or iPad Dashboard app to Build 34 or newer and let it connect to enable automatic layout switching. Older native apps continue using Classic Grid.</p>';
 const schedule=d.controls?.layoutSchedule||{enabled:false,entries:[]};
 const legacyNative=legacyScheduleOnly(d);
 return '<section class="layout-schedule-settings" data-layout-schedule data-schedule-version="'+esc(schedule.version||1)+'"><h3>Dashboard schedule</h3><p>Choose a dashboard for each time slot. Its layout, widgets and appearance follow the Dashboard Builder.</p>'+
 (legacyNative?'<p class="subtle">Build 37 or newer is required for scheduled dashboard changes. Builds 34–36 can still use daily layout-only schedules with the assigned dashboard.</p>':'')+
 '<div class="schedule-fallback"><div><small class="subtle">Default dashboard when scheduling is off</small><br><strong>'+esc(assignedDashboardName(d))+'</strong></div><button type="button" data-device="general-zone">Change default</button></div><div data-schedule-summary>'+scheduleSummary(d)+'</div>'+
 '<label class="layout-schedule-toggle"><span class="layout-schedule-toggle-copy"><strong>Automatic dashboard switching</strong><span id="layoutScheduleDescription" data-layout-schedule-description>'+(schedule.enabled?'Follow the dashboard time slots below.':'Use the assigned default dashboard all day.')+'</span></span><span class="layout-switch-control"><input type="checkbox" role="switch" aria-label="Automatic dashboard switching" aria-describedby="layoutScheduleDescription" data-layout-schedule-enabled '+(schedule.enabled?'checked':'')+'><span class="layout-switch-track" aria-hidden="true"></span><strong data-layout-schedule-state aria-hidden="true">'+(schedule.enabled?'On':'Off')+'</strong></span></label>'+
  '<div class="schedule-test-panel"><div class="schedule-test-heading"><div><h4>Test on this display</h4><p class="subtle">Try any slot without saving or changing the schedule.</p></div><label>Test duration<select data-test-duration><option value="30">30 seconds</option><option value="60" selected>1 minute</option><option value="120">2 minutes</option><option value="300">5 minutes</option></select></label></div><div data-display-test-controls>'+displayTestControls(d)+'</div></div>'+
 '<h4>Dashboard time slots</h4><p class="subtle">Times use this display’s assigned time zone. Each change continues until the next scheduled entry, including overnight. Active full-screen views finish before switching. Apply now uses a saved entry until the next scheduled change.</p>'+
 '<div class="layout-schedule-empty" data-layout-schedule-empty '+(schedule.entries.length?'hidden':'')+'>No time slots yet. Add a start time, dashboard and days.</div>'+
 '<div class="layout-schedule-rows" data-layout-schedule-rows>'+schedule.entries.map(layoutScheduleRow).join('')+'</div>'+scheduleCopyCard(d)+'<div class="actions"><button type="button" data-device="add-layout-time">+ Add time slot</button><button type="button" class="primary" data-device="save-layout-schedule">Save dashboard schedule</button></div><p class="subtle">Changes apply only to this display after saving. Screen wake and sleep are controlled separately. <button type="button" class="back-link" data-device="open-builder">Open Dashboard Builder</button></p><p role="status" data-layout-schedule-feedback></p></section>';
}
function scheduledEntryValues(row){
 const preset=row.querySelector('[data-layout-days]').value;
 const days=preset==='daily'?[0,1,2,3,4,5,6]:preset==='weekdays'?[1,2,3,4,5]:preset==='weekends'?[0,6]:[...row.querySelectorAll('[data-layout-day]:checked')].map(i=>Number(i.value)).sort((a,b)=>a-b);
 return {time:row.querySelector('[data-layout-time]').value,profileId:row.querySelector('[data-layout-profile]').value,layout:row.querySelector('[data-layout-mode]').value,days};
}
function updateLayoutScheduleUI(card){
 const section=card?.querySelector('[data-layout-schedule]');if(!section)return;
 const enabled=section.querySelector('[data-layout-schedule-enabled]').checked;
 section.querySelector('[data-layout-schedule-state]').textContent=enabled?'On':'Off';
 section.querySelector('[data-layout-schedule-description]').textContent=enabled?'Follow the dashboard time slots below.':'Use the assigned default dashboard all day.';
 section.querySelector('[data-layout-schedule-empty]').hidden=section.querySelector('[data-layout-schedule-rows]').children.length>0;
 section.querySelector('[data-layout-schedule-feedback]').textContent='';
 const d=devices.find(d=>d.id===activeDeviceId);if(d)updateDisplayTestUI(card,d);
 for(const row of section.querySelectorAll('[data-layout-schedule-row]'))row.querySelector('[data-layout-custom-days]').hidden=row.querySelector('[data-layout-days]').value!=='custom';
}
function resetLockLabel(d){return d.controls?.factoryResetLocked===true?'Reset lock on':'Reset lock off'}
function deviceSecurityCard(d){
 const locked=d.controls?.factoryResetLocked===true;
 return '<section class="device-panel" data-device-panel="security" hidden><h3>Factory Reset</h3>'+
 '<div class="reset-policy-card"><div><strong data-reset-status>'+ (locked?'Locked':'Unlocked') +'</strong><p class="subtle" data-device-security-name>This policy applies only to '+esc(d.name)+'.</p></div>'+
 '<button type="button" class="'+(locked?'':'primary')+'" data-device="save-factory-reset">'+(locked?'Unlock Factory Reset':'Lock Factory Reset')+'</button></div>'+
 '<p class="subtle">Command Center OS (formerly Home OS) v1.6.4 and newer checks this policy online before a local factory reset. Other settings and dashboard profiles are unaffected. Changes save immediately.</p>'+
 (displayPlatform(d)!=='Home OS'?'<p class="subtle">This display is not currently identified as Command Center OS. The policy can still be saved, but only a compatible Command Center OS installation enforces it.</p>':'')+
 '<p class="device-feedback" data-reset-feedback role="status" aria-live="polite"></p><div data-security-command>'+securityCommand(d)+'</div><h4>Remove display</h4><p class="subtle">Unpairs this display from your account. It must be paired again to reconnect.</p><button type="button" data-device="remove" class="danger">Remove display</button></section>';
}
function dashboardVersionLabel(d){
 const platform=displayPlatform(d);
 if(platform==='Apple TV'||platform==='iPad')return 'Native app · separate updates';
 if(!d.dashboardVersion)return d.online?'Dashboard version unknown · refresh once to enable auto-updates':'Dashboard version unknown';
 const version='Dashboard v'+d.dashboardVersion;
 if(!d.online)return version+' · Offline';
 if(!deployedDashboardVersion)return version+' · Server version unavailable';
 if(d.dashboardVersion===deployedDashboardVersion)return version+' · Up to date';
 const status=d.dashboardUpdate?.target===deployedDashboardVersion?d.dashboardUpdate.state:'';
 const labels={'sleeping':'Waiting for wake','device-busy':'Waiting for device settings','settings':'Waiting for settings','busy':'Waiting for dashboard activity','live':'Waiting for sports or movie','checking':'Checking deployment','server-not-ready':'Waiting for server','refresh-required':'Manual refresh needed','reloading':'Refreshing'};
 return version+' · '+(labels[status]||'Update available');
}
async function loadDeployedDashboardVersion(){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
 try{const r=await fetch('/dashboard-version.json',{cache:'no-store',credentials:'same-origin',redirect:'error',signal:controller.signal});const d=await r.json();deployedDashboardVersion=r.ok&&typeof d.version==='string'&&/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(d.version)?d.version:''}catch{deployedDashboardVersion=''}finally{clearTimeout(timer)}
 $('dashboardReleaseStatus').textContent=deployedDashboardVersion?'Deployed dashboard: v'+deployedDashboardVersion:'Deployed dashboard version unavailable';
}
function deviceCard(d){
 const age=d.lastSeen?new Date(d.lastSeen).toLocaleString():'Never connected';
 const platform=displayPlatform(d),source=d.customDashboard?'custom':d.profileId||'master';
 return '<div class="device" data-id="'+esc(d.id)+'"><div class="display-row">'+
 '<input type="checkbox" data-display-select aria-label="Select '+esc(d.name)+'" '+(selectedDisplays.has(d.id)?'checked':'')+'><span class="display-icon" aria-hidden="true">'+({iPad:'▯','Apple TV':'▣',Browser:'▱','Home OS':'▣',Other:'◇'}[platform])+'</span><div class="display-identity"><span class="device-name">'+esc(d.name)+'</span><small class="subtle">'+esc(platform==='Home OS'?'Command Center OS':platform)+(d.width&&d.height?' · '+d.width+' × '+d.height:'')+'</small><small class="subtle">'+esc(age)+(d.dashboardError?' · '+esc(d.dashboardError):'')+'</small>'+
 '<small class="subtle" data-dashboard-version>'+esc(dashboardVersionLabel(d))+'</small>'+
 '<button type="button" class="reset-lock-chip '+(d.controls?.factoryResetLocked===true?'locked':'')+'" data-device="manage-security" aria-label="Factory reset policy for '+esc(d.name)+': '+resetLockLabel(d)+'">'+resetLockLabel(d)+'</button><button type="button" class="schedule-quick-link" data-device="manage-schedule" aria-label="Dashboard schedule for '+esc(d.name)+'">Dashboard schedule'+(d.controls?.layoutSchedule?.enabled?' · On':'')+'</button></div>'+
 '<div class="device-profile"><select data-device-profile aria-label="Profile for '+esc(d.name)+'">'+profileOptions(source)+'</select><button type="button" data-device="apply-profile">Apply</button></div><div class="display-connections"><span title="Dashboard connection" class="pill '+(d.online?'online':'')+'">'+(d.online?'● Dashboard online':'○ Dashboard offline')+'</span>'+((platform==='Home OS'||d.management?.supported)?'<span class="pill '+(d.management?.online?'online':'')+'">OS agent: '+(d.management?.supported?(d.management.online?'Connected':'Not responding'):'Not reported')+'</span>':'')+'</div><button type="button" class="display-gear" data-device="manage" aria-label="Manage '+esc(d.name)+'">Manage</button></div>'+
 '</div>';
}
let deviceEditGeneration=0;
const deviceSections=[['device','General'],['appearance','Appearance'],['layout-schedule','Dashboard schedule'],['schedule','Screen schedule'],['photo-frame','Photo Frame'],['health','Health & Monitoring'],['updates','Software Updates'],['management','System Management'],['security','Security']];
const osSections=['health','updates','management'];
function deviceReadabilityHTML(d){
 const c=d.controls||{},modes=[['standard','Standard (original text sizes)'],['close','Up close (3 ft)'],['room','Across the room (7 ft)'],['far','Far away (12 ft)'],['custom','Custom distance']];
 const mode=c.viewingDistance||'standard',feet=c.viewingDistanceFeet||7,inches=c.viewingScreenInches||0,scale=c.displayTextScale||100;
 return '<h4>Text size &amp; viewing distance</h4><label>Viewing distance<select data-readability="viewingDistance">'+modes.map(([v,l])=>'<option value="'+v+'" '+(v===mode?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
 '<label data-custom-distance>Custom distance (feet)<input type="number" data-readability="viewingDistanceFeet" min="1" max="30" step="1" value="'+feet+'"></label>'+
 '<label>Screen diagonal in inches (0 = no size adjustment)<input type="number" data-readability="viewingScreenInches" min="0" max="120" step="any" value="'+inches+'"></label>'+
 '<label>Additional text scaling<select data-readability="displayTextScale">'+[80,90,100,110,120,130,140,150,160].map(n=>'<option value="'+n+'" '+(n===scale?'selected':'')+'>'+n+'%</option>').join('')+'</select></label><p class="subtle">Applies only to this display, regardless of profile. Detailed cards adapt to viewing distance. Additional scaling applies to all cards; individual profile card scales and fit limits may override the calculated size.</p><p class="readability-estimate" data-readability-estimate></p>';
}
function calendarDeviceHTML(d){
 const c=d.controls||{},options=(field,values,def)=>values.map(([value,label])=>'<option value="'+value+'" '+(String(c[field]??def)===String(value)?'selected':'')+'>'+label+'</option>').join('');
 return '<h4>Calendar &amp; display mode</h4><p class="subtle">Controls the web or Home OS display. Native Apple apps use their existing calendar card until updated.</p>'+
 '<label>Default display mode<select data-calendar-device="calendarDisplayMode">'+options('calendarDisplayMode',[['dashboard','Standard dashboard'],['calendar','Full-screen calendar'],['rotate','Rotate dashboard and calendar'],['hybrid','Calendar + dashboard']], 'dashboard')+'</select></label>'+
 '<label>Default calendar view<select data-calendar-device="calendarView">'+options('calendarView',[['month','Month'],['week','Week'],['agenda','Agenda']],'month')+'</select></label>'+
 '<label>Rotation interval<select data-calendar-device="calendarRotateSeconds">'+options('calendarRotateSeconds',[[30,'30 seconds'],[60,'1 minute'],[120,'2 minutes'],[300,'5 minutes']],120)+'</select></label>'+
 '<label class="check"><input type="checkbox" data-calendar-device="calendarQuickAccess" '+(c.calendarQuickAccess!==false?'checked':'')+'> Show calendar quick-access button</label>';
}
function deviceCalendarValues(card){return Object.fromEntries([...card.querySelectorAll('[data-calendar-device]')].map(el=>[el.dataset.calendarDevice,el.type==='checkbox'?el.checked:el.dataset.calendarDevice==='calendarRotateSeconds'?Number(el.value):el.value]))}
function deviceReadabilityValues(card){return Object.fromEntries([...card.querySelectorAll('[data-readability]')].map(el=>[el.dataset.readability,el.dataset.readability==='viewingDistance'?el.value:Number(el.value)]))}
function updateReadabilityEditor(card){
 const values=deviceReadabilityValues(card),custom=card.querySelector('[data-custom-distance]'),diagonal=card.querySelector('[data-readability="viewingScreenInches"]');
 if(!custom||!diagonal)return;
 custom.hidden=values.viewingDistance!=='custom';diagonal.disabled=values.viewingDistance==='standard';
 const detailed=Math.round(DashboardLayout.readabilityScale(values,0,'Stocks')*100);
 card.querySelector('[data-readability-estimate]').textContent='Calculated detailed-card text size: '+detailed+'% · Clock and Today’s Weather: '+values.displayTextScale+'% (before profile overrides and fitting)';
}
const osCommands=[['restart-chromium','Restart Chromium'],['restart-os','Restart Command Center OS'],['shutdown','Shut down'],['factory-reset','Factory reset'],['check-updates','Check signed OS updates'],['install-update','Install signed OS update']];
const commandPending=c=>['queued','dispatched','accepted','started'].includes(c?.state);
const commandText=c=>{
 if(!c)return 'No remote command';
 const label=osCommands.find(([action])=>action===c.action)?.[1]||'Device command';
 const outcomes={'chromium-healthy':'Chromium restarted — dashboard healthy','reboot-observed':'Command Center OS reboot confirmed','check-available':'Signed update available','check-current':'No newer signed update','check-failed':'Signed update check failed','update-promoted':'Update promoted to default slot','update-rolled-back':'Update rolled back','update-failed':'Update failed or refused'};
 const states={queued:'Queued',dispatched:'Delivered to native agent',accepted:'Accepted by native agent',started:'Started — awaiting confirmation',completed:'Completed',failed:'Failed',refused:'Refused',expired:'Expired before delivery','outcome-unknown':'Result not confirmed'};
 return label+' · '+(outcomes[c.result]||states[c.state]||'Unknown');
};
const healthLabels={temperature:'High temperature','root-storage':'OS storage low','shared-storage':'Shared storage low',wifi:'Weak Wi-Fi',undervoltage:'Power undervoltage',network:'Network disconnected',dashboard:'Dashboard unresponsive'};
const gib=v=>v? (v.free/1073741824).toFixed(1)+' / '+(v.total/1073741824).toFixed(1)+' GiB free':'Unavailable';
const displayOSVersion=t=>{const match=/^(2\.0\.0) Alpha \d+ Trial (\d+)$/.exec(t.version||'');return match&&t.alpha?match[1]+' · Alpha '+t.alpha+' · Sequence '+match[2]:t.version||(t.alpha?'Alpha '+t.alpha:'Unknown')};
const statusContact=d=> {
 const m=d.management||{};
 return '<div class="connection-line"><span class="pill '+(m.online?'online':'')+'">OS agent: '+(m.online?'Connected':m.supported?'Not responding':'Not reported')+'</span><span class="pill '+(d.online?'online':'')+'">Dashboard browser: '+(d.online?'Connected':'Offline')+'</span></div><p class="subtle">Last OS contact: '+esc(m.lastSeen?new Date(m.lastSeen).toLocaleString():'Never')+(m.online?'':' · Last reported values')+'</p>';
};
const slotFields=t=>[['Command Center OS',displayOSVersion(t)],['Active slot',t.active?(t.active===t.stable&&!t.trial?t.active+' · Default':t.active+' · Trial'):'Unknown'],['Slot A',t.slots?.A||'Unknown'],['Slot B',t.slots?.B||'Unknown']];
const statusFields=items=>'<div class="field-grid">'+items.map(([k,v])=>'<div><span class="subtle">'+esc(k)+'</span><p><strong>'+esc(v)+'</strong></p></div>').join('')+'</div>';
function healthSlotCards(d){
 const m=d.management||{},t=m.telemetry||{};
 if(!['A','B'].includes(t.active)&&!['A','B'].includes(t.stable)&&!t.slots?.A&&!t.slots?.B)return '';
 const cards=['A','B'].map(slot=>{
  const active=t.active===slot,stable=t.stable===slot,version=t.slots?.[slot],sequence=/^(2\.0\.0 Alpha \d+) Trial (\d+)$/.exec(version||'');
  let role='Role unknown',tone='';
  if(active){
   role=t.trial?'Active · Trial':stable?'Active · Default':'Active';
   tone=t.trial?'trial':'active';
  }else if(version==='Incomplete'){role='Incomplete';tone='trial'}
  else if(stable){role=t.trial?'Default · Rollback':'Default'}
  else if(t.busy&&['A','B'].includes(t.active)){role='Maintenance';tone='trial'}
  else if(['A','B'].includes(t.active)&&version){role='Standby'}
  if(!m.online)tone='';
  return '<div class="os-slot-card'+(tone?' '+tone:'')+'" data-health-slot="'+slot+'"><span class="subtle">Slot '+slot+'</span><strong class="os-slot-version">'+esc(sequence?'Sequence '+sequence[2]:version||'Unknown')+'</strong>'+
   (sequence?'<span class="subtle">'+esc(sequence[1])+'</span>':'')+'<span class="os-slot-role pill'+(tone==='active'?' online':'')+'">'+esc(role)+'</span></div>';
 }).join('');
 return '<section class="os-slot-summary" aria-label="OS partition status"><h4>OS partition status</h4>'+(!m.online?'<p class="subtle">Last reported slot status · OS agent not connected</p>':'')+'<div class="os-slot-grid">'+cards+'</div></section>';
}
const healthStatus=d=>{
 const m=d.management||{},t=m.telemetry||{};
 return statusContact(d)+healthSlotCards(d)+statusFields([['CPU temperature',t.cpuTemp==null?'Unknown':t.cpuTemp.toFixed(1)+' °C'],['Memory',t.memoryPercent==null?'Unknown':t.memoryPercent+'% used'],['Wi-Fi',t.wifiSignal==null?'Unknown':t.wifiSignal+'%'],['Uptime',t.uptime==null?'Unknown':Math.floor(t.uptime/3600)+' h '+Math.floor(t.uptime%3600/60)+' m'],['OS storage',gib(t.root)],['Shared storage',gib(t.shared)],['Dashboard health',t.dashboard||'Unknown']])+
 '<h4>Health alerts</h4>'+(!m.online?'<p>Current OS health is unknown while the agent is not connected.</p>':m.alerts?.length?m.alerts.map(a=>'<div class="health-alert '+esc(a.severity)+'">'+esc(a.severity.toUpperCase()+': '+(healthLabels[a.code]||a.code))+'</div>').join(''):'<p>No active alerts.</p>');
};
const updateLabels={'Promoted':'Update completed — promoted to default','Trial queued':'Trial boot queued','Installing':'Installing signed update','Rolled back':'Update rolled back','Health check failed':'Health check failed','Update refused':'Update refused','Update failed':'Update failed'};
const updateTone=status=>status==='Promoted'?'success':status==='Trial queued'||status==='Rolled back'?'warning':status==='Installing'?'info':'danger';
const commandTone=c=>c?.state==='completed'?'success':['failed','refused','expired'].includes(c?.state)?'danger':c?.state==='outcome-unknown'?'warning':'info';
function historyRow(label,time,tone){return '<div class="event-row history-row"><i class="history-dot '+tone+'" aria-hidden="true"></i><div><strong>'+esc(label)+'</strong><span>'+esc(new Date(time).toLocaleString())+'</span></div></div>'}
function compactHistory(key,rows,empty){
 if(!rows.length)return '<p class="subtle">'+esc(empty)+'</p>';
 return rows.slice(0,5).join('')+(rows.length>5?'<details class="older-events" data-history-toggle="'+key+'"><summary>Show '+(rows.length-5)+' older event'+(rows.length===6?'':'s')+'</summary>'+rows.slice(5).join('')+'</details>':'');
}
function managementHistory(d){
 const m=d.management||{},t=m.telemetry||{};
 return '<details class="system-history" data-history-toggle="commands"><summary>Recent device commands ('+(m.history||[]).length+')</summary>'+compactHistory('commands-older',(m.history||[]).slice().reverse().map(x=>historyRow(commandText(x),x.updated,commandTone(x))),'No commands reported.')+'</details>'+
 '<details class="system-history" data-history-toggle="recovery"><summary>Recovery history ('+(t.recovery||[]).length+')</summary>'+compactHistory('recovery-older',(t.recovery||[]).slice().reverse().map(x=>historyRow(x.action,x.time*1000,/restored/i.test(x.action)?'success':'info')),'No recovery history reported.')+'</details>';
}
const updateStatus=d=>{
 const m=d.management||{},t=m.telemetry||{},p=t.live?.progress;
 const state=!m.online?'Last reported update status · agent not connected':t.trial?'Trial boot · awaiting confirmation':t.busy?'Maintenance in progress':t.available?'Signed update available':({'current':'Up to date','checking':'Checking…','failed':'Check failed'}[t.live?.check?.state]||'Not reported');
 return statusContact(d)+statusFields(slotFields(t))+'<div class="update-progress"><h4>'+esc(state)+'</h4><p>'+esc(t.available||'')+'</p>'+
 (p?'<strong>'+esc(p.phase)+(p.percent==null?'':' · '+p.percent+'%')+'</strong><progress aria-label="Current update phase progress" max="100" '+(p.percent==null?'':'value="'+p.percent+'"')+'></progress>'+(p.total!=null?'<p class="subtle">'+Math.round(p.done/1048576)+' / '+Math.round(p.total/1048576)+' MiB · current phase</p>':'<p class="subtle">Percentage applies to the current phase, not the entire update.</p>'):'')+
 (t.busy||t.trial?'<p class="subtle">Keep power connected. The trial must be promoted before the update is confirmed.</p>':'')+'</div><h4>Update history</h4>'+compactHistory('updates',(t.updates||[]).slice().reverse().map(x=>historyRow((updateLabels[x.status]||x.status)+(x.version?' · '+x.version:''),x.time*1000,updateTone(x.status))),'No update history reported.');
};
const managementStatus=d=>statusContact(d)+'<p class="subtle">Command Center OS · '+esc(displayOSVersion(d.management?.telemetry||{}))+'</p>';
const statusRefresh=()=>'<div class="row"><button type="button" data-device="os-refresh">Refresh status</button><span class="subtle" data-os-live>Automatic status refresh</span></div>';
const commandDescriptions={'restart-chromium':'Restart the dashboard browser without rebooting the device.','restart-os':'Perform a full device reboot.','shutdown':'Safely power down the operating system.','factory-reset':'Erase local pairing, Wi-Fi and settings.','check-updates':'Check for a newer signed OS release.','install-update':'Install the available verified signed OS update.'};
function commandButtons(actions){return '<div class="command-grid">'+osCommands.filter(([a])=>actions.includes(a)).map(([a,l])=>'<button type="button" class="command-card '+(a==='factory-reset'||a==='shutdown'?'danger':'')+'" data-device="os-command" data-os-action="'+a+'"><strong>'+esc(a==='restart-chromium'?'Restart dashboard browser':l)+'</strong><small>'+esc(commandDescriptions[a])+'</small></button>').join('')+'</div>'}
const commandSection=(d,update)=>'<div class="management-card"><h4>'+(update?'Signed update commands':'Device commands')+'</h4>'+commandButtons(update?['check-updates','install-update']:['restart-chromium','restart-os','shutdown'])+'<p class="subtle">Commands require confirmation; protected actions ask for your current account password.</p><p class="command-result" data-os-command-status role="status" aria-live="polite">'+esc(commandText(d.management?.command))+'</p><p data-os-feedback role="status"></p></div>';
function securityCommand(d){return d.management?.supported?'<div class="management-card danger-zone"><h4>Remote factory reset</h4><p class="subtle">Requires your account password and an unlocked factory reset policy.</p>'+commandButtons(['factory-reset'])+'<p data-os-command-status role="status">'+esc(commandText(d.management?.command))+'</p><p data-os-feedback role="status"></p></div>':''}
function healthPanel(d){return '<section class="device-panel" data-device-panel="health" hidden><h3>Health &amp; Monitoring</h3><div data-health-status>'+healthStatus(d)+'</div>'+statusRefresh()+'<h4>Health history</h4><label>Time range<select data-health-range><option value="1h">Last hour</option><option value="24h" selected>Last 24 hours</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option></select></label><p class="subtle">Readings are collected after this release is deployed. Gaps mean no readings were received. Update, reboot and alert markers appear on each graph.</p><div data-health-graphs aria-live="polite">Loading health history…</div></section>'}
function updatesPanel(d){return '<section class="device-panel" data-device-panel="updates" hidden><h3>Software Updates</h3><div data-update-status>'+updateStatus(d)+'</div>'+statusRefresh()+(d.management?.supported?commandSection(d,true):'<p class="subtle">A compatible OS agent must connect before remote updates are available.</p>')+'</section>'}
function managementPanel(d){
 const m=d.management||{},c=m.config||{};
 const opts=(key,options)=>'<select data-mgmt="'+key+'">'+options.map(([v,label])=>'<option value="'+v+'" '+(c[key]===v?'selected':'')+'>'+label+'</option>').join('')+'</select>';
 const check=(key,label)=>'<label class="check"><input type="checkbox" data-mgmt="'+key+'" '+(c[key]?'checked':'')+'> '+label+'</label>';
 return '<section class="device-panel" data-device-panel="management" hidden><h3>System Management</h3><div data-os-status>'+managementStatus(d)+'</div>'+statusRefresh()+
 (m.supported?commandSection(d,false)+
 '<div class="management-card"><h4>Reliability &amp; recovery</h4><label>Health alerts'+opts('alertMode',[['admin','Admin only'],['critical','Admin and critical display alerts'],['all','Admin and all display alerts']])+'</label>'+
 check('networkRecovery','Recover disconnected Wi-Fi using the last saved network')+'</div>'+
 '<div class="management-card"><h4>Maintenance window</h4>'+check('maintenanceEnabled','Enable daily maintenance window')+
 '<div data-maintenance-options '+(c.maintenanceEnabled?'':'hidden')+'><div class="field-grid"><label>Start<input type="time" data-mgmt="maintenanceStart" value="'+esc(c.maintenanceStart||'02:00')+'"></label><label>End<input type="time" data-mgmt="maintenanceEnd" value="'+esc(c.maintenanceEnd||'04:00')+'"></label></div>'+
 check('autoInstall','Automatically install verified signed updates in the maintenance window')+'</div>'+
 '<p class="subtle">Maintenance uses the display time zone. Automatic installation requires an idle, healthy dashboard.</p><button type="button" data-device="os-save" class="primary">Save management settings</button><p data-management-feedback role="status"></p></div>':'<p class="subtle">Connect a compatible OS agent for remote commands.</p>')+
 '<div class="management-card"><h4>System history</h4><div data-management-history>'+managementHistory(d)+'</div></div></section>';
}
const frameDefaults={enabled:false,weekdays:[0,1,2,3,4,5,6],start:'18:00',end:'22:00',weekendStart:'18:00',weekendEnd:'22:00',zone:'inherit',interval:30,fit:'contain',order:'random',clock:true,date:true,temperature:false,format:'inherit',position:'bottom-left',size:100,shade:true,interruptSports:true,interruptPlex:true,offlineCache:false,includeIcloud:true,albumIds:[],cacheLimit:250,albumSchedule:{enabled:false,start:'18:00',end:'22:00',includeIcloud:false,albumIds:[]}};
function photoFramePanel(d){
 const c={...frameDefaults,...d.photoFrame?.config},native=['iPad','Apple TV'].includes(displayPlatform(d));
 if(native)return '<section class="device-panel" data-device-panel="photo-frame" hidden><h3>Photo Frame</h3><p class="subtle">This feature requires the web dashboard or Command Center OS. Native Apple apps receive separate updates.</p></section>';
 const check=(k,label)=>'<label class="check"><input type="checkbox" data-frame="'+k+'" '+(c[k]?'checked':'')+'> '+label+'</label>';
 const options=(k,label,values)=>'<label>'+label+'<select data-frame="'+k+'">'+values.map(([v,l])=>'<option value="'+esc(v)+'" '+(String(c[k])===String(v)?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>';
 const time=(k,label)=>'<label>'+label+'<input type="time" data-frame="'+k+'" value="'+esc(c[k])+'"></label>';
 const zones=[...new Set(['inherit','local','UTC',c.zone,...availableZones,...(typeof Intl.supportedValuesOf==='function'?Intl.supportedValuesOf('timeZone'):[])])];
 return '<section class="device-panel" data-device-panel="photo-frame" hidden><h3>Photo Frame</h3>'+
 '<p class="subtle">Choose uploaded albums, the iCloud Shared Album from the assigned profile, or both. Screen sleep takes priority. You can also start photo mode manually from the display header.</p>'+
 check('enabled','Enable scheduled photo frame')+'<div class="row">'+['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day,i)=>'<label class="check"><input type="checkbox" data-frame-day="'+i+'" '+(c.weekdays.includes(i)?'checked':'')+'> '+day+'</label>').join('')+'</div>'+
 '<div class="field-grid">'+time('start','Weekday start')+time('end','Weekday end')+time('weekendStart','Weekend start')+time('weekendEnd','Weekend end')+'</div>'+
 options('zone','Time zone',zones.map(z=>[z,z==='inherit'?'Use display time zone':zoneLabel(z)]))+
 '<h4>Photo sources</h4>'+check('includeIcloud','Include profile’s iCloud Shared Album')+'<div data-library-choices></div>'+
 '<h4>Alternate daily album schedule</h4><label class="check"><input type="checkbox" data-library-schedule '+(c.albumSchedule.enabled?'checked':'')+'> Use different albums during a daily time window</label><div class="field-grid"><label>Start<input type="time" data-library-start value="'+esc(c.albumSchedule.start)+'"></label><label>End<input type="time" data-library-end value="'+esc(c.albumSchedule.end)+'"></label></div><label class="check"><input type="checkbox" data-library-icloud '+(c.albumSchedule.includeIcloud?'checked':'')+'> Include iCloud during this window</label><div data-library-alternate></div><p class="subtle">The alternate selection replaces the normal selection during this time window, while Photo Frame is active.</p>'+
 '<h4>Offline photo storage</h4>'+options('cacheLimit','Uploaded photo cache limit',[[100,'100 MiB'],[250,'250 MiB'],[500,'500 MiB']])+'<div class="library-sync" data-library-sync>Waiting for display sync status.</div><p class="subtle">Uploaded photos synchronize once and are reused from local storage where supported. Select only the albums this display should keep.</p>'+
 '<h4>Slideshow</h4><div class="field-grid">'+options('interval','Photo rotation',[10,20,30,60,300].map(n=>[n,n<60?n+' seconds':n/60+' minute'+(n>60?'s':'')]))+options('order','Photo order',[['random','Random'],['sequential','Album order'],['newest','Newest uploads first']])+options('fit','Photo scaling',[['contain','Fit entire photo'],['cover','Fill screen']])+'</div>'+
 '<h4>Clock & date</h4>'+check('clock','Show time')+check('date','Show date')+check('temperature','Show outdoor temperature')+
 '<div class="field-grid">'+options('format','Time format',[['inherit','Use display format'],['12','12-hour'],['24','24-hour']])+options('position','Overlay position',[['top-left','Top left'],['top-right','Top right'],['bottom-left','Bottom left'],['bottom-right','Bottom right'],['center','Center']])+options('size','Text size',[[60,'Small'],[80,'Medium'],[100,'Large'],[130,'Extra large'],[160,'Largest']])+'</div>'+check('shade','Show translucent background')+
 '<div data-frame-preview style="position:relative;overflow:hidden;aspect-ratio:16 / 9;background:linear-gradient(145deg,#173f52,#10202e 55%,#31505d);border:1px solid #39516a;border-radius:12px"><span style="position:absolute;inset:0;display:grid;place-content:center;color:#a9c5d2;font-size:14px">Photo preview</span><div data-frame-preview-info style="position:absolute;color:white;padding:8px 12px;max-width:90%;text-shadow:0 1px 4px #000"><strong data-frame-preview-clock style="display:block"></strong><span data-frame-preview-date style="display:block"></span><span data-frame-preview-temp style="display:block"></span></div></div>'+
 '<h4>Interruptions</h4>'+check('interruptSports','Allow live sports to interrupt photo mode')+check('interruptPlex','Allow Plex to interrupt photo mode')+check('offlineCache','Cache iCloud photos when supported')+
 '<p class="subtle">Scheduled messages and calendar reminders remain available. Tap the photo or press Enter or Escape to return to the dashboard for two minutes. iCloud caching is limited to 12 readable images; some providers restrict caching. Uploaded albums use the separate storage limit above.</p>'+
 '<button type="button" class="primary" data-device="save-photo-frame">Save photo frame</button><p data-frame-feedback role="status"></p></section>';
}
function frameFormValues(card){
 const config={...frameDefaults};
 for(const el of card.querySelectorAll('[data-frame]'))config[el.dataset.frame]=el.type==='checkbox'?el.checked:['interval','size','cacheLimit'].includes(el.dataset.frame)?Number(el.value):el.value;
 const device=devices.find(d=>d.id===card.dataset.id),stored={...frameDefaults,...device?.photoFrame?.config};
 const list=(attr,fallback)=>card.querySelector('[data-library-loaded]')?[...card.querySelectorAll('['+attr+']:checked')].map(el=>el.value):fallback;
 config.albumIds=list('data-library-album',stored.albumIds);
 config.albumSchedule={enabled:card.querySelector('[data-library-schedule]')?.checked||false,start:card.querySelector('[data-library-start]')?.value||'18:00',end:card.querySelector('[data-library-end]')?.value||'22:00',includeIcloud:card.querySelector('[data-library-icloud]')?.checked||false,albumIds:list('data-library-alt-album',stored.albumSchedule.albumIds)};
 config.weekdays=[...card.querySelectorAll('[data-frame-day]:checked')].map(el=>Number(el.dataset.frameDay));
 return config;
}
function updateFramePreview(card){
 const box=card.querySelector('[data-frame-preview-info]');if(!box)return;
 const c=frameFormValues(card),now=new Date(),zone=c.zone==='inherit'?devices.find(d=>d.id===card.dataset.id)?.photoFrame?.effectiveZone:c.zone;
 const opts=zone&&zone!=='local'&&zone!=='inherit'?{timeZone:zone}:{};
 const clock=box.querySelector('[data-frame-preview-clock]'),date=box.querySelector('[data-frame-preview-date]'),temp=box.querySelector('[data-frame-preview-temp]');
 clock.textContent=c.clock?now.toLocaleTimeString('en-US',{...opts,hour:'numeric',minute:'2-digit',hour12:c.format!=='24'}):'';
 date.textContent=c.date?now.toLocaleDateString('en-US',{...opts,weekday:'long',month:'long',day:'numeric'}):'';
 temp.textContent=c.temperature?'72° (sample)':'';
 box.style.background=c.shade?'#0009':'transparent';box.style.borderRadius='8px';box.style.fontSize=(c.size*.13)+'px';clock.style.fontSize='2em';
 box.style.top=c.position.startsWith('top')?'4%':c.position==='center'?'50%':'auto';box.style.bottom=c.position.startsWith('bottom')?'4%':'auto';
 box.style.left=c.position.endsWith('left')?'4%':c.position==='center'?'50%':'auto';box.style.right=c.position.endsWith('right')?'4%':'auto';
 box.style.transform=c.position==='center'?'translate(-50%,-50%)':'none';box.style.textAlign=c.position==='center'?'center':c.position.endsWith('right')?'right':'left';
}

function deviceEditor(d){
 const platform=displayPlatform(d);
 return '<div class="device-detail" data-id="'+esc(d.id)+'"><div class="workspace-head"><div><button type="button" class="back-link" data-device="close">← All displays</button><h2 data-device-title>'+esc(d.name)+'</h2><p>'+esc(platform==='Home OS'?'Command Center OS':platform)+' · <span data-device-online>'+(d.online?'Online':'Offline')+'</span></p><p data-dashboard-version>'+esc(dashboardVersionLabel(d))+'</p></div><span class="pill" data-device-dirty>Saved settings</span></div>'+
 '<nav class="workspace-tabs device-tabs" aria-label="Display settings sections">'+deviceSections.filter(([key])=>!osSections.includes(key)||platform==='Home OS'||d.management?.supported).map(([key,label])=>'<button type="button" data-device="section" data-device-section="'+key+'" aria-pressed="'+(key==='device')+'">'+label+'</button>').join('')+'</nav>'+
 '<div class="device-editor-body">'+
 '<section class="device-panel" data-device-panel="device"><h3>Device settings</h3><label>Device name<input class="device-label" maxlength="60" value="'+esc(d.name)+'"></label><h4>Display options</h4><div class="device-actions">'+
 ['displayMode','nightClock'].map((key,i)=>'<label><input type="checkbox" data-device-option="'+key+'" '+(d.controls?.[key]?'checked':'')+'>'+['Wall mode','Clock only'][i]+'</label>').join('')+
 '</div>'+displayZoneCard(d)+'<h4>Default dashboard</h4><div class="device-profile"><select data-device-profile aria-label="Assigned profile">'+profileOptions(d.customDashboard?'custom':d.profileId||'master')+'</select><button type="button" data-device="apply-profile">Apply profile</button></div>'+
 '<h4>Local profile selection</h4>'+
 '<p class="subtle">Choose whether this display can change its default dashboard locally.</p>'+
 '<label class="check"><input type="checkbox" data-tv-option="allowLocalProfileSwitch" '+(d.controls?.allowLocalProfileSwitch===true?'checked':'')+'> Allow this screen to change its own profile</label>'+
 '<div data-local-profile-restrictions '+(d.controls?.allowLocalProfileSwitch===true?'':'hidden')+'><label class="check"><input type="checkbox" data-profile-restrict '+(Array.isArray(d.controls?.localProfileIds)?'checked':'')+'> Restrict available profiles</label>'+
 '<div class="local-profile-list" '+(Array.isArray(d.controls?.localProfileIds)?'':'hidden')+'>'+[{id:'master',name:'Default Dashboard'},...dashboardProfiles].map(p=>'<label><input type="checkbox" data-allowed-profile value="'+esc(p.id)+'" '+(!Array.isArray(d.controls?.localProfileIds)||d.controls.localProfileIds.includes(p.id)?'checked':'')+'> '+esc(p.name)+'</label>').join('')+'</div></div><div class="device-maintenance"><h4>Dashboard actions</h4><button type="button" data-device="refresh">Refresh dashboard</button></div></section>'+
 deviceSecurityCard(d)+managementPanel(d)+healthPanel(d)+updatesPanel(d)+
 '<section class="device-panel" data-device-panel="appearance" hidden><h3>Display preferences</h3><div class="device-actions">'+
 '<label><input type="checkbox" data-tv-option="compactSpacing" '+((d.controls?.compactSpacing??(/living\s*room\s*tv/i.test(d.name)))?'checked':'')+'> Reduce margins & spacing</label>'+
 '<label><input type="checkbox" data-tv-option="keepAwake" '+(d.controls?.keepAwake?'checked':'')+'> Keep browser awake (if supported)</label></div>'+
 deviceReadabilityHTML(d)+deviceAppearanceHTML(d)+calendarDeviceHTML(d)+
 '<h4>Dashboard header buttons</h4><div class="device-actions">'+
 [['showNightButton','Night'],['showFullscreenButton','Fullscreen'],['showSettingsButton','Settings']].map(([key,label])=>
 '<label><input type="checkbox" data-tv-option="'+key+'" '+(d.controls?.[key]!==false?'checked':'')+'> Show '+label+'</label>').join('')+
 '</div><p class="subtle">Hiding Settings on the display does not affect administrator access.</p></section>'+
 photoFramePanel(d)+ '<section class="device-panel" data-device-panel="layout-schedule" hidden>'+layoutScheduleCard(d)+'</section><section class="device-panel" data-device-panel="schedule" hidden>'+(screenScheduleCard(d)||'<h3>Daily screen schedule</h3><p class="subtle">This feature requires a compatible Command Center OS display.</p>')+(platform==='Home OS'||d.management?.supported?'<div data-hdmi-settings>'+hdmiBehaviorCard(d)+'</div>':'')+'</section></div>'+
 '<div class="workspace-save" data-device-footer><span class="subtle" data-device-save-hint>Changes apply only to this display.</span><button type="button" class="primary" data-device="save">Save device</button></div></div>';
}
function showDeviceSection(card,section='device'){
 if(section==='profiles')section='device';
 activeDeviceSection=card.querySelector('[data-device-section="'+section+'"]')?section:'device';
 for(const pane of card.querySelectorAll('[data-device-panel]'))pane.hidden=pane.dataset.devicePanel!==activeDeviceSection;
 for(const tab of card.querySelectorAll('[data-device-section]'))tab.setAttribute('aria-pressed',String(tab.dataset.deviceSection===activeDeviceSection));
 card.querySelector('[data-device-footer]').hidden=['security','layout-schedule','schedule','management','photo-frame','health','updates'].includes(activeDeviceSection);
 updateDeviceDirty();
}
function updateDeviceDirty(){
 const status=$('displayDetailView').querySelector('[data-device-dirty]');
 if(!status)return;
 status.textContent=deviceDirty.size?'Unsaved changes':'Saved settings';
 status.classList.toggle('unsaved',deviceDirty.size>0);
 const hint=$('displayDetailView').querySelector('[data-device-save-hint]');
 if(hint)hint.textContent=deviceDirty.has('settings')?'Unsaved device settings.':deviceDirty.has('hdmi')?'HDMI behavior must be saved in Screen schedule.':deviceDirty.has('layout-schedule')?'Save changes in Dashboard schedule.':deviceDirty.has('schedule')?'Save changes in Screen schedule.':deviceDirty.has('photo-frame')?'Save changes in Photo Frame.':deviceDirty.has('management')?'OS changes must be saved in System Management.':'Changes apply only to this display.';
}
function deviceRoute(setting){
 const [raw,requested]=String(setting||'').split('/');const section=requested==='profiles'?'device':requested;
 let id='';try{id=decodeURIComponent(raw||'')}catch{}
 return {id:devices.some(d=>d.id===id)?id:'',section:deviceSections.some(([key])=>key===section)?section:'device'};
}
function renderDisplayView(id,section){
 const detail=$('displayDetailView'),device=devices.find(d=>d.id===id);
 $('displayListView').hidden=Boolean(device);detail.hidden=!device;
 if(!device){activeDeviceId='';deviceDirty.clear();detail.replaceChildren();return}
 if(activeDeviceId!==id||!detail.firstElementChild){activeDeviceId=id;deviceDirty.clear();detail.innerHTML=deviceEditor(device);updateAppearancePreview(detail.firstElementChild,device);updateReadabilityEditor(detail.firstElementChild);updateDisplayZoneUI(detail.firstElementChild,device)}
 showDeviceSection(detail.firstElementChild,section);updateDisplayTestUI(detail.firstElementChild,device);
 updateManagementDetail(detail.firstElementChild,device);updateDisplayZoneUI(detail.firstElementChild,device);if(section==='photo-frame'){loadFrameAlbumChoices(detail.firstElementChild,device);updateLibrarySync(detail.firstElementChild,device)}updateFramePreview(detail.firstElementChild);
}
function openDisplay(id,section='device'){navigate('displays',encodeURIComponent(id)+'/'+section)}
function updateResetLockUI(card,d){
 const locked=d.controls?.factoryResetLocked===true,button=card.querySelector('[data-device="save-factory-reset"]');
 const row=[...$('devices').querySelectorAll('[data-id]')].find(el=>el.dataset.id===d.id),chip=row?.querySelector('[data-device="manage-security"]');
 if(chip){chip.textContent=resetLockLabel(d);chip.classList.toggle('locked',locked);chip.setAttribute('aria-label','Factory reset policy for '+d.name+': '+resetLockLabel(d))}
 card.querySelector('[data-reset-status]').textContent=locked?'Locked':'Unlocked';
 button.textContent=locked?'Unlock Factory Reset':'Lock Factory Reset';button.classList.toggle('primary',!locked);
}
const selectedDisplays=new Set();
function displayPlatform(d){const c=String(d.client||'').toLowerCase();if(d.supportsScreenSchedule||c==='home-os')return 'Home OS';if(/ipad|ipados/.test(c))return 'iPad';if(/tvos|apple.?tv/.test(c))return 'Apple TV';if(/browser|dashboard|web|samsung|wall-display/.test(c))return 'Browser';return 'Other'}
function profileOptions(source){return '<option value="master" '+(source==='master'?'selected':'')+'>Default Dashboard</option>'+(source==='custom'?'<option value="custom" selected>Custom dashboard</option>':'')+dashboardProfiles.map(p=>'<option value="'+esc(p.id)+'" '+(source===p.id?'selected':'')+'>'+esc(p.name)+'</option>').join('')}
function filteredDisplays(){const q=$('displaySearch').value.trim().toLowerCase(),status=$('displayStatus').value,platform=$('displayPlatform').value,sort=$('displaySort').value;return devices.filter(d=>(!q||[d.name,d.profileName,displayPlatform(d)].join(' ').toLowerCase().includes(q))&&(!status||d.online===(status==='online'))&&(!platform||displayPlatform(d)===platform)).sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):sort==='recent'?(b.lastSeen||0)-(a.lastSeen||0):Number(b.online)-Number(a.online)||a.name.localeCompare(b.name))}
function renderDevices(){
 const visible=filteredDisplays(),online=devices.filter(d=>d.online).length;
 for(const id of selectedDisplays)if(!devices.some(d=>d.id===id))selectedDisplays.delete(id);
 $('displayCounts').innerHTML=[['Total displays',devices.length,''],['Dashboard online',online,'online-count'],['Dashboard offline',devices.length-online,'']].map(([label,n,c])=>'<div>'+label+'<strong class="'+c+'">'+n+'</strong></div>').join('');
 const bulk=$('displayBulkProfile'),value=bulk.value;bulk.innerHTML=profileOptions(value||'master');
 $('devices').innerHTML=visible.length?visible.map(deviceCard).join(''):'<p>No matching displays.</p>';
 $('displaySelectAll').checked=visible.length>0&&visible.every(d=>selectedDisplays.has(d.id));
 $('displayBulkApply').disabled=!selectedDisplays.size;
 $('displayBulkApply').textContent='Apply to '+selectedDisplays.size+' selected';
}
for(const id of ['displaySearch','displayStatus','displayPlatform','displaySort'])$(id).addEventListener(id==='displaySearch'?'input':'change',renderDevices);
$('displaySelectAll').onchange=e=>{for(const d of filteredDisplays())e.target.checked?selectedDisplays.add(d.id):selectedDisplays.delete(d.id);renderDevices()};
$('page-displays').addEventListener('change',e=>{const card=e.target.closest('[data-id]');if(!card)return;if(e.target.matches('[data-tv-option="allowLocalProfileSwitch"]'))card.querySelector('[data-local-profile-restrictions]').hidden=!e.target.checked;if(e.target.matches('[data-profile-restrict]'))card.querySelector('.local-profile-list').hidden=!e.target.checked;if(e.target.matches('[data-display-select]')){const id=e.target.closest('[data-id]').dataset.id;e.target.checked?selectedDisplays.add(id):selectedDisplays.delete(id);renderDevices()}});
$('displayDetailView').addEventListener('input',e=>{if(e.target.matches('input,select')&&!e.target.matches('[data-os-password],[data-health-range],[data-device-profile],[data-schedule-copy-source],[data-test-duration]')){deviceEditGeneration++;const pane=e.target.closest('[data-device-panel]')?.dataset.devicePanel;if(e.target.closest('[data-layout-schedule]'))updateLayoutScheduleUI($('displayDetailView'));deviceDirty.add(e.target.closest('[data-layout-schedule]')?'layout-schedule':e.target.matches('[data-hdmi-mode],[data-dim-date],[data-dim-temperature],[data-dim-brightness]')?'hdmi':['schedule','management','photo-frame'].includes(pane)?pane:'settings');updateDimClockEditor($('displayDetailView'));const card=$('displayDetailView').firstElementChild;updateReadabilityEditor(card);updateDisplayZoneUI(card);const maintenance=card.querySelector('[data-maintenance-options]');if(maintenance)maintenance.hidden=!card.querySelector('[data-mgmt=maintenanceEnabled]').checked;updateDeviceDirty()}});
$('displayDetailView').addEventListener('change',e=>{if(e.target.matches('input,select')&&!e.target.matches('[data-os-password],[data-health-range],[data-device-profile],[data-schedule-copy-source],[data-test-duration]')){deviceEditGeneration++;const pane=e.target.closest('[data-device-panel]')?.dataset.devicePanel;if(e.target.closest('[data-layout-schedule]'))updateLayoutScheduleUI($('displayDetailView'));deviceDirty.add(e.target.closest('[data-layout-schedule]')?'layout-schedule':e.target.matches('[data-hdmi-mode],[data-dim-date],[data-dim-temperature],[data-dim-brightness]')?'hdmi':['schedule','management','photo-frame'].includes(pane)?pane:'settings');updateDimClockEditor($('displayDetailView'));const card=$('displayDetailView').firstElementChild;updateReadabilityEditor(card);updateDisplayZoneUI(card);const maintenance=card.querySelector('[data-maintenance-options]');if(maintenance)maintenance.hidden=!card.querySelector('[data-mgmt=maintenanceEnabled]').checked;updateDeviceDirty()}});
$('displayBulkApply').onclick=async()=>{const ids=[...selectedDisplays],source=$('displayBulkProfile').value;if(!ids.length||!confirm('Assign the chosen profile to '+ids.length+' displays? Custom layouts will be replaced. Display color overrides are retained.'))return;try{if(source==='master'){for(const id of ids)await api('/display/devices/'+encodeURIComponent(id)+'/dashboard-source',{method:'POST',body:{source:'master'}})}else await api('/dashboard-profiles/'+encodeURIComponent(source)+'/assign',{method:'POST',body:{deviceIds:ids}});selectedDisplays.clear();message('Profiles assigned.')}catch(e){message('Assignment failed: '+e.message)}finally{await loadDevices()}};
function confirmOSCommand(label,name,action){
 const dialog=$('osCommandDialog'),password=$('osCommandPassword');
 const requiresPassword=action!=='check-updates';
 $('osCommandTitle').textContent=label;
 $('osCommandDescription').textContent=label+' on '+name+'?'+(action==='factory-reset'?' This erases local pairing, Wi-Fi and settings. This cannot be undone.':'');
 $('osCommandPasswordField').hidden=!requiresPassword;password.required=requiresPassword;password.disabled=!requiresPassword;password.value='';
 dialog.returnValue='cancel';
 return new Promise(resolve=>{
  const finished=()=>{const value=dialog.returnValue==='confirm'?password.value:null;password.value='';resolve(value)};
  dialog.addEventListener('close',finished,{once:true});dialog.showModal();
 });
}
async function loadDevices(){
 try{
  const [data]=await Promise.all([api('/display/devices'),loadDeployedDashboardVersion()]);
  devices=data.devices||[];
  renderDevices();renderProfileDirectory();
  if(activeDeviceId){const current=devices.find(d=>d.id===activeDeviceId);if(!current){renderDisplayView('', 'device');if(activePage==='displays')navigate('displays')}else {const detail=$('displayDetailView').firstElementChild;if(detail){detail.querySelector('[data-device-online]').textContent=current.online?'Dashboard online':'Dashboard offline';const version=detail.querySelector('[data-dashboard-version]');if(version)version.textContent=dashboardVersionLabel(current);updateDisplayZoneUI(detail,current);if(!deviceBusy){updateResetLockUI(detail,current);updateManagementDetail(detail,current);if(!detail.querySelector('[data-appearance-editor]')?.dataset.dirty)syncDeviceAppearance(detail,current);else updateAppearancePreview(detail,current)}}}}
  if(profileDraft&&$('profileAssignmentSection').hidden)renderProfileDevices();
  updateOverview();
 }catch(e){message('Could not load devices: '+e.message)}
}
// Refresh only the open Home OS status fragment. Never replace editable
// controls, passwords, or scroll position on routine live updates.
let managementRequest=null,managementGeneration=0;
function managementActive(card){return activePage==='displays'&&(osSections.includes(activeDeviceSection)||(activeDeviceSection==='security'&&card?.querySelector('[data-security-command] [data-os-action]')))&&card&&card.dataset.id===activeDeviceId&&$('displayDetailView').firstElementChild===card&&!$('appView').hidden}
function updateManagementDetail(card,d){
 const hdmi=card.querySelector('[data-hdmi-settings]');
 if(hdmi&&d.management?.supported&&!hdmi.querySelector('[data-hdmi-mode]'))hdmi.innerHTML=hdmiBehaviorCard(d);
 const dimSupport=hdmi?.querySelector('[data-dim-support]');if(dimSupport)dimSupport.hidden=d.management?.telemetry?.live?.dimClock===true;
 const pane=card.querySelector('[data-device-panel=management]');
 if(!pane)return;
 if(d.management?.supported&&!pane.querySelector('[data-os-action]')){
  const hidden=pane.hidden;
  pane.outerHTML=managementPanel(d);
  card.querySelector('[data-device-panel=management]').hidden=hidden;
 }
 const updates=card.querySelector('[data-device-panel=updates]');
 if(d.management?.supported&&updates&&!updates.querySelector('[data-os-action]')){const hidden=updates.hidden;updates.outerHTML=updatesPanel(d);card.querySelector('[data-device-panel=updates]').hidden=hidden}
 const security=card.querySelector('[data-security-command]');if(security&&d.management?.supported&&!security.querySelector('[data-os-action]'))security.innerHTML=securityCommand(d);
 for(const [selector,render] of [['[data-os-status]',managementStatus],['[data-health-status]',healthStatus],['[data-update-status]',updateStatus],['[data-management-history]',managementHistory]]){
  const status=card.querySelector(selector);if(status){const next=render(d);if(status.renderedHTML!==next){
   const expanded=new Set([...status.querySelectorAll('[data-history-toggle][open]')].map(el=>el.dataset.historyToggle));
   status.innerHTML=next;status.renderedHTML=next;
   status.querySelectorAll('[data-history-toggle]').forEach(el=>el.open=expanded.has(el.dataset.historyToggle));
  }}
 }
 const progress=d.management?.telemetry?.live?.progress;
 const label=commandText(d.management?.command)+(progress&&d.management?.telemetry?.busy?' · '+progress.phase+(progress.percent==null?'':' '+progress.percent+'%'):'');
 card.querySelectorAll('[data-os-command-status]').forEach(el=>{if(el.textContent!==label)el.textContent=label});
 card.querySelectorAll('[data-os-action]').forEach(b=>b.disabled=!d.management?.online||d.management.telemetry?.busy||d.management.telemetry?.trial||commandPending(d.management?.command)||(b.dataset.osAction==='factory-reset'&&d.controls?.factoryResetLocked===true));
}
function invalidateManagementRefresh(){managementGeneration++;managementRequest?.abort();managementRequest=null}
async function refreshManagement(card=$('displayDetailView').firstElementChild){
 if(!managementActive(card)||deviceBusy||managementRequest||document.hidden)return;
 const generation=managementGeneration,controller=new AbortController();
 managementRequest=controller;
 const timeout=setTimeout(()=>controller.abort(),8000);
 const live=()=>card.querySelector('[data-device-panel='+activeDeviceSection+'] [data-os-live]');
 try{
  const {device}=await api('/display/devices/'+encodeURIComponent(card.dataset.id)+'/management-status',{signal:controller.signal});
  if(!managementActive(card)||generation!==managementGeneration||deviceBusy)return;
  if(!device||device.id!==card.dataset.id)throw Error('Invalid device status');
  const i=devices.findIndex(d=>d.id===device.id);if(i>=0)devices[i]=device;
  card.querySelector('[data-device-online]').textContent=device.online?'Dashboard online':'Dashboard offline';
  const version=card.querySelector('[data-dashboard-version]');if(version)version.textContent=dashboardVersionLabel(device);
  updateResetLockUI(card,device);updateManagementDetail(card,device);
  if(live())live().textContent='Live status · '+new Date().toLocaleTimeString();
 }catch(e){
  if(managementActive(card)&&generation===managementGeneration){
   if(live())live().textContent='Status unavailable · Retrying automatically';
   card.querySelectorAll('[data-os-action]').forEach(b=>b.disabled=true);
  }
 }finally{clearTimeout(timeout);if(managementRequest===controller)managementRequest=null}
}
// Render actual samples with discontinuities; markers share each graph's time axis.
const graphMetrics=[['CPU temperature','°C','#fbbf77',0,100],['Memory used','%','#65c7ff',0,100],['Wi-Fi signal','%','#63dcab',0,100],['OS storage free','%','#c4b5fd',0,100],['Shared storage free','%','#86efac',0,100]];
const markerColors={update:'#58c8f4',reboot:'#d8b4fe',offline:'#ff8296',reconnect:'#54e7ab',alert:'#fbbf77','alert-cleared':'#a9bfd2',recovery:'#93c5fd'};
const markerTypes=['update','reboot','offline','reconnect','alert','recovery','alert-cleared','other'];
const markerType=e=>markerTypes.includes(e.type)?e.type:'other';
const markerColor=type=>markerColors[type]||'#a9bfd2';
const markerTitle=events=>esc(events.map(e=>new Date(e.at).toLocaleString()+' · '+e.label+(e.detail?' · '+e.detail:'')).join('\n'));
function healthEventSymbol(type,xx,yy,events){
 const style=' fill="'+markerColor(type)+'" stroke="#0c192b" stroke-width="1.25" vector-effect="non-scaling-stroke"';
 const shape=type==='reboot'?'<path d="M0 -9 L9 0 L0 9 L-9 0 Z"'+style+'/>':
  type==='offline'?'<rect x="-7" y="-7" width="14" height="14" rx="1.5"'+style+'/>':
  '<circle r="8"'+style+'/>';
 return '<g class="health-event-symbol" data-event-type="'+type+'" transform="translate('+xx+' '+yy+')"><title>'+markerTitle(events)+'</title>'+shape+'</g>';
}
function healthGraph(h,index){
 const [name,unit,color,low,high]=graphMetrics[index],w=600,L=39,R=13,B=29,span=h.to-h.from;
 // Each event type gets its own symbol lane. Exact timestamps stay aligned with the data.
 // A reboot and reconnect at the same instant therefore never hide one another's symbol.
 const groups=new Map();
 for(const e of h.events){
  if(!Number.isFinite(e.at)||e.at<h.from||e.at>h.to)continue;
  if(!groups.has(e.at))groups.set(e.at,new Map());
  const byType=groups.get(e.at),type=markerType(e);
  if(!byType.has(type))byType.set(type,[]);
  byType.get(type).push(e);
 }
 const present=new Set([...groups.values()].flatMap(g=>[...g.keys()]));
 const lanes=markerTypes.filter(t=>present.has(t)),laneHeight=22;
 const T=15+lanes.length*laneHeight,ht=170+lanes.length*laneHeight,pw=w-L-R,ph=ht-T-B;
 const x=t=>L+Math.max(0,Math.min(1,(t-h.from)/span))*pw;
 const samples=h.samples.filter(r=>Number.isFinite(r.values?.[index]));
 const realMax=Math.max(high,...samples.map(r=>r.max?.[index]??r.values[index]));
 const realMin=Math.min(low,...samples.map(r=>r.min?.[index]??r.values[index]));
 const gy=v=>T+(1-(v-realMin)/(realMax-realMin))*ph;
 const grid=[0,.25,.5,.75,1].map(n=>{const val=realMin+(realMax-realMin)*n;return '<line x1="'+L+'" x2="'+(w-R)+'" y1="'+gy(val)+'" y2="'+gy(val)+'" stroke="#30445b"/><text x="'+(L-6)+'" y="'+(gy(val)+4)+'" text-anchor="end">'+Math.round(val)+'</text>'}).join('');
 let previous=null,path='',envelope='';
 for(const r of samples){const val=r.values[index],at=r.at,xx=x(at),yy=gy(val);path+=(previous!==null&&at-previous<=h.step*1.1?'L':'M')+xx.toFixed(2)+' '+yy.toFixed(2)+' ';previous=at;
  if(h.step>60000&&Number.isFinite(r.min?.[index])&&Number.isFinite(r.max?.[index]))envelope+='<line x1="'+xx+'" x2="'+xx+'" y1="'+gy(r.min[index])+'" y2="'+gy(r.max[index])+'" stroke="'+color+'" opacity=".35"/>';
 }
 let markers='',symbols='';
 for(const [at,byType] of groups){
  const xx=x(at),types=[...byType.keys()],shared=types.length>1;
  const stroke=shared?'#e2e8f0':markerColor(types[0]);
  const dash=shared?'':types[0]==='offline'?' stroke-dasharray="7 4"':types[0]==='reconnect'?' stroke-dasharray="2 4"':'';
  markers+='<line class="health-event-line" x1="'+xx+'" x2="'+xx+'" y1="'+T+'" y2="'+(ht-B)+'" stroke="'+stroke+'" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linecap="round"'+dash+'><title>'+markerTitle([...byType.values()].flat())+'</title></line>';
  for(const [type,events] of byType)symbols+=healthEventSymbol(type,xx,11+lanes.indexOf(type)*laneHeight,events);
 }
 const guides=lanes.map((_,i)=>'<line x1="'+L+'" x2="'+(w-R)+'" y1="'+(11+i*laneHeight)+'" y2="'+(11+i*laneHeight)+'" stroke="#30445b" opacity=".65"/>').join('');
 const ticks=[0,.25,.5,.75,1].map((n,i)=>'<text x="'+(L+n*pw)+'" y="'+(ht-6)+'" text-anchor="'+(i===0?'start':i===4?'end':'middle')+'">'+esc(new Date(h.from+n*span).toLocaleString([],span<=86400000?{hour:'numeric',minute:'2-digit'}:{month:'short',day:'numeric'}))+'</text>').join('');
 const last=samples.at(-1)?.values[index],peak=samples.length?Math.max(...samples.map(r=>r.max?.[index]??r.values[index])):null;
 return '<article class="health-chart"><div class="row"><strong>'+name+'</strong><span class="subtle">'+(last==null?'No readings':'Last '+last.toFixed(1)+unit+' · Peak '+peak.toFixed(1)+unit)+'</span></div><svg role="img" aria-label="'+name+' history" viewBox="0 0 '+w+' '+ht+'">'+guides+grid+markers+envelope+'<path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="2" stroke-linejoin="round"/>'+(samples.length===1?'<circle cx="'+x(samples[0].at)+'" cy="'+gy(samples[0].values[index])+'" r="3" fill="'+color+'"/>':'')+ticks+symbols+'</svg></article>';
}
let healthRequest=null;
async function refreshHealthHistory(force=false){
 const card=$('displayDetailView').firstElementChild;if(!managementActive(card)||activeDeviceSection!=='health'||document.hidden)return;
 const select=card.querySelector('[data-health-range]'),box=card.querySelector('[data-health-graphs]'),range=select.value;
 if(healthRequest){if(!force)return;healthRequest.abort()}
 const controller=new AbortController();healthRequest=controller;const timeout=setTimeout(()=>controller.abort(),8000);
 try{const h=await api('/display/devices/'+encodeURIComponent(card.dataset.id)+'/health-history?range='+encodeURIComponent(range),{signal:controller.signal});
  if(healthRequest!==controller||!managementActive(card)||activeDeviceSection!=='health'||select.value!==range)return;
  if(!Array.isArray(h.samples)||!Array.isArray(h.events)||!(h.to>h.from)||!h.step)throw Error('Invalid health history');
  const legend='<div class="graph-legend">'+[['update','Update'],['reboot','Reboot'],['offline','Contact lost'],['reconnect','Reconnected'],['alert','Alert'],['recovery','Recovery'],['alert-cleared','Alert cleared']].map(([key,label])=>'<span><i aria-hidden="true" data-event-type="'+key+'" style="background:'+markerColor(key)+'"></i>'+label+'</span>').join('')+'</div>';
  const expanded=box.dataset.range===range&&box.querySelector('[data-older-events]')?.open;
  box.dataset.range=range;
  const rows=h.events.slice().sort((a,b)=>b.at-a.at);
  const row=e=>'<p class="event-row"><i aria-hidden="true" data-event-type="'+markerType(e)+'" style="background:'+markerColor(markerType(e))+'"></i><span>'+esc(new Date(e.at).toLocaleString())+'</span><strong>'+esc((e.type==='alert'||e.type==='alert-cleared'?((e.type==='alert-cleared'?'Cleared: ':'')+(healthLabels[e.label.split(':')[0]]||e.label.split(':')[0])+' · '+(e.label.split(':')[1]||'')):e.label)+(e.detail?' · '+e.detail:''))+'</strong></p>';
  box.innerHTML=(h.samples.length?'<p class="subtle">Showing '+(h.step/60000)+'-minute '+(h.step>60000?'averages and min/max range':'samples')+' · No historical readings before collection began.</p>':'<p>No readings in this time range yet. History builds as the OS agent reports.</p>')+legend+(h.events.length?'<p class="subtle">Symbols above each graph mark events. A light vertical line marks simultaneous events; see the timeline below for exact times.</p>':'')+graphMetrics.map((_,i)=>healthGraph(h,i)).join('')+
   '<h4>Activity timeline</h4>'+ (rows.length?rows.slice(0,5).map(row).join('')+(rows.length>5?'<details class="older-events" data-older-events '+(expanded?'open':'')+'><summary>Show '+(rows.length-5)+' older event'+(rows.length===6?'':'s')+'</summary>'+rows.slice(5).map(row).join('')+'</details>':''):'<p class="subtle">No events recorded in this range.</p>');
 }catch(e){if(healthRequest===controller&&managementActive(card)&&activeDeviceSection==='health')box.textContent='Health history unavailable. Retrying automatically.'}
 finally{clearTimeout(timeout);if(healthRequest===controller)healthRequest=null}
}
setInterval(()=>refreshHealthHistory(),60000);
setInterval(()=>refreshManagement(),2000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){refreshManagement();if(activeDeviceSection==='health')refreshHealthHistory(true)}});
$('refreshDevices').onclick=loadDevices;
$('page-displays').onclick=async e=>{
 const button=e.target.closest('[data-device]');if(!button)return;
 const card=button.closest('[data-id]');if(!card)return;
 const id=card.dataset.id,action=button.dataset.device,old=devices.find(d=>d.id===id);
 if(!old)return;
 if(action==='manage'||action==='manage-security'||action==='manage-schedule'){openDisplay(id,action==='manage-security'?'security':action==='manage-schedule'?'layout-schedule':'device');return}
 if(action==='open-builder'){navigate('profiles','list');return}
 if(action==='section'){openDisplay(id,button.dataset.deviceSection);return}
 if(action==='general-zone'){openDisplay(id,'device');return}
 if(action==='close'){navigate('displays');return}
 if(deviceBusy)return;
 if(action==='os-refresh'){await refreshManagement(card);return}
 if(action==='copy-dashboard-schedule'){
  const source=scheduleCopySources(old).find(d=>d.id===card.querySelector('[data-schedule-copy-source]')?.value),feedback=card.querySelector('[data-layout-schedule-feedback]');
  if(!source){feedback.textContent='Choose a display with a saved schedule.';return}
  const rows=card.querySelector('[data-layout-schedule-rows]');
  if(rows.children.length&&!confirm('Replace the current draft time slots with the saved schedule from '+source.name+'? Nothing is saved until you choose Save dashboard schedule.'))return;
  const schedule=source.controls.layoutSchedule;
  rows.innerHTML=schedule.entries.map(layoutScheduleRow).join('');
  card.querySelector('[data-layout-schedule]').dataset.scheduleVersion=String(schedule.version||1);
  card.querySelector('[data-layout-schedule-enabled]').checked=schedule.enabled===true;
  updateLayoutScheduleUI(card);deviceEditGeneration++;deviceDirty.add('layout-schedule');updateDeviceDirty();
  feedback.textContent='Copied to draft from '+source.name+'. Review the time slots and save to apply.';return;
 }
 if(action==='add-layout-time'||action==='remove-layout-time'){
  const rows=card.querySelector('[data-layout-schedule-rows]');
  if(action==='add-layout-time'){if(rows.children.length>=12){card.querySelector('[data-layout-schedule-feedback]').textContent='Up to 12 scheduled changes per display.';return}const used=new Set([...rows.querySelectorAll('[data-layout-time]')].map(input=>input.value));let hour=(6+rows.children.length*2)%24;while(used.has(String(hour).padStart(2,'0')+':00'))hour=(hour+1)%24;rows.insertAdjacentHTML('beforeend',layoutScheduleRow({time:String(hour).padStart(2,'0')+':00',layout:legacyScheduleOnly(old)?'classic':'default',profileId:'assigned',days:[0,1,2,3,4,5,6]}))}
  else button.closest('[data-layout-schedule-row]').remove();
  updateLayoutScheduleUI(card);deviceEditGeneration++;deviceDirty.add('layout-schedule');updateDeviceDirty();return;
 }
 invalidateManagementRefresh();
 deviceBusy=true;
 const saveGeneration=deviceEditGeneration;
 if(action.startsWith('os-')){
  const pane=button.closest('[data-device-panel]'),feedback=pane.querySelector(action==='os-save'?'[data-management-feedback]':'[data-os-feedback]');
  try{
   if(action==='os-save'){
    const config={sleepMode:old.management?.config?.sleepMode||'power-save',...Object.fromEntries([...card.querySelectorAll('[data-mgmt]')].map(el=>[el.dataset.mgmt,el.type==='checkbox'?el.checked:el.value]))};
    const result=await api('/display/devices/'+encodeURIComponent(id)+'/management',{method:'PUT',body:config});if(result.management)old.management=result.management;if(saveGeneration===deviceEditGeneration)deviceDirty.delete('management');updateDeviceDirty();feedback.textContent='Management settings saved.';
   }else if(action==='os-command'){
    const selected=button.dataset.osAction,label=osCommands.find(([a])=>a===selected)?.[1];
    const value=await confirmOSCommand(label,old.name,selected);
    if(value===null)return;
    const result=await api('/display/devices/'+encodeURIComponent(id)+'/os-command',{method:'POST',body:{action:selected,confirm:true,password:value}});if(result.command){old.management={...old.management,command:result.command};updateManagementDetail(card,old)}feedback.textContent='Command submitted. Live result appears here.';
   }
  }catch(e){feedback.textContent=e.message}finally{deviceBusy=false;await refreshManagement(card)}
  return;
 }
 if(action==='save-hdmi-mode'){
  const feedback=card.querySelector('[data-hdmi-feedback]'),mode=card.querySelector('[data-hdmi-mode]').value;
  const dimClock={showDate:card.querySelector('[data-dim-date]').checked,showTemperature:card.querySelector('[data-dim-temperature]').checked,brightness:Number(card.querySelector('[data-dim-brightness]').value)};
  button.disabled=true;feedback.textContent='Saving…';
  try{
   const result=await api('/display/devices/'+encodeURIComponent(id)+'/management',{method:'PUT',body:{...old.management.config,sleepMode:mode,dimClock}});
   if(result.management?.config?.sleepMode!==mode||Object.keys(dimClock).some(k=>result.management?.dimClock?.[k]!==dimClock[k]))throw Error('Server did not confirm HDMI settings');
   old.management=result.management;
   if(saveGeneration===deviceEditGeneration)deviceDirty.delete('hdmi');
   updateDeviceDirty();feedback.textContent='HDMI behavior saved. The display applies it on its next native check-in.';
  }catch(e){feedback.textContent=e.message}finally{button.disabled=false;deviceBusy=false}
  return;
 }
 if(action==='save-factory-reset'){
  const locked=old.controls?.factoryResetLocked!==true,feedback=card.querySelector('[data-reset-feedback]');
  button.disabled=true;feedback.textContent='Saving…';
  try{
   const result=await api('/display/devices/'+encodeURIComponent(id),{method:'PATCH',body:{factoryResetLocked:locked}});
   if(result.device?.controls?.factoryResetLocked!==locked)throw Error('The server did not confirm the saved policy');
   old.controls={...old.controls,factoryResetLocked:locked};
   updateResetLockUI(card,old);updateManagementDetail(card,old);feedback.textContent=locked?'Factory Reset lock saved.':'Factory Reset unlocked.';
  }catch(error){feedback.textContent='Could not confirm the change: '+error.message+'. Refresh displays to check the saved policy.'}
  finally{button.disabled=false;deviceBusy=false}
  return;
 }
 try{
  if(action==='save-photo-frame'){
   const feedback=card.querySelector('[data-frame-feedback]');button.disabled=true;feedback.textContent='Saving…';
   try{
    const result=await api('/display/devices/'+encodeURIComponent(id)+'/photo-frame',{method:'PUT',body:{revision:old.photoFrame?.revision||0,config:frameFormValues(card)}});
    if(!result.photoFrame)throw Error('Server did not confirm photo frame settings.');
    old.photoFrame=result.photoFrame;if(saveGeneration===deviceEditGeneration)deviceDirty.delete('photo-frame');updateDeviceDirty();feedback.textContent='Saved. The display receives changes on its next heartbeat.';
   }catch(error){feedback.textContent=error.message}finally{button.disabled=false}
   return;
  }
  if(['preview-scheduled-profile','test-scheduled-profile','end-dashboard-test'].includes(action)){
   const feedback=card.querySelector('[data-layout-schedule-feedback]');
   const endpoint='/display/devices/'+encodeURIComponent(id);
   button.disabled=true;deviceBusy=true;
   try{
    if(action==='preview-scheduled-profile'){
     const entry=scheduledEntryValues(button.closest('[data-layout-schedule-row]'));
     openScheduledPreview(old,entry,button);
    }else{
     const result=action==='end-dashboard-test'?await api(endpoint+'/dashboard-test',{method:'DELETE',body:{testId:button.dataset.testId}}):await api(endpoint+'/dashboard-test',{method:'POST',body:{...scheduledEntryValues(button.closest('[data-layout-schedule-row]')),durationSeconds:Number(card.querySelector('[data-test-duration]').value)}});
     old.displayTest=result.displayTest;updateDisplayTestUI(card,old);
     feedback.textContent=action==='end-dashboard-test'?'End requested. The next safe check-in restores the scheduled dashboard.':'Test requested. The saved schedule is unchanged.';
    }
   }catch(error){feedback.textContent=error.message}
   finally{deviceBusy=false;button.disabled=false;if(action!=='preview-scheduled-profile')updateDisplayTestUI(card,old)}
   return;
  }
 if(action==='save-layout-schedule'||action==='apply-scheduled-profile'){
   const feedback=card.querySelector('[data-layout-schedule-feedback]'),rows=[...card.querySelectorAll('[data-layout-schedule-row]')];
   const entries=rows.map(scheduledEntryValues);
   const legacyCompatible=(card.querySelector('[data-layout-schedule]').dataset.scheduleVersion!=='2'||legacyScheduleOnly(old))&&entries.every(e=>e.profileId==='assigned'&&e.layout!=='default'&&e.days.length===7);
   const schedule={enabled:card.querySelector('[data-layout-schedule-enabled]').checked,entries:legacyCompatible?entries.map(({time,layout})=>({time,layout})):entries,...(legacyCompatible?{}:{version:2})};
   if(action==='save-layout-schedule'){
    if(schedule.enabled&&schedule.version===2&&legacyScheduleOnly(old)){feedback.textContent='Update this display to Build 37 or newer for dashboard schedules, or use the assigned dashboard with a daily layout override.';return}
    const times=entries.flatMap(e=>e.days.map(d=>d+':'+e.time));
    if(entries.some(e=>!e.time||!e.days.length)||new Set(times).size!==times.length||schedule.enabled&&!entries.length){feedback.textContent='Choose unique start times on each selected day, and at least one entry to enable the schedule.';return}
   }else if(deviceDirty.has('layout-schedule')||old.controls?.layoutSchedule?.version!==2||!old.controls.layoutSchedule.enabled){feedback.textContent='Enable and save the profile schedule before using Apply now.';return}
   const endpoint='/display/devices/'+encodeURIComponent(id)+'/layout-schedule';
   button.disabled=true;feedback.textContent='Saving…';
   try{
    let result;
    if(action==='save-layout-schedule')result=await api(endpoint,{method:'PUT',body:{revision:old.controls?.layoutScheduleRevision||0,schedule}});
    else{
     const entry=scheduledEntryValues(button.closest('[data-layout-schedule-row]'));
     const index=old.controls.layoutSchedule.entries.findIndex(e=>e.time===entry.time&&e.profileId===entry.profileId&&e.layout===entry.layout&&JSON.stringify(e.days)===JSON.stringify(entry.days));
     if(index<0)throw Error('Save and reload the schedule before applying this entry.');
     result=await api(endpoint+'/apply',{method:'POST',body:{revision:old.controls.layoutScheduleRevision||0,index}});
    }
    old.controls={...old.controls,layoutSchedule:result.schedule,layoutScheduleRevision:result.revision};if(saveGeneration===deviceEditGeneration)card.querySelector('[data-layout-schedule]').dataset.scheduleVersion=String(result.schedule.version||1);old.scheduleStatus=result.scheduleStatus||old.scheduleStatus;renderProfileDirectory();if(profileDraft)renderProfileDevices();renderDevices();
    if(saveGeneration===deviceEditGeneration)deviceDirty.delete('layout-schedule');updateDeviceDirty();
    const summary=card.querySelector('[data-schedule-summary]');if(summary)summary.innerHTML=scheduleSummary(old);
    feedback.textContent=action==='save-layout-schedule'?'Saved. The display applies changes on its next safe check-in.':'Requested. Applies on the next safe check-in until the next scheduled change.';
   }catch(error){feedback.textContent=error.message}finally{button.disabled=false}return;
  }
  if(action==='save-screen-schedule'){
   const schedule={enabled:card.querySelector('[data-screen-schedule-enabled]').checked,wake:card.querySelector('[data-screen-wake]').value,sleep:card.querySelector('[data-screen-sleep]').value,zone:card.querySelector('[data-screen-zone]').value};
   if(!schedule.wake||!schedule.sleep||schedule.wake===schedule.sleep)return message('Choose different wake and sleep times.');
   await api('/display/devices/'+encodeURIComponent(id)+'/screen-schedule',{method:'PUT',body:{revision:old.screenSchedule?.revision||0,schedule}});
   if(saveGeneration===deviceEditGeneration)deviceDirty.delete('schedule');updateDeviceDirty();
   message('Saved screen schedule for '+old.name);await loadDevices();return;
  }
  if(action==='apply-profile'){
   const source=card.querySelector('[data-device-profile]')?.value||'master';
   if(source==='custom')return message('Select a named profile or Default Dashboard.');
   if(!old.customDashboard&&(old.profileId||'master')===source)return;
   if(old.customDashboard&&!confirm('Change the dashboard on '+old.name+'? Its custom dashboard layout will be replaced. Display color overrides are retained.'))return;
   if(source==='master')await api('/display/devices/'+encodeURIComponent(id)+'/dashboard-source',{method:'POST',body:{source:'master'}});
   else await api('/dashboard-profiles/'+encodeURIComponent(source)+'/assign',{method:'POST',body:{deviceIds:[id]}});
   message('Assigned '+old.name+' to '+(source==='master'?'Default Dashboard':dashboardProfiles.find(p=>p.id===source)?.name||'profile')+'.');
   await Promise.all([loadDevices(),loadProfiles(false)]);
   return;
  }
  if(action==='remove'){
   if(!confirm('Remove '+old.name+'? The TV will need to be paired again.'))return;
   await api('/display/devices/'+encodeURIComponent(id),{method:'DELETE'});
   deviceDirty.clear();deviceBusy=false;renderDisplayView('','device');navigate('displays');
  }else{
   const body=action==='refresh'?{refresh:true}:{
    allowLocalProfileSwitch:card.querySelector('[data-tv-option="allowLocalProfileSwitch"]').checked,
    localProfileIds:card.querySelector('[data-profile-restrict]').checked?[...card.querySelectorAll('[data-allowed-profile]:checked')].map(el=>el.value):null,
    ...deviceReadabilityValues(card),
    ...deviceCalendarValues(card),
    displayTimeZone:card.querySelector('[data-display-zone]').value,
    name:cleanName(card.querySelector('.device-label').value),
    displayMode:card.querySelector('[data-device-option="displayMode"]').checked,
    nightClock:card.querySelector('[data-device-option="nightClock"]').checked,
    compactSpacing:card.querySelector('[data-tv-option="compactSpacing"]').checked,
    keepAwake:card.querySelector('[data-tv-option="keepAwake"]').checked,
    showNightButton:card.querySelector('[data-tv-option="showNightButton"]').checked,
    showFullscreenButton:card.querySelector('[data-tv-option="showFullscreenButton"]').checked,
    showSettingsButton:card.querySelector('[data-tv-option="showSettingsButton"]').checked,
    displayAppearance:card.querySelector('[data-appearance-editor]').dataset.dirty?Appearance.validate(readDeviceAppearance(card)):undefined
   };
   const result=await api('/display/devices/'+encodeURIComponent(id),{method:'PATCH',body});
   if(action==='save'){
    if(saveGeneration===deviceEditGeneration){deviceDirty.delete('settings');delete card.querySelector('[data-appearance-editor]').dataset.dirty}updateDeviceDirty();
    if(result.device){const i=devices.findIndex(d=>d.id===id);if(i>=0)devices[i]=result.device;updateDisplayZoneUI(card,result.device)}
    if(result.device?.name){card.querySelector('[data-device-title]').textContent=result.device.name;card.querySelector('[data-device-security-name]').textContent='This policy applies only to '+result.device.name+'.'}
   }
  }
  message(action==='refresh'?'Dashboard refresh requested for '+old.name:action==='remove'?'Display removed':'Saved '+old.name+' settings');
  await loadDevices();
 }catch(error){const detail='Device action failed: '+error.message;message(detail);if(action==='save'){const hint=card.querySelector('[data-device-save-hint]');if(hint)hint.textContent=detail}}
 finally{deviceBusy=false}
};
// One palette library drives both profile and device controls.
function paletteOptions(value,scheduled=false){
 const options=(scheduled?[['base','Use selected color source'],['profile','Use dashboard profile palette']]:[]).concat(Object.entries(Appearance.presets).map(([id,p])=>[id,p[0]]));
 return options.map(([id,name])=>'<option value="'+id+'" '+(id===value?'selected':'')+'>'+esc(name)+'</option>').join('');
}
function paletteTiles(value,field){
 return '<div class="palette-grid" role="group" aria-label="Palette presets">'+Object.entries(Appearance.presets).map(([id,p])=>'<button type="button" data-palette-choice="'+id+'" data-palette-field="'+field+'" aria-pressed="'+(id===value)+'" class="palette-tile"><span class="palette-swatch" style="background:linear-gradient(135deg,'+p[1]+','+p[2]+');color:'+p[3]+'"><b>Aa</b><i style="background:'+(p[4]||'#edf6ff')+'"></i></span><span>'+esc(p[0])+'</span></button>').join('')+'</div>';
}
function deviceProfileColors(d){return {...Appearance.preset('digitaloxide'),...(d?.profilePalette||{})}}
function deviceAppearanceConfig(d){const p=deviceProfileColors(d);return d?.displayAppearance||d?.controls?.displayAppearance||Appearance.defaults(p,d?.displayColorOverride?d.controls:{})}
function deviceAppearanceHTML(d){
 const v=deviceAppearanceConfig(d),t=v.schedule;
 return '<div class="tv-appearance" data-appearance-editor><h4>Display appearance</h4><label>Color source<select data-color-source><option value="profile" '+(v.source==='profile'?'selected':'')+'>Use dashboard profile palette</option><option value="palette" '+(v.source==='palette'?'selected':'')+'>Choose a palette for this display</option><option value="custom" '+(v.source==='custom'?'selected':'')+'>Custom colors for this display</option></select></label><p class="subtle" data-color-source-hint></p>'+
 '<div data-device-palettes '+(v.source==='palette'?'':'hidden')+'><label>Display palette<select data-device-palette>'+paletteOptions(v.palette)+'</select></label>'+paletteTiles(v.palette,'device')+'</div>'+
 '<div class="tv-color-row">'+[['backgroundColor','Background'],['textColor','Text'],['accentColor','Accent']].map(([key,label])=>'<label>'+label+' <input type="color" data-tv-color="'+key+'" value="'+esc(v[key])+'" '+(v.source==='custom'?'':'disabled')+'></label>').join('')+'</div>'+
 '<label>Card background opacity <output data-device-opacity-value>'+v.cardOpacity+'%</output><input type="range" min="0" max="100" step="1" data-device-opacity value="'+v.cardOpacity+'" '+(v.source==='custom'?'':'disabled')+'></label>'+
 '<div class="appearance-preview" data-base-preview></div><p class="appearance-warning" data-base-warning hidden role="status"></p>'+
 '<div class="appearance-schedule"><h4>Day and night palettes</h4><label class="check"><input type="checkbox" data-palette-schedule '+(t.enabled?'checked':'')+'> Change palettes automatically on a schedule</label><p class="subtle">Uses the display’s effective time zone on Command Center OS and browser dashboards. Native apps use static colors. Does not change screen sleep, Dim Clock, or HDMI behavior.</p>'+
 '<div data-palette-times '+(t.enabled?'':'hidden')+'><div class="appearance-day-night">'+['day','night'].map(mode=>'<div><label>'+ (mode==='day'?'Day begins':'Night begins')+'<input type="time" data-palette-time="'+mode+'" value="'+t[mode+'Start']+'"></label><label>'+ (mode==='day'?'Day palette':'Night palette')+'<select data-scheduled-palette="'+mode+'">'+paletteOptions(t[mode+'Palette'],true)+'</select></label><div class="appearance-preview" data-phase-preview="'+mode+'"></div><p class="appearance-warning" data-phase-warning="'+mode+'" hidden role="status"></p></div>').join('')+'</div></div></div>'+
 '<button type="button" data-tv-reset-colors>Restore profile appearance</button></div>';
}
function readDeviceAppearance(card){
 const box=card.querySelector('[data-appearance-editor]'),get=q=>box.querySelector(q);
 return {source:get('[data-color-source]').value,palette:get('[data-device-palette]').value,backgroundColor:get('[data-tv-color=backgroundColor]').value,textColor:get('[data-tv-color=textColor]').value,accentColor:get('[data-tv-color=accentColor]').value,cardOpacity:Number(get('[data-device-opacity]').value),schedule:{enabled:get('[data-palette-schedule]').checked,dayStart:get('[data-palette-time=day]').value,nightStart:get('[data-palette-time=night]').value,dayPalette:get('[data-scheduled-palette=day]').value,nightPalette:get('[data-scheduled-palette=night]').value}};
}
function renderAppearancePreview(el,p,warning){
 el.style.background=Appearance.surface(p);el.style.color=p.textColor;
 el.innerHTML='<strong>DIGITAL<span style="color:'+p.accentColor+'">OXIDE</span></strong><div style="background:rgba(255,255,255,'+(p.cardOpacity/100)+');border:1px solid '+p.accentColor+'">12:45 <span style="color:'+p.accentColor+'">72°F</span></div>';
 const note=Appearance.warning(p);warning.textContent=note;warning.hidden=!note;
}
function updateAppearancePreview(card,d=devices.find(d=>d.id===card.dataset.id)){
 const box=card.querySelector('[data-appearance-editor]');if(!box)return;
 const p=deviceProfileColors(d),v=readDeviceAppearance(card),base=Appearance.resolve(p,{...v,schedule:{enabled:false}},0);
 box.querySelector('[data-color-source-hint]').textContent=v.source==='profile'?'Following '+(d?.profileName||(d?.customDashboard?'this display’s custom dashboard':'Default Dashboard'))+' · '+(Appearance.presets[p.palette]?.[0]||'Profile colors'):v.source==='palette'?'Uses '+Appearance.presets[v.palette][0]+' on this display only. Layout and widgets still follow the profile.':'Custom appearance overrides this display only.';
 box.querySelector('[data-device-palettes]').hidden=v.source!=='palette';
 for(const el of box.querySelectorAll('[data-tv-color]')){el.disabled=v.source!=='custom';if(el.disabled)el.value=base[el.dataset.tvColor]}
 const opacity=box.querySelector('[data-device-opacity]');opacity.disabled=v.source!=='custom';if(opacity.disabled)opacity.value=base.cardOpacity;
 box.querySelector('[data-device-opacity-value]').textContent=opacity.value+'%';
 box.querySelector('[data-palette-times]').hidden=!v.schedule.enabled;
 box.querySelectorAll('[data-palette-choice]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.paletteChoice===v.palette)));
 renderAppearancePreview(box.querySelector('[data-base-preview]'),base,box.querySelector('[data-base-warning]'));
 for(const mode of ['day','night']){
  const selection=v.schedule[mode+'Palette'],colors=selection==='base'?base:selection==='profile'?p:Appearance.preset(selection,base.cardOpacity);
  renderAppearancePreview(box.querySelector('[data-phase-preview='+mode+']'),colors,box.querySelector('[data-phase-warning='+mode+']'));
 }
}
function syncDeviceAppearance(card,d){const box=card.querySelector('[data-appearance-editor]');if(!box)return;const v=deviceAppearanceConfig(d);
 box.querySelector('[data-color-source]').value=v.source;box.querySelector('[data-device-palette]').value=v.palette;
 for(const el of box.querySelectorAll('[data-tv-color]'))el.value=v[el.dataset.tvColor];
 box.querySelector('[data-device-opacity]').value=v.cardOpacity;box.querySelector('[data-palette-schedule]').checked=v.schedule.enabled;
 for(const mode of ['day','night']){box.querySelector('[data-palette-time='+mode+']').value=v.schedule[mode+'Start'];box.querySelector('[data-scheduled-palette='+mode+']').value=v.schedule[mode+'Palette']}
 updateAppearancePreview(card,d)
}
function appearanceEdited(card){
 card.querySelector('[data-appearance-editor]').dataset.dirty='1';deviceEditGeneration++;deviceDirty.add('settings');updateDeviceDirty();updateAppearancePreview(card);
}
$('displayDetailView').addEventListener('input',e=>{if(e.target.closest('[data-appearance-editor]'))appearanceEdited(e.target.closest('[data-id]'))});
$('displayDetailView').addEventListener('change',e=>{if(e.target.closest('[data-appearance-editor]'))appearanceEdited(e.target.closest('[data-id]'));if(e.target.matches('[data-health-range]'))refreshHealthHistory(true)});
$('displayDetailView').addEventListener('click',e=>{
 const tile=e.target.closest('[data-palette-choice]'),card=e.target.closest('[data-id]');if(!card)return;
 if(tile){card.querySelector('[data-device-palette]').value=tile.dataset.paletteChoice;appearanceEdited(card)}
 if(e.target.matches('[data-tv-reset-colors]')){const p=deviceProfileColors(devices.find(d=>d.id===card.dataset.id));syncDeviceAppearance(card,{profilePalette:p,displayAppearance:Appearance.defaults(p)});appearanceEdited(card)}
});
function renderPairProfiles(){
 const select=$('pairProfile'),previous=select.value||'master';
 select.innerHTML=profileOptions(dashboardProfiles.some(p=>p.id===previous)?previous:'master');
 select.disabled=false;$('pairApprove').disabled=false;
}
$('pairForm').onsubmit=async e=>{
 e.preventDefault();if($('pairApprove').disabled)return;
 $('pairApprove').disabled=true;
 try{
  const data=await api('/display/pair/approve',{method:'POST',body:{code:$('pairCode').value.replace(/\D/g,''),name:$('pairName').value,profileId:$('pairProfile').value}});
  $('pairCode').value='';message('Approved '+data.device.name+' · '+(data.device.profileName||'Default Dashboard')+'. The display will connect automatically.');await loadDevices();
 }catch(error){message('Pairing failed: '+error.message)}
 finally{$('pairApprove').disabled=!profilesLoaded}
};
async function loadSettings(){
 try{
  const doc=await api('/dashboard-sync/settings');
  initialized=doc.initialized;
  config=doc.settings||{widgets:[...names],hidden:[],tileSizes:{},nflTeam:'SEA',mlbTeam:'SEA',sportsNFL:true,sportsMLB:true,sportsAutoSeason:true,sportsRotateInterval:'20',experienceBackground:false,experienceMorning:false,experienceMorningSeconds:'45',experienceGameDay:false,experienceReducedMotion:false,stockSymbols:'AAPL,NCLH',stockDisplayCount:'2',stockRotateInterval:'20',showStockCharts:true,photoAlbum:'',photoInterval:'20',zip:'Olympia',unit:'F',voyageName:'',voyageDate:'',voyageShip:'',voyagePort:''};
  if(!Array.isArray(config.widgets))config.widgets=[...names];
  config.widgets=config.widgets.map(n=>n==='NFL'?'Sports':n);
  config.widgets=[...new Set([...config.widgets.filter(x=>names.includes(x)),...names])];
  if(!Array.isArray(config.hidden))config.hidden=[];
  config.hidden=[...new Set(config.hidden.map(n=>n==='NFL'?'Sports':n))];
  if(!config.tileSizes||typeof config.tileSizes!=='object')config.tileSizes={};
  if(config.tileSizes.NFL&&!config.tileSizes.Sports)config.tileSizes.Sports=config.tileSizes.NFL;
  delete config.tileSizes.NFL;
  normalizeFiveBoxConfig(config);updateOverview();
 }catch(e){message('Could not load shared settings: '+e.message)}
}
// Calendar Connect accounts belong to the signed-in user and their displays.
// Calendar administration is independent of the selected dashboard destination.
let packageSettings=null;
async function loadCalendarAdmin(force=false){
 if(calendarBusy)return;
 calendarBusy=true;calendarError='';
 try{
  const status=await api('/status');
  if(!status.authenticated)throw Error('Administrator session expired. Sign in again.');
  const results=await Promise.allSettled([
   api('/calendars'),api('/provider-config'),
   api('/events'+(force?'?refresh=1':'')),api('/family-calendar'+(force?'?refresh=1':'')),api('/integrations/package-tracking')
  ]);
  calendarState=status;
  if(results[0].status==='fulfilled')calendarLists=results[0].value||{};
  if(results[1].status==='fulfilled')calendarApps=results[1].value||{};
  if(results[2].status==='fulfilled')calendarEventsStatus=results[2].value||{};
  familyCalendarStatus=results[3].status==='fulfilled'?results[3].value:null;
  packageSettings=results[4].status==='fulfilled'?results[4].value:null;
  const failed=results.map((item,i)=>item.status==='rejected'?['Connected accounts','OAuth configuration','Event refresh','Smart Family feed','Package Tracking'][i]:null).filter(Boolean);
  if(failed.length)calendarError=failed.join(', ')+' temporarily unavailable; existing connections remain saved.';
 }catch(error){calendarError=error.message}
 finally{calendarBusy=false;if(activePage==='services'&&activeService==='calendars')renderEditor()}
}
function calendarOAuthSetup(provider,label,app,available){
 if(account?.role!=='system-admin')return '';
 const google=provider==='google';
 return '<details class="calendar-details"'+(!available?' open':'')+'><summary>One-time administrator setup · '+esc(label)+'</summary>'+
  '<ol class="calendar-steps"><li>Open <a href="'+(google?'https://console.cloud.google.com/apis/credentials':'https://entra.microsoft.com/')+'" target="_blank" rel="noopener noreferrer">'+(google?'Google Cloud Console':'Microsoft Entra admin center')+'</a> and '+(google?'enable Google Calendar API, configure OAuth consent, and create a Web application OAuth client.':'register a Web application that supports personal Microsoft accounts and organizational accounts.')+'</li>'+
  '<li>Add this exact Web redirect URI:<br><code class="calendar-callback">'+esc(location.origin)+'/api/calendar/'+provider+'/callback</code></li>'+
  '<li>Use read-only calendar permissions: '+(google?'calendar.events.readonly and calendar.calendarlist.readonly. For lasting public connections complete applicable Google OAuth publishing and verification.':'Microsoft Graph delegated Calendars.Read and offline_access. Some organizations require their IT administrator to approve access.')+'</li>'+
  '<li>Save the application credentials below. Ordinary users only sign in to '+(google?'Google':'Microsoft')+'.</li></ol>'+
  '<label>Application client ID</label><input data-calendar-client="'+provider+'" value="'+esc(app.id||'')+'" autocomplete="off">'+
  '<label>Application client secret</label><input data-calendar-secret="'+provider+'" type="password" autocomplete="new-password" placeholder="'+(app.hasSecret?'Saved — leave blank to keep':'Required for setup')+'">'+
  '<button type="button" data-calendar-action="configure" data-provider="'+provider+'">Save app configuration</button></details>';
}
// Temporarily hide new OAuth and carrier setup. Existing connections remain manageable.
const adminIntegrations={google:false,microsoft:false,packageTracking:false};
function calendarProviderHTML(provider,label,subtitle){
 const info=calendarLists[provider],connected=Boolean(info),isOAuth=provider!=='icloud';
 const app=calendarApps[provider]||{},available=Boolean(calendarState?.available?.[provider]);
 let html='<div class="calendar-provider" data-calendar-provider="'+provider+'">'+
 '<div class="row"><div><strong>'+esc(label)+'</strong><p class="subtle">'+esc(subtitle)+'</p></div>'+
 '<span class="pill '+(connected?'online':'')+'">'+(connected?'● Connected':isOAuth&&!available?'Setup required':'○ Ready to connect')+'</span></div>';
 const connectLink=()=>'<a class="buttonlike calendar-provider-link" href="'+(available?'/api/calendar/'+provider+'/start?returnTo=admin':'#')+'" '+(!available?'data-calendar-unconfigured="'+provider+'" aria-disabled="true"':'')+'>'+
  (connected?'Reconnect with ': 'Connect with ')+(provider==='google'?'Google':'Microsoft')+'</a>';
 if(connected){
  const selected=Array.isArray(info.selected)?info.selected:[];
  const family=Array.isArray(info.familyCalendarIds)?info.familyCalendarIds:[];
  const calendars=Array.isArray(info.calendars)?info.calendars:[];
  const enabledFamily=selected.filter(id=>family.includes(id)).length;
  html+='<p class="subtle">'+calendars.length+' discovered · '+(selected.length-enabledFamily)+' standard · '+enabledFamily+' Smart Family</p>'+
   '<p class="subtle">Choose the purpose of each calendar. New calendars are not synced until you save a selection.</p>';
  html+='<div class="calendar-choices">'+calendars.map(cal=>{
   const value=selected.includes(cal.id)?(family.includes(cal.id)?'family':'standard'):'off';
   return '<label><span>'+esc(cal.name||cal.id)+'</span><select data-calendar-choice="'+provider+'" data-calendar-id="'+esc(cal.id)+'" data-was-family="'+(family.includes(cal.id)?'1':'0')+'" aria-label="Calendar purpose: '+esc(cal.name||cal.id)+'">'+
    [['off','Not used'],['standard','Standard calendar'],['family','Smart Family Calendar']].map(([key,text])=>'<option value="'+key+'" '+(value===key?'selected':'')+'>'+text+'</option>').join('')+'</select></label>';
  }).join('')+'</div>';
  if(!calendars.length)html+='<p class="subtle">No calendars were returned by this account.</p>';
  html+='<div class="actions"><button type="button" class="primary" data-calendar-action="save" data-provider="'+provider+'">Save calendar purposes</button>'+
   '<button type="button" data-calendar-action="discover" data-provider="'+provider+'">Discover calendars</button>'+(isOAuth?connectLink():'')+'<button type="button" class="danger" data-calendar-action="disconnect" data-provider="'+provider+'">Disconnect</button></div>';
 }else if(provider==='icloud'){
  html+='<p class="subtle">Use your Apple Account email and an <strong>app-specific password</strong> (not your regular Apple password). You will then choose which calendars to use.</p>'+
   '<label>Apple Account email</label><input data-icloud-email type="email" autocomplete="username" placeholder="you@icloud.com">'+
   '<label>App-specific password</label><input data-icloud-password type="password" autocomplete="new-password" placeholder="xxxx-xxxx-xxxx-xxxx">'+
   '<div class="actions"><button type="button" data-calendar-action="connect" data-provider="icloud" class="primary">Connect iCloud</button></div>';
 }else if(isOAuth){
  html+='<p class="subtle">Sign in with your '+(provider==='google'?'Google':'Microsoft')+' account, approve read-only calendar access, then choose how each calendar is used.</p><div class="actions">'+connectLink()+'</div>';
  if(!available)html+='<p class="subtle">A system administrator must complete the one-time provider setup before you can connect.</p>';
 }
 if(isOAuth&&adminIntegrations[provider])html+=calendarOAuthSetup(provider,label,app,available);
 return html+'</div>';
}
function calendarAdminHTML(){
 const count=calendarEventsStatus?.events?.length||0;
 const errors=Object.keys(calendarEventsStatus?.errors||{});
 const familyErrors=Object.keys(familyCalendarStatus?.errors||{});
 const familyCount=Object.values(calendarLists).reduce((n,info)=>n+(info.selected||[]).filter(id=>(info.familyCalendarIds||[]).includes(id)).length,0);
 let html='<h3>Calendar Connect</h3><p class="subtle">Connect Apple iCloud Calendar. Read-only calendar access is shared with your authorized displays.</p>'+
 '<div class="calendar-purpose-guide"><div><strong>Standard calendar</strong><p class="subtle">Appointments, next events, birthdays and calendar reminders.</p></div>'+
 '<div><strong>Smart Family Calendar</strong><p class="subtle">Only feeds Smart Family widgets. Never included in appointments, next events, birthdays or regular calendar reminders.</p></div></div>';
 html+='<div class="actions"><button type="button" data-calendar-action="refresh">Refresh calendars &amp; events</button></div>';
 html+='<div id="calendarStatusSummary"><span class="pill '+(calendarError?'':'online')+'">'+
 (calendarBusy?'Loading…':calendarError?'Calendar status requires attention':count+' standard event'+(count===1?'':'s')+' synced')+'</span>'+
 (calendarEventsStatus?.refreshedAt?'<span class="subtle"> Updated '+esc(new Date(calendarEventsStatus.refreshedAt).toLocaleString())+'</span>':'')+
 (errors.length?'<p class="subtle">Standard calendar warning: '+esc(errors.join(', '))+'</p>':'')+'</div>';
 if(calendarError)html+='<p role="alert">'+esc(calendarError)+'</p>';
 if(!calendarState&&!calendarBusy)html+='<p class="subtle">Calendar data has not loaded yet. Select Refresh calendars &amp; events.</p>';
 html+=calendarProviderHTML('icloud','Apple iCloud','CalDAV · iCloud Calendar');
 const oauthProviders=[['google','Google Calendar','Google Workspace and personal Gmail'],['microsoft','Microsoft Outlook','Outlook.com, Microsoft 365 and Hotmail']];
 for(const [provider,label,subtitle] of oauthProviders)if(adminIntegrations[provider])html+=calendarProviderHTML(provider,label,subtitle);
 const existing=oauthProviders.filter(([provider])=>!adminIntegrations[provider]&&calendarLists[provider]);
 if(existing.length)html+='<details class="calendar-details"><summary>Existing calendar connections</summary>'+existing.map(([provider,label,subtitle])=>calendarProviderHTML(provider,label,subtitle)).join('')+'</details>';
 html+='<div class="calendar-provider"><h3>Smart Family feed</h3><p class="subtle">'+familyCount+' selected family calendar'+(familyCount===1?'':'s')+'</p>';
 if(familyCalendarStatus&&!familyErrors.length){
  html+='<p><strong>'+Number(familyCalendarStatus.messages?.length||0)+'</strong> message entries · <strong>'+Number(familyCalendarStatus.trackingCandidates?.length||0)+'</strong> tracking candidates</p>';
 }else if(familyErrors.length)html+='<p class="subtle">Family feed warning: '+esc(familyErrors.join(', '))+'</p>';
 else html+='<p class="subtle">Family feed status unavailable.</p>';
 html+='<p class="subtle">Create a shared family calendar in your calendar app. Messages use event titles, descriptions, and start/end times. Enter a tracking number by itself in the event title or description to show it in the Package Tracking widget, rather than Household Messages. For ambiguous numeric numbers, also add a separate line such as Carrier: FedEx. Amazon TBA numbers are recognized but live Amazon status is not available.</p></div>';
 return html+(adminIntegrations.packageTracking?packageTrackingHTML():'');
}
function packageTrackingHTML(){
 if(!packageSettings)return '<div class="calendar-provider"><h3>Smart Package Tracking</h3><p class="subtle">Tracking settings unavailable. Refresh after deploying the Calendar service.</p></div>';
 const sites={UPS:'https://developer.ups.com/',FedEx:'https://developer.fedex.com/',DHL:'https://developer.dhl.com/',Ship24:'https://www.ship24.com/'};
 return '<div class="calendar-provider"><h3>Smart Package Tracking</h3><p class="subtle">Free-only mode. Connect your own free production API account without paid overage. Tracking numbers from your selected Family Calendar are shared only with enabled services. Amazon orders remain private. Ship24 is used when no direct carrier is enabled; choose the free per-shipment plan, not per-call.</p>'+
 '<label>Hide delivered packages after</label><select id="packageRetention">'+[0,24,48,72,168].map(n=>'<option value="'+n+'" '+(packageSettings.hideDeliveredHours===n?'selected':'')+'>'+(n===0?'Immediately':n/24+' day'+(n===24?'':'s'))+'</option>').join('')+'</select><button type="button" data-package-action="retention">Save</button>'+
 Object.entries(packageSettings.providers).map(([name,p])=>'<details class="calendar-details" data-package-provider="'+esc(name)+'"><summary>'+esc(name)+' · '+(p.enabled?'Enabled':p.configured?'Disabled':'Not connected')+' · '+p.used+'/'+p.limit+' per '+esc(p.period)+'</summary><p class="subtle"><a href="'+sites[name]+'" target="_blank" rel="noopener noreferrer">Carrier developer setup</a> · Free production access may require approval.</p>'+
 (name==='UPS'||name==='FedEx'?'<label>Client ID</label><input data-package-id autocomplete="off" placeholder="Leave blank to retain">':'')+
 '<label>'+((name==='UPS'||name==='FedEx')?'Client secret':'API key')+'</label><input type="password" autocomplete="new-password" data-package-secret placeholder="'+(p.configured?'Saved — leave blank to retain':'Required')+'">'+
 '<label class="check"><input type="checkbox" data-package-enabled '+(p.enabled?'checked':'')+'> Enable tracking</label><label class="check"><input type="checkbox" data-package-free> I confirm this account has free API access and no paid overage.</label><div class="actions"><button type="button" class="primary" data-package-action="save">Save carrier</button><button type="button" data-package-action="remove">Remove credentials</button></div></details>').join('')+
 '<p class="subtle">Checks run in the background during Family Calendar refreshes; results are shared and cached. Numeric IDs with no carrier hint may use Ship24. USPS, OnTrac and other carriers depend on Ship24 coverage. Provider keys never appear on displays.</p></div>';
}
async function handlePackageAction(button){
 const action=button.dataset.packageAction;
 let body={hideDeliveredHours:Number($('packageRetention').value)};
 if(action!=='retention'){
  const root=button.closest('[data-package-provider]');
  if(action==='remove'&&!confirm('Remove these saved carrier credentials?'))return;
  body={provider:root.dataset.packageProvider,enabled:action==='save'&&root.querySelector('[data-package-enabled]').checked,confirmFree:root.querySelector('[data-package-free]').checked,id:root.querySelector('[data-package-id]')?.value||'',secret:root.querySelector('[data-package-secret]').value,remove:action==='remove'};
 }
 packageSettings=await api('/integrations/package-tracking',{method:'PUT',body});
 renderEditor();message('Package tracking settings saved.');
}
async function handleCalendarAdmin(button){
 const action=button.dataset.calendarAction,provider=button.dataset.provider;
 if(action==='refresh'){await loadCalendarAdmin(true);message(calendarError||'Calendar connections refreshed.');return}
 if(!['icloud','google','microsoft'].includes(provider))return;
 const section=button.closest('[data-calendar-provider]');if(!section)return;
 if(action==='save'){
  const choices=Array.from(section.querySelectorAll('select[data-calendar-choice]'));
  const selected=choices.filter(input=>input.value!=='off').map(input=>input.dataset.calendarId);
  const familyCalendarIds=choices.filter(input=>input.value==='family'||(input.value==='off'&&input.dataset.wasFamily==='1')).map(input=>input.dataset.calendarId);
  await api('/calendars/'+provider+'/selection',{method:'POST',body:{selected,familyCalendarIds}});
  message('Saved calendar purposes. Smart Family calendars are excluded from the normal calendar feed.');
 }else if(action==='discover'){
  const result=await api('/calendars/'+provider+'/discover',{method:'POST',body:{}});
  message('Discovered '+result.count+' calendars. New calendars are not used until you select a purpose.');
 }else if(action==='disconnect'){
  if(!confirm('Disconnect '+provider+' from Digitaloxide Calendar Connect? This removes its stored credentials and calendars from all displays.'))return;
  await api('/disconnect/'+provider,{method:'POST',body:{}});
  message('Disconnected '+provider+'. Other calendar connections were not changed.');
 }else if(action==='connect'&&provider==='icloud'){
  const username=section.querySelector('[data-icloud-email]')?.value.trim()||'';
  const password=section.querySelector('[data-icloud-password]')?.value||'';
  if(!username||!password)throw Error('Enter your Apple Account email and app-specific password.');
  await api('/icloud/connect',{method:'POST',body:{username,password}});
  message('iCloud connected. Choose each calendar’s purpose, then save.');
 }else if(action==='configure'&&provider!=='icloud'){
  const id=section.querySelector('[data-calendar-client]')?.value.trim()||'';
  const secret=section.querySelector('[data-calendar-secret]')?.value||'';
  await api('/provider-config/'+provider,{method:'POST',body:{id,secret}});
  message('Saved '+provider+' OAuth configuration. You can now connect the account.');
 }
 await loadCalendarAdmin(true);
}
const clockInfoOptions=[['none','None (clock only)'],['event','Next event'],['voyage','Voyage countdown'],['occasion','Next birthday or holiday']];
const reminderLeadOptions=['5','10','15','30','60'].map(v=>[v,v+' minutes']);
const reminderDurationOptions=['10','15','30','60'].map(v=>[v,v+' seconds']);
const reminderStyleOptions=[['full','Full-screen popup'],['banner','Compact banner']];
const profileExperienceFields=[['profileBackground','experienceBackground'],['profileReducedMotion','experienceReducedMotion'],['profileGameDay','experienceGameDay'],['profileSportsBranding','sportsBranding'],['profileSportsBrandLogos','sportsBrandLogos'],['profileClockLeft','clockInfoLeft'],['profileClockRight','clockInfoRight'],['profileMorning','experienceMorning'],['profileMorningSeconds','experienceMorningSeconds'],['profileReminderEnabled','eventReminderEnabled'],['profileReminderLead','eventReminderLead'],['profileReminderSeconds','eventReminderSeconds'],['profileReminderStyle','eventReminderStyle'],['profileReminderSound','eventReminderSound'],['profileNotificationVolume','notificationVolume'],['profileChoreReminderSound','choreReminderSound'],['profileChoreCompleteSound','choreCompleteSound'],['profileFamilyMessageSound','familyMessageSound'],['profileReminderAllDay','eventReminderAllDay'],['profileReminderRepeat','eventReminderRepeat']];
const nflTeams=Object.entries({"ARI":"Arizona Cardinals","ATL":"Atlanta Falcons","BAL":"Baltimore Ravens","BUF":"Buffalo Bills","CAR":"Carolina Panthers","CHI":"Chicago Bears","CIN":"Cincinnati Bengals","CLE":"Cleveland Browns","DAL":"Dallas Cowboys","DEN":"Denver Broncos","DET":"Detroit Lions","GB":"Green Bay Packers","HOU":"Houston Texans","IND":"Indianapolis Colts","JAX":"Jacksonville Jaguars","KC":"Kansas City Chiefs","LV":"Las Vegas Raiders","LAC":"Los Angeles Chargers","LAR":"Los Angeles Rams","MIA":"Miami Dolphins","MIN":"Minnesota Vikings","NE":"New England Patriots","NO":"New Orleans Saints","NYG":"New York Giants","NYJ":"New York Jets","PHI":"Philadelphia Eagles","PIT":"Pittsburgh Steelers","SEA":"Seattle Seahawks","SF":"San Francisco 49ers","TB":"Tampa Bay Buccaneers","TEN":"Tennessee Titans","WAS":"Washington Commanders"});
const mlbTeams=Object.entries({"ARI":"Arizona Diamondbacks","ATL":"Atlanta Braves","BAL":"Baltimore Orioles","BOS":"Boston Red Sox","CHC":"Chicago Cubs","CHW":"Chicago White Sox","CIN":"Cincinnati Reds","CLE":"Cleveland Guardians","COL":"Colorado Rockies","DET":"Detroit Tigers","HOU":"Houston Astros","KC":"Kansas City Royals","LAA":"Los Angeles Angels","LAD":"Los Angeles Dodgers","MIA":"Miami Marlins","MIL":"Milwaukee Brewers","MIN":"Minnesota Twins","NYM":"New York Mets","NYY":"New York Yankees","ATH":"Athletics","PHI":"Philadelphia Phillies","PIT":"Pittsburgh Pirates","SD":"San Diego Padres","SF":"San Francisco Giants","SEA":"Seattle Mariners","STL":"St. Louis Cardinals","TB":"Tampa Bay Rays","TEX":"Texas Rangers","TOR":"Toronto Blue Jays","WSH":"Washington Nationals"});
function sportsSettingsHTML(settings){
 return '<p>Follow up to five teams per league.</p>'+[['nfl',nflTeams],['mlb',mlbTeams]].map(([league,teams])=>{const field='sports'+league.toUpperCase(),chosen=settings[league+'Teams']||[settings[league+'Team']||'SEA'];return '<label class="check"><input type="checkbox" data-sport-bool="'+field+'" '+(settings[field]!==false?'checked':'')+'> Show '+league.toUpperCase()+'</label><div class="team-list">'+teams.map(([code,name])=>'<label><input type="checkbox" data-team-list="'+league+'" value="'+code+'" '+(chosen.includes(code)?'checked':'')+'> '+esc(name)+'</label>').join('')+'</div>'}).join('')+
 '<label>Display mode</label><select data-sport-field="sportsDisplayMode">'+[['single','Single game · live priority'],['rotate','Rotate games'],['scoreboard','Multi-game scoreboard']].map(([v,l])=>'<option value="'+v+'" '+((settings.sportsDisplayMode||'rotate')===v?'selected':'')+'>'+l+'</option>').join('')+'</select><label>Rotation interval</label><select data-sport-field="sportsRotateInterval">'+['0','10','20','30','60'].map(v=>'<option value="'+v+'" '+(String(settings.sportsRotateInterval??20)===v?'selected':'')+'>'+(v==='0'?'Manual only':v+' seconds')+'</option>').join('')+'</select><label class="check"><input type="checkbox" data-sport-bool="sportsAutoSeason" '+(settings.sportsAutoSeason!==false?'checked':'')+'> Skip off-season leagues</label>';
}
function applySportsChange(e,settings,changed){const t=e.target;if(t.dataset.teamList){const league=t.dataset.teamList,chosen=[...t.closest('.team-list').querySelectorAll('input:checked')].map(el=>el.value);if(!chosen.length||chosen.length>5){t.checked=!t.checked;message('Select one to five teams per league.');return}settings[league+'Teams']=chosen;settings[league+'Team']=chosen[0]}else if(t.dataset.sportField)settings[t.dataset.sportField]=t.value;else if(t.dataset.sportBool)settings[t.dataset.sportBool]=t.checked;else return;changed()}
$('profileSportsSettings').addEventListener('change',e=>{if(profileDraft)applySportsChange(e,profileDraft.settings,markProfileChanged)});
function renderEditor(){$('editor').innerHTML=calendarAdminHTML()}
$('editor').onclick=async e=>{
 const packageButton=e.target.closest('[data-package-action]');
 if(packageButton){packageButton.disabled=true;try{await handlePackageAction(packageButton)}catch(error){message('Package tracking: '+error.message)}finally{packageButton.disabled=false}return}
 const calendarButton=e.target.closest('[data-calendar-action]');
 if(calendarButton){
  calendarButton.disabled=true;
  try{await handleCalendarAdmin(calendarButton)}catch(error){calendarError=error.message;message('Calendar action failed: '+error.message)}
  finally{calendarButton.disabled=false}
  return;
 }
 const unavailable=e.target.closest('[data-calendar-unconfigured]');
 if(unavailable){e.preventDefault();message('A system administrator must configure this provider before signing in.');return}
};

/* Dashboard Profile Studio — no new TV app required. Profiles share the
   existing dashboard config schema and are stored by the calendar service. */
const Appearance=DigitaloxideAppearance;
const appearanceThemes=Object.fromEntries(Object.entries(Appearance.presets).map(([id,p])=>[id,p.slice(1,4)]));
$('profileTheme').innerHTML='<option value="system">Use light / dark preference</option>'+paletteOptions('digitaloxide')+'<option value="custom">Custom solid color</option>';
$('profilePaletteTiles').innerHTML=paletteTiles('','profile');
$('profilePaletteTiles').addEventListener('click',e=>{const tile=e.target.closest('[data-palette-choice]');if(!tile)return;$('profileTheme').value=tile.dataset.paletteChoice;$('profileTheme').dispatchEvent(new Event('change',{bubbles:true}))});
function profilePalettePreview(){
 if(!profileDraft)return;
 const p=Appearance.profile(profileDraft.settings,profileDraft.appearance,profileDraft.settings.theme==='light');
 $('profileAccent').value=p.accentColor;
 renderProfileBrandColors(p);
 $('profilePaletteTiles').querySelectorAll('[data-palette-choice]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.paletteChoice===$('profileTheme').value)));
 renderAppearancePreview($('profilePalettePreview'),p,$('profilePaletteWarning'));
}

const validCardHex=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
const brandColorControls=[['profileBrandTitleColor','profileBrandTitleCustom','dashboardTitleColor'],['profileBrandSubtitleColor','profileBrandSubtitleCustom','dashboardSubtitleColor']];
function renderProfileBrandColors(p){
 const settings=profileDraft.settings,low=[];
 for(const [pickerId,customId,key] of brandColorControls){
  const color=settings[key],custom=validCardHex(color),picker=$(pickerId);
  $(customId).checked=custom;picker.disabled=!custom;
  const effective=(custom?color:p.textColor).toLowerCase();if(picker.value!==effective)picker.value=effective;
  if(custom&&(key!=='dashboardSubtitleColor'||settings.dashboardSubtitleVisible!==false&&String(settings.dashboardSubtitle??'Home Command Center').trim())&&[p.backgroundColor,p.surfaceEnd||p.backgroundColor].some(bg=>Appearance.contrast(bg,color)<4.5))low.push(key==='dashboardTitleColor'?'title':'subtitle');
 }
 const warning=$('profileBrandColorWarning');warning.hidden=!low.length;
 warning.textContent=low.length?'Low '+low.join(' and ')+' contrast — choose a more distinct color for readability.':'';
}
function cardStyle(el,style={},opacity=10,text='#edf6ff',accent='#38bdf8'){
 const bg=validCardHex(style.backgroundColor)?style.backgroundColor:'#ffffff';
 const alpha=Math.round(Math.max(0,Math.min(100,style.opacity??opacity))*2.55).toString(16).padStart(2,'0');
 const fg=validCardHex(style.textColor)?style.textColor:text;
 const ac=validCardHex(style.accentColor)?style.accentColor:accent;
 el.style.setProperty('--slot-bg',bg+alpha);el.style.setProperty('--slot-fg',fg);
 el.style.setProperty('--slot-title',validCardHex(style.titleColor)?style.titleColor:fg);
 el.style.setProperty('--slot-accent',ac);el.style.setProperty('--slot-border',validCardHex(style.borderColor)?style.borderColor:'#ffffff2b');
}
function cloneProfileConfig(source){
 const initial=source&&typeof source==='object'?JSON.parse(JSON.stringify(source)):{};
 delete initial.services;
 if(initial.tileSizes&&typeof initial.tileSizes==='object')delete initial.tileSizes.Services;
 if(initial.widgetHeaders&&typeof initial.widgetHeaders==='object')delete initial.widgetHeaders.Services;
 const order=Array.isArray(initial.widgets)?initial.widgets.map(x=>x==='NFL'?'Sports':x).filter(x=>names.includes(x)):[];
 initial.widgets=[...new Set([...order,...names])];
 initial.dashboardTitle=typeof initial.dashboardTitle==='string'&&initial.dashboardTitle.trim()?initial.dashboardTitle:'Digitaloxide';
 initial.dashboardSubtitle=typeof initial.dashboardSubtitle==='string'?initial.dashboardSubtitle:'Home Command Center';
 initial.dashboardSubtitleVisible=initial.dashboardSubtitleVisible!==false;
 for(const [, ,key] of brandColorControls)if(!validCardHex(initial[key]))delete initial[key];
 initial.hidden=Array.isArray(initial.hidden)?initial.hidden.filter(x=>names.includes(x)):[];
 initial.tileSizes=initial.tileSizes&&typeof initial.tileSizes==='object'?initial.tileSizes:{};
 normalizeFiveBoxConfig(initial);
 initial.viewingDistance=['standard','close','room','far','custom'].includes(initial.viewingDistance)?initial.viewingDistance:'standard';
 initial.viewingDistanceFeet=Number.isInteger(initial.viewingDistanceFeet)?Math.max(1,Math.min(30,initial.viewingDistanceFeet)):7;
 initial.viewingScreenInches=Number.isFinite(initial.viewingScreenInches)&&initial.viewingScreenInches>=7&&initial.viewingScreenInches<=120?initial.viewingScreenInches:0;
 initial.stockLogos=initial.stockLogos!==false;
 initial.stockLogoSize=[80,100,125].includes(initial.stockLogoSize)?initial.stockLogoSize:100;
 initial.stockTickerLayout=['auto','large','balanced','compact'].includes(initial.stockTickerLayout)?initial.stockTickerLayout:'auto';
 for(const [,key] of tickerFieldControls)initial[key]=tickerDefault(key,initial);
 initial.stockRotateInterval=String(initial.stockRotateInterval??'15');
 initial.sportsBranding=['full','subtle','neutral'].includes(initial.sportsBranding)?initial.sportsBranding:'full';
 initial.sportsBrandLogos=initial.sportsBrandLogos===true;
 initial.familyMessagesSkipEmpty=initial.familyMessagesSkipEmpty!==false;
 initial.packageTrackingSkipEmpty=initial.packageTrackingSkipEmpty!==false;
 initial.weatherRotateInterval=String(initial.weatherRotateInterval??'20');
 initial.forecastLayout=initial.forecastLayout==='cards'?'cards':'list';
 for(const key of ['clockInfoLeft','clockInfoRight'])initial[key]=clockInfoOptions.some(([v])=>v===initial[key])?initial[key]:'none';
 for(const [key,choices,fallback] of [['eventReminderLead',reminderLeadOptions,'30'],['eventReminderSeconds',reminderDurationOptions,'15'],['eventReminderStyle',reminderStyleOptions,'full']])initial[key]=choices.some(([v])=>v===initial[key])?initial[key]:fallback;
 initial.notificationVolume=['0','25','50','75','100'].includes(String(initial.notificationVolume))?String(initial.notificationVolume):'100';
 for(const key of ['choreReminderSound','choreCompleteSound','familyMessageSound','eventReminderEnabled','eventReminderSound','eventReminderAllDay','eventReminderRepeat','experienceMorning'])initial[key]=initial[key]===true;
 initial.experienceMorningSeconds=['30','45','60'].includes(String(initial.experienceMorningSeconds))?String(initial.experienceMorningSeconds):'45';
 return initial;
}
function normalizeFiveBoxConfig(settings){
 settings.tvSlots=DashboardLayout.slots(settings);
 settings.tvBrowserSlots=splitLegacyWeather(DashboardLayout.classicSlots(settings),settings.weatherRotateInterval);
 settings.browserLayoutMode=DashboardLayout.layoutMode(settings);
 settings.browserLayoutSplit=[50,60,70].includes(settings.browserLayoutSplit)?settings.browserLayoutSplit:60;
 settings.tvBrowserStyle=true; // Retain the legacy field for old clients.
 settings.bottomStripEnabled=settings.bottomStripEnabled!==false;
 settings.bottomStripMode=DashboardLayout.bottomMode(settings);
 settings.bottomStripSeconds=DashboardLayout.bottomSeconds(settings);
 settings.bottomStripHeight=DashboardLayout.bottomHeight(settings);
}
function splitLegacyWeather(slots,interval){
 const seconds=Number(interval??20);
 return slots.map(slot=>{
  if(!slot.widgets.includes('Weather'))return slot;
  const replacements=seconds===0?['7-Day Forecast']:weatherChoices;
  return {...slot,widgets:[...new Set(slot.widgets.flatMap(w=>w==='Weather'?replacements:[w]))],
   seconds:slot.widgets.length===1&&seconds>0?Math.max(1,Math.min(3600,seconds)):slot.seconds};
 });
}
function activeProfileSlots(settings){return splitLegacyWeather(DashboardLayout.browserSlots(settings),settings.weatherRotateInterval)}
function profileLayoutPositions(settings){return DashboardLayout.layoutGeometry(DashboardLayout.layoutMode(settings),settings?.browserLayoutSplit).positions}
function renderLayoutLibrary(){
 const settings=profileDraft.settings,mode=DashboardLayout.layoutMode(settings);
 $('profileLayoutLibrary').innerHTML=DashboardLayout.layoutNames.map(name=>{
  const g=DashboardLayout.layoutGeometry(name,settings.browserLayoutSplit),label=DashboardLayout.layouts[name].label;
  return '<button type="button" class="layout-choice" data-layout-choice="'+name+'" aria-pressed="'+(name===mode)+'"><div class="layout-mini" aria-hidden="true" style="grid-template-columns:'+g.columns+';grid-template-rows:repeat('+g.rows+',minmax(0,1fr));grid-template-areas:'+esc(g.areas)+'">'+g.positions.map((_,i)=>'<i style="grid-area:'+'abcdef'[i]+'"></i>').join('')+'</div><strong>'+esc(label)+'</strong></button>';
 }).join('');
 $('profileLayoutSplitControl').hidden=!DashboardLayout.layoutGeometry(mode,settings.browserLayoutSplit).split;
 $('profileLayoutSplit').value=String(settings.browserLayoutSplit||60);
}
function renderCardPositionOptions(){
 const settings=profileDraft.settings,select=$('profileAppearanceSlot'),previous=select.value;
 select.innerHTML=profileLayoutPositions(settings).map((name,i)=>'<option value="'+DashboardLayout.slotId(i)+'">'+esc(name)+'</option>').join('')+'<option value="4" '+(!settings.bottomStripEnabled?'disabled':'')+'>Full-width bottom card</option>';
 select.value=[...select.options].some(o=>o.value===previous&&!o.disabled)?previous:String(profileSelectedSlot);
 if(!select.value)select.value='0';
}
function storeProfileSlots(settings,slots){
 const mode=DashboardLayout.layoutMode(settings);
 if(mode!=='classic'){settings.browserLayoutSlots={...settings.browserLayoutSlots,[mode]:slots};return}
 settings.tvBrowserSlots=slots;
 const previous=DashboardLayout.slots(settings);
 settings.tvSlots=slots.map((slot,i)=>{const widgets=[...new Set(slot.widgets.filter(w=>w!=='News'&&w!=='Chores'&&w!=='Mini Calendar'&&!DashboardLayout.familyWidgets.includes(w)).map(w=>weatherChoices.includes(w)?'Weather':w))];return {...slot,widgets:widgets.length||!slot.widgets.some(w=>w==='News'||w==='Chores'||w==='Mini Calendar'||DashboardLayout.familyWidgets.includes(w))?widgets:previous[i].widgets}});
}
function defaultTVSlots(){
 return [
  {id:0,widgets:['Clock'],seconds:30},
  {id:1,widgets:['Weather'],seconds:30},
  {id:2,widgets:['Calendar'],seconds:30},
  {id:3,widgets:['Photos'],seconds:30}
 ];
}
function emptyProfileDraft(){
 const base=cloneProfileConfig(config);
 base.timeZone="inherit";
 base.widgets=['Clock','Weather','Calendar','Photos',...names.filter(n=>!['Clock','Weather','Calendar','Photos'].includes(n))];
 base.hidden=base.widgets.filter(n=>!['Clock','Weather','Calendar','Photos'].includes(n));
 base.tileSizes={...base.tileSizes,Clock:'medium',Weather:'medium',Calendar:'large',Photos:'large'};
 base.browserLayoutMode='classic';base.browserLayoutSplit=60;delete base.browserLayoutSlots;
 base.tvSlots=defaultTVSlots();
 base.tvBrowserSlots=splitLegacyWeather(base.tvSlots,20);
 base.tvBrowserStyle=true;
 base.bottomStripEnabled=true;
 base.appearanceTheme='digitaloxide';base.cardOpacity=10;base.cardAppearance={};
 base.bottomStripMode='stocks';delete base.bottomStripWidgets;
 base.bottomStripSeconds=30;
 base.bottomStripHeight=14;
 base.weatherRotateInterval='20';
 return {name:'',description:'',settings:base,appearance:{backgroundColor:'#07111F',textColor:'#EDF6FF'},revision:0};
}
function profileSample(widget){
 if(widget==='MyVoyageBoard')return profileVoyageSample(profileDraft?.settings||{});
 const samples={
  'Clock':['◷','8:35 PM','Sunday · Dec 13'],
  'Weather':['☀','68°F','Rotating weather'],
  "Today's Weather":['☀','68°F','Current conditions'],
  '7-Day Forecast':['☁','Mon – Sun','Highs, lows and rain'],
  'Calendar':['▤','Upcoming','3 events today'],
  'Mini Calendar':['▦','Month at a glance','Calendar dates and event indicators'],
  'Photos':['▧','Family Photos','Rotating album'],
  'Now Playing':['♫','Now Playing','Apple TV'],
  'Sports':['🏈','SEA 24 – NYG 10','Q3 · Live'],
  'News':['▤','Latest headlines','Selected news categories'],
  'Chores':['✓','Family chores','Today’s progress'],
  'Household Messages':['▤','Family reminder','Active calendar messages'],
  'Package Tracking':['📦','Tracked packages','Tracking numbers from family calendar'],
  'Stocks':['↗','AAPL · NCLH','Market overview'],
  'MyVoyageBoard':['⚓','Next Voyage','Cruise countdown'],
  'Home Energy':['⚡','Home Energy','Solar & battery'],
  'Birthdays & Holidays':['🎂','Special Days','Upcoming events']
 };
 return samples[widget]||['◻',widget,''];
}
async function loadProfiles(render=true){
 try{
  const data=await api('/dashboard-profiles');
  dashboardProfiles=Array.isArray(data.profiles)?data.profiles:[];
  profilesLoaded=true;renderPairProfiles();
  renderDevices();renderProfileDirectory();
  if(activeProfileId&&activeProfileId!==defaultProfileId&&!deviceProfileId(activeProfileId)&&!dashboardProfiles.some(p=>p.id===activeProfileId)){
   activeProfileId='';profileDraft=emptyProfileDraft();profileChanged=false;
  }
  if(render)renderProfileStudio();
 }catch(error){message('Could not load dashboard profiles: '+error.message)}
}
function renderProfileDirectory(){
 const list=$('profileDirectoryList');if(!list)return;
 const usageLabel=id=>{const usage=profileDashboardUsage(id),assigned=usage.filter(u=>u.assigned).length,slots=usage.reduce((n,u)=>n+u.entries.length,0);return assigned+' default assignment'+(assigned===1?'':'s')+' · '+slots+' saved time slot'+(slots===1?'':'s')};
 const make=(id,name,sub)=>'<button type="button" class="directory-row" data-open-profile="'+esc(id)+'"><span><strong>'+esc(name)+'</strong><small>'+esc(sub)+'</small></span><span class="directory-edit">Edit →</span></button>';
 list.innerHTML=make(defaultProfileId,'Default Dashboard',usageLabel(defaultProfileId))+dashboardProfiles.map(p=>make(p.id,p.name,(p.description?p.description+' · ':'')+usageLabel(p.id))).join('');
 $('profileOverrideList').innerHTML=devices.map(d=>make('device:'+d.id,d.name,d.customDashboard?'Custom dashboard':d.profileName||'Default Dashboard')).join('')||'<p>No paired displays.</p>';
}
async function openProfileDirectoryItem(id,forceNew=false){
 if(!forceNew&&id===activeProfileId&&profileChanged){navigate('profiles');return}
 if(await selectProfile(id)!==false)navigate('profiles');
}
$('profileDirectory').onclick=e=>{const b=e.target.closest('[data-open-profile]');if(b)openProfileDirectoryItem(b.dataset.openProfile)};
$('profileDirectoryNew').onclick=()=>openProfileDirectoryItem('',true);
$('profileDirectoryBack').onclick=()=>navigate('profiles','list');
$('resumeProfileDraft').onclick=()=>navigate('profiles');
function renderProfileStudio(){
 const select=$('profileSelect');if(!select)return;
 if(!profileDraft)profileDraft=emptyProfileDraft();
 select.innerHTML='<option value="">＋ New dashboard</option><option value="__default__">Default Dashboard</option>'+
  dashboardProfiles.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('')+
  '<optgroup label="Individual display overrides">'+devices.map(d=>'<option value="device:'+esc(d.id)+'">'+esc(d.name)+(d.customDashboard?' · Custom':d.profileId?' · Assigned profile':' · Default')+'</option>').join('')+'</optgroup>';
 select.value=activeProfileId;
 $('profileName').value=profileDraft.name||'';
 const scoped=activeProfileId===defaultProfileId||deviceProfileId(activeProfileId);
 $('profileName').disabled=scoped;$('profileDesc').disabled=scoped;
 renderTimeZoneSettings();
 $('profileGreetingName').value=profileDraft.settings.name||'';
 $('profileColorScheme').value=profileDraft.settings.theme||'dark';
 $('profileClockFormat').value=String(profileDraft.settings.format||'12');
 $('profileBrandTitle').value=profileDraft.settings.dashboardTitle??'Digitaloxide';
 $('profileBrandSubtitle').value=profileDraft.settings.dashboardSubtitle??'Home Command Center';
 $('profileBrandSubtitleVisible').checked=profileDraft.settings.dashboardSubtitleVisible!==false;
 $('profileDesc').value=profileDraft.description||'';
 $('profileScopeHint').hidden=!deviceProfileId(activeProfileId);
 $('profileScopeHint').textContent=profileDraft.scopeSource==='profile'?'This display follows a saved profile. Saving a custom override will remove that assignment; edit the named profile instead to keep it.':'Changes here are saved only to this display. Other displays and the Default Dashboard are unchanged.';
 $('profileBg').value=profileDraft.appearance?.backgroundColor||'#07111f';
 $('profileText').value=profileDraft.appearance?.textColor||'#edf6ff';
 $('profileLayoutMode').value=profileDraft.settings.bottomStripEnabled?'five':'four';
 $('profileTheme').options[0].hidden=!scoped;
 $('profileTheme').value=profileDraft.settings.appearanceTheme||(scoped&&!profileDraft.settings.dashboardBackgroundColor&&!profileDraft.settings.dashboardTextColor&&profileDraft.scopeSource!=='profile'?'system':'custom');
 profilePalettePreview();
 $('profileOpacity').value=profileDraft.settings.cardOpacity??10;
 $('profileOpacityValue').textContent=$('profileOpacity').value+'%';
 renderProfileHeaderSettings();
 renderCardPositionOptions();
 $('profileAppearanceSlot').value=String(profileSelectedSlot);
 renderCardAppearance();
 $('profileDelete').disabled=!activeProfileId||scoped;
 $('profileDuplicate').disabled=!activeProfileId;
 renderTVSlots();
 $('profileOpenLive').disabled=false;
 for(const [id,key,def] of takeoverFields){const el=$(id);if(typeof def==='boolean')el.checked=profileDraft.settings[key]??def;else el.value=profileDraft.settings[key]??def;}
 $('profilePlexMode').value=profileDraft.settings.plexMode||'off';$('profilePlexSlot').value=String(profileDraft.settings.plexSlot??3);
 $('profilePlexAccount').value=profileDraft.settings.plexAccount||'';$('profilePlexPlayer').value=profileDraft.settings.plexPlayer||'';
 $('profilePlexPaused').checked=profileDraft.settings.plexShowPaused!==false;$('profilePlexSummary').checked=profileDraft.settings.plexShowSummary!==false;
 $('profilePlexArtworkSource').value=profileDraft.settings.plexArtworkSource||'auto';$('profilePlexEpisodeArt').value=profileDraft.settings.plexEpisodeArt||'series';$('profilePlexDimming').value=profileDraft.settings.plexDimming??65;
 for(const [id,k] of [['profilePlexPoster','plexPoster'],['profilePlexBackdrop','plexBackdrop'],['profilePlexProgress','plexProgress'],['profilePlexFinish','plexFinish']])$(id).checked=profileDraft.settings[k]!==false;
 showProfileTab(profileTab);
 setProfileSelect('profileWeatherRotation',profileDraft.settings.weatherRotateInterval??'20');
 $('profileBottomStripMode').value=bottomChoice(profileDraft.settings);
 renderNewsSettings();
 renderWidgetFields();
 setProfileSelect('profileBottomStripSeconds',profileDraft.settings.bottomStripSeconds||30);
 $('profileBottomStripHeight').value=String(profileDraft.settings.bottomStripHeight);
 $('profileTickerSymbols').value=profileDraft.settings.stockSymbols??'AAPL,MSFT,NVDA';
 $('profileStockLogos').checked=profileDraft.settings.stockLogos!==false;
 $('profileStockLogoSize').value=String(profileDraft.settings.stockLogoSize);
 $('profileTickerLayout').value=profileDraft.settings.stockTickerLayout;
 setProfileSelect('profileTickerRotation',profileDraft.settings.stockRotateInterval??'15');
 for(const [id,key] of tickerFieldControls)$(id).checked=tickerDefault(key,profileDraft.settings);
 $('profileSportsSettings').innerHTML=sportsSettingsHTML(profileDraft.settings);
 for(const [id,key] of profileExperienceFields){const el=$(id);if(el.type==='checkbox')el.checked=profileDraft.settings[key]===true;else el.value=profileDraft.settings[key]}
 updateProfileLayoutControls();
 renderProfilePreview();
 renderProfileDevices();
 updateProfileDirty();
}
function setProfileSelect(id,value){
 const select=$(id),v=String(value);
 for(const option of [...select.options])if(option.dataset.custom)option.remove();
 if(![...select.options].some(o=>o.value===v)){const option=document.createElement('option');option.value=v;option.textContent=v+' seconds';option.dataset.custom='true';select.append(option)}
 select.value=v;
}
function updateProfileLayoutControls(){
 $('profileMorningControls').hidden=!profileDraft.settings.experienceMorning;
 $('profileReminderControls').hidden=!profileDraft.settings.eventReminderEnabled;
 $('profileReminderRepeat').disabled=Number(profileDraft.settings.eventReminderLead)<=5;
 $('profileLayoutMode').value=profileDraft.settings.bottomStripEnabled?'five':'four';
 $('profileStripSection').hidden=!profileDraft.settings.bottomStripEnabled||profileSelectedSlot!==4;
 $('profileAppearanceSlot').querySelector('option[value="4"]').disabled=!profileDraft.settings.bottomStripEnabled;
 updateTakeoverControls();
 updateWidgetGrid();
 updateSettingsNavigation();
 $('profileNewsShortcut').hidden=!DashboardLayout.bottomWidgets(profileDraft.settings).includes('news');
 updateNewsControls();

}
function updateTakeoverControls(){
 const s=profileDraft.settings,mode=s.plexMode||'off';
 $('profileTakeoverRotationControls').hidden=s.takeoverPriority!=='rotate';
 $('profileSportsNotifyControls').hidden=s.sportsNotify!==true;
 $('profilePlexActiveControls').hidden=mode==='off';
 $('profilePlexSlotControls').hidden=mode!=='takeover';
 $('profilePlexArtworkSection').hidden=mode==='off';
 $('profilePlexInfoSection').hidden=mode==='off';
 $('profilePlexArtworkSectionDisabled').hidden=mode!=='off';
 $('profilePlexInfoSectionDisabled').hidden=mode!=='off';
 $('profileCinemaControls').hidden=mode!=='full';
 $('profilePlexDimmingControls').hidden=s.plexBackdrop===false;
}
function updateProfileDirty(){
 const isSaved=Boolean(activeProfileId&&!profileChanged&&profileDraft?.revision>0);
 $('profileDirty').textContent=profileChanged?'Unsaved profile changes':isSaved?'Saved profile':'New profile · Not saved';
 $('profileDirty').style.color=profileChanged?'#ffd090':'var(--muted)';
 $('profileSaveHint').textContent=profileChanged?'Unsaved changes':isSaved?'All changes saved':'New profile · not saved';
 $('resumeProfileDraft').hidden=!profileChanged;
 const canAssign=isSaved&&activeProfileId!==defaultProfileId&&!deviceProfileId(activeProfileId);
 $('profileAssignmentSummary').hidden=!canAssign;
 $('profileEditAssignments').disabled=!canAssign;
 $('profileAssign').disabled=!canAssign;
 if(!canAssign)closeAssignment();
 $('profileOpenLive').disabled=!profileDraft;
 $('profilePreviewFull').disabled=!profileDraft;
 $('profileSave').textContent=activeProfileId?'Save changes':'Save dashboard profile';
}
function markProfileChanged(){
 profileChanged=true;
 profilePalettePreview();updateProfileLayoutControls();updateProfileDirty();renderProfilePreview();

}
// Widget editing uses the profile draft only. Account integrations are not profile fields.
const widgetDefinitions=[
 ['weather','☀','Weather',["Weather","Today's Weather","7-Day Forecast"]],
 ['sports','🏈','Sports',['Sports']],['news','▤','News',['News','news']],
 ['stocks','↑','Stocks',['Stocks','stocks']],['photos','▧','Photos',['Photos']],
 ['calendar','▤','Calendar',['Calendar','Mini Calendar']],['clock','◷','Clock',['Clock']],
 ['voyage','⚓','MyVoyageBoard',['MyVoyageBoard']],['birthdays','🎂','Birthdays & Holidays',['Birthdays & Holidays']],
 ['facts','✧','Random facts',['facts']],['playing','♫','Now Playing',['Now Playing']],
 ['energy','⚡','Home Energy',['Home Energy']],
 ['family','▤','Household Messages',['Household Messages']],['packages','📦','Package Tracking',['Package Tracking']]
];
let activeWidget='';
const widgetFields=[
 ['profileWeatherUnit','unit','F'],['profileWeatherRotate','weatherRotateInterval','20'],['profileForecastLayout','forecastLayout','list'],
 ['profilePhotoAlbum','photoAlbum',''],['profilePhotoInterval','photoInterval','20'],
 ['profileStockCount','stockDisplayCount','2'],['profileStockCharts','showStockCharts',true],
 ['profileClockSeconds','seconds',true],['profileMidnightAllDay','midnightAsAllDay',true],['profileMiniCalendarView','miniCalendarView','month'],['profileCalendarWeekStart','calendarWeekStart','sunday'],['profileCalendarEventColors','calendarEventColors',true],
 ['profileHolidays','showUSHolidays',true],['profileBirthdays','showBirthdayEvents',true],
 ['profileVoyageShowPhoto','voyageShowPhoto',true],['profileVoyagePhotoLayout','voyagePhotoLayout','stacked'],['profileVoyageShowCountdown','voyageShowCountdown',true],['profileVoyageRotateSeconds','voyageRotateSeconds','30'],
 ['profileVoyageName','voyageName',''],['profileVoyageDate','voyageDate',''],['profileVoyageShip','voyageShip',''],['profileVoyagePort','voyagePort',''],
 ['profileEnergyCapacity','energyCapacity','5'],['profileEnergyPercent','energyPercent',''],['profileEnergyLoad','energyLoad',''],['profileEnergySolar','energySolar',''],
 ['profileFamilySkip','familyMessagesSkipEmpty',true],['profilePackageSkip','packageTrackingSkipEmpty',true]
];
function renderWidgetFields(){
 const settings=profileDraft.settings;
 if(activeWidget==='photos')renderProfilePhotoChoices();
 for(const [id,key,def] of widgetFields){
  const field=$(id),value=settings[key]??def;
  if(typeof def==='boolean')field.checked=value!==false;
  else if(['profileWeatherRotate','profilePhotoInterval'].includes(id))setProfileSelect(id,value);
  else field.value=value;
 }
 renderProfileVoyageStatus();
 $('profileWeatherZip').value=settings.zip||'';
 $('profileGeoResults').replaceChildren();
 $('profileWeatherPlace').textContent='Current weather location: '+(settings.place?.name||settings.zip||'Not selected');
}
for(const [id,key,def] of widgetFields)$(id).addEventListener('change',e=>{
 if(!profileDraft)return;
 if(!e.target.checkValidity()){e.target.reportValidity();e.target.value=profileDraft.settings[key]??def;return}
 profileDraft.settings[key]=typeof def==='boolean'?e.target.checked:e.target.value.trim();
 if(key==='weatherRotateInterval')setProfileSelect('profileWeatherRotation',e.target.value);
 markProfileChanged();
});
function updateWidgetGrid(){
 if(!profileDraft)return;
 const settings=profileDraft.settings;
 const active=new Set(activeProfileSlots(settings).flatMap(slot=>slot.widgets));
 if(settings.bottomStripEnabled)for(const w of DashboardLayout.bottomWidgets(settings))active.add(w);
 const holder=$('profileWidgetGrid');
 holder.hidden=Boolean(activeWidget);$('profileWidgetEditor').hidden=!activeWidget;
 if(!holder.children.length){
  holder.innerHTML=widgetDefinitions.map(([id,icon,title])=>'<button type="button" class="widget-choice" data-widget-choice="'+id+'" aria-pressed="false"><span aria-hidden="true">'+icon+'</span><span><strong>'+esc(title)+'</strong><small></small></span></button>').join('');
 }
 for(const [id,,,widgets] of widgetDefinitions){
  const button=holder.querySelector('[data-widget-choice="'+id+'"]'),status=button.querySelector('small');
  const used=widgets.some(w=>active.has(w)),takeover=id==='playing'&&['full','takeover'].includes(settings.plexMode)||id==='sports'&&settings.experienceGameDay;
  button.setAttribute('aria-pressed',String(id===activeWidget));
  status.textContent=used?'In layout':takeover?'Takeover enabled':'Not in layout';
  status.classList.toggle('widget-used',used||takeover);
 }
 for(const panel of document.querySelectorAll('[data-widget-panel]')){
  panel.hidden=panel.dataset.widgetPanel!==activeWidget;
 }
}
// All profile setting groups use the same single-detail navigation as Widgets.
const settingsGroups={
 appearance:[
  ['personalization','◉','Personalization',s=>s.name?'Greeting configured':'Default greeting'],
  ['time','◷','Date & time',()=>zoneLabel(profileEffectiveZone())],
  ['branding','◈','Branding & theme',s=>(Appearance.presets[$('profileTheme').value]?.[0]||({system:'Viewer preference',custom:'Custom palette'})[$('profileTheme').value]||'Dashboard palette')],
  ['headers','▤','Card headers',s=>({full:'All titles visible',hidden:'All headers hidden',icon:'Icons only',custom:'Customized individually'})[s.cardHeaderMode]||'All titles visible'],
  ['cards','▣','Card appearance',s=>{const count=Object.values(s.cardAppearance||{}).filter(v=>v&&Object.keys(v).length).length;return count?count+' customized '+(count===1?'card':'cards'):'Dashboard defaults'}],
  ['displays','▭','Display preferences',()=> 'Per-display controls']
 ],
 smart:[
  ['priority','⇄','Full-screen priority',s=>({plex:'Prioritize Plex',sports:'Prioritize live sports',first:'First active experience',rotate:'Timed rotation',notify:'Plex + sports notifications'})[s.takeoverPriority]||'Prioritize Plex'],
  ['sports','🏈','Live sports',s=>s.experienceGameDay&&s.sportsNotify?'Takeover + notifications':s.experienceGameDay?'Takeover enabled':s.sportsNotify?'Notifications enabled':'Disabled'],
  ['plex','♫','Plex playback',s=>({card:'Dedicated card',takeover:'Replace a card',full:'Full-screen cinema'})[s.plexMode]||'Off'],
  ['artwork','▧','Cinema & artwork',s=>!s.plexMode||s.plexMode==='off'?'Plex off':({plex:'Plex only',tmdb:'TMDB only'})[s.plexArtworkSource]||'Automatic artwork'],
  ['playback','◷','Playback information',s=>!s.plexMode||s.plexMode==='off'?'Plex off':s.plexProgress!==false&&s.plexFinish!==false?'Progress + finish time':s.plexProgress!==false?'Progress only':s.plexFinish!==false?'Finish time only':'Hidden']
 ],
 experience:[
  ['background','◈','Living backgrounds',s=>s.experienceBackground?'Enabled':'Disabled'],
  ['briefing','☀','Morning briefing',s=>s.experienceMorning?'Enabled · '+(s.experienceMorningSeconds||45)+' seconds':'Disabled'],
  ['reminders','▤','Calendar reminders',s=>s.eventReminderEnabled?(s.eventReminderLead||10)+' min before event':'Disabled'],
  ['motion','✧','Motion & animations',s=>s.experienceReducedMotion?'Reduced motion':'Standard motion']
 ]
};
const activeSettingsSection={appearance:'',smart:'',experience:''};
function updateSettingsNavigation(){
 if(!profileDraft)return;
 for(const [group,sections] of Object.entries(settingsGroups)){
  const grid=document.querySelector('[data-settings-grid="'+group+'"]'),editor=document.querySelector('[data-settings-editor="'+group+'"]'),active=activeSettingsSection[group];
  if(!grid.children.length)grid.innerHTML=sections.map(([id,icon,title])=>'<button type="button" class="widget-choice" data-settings-choice="'+id+'" aria-pressed="false"><span aria-hidden="true">'+icon+'</span><span><strong>'+esc(title)+'</strong><small></small></span></button>').join('');
  grid.hidden=Boolean(active);editor.hidden=!active;
  for(const [id,,,status] of sections){
   const button=grid.querySelector('[data-settings-choice="'+id+'"]'),label=button.querySelector('small');
   const summary=status(profileDraft.settings);
   label.textContent=summary;
   label.classList.toggle('widget-used',group!=='appearance'&&(summary.includes('enabled')||summary.startsWith('Enabled')||summary.startsWith('Takeover')||summary.includes('min before event')));
   button.setAttribute('aria-pressed',String(id===active));
  }
  editor.querySelectorAll('[data-settings-panel]').forEach(panel=>panel.hidden=panel.dataset.settingsPanel!==active);
 }
}
function openSettingsSection(group,id='',focus=false){
 if(!settingsGroups[group])return;
 const valid=settingsGroups[group].some(section=>section[0]===id);
 const previous=activeSettingsSection[group];
 activeSettingsSection[group]=valid?id:'';
 showProfileTab(group);updateSettingsNavigation();
 if(focus){
  if(valid)document.querySelector('[data-settings-back="'+group+'"]').focus();
  else document.querySelector('[data-settings-grid="'+group+'"] [data-settings-choice="'+previous+'"]')?.focus();
 }
}
document.querySelectorAll('[data-settings-grid]').forEach(grid=>grid.onclick=e=>{
 const button=e.target.closest('[data-settings-choice]');if(button)openSettingsSection(grid.dataset.settingsGrid,button.dataset.settingsChoice,true);
});
document.querySelectorAll('[data-settings-back]').forEach(button=>button.onclick=()=>openSettingsSection(button.dataset.settingsBack,'',true));
document.querySelectorAll('[data-settings-link]').forEach(button=>button.onclick=()=>openSettingsSection(...button.dataset.settingsLink.split('/'),true));
function selectWidget(id,focus=false){
 if(!widgetDefinitions.some(item=>item[0]===id))return;
 activeWidget=id;updateWidgetGrid();if(id==='photos')loadProfilePhotoChoices();
 if(focus)$('profileWidgetsBack').focus();
}
$('profileWidgetGrid').onclick=e=>{const b=e.target.closest('[data-widget-choice]');if(b)selectWidget(b.dataset.widgetChoice,true)};
$('profileWidgetsBack').onclick=()=>{const previous=activeWidget;activeWidget='';updateWidgetGrid();$('profileWidgetGrid').querySelector('[data-widget-choice="'+previous+'"]')?.focus()};
$('profileWidgetEditor').onclick=e=>{
 const service=e.target.closest('[data-open-service]'),tab=e.target.closest('[data-open-profile-tab]');
 if(service)navigate('services',service.dataset.openService);
 if(tab){if(tab.dataset.openProfileSection)openSettingsSection(tab.dataset.openProfileTab,tab.dataset.openProfileSection,true);else showProfileTab(tab.dataset.openProfileTab)}
 if(e.target.closest('[data-edit-fifth]')){if(profileDraft.settings.bottomStripEnabled)selectProfileSlot(4,true);else {showProfileTab('layout');$('profileLayoutMode').focus()}}
};
$('profileWeatherZip').oninput=()=>{$('profileGeoResults').textContent='Select Find location to apply a new city or ZIP.'};
async function lookupProfileWeather(){
 const draft=profileDraft,q=$('profileWeatherZip').value.trim(),holder=$('profileGeoResults');
 if(!draft||q.length<2){holder.textContent='Enter a city or ZIP code.';return}
 const sequence=++weatherSearchSequence;
 const current=()=>sequence===weatherSearchSequence&&draft===profileDraft&&$('profileWeatherZip').value.trim()===q;
 holder.textContent='Searching…';
 try{
  let options;
  if(/^\d{5}$/.test(q)){
   const r=await fetch('https://api.zippopotam.us/us/'+encodeURIComponent(q));
   if(!r.ok)throw Error('ZIP code not found');const data=await r.json();
   options=(data.places||[]).map(p=>({name:p['place name']+', '+p.state,lat:Number(p.latitude),lon:Number(p.longitude)}));
  }else{
   const r=await fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&name='+encodeURIComponent(q));
   if(!r.ok)throw Error('Location lookup failed');const data=await r.json();
   options=(data.results||[]).map(p=>({name:[p.name,p.admin1,p.country].filter(Boolean).join(', '),lat:Number(p.latitude),lon:Number(p.longitude)}));
  }
  if(!current())return;
  holder.replaceChildren();
  options=options.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon));
  if(!options.length){holder.textContent='No matching locations.';return}
  for(const place of options){
   const button=document.createElement('button');button.type='button';button.textContent=place.name;button.style.margin='4px';
   button.onclick=()=>{if(!current())return;draft.settings.zip=q;draft.settings.place=place;$('profileWeatherPlace').textContent='Current weather location: '+place.name;holder.textContent='Location selected. Save changes to apply.';markProfileChanged()};
   holder.append(button);
  }
 }catch(error){if(current())holder.textContent='Lookup unavailable: '+error.message}
}
let weatherSearchSequence=0;
$('profileGeoLookup').onclick=lookupProfileWeather;
const newsFields=[['profileNewsLocation','newsLocation',''],['profileNewsKeywords','newsKeywords',''],['profileNewsStyle','newsStyle','headline'],['profileNewsRotate','newsRotateSeconds',15],['profileNewsRefresh','newsRefreshMinutes',15],['profileNewsAge','newsMaxAgeHours',24],['profileNewsOrder','newsCategoryOrder','mixed'],['profileNewsSource','newsShowSource',true],['profileNewsLogo','newsShowLogo',true],['profileNewsTime','newsShowTime',true]];
function updateNewsControls(){
 const settings=profileDraft.settings,chosen=settings.newsCategories||['top'];
 $('profileNewsLocal').hidden=!chosen.includes('local');$('profileNewsCustom').hidden=!chosen.includes('custom');$('profileNewsRSS').hidden=!chosen.includes('rss');
 const zip=String(settings.zip||'').trim(),place=String(settings.place?.name||'').trim();
 const location=place&&/^\d{5}$/.test(zip)?place+' · ZIP '+zip:place||zip;
 $('profileNewsWeatherLocation').textContent=settings.newsLocation?.trim()?'Using your news-location override. Clear it to follow weather.':location?'Automatically following weather: '+location:'Set a city or ZIP for weather, or enter a news-location override.';
}
function rssBrandingFor(url){
 const branding=Array.isArray(profileDraft.settings.newsRSSBranding)?profileDraft.settings.newsRSSBranding:[];
 return branding.find(b=>b?.url===url)||{url,name:'',categoryLabel:'',logoURL:'',showLogo:true};
}
function renderRSSBranding(){
 const urls=Array.isArray(profileDraft.settings.newsRSSFeeds)?profileDraft.settings.newsRSSFeeds:[];
 $('profileRSSBranding').innerHTML=urls.map((url,i)=>{
  const b=rssBrandingFor(url);let host=url;
  try{host=new URL(url).hostname}catch{}
  return '<section class="rss-feed-editor" data-rss-index="'+i+'"><h4>'+esc(b.name||host)+'</h4><span class="rss-url">'+esc(url)+'</span>'+
   '<div class="profile-bottom-options"><div><label for="rss-name-'+i+'">Publisher name</label><input id="rss-name-'+i+'" data-rss-field="name" maxlength="100" value="'+esc(b.name||'')+'" placeholder="Automatic"></div>'+
   '<div><label for="rss-category-'+i+'">Category label</label><input id="rss-category-'+i+'" data-rss-field="categoryLabel" maxlength="40" value="'+esc(b.categoryLabel||'')+'" placeholder="e.g. Local News"></div></div>'+
   '<label for="rss-logo-'+i+'">Logo URL (optional)</label><input id="rss-logo-'+i+'" data-rss-field="logoURL" maxlength="2048" inputmode="url" value="'+esc(b.logoURL||'')+'" placeholder="Automatic RSS logo or website icon">'+
   '<label class="check"><input type="checkbox" data-rss-field="showLogo" '+(b.showLogo!==false?'checked':'')+'> Show this publisher’s logo</label></section>';
 }).join('');
}
$('profileRSSBranding').onchange=e=>{
 const field=e.target.dataset.rssField,card=e.target.closest('[data-rss-index]');if(!profileDraft||!field||!card)return;
 const urls=profileDraft.settings.newsRSSFeeds||[],url=urls[Number(card.dataset.rssIndex)];if(!url)return;
 const branding=urls.map(rssBrandingFor),entry=branding.find(b=>b.url===url);
 entry[field]=field==='showLogo'?e.target.checked:e.target.value.trim();
 profileDraft.settings.newsRSSBranding=branding;
 if(field==='name'){let display=entry.name;try{if(!display)display=new URL(url).hostname}catch{}card.querySelector('h4').textContent=display||url}
 markProfileChanged();
};
function renderNewsSettings(){
 const chosen=profileDraft.settings.newsCategories||['top'];
 $('profileNewsCategories').innerHTML=Object.entries(newsCategories).map(([key,label])=>'<label><input type="checkbox" data-news-category="'+key+'" '+(chosen.includes(key)?'checked':'')+'>'+esc(label)+'</label>').join('');
 for(const [id,key,def] of newsFields){const el=$(id);if(typeof def==='boolean')el.checked=profileDraft.settings[key]??def;else el.value=profileDraft.settings[key]??def;}
 $('profileNewsRSSFeeds').value=(profileDraft.settings.newsRSSFeeds||[]).join('\n');renderRSSBranding();
 updateNewsControls();
}
$('profileNewsCategories').onchange=e=>{
 const input=e.target;if(!profileDraft||!input.dataset.newsCategory)return;
 const chosen=[...$('profileNewsCategories').querySelectorAll('input:checked')].map(el=>el.dataset.newsCategory);
 if(!chosen.length){input.checked=true;message('Choose at least one news category.');return}
 profileDraft.settings.newsCategories=chosen;markProfileChanged();
};
for(const [id,key,def] of newsFields)$(id).onchange=e=>{
 if(!profileDraft)return;profileDraft.settings[key]=typeof def==='boolean'?e.target.checked:typeof def==='number'?Number(e.target.value):e.target.value.trim();updateNewsControls();markProfileChanged();
};
$('profileNewsRSSFeeds').onchange=e=>{
 if(!profileDraft)return;
 const urls=[...new Set(e.target.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
 profileDraft.settings.newsRSSBranding=urls.map(rssBrandingFor);
 profileDraft.settings.newsRSSFeeds=urls;
 renderRSSBranding();markProfileChanged();
};
$('profileNewsLocalOnly').onclick=()=>{
 if(!profileDraft)return;
 profileDraft.settings.newsCategories=['local'];
 profileDraft.settings.newsLocation='';
 renderNewsSettings();markProfileChanged();
};
$('profileNewsShortcut').onclick=()=>{showProfileTab('widgets');selectWidget('news',true)};
function bottomChoice(settings){const current=DashboardLayout.bottomWidgets(settings);return Object.keys(bottomChoices).find(k=>bottomChoices[k].length===current.length&&bottomChoices[k].every(v=>current.includes(v)))||'stocks'}
function bottomLabel(settings){return ({stocks:'Stocks',facts:'Random facts',both:'Stocks + facts',news:'News','stocks-news':'Stocks + news','facts-news':'Random facts + news',all:'Stocks + news + facts'})[bottomChoice(settings)]}
function setBottomChoice(settings,choice){const widgets=bottomChoices[choice];if(!widgets)return;settings.bottomStripWidgets=widgets.slice();const fallback=widgets.filter(w=>w!=='news');if(fallback.length)settings.bottomStripMode=fallback.length===2?'both':fallback[0];}
function slotEditorHTML(slots,index=0,settings=null){
 const positions=profileLayoutPositions(settings),slotIndex=DashboardLayout.slotIndex(index),slot=slots[slotIndex];
 const map='<div class="profile-slot-map">'+slots.map((item,i)=>{
  const id=DashboardLayout.slotId(i);
  return '<button type="button" draggable="true" class="profile-slot-choice" data-select-slot="'+id+'" aria-pressed="'+(id===index)+'"><span>'+esc(positions[i])+'</span><strong>'+esc(item.widgets.join(' · ')||'Empty')+'</strong></button>';
 }).join('')+(settings?.bottomStripEnabled?'<button type="button" class="profile-slot-choice" data-select-slot="4" aria-pressed="'+(index===4)+'"><span>Full-width bottom card</span><strong>'+bottomLabel(settings)+'</strong></button>':'')+'</div>';
 if(index===4||!slot)return map;
 return map+'<div class="profile-slot-editor" data-profile-slot="'+index+'">'+
 '<h3>'+esc(positions[slotIndex])+'</h3>'+
 '<div class="profile-slot-picks">'+[names[0],...weatherChoices,...names.slice(2),'Mini Calendar','News','Chores',...DashboardLayout.familyWidgets].map(n=>
 '<label><input type="checkbox" data-tv-widget="'+esc(n)+'" '+(slot.widgets.includes(n)?'checked':'')+'>'+esc(n)+'</label>').join('')+
 '</div>'+(slot.widgets.includes('News')?'<p class="subtle">Configure categories under Widgets → News.</p>':'')+(slot.widgets.some(w=>DashboardLayout.familyWidgets.includes(w))?'<p class="subtle">Configure empty behavior under Widgets.</p>':'')+'<p class="profile-slot-order">'+esc(slot.widgets.length?slot.widgets.join(' → '):'No widgets selected')+'</p>'+
 '<label>Rotate every</label><select data-tv-rotate aria-label="Rotation interval for '+esc(positions[slotIndex])+'">'+rotationOptions(slot.seconds,true)+'</select>'+
 (slots.length>1?'<label>Swap cards</label><div class="actions"><select data-swap-target aria-label="Swap with">'+positions.map((name,i)=>i===slotIndex?'':'<option value="'+DashboardLayout.slotId(i)+'">'+esc(name)+'</option>').join('')+'</select><button type="button" data-swap-card>Swap</button></div>':'')+'</div>';
}
function renderTVSlots(){
 if(!profileDraft)return;
 const slots=activeProfileSlots(profileDraft.settings);
 if(profileSelectedSlot===4?!profileDraft.settings.bottomStripEnabled:!slots[DashboardLayout.slotIndex(profileSelectedSlot)])profileSelectedSlot=0;
 renderLayoutLibrary();renderCardPositionOptions();
 $('profileTVSlots').innerHTML=slotEditorHTML(slots,profileSelectedSlot,profileDraft.settings);
 $('profileStripSection').hidden=profileSelectedSlot!==4||!profileDraft.settings.bottomStripEnabled;
}
function rotationOptions(current,allowFixed=false){
 const values=[...(allowFixed?[0]:[]),10,15,20,30,60,120,300];
 if(!values.includes(current))values.push(current);
 return values.sort((a,b)=>a-b).map(v=>'<option value="'+v+'" '+(current===v?'selected':'')+'>'+ (v===0?'Do not rotate':v<60?v+' seconds':v/60+' minute'+(v===60?'':'s'))+'</option>').join('');
}
function applySlotChange(target,settings,holder){
 const node=target.closest('[data-profile-slot]');if(!node||!holder)return false;
 const slots=JSON.parse(JSON.stringify(activeProfileSlots(settings)));
 const index=Number(node.dataset.profileSlot),slot=slots[DashboardLayout.slotIndex(index)],widget=target.dataset.tvWidget;
 if(widget){
  slot.widgets=slot.widgets.filter(w=>w!==widget);
  if(target.checked)slot.widgets.push(widget);
  if(slot.widgets.length>1&&!slot.seconds)slot.seconds=30;
 }else if(target.matches('[data-tv-rotate]'))slot.seconds=Number(target.value);
 else return false;
 storeProfileSlots(settings,slots);
 holder.innerHTML=slotEditorHTML(slots,index,holder.id==='profileTVSlots'?settings:null);
 const replacement=widget?[...holder.querySelectorAll('[data-tv-widget]')].find(input=>input.dataset.tvWidget===widget):holder.querySelector('[data-tv-rotate]');
 replacement?.focus();return true;
}
function selectProfileSlot(index,focus=false){
 if(!profileDraft||!Number.isInteger(index)||index<0||(index===4?!profileDraft.settings.bottomStripEnabled:!activeProfileSlots(profileDraft.settings)[DashboardLayout.slotIndex(index)]))return;
 showProfileTab('layout');profileSelectedSlot=index;$('profileAppearanceSlot').value=String(index);renderCardAppearance();renderTVSlots();renderProfilePreview();
 if(focus)$('profileTVSlots').querySelector('[data-select-slot="'+index+'"]')?.focus();
}
$('profileTVSlots').onclick=e=>{
 const button=e.target.closest('[data-select-slot]');if(button)selectProfileSlot(Number(button.dataset.selectSlot),true);
 if(e.target.closest('[data-swap-card]'))swapProfileCards(profileSelectedSlot,Number($('profileTVSlots').querySelector('[data-swap-target]').value));
};
function swapProfileCards(from,to){
 if(!profileDraft||from===to||from===4||to===4)return;
 const slots=activeProfileSlots(profileDraft.settings),a=DashboardLayout.slotIndex(from),b=DashboardLayout.slotIndex(to);
 if(!slots[a]||!slots[b])return;
 [slots[a],slots[b]]=[{...slots[b],id:a},{...slots[a],id:b}];
 storeProfileSlots(profileDraft.settings,slots);renderTVSlots();markProfileChanged();
}
let draggedLayoutSlot=null;
$('profileTVSlots').addEventListener('dragstart',e=>{const b=e.target.closest('[data-select-slot][draggable=true]');if(!b)return;draggedLayoutSlot=Number(b.dataset.selectSlot);e.dataTransfer.setData('text/plain',String(draggedLayoutSlot));e.dataTransfer.effectAllowed='move'});
$('profileTVSlots').addEventListener('dragover',e=>{if(draggedLayoutSlot!==null&&e.target.closest('[data-select-slot][draggable=true]'))e.preventDefault()});
$('profileTVSlots').addEventListener('drop',e=>{const b=e.target.closest('[data-select-slot][draggable=true]');if(b&&draggedLayoutSlot!==null){e.preventDefault();swapProfileCards(draggedLayoutSlot,Number(b.dataset.selectSlot))}draggedLayoutSlot=null});
$('profileTVSlots').addEventListener('dragend',()=>{draggedLayoutSlot=null});
$('profileLayoutLibrary').onclick=e=>{
 const b=e.target.closest('[data-layout-choice]');if(!profileDraft||!b)return;
 profileDraft.settings.browserLayoutMode=b.dataset.layoutChoice;profileSelectedSlot=0;renderTVSlots();$('profileAppearanceSlot').value='0';renderCardAppearance();markProfileChanged();$('profileLayoutLibrary').querySelector('[data-layout-choice="'+b.dataset.layoutChoice+'"]')?.focus();
};
$('profileLayoutSplit').onchange=e=>{if(!profileDraft)return;profileDraft.settings.browserLayoutSplit=Number(e.target.value);renderLayoutLibrary();markProfileChanged()};
$('profileTVSlots').onchange=e=>{
 if(profileDraft&&applySlotChange(e.target,profileDraft.settings,$('profileTVSlots')))markProfileChanged();
};
$('profileLayoutMode').onchange=e=>{if(!profileDraft)return;profileDraft.settings.bottomStripEnabled=e.target.value==='five';if(!profileDraft.settings.bottomStripEnabled&&$('profileAppearanceSlot').value==='4'){$('profileAppearanceSlot').value='0';renderCardAppearance()}renderTVSlots();markProfileChanged()};
function renderCardAppearance(){
 const index=$('profileAppearanceSlot').value||'0', values=profileDraft.settings.cardAppearance?.[index]||{};
 const colors={backgroundColor:'#ffffff',textColor:profileDraft.appearance.textColor,titleColor:profileDraft.appearance.textColor,accentColor:profileDraft.settings.dashboardAccentColor||appearanceThemes[profileDraft.settings.appearanceTheme]?.[2]||'#38bdf8',borderColor:'#ffffff'};
 $('profileCardColors').innerHTML=Object.entries(colors).map(([key,fallback])=>'<div class="tv-color-row"><label>'+({backgroundColor:'Background',textColor:'Text',titleColor:'Title',accentColor:'Accent',borderColor:'Border'}[key])+' <input type="color" data-card-color="'+key+'" value="'+esc(validCardHex(values[key])?values[key]:fallback)+'"></label><label><input type="checkbox" data-card-inherit="'+key+'" '+(!values[key]?'checked':'')+'> Inherit</label></div>').join('')+'<label><input type="checkbox" id="cardInheritOpacity" '+(values.opacity==null?'checked':'')+'> Inherit dashboard opacity</label><input type="range" id="cardSlotOpacity" min="0" max="100" value="'+(values.opacity??profileDraft.settings.cardOpacity??10)+'"><output id="cardSlotOpacityValue">'+(values.opacity??profileDraft.settings.cardOpacity??10)+'%</output>';
 $('profileCardColors').insertAdjacentHTML('beforeend','<label for="cardSlotFontScale">Text size</label><select id="cardSlotFontScale"><option value="">Use viewing distance</option>'+[80,90,100,110,120,130,140,150,160].map(n=>'<option value="'+n+'"'+(values.fontScale===n?' selected':'')+'>'+n+'%</option>').join('')+'</select>');
 $('cardSlotOpacity').disabled=values.opacity==null;
}
function selectedCardAppearance(){const settings=profileDraft.settings;settings.cardAppearance??={};return settings.cardAppearance[$('profileAppearanceSlot').value]??={};}
$('profileAppearanceSlot').onchange=renderCardAppearance;
$('profileCardColors').oninput=e=>{const t=e.target,v=selectedCardAppearance();if(t.dataset.cardColor){v[t.dataset.cardColor]=t.value;const box=$('profileCardColors').querySelector('[data-card-inherit="'+t.dataset.cardColor+'"]');box.checked=false}else if(t.id==='cardSlotOpacity'){v.opacity=Number(t.value);$('cardSlotOpacityValue').textContent=t.value+'%'}else return;markProfileChanged()};
$('profileCardColors').onchange=e=>{const t=e.target,v=selectedCardAppearance();if(t.dataset.cardInherit){if(t.checked)delete v[t.dataset.cardInherit];else v[t.dataset.cardInherit]=$('profileCardColors').querySelector('[data-card-color="'+t.dataset.cardInherit+'"]').value}else if(t.id==='cardSlotFontScale'){if(t.value) v.fontScale=Number(t.value);else delete v.fontScale}else if(t.id==='cardInheritOpacity'){if(t.checked)delete v.opacity;else v.opacity=Number($('cardSlotOpacity').value)}else return;renderCardAppearance();markProfileChanged()};
$('profileResetCard').onclick=()=>{if(profileDraft.settings.cardAppearance)delete profileDraft.settings.cardAppearance[$('profileAppearanceSlot').value];renderCardAppearance();markProfileChanged()};
$('profileTheme').onchange=e=>{
 if(e.target.value==='system'){
  if(activeProfileId!==defaultProfileId&&!deviceProfileId(activeProfileId))return;
  delete profileDraft.settings.appearanceTheme;delete profileDraft.settings.dashboardBackgroundColor;delete profileDraft.settings.dashboardTextColor;delete profileDraft.settings.dashboardAccentColor;profileDraft.paletteEdited=false;profileDraft.followScheme=true;
  $('profileColorScheme').onchange({target:$('profileColorScheme')});return;
 }profileDraft.followScheme=false;profileDraft.paletteEdited=true;const theme=appearanceThemes[e.target.value];profileDraft.settings.appearanceTheme=e.target.value;if(theme){const p=Appearance.preset(e.target.value);delete profileDraft.settings.dashboardAccentColor;profileDraft.appearance.backgroundColor=p.backgroundColor;profileDraft.appearance.textColor=p.textColor;$('profileBg').value=p.backgroundColor;$('profileText').value=p.textColor}renderCardAppearance();markProfileChanged()};
$('profileOpacity').oninput=e=>{profileDraft.settings.cardOpacity=Number(e.target.value);$('profileOpacityValue').textContent=e.target.value+'%';renderCardAppearance();markProfileChanged()};
$('profileScreenGrid').onclick=e=>{
 const card=e.target.closest('[data-preview-slot]');
 if(card)selectProfileSlot(Number(card.dataset.previewSlot),true);
};
for(const [id,field] of [['profileBottomStripMode','bottomStripMode'],['profileBottomStripSeconds','bottomStripSeconds'],['profileBottomStripHeight','bottomStripHeight']]){
 $(id).onchange=e=>{
  if(!profileDraft)return;
  if(field==='bottomStripMode')setBottomChoice(profileDraft.settings,e.target.value);else profileDraft.settings[field]=Number(e.target.value);
  const label=$('profileTVSlots').querySelector('[data-select-slot="4"] strong');if(label)label.textContent=bottomLabel(profileDraft.settings);markProfileChanged();
 };
}
for(const [id,key] of [['profileStockLogos','stockLogos'],['profileStockLogoSize','stockLogoSize'],['profileTickerLayout','stockTickerLayout'],['profileTickerRotation','stockRotateInterval'],...tickerFieldControls]){
 $(id).onchange=e=>{if(!profileDraft)return;profileDraft.settings[key]=e.target.type==='checkbox'?e.target.checked:key==='stockLogoSize'?Number(e.target.value):e.target.value;markProfileChanged()};
}
for(const [id,all] of [['profileTickerAll',true],['profileTickerEssential',false]])$(id).onclick=()=>{
 if(!profileDraft)return;
 for(const [field,key] of tickerFieldControls){const checked=all||['stockTickerSymbol','stockTickerPrice','stockTickerDollarChange','stockTickerPercentChange','stockTickerMarket'].includes(key);profileDraft.settings[key]=checked;$(field).checked=checked}
 profileDraft.settings.stockLogos=true;$('profileStockLogos').checked=true;markProfileChanged();
};
$('profileTickerSymbols').oninput=e=>{if(!profileDraft)return;profileDraft.settings.stockSymbols=e.target.value;markProfileChanged()};
for(const [id,key] of profileExperienceFields)$(id).onchange=e=>{if(!profileDraft)return;profileDraft.settings[key]=e.target.type==='checkbox'?e.target.checked:e.target.value;markProfileChanged()};
$('profileWeatherRotation').onchange=e=>{
 if(!profileDraft)return;
 profileDraft.settings.weatherRotateInterval=e.target.value;
 markProfileChanged();
};
const headerModeOptions=[['full','Title & icon'],['title','Title only'],['icon','Icon only'],['hidden','Hidden']];
function renderProfileHeaderSettings(){
 const settings=profileDraft.settings,mode=settings.cardHeaderMode;
 $('profileCardHeaderMode').value=['full','hidden','icon','custom'].includes(mode)?mode:'full';
 $('profileWidgetHeaderOptions').hidden=mode!=='custom';
 $('profileWidgetHeaders').innerHTML=DashboardLayout.headerWidgets.map(widget=>
  '<label><span>'+esc(widget)+'</span><select data-widget-header="'+esc(widget)+'" aria-label="'+esc(widget+' header')+'">'+headerModeOptions.map(([value,label])=>'<option value="'+value+'" '+(DashboardLayout.headerMode({...settings,cardHeaderMode:'custom'},widget)===value?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label>').join('');
}
$('profileCardHeaderMode').onchange=e=>{if(!profileDraft)return;profileDraft.settings.cardHeaderMode=e.target.value;renderProfileHeaderSettings();markProfileChanged()};
$('profileWidgetHeaders').onchange=e=>{
 const widget=e.target.dataset.widgetHeader,mode=e.target.value;if(!profileDraft||!DashboardLayout.headerWidgets.includes(widget)||!DashboardLayout.headerModes.includes(mode))return;
 profileDraft.settings.widgetHeaders={...profileDraft.settings.widgetHeaders,[widget]:mode};markProfileChanged()
};
$('profileMinimalHeaders').onclick=()=>{if(!profileDraft)return;profileDraft.settings.cardHeaderMode='custom';profileDraft.settings.widgetHeaders={'Clock':'hidden',"Today's Weather":'hidden','Photos':'hidden','Now Playing':'hidden','Stocks':'title','Random facts':'title'};renderProfileHeaderSettings();markProfileChanged()};
$('profileResetHeaders').onclick=()=>{if(!profileDraft)return;profileDraft.settings.widgetHeaders={};renderProfileHeaderSettings();markProfileChanged()};
function profileHeaderLabel(widget,sample,settings){
 const mode=DashboardLayout.headerWidgets.includes(widget)?DashboardLayout.headerMode(settings,widget):'full';
 return '<span class="profile-card-label"'+(mode==='hidden'?' hidden':'')+(mode==='icon'?' aria-label="'+esc(widget)+'"':'')+(mode==='full'&&settings.cardHeaderMode==='custom'?' data-header-icon="'+esc(sample[0])+'"':'')+'>'+esc(mode==='icon'?sample[0]:widget||'')+'</span>';
}
function profileBottomHeader(settings){
 const face=DashboardLayout.bottomWidgets(settings)[0],mode=DashboardLayout.headerMode(settings,face);
 const icon=({facts:'✧',stocks:'↑',news:'▤'})[face];
 return {mode,label:mode==='icon'?icon:mode==='full'&&settings.cardHeaderMode==='custom'?icon+' '+bottomLabel(settings):bottomLabel(settings)};
}
function renderProfileScreen(screen,grid,interactive=false){
 const settings=profileDraft.settings;
 const brand=screen.querySelector('.profile-screen-header strong');
 if(brand){
  const title=settings.dashboardTitle?.trim()||'Digitaloxide',color=validCardHex(settings.dashboardTitleColor)?settings.dashboardTitleColor:'';
  if(title.toLowerCase()==='digitaloxide')brand.innerHTML='DIGITAL<span>OXIDE</span>';else brand.textContent=title.toUpperCase();
  brand.style.color=color;const accent=brand.querySelector('span');if(accent)accent.style.color=color;
 }
 let subtitle=screen.querySelector('.profile-preview-subtitle');
 if(brand&&!subtitle){subtitle=document.createElement('div');subtitle.className='profile-preview-subtitle';brand.after(subtitle)}
 if(subtitle){subtitle.textContent=settings.dashboardSubtitle??'Home Command Center';subtitle.hidden=settings.dashboardSubtitleVisible===false||!subtitle.textContent.trim();const color=validCardHex(settings.dashboardSubtitleColor)?settings.dashboardSubtitleColor:'';subtitle.style.color=color;subtitle.style.opacity=color?'1':''}
 const theme=appearanceThemes[settings.appearanceTheme];
 screen.style.background=theme&&profileDraft.appearance.backgroundColor.toLowerCase()===theme[0]?'linear-gradient(135deg,'+theme[0]+','+theme[1]+')':profileDraft.appearance.backgroundColor;
 screen.style.color=profileDraft.appearance.textColor;
 screen.style.setProperty('--preview-accent',settings.dashboardAccentColor||theme?.[2]||'#38bdf8');
 adminClock.setZone(profileEffectiveZone());const now=new Date(adminClock.now()),hour=adminClock.parts(now).hour;
 screen.querySelector('.profile-preview-greeting').textContent='Good '+(hour<12?'morning':hour<18?'afternoon':'evening')+(settings.name?', '+settings.name:'');
 screen.querySelector('.profile-preview-date').textContent=adminClock.format(now,{weekday:'long',month:'long',day:'numeric'});
 const strip=settings.bottomStripEnabled!==false;
 grid.classList.toggle('has-bottom-strip',strip);
 const slots=activeProfileSlots(settings),selected=DashboardLayout.choose(settings,[]),bottomHeader=profileBottomHeader(settings),geometry=DashboardLayout.layoutGeometry(DashboardLayout.layoutMode(settings),settings.browserLayoutSplit);
 grid.innerHTML=slots.map((slot,i)=>{
   const widget=selected[i],sample=profileSample(widget||'Empty card'),id=DashboardLayout.slotId(i);
   if(widget==='News')sample[2]=(settings.newsCategories||['top']).map(c=>newsCategories[c]).filter(Boolean).join(' · ');
   if(widget==='Clock')sample[1]=adminClock.format(now,{hour:'numeric',minute:'2-digit',hour12:String(settings.format||'12')!=='24'});
   const tag=interactive?'button':'div';
   const detail=slot.widgets.length>1?'Rotates: '+slot.widgets.join(' · '):widget?sample[2]:'Choose a widget';
   return '<'+tag+' class="profile-tv-slot'+(interactive&&id===profileSelectedSlot?' active-slot':'')+'"'+(interactive?' type="button" data-preview-slot="'+id+'" aria-label="Edit '+geometry.positions[i]+'"':'')+'>'+
    profileHeaderLabel(widget||geometry.positions[i],sample,settings)+'<strong class="profile-card-value">'+esc(widget?sample[0]+' '+sample[1]:'Empty')+'</strong>'+
    '<span class="profile-card-detail">'+esc(detail)+'</span></'+tag+'>';
  }).join('')+(strip?'<'+(interactive?'button':'div')+' data-header-mode="'+bottomHeader.mode+'" class="profile-sample-bottom'+(interactive&&profileSelectedSlot===4?' active-slot':'')+'"'+(interactive?' type="button" data-preview-slot="4" aria-label="Edit full-width bottom card"':'')+'><strong'+(bottomHeader.mode==='hidden'?' hidden':'')+'>'+esc(bottomHeader.label)+'</strong><span>'+esc(DashboardLayout.bottomWidgets(settings).includes('news')?'News · '+(settings.newsCategories||['top']).map(c=>newsCategories[c]).filter(Boolean).join(', '):settings.bottomStripMode==='facts'?'A new fact every '+settings.bottomStripSeconds+'s':String(settings.stockSymbols??'AAPL,MSFT,NVDA').split(',').map(x=>x.trim().toUpperCase()).filter(Boolean).slice(0,8).join(' · ')||'No symbols')+'</span></'+(interactive?'button':'div')+'>':'');
 Array.from(grid.children).forEach((el,i)=>{const id=i===slots.length?4:DashboardLayout.slotId(i);cardStyle(el,settings.cardAppearance?.[String(id)]||{},settings.cardOpacity??10,profileDraft.appearance.textColor,settings.dashboardAccentColor||theme?.[2]||'#38bdf8');el.style.setProperty('--readability-scale',DashboardLayout.readabilityScale(settings,id,selected[i]));el.style.gridArea=i===slots.length?'strip':'abcdef'[i]});
 grid.style.gridTemplateColumns=geometry.columns;
 grid.style.gridTemplateAreas=geometry.areas+(strip?' "'+Array(DashboardLayout.layouts[DashboardLayout.layoutMode(settings)].columns).fill('strip').join(' ')+'"':'');
 grid.style.gridTemplateRows='repeat('+geometry.rows+',minmax(0,1fr))'+(strip?' minmax(0,'+(geometry.rows*settings.bottomStripHeight/(100-settings.bottomStripHeight))+'fr)':'');
}
function renderProfilePreview(){
 if(!profileDraft)return;
 $('profilePreviewStatus').textContent=(activeProfileSlots(profileDraft.settings).length+(profileDraft.settings.bottomStripEnabled?1:0))+' cards';
 $('profilePreviewHint').textContent='Select a card to edit it. Open the live TV preview to see the full dashboard.';
 renderProfileScreen($('profileScreen'),$('profileScreenGrid'),true);
}
let scheduledPreviewTarget=null;
function previewResolution(){
 const value=$('profilePreviewResolution').value;
 if(value!=='custom')return value.split('x').map(Number);
 const clamp=(n,min,max,fallback)=>Math.min(max,Math.max(min,Math.round(Number(n)||fallback)));
 return [clamp($('profilePreviewWidth').value,320,7680,1920),clamp($('profilePreviewHeight').value,240,7680,1080)];
}
function fitLivePreview(){
 if($('profileTVModal').hidden)return;
 const [width,height]=previewResolution(),available=$('profilePreviewAvailable'),stage=$('profilePreviewStage'),frame=$('profileLiveFrame');
 const scale=Math.min(1,available.clientWidth/width,available.clientHeight/height);
 frame.style.width=width+'px';frame.style.height=height+'px';
 frame.style.transform='scale('+scale+')';
 stage.style.width=width*scale+'px';stage.style.height=height*scale+'px';
 $('profilePreviewDimensions').textContent=width+' × '+height+' · '+Math.round(scale*100)+'% · Fit to window';
}
function closeTVFullscreen(){
 if($('profileTVModal').hidden)return;
 draftPreviewSequence++;scheduledPreviewTarget=null;
 $('profileTVModal').hidden=true;
 $('profileLiveFrame').removeAttribute('src');
 document.body.classList.remove('profile-preview-open');
 if(previewReturnFocus?.isConnected)previewReturnFocus.focus();
}
async function createDraftPreview(){
 if(!profileDraft)throw Error('No dashboard profile is selected');
 const payload={name:profileDraft.name||'Unsaved dashboard',settings:profileDraft.settings,appearance:profileDraft.appearance};
 const result=await api('/dashboard-profiles/draft-preview',{method:'POST',body:payload});
 return '/?previewDraft='+encodeURIComponent(result.previewId);
}
function openScheduledPreview(device,entry,button){
 scheduledPreviewTarget={device,entry};
 previewReturnFocus=button;
 $('profilePreviewResolution').value='custom';$('profileCustomResolution').hidden=false;
 $('profilePreviewWidth').value=device.width||1920;$('profilePreviewHeight').value=device.height||1080;
 $('profileTVModal').hidden=false;document.body.classList.add('profile-preview-open');fitLivePreview();$('profileClosePreview').focus();
 refreshLiveDraftPreview();
}
async function refreshLiveDraftPreview(){
 if($('profileTVModal').hidden||!profileDraft&&!scheduledPreviewTarget)return;
 const current=++draftPreviewSequence,loading=$('profilePreviewLoading');
 loading.hidden=false;loading.textContent='Loading live dashboard…';
 const target=scheduledPreviewTarget;
 $('profileModalStatus').textContent=target?target.device.name+' · Preview only · Not applied':'Draft · Not applied';
 try{
  const result=target?await api('/display/devices/'+encodeURIComponent(target.device.id)+'/dashboard-preview',{method:'POST',body:target.entry}):null;
  const url=result?'/?previewDraft='+encodeURIComponent(result.previewId):await createDraftPreview();
  if(current!==draftPreviewSequence||$('profileTVModal').hidden)return;
  const frame=$('profileLiveFrame');
  frame.onload=()=>{if(current===draftPreviewSequence&&!$('profileTVModal').hidden){loading.hidden=true;fitLivePreview()}};
  frame.src=url+'&fitPreview=1';
 }catch(error){
  if(current===draftPreviewSequence){loading.textContent='Live preview unavailable: '+error.message;$('profileModalStatus').textContent='Preview failed · Reload to retry'}
 }
}
$('profileOpenLive').onclick=async()=>{
 if(!profileDraft)return;
 const popup=window.open('about:blank','_blank');
 if(!popup){message('Your browser blocked the new tab. Use Open live TV preview instead.');return}
 try{
  const url=await createDraftPreview();
  popup.location.replace(url);
  message('Opened a live browser preview of the current draft. Your connected displays are unchanged.');
 }catch(error){popup.close();message('Live draft preview failed: '+error.message)}
};
$('profilePreviewFull').onclick=()=>{
 if(!profileDraft)return;
 scheduledPreviewTarget=null;previewReturnFocus=document.activeElement;
 $('profileTVModal').hidden=false;document.body.classList.add('profile-preview-open');
 fitLivePreview();$('profileClosePreview').focus();
 refreshLiveDraftPreview();
};
$('profilePreviewResolution').onchange=()=>{
 $('profileCustomResolution').hidden=$('profilePreviewResolution').value!=='custom';fitLivePreview();
};
for(const id of ['profilePreviewWidth','profilePreviewHeight'])$(id).onchange=()=>{
 const [w,h]=previewResolution();$('profilePreviewWidth').value=w;$('profilePreviewHeight').value=h;fitLivePreview();
};
$('profilePreviewReload').onclick=refreshLiveDraftPreview;
$('profileClosePreview').onclick=closeTVFullscreen;
$('profileTVModal').addEventListener('click',e=>{if(e.target===$('profileTVModal'))closeTVFullscreen()});
window.addEventListener('resize',fitLivePreview);
if(typeof ResizeObserver==='function')new ResizeObserver(fitLivePreview).observe($('profilePreviewAvailable'));
document.addEventListener('keydown',e=>{
 if($('profileTVModal').hidden)return;
 if(e.key==='Escape'){e.preventDefault();closeTVFullscreen()}
 if(e.key==='Tab'){
  const controls=[...$('profileTVModal').querySelectorAll('button,select,input')].filter(el=>!el.disabled&&!el.closest('[hidden]'));
  if(e.shiftKey&&document.activeElement===controls[0]){e.preventDefault();controls[controls.length-1].focus()}
  else if(!e.shiftKey&&document.activeElement===controls[controls.length-1]){e.preventDefault();controls[0].focus()}
 }
});
function renderProfileDevices(){
 const holder=$('profileDeviceChoices');
 const usage=profileDashboardUsage(activeProfileId),assigned=usage.filter(u=>u.assigned),slots=usage.reduce((n,u)=>n+u.entries.length,0);
 const count=assigned.length+' default assignment'+(assigned.length===1?'':'s')+' · '+slots+' saved time slot'+(slots===1?'':'s');
 $('profileAssignedCount').textContent=count;
 $('profileDisplaySummary').textContent=count;
 $('profileScheduleUsage').innerHTML=usage.map(u=>'<div class="profile-usage-row"><div><strong>'+esc(u.device.name)+'</strong>'+(u.assigned?'<small>Assigned as default</small>':'')+(u.entries.length?'<small>Schedule '+(u.enabled?'on':'off')+' · '+u.entries.length+' time slot'+(u.entries.length===1?'':'s')+'</small>':'')+u.entries.map(e=>'<small>'+esc(e.time)+' · '+esc(scheduleDayLabel(e.days))+(e.layout&&e.layout!=='default'?' · '+esc(DashboardLayout.layouts[e.layout]?.label||e.layout):'')+'</small>').join('')+'</div><button type="button" data-usage-schedule="'+esc(u.device.id)+'">Dashboard schedule</button></div>').join('')||'<p class="subtle">'+(activeProfileId?'Not yet assigned or scheduled.':'Save this dashboard before assigning it to a display.')+'</p>';
 const selected=new Set([...holder.querySelectorAll('input[data-profile-device]:checked:not(:disabled)')].map(input=>input.dataset.profileDevice));
 holder.innerHTML=devices.length?devices.map(d=>{
  const using=d.profileId===activeProfileId&&Boolean(activeProfileId);
  return '<div class="assignment-device"><label><input type="checkbox" data-profile-device="'+esc(d.id)+'" '+(using?'checked disabled':selected.has(d.id)?'checked':'')+'> <span>'+esc(d.name)+' <small>('+esc(using?'Using this profile':d.profileName||(d.customDashboard?'Custom dashboard':'Default Dashboard'))+')</small></span></label>'+(using?'<button type="button" data-edit-display="'+esc(d.id)+'">Edit display</button>':'')+'</div>';
 }).join(''):'<p class="subtle">No displays paired yet. You can assign this profile later.</p>';
}
function openAssignment(isNew=false){
 if($('profileAssign').disabled)return;
 const dialog=$('profileAssignmentSection');if(!dialog.hidden)return;
 $('profileAssignmentTitle').textContent=isNew?'Profile saved — assign to displays?':'Manage assigned displays';
 $('profileAssignmentClose').textContent=isNew?'Assign later':'Done';
 $('profileDeviceChoices').replaceChildren();renderProfileDevices();
 dialog.hidden=false;
 if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
}
function closeAssignment(){
 const dialog=$('profileAssignmentSection');if(dialog.hidden)return;
 if(typeof dialog.close==='function'&&dialog.open)dialog.close();else dialog.removeAttribute('open');
 dialog.hidden=true;
}
$('profileAssignmentSection').addEventListener('cancel',e=>{e.preventDefault();closeAssignment()});
$('profileAssignmentClose').onclick=closeAssignment;
$('profileAssignmentOpen').onclick=()=>openAssignment();
$('profileEditAssignments').onclick=()=>openAssignment();
$('profileDeviceChoices').onclick=e=>{
 const button=e.target.closest('[data-edit-display]');if(!button)return;
 const id=button.dataset.editDisplay;closeAssignment();openDisplay(id);
};
async function selectProfile(id){
 if(profileChanged&&!confirm('Discard unsaved profile changes?')){ $('profileSelect').value=activeProfileId;return false }
 closeAssignment();
 const seq=++profileSelectSequence;
 if(id===defaultProfileId||deviceProfileId(id)){
  try{
   const device=deviceProfileId(id)?devices.find(d=>d.id===id.slice(7)):null;
   if(deviceProfileId(id)&&!device)throw Error('Display no longer exists');
   const doc=await api('/dashboard-sync/settings'+(device?'?deviceId='+encodeURIComponent(device.id):''));if(seq!==profileSelectSequence)return false;
   const settings=cloneProfileConfig(doc.settings||(device?{}:config)||{});
   const inherited=dashboardProfiles.find(p=>p.id===doc.profileId)?.appearance;
   activeProfileId=id;profileDraft={scopeSource:doc.source||'master',name:device?device.name:'Default Dashboard',description:device?'Individual display override · saving affects only this display':'Inherited by unassigned displays',revision:doc.revision||0,settings,appearance:{backgroundColor:inherited?.backgroundColor||settings.dashboardBackgroundColor||appearanceThemes[settings.appearanceTheme]?.[0]||(settings.theme==='light'?'#f4f7fb':'#07111f'),textColor:inherited?.textColor||settings.dashboardTextColor||(settings.theme==='light'?'#172435':'#edf6ff')}};
   profileChanged=false;profileSelectedSlot=0;closeTVFullscreen();renderProfileStudio();
  }catch(error){message('Cannot open dashboard destination: '+error.message);$('profileSelect').value=activeProfileId;return false}
  return true;
 }
 const profile=dashboardProfiles.find(p=>p.id===id);
 activeProfileId=profile?.id||'';
 profileDraft=profile?{
  name:profile.name,description:profile.description,settings:cloneProfileConfig(profile.settings),
  appearance:{...profile.appearance},revision:profile.revision
 }:emptyProfileDraft();
 profileChanged=false;profileSelectedSlot=0;
 closeTVFullscreen();
 renderProfileStudio();return true;
}
$('profileSelect').onchange=e=>selectProfile(e.target.value);
$('profileNew').onclick=()=>selectProfile('');
$('profileDuplicate').onclick=()=>{
 if(!profileDraft)return;
 activeProfileId='';
 profileDraft={...JSON.parse(JSON.stringify(profileDraft)),name:(profileDraft.name||'Dashboard')+' Copy',revision:0};
 profileChanged=true;renderProfileStudio();
};
$('profileCopyCurrent').onclick=()=>{
 if(!profileDraft||!config)return;
 if(!confirm('Replace the widget and content settings in this draft with the currently selected dashboard settings?'))return;
 profileDraft.settings=cloneProfileConfig(config);
 profileSelectedSlot=0;renderProfileStudio();markProfileChanged();
};
$('profileGreetingName').oninput=e=>{profileDraft.settings.name=e.target.value;markProfileChanged()};
$('profileColorScheme').onchange=e=>{profileDraft.settings.theme=e.target.value;
 if((activeProfileId===defaultProfileId||deviceProfileId(activeProfileId))&&!profileDraft.paletteEdited&&!profileDraft.settings.dashboardBackgroundColor&&!profileDraft.settings.dashboardTextColor&&!profileDraft.settings.appearanceTheme&&(profileDraft.scopeSource!=='profile'||profileDraft.followScheme)){
  const light=e.target.value==='light'||e.target.value==='auto'&&window.matchMedia?.('(prefers-color-scheme: light)').matches;
  profileDraft.appearance={backgroundColor:light?'#f4f7fb':'#07111f',textColor:light?'#172435':'#edf6ff'};
  $('profileBg').value=profileDraft.appearance.backgroundColor;$('profileText').value=profileDraft.appearance.textColor;renderCardAppearance();
 }markProfileChanged()};
$('profileClockFormat').onchange=e=>{profileDraft.settings.format=e.target.value;markProfileChanged()};
$('profileBrandTitle').oninput=e=>{profileDraft.settings.dashboardTitle=e.target.value;markProfileChanged()};
$('profileBrandSubtitle').oninput=e=>{profileDraft.settings.dashboardSubtitle=e.target.value;markProfileChanged()};
$('profileBrandSubtitleVisible').onchange=e=>{profileDraft.settings.dashboardSubtitleVisible=e.target.checked;markProfileChanged()};
for(const [pickerId,customId,key] of brandColorControls){
 $(customId).onchange=e=>{if(!profileDraft)return;if(e.target.checked)profileDraft.settings[key]=$(pickerId).value;else delete profileDraft.settings[key];markProfileChanged()};
 $(pickerId).oninput=e=>{if(!profileDraft||!$(customId).checked||!validCardHex(e.target.value))return;profileDraft.settings[key]=e.target.value;markProfileChanged()};
}
$('profileResetBrand').onclick=()=>{Object.assign(profileDraft.settings,{dashboardTitle:'Digitaloxide',dashboardSubtitle:'Home Command Center',dashboardSubtitleVisible:true});for(const [, ,key] of brandColorControls)delete profileDraft.settings[key];renderProfileStudio();markProfileChanged()};
$('profileName').oninput=e=>{profileDraft.name=e.target.value;markProfileChanged()};
$('profileDesc').oninput=e=>{profileDraft.description=e.target.value;markProfileChanged()};
$('profileBg').oninput=e=>{profileDraft.followScheme=false;profileDraft.paletteEdited=true;profileDraft.appearance.backgroundColor=e.target.value;profileDraft.settings.appearanceTheme='custom';$('profileTheme').value='custom';markProfileChanged()};
$('profileAccent').oninput=e=>{profileDraft.settings.dashboardAccentColor=e.target.value;renderCardAppearance();markProfileChanged()};
$('profileText').oninput=e=>{profileDraft.followScheme=false;profileDraft.paletteEdited=true;profileDraft.appearance.textColor=e.target.value;renderCardAppearance();markProfileChanged()};
$('profilePreset').onchange=e=>{
 const chosen={
  balanced:['Clock','Weather','Calendar','Photos'],
  sports:['Sports','Clock','Weather','Calendar'],
  photos:['Photos','Calendar','Clock','Weather'],
  minimal:['Clock','Weather']
 }[e.target.value];
 if(!chosen||!profileDraft)return;
 const settings=profileDraft.settings;
 if(DashboardLayout.layoutMode(settings)==='classic'){settings.widgets=[...chosen,...names.filter(x=>!chosen.includes(x))];settings.hidden=names.filter(x=>!chosen.includes(x))}
 const slots=profileLayoutPositions(settings).map((_,id)=>({id,widgets:[],seconds:0}));
 chosen.forEach((w,i)=>{const slot=slots[i%slots.length];slot.widgets.push(w);if(slot.widgets.length>1)slot.seconds=30});
 storeProfileSlots(settings,splitLegacyWeather(slots,settings.weatherRotateInterval));
 profileSelectedSlot=0;renderTVSlots();markProfileChanged();
 e.target.value='';
};
$('profileSave').onclick=async()=>{
 if(!profileDraft)return;
 const name=profileDraft.name.trim();
 if(!name){message('Enter a profile name before saving.');$('profileName').focus();return}
 const button=$('profileSave');button.disabled=true;
 try{
  const payload={name,description:profileDraft.description.trim(),settings:profileDraft.settings,appearance:profileDraft.appearance,revision:profileDraft.revision};
  if(activeProfileId===defaultProfileId||deviceProfileId(activeProfileId)){
   const device=deviceProfileId(activeProfileId)?devices.find(d=>d.id===activeProfileId.slice(7)):null;
   if(deviceProfileId(activeProfileId)&&!device)throw Error('Display no longer exists');
   if(device?.profileId&&!confirm('Save a separate custom dashboard for '+device.name+'? This removes its current profile assignment.'))return;
   const settings={...payload.settings};
   // Do not bake fallback preview colors into a previously inherited scheme.
   if(profileDraft.paletteEdited||profileDraft.scopeSource==='profile'&&!profileDraft.followScheme){settings.dashboardBackgroundColor=payload.appearance.backgroundColor;settings.dashboardTextColor=payload.appearance.textColor}
   const result=await api('/dashboard-sync/settings'+(device?'?deviceId='+encodeURIComponent(device.id):''),{method:'PUT',body:{revision:payload.revision,settings}});
   profileDraft.revision=result.revision;profileDraft.settings=settings;profileDraft.scopeSource=device?'device':'master';profileDraft.paletteEdited=false;profileChanged=false;updateProfileDirty();
   if(!device)await loadSettings();
   if(device)await loadDevices();
   message(device?'Saved custom settings for '+device.name+'. Other displays are unchanged.':'Saved Default Dashboard. Existing assigned profiles and custom displays are unchanged.');return;
  }
  const isNew=!activeProfileId;
  const route=activeProfileId?'/dashboard-profiles/' +encodeURIComponent(activeProfileId):'/dashboard-profiles';
  const data=await api(route,{method:activeProfileId?'PUT':'POST',body:payload});
  activeProfileId=data.profile.id;profileDraft.revision=data.profile.revision;profileChanged=false;
  await loadProfiles();
  message('Saved '+data.profile.name+'.');if(isNew)openAssignment(true);
 }catch(error){message('Unable to save profile: '+error.message)}
 finally{button.disabled=false}
};
$('profileDelete').onclick=async()=>{
 const profile=dashboardProfiles.find(p=>p.id===activeProfileId);
 if(!profile)return;
 if(!confirm('Delete the '+profile.name+' profile? This is allowed only after removing its default assignments and scheduled time slots.'))return;
 try{
  await api('/dashboard-profiles/'+encodeURIComponent(profile.id),{method:'DELETE'});
  activeProfileId='';profileDraft=emptyProfileDraft();profileChanged=false;
  await loadProfiles();message('Deleted profile '+profile.name+'.');
 }catch(error){message('Cannot delete profile: '+error.message)}
};
$('profileAssign').onclick=async()=>{
 if(!activeProfileId||activeProfileId===defaultProfileId||deviceProfileId(activeProfileId)||profileChanged)return message('Save this profile before assigning it.');
 const ids=[...document.querySelectorAll('#profileDeviceChoices input[data-profile-device]:checked:not(:disabled)')].map(e=>e.dataset.profileDevice);
 if(!ids.length)return message('Choose at least one TV to assign this profile to.');
 const profile=dashboardProfiles.find(p=>p.id===activeProfileId);
 if(!confirm('Apply '+(profile?.name||'this profile')+' to '+ids.length+' display(s)? Existing custom layouts on those displays will be replaced.'))return;
 try{
  await api('/dashboard-profiles/'+encodeURIComponent(activeProfileId)+'/assign',{method:'POST',body:{deviceIds:ids}});
  await Promise.all([loadDevices(),loadProfiles(false)]);
  closeAssignment();renderProfileDevices();message('Profile assigned to '+ids.length+' display(s). Their dashboards will update automatically.');
 }catch(error){message('Profile assignment failed: '+error.message)}
};
$('profileOpenDisplays').onclick=()=>{closeAssignment();navigate('displays')};

function showProfileTab(tab){
 profileTab=tab;
 document.querySelectorAll('[data-profile-panel]').forEach(el=>el.hidden=el.dataset.profilePanel!==tab);
 document.querySelectorAll('[data-profile-tab]').forEach(el=>{el.classList.toggle('active',el.dataset.profileTab===tab);el.setAttribute('aria-pressed',String(el.dataset.profileTab===tab))});
}
$('profileTabs').onclick=e=>{const b=e.target.closest('[data-profile-tab]');if(!b)return;const tab=b.dataset.profileTab;if(settingsGroups[tab])openSettingsSection(tab);else if(tab==='widgets'){showProfileTab(tab);activeWidget='';updateWidgetGrid()}else showProfileTab(tab)};
$('profileManageDisplays').onclick=()=>navigate('displays');
$('profileScheduleUsage').onclick=e=>{const button=e.target.closest('[data-usage-schedule]');if(button)openDisplay(button.dataset.usageSchedule,'layout-schedule')};
$('profileAppearanceDisplays').onclick=()=>navigate('displays');
const takeoverFields=[["profileTakeoverPriority","takeoverPriority","plex"],["profileTakeoverPlexSeconds","takeoverPlexSeconds","60"],["profileTakeoverSportsSeconds","takeoverSportsSeconds","30"],["profileSportsNotify","sportsNotify",false],["profileSportsNotifySeconds","sportsNotifySeconds","10"],["profileSportsNotifyPosition","sportsNotifyPosition","bottom"],["profileSportsNotifySound","sportsNotifySound",false],["profileSportsNotifyTouchdown","sportsNotifyTouchdown",true],["profileSportsNotifyFieldGoal","sportsNotifyFieldGoal",true],["profileSportsNotifySafety","sportsNotifySafety",true],["profileSportsNotifyNFLStart","sportsNotifyNFLStart",true],["profileSportsNotifyHomeRun","sportsNotifyHomeRun",true],["profileSportsNotifyRuns","sportsNotifyRuns",true],["profileSportsNotifyMLBStart","sportsNotifyMLBStart",true],["profileSportsNotifyFinal","sportsNotifyFinal",false]];
for(const [id,key,def] of takeoverFields)$(id).onchange=e=>{if(!profileDraft)return;profileDraft.settings[key]=typeof def==='boolean'?e.target.checked:e.target.value;markProfileChanged()};
for(const [id,field] of [['profilePlexMode','plexMode'],['profilePlexSlot','plexSlot'],['profilePlexAccount','plexAccount'],['profilePlexPlayer','plexPlayer'],['profilePlexPaused','plexShowPaused'],['profilePlexSummary','plexShowSummary'],['profilePlexArtworkSource','plexArtworkSource'],['profilePlexEpisodeArt','plexEpisodeArt'],['profilePlexDimming','plexDimming'],['profilePlexPoster','plexPoster'],['profilePlexBackdrop','plexBackdrop'],['profilePlexProgress','plexProgress'],['profilePlexFinish','plexFinish']])$(id).onchange=e=>{
 if(!profileDraft)return;profileDraft.settings[field]=e.target.type==='checkbox'?e.target.checked:['plexSlot','plexDimming'].includes(field)?Math.max(0,Math.min(field==='plexSlot'?3:100,Number(e.target.value)||0)):e.target.value.trim();markProfileChanged();
};
async function loadPlexAdmin(){
 try{
  const data=await api('/integrations/plex');
  const source=data.source||{};$('plexServerOrigin').value=source.origin||'';$('plexSourceStatus').textContent=(source.plexConfigured?'Plex server configured':'No direct Plex server connection')+' · '+(source.tmdbConfigured?'TMDB enabled':'TMDB disabled')+(source.connection?' · '+source.connection:'');
  $('plexConnectionStatus').textContent=data.configured?'Webhook enabled · waiting for Plex events':'No webhook configured';
  $('plexRotate').textContent=data.configured?'Regenerate URL':'Generate webhook URL';
  $('plexDisconnect').disabled=!data.configured;
  const artworkLabel=(available,sources)=>{if(!sources)return available?'available':'waiting for artwork';const names=[];if(sources.plex)names.push('Plex');if(sources.tmdb)names.push('TMDB');return names.length?'available ('+names.join(' + ')+')':'waiting for artwork'};
  $('plexSessions').innerHTML=(data.sessions||[]).map(p=>'<p>'+esc(p.title)+' · '+esc(p.status)+' · '+esc(p.player)+' · '+esc(p.account)+' · Poster: '+esc(artworkLabel(p.posterAvailable,p.posterSources))+' · Backdrop: '+esc(artworkLabel(p.backdropAvailable,p.backdropSources))+(p.tmdbStatus?'<br><span class="subtle">TMDB: '+esc(p.tmdbStatus)+'</span>':'')+'</p>').join('')||'<p class="subtle">No recent playback.</p>';
  $('plexHistory').innerHTML=(data.history||[]).map(p=>'<p>'+esc(p.event)+' · '+esc(new Date(p.time).toLocaleString())+'</p>').join('')||'<p class="subtle">No events yet.</p>';
 }catch(error){message('Plex status unavailable: '+error.message)}
}
$('plexRotate').onclick=async()=>{
 if($('plexRotate').textContent==='Regenerate URL'&&!confirm('Revoke the old URL? Update Plex with the new URL.'))return;
 try{const data=await api('/integrations/plex/rotate',{method:'POST'});$('plexSecret').value=data.url;$('plexSecretBox').hidden=false;await loadPlexAdmin();message('Copy the private URL into Plex Webhooks.')}catch(error){message('Unable to create webhook: '+error.message)}
};
$('plexDisconnect').onclick=async()=>{if(!confirm('Disable Plex webhook and clear current playback?'))return;try{await api('/integrations/plex',{method:'DELETE'});$('plexSecret').value='';$('plexSecretBox').hidden=true;await loadPlexAdmin()}catch(error){message(error.message)}};
$('plexCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('plexSecret').value);message('Copied private Plex URL.')}catch{$('plexSecret').select();message('Copy the selected URL manually.')}};
async function savePlexSource(body,button){
 button.disabled=true;
 try{await api('/integrations/plex/source',{method:'PUT',body});$('plexServerToken').value='';$('plexTMDBToken').value='';await loadPlexAdmin();message('Plex artwork settings saved.')}
 catch(error){message(error.message)}finally{button.disabled=false}
}
$('plexSaveSource').onclick=e=>savePlexSource({origin:$('plexServerOrigin').value.trim(),token:$('plexServerToken').value.trim()},e.currentTarget);
$('plexClearSource').onclick=e=>savePlexSource({clearPlex:true},e.currentTarget);
$('plexSaveTMDB').onclick=e=>{if(!$('plexTMDBToken').value.trim())return message('Enter your TMDB read access token');savePlexSource({tmdbToken:$('plexTMDBToken').value.trim()},e.currentTarget)};
$('plexClearTMDB').onclick=e=>savePlexSource({clearTMDB:true},e.currentTarget);
$('plexRefresh').onclick=loadPlexAdmin;$('plexOpenProfiles').onclick=()=>navigate('profiles','smart/plex');
let voyageAdminReady=false,voyageAdminBusy=false,voyageEndpointDirty=false,voyageAdminSequence=0,voyageAdminConnected=false;
const voyageDefaultEndpoint=()=>{
 const u=new URL('https://myvoyageboard.com/api/dashboard-feed.php');
 try{const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;if(zone)u.searchParams.set('timezone',zone)}catch{}
 return u.href;
};
function voyageStatusLabel(data){
 return !data.connected?'Not connected':data.status==='reauth_required'?'Reconnect required':data.stale?'Last known data':'Connected';
}
function voyageAdminButtons(){
 $('voyageConnect').disabled=!voyageAdminReady||voyageAdminBusy;
 $('voyageRefresh').disabled=!voyageAdminReady||voyageAdminBusy||!voyageAdminConnected;
 $('voyageDisconnect').disabled=!voyageAdminReady||voyageAdminBusy||!voyageAdminConnected;
}
// Account-owned feed is separate from the profile draft and never saved into settings.
let profileVoyageOwner=null,profileVoyageFeed=null,profileVoyageFailed=false,profileVoyageSequence=0,profileVoyageBusy=false;
function currentProfileVoyage(){
 return account?.id&&profileVoyageOwner===account.id?{feed:profileVoyageFeed,failed:profileVoyageFailed}:{feed:null,failed:false};
}
function profileVoyageSample(settings){
 const {feed,failed}=currentProfileVoyage();
 if(feed?.connected){
  const v=feed.voyages[0];
  return ['⚓',v?.name||(feed.status==='reauth_required'?'Reconnect MyVoyageBoard':feed.stale?'Voyages unavailable':'No upcoming voyages'),v?[v.ship,v.startDate,feed.voyages.length>1?feed.voyages.length+' voyages':'',failed||feed.stale?'Last synced':''].filter(Boolean).join(' · '):'MyVoyageBoard API'];
 }
 if(feed?.connected===false)return ['⚓',settings.voyageName||'No upcoming voyage',[settings.voyageShip,settings.voyageDate,'Manual fallback'].filter(Boolean).join(' · ')];
 return ['⚓',failed?'Status unavailable':'Checking MyVoyageBoard…','Connected service'];
}
function renderProfileVoyageStatus(){
 const {feed,failed}=currentProfileVoyage(),status=$('profileVoyageStatus'),source=$('profileVoyageSource'),upcoming=$('profileVoyageUpcoming');
 status.textContent=failed?(feed?.connected?'Status unavailable · last synced data':'Status unavailable'):feed?voyageStatusLabel(feed):'Checking connection…';
 source.textContent=feed?.connected?'Source: Automatic · MyVoyageBoard API':feed?.connected===false?'Source: Manual fallback':'Checking managed voyage source';
 const rows=feed?.connected?feed.voyages:[];
 upcoming.innerHTML=rows.length?'<p><strong>'+esc(rows[0].name)+'</strong><br><span class="subtle">'+esc([rows[0].ship,rows[0].startDate,rows[0].port].filter(Boolean).join(' · '))+'</span></p><p class="subtle">'+rows.length+' upcoming '+(rows.length===1?'voyage':'voyages')+(feed.lastSuccessfulSync?' · Last sync: '+esc(new Date(feed.lastSuccessfulSync).toLocaleString()):'')+'</p>':feed?.connected?'<p class="subtle">'+(feed.status==='reauth_required'?'Reconnect in Connected Services.':feed.stale||failed?'Waiting for voyage sync.':'No upcoming voyages.')+'</p>':'';
}
function acceptProfileVoyage(data){
 if(typeof data.connected!=='boolean'||!Array.isArray(data.voyages))throw Error('MyVoyageBoard service is not available yet.');
 profileVoyageOwner=account?.id;profileVoyageFeed=data;profileVoyageFailed=false;
 if(activePage==='profiles'){renderProfileVoyageStatus();renderProfilePreview()}
}
async function loadProfileVoyage(){
 const owner=account?.id;if(!owner)return;
 if(profileVoyageOwner!==owner){profileVoyageOwner=owner;profileVoyageFeed=null;profileVoyageFailed=false;profileVoyageBusy=false;profileVoyageSequence++}
 if(profileVoyageBusy)return;
 const sequence=++profileVoyageSequence;profileVoyageBusy=true;
 try{
  const data=await api('/integrations/myvoyageboard');
  if(sequence===profileVoyageSequence&&owner===account?.id)acceptProfileVoyage(data);
 }catch(e){
  if(sequence===profileVoyageSequence&&owner===account?.id){
   if([401,403].includes(e.status))profileVoyageFeed=null;
   profileVoyageFailed=true;
   if(activePage==='profiles'){renderProfileVoyageStatus();renderProfilePreview()}
  }
 }finally{if(sequence===profileVoyageSequence)profileVoyageBusy=false}
}
function renderVoyageAdmin(data){
 if(typeof data.connected!=='boolean'||!Array.isArray(data.voyages))throw Error('MyVoyageBoard service is not available yet.');
 profileVoyageSequence++;profileVoyageBusy=false;acceptProfileVoyage(data);
 voyageAdminReady=true;voyageAdminConnected=data.connected===true;
 const status=$('voyageConnectionStatus');
 status.textContent=voyageStatusLabel(data);status.classList.toggle('online',voyageAdminConnected&&data.status==='connected');
 if(!voyageEndpointDirty)$('voyageEndpoint').value=data.endpoint||voyageDefaultEndpoint();
 $('voyageSyncDetails').textContent=(data.lastSuccessfulSync?'Last successful sync: '+new Date(data.lastSuccessfulSync).toLocaleString():'No successful sync yet')+(data.lastAttempt?' · Last attempt: '+new Date(data.lastAttempt).toLocaleString():'')+(data.error?' · '+data.error:'');
 const rows=Array.isArray(data.voyages)?data.voyages:[];
 $('voyageUpcoming').innerHTML=rows.length?rows.map(v=>'<p><strong>'+esc(v.name)+'</strong><br><span class="subtle">'+esc([v.ship,v.startDate,v.port].filter(Boolean).join(' · '))+'</span></p>').join(''):'<p class="subtle">'+(voyageAdminConnected?'No upcoming voyages available.':'Connect your account to load upcoming voyages.')+'</p>';
 voyageAdminButtons();
}
async function loadVoyageAdmin(){
 if(voyageAdminBusy)return;
 const sequence=++voyageAdminSequence,owner=account?.id;
 try{const data=await api('/integrations/myvoyageboard');if(sequence===voyageAdminSequence&&owner===account?.id&&activeService==='voyage')renderVoyageAdmin(data)}
 catch(e){if(sequence===voyageAdminSequence&&owner===account?.id&&activeService==='voyage'){
  voyageAdminReady=false;voyageAdminButtons();$('voyageConnectionStatus').textContent='Status unavailable';$('voyageSyncDetails').textContent=e.message;
 }}
}
async function voyageAction(action){
 if(voyageAdminBusy||!voyageAdminReady)return;
 const endpoint=$('voyageEndpoint').value.trim(),token=$('voyageAccessToken').value.trim();
 if(action==='connect'&&(!endpoint||!token)){$('voyageActionMessage').textContent='Enter the endpoint and read-only token.';return}
 if(action==='disconnect'&&!confirm('Disconnect MyVoyageBoard and clear its cached voyages on every authorized display?'))return;
 $('voyageAccessToken').value='';voyageAdminBusy=true;voyageAdminButtons();
 const sequence=++voyageAdminSequence,owner=account?.id;
 $('voyageActionMessage').textContent=action==='connect'?'Testing the connection…':action==='refresh'?'Syncing voyages…':'Disconnecting…';
 try{
  const result=action==='connect'?await api('/integrations/myvoyageboard',{method:'PUT',body:{endpoint,token}}):action==='refresh'?await api('/integrations/myvoyageboard/refresh',{method:'POST'}):await api('/integrations/myvoyageboard',{method:'DELETE'});
  if(sequence!==voyageAdminSequence||owner!==account?.id||activeService!=='voyage')return;
  voyageEndpointDirty=false;renderVoyageAdmin(result);
  $('voyageActionMessage').textContent=action==='disconnect'?'Disconnected. Saved manual countdowns are unchanged.':result.status==='connected'?(action==='connect'?'Connection saved. Authorized displays will update automatically.':'Voyages synchronized.'):(result.error||'Using the last available voyage data.');
 }catch(e){
  if(sequence===voyageAdminSequence&&owner===account?.id&&activeService==='voyage')$('voyageActionMessage').textContent=e.message;
 }finally{voyageAdminBusy=false;voyageAdminButtons();if(sequence!==voyageAdminSequence&&activeService==='voyage'&&activePage==='services')loadVoyageAdmin()}
}
$('voyageEndpoint').addEventListener('input',()=>{voyageEndpointDirty=true});
$('voyageConnect').onclick=()=>voyageAction('connect');
$('voyageRefresh').onclick=()=>voyageAction('refresh');
$('voyageDisconnect').onclick=()=>voyageAction('disconnect');
window.addEventListener('pagehide',()=>{$('voyageAccessToken').value=''});
setInterval(()=>{if(document.hidden||$('appView').hidden)return;if(activePage==='services'&&activeService==='voyage')loadVoyageAdmin();else if(activePage==='profiles')loadProfileVoyage()},30000);
let activeService='',serviceStatusSequence=0;
const serviceNames=['plex','calendars','voyage'];
async function loadServiceStatuses(){
 const sequence=++serviceStatusSequence;
 const update=(id,label,online=false)=>{if(sequence!==serviceStatusSequence)return;$(id).textContent=label;$(id).classList.toggle('online',online)};
 update('servicePlexStatus','Checking…');update('serviceCalendarStatus','Checking…');update('serviceVoyageStatus','Checking…');
 await Promise.all([
  api('/integrations/plex').then(data=>update('servicePlexStatus',data.configured?'Webhook enabled':'Not connected',Boolean(data.configured))).catch(()=>update('servicePlexStatus','Status unavailable')),
  api('/integrations/myvoyageboard').then(data=>update('serviceVoyageStatus',voyageStatusLabel(data),data.status==='connected')).catch(()=>update('serviceVoyageStatus','Status unavailable')),
  api('/status').then(data=>{const count=Array.isArray(data.connected)?data.connected.length:0;update('serviceCalendarStatus',!data.authenticated?'Status unavailable':count?count+' provider'+(count===1?'':'s')+' connected':'Not connected',Boolean(data.authenticated&&count))}).catch(()=>update('serviceCalendarStatus','Status unavailable'))
 ]);
}
function showService(setting){
 if(setting!=='voyage'){$('voyageAccessToken').value='';voyageEndpointDirty=false;voyageAdminSequence++}
 activeService=serviceNames.includes(setting)?setting:'';
 $('serviceTabs').querySelectorAll('[data-service-section]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.serviceSection===activeService)));
 $('serviceGrid').hidden=Boolean(activeService);
 $('serviceDetails').hidden=!activeService;
 document.querySelectorAll('[data-service-panel]').forEach(panel=>panel.hidden=panel.dataset.servicePanel!==activeService);
 if(activeService==='plex')loadPlexAdmin();
 else if(activeService==='calendars'){renderEditor();loadCalendarAdmin()}
 else if(activeService==='voyage')loadVoyageAdmin();
 else if(!activeService)loadServiceStatuses();
}
$('serviceGrid').onclick=e=>{const button=e.target.closest('[data-service]');if(button)navigate('services',button.dataset.service)};
$('serviceBack').onclick=()=>navigate('services');
$('serviceTabs').onclick=e=>{const b=e.target.closest('[data-service-section]');if(b)navigate('services',b.dataset.serviceSection||null)};
$('serviceVoyageProfile').onclick=()=>navigate('profiles','widgets/voyage');
function updateOverview(){
 const statDevices=$('statDevices'),statOnline=$('statOnline'),statMode=$('statMode');
 if(statDevices)statDevices.textContent=String(devices.length);
 if(statOnline)statOnline.textContent=String(devices.filter(d=>d.online).length);
 if(statMode)statMode.textContent=initialized?'Active':'Not set';
 const health=$('overviewHealth');
 if(health){const rows=devices.filter(d=>d.management?.supported&&(!d.management.online||d.management.alerts?.length));
 health.innerHTML=rows.length?rows.map(d=>'<button type="button" class="health-summary-row" data-health-device="'+esc(d.id)+'"><strong>'+esc(d.name)+'</strong><span>'+esc(!d.management.online?'OS agent not responding':d.management.alerts.map(a=>(healthLabels[a.code]||a.code)+' ('+a.severity+')').join(' · '))+'</span></button>').join(''):'<p class="subtle">No active alerts from connected OS agents.</p>'}

}
$('overviewHealth').addEventListener('click',e=>{const item=e.target.closest('[data-health-device]');if(item)openDisplay(item.dataset.healthDevice,'health')});
setInterval(async()=>{if(activePage!=='overview'||document.hidden||$('appView').hidden)return;try{const result=await api('/display/devices');if(activePage==='overview'){devices=result.devices||[];updateOverview()}}catch{if(activePage==='overview')$('overviewHealth').textContent='Health status unavailable; retrying automatically.'}},15000);
const sharedSections={chores:['members','tasks','schedule','history'],account:['general','time'],users:['accounts','invites']};
function showSharedSection(page,setting){
 const keys=sharedSections[page],selected=keys.includes(setting)?setting:keys[0],root=$('page-'+page);
 root.querySelectorAll('[data-workspace-panel]').forEach(el=>el.hidden=el.dataset.workspacePanel!==selected);
 root.querySelectorAll('[data-workspace-tab]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.workspaceTab===selected)));
 return selected;
}
for(const page of Object.keys(sharedSections))$('page-'+page).addEventListener('click',e=>{const b=e.target.closest('[data-workspace-tab]');if(b)navigate(page,b.dataset.workspaceTab)});
window.addEventListener('beforeunload',e=>{if(profileChanged||deviceDirty.size||deviceBusy){e.preventDefault();e.returnValue=''}});
function navigate(page,setting=null,writeHash=true){
 if(page!=='services'&&activeService==='voyage'){$('voyageAccessToken').value='';voyageEndpointDirty=false;voyageAdminSequence++;activeService=''}
 let legacyDestination=false;
 if(page==='plex'){page='services';setting='plex'}
 if(page==='settings'){
  if(setting==='calendars'){page='services';setting='calendars'}
  else {
   const legacy={general:'appearance',experience:'experience',widgets:'widgets',sports:'widgets/sports',weather:'widgets/weather',photos:'widgets/photos',stocks:'widgets/stocks',voyage:'widgets/voyage'};
   if(!legacy[setting]){page='overview';setting=null}
   else {page='profiles';setting=legacy[setting];legacyDestination=true}
  }
 }
 if(!['overview','displays','pair','profiles','account','users','services','chores','dates','messages','photo-library'].includes(page)||page==='users'&&account?.role!=='system-admin')page='overview';
 const previousPage=activePage,previousRoute=activeRoute,nextDevice=page==='displays'?deviceRoute(setting):{id:'',section:'device'};
 if(activeDeviceId&&(page!=='displays'||nextDevice.id!==activeDeviceId)){
  if(deviceBusy||(deviceDirty.size&&!confirm('Discard unsaved changes to this display?'))){if(!writeHash&&location.hash!==activeRoute)history.replaceState(null,'',activeRoute);return false}
  renderDisplayView('','device');
 }
 if(previousPage!==page||page==='displays'&&nextDevice.id!==activeDeviceId)message('');
 if(page==='users'&&previousPage!=='users')loadUsers();
 if(page==='photo-library'&&previousPage!==page)loadPhotoLibrary();
 if(page==='chores'&&previousPage!=='chores')loadChoreAdmin();
 if(previousPage==='account'&&page!=='account')$('accountPassword').value='';
 if(page==='displays')renderDisplayView(nextDevice.id,nextDevice.section);
 if(sharedSections[page])setting=showSharedSection(page,setting);

 if(page==='pair')loadProfiles(false);
 if(page!=='services'||setting!=='plex'){$('plexSecret').value='';$('plexSecretBox').hidden=true;$('plexServerToken').value='';$('plexTMDBToken').value=''}
 if(page!=='services'||setting!=='calendars')$('editor').querySelectorAll('input[type="password"]').forEach(input=>input.value='');
 if(page!=='profiles'){closeTVFullscreen();closeAssignment()}
 activePage=page;
 if(page==='displays'&&osSections.includes(activeDeviceSection)){refreshManagement();if(activeDeviceSection==='health')refreshHealthHistory(true);}
 if(['dates','messages'].includes(page)&&previousPage!==page)loadHouseholdDates(page);
 if(page==='profiles'){
  loadProfileVoyage();
  if(!profilesLoaded)loadProfiles();else renderProfileStudio();
  $('profileDirectory').hidden=setting!=='list';$('profileEditorView').hidden=setting==='list';
  renderProfileDirectory();
  if(setting&&setting!=='list'){
   const [tab,widget]=setting.split('/');
   if(['layout','appearance','widgets','smart','experience','displays'].includes(tab)){
    showProfileTab(tab);if(settingsGroups[tab])openSettingsSection(tab,widget);if(tab==='widgets'){if(widget)selectWidget(widget);else{activeWidget='';updateWidgetGrid()}}
   }
   if((legacyDestination&&activeProfileId!==defaultProfileId)||(!activeProfileId&&!profileChanged))selectProfile(defaultProfileId);
  }
 }
 if(page==='services')showService(setting);
 else activeService='';
 for(const section of document.querySelectorAll('.workspace'))section.hidden=section.id!=='page-'+page;
 for(const button of $('adminSidebar').querySelectorAll('[data-page]')){
  const selected=button.dataset.page===page;
  button.classList.toggle('active',selected);
  if(selected)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
 }
 $('adminSidebar').classList.remove('mobile-open');
 $('mobileNavToggle').setAttribute('aria-expanded','false');
 updateOverview();
 const canonicalRoute='#'+page+(page==='displays'&&nextDevice.id?'/'+encodeURIComponent(nextDevice.id)+'/'+nextDevice.section:page==='services'&&activeService?'/'+activeService:page==='profiles'&&setting?'/'+setting:sharedSections[page]&&setting?'/'+setting:'');
 if(writeHash){
  const wanted=canonicalRoute;
  if(location.hash!==wanted)history.pushState(null,'',wanted);
 }
 activeRoute=canonicalRoute;
 if(previousRoute!==activeRoute&&typeof window.scrollTo==='function'&&document.documentElement.scrollTop>0)window.scrollTo(0,0);
 return true;
}
$('adminSidebar').addEventListener('click',event=>{
 const button=event.target.closest('[data-page]');if(!button)return;
 navigate(button.dataset.page,button.dataset.setting||(button.dataset.page==='profiles'&&!activeProfileId&&!profileChanged?'list':null));
});
$('page-overview').addEventListener('click',event=>{
 const button=event.target.closest('[data-quick-page]');if(!button)return;
 navigate(button.dataset.quickPage,button.dataset.quickSetting||(button.dataset.quickPage==='profiles'?'list':null));
});
$('mobileNavToggle').onclick=()=>{
 const open=$('adminSidebar').classList.toggle('mobile-open');
 $('mobileNavToggle').setAttribute('aria-expanded',String(open));
};
function routeFromHash(){
 const section=location.hash.replace(/^#\/?/,'');
 const [page,...rest]=section.split('/');
 navigate(page,rest.length?rest.join('/'):null,false);
}
window.addEventListener('popstate',routeFromHash);
window.addEventListener('hashchange',routeFromHash);
// Account-managed dates and messages. Never store personal content in browser storage.
let householdRecords={occasions:[],messages:[]},householdGeneration=0,editingDate=null,editingMessage=null;
const msgIcons={message:'▤',birthday:'🎂',heart:'♥',star:'★',bell:'🔔',party:'🎉'};
const localZone=()=>{const zone=accountTimeZone!=='local'?accountTimeZone:Intl.DateTimeFormat().resolvedOptions().timeZone;return zone||'UTC'};
const localDate=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
function scheduleZones(id,value){const el=$(id);el.innerHTML=zoneOptions(value).replace(/<option value="local">[^<]*<\/option>/,'');el.value=value;if(!el.value){el.insertAdjacentHTML('beforeend','<option value="'+esc(value)+'">'+esc(value)+'</option>');el.value=value}}
function setTargetFields(prefix,targets){
 $(prefix+'All').checked=targets===null;
 $(prefix+'Targets').hidden=targets===null;
 $(prefix+'Targets').innerHTML=devices.map(d=>'<label><input type="checkbox" value="'+esc(d.id)+'" '+(targets?.includes(d.id)?'checked':'')+'> '+esc(d.name)+'</label>').join('')||'<p class="subtle">No connected displays</p>';
}
function targetValues(prefix){return $(prefix+'All').checked?null:[...$(prefix+'Targets').querySelectorAll('input:checked')].map(x=>x.value)}
function dateEdit(item=null){
 editingDate=item;$('dateForm').reset();$('dateFormTitle').textContent=item?'Edit special date':'Add a special date';
 if(item){for(const [id,key] of [['dateName','name'],['dateType','type'],['dateMonth','month'],['dateDay','day'],['dateYear','year'],['dateTime','time']])$(id).value=item[key]??'';
 for(const [id,key] of [['dateAnnual','annual'],['dateAge','showAge'],['dateHalf','half'],['dateCalendar','calendar'],['dateEnabled','enabled'],['datePopup','popup']])$(id).checked=item[key]===true}
 scheduleZones('dateZone',item?.zone||localZone());setTargetFields('date',item?.targets??null);dateFields();
}
function dateFields(){$('dateHalf').disabled=$('dateType').value!=='birthday'||!$('dateAnnual').checked;$('dateYear').required=!$('dateAnnual').checked;$('dateAge').disabled=!['birthday','anniversary'].includes($('dateType').value)||!$('dateYear').value;$('dateTime').disabled=$('dateZone').disabled=!$('datePopup').checked}
function messageFields(){$('msgWeekdays').hidden=$('msgRepeat').value!=='weekly';const preview=$('msgPreview');preview.classList.toggle('banner',$('msgStyle').value==='banner');preview.style.borderColor=$('msgColor').value;preview.querySelector('strong').textContent=(msgIcons[$('msgIcon').value]||'')+' '+($('msgTitle').value||'Message preview');preview.querySelector('p').textContent=$('msgBody').value}
function messageEdit(item=null){
 editingMessage=item;$('msgForm').reset();$('msgFormTitle').textContent=item?'Edit message':'Create a message';
 $('msgWeekdays').innerHTML=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((name,i)=>'<label><input type="checkbox" value="'+i+'" '+(item?.weekdays?.includes(i)?'checked':'')+'> '+name+'</label>').join('');
 if(item){for(const [id,key] of [['msgTitle','title'],['msgBody','message'],['msgRepeat','repeat'],['msgStart','start'],['msgEnd','end'],['msgTime','time'],['msgStyle','style'],['msgDuration','duration'],['msgPriority','priority'],['msgColor','color'],['msgIcon','icon']])$(id).value=item[key]??'';$('msgLive').checked=item.interruptLive;$('msgEnabled').checked=item.enabled}
 else $('msgStart').value=localDate();
 scheduleZones('msgZone',item?.zone||localZone());setTargetFields('msg',item?.targets??null);messageFields();
}
function recordTargets(item){return item.targets===null?'All displays':item.targets.map(id=>devices.find(d=>d.id===id)?.name||'Removed display').join(', ')}
function renderHouseholdDates(){
 $('dateList').innerHTML=householdRecords.occasions.map(x=>'<article><strong>'+esc(x.name)+'</strong><p>'+esc(x.type)+' · '+x.month+'/'+x.day+(x.year?'/'+x.year:'')+' · '+(x.annual?'Annual':'One time')+' · '+(x.enabled?'Enabled':'Disabled')+' · '+esc(recordTargets(x))+'</p><button data-edit-date="'+x.id+'">Edit</button> <button data-delete-date="'+x.id+'">Delete</button></article>').join('')||'<p>No special dates yet.</p>';
 $('msgList').innerHTML=householdRecords.messages.map(x=>'<article><strong>'+esc(x.title)+'</strong><p>'+esc(x.repeat)+' · '+esc(x.start)+' '+esc(x.time)+' · '+esc(x.zone)+' · '+(x.enabled?'Enabled':'Disabled')+' · '+esc(recordTargets(x))+'</p><button data-edit-msg="'+x.id+'">Edit</button> <button data-show-msg="'+x.id+'" '+(!x.enabled?'disabled':'')+'>Show now</button> <button data-delete-msg="'+x.id+'">Delete</button></article>').join('')||'<p>No scheduled messages yet.</p>';
}
async function loadHouseholdDates(page){const generation=++householdGeneration;const status=$(page==='dates'?'dateStatus':'msgStatus');try{const [data,displayData]=await Promise.all([api('/household-dates'),api('/display/devices')]);if(generation!==householdGeneration||activePage!==page)return;householdRecords=data;devices=displayData.devices||[];renderHouseholdDates();if(page==='dates')dateEdit();else messageEdit();status.textContent=''}catch(e){status.textContent=e.message}}
async function saveHousehold(kind,body,editing){const prefix=kind==='occasions'?'date':'msg',status=$(prefix+'Status');try{await api('/household-dates/'+kind+(editing?'/'+editing.id:''),{method:editing?'PUT':'POST',body:{...body,...(editing?{revision:editing.revision}:{})}});await loadHouseholdDates(kind==='occasions'?'dates':'messages');status.textContent='Saved.'}catch(e){status.textContent=e.message}}
$('dateForm').onsubmit=e=>{e.preventDefault();saveHousehold('occasions',{name:$('dateName').value,type:$('dateType').value,month:Number($('dateMonth').value),day:Number($('dateDay').value),year:$('dateYear').value?Number($('dateYear').value):null,annual:$('dateAnnual').checked,showAge:!$('dateAge').disabled&&$('dateAge').checked,half:!$('dateHalf').disabled&&$('dateHalf').checked,calendar:$('dateCalendar').checked,enabled:$('dateEnabled').checked,popup:$('datePopup').checked,time:$('dateTime').value,zone:$('dateZone').value,targets:targetValues('date')},editingDate)};
$('msgForm').onsubmit=e=>{e.preventDefault();saveHousehold('messages',{title:$('msgTitle').value,message:$('msgBody').value,repeat:$('msgRepeat').value,start:$('msgStart').value,end:$('msgEnd').value||null,time:$('msgTime').value,zone:$('msgZone').value,weekdays:[...$('msgWeekdays').querySelectorAll('input:checked')].map(x=>Number(x.value)),style:$('msgStyle').value,duration:Number($('msgDuration').value),priority:$('msgPriority').value,color:$('msgColor').value,icon:$('msgIcon').value,interruptLive:$('msgLive').checked,enabled:$('msgEnabled').checked,targets:targetValues('msg')},editingMessage)};
for(const prefix of ['date','msg'])$(prefix+'All').onchange=()=>{$(prefix+'Targets').hidden=$(prefix+'All').checked};
for(const id of ['dateType','dateAnnual','dateYear','datePopup'])$(id).addEventListener('input',dateFields);
$('msgForm').addEventListener('input',messageFields);$('dateCancel').onclick=()=>dateEdit();$('msgCancel').onclick=()=>messageEdit();
for(const [kind,prefix,page] of [['occasions','date','dates'],['messages','msg','messages']])$(prefix+'List').onclick=async e=>{
 const b=e.target.closest('button');if(!b)return;
 const suffix=prefix==='date'?'Date':'Msg',edit=b.dataset['edit'+suffix],del=b.dataset['delete'+suffix],show=b.dataset['show'+suffix];
 if(edit){(prefix==='date'?dateEdit:messageEdit)(householdRecords[kind].find(x=>x.id===edit));$(prefix+'Form').scrollIntoView({block:'start'});return}
 try{
  if(del){if(!confirm('Delete this entry?'))return;await api('/household-dates/'+kind+'/'+del,{method:'DELETE'});await loadHouseholdDates(page)}
  if(show){if(!confirm('Send this saved message to its selected displays now?'))return;await api('/household-dates/messages/'+show+'/show-now',{method:'POST',body:{}});$(prefix+'Status').textContent='Message queued for five minutes. An awake, connected dashboard checks about every 10 seconds. Live sports or movies may delay it unless interruption is enabled.'}
 }catch(error){$(prefix+'Status').textContent=error.message}
};

boot();
let displayTestStatusBusy=false;
setInterval(async()=>{
 if(document.hidden||$('appView').hidden||activePage!=='displays'||activeDeviceSection!=='layout-schedule'||!activeDeviceId||deviceBusy)return;
 const id=activeDeviceId,card=$('displayDetailView'),old=devices.find(d=>d.id===id);
 updateDisplayTestCountdown(card,old);
 if(displayTestStatusBusy||!old||!old.displayTest||!['pending','running','restoring'].includes(old.displayTest.state))return;
 displayTestStatusBusy=true;
 try{
  const data=await api('/display/devices');if(activeDeviceId!==id||activeDeviceSection!=='layout-schedule'||deviceBusy)return;
  const fresh=data.devices?.find(d=>d.id===id);if(!fresh)return;
  old.displayTest=fresh.displayTest;old.online=fresh.online;old.supportsProfileSchedules=fresh.supportsProfileSchedules;updateDisplayTestUI(card,old);
 }catch{}finally{displayTestStatusBusy=false}
},3000);
setInterval(()=>{if(activeDeviceSection==='layout-schedule')updateDisplayTestCountdown($('displayDetailView'),devices.find(d=>d.id===activeDeviceId))},1000);
setInterval(()=>{
 if($('appView').hidden)return;
 // Do not overwrite an open device form during editing.
 if(activePage==='displays'&&(activeDeviceId||deviceBusy)){
  if(activeDeviceSection==='layout-schedule'&&activeDeviceId&&!deviceBusy){
   const id=activeDeviceId;api('/display/devices').then(data=>{if(activeDeviceId!==id||activeDeviceSection!=='layout-schedule'||deviceBusy)return;const d=data.devices?.find(d=>d.id===id),summary=$('displayDetailView').querySelector('[data-schedule-summary]');if(d&&summary){summary.innerHTML=scheduleSummary(d);const old=devices.find(x=>x.id===id);if(old){old.displayTest=d.displayTest;old.online=d.online;old.supportsProfileSchedules=d.supportsProfileSchedules;updateDisplayTestUI($('displayDetailView'),old)}}}).catch(()=>{});
  }
  return;
 }
 if(!$('devices').contains(document.activeElement))loadDevices();
},15000);

// Family & Chores runs only under this signed-in household's account guard.
let choreAdminSequence=0;
async function choreAction(route,method,body){
 try{await api('/chores/admin'+route,{method,body});$('choreAdminStatus').textContent='Saved';await loadChoreAdmin();return true}
 catch(e){$('choreAdminStatus').textContent=e.message;return false}
}
async function loadChoreAdmin(){
 const sequence=++choreAdminSequence;
 try{
  const d=await api('/chores/admin');if(sequence!==choreAdminSequence||activePage!=='chores')return;
  const names=Object.fromEntries(d.members.map(m=>[m.id,m.name]));
  $('choreMembers').innerHTML=d.members.map(m=>'<article><strong>'+esc(m.name)+'</strong> · '+(m.active?'Active':'Disabled')+
   (m.active?'<p><a target="_blank" rel="noopener noreferrer" href="/chores#member='+esc(m.id)+'">Personal chore link</a></p><button data-copy="'+esc(m.id)+'">Copy link</button><button data-reset="'+esc(m.id)+'">Reset PIN</button>':'')+
   '<button data-member="'+esc(m.id)+'" data-active="'+(!m.active)+'">'+(m.active?'Disable':'Enable')+'</button></article>').join('')||'<p>No members yet.</p>';
  const previous=[...$('choreAssignees').querySelectorAll('input:checked')].map(x=>x.value);
  $('choreAssignees').innerHTML=d.members.filter(m=>m.active).map(m=>'<label><input type="checkbox" value="'+esc(m.id)+'" '+(previous.includes(m.id)?'checked':'')+'>'+esc(m.name)+'</label>').join('');
  $('choreAdminTasks').innerHTML=d.tasks.filter(t=>!t.archived).map(t=>'<article><strong>'+esc(t.title)+'</strong><p>'+esc(t.frequency)+' · '+esc(t.time)+' · '+esc(t.members.map(id=>names[id]||'Former member').join(', '))+' · '+t.points+' points'+(t.mode==='rotate'?' · rotating':'')+(t.approval?' · approval required':'')+'</p><button data-archive="'+esc(t.id)+'">Archive</button></article>').join('')||'<p>No chores yet.</p>';
  $('choreRecords').innerHTML=d.records.map(r=>'<article><strong>'+esc(r.title)+'</strong><p>'+esc(names[r.memberId]||'Former member')+' · '+esc(r.day)+' · '+esc(r.status)+' · '+r.points+' points</p>'+(r.status==='pending'?'<button data-approve="'+esc(r.id)+'">Approve</button>':'')+'</article>').join('')||'<p>No completions yet.</p>';
  $('choreScheduleEnabled').checked=d.schedule.enabled;$('choreZone').value=d.schedule.zone;$('choreTimes').value=d.schedule.times.join(', ');$('choreMinutes').value=d.schedule.minutes;
  if(!$('choreStart').value)$('choreStart').value=d.board.day;
 }catch(e){$('choreAdminStatus').textContent=e.message}
}
$('choreMemberForm').onsubmit=async e=>{e.preventDefault();const pin=$('choreMemberPin').value;$('choreMemberPin').value='';if(await choreAction('/members','POST',{name:$('choreMemberName').value,color:$('choreMemberColor').value,pin}))e.target.reset()};
$('choreFrequency').onchange=()=>{$('choreWeekdays').hidden=$('choreFrequency').value!=='weekly';$('choreMonthField').hidden=$('choreFrequency').value!=='monthly'};
$('choreTaskForm').onsubmit=async e=>{e.preventDefault();const saved=await choreAction('/tasks','POST',{title:$('choreTitle').value,start:$('choreStart').value,time:$('choreTime').value,frequency:$('choreFrequency').value,mode:$('choreAssignment').value,members:[...$('choreAssignees').querySelectorAll('input:checked')].map(x=>x.value),weekdays:[...$('choreWeekdays').querySelectorAll('input:checked')].map(x=>Number(x.value)),monthDay:Number($('choreMonthDay').value),points:Number($('chorePoints').value),approval:$('choreApproval').checked});if(saved)$('choreTitle').value=''};
$('choreScheduleForm').onsubmit=e=>{e.preventDefault();choreAction('/schedule','PUT',{enabled:$('choreScheduleEnabled').checked,zone:$('choreZone').value.trim(),times:$('choreTimes').value.split(',').map(t=>t.trim()),minutes:Number($('choreMinutes').value)})};
$('choreMembers').onclick=async e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.copy){try{await navigator.clipboard.writeText(location.origin+'/chores#member='+b.dataset.copy);$('choreAdminStatus').textContent='Personal link copied'}catch{$('choreAdminStatus').textContent='Use the personal chore link above'}return}
 if(b.dataset.reset){const pin=prompt('New personal PIN (6–10 digits). Existing child sessions will be signed out.');if(pin!==null)await choreAction('/members/'+b.dataset.reset,'PATCH',{pin});return}
 if(b.dataset.member)await choreAction('/members/'+b.dataset.member,'PATCH',{active:b.dataset.active==='true'});
};
$('choreAdminTasks').onclick=e=>{const b=e.target.closest('[data-archive]');if(b&&confirm('Archive this chore? Its completion history will be retained.'))choreAction('/tasks/'+b.dataset.archive,'PATCH',{archived:true})};
$('choreRecords').onclick=e=>{const b=e.target.closest('[data-approve]');if(b)choreAction('/approve/'+b.dataset.approve,'POST',{})};

$('displayDetailView').addEventListener('input',e=>{if(e.target.matches('[data-frame],[data-frame-day]'))updateFramePreview(e.target.closest('[data-id]'))});

// Photo Library is private to the signed-in household. Device selection is
// saved independently of the dashboard profile, along with the frame schedule.
let photoLibraryData=null,libraryBusy=false,librarySelected='';
let profilePhotoChoices=null;
const libraryAlbumLabel=a=>a.name+(a.source==='icloud'?' · iCloud':' · '+a.photoIds.length+' photos');
function renderProfilePhotoChoices(){
 const holder=$('profilePhotoLibraryChoices');if(!holder||!profileDraft)return;
 const ids=profileDraft.settings.photoWidgetAlbumIds||[];
 if(!profilePhotoChoices){holder.textContent='Loading albums…';return}
 const albums=profilePhotoChoices.albums;
 holder.innerHTML=albums.map(a=>'<label class="check"><input type="checkbox" data-profile-photo-album value="'+esc(a.id)+'" '+(ids.includes(a.id)?'checked':'')+'> '+esc(libraryAlbumLabel(a))+'</label>').join('')||'<p class="subtle">No albums yet. Add one in Photo Library.</p>';
 if(ids.some(id=>!albums.some(a=>a.id===id)))holder.insertAdjacentHTML('beforeend','<p class="subtle">A selected album was deleted. Choose another album or clear the selection.</p>');
}
async function loadProfilePhotoChoices(){
 const owner=account?.id;profilePhotoChoices=null;renderProfilePhotoChoices();
 try{const result=await api('/photo-library');if(account?.id!==owner)return;profilePhotoChoices=result;renderProfilePhotoChoices()}catch(e){if(account?.id===owner)$('profilePhotoLibraryChoices').textContent='Albums unavailable. Existing selection retained.'}
}
$('profilePhotoLibraryChoices').addEventListener('change',e=>{
 if(!profileDraft||!e.target.matches('[data-profile-photo-album]'))return;
 profileDraft.settings.photoWidgetAlbumIds=Array.from($('profilePhotoLibraryChoices').querySelectorAll('input:checked'),x=>x.value);
 markProfileChanged();
});
$('profileClearPhotoLibrary').onclick=()=>{if(!profileDraft)return;profileDraft.settings.photoWidgetAlbumIds=[];renderProfilePhotoChoices();markProfileChanged()};
$('profileImportPhoto').onclick=async()=>{
 const draft=profileDraft,link=$('profilePhotoAlbum').value.trim();if(!draft||!link)return;
 const b=$('profileImportPhoto');b.disabled=true;
 try{const r=await api('/photo-library/albums',{method:'POST',body:{name:'iCloud Shared Album',source:'icloud',url:link}});
  if(profileDraft!==draft)return;
  profilePhotoChoices=r.library;draft.settings.photoWidgetAlbumIds=[...new Set([...(draft.settings.photoWidgetAlbumIds||[]),r.albumId])];renderProfilePhotoChoices();markProfileChanged();
 }catch(e){$('profilePhotoLibraryChoices').textContent=e.message}finally{b.disabled=false}
};
const libraryMiB=n=>(Number(n||0)/1048576).toFixed(1)+' MiB';
async function loadFrameAlbumChoices(card,d){
 const choices=card.querySelector('[data-library-choices]');if(!choices||choices.dataset.ready)return;
 choices.dataset.ready='loading';choices.textContent='Loading albums…';
 try{
  const data=await api('/photo-library');if(!card.isConnected)return;
  const cfg={...frameDefaults,...d.photoFrame?.config};
  const checkbox=(a,attr,selected)=>'<label class="check"><input type="checkbox" '+attr+' value="'+esc(a.id)+'" '+(selected.includes(a.id)?'checked':'')+'> '+esc(libraryAlbumLabel(a))+'</label>';
  choices.innerHTML='<div class="library-source-list" data-library-loaded>'+data.albums.map(a=>checkbox(a,'data-library-album',cfg.albumIds)).join('')+'</div>'+(data.albums.length?'':'<p class="subtle">No albums yet. Create one in Photo Library.</p>');
  card.querySelector('[data-library-alternate]').innerHTML='<div class="library-source-list">'+data.albums.map(a=>checkbox(a,'data-library-alt-album',cfg.albumSchedule.albumIds)).join('')+'</div>';
  choices.dataset.ready='yes';
 }catch{choices.textContent='Albums could not be loaded. Existing selections will be retained. Reopen this display to retry.';delete choices.dataset.ready}
}
function updateLibrarySync(card,d){
 const box=card.querySelector('[data-library-sync]');if(!box)return;
 const r=d.photoLibrarySync;if(!r){box.textContent='Waiting for display sync status.';return}
 const state=Date.now()-r.reportedAt>75000?'Last reported':({ready:'Synced',syncing:'Synchronizing',limited:'Storage limited',offline:'Network unavailable',unsupported:'Local cache unavailable'}[r.state]||r.state);
 box.innerHTML='<strong>'+esc(state)+'</strong><p>'+r.cached+' / '+r.total+' uploaded photos saved · '+libraryMiB(r.bytes)+'</p><progress max="'+Math.max(1,r.total)+'" value="'+Math.min(r.cached,r.total)+'" aria-label="Uploaded photos synchronized"></progress><small>Reported '+esc(new Date(r.reportedAt).toLocaleTimeString())+'</small>';
}
setInterval(async()=>{
 if(activePage!=='displays'||activeDeviceSection!=='photo-frame'||document.hidden||$('appView').hidden)return;
 const card=$('displayDetailView').firstElementChild,id=activeDeviceId;
 try{const result=await api('/display/devices');const d=result.devices.find(x=>x.id===id);if(d&&card?.isConnected&&activeDeviceId===id)updateLibrarySync(card,d)}catch{}
},10000);
function renderPhotoLibrary(){
 const data=photoLibraryData;if(!data)return;
 const storage=data.storage||{usedBytes:data.bytes,limitBytes:data.limits.bytes};
 $('libraryUsage').textContent=data.photos.length+' photos · '+quotaText(storage)+' · '+data.albums.length+' albums';
 const progress=$('libraryQuotaProgress'),warning=$('libraryQuotaWarning'),limited=storage.limitBytes!==null;
 progress.hidden=!limited;if(limited){progress.max=Math.max(1,storage.limitBytes);progress.value=Math.min(storage.usedBytes,progress.max)}
 warning.hidden=!limited||storage.usedBytes<storage.limitBytes;warning.textContent='Photo storage is at or above its limit. Delete unused photos or ask your administrator to increase the limit.';
 const album=data.albums.find(a=>a.id===librarySelected)||data.albums[0];librarySelected=album?.id||'';
 $('libraryAlbums').innerHTML=data.albums.map(a=>'<button type="button" class="library-album-tile" data-select-library-album="'+esc(a.id)+'" aria-pressed="'+String(a.id===librarySelected)+'">'+(a.coverId?'<img loading="lazy" alt="" src="/api/calendar/photo-library/photos/'+esc(a.coverId)+'">':'<span class="library-album-placeholder">'+(a.source==='icloud'?'☁ iCloud':'Empty album')+'</span>')+'<strong>'+esc(a.name)+'</strong><small>'+(a.source==='icloud'?'Linked · automatic refresh':a.photoIds.length+' photos')+'</small></button>').join('');
 $('libraryAlbum').innerHTML=data.albums.map(a=>'<option value="'+esc(a.id)+'">'+esc(libraryAlbumLabel(a))+'</option>').join('')||'<option>No albums</option>';
 $('libraryAlbum').value=librarySelected;$('libraryEditor').hidden=!album;
 if(!album){$('libraryGrid').replaceChildren();return}
 $('libraryName').value=album.name;
 const linked=album.source==='icloud';$('libraryUploadPanel').hidden=linked;$('libraryLinkedInfo').hidden=!linked;if(linked){$('libraryGrid').replaceChildren();return}
 $('libraryGrid').innerHTML=album.photoIds.map((id,i)=>'<article class="library-photo"><img loading="lazy" alt="Photo '+(i+1)+'" src="/api/calendar/photo-library/photos/'+esc(id)+'"><small>'+ (album.coverId===id?'Album cover · ':'')+libraryMiB(data.photos.find(p=>p.id===id)?.bytes)+'</small><div class="row"><button data-lib-cover="'+id+'" '+(album.coverId===id?'disabled':'')+'>Set cover</button><button data-lib-up="'+id+'" '+(i===0?'disabled':'')+' aria-label="Move photo earlier">↑</button><button data-lib-down="'+id+'" '+(i===album.photoIds.length-1?'disabled':'')+' aria-label="Move photo later">↓</button></div><select aria-label="Destination album" data-lib-destination>'+data.albums.filter(a=>a.id!==album.id&&a.source!=='icloud').map(a=>'<option value="'+esc(a.id)+'">'+esc(a.name)+'</option>').join('')+'</select><div class="row"><button data-lib-move="'+id+'" '+(!data.albums.some(a=>a.id!==album.id&&a.source!=='icloud')?'disabled':'')+'>Move</button><button data-lib-copy="'+id+'" '+(!data.albums.some(a=>a.id!==album.id&&a.source!=='icloud')?'disabled':'')+'>Copy</button><button class="danger" data-lib-delete="'+id+'">Remove</button></div></article>').join('')||'<p class="subtle">This album is empty. Upload some photos to get started.</p>';
}
async function loadPhotoLibrary(){
 if(libraryBusy)return;
 try{photoLibraryData=await api('/photo-library');renderPhotoLibrary()}catch(e){$('libraryStatus').textContent=e.message}
}
async function libraryAction(fn){
 if(libraryBusy)return;
 libraryBusy=true;
 const root=$('page-photo-library');root.querySelectorAll('button,input,select').forEach(el=>el.disabled=true);
 try{await fn();renderPhotoLibrary()}
 catch(e){$('libraryStatus').textContent=e.message}
 finally{libraryBusy=false;root.querySelectorAll('button,input,select').forEach(el=>el.disabled=false);renderPhotoLibrary()}
}
$('libraryRefresh').onclick=loadPhotoLibrary;
$('libraryAlbums').onclick=e=>{const b=e.target.closest('[data-select-library-album]');if(b&&!libraryBusy){librarySelected=b.dataset.selectLibraryAlbum;renderPhotoLibrary()}};
$('libraryAlbum').onchange=e=>{librarySelected=e.target.value;renderPhotoLibrary()};
$('librarySource').onchange=()=>{const linked=$('librarySource').value==='icloud';$('libraryLinkRow').hidden=!linked;$('libraryLink').required=linked};
$('libraryCreate').onsubmit=e=>{e.preventDefault();libraryAction(async()=>{const r=await api('/photo-library/albums',{method:'POST',body:{name:$('libraryNewName').value,source:$('librarySource').value,url:$('libraryLink').value}});photoLibraryData=r.library;librarySelected=r.albumId;$('libraryNewName').value='';$('libraryLink').value='';$('libraryStatus').textContent='Album created.'})};
const libraryAlbumRoute=()=>'/photo-library/albums/'+librarySelected;
$('libraryRename').onclick=()=>libraryAction(async()=>{photoLibraryData=await api(libraryAlbumRoute(),{method:'PATCH',body:{name:$('libraryName').value}});$('libraryStatus').textContent='Album renamed.'});
$('libraryDelete').onclick=()=>{if(confirm('Delete this album? Photos not used by any other album will also be deleted. Displays will stop showing its photos.'))libraryAction(async()=>{photoLibraryData=await api(libraryAlbumRoute(),{method:'DELETE'});librarySelected='';$('libraryStatus').textContent='Album deleted.'})};
$('libraryGrid').onclick=e=>{
 const button=e.target.closest('button');if(!button||libraryBusy)return;
 const a=photoLibraryData.albums.find(a=>a.id===librarySelected);
 const id=button.dataset.libCover||button.dataset.libUp||button.dataset.libDown||button.dataset.libMove||button.dataset.libCopy||button.dataset.libDelete;
 if(!id||!a?.photoIds.includes(id))return;
 if(button.dataset.libDelete&&!confirm('Remove this photo from the album? If no other album uses it, the photo will be deleted.'))return;
 libraryAction(async()=>{
  const route=libraryAlbumRoute();
  if(button.dataset.libCover)photoLibraryData=await api(route,{method:'PATCH',body:{coverId:id}});
  else if(button.dataset.libUp||button.dataset.libDown){const order=a.photoIds.slice(),i=order.indexOf(id),j=i+(button.dataset.libUp?-1:1);if(j>=0&&j<order.length){[order[i],order[j]]=[order[j],order[i]];photoLibraryData=await api(route,{method:'PATCH',body:{photoIds:order}})}}
  else if(button.dataset.libDelete)photoLibraryData=await api(route+'/photos/'+id,{method:'DELETE'});
  else {const target=button.closest('.library-photo').querySelector('[data-lib-destination]').value;photoLibraryData=await api(route+'/photos/'+id+'/move',{method:'POST',body:{albumId:target,copy:!!button.dataset.libCopy}})}
  $('libraryStatus').textContent='Album saved.';
 });
};
async function photoUploadJPEG(file){
 if(file.size>40*1024*1024)throw Error('Image exceeds 40 MiB input limit');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();image.src=url;await image.decode();
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>100e6)throw Error('Image dimensions exceed upload limit');
  const scale=Math.min(1,2160/Math.max(image.naturalWidth,image.naturalHeight)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext('2d');ctx.fillStyle='#000';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  for(const quality of [.85,.7,.5,.35]){const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));if(blob&&blob.size<=2*1024*1024)return blob}
  throw Error('Could not resize photo below 2 MiB');
 }finally{URL.revokeObjectURL(url)}
}
$('libraryUpload').onclick=()=>{
 const files=[...$('libraryFiles').files],route=libraryAlbumRoute();if(!files.length)return;
 libraryAction(async()=>{let done=0;const failures=[];
  for(const [i,file] of files.entries()){
   $('libraryStatus').textContent='Uploading '+(i+1)+' of '+files.length+'…';
   try{
    const body=await photoUploadJPEG(file);
    const response=await fetch('/api/calendar'+route+'/photos',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'image/jpeg','X-Digitaloxide-Account':account.id},body});
    const result=await response.json().catch(()=>({}));if(!response.ok)throw Error(result.error||'Upload failed ('+response.status+')');
    photoLibraryData=result;done++;
   }catch(error){failures.push(file.name+': '+error.message)}
  }
  $('libraryFiles').value='';$('libraryStatus').textContent=done+' of '+files.length+' photos uploaded.'+(failures.length?' Failed: '+failures.join('; '):'');
 });
};
