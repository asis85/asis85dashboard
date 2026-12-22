/* Samsung-compatible display heartbeat. Independent of the dashboard application. */
(function(){
 'use strict';
 // A profile preview is not a physical display and must not send heartbeats.
 if(/[?&]preview(?:Draft|Profile)=/.test(window.location.search))return;
 var errorText='', lastErrorAt=0, busy=false;
 // Home OS only: restore the original credential before app.js chooses its
 // cached dashboard and decides whether to generate a new pairing code.
 var homeOS=/(?:^|[?&])dxos=1(?:&|$)/.test(window.location.search);
 var extension='ojgghoeeeghdelepigfjcmlogkgmhole', backedUp='', nativeQueue=homeOS&&typeof Promise!=='undefined'?Promise.resolve():null;
 function native(message){
  return new Promise(function(resolve){
   if(!homeOS||!window.chrome||!window.chrome.runtime||!window.chrome.runtime.sendMessage){resolve(null);return;}
   var finished=false,timer=setTimeout(function(){finish(null);},2500);
   function finish(result){if(finished)return;finished=true;clearTimeout(timer);resolve(result);}
   try{window.chrome.runtime.sendMessage(extension,message,function(result){
    finish(window.chrome.runtime.lastError||!result||result.ok!==true?null:result);
   });}catch(e){finish(null);}
  });
 }
 function queued(message){var next=nativeQueue.then(function(){return native(message);});nativeQueue=next;return next;}
 // A successful HTTP heartbeat only proves server access, not persistence.
 // Distinguish a missing native response from a confirmed empty credential.
 function readNative(attempts){
  return queued({op:'pairing-read'}).then(function(result){
   if(result&&(result.token===null||/^[a-f0-9]{64}$/.test(result.token||'')))return result;
   if(attempts<=1)return null;
   return new Promise(function(resolve){setTimeout(resolve,300);}).then(function(){return readNative(attempts-1);});
  });
 }
 function backupNotice(verified){
  var notice=document.getElementById&&document.getElementById('pairingBackupNotice');
  if(notice)notice.hidden=verified;
 }
 if(nativeQueue)window.digitaloxidePairing={
  restore:function(){
   if(token())return Promise.resolve();
   return readNative(3).then(function(result){
    if(result&&/^[a-f0-9]{64}$/.test(result.token||'')&&!token()){
     window.localStorage.setItem('dx-device-token',result.token);
     window.localStorage.removeItem('dx-display-key');
     window.localStorage.setItem('dx-native-pairing','1');
     backedUp=result.token;
     backupNotice(true);
    }
   }).catch(function(){});
  },
  save:function(key){
   if(!/^[a-f0-9]{64}$/.test(key))return Promise.resolve(false);
   if(key===backedUp)return Promise.resolve(true);
   // The acknowledgement alone is not enough. Read the credential back
   // from a separate native-host invocation before marking it durable.
   return queued({op:'pairing-save',token:key}).then(function(){
    return readNative(2);
   }).then(function(result){
    var verified=!!result&&result.token===key;
    if(verified){backedUp=key;window.localStorage.setItem('dx-native-pairing','1');}
    if(token()===key)backupNotice(verified);
    return verified;
   }).catch(function(){if(token()===key)backupNotice(false);return false;});
  },
  clear:function(key){
   if(!key)return Promise.resolve(true);
   return queued({op:'pairing-clear',token:key}).then(function(result){
    // Old OS images have no native backup; do not change ordinary browser
    // disconnect behavior. If we know a backup exists, require its removal.
    if(!result&&window.localStorage.getItem('dx-native-pairing'))return false;
    backedUp='';window.localStorage.removeItem('dx-native-pairing');backupNotice(true);return true;
   }).catch(function(){return false;});
  }
 };

 function token(){try{return window.localStorage.getItem('dx-device-token')||'';}catch(e){return '';}}
 function capture(message){
  if(!message)return;
  errorText=String(message).slice(0,180);
  lastErrorAt=Date.now();
 }
 window.addEventListener('error',function(event){
  var source=String(event.filename||'');
  if(source.indexOf('app.js')!==-1||(!source&&event.message))capture(event.message||'Dashboard startup error');
 });
 window.addEventListener('unhandledrejection',function(event){
  var reason=event.reason;
  if(reason&&reason.message)capture(reason.message);
 });
 function heartbeat(){
  if(busy)return;
  var key=token();
  if(!/^[a-f0-9]{64}$/i.test(key))return;
  busy=true;
  var xhr=new XMLHttpRequest();
  xhr.open('POST','/api/calendar/display/heartbeat',true);
  xhr.setRequestHeader('Content-Type','application/json');
  xhr.setRequestHeader('X-Digitaloxide-Device-Token',key);
  xhr.timeout=12000;
  var completed=false;
  function done(){
   if(completed)return;completed=true;busy=false;
   if(xhr.status===200){
    window.digitaloxideDisplayConnection='online';
   }else if(xhr.status===401){
    window.digitaloxideDisplayConnection='unauthorized';
   }else{
    window.digitaloxideDisplayConnection='failed:'+xhr.status;
   }
  }
  xhr.onreadystatechange=function(){if(xhr.readyState===4)done();};
  xhr.onerror=done;xhr.ontimeout=done;
  try{xhr.send(JSON.stringify({
   width:window.screen&&screen.width||0,
   height:window.screen&&screen.height||0,
   client:/(?:^|[?&])dxos=1(?:&|$)/.test(window.location.search)?'home-os':'wall-display-bridge',
   dashboardError:Date.now()-lastErrorAt<30*60*1000?errorText:''
  }));}catch(e){done()}
 }
 window.digitaloxideHeartbeat=heartbeat;
 window.digitaloxideClearStartupError=function(){errorText='';lastErrorAt=0;heartbeat();};
 heartbeat();
 window.setInterval(heartbeat,15000);
 if(document.addEventListener)document.addEventListener('visibilitychange',function(){if(!document.hidden)heartbeat();});
})();