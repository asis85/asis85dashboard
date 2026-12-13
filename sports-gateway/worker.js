// Digitaloxide Sports upstream gateway.
// Runs independently of Safari or Apple TV; deployment requires a Cloudflare Worker.
// Only allow these public ESPN scoreboard/schedule/summary endpoints.
const allowed = [
 /^\/(nfl|mlb)\/scoreboard$/,
 /^\/(nfl|mlb)\/summary$/,
 /^\/(nfl|mlb)\/teams$/,
 /^\/(nfl|mlb)\/teams\/[a-z0-9]{2,5}$/,
 /^\/(nfl|mlb)\/teams\/[a-z0-9]{2,5}\/schedule$/,
 /^\/(nfl|mlb)\/standings$/,
 /^\/nfl\/core\/events\/[0-9]{1,15}\/competitions\/[0-9]{1,15}\/situation$/
];
export default {
 async fetch(request) {
  if(request.method!=='GET')return new Response('Method not allowed',{status:405});
  const url=new URL(request.url);
  const pathname=url.pathname.toLowerCase().replace(/\/$/,'');
  if(!allowed.some(rule=>rule.test(pathname)))return new Response('Unknown sports endpoint',{status:404});
  if([...url.searchParams].length>8)return new Response('Too many parameters',{status:400});
  let upstream;
  if(pathname.startsWith('/nfl/core/')){
   upstream='https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/'+pathname.slice('/nfl/core/'.length);
  }else{
   const sport=pathname.startsWith('/nfl/')?'football/nfl':'baseball/mlb';
   const subpath=pathname.replace(/^\/(nfl|mlb)/,'');
   upstream='https://site.api.espn.com/apis/site/v2/sports/'+sport+subpath;
   if(subpath==='/standings')upstream='https://site.api.espn.com/apis/v2/sports/'+sport+'/standings';
  }
  const allowedKeys=new Set(['event','limit','dates','season','week','seasontype','groups','type']);
  const target=new URL(upstream);
  for(const [key,value] of url.searchParams){
   if(!allowedKeys.has(key.toLowerCase())||value.length>40)return new Response('Invalid query',{status:400});
   target.searchParams.append(key,value);
  }
  const cacheSecs=pathname.endsWith('/scoreboard')||pathname.endsWith('/summary')||pathname.endsWith('/situation')?12:60;
  try{
   const response=await fetch(target.toString(),{
    headers:{Accept:'application/json'},
    cf:{cacheTtl:cacheSecs,cacheEverything:true},
    signal:AbortSignal.timeout(12000)
   });
   if(!response.ok)return Response.json({error:'Sports upstream unavailable',status:response.status},{status:502});
   const type=response.headers.get('content-type')||'';
   if(!type.includes('json'))return Response.json({error:'Unexpected sports response'},{status:502});
   return new Response(response.body,{status:200,headers:{
    'Content-Type':'application/json; charset=utf-8',
    'Cache-Control':'public,max-age='+cacheSecs,
    'X-Content-Type-Options':'nosniff'
   }});
  }catch(error){return Response.json({error:'Sports upstream unreachable'},{status:502})}
 }
};
