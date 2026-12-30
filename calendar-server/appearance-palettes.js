/* Shared palette rules. ES5-compatible for legacy TV browsers. */
(function(root){
 'use strict';
 var presets={
  digitaloxide:['Digitaloxide','#07111f','#132c40','#38bdf8'],
  midnight:['Midnight','#000000','#15151b','#b0bfff'],
  ocean:['Ocean','#031b35','#075b69','#5eead4'],
  aurora:['Aurora','#32234e','#143b45','#c4b5fd'],
  sunset:['Sunset','#492635','#69412b','#fdba74'],
  forest:['Forest','#10291e','#34513a','#86efac'],
  arctic:['Arctic','#101e30','#243c52','#bae6fd'],
  graphite:['Graphite','#15171b','#2d3239','#c4c9d0'],
  copper:['Copper','#281b16','#493025','#e8a36b'],
  emerald:['Emerald','#072b26','#12463a','#34d399'],
  'royal-purple':['Royal Purple','#201332','#382451','#c084fc'],
  crimson:['Crimson','#280e19','#481c2b','#fb7185'],
  pacific:['Pacific','#102731','#214654','#7dd3c7'],
  champagne:['Champagne','#302b23','#51473b','#f4dfb4'],
  starlight:['Starlight','#10132d','#222849','#a5b4fc'],
  'night-vision':['Night Vision','#080000','#200707','#ef6464','#f8b1a7']
 };
 function has(id){return typeof id==='string'&&Object.prototype.hasOwnProperty.call(presets,id)}
 function color(v){return typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)}
 function opacity(v){return typeof v==='number'&&isFinite(v)&&Math.floor(v)===v&&v>=0&&v<=100}
 function preset(id,amount){var p=presets[id];return {palette:id,backgroundColor:p[1],surfaceEnd:p[2],accentColor:p[3],textColor:p[4]||'#edf6ff',cardOpacity:opacity(amount)?amount:10}}
 function profile(s,overrides,light){
  s=s||{};overrides=overrides||{};
  var p=has(s.appearanceTheme)?preset(s.appearanceTheme,s.cardOpacity):{palette:s.appearanceTheme==='custom'?'custom':'system',backgroundColor:light?'#f4f7fb':'#07111f',surfaceEnd:null,textColor:light?'#172435':'#edf6ff',accentColor:light?'#0878bd':'#38bdf8',cardOpacity:opacity(s.cardOpacity)?s.cardOpacity:10};
  var bg=overrides.backgroundColor||s.dashboardBackgroundColor,fg=overrides.textColor||s.dashboardTextColor;
  if(color(bg)){if(bg.toLowerCase()!==p.backgroundColor.toLowerCase())p.surfaceEnd=null;p.backgroundColor=bg}
  if(color(fg))p.textColor=fg;
  if(color(s.dashboardAccentColor))p.accentColor=s.dashboardAccentColor;
  return p
 }
 function defaults(p,legacy){
  p=p||preset('digitaloxide');legacy=legacy||{};
  return {source:color(legacy.backgroundColor)||color(legacy.textColor)?'custom':'profile',palette:has(p.palette)?p.palette:'digitaloxide',backgroundColor:color(legacy.backgroundColor)?legacy.backgroundColor:p.backgroundColor,textColor:color(legacy.textColor)?legacy.textColor:p.textColor,accentColor:p.accentColor,cardOpacity:p.cardOpacity,schedule:{enabled:false,dayStart:'06:00',nightStart:'20:00',dayPalette:'base',nightPalette:'midnight'}}
 }
 function time(v){return typeof v==='string'&&/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v)}
 function minute(v){return Number(v.slice(0,2))*60+Number(v.slice(3))}
 function phase(schedule,m){
  if(!schedule||!schedule.enabled||!time(schedule.dayStart)||!time(schedule.nightStart)||schedule.dayStart===schedule.nightStart)return null;
  var d=minute(schedule.dayStart),n=minute(schedule.nightStart);
  return (d<n?m>=d&&m<n:m>=d||m<n)?'day':'night'
 }
 function validate(v){
  if(!v||typeof v!=='object'||['profile','palette','custom'].indexOf(v.source)<0||!has(v.palette)||!color(v.backgroundColor)||!color(v.textColor)||!color(v.accentColor)||!opacity(v.cardOpacity))throw Error('Invalid display appearance');
  var t=v.schedule;
  function choice(x){return x==='base'||x==='profile'||has(x)}
  if(!t||typeof t.enabled!=='boolean'||!time(t.dayStart)||!time(t.nightStart)||t.dayStart===t.nightStart||!choice(t.dayPalette)||!choice(t.nightPalette))throw Error('Choose different day and night start times and valid palettes');
  return {source:v.source,palette:v.palette,backgroundColor:v.backgroundColor,textColor:v.textColor,accentColor:v.accentColor,cardOpacity:v.cardOpacity,schedule:{enabled:t.enabled,dayStart:t.dayStart,nightStart:t.nightStart,dayPalette:t.dayPalette,nightPalette:t.nightPalette}}
 }
 function resolve(p,v,m){
  if(!v)return p;
  var b=v.source==='palette'&&has(v.palette)?preset(v.palette,p.cardOpacity):v.source==='custom'?{palette:'custom',backgroundColor:v.backgroundColor,textColor:v.textColor,accentColor:v.accentColor,surfaceEnd:null,cardOpacity:v.cardOpacity}:p;
  var mode=phase(v.schedule,m),selection=mode&&v.schedule[mode+'Palette'];
  return selection==='profile'?p:has(selection)?preset(selection,b.cardOpacity):b
 }
 function surface(p){return p.surfaceEnd?'linear-gradient(135deg,'+p.backgroundColor+','+p.surfaceEnd+')':p.backgroundColor}
 function luminance(hex){
  var n=[1,3,5].map(function(i){var c=parseInt(hex.slice(i,i+2),16)/255;return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4)});
  return .2126*n[0]+.7152*n[1]+.0722*n[2]
 }
 function contrast(a,b){var x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
 function warning(p){var backgrounds=[p.backgroundColor,p.surfaceEnd||p.backgroundColor];return backgrounds.some(function(b){return contrast(b,p.textColor)<4.5})?'Low text contrast — choose more distinct colors.':backgrounds.some(function(b){return contrast(b,p.accentColor)<3})?'Low accent contrast — choose a more distinct accent.':''}
 root.DigitaloxideAppearance={presets:presets,has:has,preset:preset,profile:profile,defaults:defaults,validate:validate,phase:phase,resolve:resolve,surface:surface,contrast:contrast,warning:warning};
})(typeof window!=='undefined'?window:globalThis);
