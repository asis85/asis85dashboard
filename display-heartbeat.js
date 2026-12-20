/* Samsung-compatible display heartbeat. Independent of the dashboard application. */
(function(){
 'use strict';
 // A profile preview is not a physical display and must not send heartbeats.
 if(/[?&]preview(?:Draft|Profile)=/.test(window.location.search))return;
 var errorText='', lastErrorAt=0, busy=false;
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