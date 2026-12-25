import {test} from 'node:test';
import assert from 'node:assert/strict';
import layout from '../../dashboard-layout.js';
import {createStockLogoService,knownStockLogo} from '../stock-logos.mjs';

test('viewing distance is compatible with unchanged defaults, custom screen sizes and card overrides',()=>{
 assert.equal(layout.readabilityScale({},0,'Stocks'),1);
 const room={viewingDistance:'room',viewingScreenInches:14};
 assert.equal(layout.readabilityScale(room,0,'7-Day Forecast'),1.41);
 assert.equal(layout.readabilityScale(room,1,'Clock'),1);
 assert.equal(layout.readabilityScale(room,2,"Today's Weather"),1);
 assert.equal(layout.readabilityScale({...room,cardAppearance:{'0':{fontScale:130}}},0,'Stocks'),1.3);
 assert.equal(layout.readabilityScale({...room,cardAppearance:{'1':{fontScale:80}}},1,'Clock'),.8);
 assert.equal(layout.readabilityScale({viewingDistance:'custom',viewingDistanceFeet:30,viewingScreenInches:7},0,'Stocks'),1.57);
 assert.equal(layout.stockLogoScale({stockLogoSize:125}),1.25);
});
test('issuer image service rejects arbitrary domains, coalesces and caches validated images',async()=>{
 const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYhsAAAAASUVORK5CYII=','base64');
 let calls=0,now=1000;
 const service=createStockLogoService({now:()=>now,fetcher:async url=>{calls++;assert.match(url,/apple\.com/);return {bytes:image,contentType:'image/png'}}});
 assert.equal(knownStockLogo('NCLH'),true);
 assert.equal(await service('https://example.com'),null);
 assert.equal(await service('__proto__'),null);
 const [a,b]=await Promise.all([service('aapl'),service('AAPL')]);
 assert.deepEqual(a,{mime:'image/png',bytes:image});assert.deepEqual(a,b);
 assert.equal(calls,1);await service('AAPL');assert.equal(calls,1);
 now+=86400001;await service('AAPL');assert.equal(calls,2);
 const failure=createStockLogoService({fetcher:async()=>({bytes:Buffer.from('<svg/>'),contentType:'image/svg+xml'})});
 assert.equal(await failure('MSFT'),null);
});
