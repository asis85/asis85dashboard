'use strict';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const newsCategories={top:'Top stories',local:'Local news',national:'U.S. news',world:'World',technology:'Technology',sports:'Sports',business:'Business & finance',science:'Science',entertainment:'Entertainment',travel:'Travel & cruises',gaming:'Gaming',custom:'Custom topics'};
const bottomChoices={stocks:['stocks'],facts:['facts'],both:['stocks','facts'],news:['news'],'stocks-news':['stocks','news'],'facts-news':['facts','news'],all:['stocks','news','facts']};
const weatherChoices=["Today's Weather",'7-Day Forecast'];
const names=['Clock','Weather','Calendar','Now Playing','MyVoyageBoard','Home Energy','Photos','Birthdays & Holidays','Stocks','Sports','Services'];
let account=null,authMode='login';
let config=null,revision=0,initialized=false,activeTab=new URLSearchParams(location.search).get('calendar')==='connected'?'calendars':'weather',dirty=false,devices=[];
let dashboardTarget='all',selectedUsesMaster=true;
let activePage='overview';
let dashboardProfiles=[],activeProfileId='',profileDraft=null,profileChanged=false,profilesLoaded=false;
let profileSelectedSlot=0,masterSelectedSlot=0;
const profilePositions=DashboardLayout.positions,defaultProfileId='__default__';
const deviceProfileId=id=>typeof id==='string'&&id.startsWith('device:');
let profileTab='layout',profileSelectSequence=0;
let draftPreviewSequence=0,previewReturnFocus=null;
let calendarState=null,calendarLists={},calendarApps={},calendarEventsStatus=null,calendarBusy=false,calendarError='';
function message(value){$('message').textContent=value||''}
async function api(route,options={}){
 const response=await fetch('/api/calendar'+route,{method:options.method||'GET',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json',...(account?{'X-Digitaloxide-Account':account.id}:{})},...(options.body!==undefined?{body:JSON.stringify(options.body)}:{})});
 const result=await response.json().catch(()=>({}));
 if(!response.ok){const err=new Error(result.error||'Server request failed: '+response.status);err.status=response.status;throw err}
 return result;
}
function loginView(show){$('loginView').hidden=!show;$('appView').hidden=show;$('logout').hidden=show}
function setAuthMode(mode){
 authMode=mode;
 $('loginTitle').textContent=mode==='register'?'Create your account':mode==='setup'?'Set up Digitaloxide Home':'Sign in to Digitaloxide Home';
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
  loginView(false);await Promise.all([loadDevices(),loadSettings()]);await loadProfiles();
  const initial=location.hash.replace(/^#\/?/,'');
  const validSettings=['general','widgets','experience','calendars','stocks','sports','weather','photos','voyage'];
  if(['displays','pair','overview','profiles','account','users','plex'].includes(initial))navigate(initial,null,false);
  else if(initial.startsWith('settings/')&&validSettings.includes(initial.slice(9)))navigate('settings',initial.slice(9),false);
  else if(new URLSearchParams(location.search).get('calendar')==='connected')navigate('settings','calendars',false);
  else navigate('overview',null,false);
  if(activeTab==='calendars')await loadCalendarAdmin();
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
async function loadUsers(){
 try{const data=await api('/users');$('userList').innerHTML=data.users.map(u=>'<div class="row"><strong>'+esc(u.username)+'</strong><span class="pill">'+(u.role==='system-admin'?'System administrator':'Standard user')+'</span></div>').join('')}
 catch(e){message('Unable to load users: '+e.message)}
}
$('inviteForm').onsubmit=async e=>{
 e.preventDefault();
 try{const result=await api('/invites',{method:'POST',body:{role:$('inviteRole').value}});$('inviteCode').value=result.code;$('inviteResult').hidden=false;message('Invitation created. Share it privately.')}
 catch(e){message('Unable to invite user: '+e.message)}
};
$('copyInvite').onclick=async()=>{try{await navigator.clipboard.writeText($('inviteCode').value);message('Invitation copied.')}catch{$('inviteCode').select();message('Copy the selected invitation code.')}};
window.addEventListener('storage',e=>{if(e.key==='dx-account-change')location.reload()});
function cleanName(input){return String(input||'').slice(0,60)}
function deviceCard(d){
 const age=d.lastSeen?new Date(d.lastSeen).toLocaleString():'Never connected';
 const platform=displayPlatform(d),source=d.customDashboard?'custom':d.profileId||'master';
 return '<div class="device" data-id="'+esc(d.id)+'"><div class="display-row">'+
 '<input type="checkbox" data-display-select aria-label="Select '+esc(d.name)+'" '+(selectedDisplays.has(d.id)?'checked':'')+'><span class="display-icon" aria-hidden="true">'+({iPad:'▯','Apple TV':'▣',Browser:'▱',Other:'◇'}[platform])+'</span><div><span class="device-name">'+esc(d.name)+'</span><small class="subtle">'+esc(platform)+(d.width&&d.height?' · '+d.width+' × '+d.height:'')+'</small><small class="subtle">'+esc(age)+(d.dashboardError?' · '+esc(d.dashboardError):'')+'</small></div>'+
 '<div class="device-profile"><select data-device-profile aria-label="Profile for '+esc(d.name)+'">'+profileOptions(source)+'</select><button type="button" data-device="apply-profile">Apply</button></div><span class="pill '+(d.online?'online':'')+'">'+(d.online?'● Online':'○ Offline')+'</span><button type="button" class="display-gear" data-device="manage" aria-label="Manage '+esc(d.name)+'">⚙</button></div>'+
 '<dialog class="device-dialog"><div class="row"><h2>'+esc(d.name)+'</h2><button type="button" data-device="close">Close</button></div><div class="device-config">'+
  '<div class="field-grid"><div><label>Device name</label><input class="device-label" maxlength="60" value="'+esc(d.name)+'"></div><div><label>Options</label><div class="device-actions">'+
 ['displayMode','nightClock'].map((key,i)=>'<label><input type="checkbox" data-device-option="'+key+'" '+(d.controls?.[key]?'checked':'')+'>'+['Wall mode','Clock only'][i]+'</label>').join('')+
 '</div></div><div class="tv-layout-options"><label>Display preferences</label>'+
 '<div class="device-actions">'+
 '<label><input type="checkbox" data-tv-option="compactSpacing" '+((d.controls?.compactSpacing??(/living\s*room\s*tv/i.test(d.name)))?'checked':'')+'> Reduce margins & spacing</label>'+
 '<label><input type="checkbox" data-tv-option="keepAwake" '+(d.controls?.keepAwake?'checked':'')+'> Keep browser awake (if supported)</label>'+
 '</div>'+
 '<div class="tv-appearance"><label>TV appearance</label>'+
 '<p class="subtle">Customize background and main text colors on this TV. Save device to apply. Leave defaults to use the Digitaloxide navy and white theme.</p>'+
 '<div class="tv-color-row"><label>Background color <input type="color" data-tv-color="backgroundColor" value="'+esc(/^#[0-9a-f]{6}$/i.test(d.controls?.backgroundColor||'')?d.controls.backgroundColor:'#07111f')+'"></label>'+
 '<label>Text color <input type="color" data-tv-color="textColor" value="'+esc(/^#[0-9a-f]{6}$/i.test(d.controls?.textColor||'')?d.controls.textColor:'#edf6ff')+'"></label></div>'+
 '<div class="tv-color-preview" style="background:'+esc(/^#[0-9a-f]{6}$/i.test(d.controls?.backgroundColor||'')?d.controls.backgroundColor:'#07111f')+';color:'+esc(/^#[0-9a-f]{6}$/i.test(d.controls?.textColor||'')?d.controls.textColor:'#edf6ff')+'">DIGITALOXIDE · Preview text</div>'+
 '<button type="button" data-tv-reset-colors>Restore default colors</button></div>'+
 '<label>Dashboard header buttons</label><div class="device-actions">'+
 [['showNightButton','Night'],['showFullscreenButton','Fullscreen'],['showSettingsButton','Settings']].map(([key,label])=>
 '<label><input type="checkbox" data-tv-option="'+key+'" '+(d.controls?.[key]!==false?'checked':'')+'> Show '+label+' button</label>').join('')+'</div><p class="subtle">These buttons are controlled independently on this TV. Hiding Settings does not affect administrator access from another computer.</p><p class="subtle">Changes apply only to this display. TV screensavers and panel protection remain controlled by Samsung.</p></div></div>'+
 '<label class="check"><input type="checkbox" data-tv-option="allowLocalProfileSwitch" '+(d.controls?.allowLocalProfileSwitch===true?'checked':'')+'> Allow this screen to change its own profile</label><label class="check"><input type="checkbox" data-profile-restrict '+(Array.isArray(d.controls?.localProfileIds)?'checked':'')+'> Restrict available profiles</label><div class="local-profile-list">'+[{id:'master',name:'Default Dashboard'},...dashboardProfiles].map(p=>'<label><input type="checkbox" data-allowed-profile value="'+esc(p.id)+'" '+(!Array.isArray(d.controls?.localProfileIds)||d.controls.localProfileIds.includes(p.id)?'checked':'')+'> '+esc(p.name)+'</label>').join('')+'</div></div>'+
 '<div class="actions"><button data-device="save">Save device</button><button data-device="refresh">Refresh display</button><button data-device="remove" class="danger">Remove</button></div></dialog></div>';
}
const selectedDisplays=new Set();
function displayPlatform(d){const c=String(d.client||'').toLowerCase();if(/ipad|ipados/.test(c))return 'iPad';if(/tvos|apple.?tv/.test(c))return 'Apple TV';if(/browser|dashboard|web|samsung|wall-display/.test(c))return 'Browser';return 'Other'}
function profileOptions(source){return '<option value="master" '+(source==='master'?'selected':'')+'>Default Dashboard</option>'+(source==='custom'?'<option value="custom" selected>Custom dashboard</option>':'')+dashboardProfiles.map(p=>'<option value="'+esc(p.id)+'" '+(source===p.id?'selected':'')+'>'+esc(p.name)+'</option>').join('')}
function filteredDisplays(){const q=$('displaySearch').value.trim().toLowerCase(),status=$('displayStatus').value,platform=$('displayPlatform').value,sort=$('displaySort').value;return devices.filter(d=>(!q||[d.name,d.profileName,displayPlatform(d)].join(' ').toLowerCase().includes(q))&&(!status||d.online===(status==='online'))&&(!platform||displayPlatform(d)===platform)).sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):sort==='recent'?(b.lastSeen||0)-(a.lastSeen||0):Number(b.online)-Number(a.online)||a.name.localeCompare(b.name))}
function renderDevices(){
 const visible=filteredDisplays(),online=devices.filter(d=>d.online).length;
 for(const id of selectedDisplays)if(!devices.some(d=>d.id===id))selectedDisplays.delete(id);
 $('displayCounts').innerHTML=[['Total displays',devices.length,''],['Online',online,'online-count'],['Offline',devices.length-online,'']].map(([label,n,c])=>'<div>'+label+'<strong class="'+c+'">'+n+'</strong></div>').join('');
 const bulk=$('displayBulkProfile'),value=bulk.value;bulk.innerHTML=profileOptions(value||'master');
 $('devices').innerHTML=visible.length?visible.map(deviceCard).join(''):'<p>No matching displays.</p>';
 $('displaySelectAll').checked=visible.length>0&&visible.every(d=>selectedDisplays.has(d.id));
 $('displayBulkApply').disabled=!selectedDisplays.size;
 $('displayBulkApply').textContent='Apply to '+selectedDisplays.size+' selected';
}
for(const id of ['displaySearch','displayStatus','displayPlatform','displaySort'])$(id).addEventListener(id==='displaySearch'?'input':'change',renderDevices);
$('displaySelectAll').onchange=e=>{for(const d of filteredDisplays())e.target.checked?selectedDisplays.add(d.id):selectedDisplays.delete(d.id);renderDevices()};
$('devices').addEventListener('change',e=>{if(e.target.matches('[data-display-select]')){const id=e.target.closest('[data-id]').dataset.id;e.target.checked?selectedDisplays.add(id):selectedDisplays.delete(id);renderDevices()}});
$('displayBulkApply').onclick=async()=>{const ids=[...selectedDisplays],source=$('displayBulkProfile').value;if(!ids.length||!confirm('Assign the chosen profile to '+ids.length+' displays? Custom layouts and color overrides will be replaced.'))return;try{if(source==='master'){for(const id of ids)await api('/display/devices/'+encodeURIComponent(id)+'/dashboard-source',{method:'POST',body:{source:'master'}})}else await api('/dashboard-profiles/'+encodeURIComponent(source)+'/assign',{method:'POST',body:{deviceIds:ids}});selectedDisplays.clear();message('Profiles assigned.')}catch(e){message('Assignment failed: '+e.message)}finally{await loadDevices()}};
async function loadDevices(){
 try{
  const data=await api('/display/devices');
  devices=data.devices||[];
  renderDevices();
  updateDashboardTargets();
  updateOverview();
 }catch(e){message('Could not load devices: '+e.message)}
}
function targetName(){
 return dashboardTarget==='all'?'All displays':devices.find(d=>d.id===dashboardTarget)?.name||'Selected display';
}
function targetPath(){
 return '/dashboard-sync/settings'+(dashboardTarget==='all'?'':'?deviceId='+encodeURIComponent(dashboardTarget));
}
function updateDashboardTargets(){
 const select=$('dashboardTarget');if(!select)return;
 const current=dashboardTarget;
 select.innerHTML='<option value="all">🌐 All displays · Default Dashboard</option>'+devices.map(d=>
  '<option value="'+esc(d.id)+'">📺 '+esc(d.name)+(d.customDashboard?' · Custom layout':' · Follows master')+'</option>').join('');
 if(current!=='all'&&!devices.some(d=>d.id===current))dashboardTarget='all';
 select.value=dashboardTarget;
 updateTargetMessage();
}
function updateTargetMessage(){
 const customized=dashboardTarget!=='all'&&!selectedUsesMaster;
 const d=devices.find(d=>d.id===dashboardTarget);
 $('saveSettings').textContent=dashboardTarget==='all'?'Save to all displays':'Save to '+(d?.name||'selected TV');
 $('resetTarget').hidden=dashboardTarget==='all'||selectedUsesMaster;
 $('targetDescription').textContent=dashboardTarget==='all'?
 'This updates the master configuration for all displays following it. Custom TVs are not overwritten.':
 customized?'This TV has custom settings. Changes here affect only this TV; other displays are unchanged.':
 'This TV currently follows the master. Saving here creates a separate configuration for this TV.';
}
$('dashboardTarget').onchange=async e=>{
 const chosen=e.target.value;
 if(chosen===dashboardTarget)return;
 if(dirty&&!confirm('Discard unsaved changes before switching dashboards?')){
  e.target.value=dashboardTarget;return;
 }
 dashboardTarget=chosen;
 await loadSettings();
};
$('refreshDevices').onclick=loadDevices;
$('devices').onclick=async e=>{
 const button=e.target.closest('[data-device]');if(!button)return;
 const card=button.closest('[data-id]');if(!card)return;
 const id=card.dataset.id,action=button.dataset.device,old=devices.find(d=>d.id===id);
 if(!old)return;
 if(action==='manage'){card.querySelector('dialog').showModal();return}
 if(action==='close'){card.querySelector('dialog').close();return}
 try{
  if(action==='apply-profile'){
   const source=card.querySelector('[data-device-profile]')?.value||'master';
   if(source==='custom')return message('Select a named profile or Default Dashboard.');
   if(!old.customDashboard&&(old.profileId||'master')===source)return;
   if((old.customDashboard||old.controls?.backgroundColor||old.controls?.textColor)&&!confirm('Change the dashboard on '+old.name+'? Its custom dashboard layout and colors will be replaced.'))return;
   if(source==='master')await api('/display/devices/'+encodeURIComponent(id)+'/dashboard-source',{method:'POST',body:{source:'master'}});
   else await api('/dashboard-profiles/'+encodeURIComponent(source)+'/assign',{method:'POST',body:{deviceIds:[id]}});
   message('Assigned '+old.name+' to '+(source==='master'?'Default Dashboard':dashboardProfiles.find(p=>p.id===source)?.name||'profile')+'.');
   await Promise.all([loadDevices(),loadProfiles(false)]);
   return;
  }
  if(action==='remove'){
   if(!confirm('Remove '+old.name+'? The TV will need to be paired again.'))return;
   await api('/display/devices/'+encodeURIComponent(id),{method:'DELETE'});
  }else{
   const body=action==='refresh'?{refresh:true}:{
    allowLocalProfileSwitch:card.querySelector('[data-tv-option="allowLocalProfileSwitch"]').checked,
    localProfileIds:card.querySelector('[data-profile-restrict]').checked?[...card.querySelectorAll('[data-allowed-profile]:checked')].map(el=>el.value):null,
    name:cleanName(card.querySelector('.device-label').value),
    displayMode:card.querySelector('[data-device-option="displayMode"]').checked,
    nightClock:card.querySelector('[data-device-option="nightClock"]').checked,
    compactSpacing:card.querySelector('[data-tv-option="compactSpacing"]').checked,
    keepAwake:card.querySelector('[data-tv-option="keepAwake"]').checked,
    showNightButton:card.querySelector('[data-tv-option="showNightButton"]').checked,
    showFullscreenButton:card.querySelector('[data-tv-option="showFullscreenButton"]').checked,
    showSettingsButton:card.querySelector('[data-tv-option="showSettingsButton"]').checked,
    backgroundColor:card.querySelector('[data-tv-color="backgroundColor"]').dataset.changed==='reset'?'':card.querySelector('[data-tv-color="backgroundColor"]').dataset.changed?card.querySelector('[data-tv-color="backgroundColor"]').value:undefined,
    textColor:card.querySelector('[data-tv-color="textColor"]').dataset.changed==='reset'?'':card.querySelector('[data-tv-color="textColor"]').dataset.changed?card.querySelector('[data-tv-color="textColor"]').value:undefined
   };
   await api('/display/devices/'+encodeURIComponent(id),{method:'PATCH',body});
  }
  message(action==='refresh'?'Refresh command sent to '+old.name:action==='remove'?'Display removed':'Saved '+old.name+' settings');
  await loadDevices();
 }catch(error){message('Device action failed: '+error.message)}
};
// Update the visual preview locally; changes are not sent until Save device.
$('devices').addEventListener('input',e=>{
 if(!e.target.matches('[data-tv-color]'))return;
 e.target.dataset.changed='1';
 const box=e.target.closest('.device'),preview=box?.querySelector('.tv-color-preview');
 if(!preview)return;
 preview.style.background=box.querySelector('[data-tv-color="backgroundColor"]').value;
 preview.style.color=box.querySelector('[data-tv-color="textColor"]').value;
});
$('devices').addEventListener('click',e=>{
 if(!e.target.matches('[data-tv-reset-colors]'))return;
 const card=e.target.closest('.device');
 if(!card)return;
 card.querySelector('[data-tv-color="backgroundColor"]').value='#07111f';card.querySelector('[data-tv-color="backgroundColor"]').dataset.changed='reset';
 card.querySelector('[data-tv-color="textColor"]').value='#edf6ff';card.querySelector('[data-tv-color="textColor"]').dataset.changed='reset';
 card.querySelector('.tv-color-preview').style.background='#07111f';
 card.querySelector('.tv-color-preview').style.color='#edf6ff';
 message('Default colors selected. Click Save device to apply.');
});
$('pairForm').onsubmit=async e=>{
 e.preventDefault();
 try{
  const data=await api('/display/pair/approve',{method:'POST',body:{code:$('pairCode').value.replace(/\D/g,''),name:$('pairName').value}});
  $('pairCode').value='';message('Approved '+data.device.name+'. The TV will connect automatically.');await loadDevices();
 }catch(error){message('Pairing failed: '+error.message)}
};
async function loadSettings(){
 try{
  const doc=await api(targetPath());
  selectedUsesMaster=doc.source!=='device';
  initialized=doc.initialized;revision=doc.revision||0;
  config=doc.settings||{widgets:[...names],hidden:[],tileSizes:{},nflTeam:'SEA',mlbTeam:'SEA',sportsNFL:true,sportsMLB:true,sportsAutoSeason:true,sportsRotateInterval:'20',experienceBackground:false,experienceMorning:false,experienceMorningSeconds:'45',experienceGameDay:false,experienceReducedMotion:false,stockSymbols:'AAPL,NCLH',stockDisplayCount:'2',stockRotateInterval:'20',showStockCharts:true,photoAlbum:'',photoInterval:'20',zip:'Olympia',unit:'F',voyageName:'',voyageDate:'',voyageShip:'',voyagePort:''};
  if(!Array.isArray(config.widgets))config.widgets=[...names];
  config.widgets=config.widgets.map(n=>n==='NFL'?'Sports':n);
  config.widgets=[...new Set([...config.widgets.filter(x=>names.includes(x)),...names])];
  if(!Array.isArray(config.hidden))config.hidden=[];
  config.hidden=[...new Set(config.hidden.map(n=>n==='NFL'?'Sports':n))];
  if(!config.tileSizes||typeof config.tileSizes!=='object')config.tileSizes={};
  if(config.tileSizes.NFL&&!config.tileSizes.Sports)config.tileSizes.Sports=config.tileSizes.NFL;
  delete config.tileSizes.NFL;
  normalizeFiveBoxConfig(config);masterSelectedSlot=0;
  $('revision').textContent=initialized?
   (dashboardTarget==='all'?'Default Dashboard':selectedUsesMaster?'Following master':'Custom TV layout')+
   ' · last saved '+(doc.updatedAt?new Date(doc.updatedAt).toLocaleString():'Not yet')+
   (dashboardTarget==='all'?' · revision '+revision:''):
   'No shared dashboard has been published yet. Publish the master first.';
  updateTargetMessage();
  dirty=false;updateDirty();renderEditor();updateOverview();
 }catch(e){message('Could not load shared settings: '+e.message)}
}
function updateDirty(){$('pendingState').textContent=dirty?'Unsaved changes':'All changes saved';$('pendingState').style.color=dirty?'#ffd090':'var(--muted)'}
function markDirty(){dirty=true;updateDirty()}
function rowField(name,label,value,type='text'){
 return '<label>'+esc(label)+'</label><input data-field="'+esc(name)+'" type="'+type+'" value="'+esc(value??'')+'">';
}
function pickField(name,label,value,options){
 return '<label>'+esc(label)+'</label><select data-field="'+esc(name)+'">'+options.map(([v,title])=>'<option value="'+esc(v)+'" '+(String(value)===v?'selected':'')+'>'+esc(title)+'</option>').join('')+'</select>';
}
// Calendar Connect accounts belong to the signed-in user and their displays.
// Calendar administration is independent of the selected dashboard destination.
async function loadCalendarAdmin(force=false){
 if(calendarBusy)return;
 calendarBusy=true;calendarError='';
 try{
  const status=await api('/status');
  if(!status.authenticated)throw Error('Administrator session expired. Sign in again.');
  const results=await Promise.allSettled([
   api('/calendars'),api('/provider-config'),
   api('/events'+(force?'?refresh=1':''))
  ]);
  calendarState=status;
  if(results[0].status==='fulfilled')calendarLists=results[0].value||{};
  if(results[1].status==='fulfilled')calendarApps=results[1].value||{};
  if(results[2].status==='fulfilled')calendarEventsStatus=results[2].value||{};
  const failed=results.map((item,i)=>item.status==='rejected'?['Connected accounts','OAuth configuration','Event refresh'][i]:null).filter(Boolean);
  if(failed.length)calendarError=failed.join(', ')+' temporarily unavailable; existing connections remain saved.';
 }catch(error){calendarError=error.message}
 finally{calendarBusy=false;if(activeTab==='calendars')renderEditor()}
}
function calendarProviderHTML(provider,label,subtitle){
 const info=calendarLists[provider],connected=Boolean(info),isOAuth=provider!=='icloud';
 const app=calendarApps[provider]||{},available=Boolean(calendarState?.available?.[provider]);
 let html='<div class="calendar-provider" data-calendar-provider="'+provider+'">'+
 '<div class="row"><div><strong>'+esc(label)+'</strong><p class="subtle">'+esc(subtitle)+'</p></div>'+
 '<span class="pill '+(connected?'online':'')+'">'+(connected?'● Connected':'○ Not connected')+'</span></div>';
 if(connected){
  const selected=Array.isArray(info.selected)?info.selected:[];
  const calendars=Array.isArray(info.calendars)?info.calendars:[];
  html+='<p class="subtle">'+calendars.length+' calendar'+(calendars.length===1?'':'s')+' discovered · '+selected.length+' selected for the dashboard</p>';
  html+='<div class="calendar-choices">'+calendars.map(cal=>
   '<label><input type="checkbox" data-calendar-choice="'+provider+'" data-calendar-id="'+esc(cal.id)+'" '+(selected.includes(cal.id)?'checked':'')+'><span>'+esc(cal.name||cal.id)+'</span></label>').join('')+'</div>';
  if(!calendars.length)html+='<p class="subtle">No calendars were returned by this account.</p>';
  html+='<div class="actions"><button type="button" data-calendar-action="save" data-provider="'+provider+'">Save calendar selection</button>'+
   '<button type="button" class="danger" data-calendar-action="disconnect" data-provider="'+provider+'">Disconnect</button></div>';
 }else if(provider==='icloud'){
  html+='<p class="subtle">Use your Apple Account email and an <strong>app-specific password</strong> (not your regular Apple password). The credentials are stored encrypted on your server.</p>'+
   '<label>Apple Account email</label><input data-icloud-email type="email" autocomplete="username" placeholder="you@icloud.com">'+
   '<label>App-specific password</label><input data-icloud-password type="password" autocomplete="new-password" placeholder="xxxx-xxxx-xxxx-xxxx">'+
   '<div class="actions"><button type="button" data-calendar-action="connect" data-provider="icloud" class="primary">Connect iCloud</button></div>';
 }else if(isOAuth){
  html+='<div class="actions"><a class="buttonlike calendar-provider-link" href="'+(available?'/api/calendar/'+provider+'/start?returnTo=admin':'#')+'" '+(!available?'data-calendar-unconfigured="'+provider+'"':'')+'>'+
   (provider==='google'?'Connect Google Calendar':'Connect Microsoft Outlook')+'</a></div>';
  if(!available)html+='<p class="subtle">A system administrator must configure this provider before connection.</p>';
  if(account?.role==='system-admin')html+='<details class="calendar-details"><summary>Advanced setup · '+esc(label)+'</summary>'+
   '<p class="subtle">Only an administrator needs to provide the OAuth client credentials. Previously saved secrets are never displayed.</p>'+
   '<label>Application client ID</label><input data-calendar-client="'+provider+'" value="'+esc(app.id||'')+'" autocomplete="off">'+
   '<label>Application client secret</label><input data-calendar-secret="'+provider+'" type="password" autocomplete="new-password" placeholder="'+(app.hasSecret?'Saved — leave blank to keep':'Required for setup')+'">'+
   '<p class="subtle">Authorized callback: '+esc(location.origin)+'/api/calendar/'+provider+'/callback</p>'+
   '<button type="button" data-calendar-action="configure" data-provider="'+provider+'">Save app configuration</button></details>';
 }
 return html+'</div>';
}
function calendarAdminHTML(){
 let count=0;
 if(calendarEventsStatus?.events)count=calendarEventsStatus.events.length;
 const errors=Object.keys(calendarEventsStatus?.errors||{});
 let html='<h3>Calendar Connect</h3><p class="subtle">Manage Apple iCloud, Google Calendar and Outlook connections centrally. These accounts are shared read-only with authorized displays; choosing a TV above does not change account credentials.</p>';
 html+='<div class="actions"><button type="button" data-calendar-action="refresh">Refresh calendars & events</button></div>';
 html+='<div id="calendarStatusSummary"><span class="pill '+(calendarError?'':'online')+'">'+
 (calendarBusy?'Loading…':calendarError?'Unable to load calendar data':count+' upcoming event'+(count===1?'':'s')+' synced')+'</span>'+
 (calendarEventsStatus?.refreshedAt?'<span class="subtle"> Updated '+esc(new Date(calendarEventsStatus.refreshedAt).toLocaleString())+'</span>':'')+
 (errors.length?'<p class="subtle">Connection warning: '+esc(errors.join(', '))+'</p>':'')+'</div>';
 if(calendarError)html+='<p role="alert">'+esc(calendarError)+'</p>';
 if(!calendarState&&!calendarBusy)html+='<p class="subtle">Calendar data has not loaded yet. Select Refresh calendars & events.</p>';
 html+=calendarProviderHTML('icloud','Apple iCloud','CalDAV · iCloud Calendar')+
  calendarProviderHTML('google','Google Calendar','Google Workspace and personal Gmail')+
  calendarProviderHTML('microsoft','Microsoft Outlook','Outlook.com, Microsoft 365 and Hotmail');
 html+='<p class="subtle">Calendar selections are saved immediately on the server. Use Widgets & layout to show or hide the Calendar tile on any chosen dashboard.</p>';
 return html;
}
async function handleCalendarAdmin(button){
 const action=button.dataset.calendarAction,provider=button.dataset.provider;
 if(action==='refresh'){await loadCalendarAdmin(true);message(calendarError||'Calendar connections refreshed.');return}
 if(!['icloud','google','microsoft'].includes(provider))return;
 const section=button.closest('[data-calendar-provider]');if(!section)return;
 if(action==='save'){
  const selected=Array.from(section.querySelectorAll('input[data-calendar-choice]:checked')).map(input=>input.dataset.calendarId);
  await api('/calendars/'+provider+'/selection',{method:'POST',body:{selected}});
  message('Saved selected '+provider+' calendars for all authorized displays.');
 }else if(action==='disconnect'){
  if(!confirm('Disconnect '+provider+' from Digitaloxide Calendar Connect? This removes its stored credentials and calendars from all displays.'))return;
  await api('/disconnect/'+provider,{method:'POST',body:{}});
  message('Disconnected '+provider+'. Other calendar connections were not changed.');
 }else if(action==='connect'&&provider==='icloud'){
  const username=section.querySelector('[data-icloud-email]')?.value.trim()||'';
  const password=section.querySelector('[data-icloud-password]')?.value||'';
  if(!username||!password)throw Error('Enter your Apple Account email and app-specific password.');
  await api('/icloud/connect',{method:'POST',body:{username,password}});
  message('iCloud connected. Available calendars are now listed below.');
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
const profileExperienceFields=[['profileBackground','experienceBackground'],['profileReducedMotion','experienceReducedMotion'],['profileGameDay','experienceGameDay'],['profileClockLeft','clockInfoLeft'],['profileClockRight','clockInfoRight'],['profileMorning','experienceMorning'],['profileMorningSeconds','experienceMorningSeconds'],['profileReminderEnabled','eventReminderEnabled'],['profileReminderLead','eventReminderLead'],['profileReminderSeconds','eventReminderSeconds'],['profileReminderStyle','eventReminderStyle'],['profileReminderSound','eventReminderSound'],['profileReminderAllDay','eventReminderAllDay'],['profileReminderRepeat','eventReminderRepeat']];
const nflTeams=Object.entries({"ARI":"Arizona Cardinals","ATL":"Atlanta Falcons","BAL":"Baltimore Ravens","BUF":"Buffalo Bills","CAR":"Carolina Panthers","CHI":"Chicago Bears","CIN":"Cincinnati Bengals","CLE":"Cleveland Browns","DAL":"Dallas Cowboys","DEN":"Denver Broncos","DET":"Detroit Lions","GB":"Green Bay Packers","HOU":"Houston Texans","IND":"Indianapolis Colts","JAX":"Jacksonville Jaguars","KC":"Kansas City Chiefs","LV":"Las Vegas Raiders","LAC":"Los Angeles Chargers","LAR":"Los Angeles Rams","MIA":"Miami Dolphins","MIN":"Minnesota Vikings","NE":"New England Patriots","NO":"New Orleans Saints","NYG":"New York Giants","NYJ":"New York Jets","PHI":"Philadelphia Eagles","PIT":"Pittsburgh Steelers","SEA":"Seattle Seahawks","SF":"San Francisco 49ers","TB":"Tampa Bay Buccaneers","TEN":"Tennessee Titans","WAS":"Washington Commanders"});
const mlbTeams=Object.entries({"ARI":"Arizona Diamondbacks","ATL":"Atlanta Braves","BAL":"Baltimore Orioles","BOS":"Boston Red Sox","CHC":"Chicago Cubs","CHW":"Chicago White Sox","CIN":"Cincinnati Reds","CLE":"Cleveland Guardians","COL":"Colorado Rockies","DET":"Detroit Tigers","HOU":"Houston Astros","KC":"Kansas City Royals","LAA":"Los Angeles Angels","LAD":"Los Angeles Dodgers","MIA":"Miami Marlins","MIL":"Milwaukee Brewers","MIN":"Minnesota Twins","NYM":"New York Mets","NYY":"New York Yankees","ATH":"Athletics","PHI":"Philadelphia Phillies","PIT":"Pittsburgh Pirates","SD":"San Diego Padres","SF":"San Francisco Giants","SEA":"Seattle Mariners","STL":"St. Louis Cardinals","TB":"Tampa Bay Rays","TEX":"Texas Rangers","TOR":"Toronto Blue Jays","WSH":"Washington Nationals"});
function sportsSettingsHTML(settings){
 return '<p>Follow up to five teams per league.</p>'+[['nfl',nflTeams],['mlb',mlbTeams]].map(([league,teams])=>{const field='sports'+league.toUpperCase(),chosen=settings[league+'Teams']||[settings[league+'Team']||'SEA'];return '<label class="check"><input type="checkbox" data-sport-bool="'+field+'" '+(settings[field]!==false?'checked':'')+'> Show '+league.toUpperCase()+'</label><div class="team-list">'+teams.map(([code,name])=>'<label><input type="checkbox" data-team-list="'+league+'" value="'+code+'" '+(chosen.includes(code)?'checked':'')+'> '+esc(name)+'</label>').join('')+'</div>'}).join('')+
 '<label>Display mode</label><select data-sport-field="sportsDisplayMode">'+[['single','Single game · live priority'],['rotate','Rotate games'],['scoreboard','Multi-game scoreboard']].map(([v,l])=>'<option value="'+v+'" '+((settings.sportsDisplayMode||'rotate')===v?'selected':'')+'>'+l+'</option>').join('')+'</select><label>Rotation interval</label><select data-sport-field="sportsRotateInterval">'+['0','10','20','30','60'].map(v=>'<option value="'+v+'" '+(String(settings.sportsRotateInterval??20)===v?'selected':'')+'>'+(v==='0'?'Manual only':v+' seconds')+'</option>').join('')+'</select><label class="check"><input type="checkbox" data-sport-bool="sportsAutoSeason" '+(settings.sportsAutoSeason!==false?'checked':'')+'> Skip off-season leagues</label>';
}
function applySportsChange(e,settings,changed){const t=e.target;if(t.dataset.teamList){const league=t.dataset.teamList,chosen=[...t.closest('.team-list').querySelectorAll('input:checked')].map(el=>el.value);if(!chosen.length||chosen.length>5){t.checked=!t.checked;message('Select one to five teams per league.');return}settings[league+'Teams']=chosen;settings[league+'Team']=chosen[0]}else if(t.dataset.sportField)settings[t.dataset.sportField]=t.value;else if(t.dataset.sportBool)settings[t.dataset.sportBool]=t.checked;else return;changed()}
$('editor').addEventListener('change',e=>{if(config)applySportsChange(e,config,markDirty)});
$('profileSportsSettings').addEventListener('change',e=>{if(profileDraft)applySportsChange(e,profileDraft.settings,markProfileChanged)});
function renderEditor(){
 if(!config)return;
 $('editTabs').querySelectorAll('button').forEach(el=>el.classList.toggle('active',el.dataset.tab===activeTab));
 const p=$('editor');
 if(activeTab==='calendars'){
  p.innerHTML=calendarAdminHTML();
 }else if(activeTab==='experience'){
  p.innerHTML='<p>Smart Experience features are optional and can be configured for each destination. Your existing widget layout and photo rotation are preserved.</p>'+
  '<label class="check"><input type="checkbox" data-bool="experienceBackground" '+(config.experienceBackground?'checked':'')+'> Living backgrounds · time and weather-aware colors</label>'+
  '<label class="check"><input type="checkbox" data-bool="experienceMorning" '+(config.experienceMorning?'checked':'')+'> Good Morning briefing · once per day, between 5 and 11 AM</label>'+
  pickField('experienceMorningSeconds','Morning briefing duration',String(config.experienceMorningSeconds||'45'),[['30','30 seconds'],['45','45 seconds'],['60','1 minute']])+
  '<label class="check"><input type="checkbox" data-bool="experienceGameDay" '+(config.experienceGameDay?'checked':'')+'> Game Day takeover · expand live NFL/MLB scoreboard</label>'+
  '<label class="check"><input type="checkbox" data-bool="experienceReducedMotion" '+(config.experienceReducedMotion?'checked':'')+'> Reduce animations and motion</label>'+
  '<h3>Calendar reminders</h3>'+
  '<label class="check"><input type="checkbox" data-bool="eventReminderEnabled" '+(config.eventReminderEnabled?'checked':'')+'> Enable calendar reminders</label>'+
  pickField('eventReminderLead','Remind before an event',config.eventReminderLead||'30',reminderLeadOptions)+
  pickField('eventReminderSeconds','Display for',config.eventReminderSeconds||'15',reminderDurationOptions)+
  pickField('eventReminderStyle','Reminder appearance',config.eventReminderStyle||'full',reminderStyleOptions)+
  [['eventReminderSound','Play a chime (when browser permits)'],['eventReminderAllDay','Include all-day events at 8 AM'],['eventReminderRepeat','Repeat 5 minutes before timed events']].map(([k,label])=>'<label class="check"><input type="checkbox" data-bool="'+k+'" '+(config[k]?'checked':'')+'> '+label+'</label>').join('')+
  '<p class="subtle">Game Day requires your selected NFL or MLB team to have a live game. The briefing appears once per day on each screen and dismisses automatically. These effects can be disabled at any time.</p>';
 }else if(activeTab==='stocks'){
  p.innerHTML='<p>Shared stock watchlist and rotation settings.</p>'+rowField('stockSymbols','Stock ticker symbols (comma separated)',config.stockSymbols)+
  pickField('stockDisplayCount','Visible at once',String(config.stockDisplayCount||'2'),[['1','One'],['2','Two']])+
  pickField('stockRotateInterval','Rotate every',String(config.stockRotateInterval||'20'),[['10','10 seconds'],['20','20 seconds'],['30','30 seconds'],['60','1 minute']])+
  '<label class="check"><input type="checkbox" data-bool="showStockCharts" '+(config.showStockCharts!==false?'checked':'')+'> Show intraday mini-charts</label>'+'<h3>Bottom stock ticker</h3>'+pickField('stockTickerStyle','Ticker style',config.stockTickerStyle||'detailed',[['detailed','Detailed'],['compact','Compact']])+pickField('stockTickerMovement','Movement',config.stockTickerMovement||'scroll',[['scroll','Continuous scrolling'],['rotate','Timed rotation']])+pickField('stockTickerSpeed','Scroll speed',config.stockTickerSpeed||'medium',[['slow','Slow'],['medium','Medium'],['fast','Fast']])+[['stockTickerNames','Company names'],['stockTickerCharts','Mini charts'],['stockTickerOpen','Opening price'],['stockTickerRange','Daily high and low']].map(([k,label])=>'<label class="check"><input type="checkbox" data-bool="'+k+'" '+(config[k]!==false?'checked':'')+'> '+label+'</label>').join('');
 }else if(activeTab==='sports'){
  p.innerHTML=sportsSettingsHTML(config);
 }else if(activeTab==='weather'){
  p.innerHTML='<p>Look up a city or ZIP code, then select the location to update all connected TVs.</p>'+rowField('zip','City or ZIP code',config.zip||'')+
  '<div class="actions"><button type="button" id="adminGeoLookup">Find location</button></div><div id="adminGeoResults"></div>'+
  pickField('unit','Temperature',config.unit||'F',[['F','Fahrenheit'],['C','Celsius']])+
  pickField('weatherRotateInterval','Rotate 7-day / today forecast every',String(config.weatherRotateInterval??'20'),[['0','Off — 7-day only'],['10','10 seconds'],['20','20 seconds'],['30','30 seconds'],['60','1 minute']])+
  '<p class="subtle">Current weather location: '+esc(config.place?.name||'Not selected')+'</p>';
 }else if(activeTab==='photos'){
  p.innerHTML='<p>Use an iCloud Shared Album Public Website link for the rotating photo tile.</p>'+rowField('photoAlbum','Shared Album URL',config.photoAlbum||'')+
  pickField('photoInterval','Change photo every',String(config.photoInterval||'20'),[['10','10 seconds'],['20','20 seconds'],['30','30 seconds'],['60','1 minute']]);
 }else if(activeTab==='voyage'){
  p.innerHTML='<p>Manage the next voyage shown on the wall display.</p>'+rowField('voyageName','Voyage name',config.voyageName||'')+
  rowField('voyageDate','Sailing date',config.voyageDate||'','date')+rowField('voyageShip','Ship name',config.voyageShip||'')+rowField('voyagePort','Departure port',config.voyagePort||'');
 }
}
$('editTabs').onclick=e=>{
 const button=e.target.closest('[data-tab]');if(!button)return;activeTab=button.dataset.tab;renderEditor();
 if(activeTab==='calendars'&&!calendarState)loadCalendarAdmin();
};
$('editor').oninput=e=>{
 const t=e.target;
 if(t.dataset.field){config[t.dataset.field]=t.value;markDirty()}
};
$('editor').onchange=e=>{
 const t=e.target;
 if(t.dataset.field){config[t.dataset.field]=t.value;markDirty()}
 if(t.dataset.bool){config[t.dataset.bool]=t.checked;markDirty()}
 if(applySlotChange(t,config,$('masterTVSlots'))||applyBottomChange(t,config))markDirty();
};
async function searchWeatherLocations(){
 const q=String(config.zip||'').trim(),holder=$('adminGeoResults');
 if(!holder)return;
 if(q.length<2){holder.textContent='Enter a city or ZIP code.';return}
 holder.textContent='Searching…';
 try{
  let options;
  if(/^[0-9]{5}$/.test(q)){
   const r=await fetch('https://api.zippopotam.us/us/'+encodeURIComponent(q));
   if(!r.ok)throw Error('ZIP code not found');
   const data=await r.json();
   options=(data.places||[]).map(p=>({name:p['place name']+', '+p.state,latitude:Number(p.latitude),longitude:Number(p.longitude)}));
  }else{
   const r=await fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&name='+encodeURIComponent(q));
   if(!r.ok)throw Error('Location lookup failed');
   const data=await r.json();
   options=(data.results||[]).map(p=>({name:[p.name,p.admin1,p.country].filter(Boolean).join(', '),latitude:p.latitude,longitude:p.longitude}));
  }
  holder.replaceChildren();
  if(!options.length){holder.textContent='No matching locations.';return}
  for(const place of options){
   const button=document.createElement('button');
   button.type='button';button.textContent=place.name;button.style.margin='4px';
   button.onclick=()=>{
    config.place={name:place.name,lat:Number(place.latitude),lon:Number(place.longitude)};
    markDirty();holder.textContent='Selected '+place.name+'. Click Save changes to all screens.';
   };
   holder.append(button);
  }
 }catch(error){holder.textContent='Lookup unavailable: '+error.message}
}
$('editor').onclick=async e=>{
 const calendarButton=e.target.closest('[data-calendar-action]');
 if(calendarButton){
  calendarButton.disabled=true;
  try{await handleCalendarAdmin(calendarButton)}catch(error){calendarError=error.message;message('Calendar action failed: '+error.message)}
  finally{calendarButton.disabled=false}
  return;
 }
 const unavailable=e.target.closest('[data-calendar-unconfigured]');
 if(unavailable){e.preventDefault();message('A system administrator must configure this provider before signing in.');return}
 if(e.target.id==='adminGeoLookup'){searchWeatherLocations();return}
 const slotButton=e.target.closest('[data-select-slot]');
 if(slotButton&&$('masterTVSlots')){masterSelectedSlot=Number(slotButton.dataset.selectSlot);$('masterTVSlots').innerHTML=slotEditorHTML(activeProfileSlots(config),masterSelectedSlot);$('masterTVSlots').querySelector('[data-select-slot="'+masterSelectedSlot+'"]')?.focus()}

};
$('reloadSettings').onclick=async()=>{
 if(dirty&&!confirm('Discard your unsaved edits and reload the server layout?'))return;
 await loadSettings();message('Loaded the latest server configuration.');
};
$('saveSettings').onclick=async()=>{
 if(!config)return;
 if(dashboardTarget!=='all'&&!devices.some(d=>d.id===dashboardTarget)){
  message('That display was removed. Choose an available target.');return;
 }
 try{
  $('saveSettings').disabled=true;
  const data=await api(targetPath(),{method:'PUT',body:{revision,settings:config}});
  revision=data.revision;initialized=true;dirty=false;selectedUsesMaster=data.source!=='device';
  updateDirty();updateTargetMessage();
  $('revision').textContent=(dashboardTarget==='all'?'Default Dashboard':'Custom settings · '+targetName())+
   ' · saved '+new Date(data.updatedAt).toLocaleString();
  message(dashboardTarget==='all'?
   'Saved to the master. All TVs following the master will update automatically.':
   'Saved only to '+targetName()+'. Other TVs and the master dashboard remain unchanged.');
  await loadDevices();
 }catch(e){
  message(e.status===409?'Configuration changed elsewhere. Reload this destination before saving.':'Save failed: '+e.message);
 }finally{$('saveSettings').disabled=false}
};
$('resetTarget').onclick=async()=>{
 if(dashboardTarget==='all')return;
 const name=targetName();
 if(!confirm('Return '+name+' to the Default Dashboard? Its custom settings will be cleared.'))return;
 try{
  await api(targetPath(),{method:'DELETE'});
  message(name+' now follows the Default Dashboard again.');
  await loadDevices();await loadSettings();
 }catch(e){message('Unable to restore master settings: '+e.message)}
};


/* Dashboard Profile Studio — no new TV app required. Profiles share the
   existing dashboard config schema and are stored by the calendar service. */
const appearanceThemes={digitaloxide:['#07111f','#132c40','#38bdf8'],midnight:['#000000','#15151b','#b0bfff'],ocean:['#031b35','#075b69','#5eead4'],aurora:['#32234e','#143b45','#c4b5fd'],sunset:['#492635','#69412b','#fdba74'],forest:['#10291e','#34513a','#86efac']};
const validCardHex=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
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
 const order=Array.isArray(initial.widgets)?initial.widgets.map(x=>x==='NFL'?'Sports':x).filter(x=>names.includes(x)):[];
 initial.widgets=[...new Set([...order,...names])];
 initial.dashboardTitle=typeof initial.dashboardTitle==='string'&&initial.dashboardTitle.trim()?initial.dashboardTitle:'Digitaloxide';
 initial.dashboardSubtitle=typeof initial.dashboardSubtitle==='string'?initial.dashboardSubtitle:'Home Command Center';
 initial.dashboardSubtitleVisible=initial.dashboardSubtitleVisible!==false;
 initial.hidden=Array.isArray(initial.hidden)?initial.hidden.filter(x=>names.includes(x)):[];
 initial.tileSizes=initial.tileSizes&&typeof initial.tileSizes==='object'?initial.tileSizes:{};
 normalizeFiveBoxConfig(initial);
 initial.stockTickerStyle=initial.stockTickerStyle==='compact'?'compact':'detailed';
 initial.stockTickerMovement=initial.stockTickerMovement==='rotate'?'rotate':'scroll';
 initial.stockTickerSpeed=['slow','medium','fast'].includes(initial.stockTickerSpeed)?initial.stockTickerSpeed:'medium';
 for(const key of ['stockTickerCharts','stockTickerOpen','stockTickerRange','stockTickerNames'])initial[key]=initial[key]!==false;
 initial.weatherRotateInterval=String(initial.weatherRotateInterval??'20');
 for(const key of ['clockInfoLeft','clockInfoRight'])initial[key]=clockInfoOptions.some(([v])=>v===initial[key])?initial[key]:'none';
 for(const [key,choices,fallback] of [['eventReminderLead',reminderLeadOptions,'30'],['eventReminderSeconds',reminderDurationOptions,'15'],['eventReminderStyle',reminderStyleOptions,'full']])initial[key]=choices.some(([v])=>v===initial[key])?initial[key]:fallback;
 for(const key of ['eventReminderEnabled','eventReminderSound','eventReminderAllDay','eventReminderRepeat','experienceMorning'])initial[key]=initial[key]===true;
 initial.experienceMorningSeconds=['30','45','60'].includes(String(initial.experienceMorningSeconds))?String(initial.experienceMorningSeconds):'45';
 return initial;
}
function normalizeFiveBoxConfig(settings){
 settings.tvSlots=DashboardLayout.slots(settings);
 settings.tvBrowserSlots=splitLegacyWeather(DashboardLayout.browserSlots(settings),settings.weatherRotateInterval);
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
function activeProfileSlots(settings){return settings.tvBrowserSlots||splitLegacyWeather(DashboardLayout.slots(settings),settings.weatherRotateInterval)}
function storeProfileSlots(settings,slots){
 settings.tvBrowserSlots=slots;
 const previous=DashboardLayout.slots(settings);
 settings.tvSlots=slots.map((slot,i)=>{const widgets=[...new Set(slot.widgets.filter(w=>w!=='News').map(w=>weatherChoices.includes(w)?'Weather':w))];return {...slot,widgets:widgets.length||!slot.widgets.includes('News')?widgets:previous[i].widgets}});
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
 base.widgets=['Clock','Weather','Calendar','Photos',...names.filter(n=>!['Clock','Weather','Calendar','Photos'].includes(n))];
 base.hidden=base.widgets.filter(n=>!['Clock','Weather','Calendar','Photos'].includes(n));
 base.tileSizes={...base.tileSizes,Clock:'medium',Weather:'medium',Calendar:'large',Photos:'large'};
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
 const samples={
  'Clock':['◷','8:35 PM','Sunday · Dec 13'],
  'Weather':['☀','68°F','Rotating weather'],
  "Today's Weather":['☀','68°F','Current conditions'],
  '7-Day Forecast':['☁','Mon – Sun','Highs, lows and rain'],
  'Calendar':['▤','Upcoming','3 events today'],
  'Photos':['▧','Family Photos','Rotating album'],
  'Now Playing':['♫','Now Playing','Apple TV'],
  'Sports':['🏈','SEA 24 – NYG 10','Q3 · Live'],
  'News':['▤','Latest headlines','Selected news categories'],
  'Stocks':['↗','AAPL · NCLH','Market overview'],
  'MyVoyageBoard':['⚓','Next Voyage','Cruise countdown'],
  'Home Energy':['⚡','Home Energy','Solar & battery'],
  'Services':['▣','Services','Online status'],
  'Birthdays & Holidays':['🎂','Special Days','Upcoming events']
 };
 return samples[widget]||['◻',widget,''];
}
async function loadProfiles(render=true){
 try{
  const data=await api('/dashboard-profiles');
  dashboardProfiles=Array.isArray(data.profiles)?data.profiles:[];
  profilesLoaded=true;
  if(!$('devices').querySelector('dialog[open]'))renderDevices();
  if(activeProfileId&&activeProfileId!==defaultProfileId&&!deviceProfileId(activeProfileId)&&!dashboardProfiles.some(p=>p.id===activeProfileId)){
   activeProfileId='';profileDraft=emptyProfileDraft();profileChanged=false;
  }
  if(render)renderProfileStudio();
 }catch(error){message('Could not load dashboard profiles: '+error.message)}
}
function renderProfileStudio(){
 const select=$('profileSelect');if(!select)return;
 if(!profileDraft)profileDraft=emptyProfileDraft();
 select.innerHTML='<option value="">＋ New profile</option><option value="__default__">Default Dashboard</option>'+
  dashboardProfiles.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('')+
  '<optgroup label="Individual display overrides">'+devices.map(d=>'<option value="device:'+esc(d.id)+'">'+esc(d.name)+(d.customDashboard?' · Custom':d.profileId?' · Assigned profile':' · Default')+'</option>').join('')+'</optgroup>';
 select.value=activeProfileId;
 $('profileName').value=profileDraft.name||'';
 const scoped=activeProfileId===defaultProfileId||deviceProfileId(activeProfileId);
 $('profileName').disabled=scoped;$('profileDesc').disabled=scoped;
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
 $('profileOpacity').value=profileDraft.settings.cardOpacity??10;
 $('profileOpacityValue').textContent=$('profileOpacity').value+'%';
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
 setProfileSelect('profileBottomStripSeconds',profileDraft.settings.bottomStripSeconds||30);
 $('profileBottomStripHeight').value=String(profileDraft.settings.bottomStripHeight);
 $('profileTickerSymbols').value=profileDraft.settings.stockSymbols??'AAPL,MSFT,NVDA';
 $('profileTickerStyle').value=profileDraft.settings.stockTickerStyle;
 $('profileTickerMovement').value=profileDraft.settings.stockTickerMovement;
 $('profileTickerSpeed').value=profileDraft.settings.stockTickerSpeed;
 setProfileSelect('profileTickerRotation',profileDraft.settings.stockRotateInterval??'20');
 for(const [id,key] of [['profileTickerNames','stockTickerNames'],['profileTickerCharts','stockTickerCharts'],['profileTickerOpen','stockTickerOpen'],['profileTickerRange','stockTickerRange']])$(id).checked=profileDraft.settings[key]!==false;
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
 $('profileReminderControls').hidden=!profileDraft.settings.eventReminderEnabled;
 $('profileReminderRepeat').disabled=Number(profileDraft.settings.eventReminderLead)<=5;
 $('profileLayoutMode').value=profileDraft.settings.bottomStripEnabled?'five':'four';
 $('profileStripSection').hidden=!profileDraft.settings.bottomStripEnabled||profileSelectedSlot!==4;
 $('profileAppearanceSlot').options[4].disabled=!profileDraft.settings.bottomStripEnabled;
 updateTakeoverControls();
 $('profileTickerOptions').hidden=false;
 $('profileNewsShortcut').hidden=!DashboardLayout.bottomWidgets(profileDraft.settings).includes('news');
 updateNewsControls();
 $('profileTickerDetails').hidden=profileDraft.settings.stockTickerStyle==='compact';
 $('profileTickerRotationRow').hidden=profileDraft.settings.stockTickerMovement!=='rotate';
 $('profileTickerSpeed').disabled=profileDraft.settings.stockTickerMovement==='rotate';
}
function updateTakeoverControls(){
 const s=profileDraft.settings,mode=s.plexMode||'off';
 $('profileTakeoverRotationControls').hidden=s.takeoverPriority!=='rotate';
 $('profileSportsNotifyControls').hidden=s.sportsNotify!==true;
 $('profilePlexActiveControls').hidden=mode==='off';
 $('profilePlexSlotControls').hidden=mode!=='takeover';
 $('profilePlexArtworkSection').hidden=mode==='off';
 $('profilePlexInfoSection').hidden=mode==='off';
 $('profileCinemaControls').hidden=mode!=='full';
 $('profilePlexDimmingControls').hidden=s.plexBackdrop===false;
}
function updateProfileDirty(){
 const isSaved=Boolean(activeProfileId&&!profileChanged&&profileDraft?.revision>0);
 $('profileDirty').textContent=profileChanged?'Unsaved profile changes':isSaved?'Saved profile':'New profile · Not saved';
 $('profileDirty').style.color=profileChanged?'#ffd090':'var(--muted)';
 $('profileAssignmentSection').hidden=!isSaved||activeProfileId===defaultProfileId||deviceProfileId(activeProfileId);
 $('profileAssign').disabled=!isSaved||activeProfileId===defaultProfileId||deviceProfileId(activeProfileId);
 $('profileOpenLive').disabled=!profileDraft;
 $('profilePreviewFull').disabled=!profileDraft;
 $('profileSave').textContent=activeProfileId?'Save changes':'Save dashboard profile';
}
function markProfileChanged(){
 profileChanged=true;
 updateProfileLayoutControls();updateProfileDirty();renderProfilePreview();

}
const newsFields=[['profileNewsLocation','newsLocation',''],['profileNewsKeywords','newsKeywords',''],['profileNewsStyle','newsStyle','headline'],['profileNewsRotate','newsRotateSeconds',15],['profileNewsRefresh','newsRefreshMinutes',15],['profileNewsAge','newsMaxAgeHours',24],['profileNewsOrder','newsCategoryOrder','mixed'],['profileNewsSource','newsShowSource',true],['profileNewsTime','newsShowTime',true]];
function updateNewsControls(){
 const settings=profileDraft.settings,chosen=settings.newsCategories||['top'];
 $('profileNewsLocal').hidden=!chosen.includes('local');$('profileNewsCustom').hidden=!chosen.includes('custom');
 const zip=String(settings.zip||'').trim(),place=String(settings.place?.name||'').trim();
 const location=place&&/^\d{5}$/.test(zip)?place+' · ZIP '+zip:place||zip;
 $('profileNewsWeatherLocation').textContent=settings.newsLocation?.trim()?'Using your news-location override. Clear it to follow weather.':location?'Automatically following weather: '+location:'Set a city or ZIP for weather, or enter a news-location override.';
}
function renderNewsSettings(){
 const chosen=profileDraft.settings.newsCategories||['top'];
 $('profileNewsCategories').innerHTML=Object.entries(newsCategories).map(([key,label])=>'<label><input type="checkbox" data-news-category="'+key+'" '+(chosen.includes(key)?'checked':'')+'>'+esc(label)+'</label>').join('');
 for(const [id,key,def] of newsFields){const el=$(id);if(typeof def==='boolean')el.checked=profileDraft.settings[key]??def;else el.value=profileDraft.settings[key]??def;}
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
$('profileNewsLocalOnly').onclick=()=>{
 if(!profileDraft)return;
 profileDraft.settings.newsCategories=['local'];
 profileDraft.settings.newsLocation='';
 renderNewsSettings();markProfileChanged();
};
$('profileNewsShortcut').onclick=()=>{showProfileTab('widgets');$('profileNewsSettings').open=true;$('profileNewsSettings').querySelector('summary').focus()};
function bottomChoice(settings){const current=DashboardLayout.bottomWidgets(settings);return Object.keys(bottomChoices).find(k=>bottomChoices[k].length===current.length&&bottomChoices[k].every(v=>current.includes(v)))||'stocks'}
function bottomLabel(settings){return ({stocks:'Stocks',facts:'Random facts',both:'Stocks + facts',news:'News','stocks-news':'Stocks + news','facts-news':'Random facts + news',all:'Stocks + news + facts'})[bottomChoice(settings)]}
function setBottomChoice(settings,choice){const widgets=bottomChoices[choice];if(!widgets)return;settings.bottomStripWidgets=widgets.slice();const fallback=widgets.filter(w=>w!=='news');if(fallback.length)settings.bottomStripMode=fallback.length===2?'both':fallback[0];}
function slotEditorHTML(slots,index=0,settings=null){
 const slot=slots[index];
 const map='<div class="profile-slot-map">'+slots.map((item,i)=>
  '<button type="button" class="profile-slot-choice" data-select-slot="'+i+'" aria-pressed="'+(i===index)+'"><span>'+profilePositions[i]+'</span><strong>'+esc(item.widgets.join(' · ')||'Empty')+'</strong></button>'
 ).join('')+(settings?.bottomStripEnabled?'<button type="button" class="profile-slot-choice" data-select-slot="4" aria-pressed="'+(index===4)+'"><span>Full-width bottom card</span><strong>'+bottomLabel(settings)+'</strong></button>':'')+'</div>';
 if(index===4)return map;
 return map+'<div class="profile-slot-editor" data-profile-slot="'+index+'">'+
 '<h3>'+profilePositions[index]+'</h3>'+
 '<div class="profile-slot-picks">'+[names[0],...weatherChoices,...names.slice(2),'News'].map(n=>
 '<label><input type="checkbox" data-tv-widget="'+esc(n)+'" '+(slot.widgets.includes(n)?'checked':'')+'>'+esc(n)+'</label>').join('')+
 '</div>'+(slot.widgets.includes('News')?'<p class="subtle">News is browser-only until the native apps are updated. Configure categories under Widgets → News.</p>':'')+'<p class="profile-slot-order">'+esc(slot.widgets.length?slot.widgets.join(' → '):'No widgets selected')+'</p>'+
 '<label>Rotate every</label><select data-tv-rotate aria-label="Rotation interval for '+profilePositions[index]+'">'+rotationOptions(slot.seconds,true)+'</select></div>';
}
function renderTVSlots(){
 if(!profileDraft)return;
 if(!profileDraft.settings.bottomStripEnabled&&profileSelectedSlot===4)profileSelectedSlot=0;
 $('profileTVSlots').innerHTML=slotEditorHTML(activeProfileSlots(profileDraft.settings),profileSelectedSlot,profileDraft.settings);
 $('profileStripSection').hidden=profileSelectedSlot!==4||!profileDraft.settings.bottomStripEnabled;
}
function rotationOptions(current,allowFixed=false){
 const values=[...(allowFixed?[0]:[]),10,15,20,30,60,120,300];
 if(!values.includes(current))values.push(current);
 return values.sort((a,b)=>a-b).map(v=>'<option value="'+v+'" '+(current===v?'selected':'')+'>'+ (v===0?'Do not rotate':v<60?v+' seconds':v/60+' minute'+(v===60?'':'s'))+'</option>').join('');
}
function bottomEditorHTML(settings){
 return '<div class="profile-section"><h2>Full-width bottom box</h2><p class="subtle">Choose market prices, random facts, or alternate between them.</p><label class="check"><input type="checkbox" data-bottom-field="bottomStripEnabled" '+(settings.bottomStripEnabled!==false?'checked':'')+'> Show fifth card</label>'+
 '<label>Content</label><select data-bottom-field="bottomStripMode" aria-label="Bottom box content">'+
 [['stocks','Stocks'],['facts','Random facts'],['both','Alternate stocks and facts']].map(([v,label])=>'<option value="'+v+'" '+(settings.bottomStripMode===v?'selected':'')+'>'+label+'</option>').join('')+
 '</select><label>Rotate every</label><select data-bottom-field="bottomStripSeconds" aria-label="Bottom box rotation">'+rotationOptions(settings.bottomStripSeconds)+'</select>'+
 '<label>Height on landscape screens</label><select data-bottom-field="bottomStripHeight" aria-label="Bottom box height">'+
 [[10,'Compact'],[14,'Balanced'],[18,'Large']].map(([v,label])=>'<option value="'+v+'" '+(settings.bottomStripHeight===v?'selected':'')+'>'+label+'</option>').join('')+'</select></div>';
}
function applySlotChange(target,settings,holder){
 const node=target.closest('[data-profile-slot]');if(!node||!holder)return false;
 const slots=JSON.parse(JSON.stringify(activeProfileSlots(settings)));
 const index=Number(node.dataset.profileSlot),slot=slots[index],widget=target.dataset.tvWidget;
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
function applyBottomChange(target,settings){
 const field=target.dataset.bottomField;if(!field)return false;
 if(field==='bottomStripMode')setBottomChoice(settings,target.value);else settings[field]=field==='bottomStripEnabled'?target.checked:Number(target.value);return true;
}
function selectProfileSlot(index,focus=false){
 if(!profileDraft||!Number.isInteger(index)||index<0||index>4||index===4&&!profileDraft.settings.bottomStripEnabled)return;
 showProfileTab('layout');profileSelectedSlot=index;$('profileAppearanceSlot').value=String(index);renderCardAppearance();renderTVSlots();renderProfilePreview();
 if(focus)$('profileTVSlots').querySelector('[data-select-slot="'+index+'"]')?.focus();
}
$('profileTVSlots').onclick=e=>{
 const button=e.target.closest('[data-select-slot]');if(button)selectProfileSlot(Number(button.dataset.selectSlot),true);
};
$('profileTVSlots').onchange=e=>{
 if(profileDraft&&applySlotChange(e.target,profileDraft.settings,$('profileTVSlots')))markProfileChanged();
};
$('profileLayoutMode').onchange=e=>{if(!profileDraft)return;profileDraft.settings.bottomStripEnabled=e.target.value==='five';if(!profileDraft.settings.bottomStripEnabled&&$('profileAppearanceSlot').value==='4'){$('profileAppearanceSlot').value='0';renderCardAppearance()}renderTVSlots();markProfileChanged()};
function renderCardAppearance(){
 const index=$('profileAppearanceSlot').value||'0', values=profileDraft.settings.cardAppearance?.[index]||{};
 const colors={backgroundColor:'#ffffff',textColor:profileDraft.appearance.textColor,titleColor:profileDraft.appearance.textColor,accentColor:appearanceThemes[profileDraft.settings.appearanceTheme]?.[2]||'#38bdf8',borderColor:'#ffffff'};
 $('profileCardColors').innerHTML=Object.entries(colors).map(([key,fallback])=>'<div class="tv-color-row"><label>'+({backgroundColor:'Background',textColor:'Text',titleColor:'Title',accentColor:'Accent',borderColor:'Border'}[key])+' <input type="color" data-card-color="'+key+'" value="'+esc(validCardHex(values[key])?values[key]:fallback)+'"></label><label><input type="checkbox" data-card-inherit="'+key+'" '+(!values[key]?'checked':'')+'> Inherit</label></div>').join('')+'<label><input type="checkbox" id="cardInheritOpacity" '+(values.opacity==null?'checked':'')+'> Inherit dashboard opacity</label><input type="range" id="cardSlotOpacity" min="0" max="100" value="'+(values.opacity??profileDraft.settings.cardOpacity??10)+'"><output id="cardSlotOpacityValue">'+(values.opacity??profileDraft.settings.cardOpacity??10)+'%</output>';
 $('cardSlotOpacity').disabled=values.opacity==null;
}
function selectedCardAppearance(){const settings=profileDraft.settings;settings.cardAppearance??={};return settings.cardAppearance[$('profileAppearanceSlot').value]??={};}
$('profileAppearanceSlot').onchange=renderCardAppearance;
$('profileCardColors').oninput=e=>{const t=e.target,v=selectedCardAppearance();if(t.dataset.cardColor){v[t.dataset.cardColor]=t.value;const box=$('profileCardColors').querySelector('[data-card-inherit="'+t.dataset.cardColor+'"]');box.checked=false}else if(t.id==='cardSlotOpacity'){v.opacity=Number(t.value);$('cardSlotOpacityValue').textContent=t.value+'%'}else return;markProfileChanged()};
$('profileCardColors').onchange=e=>{const t=e.target,v=selectedCardAppearance();if(t.dataset.cardInherit){if(t.checked)delete v[t.dataset.cardInherit];else v[t.dataset.cardInherit]=$('profileCardColors').querySelector('[data-card-color="'+t.dataset.cardInherit+'"]').value}else if(t.id==='cardInheritOpacity'){if(t.checked)delete v.opacity;else v.opacity=Number($('cardSlotOpacity').value)}else return;renderCardAppearance();markProfileChanged()};
$('profileResetCard').onclick=()=>{if(profileDraft.settings.cardAppearance)delete profileDraft.settings.cardAppearance[$('profileAppearanceSlot').value];renderCardAppearance();markProfileChanged()};
$('profileTheme').onchange=e=>{
 if(e.target.value==='system'){
  if(activeProfileId!==defaultProfileId&&!deviceProfileId(activeProfileId))return;
  delete profileDraft.settings.appearanceTheme;delete profileDraft.settings.dashboardBackgroundColor;delete profileDraft.settings.dashboardTextColor;profileDraft.paletteEdited=false;profileDraft.followScheme=true;
  $('profileColorScheme').onchange({target:$('profileColorScheme')});return;
 }profileDraft.followScheme=false;profileDraft.paletteEdited=true;const theme=appearanceThemes[e.target.value];profileDraft.settings.appearanceTheme=e.target.value;if(theme){profileDraft.appearance.backgroundColor=theme[0];profileDraft.appearance.textColor='#edf6ff';$('profileBg').value=theme[0];$('profileText').value='#edf6ff'}renderCardAppearance();markProfileChanged()};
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
for(const [id,key] of [['profileTickerStyle','stockTickerStyle'],['profileTickerMovement','stockTickerMovement'],['profileTickerSpeed','stockTickerSpeed'],['profileTickerRotation','stockRotateInterval'],['profileTickerNames','stockTickerNames'],['profileTickerCharts','stockTickerCharts'],['profileTickerOpen','stockTickerOpen'],['profileTickerRange','stockTickerRange']]){
 $(id).onchange=e=>{if(!profileDraft)return;profileDraft.settings[key]=e.target.type==='checkbox'?e.target.checked:e.target.value;markProfileChanged()};
}
$('profileTickerSymbols').oninput=e=>{if(!profileDraft)return;profileDraft.settings.stockSymbols=e.target.value;markProfileChanged()};
for(const [id,key] of profileExperienceFields)$(id).onchange=e=>{if(!profileDraft)return;profileDraft.settings[key]=e.target.type==='checkbox'?e.target.checked:e.target.value;markProfileChanged()};
$('profileWeatherRotation').onchange=e=>{
 if(!profileDraft)return;
 profileDraft.settings.weatherRotateInterval=e.target.value;
 markProfileChanged();
};
function renderProfileScreen(screen,grid,interactive=false){
 const settings=profileDraft.settings;
 const brand=screen.querySelector('.profile-screen-header strong');
 if(brand){const title=settings.dashboardTitle?.trim()||'Digitaloxide';if(title.toLowerCase()==='digitaloxide')brand.innerHTML='DIGITAL<span>OXIDE</span>';else brand.textContent=title.toUpperCase()}
 let subtitle=screen.querySelector('.profile-preview-subtitle');
 if(brand&&!subtitle){subtitle=document.createElement('div');subtitle.className='profile-preview-subtitle';brand.after(subtitle)}
 if(subtitle){subtitle.textContent=settings.dashboardSubtitle??'Home Command Center';subtitle.hidden=settings.dashboardSubtitleVisible===false||!subtitle.textContent.trim()}
 const theme=appearanceThemes[settings.appearanceTheme];
 screen.style.background=theme&&profileDraft.appearance.backgroundColor.toLowerCase()===theme[0]?'linear-gradient(135deg,'+theme[0]+','+theme[1]+')':profileDraft.appearance.backgroundColor;
 screen.style.color=profileDraft.appearance.textColor;
 const now=new Date(),hour=now.getHours();
 screen.querySelector('.profile-preview-greeting').textContent='Good '+(hour<12?'morning':hour<18?'afternoon':'evening')+(settings.name?', '+settings.name:'');
 screen.querySelector('.profile-preview-date').textContent=now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
 const strip=settings.bottomStripEnabled!==false;
 grid.classList.toggle('has-bottom-strip',strip);
 const slots=activeProfileSlots(settings),selected=DashboardLayout.choose(settings,[0,0,0,0]);
 grid.innerHTML=slots.map((slot,i)=>{
   const widget=selected[i],sample=profileSample(widget||'Empty card');
   if(widget==='News')sample[2]=(settings.newsCategories||['top']).map(c=>newsCategories[c]).filter(Boolean).join(' · ');
   if(widget==='Clock')sample[1]=now.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit',hour12:String(settings.format||'12')!=='24'});
   const tag=interactive?'button':'div';
   const detail=slot.widgets.length>1?'Rotates: '+slot.widgets.join(' · '):widget?sample[2]:'Choose a widget';
   return '<'+tag+' class="profile-tv-slot'+(interactive&&i===profileSelectedSlot?' active-slot':'')+'"'+(interactive?' type="button" data-preview-slot="'+i+'" aria-label="Edit '+profilePositions[i]+'"':'')+'>'+
    '<span class="profile-card-label">'+esc(widget||profilePositions[i])+'</span><strong class="profile-card-value">'+esc(widget?sample[0]+' '+sample[1]:'Empty')+'</strong>'+
    '<span class="profile-card-detail">'+esc(detail)+'</span></'+tag+'>';
  }).join('')+(strip?'<'+(interactive?'button':'div')+' class="profile-sample-bottom'+(interactive&&profileSelectedSlot===4?' active-slot':'')+'"'+(interactive?' type="button" data-preview-slot="4" aria-label="Edit full-width bottom card"':'')+'><strong>'+esc(bottomLabel(settings))+'</strong><span>'+esc(DashboardLayout.bottomWidgets(settings).includes('news')?'News · '+(settings.newsCategories||['top']).map(c=>newsCategories[c]).filter(Boolean).join(', '):settings.bottomStripMode==='facts'?'A new fact every '+settings.bottomStripSeconds+'s':String(settings.stockSymbols??'AAPL,MSFT,NVDA').split(',').map(x=>x.trim().toUpperCase()).filter(Boolean).slice(0,8).join(' · ')||'No symbols')+'</span></'+(interactive?'button':'div')+'>':'');
 Array.from(grid.children).forEach((el,i)=>cardStyle(el,settings.cardAppearance?.[String(i)]||{},settings.cardOpacity??10,profileDraft.appearance.textColor,theme?.[2]||'#38bdf8'));
 grid.style.gridTemplateRows=strip?'repeat(2,minmax(0,1fr)) minmax(0,'+(2*settings.bottomStripHeight/(100-settings.bottomStripHeight))+'fr)':'repeat(2,minmax(0,1fr))';
}
function renderProfilePreview(){
 if(!profileDraft)return;
 $('profilePreviewStatus').textContent=profileDraft.settings.bottomStripEnabled?'5 cards':'4 cards';
 $('profilePreviewHint').textContent='Select a card to edit it. Open the live TV preview to see actual data.';
 renderProfileScreen($('profileScreen'),$('profileScreenGrid'),true);
}
function previewResolution(){
 const value=$('profilePreviewResolution').value;
 if(value!=='custom')return value.split('x').map(Number);
 const clamp=(n,min,max,fallback)=>Math.min(max,Math.max(min,Math.round(Number(n)||fallback)));
 return [clamp($('profilePreviewWidth').value,1024,7680,1920),clamp($('profilePreviewHeight').value,576,4320,1080)];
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
 draftPreviewSequence++;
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
async function refreshLiveDraftPreview(){
 if($('profileTVModal').hidden||!profileDraft)return;
 const current=++draftPreviewSequence,loading=$('profilePreviewLoading');
 loading.hidden=false;loading.textContent='Loading live dashboard…';
 $('profileModalStatus').textContent='Draft · Not applied';
 try{
  const url=await createDraftPreview();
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
 previewReturnFocus=document.activeElement;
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
 if(!holder)return;
 holder.innerHTML=devices.length?devices.map(d=>
  '<label><input type="checkbox" data-profile-device="'+esc(d.id)+'"> '+esc(d.name)+
  ' <span class="subtle">('+esc(d.profileId===activeProfileId&&activeProfileId?'Using this profile':d.profileName|| (d.customDashboard?'Custom dashboard':'Default Dashboard'))+')</span></label>'
 ).join(''):'<p class="subtle">No TVs paired yet. Pair a display first.</p>';
}
async function selectProfile(id){
 if(profileChanged&&!confirm('Discard unsaved profile changes?')){ $('profileSelect').value=activeProfileId;return }
 const seq=++profileSelectSequence;
 if(id===defaultProfileId||deviceProfileId(id)){
  try{
   const device=deviceProfileId(id)?devices.find(d=>d.id===id.slice(7)):null;
   if(deviceProfileId(id)&&!device)throw Error('Display no longer exists');
   const doc=await api('/dashboard-sync/settings'+(device?'?deviceId='+encodeURIComponent(device.id):''));if(seq!==profileSelectSequence)return;
   const settings=cloneProfileConfig(doc.settings||(device?{}:config)||{});
   const inherited=dashboardProfiles.find(p=>p.id===doc.profileId)?.appearance;
   activeProfileId=id;profileDraft={scopeSource:doc.source||'master',name:device?device.name:'Default Dashboard',description:device?'Individual display override · saving affects only this display':'Inherited by unassigned displays',revision:doc.revision||0,settings,appearance:{backgroundColor:inherited?.backgroundColor||settings.dashboardBackgroundColor||appearanceThemes[settings.appearanceTheme]?.[0]||(settings.theme==='light'?'#f4f7fb':'#07111f'),textColor:inherited?.textColor||settings.dashboardTextColor||(settings.theme==='light'?'#172435':'#edf6ff')}};
   profileChanged=false;profileSelectedSlot=0;closeTVFullscreen();renderProfileStudio();
  }catch(error){message('Cannot open dashboard destination: '+error.message);$('profileSelect').value=activeProfileId}
  return;
 }
 const profile=dashboardProfiles.find(p=>p.id===id);
 activeProfileId=profile?.id||'';
 profileDraft=profile?{
  name:profile.name,description:profile.description,settings:cloneProfileConfig(profile.settings),
  appearance:{...profile.appearance},revision:profile.revision
 }:emptyProfileDraft();
 profileChanged=false;profileSelectedSlot=0;
 closeTVFullscreen();
 renderProfileStudio();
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
$('profileResetBrand').onclick=()=>{Object.assign(profileDraft.settings,{dashboardTitle:'Digitaloxide',dashboardSubtitle:'Home Command Center',dashboardSubtitleVisible:true});renderProfileStudio();markProfileChanged()};
$('profileName').oninput=e=>{profileDraft.name=e.target.value;markProfileChanged()};
$('profileDesc').oninput=e=>{profileDraft.description=e.target.value;markProfileChanged()};
$('profileBg').oninput=e=>{profileDraft.followScheme=false;profileDraft.paletteEdited=true;profileDraft.appearance.backgroundColor=e.target.value;profileDraft.settings.appearanceTheme='custom';$('profileTheme').value='custom';markProfileChanged()};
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
 settings.widgets=[...chosen,...names.filter(x=>!chosen.includes(x))];
 settings.hidden=names.filter(x=>!chosen.includes(x));
 storeProfileSlots(settings,splitLegacyWeather(DashboardLayout.positions.map((_,id)=>({id,widgets:chosen[id]?[chosen[id]]:[],seconds:0})),settings.weatherRotateInterval));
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
   if(!dirty&&dashboardTarget===(device?.id||'all'))await loadSettings();
   if(device)await loadDevices();
   message(device?'Saved custom settings for '+device.name+'. Other displays are unchanged.':'Saved Default Dashboard. Existing assigned profiles and custom displays are unchanged.');return;
  }
  const route=activeProfileId?'/dashboard-profiles/' +encodeURIComponent(activeProfileId):'/dashboard-profiles';
  const data=await api(route,{method:activeProfileId?'PUT':'POST',body:payload});
  activeProfileId=data.profile.id;profileDraft.revision=data.profile.revision;profileChanged=false;
  await loadProfiles();
  message('Saved '+data.profile.name+'. You can now assign it to a connected display below.');
 }catch(error){message('Unable to save profile: '+error.message)}
 finally{button.disabled=false}
};
$('profileDelete').onclick=async()=>{
 const profile=dashboardProfiles.find(p=>p.id===activeProfileId);
 if(!profile)return;
 if(!confirm('Delete the '+profile.name+' profile? This is allowed only after removing its TV assignments.'))return;
 try{
  await api('/dashboard-profiles/'+encodeURIComponent(profile.id),{method:'DELETE'});
  activeProfileId='';profileDraft=emptyProfileDraft();profileChanged=false;
  await loadProfiles();message('Deleted profile '+profile.name+'.');
 }catch(error){message('Cannot delete profile: '+error.message)}
};
$('profileAssign').onclick=async()=>{
 if(!activeProfileId||activeProfileId===defaultProfileId||deviceProfileId(activeProfileId)||profileChanged)return message('Save this profile before assigning it.');
 const ids=[...document.querySelectorAll('#profileDeviceChoices input[data-profile-device]:checked')].map(e=>e.dataset.profileDevice);
 if(!ids.length)return message('Choose at least one TV to assign this profile to.');
 const profile=dashboardProfiles.find(p=>p.id===activeProfileId);
 if(!confirm('Apply '+(profile?.name||'this profile')+' to '+ids.length+' display(s)? Existing custom layouts and color overrides on those displays will be replaced.'))return;
 try{
  await api('/dashboard-profiles/'+encodeURIComponent(activeProfileId)+'/assign',{method:'POST',body:{deviceIds:ids}});
  await Promise.all([loadDevices(),loadProfiles(false)]);
  renderProfileDevices();message('Profile assigned to '+ids.length+' TV(s). Their dashboards will update automatically.');
 }catch(error){message('Profile assignment failed: '+error.message)}
};
$('profileOpenDisplays').onclick=()=>navigate('displays');

function showProfileTab(tab){
 profileTab=tab;
 document.querySelectorAll('[data-profile-panel]').forEach(el=>el.hidden=el.dataset.profilePanel!==tab);
 document.querySelectorAll('[data-profile-tab]').forEach(el=>{el.classList.toggle('active',el.dataset.profileTab===tab);el.setAttribute('aria-pressed',String(el.dataset.profileTab===tab))});
}
$('profileTabs').onclick=e=>{const b=e.target.closest('[data-profile-tab]');if(b)showProfileTab(b.dataset.profileTab)};
$('profileManageDisplays').onclick=()=>navigate('displays');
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
  $('plexSessions').innerHTML=(data.sessions||[]).map(p=>'<p>'+esc(p.title)+' · '+esc(p.status)+' · '+esc(p.player)+' · '+esc(p.account)+' · Poster: '+(p.posterAvailable?'available':'waiting for artwork')+' · Backdrop: '+(p.backdropAvailable?'available':'waiting for artwork')+'</p>').join('')||'<p class="subtle">No recent playback.</p>';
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
$('plexRefresh').onclick=loadPlexAdmin;$('plexOpenProfiles').onclick=()=>navigate('profiles');
const sectionInfo={
 experience:['Smart Experience','Configure ambient backgrounds, Game Day, and daily briefings.'],
 sports:['Live Sports','NFL, MLB, automatic seasons and rotation settings.'],
 weather:['Weather','Change forecast location, temperature units, and rotation.'],
 photos:['Photos','Manage the rotating iCloud Shared Album.'],
 stocks:['Stocks','Choose tickers, charts and rotation timing.'],
 calendars:['Calendar Connect','Connect and manage iCloud, Google and Outlook calendars.'],
 voyage:['MyVoyageBoard','Customize the next voyage card shown on your TVs.']
};
function updateOverview(){
 const statDevices=$('statDevices'),statOnline=$('statOnline'),statMode=$('statMode');
 if(statDevices)statDevices.textContent=String(devices.length);
 if(statOnline)statOnline.textContent=String(devices.filter(d=>d.online).length);
 if(statMode)statMode.textContent=initialized?'Active':'Not set';
 const ctx=$('settingsContext');
 if(ctx)ctx.textContent=dashboardTarget==='all'?'Default Dashboard':targetName();
}
function navigate(page,setting=null,writeHash=true){
 if(page==='settings'&&setting==='general'){navigate('profiles',null,writeHash);selectProfile(dashboardTarget==='all'?defaultProfileId:'device:'+dashboardTarget);showProfileTab('appearance');return}
 if(page==='settings'&&setting==='experience'){navigate('profiles',null,writeHash);selectProfile(defaultProfileId);showProfileTab('experience');return}
 if(page==='settings'&&setting==='widgets'){navigate('profiles',null,writeHash);selectProfile(defaultProfileId);return}
 if(!['overview','displays','pair','settings','profiles','account','users','plex'].includes(page)||page==='users'&&account?.role!=='system-admin')page='overview';
 if(page==='users')loadUsers();
 if(page==='plex')loadPlexAdmin();
 else {$('plexSecret').value='';$('plexSecretBox').hidden=true;$('plexServerToken').value='';$('plexTMDBToken').value='';}
 if(page==='settings'){
  if(!sectionInfo[setting])setting=sectionInfo[activeTab]?activeTab:'weather';
  activeTab=setting;
  const [title,description]=sectionInfo[setting];
  $('settingsPageTitle').textContent=title;
  $('settingsPageDescription').textContent=description;
  $('editorTitle').textContent=title+' settings';
  if(config)renderEditor();
  if(setting==='calendars'&&!calendarState)loadCalendarAdmin();
 }
 if(page!=='profiles')closeTVFullscreen();
 activePage=page;
 if(page==='profiles'){if(!profilesLoaded)loadProfiles();else renderProfileStudio();}
 for(const section of document.querySelectorAll('.workspace'))section.hidden=section.id!=='page-'+page;
 for(const button of $('adminSidebar').querySelectorAll('[data-page]')){
  const selected=button.dataset.page===page&&(page!=='settings'||button.dataset.setting===activeTab);
  button.classList.toggle('active',selected);
  if(selected)button.setAttribute('aria-current','page');
  else button.removeAttribute('aria-current');
 }
 $('adminSidebar').classList.remove('mobile-open');
 $('mobileNavToggle').setAttribute('aria-expanded','false');
 updateOverview();
 if(writeHash){
  const wanted='#'+(page==='settings'?'settings/'+activeTab:page);
  if(location.hash!==wanted)history.pushState(null,'',wanted);
 }
}
$('adminSidebar').addEventListener('click',event=>{
 const button=event.target.closest('[data-page]');if(!button)return;
 navigate(button.dataset.page,button.dataset.setting||null);
});
$('page-overview').addEventListener('click',event=>{
 const button=event.target.closest('[data-quick-page]');if(!button)return;
 navigate(button.dataset.quickPage,button.dataset.quickSetting||null);
});
$('mobileNavToggle').onclick=()=>{
 const open=$('adminSidebar').classList.toggle('mobile-open');
 $('mobileNavToggle').setAttribute('aria-expanded',String(open));
};
function routeFromHash(){
 const section=location.hash.replace(/^#\/?/,'');
 if(section.startsWith('settings/'))navigate('settings',section.slice(9),false);
 else navigate(section,null,false);
}
window.addEventListener('popstate',routeFromHash);
window.addEventListener('hashchange',routeFromHash);
boot();
setInterval(()=>{
 if($('appView').hidden)return;
 // Do not overwrite an open device form during editing.
 if(activePage==='displays'&&[...$('devices').querySelectorAll('dialog.device-dialog')].some(el=>el.open))return;
 if(!$('devices').contains(document.activeElement))loadDevices();
},15000);
