/* Display civil time is separate from the operating system clock and UI timers. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.DashboardTime=factory();
}(typeof self!=='undefined'?self:this,function(){
 'use strict';
 function validZone(value){
  if(typeof value!=='string'||value.length>100||value==='inherit'||value==='local')return null;
  try{new Intl.DateTimeFormat('en-US',{timeZone:value});return value;}catch(e){return null;}
 }
 // Home OS launch preferences are presentation-only and never written to a profile.
 function devicePreferences(search,preview){
  var none={enabled:false,zone:null,clockFormat:null};
  if(preview)return none;
  try{
   var params=new URLSearchParams(search);
   if(params.get('dxos')!=='1')return none;
   var clock=params.get('dxos_clock');
   return {enabled:true,zone:validZone(params.get('dxos_tz')),clockFormat:clock==='12'||clock==='24'?clock:null};
  }catch(e){return none;}
 }
 function create(options){
  options=options||{};
  var wall=options.wall||function(){return Date.now();};
  var mono=options.monotonic||function(){return typeof performance!=='undefined'&&typeof performance.now==='function'?performance.now():Date.now();};
  var anchor=null,zone='local',formatters={};
  function setZone(value){
   var next='local';
   if(typeof value==='string'&&value!=='local'&&value!=='inherit'){
    try{new Intl.DateTimeFormat('en-US',{timeZone:value});next=value;}catch(e){}
   }
   var changed=zone!==next;if(changed){zone=next;formatters={};}return changed;
  }
  function sync(epoch,start){
   var end=mono(),elapsed=end-start;
   if(typeof epoch!=='number'||!isFinite(epoch)||epoch<=0||epoch>8640000000000000||!isFinite(elapsed)||elapsed<0||elapsed>10000)return false;
   anchor={epoch:epoch+elapsed/2,mono:end};return true;
  }
  function now(){var elapsed=anchor?mono()-anchor.mono:-1;return elapsed>=0?anchor.epoch+elapsed:wall();}
  function formatter(locale,opts,explicit){
   var z=explicit||zone,key=String(locale||'')+JSON.stringify(opts)+z;
   if(formatters[key])return formatters[key];
   var copy={};Object.keys(opts).forEach(function(k){copy[k]=opts[k];});
   if(z!=='local')copy.timeZone=z;
   try{return formatters[key]=new Intl.DateTimeFormat(locale,copy);}catch(e){delete copy.timeZone;return new Intl.DateTimeFormat(locale,copy);}
  }
  function format(value,opts,locale,explicit){var d=value instanceof Date?value:new Date(value);return isFinite(+d)?formatter(locale,opts,explicit).format(d):'—';}
  function parts(value,explicit){
   var d=value instanceof Date?value:new Date(value),z=explicit||zone;
   var fallback={year:d.getFullYear(),month:d.getMonth()+1,day:d.getDate(),hour:d.getHours(),minute:d.getMinutes(),second:d.getSeconds()};
   if(z==='local'||!isFinite(+d))return fallback;
   try{
    var f=formatter('en-US',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false},z);
    var out={};
    if(typeof f.formatToParts==='function')f.formatToParts(d).forEach(function(p){if(p.type!=='literal')out[p.type]=Number(p.value);});
    else{var a=f.format(d).match(/\d+/g);if(a&&a.length===6)out={month:+a[0],day:+a[1],year:+a[2],hour:+a[3],minute:+a[4],second:+a[5]};}
    if(!isFinite(out.year)||!isFinite(out.hour))return fallback;
    if(out.hour===24)out.hour=0;
    return out;
   }catch(e){return fallback;}
  }
  function pad(n){return n<10?'0'+n:String(n);}
  function dayKey(value){var p=parts(value);return p.year+'-'+pad(p.month)+'-'+pad(p.day);}
  function shiftDay(key,days){var d=new Date(key+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
  // A date-only value is civil time, not an instant. Convert using the target
  // zone only when a true instant is required (e.g. a local 8 AM reminder).
  function civilEpoch(key,hour,minute){
   var a=key.split('-').map(Number),h=hour||0,m=minute||0;
   if(zone==='local')return new Date(a[0],a[1]-1,a[2],h,m).getTime();
   var desired=Date.UTC(a[0],a[1]-1,a[2],h,m),guess=desired;
   for(var i=0;i<4;i++){var p=parts(guess);var delta=desired-Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second);if(!delta)break;guess+=delta;}
   return guess;
  }
  // Open-Meteo supplies local wall-clock strings without UTC offsets; keep
  // forecast location civil times rather than interpreting them in the Pi zone.
  function weatherTime(value,opts){return value?format(String(value).replace(/Z$/,'')+'Z',opts,undefined,'UTC'):'—';}
  return {setZone:setZone,getZone:function(){return zone;},sync:sync,mono:mono,now:now,parts:parts,dayKey:dayKey,shiftDay:shiftDay,civilEpoch:civilEpoch,format:format,weatherTime:weatherTime};
 }
 return {create:create,validZone:validZone,devicePreferences:devicePreferences};
}));
