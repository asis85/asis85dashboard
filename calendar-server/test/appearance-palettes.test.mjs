import '../appearance-palettes.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const A=globalThis.DigitaloxideAppearance;
test('16 shared palettes, legacy partial overrides, custom controls, and inherited colors',()=>{
 assert.equal(Object.keys(A.presets).length,16);
 for(const key of Object.keys(A.presets)){assert.equal(A.has(key),true);assert.equal(A.warning(A.preset(key)), '',key)}
 assert.equal(A.has('constructor'),false);
 const p=A.profile({appearanceTheme:'ocean',cardOpacity:30,dashboardAccentColor:'#00ffff'},null,false);
 assert.equal(p.accentColor,'#00ffff');assert.equal(p.cardOpacity,30);assert.match(A.surface(p),/linear-gradient/);
 const legacy=A.profile({appearanceTheme:'ocean'},{textColor:'#123456'},false);
 assert.equal(legacy.textColor,'#123456');assert.equal(legacy.backgroundColor,'#031b35');
 const config=A.defaults(p,{textColor:'#123456'});assert.equal(config.source,'custom');assert.equal(config.backgroundColor,p.backgroundColor);
 assert.equal(A.resolve(p,A.validate(config),0).textColor,'#123456');
 assert.equal(A.resolve(p,{...config,source:'profile'},0),p);
 assert.equal(A.resolve(p,{...config,source:'palette',palette:'copper'},0).accentColor,'#e8a36b');
 assert.match(A.warning({...p,textColor:p.backgroundColor}),/Low text contrast/);
});
test('civil-time day/night transitions work across midnight and reject invalid settings',()=>{
 const p=A.preset('forest'),v=A.defaults(p);
 Object.assign(v.schedule,{enabled:true,dayStart:'06:00',nightStart:'21:00',dayPalette:'base',nightPalette:'night-vision'});
 assert.equal(A.resolve(p,v,359).palette,'night-vision');
 assert.equal(A.resolve(p,v,360).palette,'forest');
 assert.equal(A.resolve(p,v,1260).palette,'night-vision');
 assert.equal(A.resolve(p,v,0).palette,'night-vision');
 Object.assign(v.schedule,{dayStart:'20:00',nightStart:'06:00',dayPalette:'arctic'});
 assert.equal(A.resolve(p,v,0).palette,'arctic');
 assert.equal(A.resolve(p,v,360).palette,'night-vision');
 assert.throws(()=>A.validate({...v,accentColor:'url(https://example.com)'}));
 assert.throws(()=>A.validate({...v,schedule:{...v.schedule,dayStart:'06:00'}}));
 assert.throws(()=>A.validate({...v,cardOpacity:101}));
});
