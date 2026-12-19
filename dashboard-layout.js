/* Shared browser layout rules for the dashboard and Admin preview.
   Keep this file ES5-compatible: older Samsung browsers load it directly. */
(function(root){
 'use strict';
 var names=['Clock','Weather','Calendar','Now Playing','MyVoyageBoard','Home Energy','Photos','Birthdays & Holidays','Stocks','Sports','Services'];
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
  var browserNames=names.concat(["Today's Weather","7-Day Forecast","News"]);
  return saved.map(function(s,i){
   var seconds=Number(s.seconds);
   return {id:i,widgets:s.widgets.filter(function(n,j){return browserNames.indexOf(n)!==-1&&s.widgets.indexOf(n)===j}),
    seconds:isFinite(seconds)&&seconds>=0&&seconds<=3600?Math.floor(seconds):30};
  });
 }
 function choose(config,slide,excluded){
  var used=[];
  return browserSlots(config).map(function(slot,i){
   var items=slot.widgets.filter(function(w){return !excluded||excluded.indexOf(w)===-1});
   if(!items.length)return null;
   var start=((slide&&slide[i])||0)%items.length;
   for(var k=0;k<items.length;k++){
    var selected=items[(start+k)%items.length];
    if(used.indexOf(selected)===-1){used.push(selected);return selected}
   }
   return null;
  });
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
 var headerWidgets=['Clock',"Today's Weather",'7-Day Forecast','Calendar','Photos','News','Stocks','Sports','MyVoyageBoard','Birthdays & Holidays','Random facts','Now Playing','Home Energy','Services'];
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
 var api={names:names,positions:positions,slots:slots,browserSlots:browserSlots,choose:choose,bottomMode:bottomMode,bottomWidgets:bottomWidgets,bottomSeconds:bottomSeconds,bottomHeight:bottomHeight,stockPage:stockPage,headerWidgets:headerWidgets,headerModes:headerModes,headerMode:headerMode};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 else root.DashboardLayout=api;
})(typeof window!=='undefined'?window:this);
