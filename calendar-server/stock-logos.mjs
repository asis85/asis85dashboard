import {fetchPublicLogo,safePublisherLogo} from './news.mjs';

// A fixed issuer allowlist prevents the endpoint from becoming an arbitrary
// remote image proxy. Unknown listings retain their visible ticker symbol.
const issuers=Object.freeze({
 AAPL:'apple.com',MSFT:'microsoft.com',NVDA:'nvidia.com',AMZN:'amazon.com',
 GOOGL:'google.com',GOOG:'google.com',META:'meta.com',TSLA:'tesla.com',
 NCLH:'ncl.com',CCL:'carnival.com',CUK:'carnival.com',RCL:'royalcaribbean.com',
 AMD:'amd.com',INTC:'intel.com',AVGO:'broadcom.com',QCOM:'qualcomm.com',
 NFLX:'netflix.com',DIS:'thewaltdisneycompany.com',WMT:'walmart.com',COST:'costco.com',
 TGT:'target.com',SBUX:'starbucks.com',BA:'boeing.com',F:'ford.com',GM:'gm.com',
 JPM:'jpmorganchase.com',BAC:'bankofamerica.com',V:'visa.com',MA:'mastercard.com',
 KO:'coca-colacompany.com',PEP:'pepsico.com',ORCL:'oracle.com',CRM:'salesforce.com',
 IBM:'ibm.com',ADBE:'adobe.com',PLTR:'palantir.com',UBER:'uber.com',
 SPOT:'spotify.com',PYPL:'paypal.com',SHOP:'shopify.com',RIVN:'rivian.com',
 T:'att.com',VZ:'verizon.com',TMUS:'t-mobile.com',HD:'homedepot.com',
 XOM:'exxonmobil.com',CVX:'chevron.com',JNJ:'jnj.com',PFE:'pfizer.com',
 LLY:'lilly.com',SPY:'ssga.com',VOO:'vanguard.com',VTI:'vanguard.com',QQQ:'invesco.com',
 'BRK-B':'berkshirehathaway.com'
});
const domainFor=symbol=>typeof symbol==='string'&&Object.hasOwn(issuers,symbol.toUpperCase())?issuers[symbol.toUpperCase()]:null;
export const knownStockLogo=symbol=>Boolean(domainFor(symbol));
export function createStockLogoService({fetcher=fetchPublicLogo,now=Date.now}={}){
 const cache=new Map(),pending=new Map();
 return async symbol=>{
  const domain=domainFor(symbol);if(!domain)return null;
  const entry=cache.get(domain);if(entry&&entry.until>now())return entry.asset;
  if(pending.has(domain))return pending.get(domain);
  if(pending.size>=8)return null;
  const request=(async()=>{
   let asset=null;
   // Use the issuer's publicly published favicon; no externally supplied URLs.
   // Prefer PNG via favicon service, which is decodable on both native and web.
   for(const url of ['https://www.google.com/s2/favicons?domain='+encodeURIComponent(domain)+'&sz=128','https://'+domain+'/favicon.ico']){
    try{
     const result=await fetcher(url,AbortSignal.timeout(3500));
     const data=safePublisherLogo(result);
     if(data){const [header,encoded]=data.split(',');asset={mime:header.slice(5,-7),bytes:Buffer.from(encoded,'base64')};break}
    }catch{}
   }
   cache.set(domain,{asset,until:now()+(asset?86400000:900000)});
   return asset;
  })();
  pending.set(domain,request);
  try{return await request}finally{pending.delete(domain)}
 };
}
