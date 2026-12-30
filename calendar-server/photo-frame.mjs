// Independent per-display photo-frame configuration. Stored only in the owning tenant.
export const photoFrameDefaults=Object.freeze({enabled:false,weekdays:[1,2,3,4,5,6,0],start:'18:00',end:'22:00',weekendStart:'18:00',weekendEnd:'22:00',zone:'inherit',interval:30,fit:'contain',order:'random',clock:true,date:true,temperature:false,format:'inherit',position:'bottom-left',size:100,shade:true,interruptSports:true,interruptPlex:true,offlineCache:false,includeIcloud:true,albumIds:[],cacheLimit:250,albumSchedule:{enabled:false,start:'18:00',end:'22:00',includeIcloud:false,albumIds:[]}});
export function validatePhotoFrame(value,validTimeZone){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid photo frame settings');
 // Older apps may send the original configuration without library fields.
 value={includeIcloud:true,albumIds:[],cacheLimit:250,albumSchedule:{...photoFrameDefaults.albumSchedule},...value};
 if(Object.keys(value).sort().join(',')!==Object.keys(photoFrameDefaults).sort().join(','))throw Error('Invalid photo frame settings');
 const bool=['enabled','clock','date','temperature','shade','interruptSports','interruptPlex','offlineCache','includeIcloud'];
 if(bool.some(k=>typeof value[k]!=='boolean')||!Array.isArray(value.weekdays)||!value.weekdays.length||value.weekdays.length>7||new Set(value.weekdays).size!==value.weekdays.length||value.weekdays.some(n=>!Number.isInteger(n)||n<0||n>6))throw Error('Choose valid days and options');
 if(['start','end','weekendStart','weekendEnd'].some(k=>typeof value[k]!=='string'||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value[k]))||value.start===value.end||value.weekendStart===value.weekendEnd||!validTimeZone(value.zone,true))throw Error('Choose different start and end times and a valid time zone');
 for(const [key,allowed] of Object.entries({interval:[10,20,30,60,300],fit:['contain','cover'],order:['random','sequential','newest'],format:['inherit','12','24'],position:['top-left','top-right','bottom-left','bottom-right','center'],size:[60,80,100,130,160]}))if(!allowed.includes(value[key]))throw Error('Invalid photo frame '+key);
 const ids=v=>Array.isArray(v)&&v.length<=50&&new Set(v).size===v.length&&v.every(id=>typeof id==='string'&&/^[a-f0-9]{24}$/.test(id));
 const a=value.albumSchedule;
 if(!ids(value.albumIds)||![100,250,500].includes(value.cacheLimit)||!a||typeof a!=='object'||Object.keys(a).sort().join(',')!=='albumIds,enabled,end,includeIcloud,start'||typeof a.enabled!=='boolean'||typeof a.includeIcloud!=='boolean'||!ids(a.albumIds)||[a.start,a.end].some(t=>typeof t!=='string'||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(t))||a.start===a.end)throw Error('Invalid photo library selection');
 return {...value,weekdays:[...value.weekdays].sort((a,b)=>a-b)};
}
