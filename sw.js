// Offline fallback is restricted to these public static assets.
// Never intercept API responses, account pages, pairing, chores or release checks.
const CACHE='dxhome-v103';
const PUBLIC_ASSETS=['./','index.html','app.js?v=41514','dashboard-time.js','dashboard-layout.js?v=12','calendar-server/appearance-palettes.js?v=1','display-heartbeat.js?v=64','clock.html','weather.html','manifest.webmanifest','icon.svg'];
const PUBLIC_URLS=new Set(PUBLIC_ASSETS.map(asset=>new URL(asset,self.location.href).href));
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(cache=>cache.addAll([...PUBLIC_URLS].map(url=>new Request(url,{credentials:'omit',cache:'reload',redirect:'error'}))))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('dxhome-')&&key!==CACHE).map(key=>caches.delete(key))))));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!PUBLIC_URLS.has(e.request.url)||e.request.headers.has('Authorization'))return;
 // Network-first. A fallback comes only from the named public asset cache.
 e.respondWith(fetch(e.request).catch(()=>caches.open(CACHE).then(cache=>cache.match(e.request)).then(response=>response||Response.error())));
});
