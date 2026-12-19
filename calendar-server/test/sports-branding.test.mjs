import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {sportsTheme,brandMetadata}=require('../../dashboard-layout.js');
const server=await readFile(new URL('../server.js',import.meta.url),'utf8');
const providerMetadata=new Function(server.slice(server.indexOf('function brandColor('),server.indexOf('function espnMatch('))+'\nreturn brandMetadata;')();
const logo='https://a.espncdn.com/i/teamlogos/nfl/500/sea.png';
test('provider metadata preserves valid colors and rejects injected colors and arbitrary logo origins',()=>{
 for(const parse of [brandMetadata,providerMetadata]){
  assert.deepEqual(parse({color:'002244',alternateColor:'#69be28',logo}),{color:'#002244',alternateColor:'#69BE28',logo});
  for(const bad of ['https://a.espncdn.com.evil.test/i/teamlogos/nfl/500/sea.png','http://a.espncdn.com/i/teamlogos/nfl/500/sea.png','javascript:alert(1)','https://a.espncdn.com/other/sea.png']){
   assert.deepEqual(parse({color:'red;position:fixed',alternateColor:'nope',logo:bad}),{color:null,alternateColor:null,logo:''});
  }
 }
});
test('branding mode, opt-in logos, known team fallback and league separation',()=>{
 const seattle={abbr:'SEA',logo};
 const a=sportsTheme('nfl',seattle,'full',false);
 assert.equal(a.logo,'');
 assert.equal(a.code,'SEA');
 assert.match(a.panel,/^#[0-9a-f]{6}$/);
 assert.notEqual(a.panel,sportsTheme('mlb',seattle,'full',false).panel);
 assert.notEqual(a.panel,sportsTheme('nfl',{abbr:'XYZ'},'full',false).panel);
 assert.equal(sportsTheme('nfl',seattle,'full',true).logo,logo);
 assert.equal(sportsTheme('nfl',{abbr:'SEA'},'full',true,logo).logo,logo);
 assert.equal(sportsTheme('nfl',seattle,'neutral',true).logo,'');
 assert.equal(sportsTheme('nfl',seattle,'neutral',false).panel,sportsTheme('nfl',{abbr:'PHI'},'neutral',false).panel);
});
test('server NFL, MLB, and relay retain branding without removing game data',()=>{
 assert.match(server,/winner:c\.winner===true,\.\.\.brandMetadata\(c\.team\)/);
 assert.match(server,/score:state==='pre'\|\|!Number\.isFinite\(score\)\?null:score,\.\.\.brandMetadata\(c\.team\)/);
 assert.match(server,/\.\.\.brandMetadata\(t\),home:t\.home===true,score:/);
 assert.match(server,/'sportsBranding','sportsBrandLogos'/);
});
