/* Shared browser layout rules for the dashboard and Admin preview.
   Keep this file ES5-compatible: older Samsung browsers load it directly. */
(function(root){
 'use strict';
 var names=['Clock','Weather','Calendar','Now Playing','MyVoyageBoard','Home Energy','Photos','Birthdays & Holidays','Stocks','Sports'];
 var familyWidgets=['Household Messages','Package Tracking'];
 var primary=['Clock','Weather','Calendar','Photos'];
 var positions=['Top left','Top right','Bottom left','Bottom right'];
 function unique(items){return items.filter(function(n,i){return names.indexOf(n)!==-1&&items.indexOf(n)===i})}
 function slots(config){
  config=config||{};
  var saved=config.tvSlots;
  // Four existing native-compatible slots are authoritative, even for former
  // standard-browser profiles. Do not change the tvSlots wire format.
  if(Array.isArray(saved)&&saved.length===4&&saved.every(function(s){return s&&Array.isArray(s.widgets)})){
   return saved.map(function(s,i){
    var seconds=Number(s.seconds);
    return {id:i,widgets:unique(s.widgets),seconds:isFinite(seconds)&&seconds>=0&&seconds<=3600?Math.floor(seconds):30};
   });
  }
  // Legacy master/device settings had only a widget order and hidden list.
  // Keep visible widgets available through rotation rather than dropping them.
  // Stocks have their own permanent full-width box.
  var order=unique(Array.isArray(config.widgets)?config.widgets:names);
  var hidden=Array.isArray(config.hidden)?config.hidden:[];
  if(order.join('|')===names.join('|'))order=primary.concat(order.filter(function(n){return primary.indexOf(n)===-1}));
  order=order.filter(function(n){return n!=='Stocks'&&hidden.indexOf(n)===-1});
  var result=positions.map(function(_,i){return {id:i,widgets:[],seconds:0}});
  order.forEach(function(n,i){result[i%4].widgets.push(n)});
  result.forEach(function(s){if(s.widgets.length>1)s.seconds=60});
  return result;
 }
 function browserSlots(config){
  var saved=config&&config.tvBrowserSlots;
  if(!Array.isArray(saved)||saved.length!==4||!saved.every(function(s){return s&&Array.isArray(s.widgets)}))return slots(config);
  var browserNames=names.concat(["Today's Weather","7-Day Forecast","News","Chores","Mini Calendar"],familyWidgets);
  return saved.map(function(s,i){
   var seconds=Number(s.seconds);
   return {id:i,widgets:s.widgets.filter(function(n,j){return browserNames.indexOf(n)!==-1&&s.widgets.indexOf(n)===j}),
    seconds:isFinite(seconds)&&seconds>=0&&seconds<=3600?Math.floor(seconds):30};
  });
 }
 function choose(config,slide,excluded){
  var used=[];
  return browserSlots(config).map(function(slot,i){
   var items=slot.widgets;
   if(!items.length)return null;
   var start=((slide&&slide[i])||0)%items.length;
   for(var k=0;k<items.length;k++){
    var selected=items[(start+k)%items.length];
    if((!excluded||excluded.indexOf(selected)===-1)&&used.indexOf(selected)===-1){used.push(selected);return selected}
   }
   return null;
  });
 }
 // Use original slot indices, not indices in a shortened list. This avoids
 // repeating the same face when an empty conditional widget is between two others.
 function nextEligibleIndex(items,current,excluded){
  if(!items.length)return 0;
  for(var n=1;n<=items.length;n++){
   var i=(current+n)%items.length;
   if(!excluded||excluded.indexOf(items[i])===-1)return i;
  }
  return current;
 }
 function localDay(date){
  return date.getFullYear()+'-'+('0'+(date.getMonth()+1)).slice(-2)+'-'+('0'+date.getDate()).slice(-2);
 }
 function activeFamilyMessages(messages,now,displayDay){
  var day=displayDay||localDay(now),stamp=now.getTime();
  return (Array.isArray(messages)?messages:[]).filter(function(e){
   if(!e||(!e.title&&!e.description))return false;
   if(e.allDay){
    var start=e.day||String(e.date||'').slice(0,10),end=e.endDay||String(e.end||'').slice(0,10);
    return /^\d{4}-\d{2}-\d{2}$/.test(start)&&start<=day&&(end>start?day<end:day===start);
   }
   var a=Date.parse(e.date),b=Date.parse(e.end);
   return isFinite(a)&&isFinite(b)&&a<=stamp&&stamp<b;
  });
 }
 function familySkip(config,widget){
  return (widget===familyWidgets[0]?config.familyMessagesSkipEmpty:config.packageTrackingSkipEmpty)!==false;
 }
 function bottomMode(config){return ['stocks','facts','both'].indexOf(config&&config.bottomStripMode)!==-1?config.bottomStripMode:'stocks'}
 function bottomWidgets(config){
  var saved=config&&config.bottomStripWidgets;
  if(Array.isArray(saved)){var list=saved.filter(function(n,i){return ['stocks','facts','news'].indexOf(n)!==-1&&saved.indexOf(n)===i});if(list.length)return list}
  var mode=bottomMode(config);return mode==='both'?['stocks','facts']:[mode];
 }
 function bottomSeconds(config){
  var seconds=Number(config&&config.bottomStripSeconds);
  return isFinite(seconds)&&seconds>=10&&seconds<=3600?Math.floor(seconds):30;
 }
 function bottomHeight(config){
  var height=Number(config&&config.bottomStripHeight);
  return [10,14,18].indexOf(height)!==-1?height:14;
 }
 // A header policy belongs to the widget, not its position, so rotation
 // and the fifth-card faces can each show the right heading. Old configs
 // (including native clients) keep precisely the previous default.
 var headerWidgets=['Clock',"Today's Weather",'7-Day Forecast','Calendar','Mini Calendar','Photos','News','Stocks','Sports','MyVoyageBoard','Birthdays & Holidays','Random facts','Now Playing','Home Energy','Chores'].concat(familyWidgets);
 var headerModes=['full','title','icon','hidden'];
 function headerMode(config,widget){
  config=config||{};
  var aliases={'Plex Now Playing':'Now Playing','Weather':"Today's Weather",'stocks':'Stocks','facts':'Random facts','news':'News'};
  widget=Object.prototype.hasOwnProperty.call(aliases,widget)?aliases[widget]:widget;
  var mode=config.cardHeaderMode;
  if(mode==='custom'){
   var entries=config.widgetHeaders;
   var chosen=entries&&Object.prototype.hasOwnProperty.call(entries,widget)&&entries[widget];
   return headerWidgets.indexOf(widget)!==-1&&headerModes.indexOf(chosen)!==-1?chosen:'full';
  }
  return ['full','icon','hidden'].indexOf(mode)!==-1?mode:'full';
 }
 function stockPage(quotes,cursor,count){
  var pageSize=Math.min(count,quotes.length);
  if(!pageSize)return [];
  var pages=Math.ceil(quotes.length/pageSize),start=(cursor%pages)*pageSize;
  return quotes.slice(start,start+pageSize);
 }
 function brandColor(value){
  var hex=typeof value==='string'?value.replace(/^#/,''):'';
  return hex.length===6&&/^[0-9a-f]{6}$/i.test(hex)?'#'+hex.toUpperCase():null;
 }
 function brandLogo(value){
  if(typeof value!=='string'||value.length>400)return '';
  return /^https:\/\/a[0-9]?\.espncdn\.com\/i\/teamlogos\/[a-z0-9_\/-]+\.(?:png|jpe?g|webp)(?:\?[a-z0-9_=&%-]+)?$/i.test(value)?value:'';
 }
 function brandMetadata(team){
  team=team||{};
  return {color:brandColor(team.color),alternateColor:brandColor(team.alternateColor),logo:brandLogo(team.logo||team.logos&&team.logos[0]&&team.logos[0].href)};
 }
 function seasonRecord(value){
  return typeof value==='string'&&/^[0-9]{1,3}-[0-9]{1,3}(?:-[0-9]{1,3})?$/.test(value.trim())?value.trim():null;
 }
 function competitorRecord(competitor){
  var records=Array.isArray(competitor&&competitor.records)?competitor.records:[];
  for(var i=0;i<records.length;i++){
   var record=records[i]||{};
   if(['total','overall'].indexOf(String(record.type||'').toLowerCase())!==-1||String(record.name||'').toLowerCase()==='overall'){
    var summary=seasonRecord(record.summary);if(summary)return summary;
   }
  }
  return null;
 }
 function blendBrand(color,base,amount){
  var a=brandColor(color)||'#304760',b=brandColor(base)||'#08121F',out='#';
  for(var i=1;i<7;i+=2){var n=Math.round(parseInt(a.substr(i,2),16)*amount+parseInt(b.substr(i,2),16)*(1-amount));out+=('0'+n.toString(16)).slice(-2);}
  return out;
 }
 function sportsTheme(league,team,mode,logos,fallbackLogo){
  team=team||{};var data=brandMetadata(team),fallback={
   'nfl:SEA':['#002244','#69BE28'],'nfl:PHI':['#004C54','#A5ACAF'],
   'nfl:KC':['#E31837','#FFB81C'],'mlb:SEA':['#0C2C56','#005C5C']
  }[String(league).toLowerCase()+':'+String(team.abbr||'').toUpperCase()]||['#304760','#86BDE2'];
  var neutral=mode==='neutral',primary=neutral?'#304760':data.color||fallback[0];
  var accent=neutral?'#86BDE2':data.alternateColor||data.color||fallback[1];
  return {panel:blendBrand(primary,'#08121F',0.65),background:blendBrand(primary,'#08121F',0.55),
   accent:blendBrand(accent,'#FFFFFF',0.65),logo:!neutral&&logos===true?(data.logo||brandLogo(fallbackLogo)):'',code:String(team.abbr||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,4)||'TEAM'};
 }
 // Viewing distance is a preference, not a device detection heuristic.
 function readabilityScale(config,index,widget){
  config=config||{};
  var override=config.cardAppearance&&config.cardAppearance[String(index)]&&config.cardAppearance[String(index)].fontScale;
  var deviceScale=typeof config.displayTextScale==='number'?Math.max(.8,Math.min(1.6,config.displayTextScale/100)):1;
  if(typeof override==='number'&&isFinite(override))return Math.max(.8,Math.min(1.6,override/100*deviceScale));
  var mode=config.viewingDistance||'standard';
  if(mode==='standard'||widget==='Clock'||widget==="Today's Weather")return deviceScale;
  var feet=mode==='close'?3:mode==='room'?7:mode==='far'?12:Math.max(1,Math.min(30,Number(config.viewingDistanceFeet)||7));
  var scale=mode==='close'?1:mode==='room'?1.2:mode==='far'?1.35:feet<=3?1:feet<=7?1+(feet-3)*.05:Math.min(1.35,1.2+(feet-7)*.03);
  var diagonal=Number(config.viewingScreenInches)||0;
  if(diagonal>=7&&diagonal<=120)scale+=Math.max(-.12,Math.min(.22,(feet*12/diagonal-3)*.07));
  return Math.max(.9,Math.min(1.6,Math.round(scale*deviceScale*100)/100));
 }
 function stockLogoScale(config){return [80,100,125].indexOf(Number(config&&config.stockLogoSize))>=0?Number(config.stockLogoSize)/100:1}
 var api={readabilityScale:readabilityScale,stockLogoScale:stockLogoScale,seasonRecord:seasonRecord,competitorRecord:competitorRecord,brandMetadata:brandMetadata,sportsTheme:sportsTheme,names:names,positions:positions,slots:slots,browserSlots:browserSlots,choose:choose,nextEligibleIndex:nextEligibleIndex,familyWidgets:familyWidgets,activeFamilyMessages:activeFamilyMessages,familySkip:familySkip,bottomMode:bottomMode,bottomWidgets:bottomWidgets,bottomSeconds:bottomSeconds,bottomHeight:bottomHeight,stockPage:stockPage,headerWidgets:headerWidgets,headerModes:headerModes,headerMode:headerMode};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 else root.DashboardLayout=api;
})(typeof window!=='undefined'?window:this);
