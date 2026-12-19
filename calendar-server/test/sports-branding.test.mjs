import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {sportsTheme,brandMetadata,seasonRecord,competitorRecord}=require('../../dashboard-layout.js');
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
 assert.match(server,/\.\.\.brandMetadata\(t\),home:t\.home===true,record:seasonRecord\(t\.record\),score:/);
 assert.match(server,/'sportsBranding','sportsBrandLogos'/);
});

test('overall records are validated, never home/away splits or unrelated teams',()=>{
 const serverHelpers=new Function(server.slice(server.indexOf('function brandColor('),server.indexOf('function espnMatch('))+'\nreturn {seasonRecord,competitorRecord,standingsRecords,fillGameBrand};')();
 for(const parser of [competitorRecord,serverHelpers.competitorRecord]){
  assert.equal(parser({records:[{type:'home',summary:'4-1'},{type:'total',summary:'8-5'}]}),'8-5');
  assert.equal(parser({records:[{name:'Overall',summary:'4-9-1'}]}),'4-9-1');
  assert.equal(parser({records:[{type:'away',summary:'2-6'}]}),null);
  assert.equal(parser({records:[{type:'total',summary:'<script>'}]}),null);
  assert.equal(parser({}),null);
 }
 for(const clean of [seasonRecord,serverHelpers.seasonRecord]){
  assert.equal(clean(' 87-75 '),'87-75');
  assert.equal(clean('Record unavailable'),null);
 }
 const standings=serverHelpers.standingsRecords({children:[{standings:{entries:[
  {team:{abbreviation:'SEA'},stats:[{name:'wins',value:8},{name:'losses',value:5}]},
  {team:{abbreviation:'PHI'},stats:[{name:'overall',displayValue:'4-9'}]}
 ]}}]},{});
 const game={teams:[{abbr:'SEA',score:6},{abbr:'PHI',score:10}]};
 assert.deepEqual(serverHelpers.fillGameBrand(game,'SEA',{},'8-5',standings).teams.map(t=>t.record),['8-5','4-9']);
 assert.deepEqual(serverHelpers.fillGameBrand(game,'SEA',{},'8-5',{}).teams.map(t=>t.record),['8-5',null]);
 assert.deepEqual(serverHelpers.fillGameBrand({teams:[{abbr:'SEA',record:'9-5'},{abbr:'PHI',record:'4-10'}]},'SEA',{},'8-5',standings).teams.map(t=>t.record),['9-5','4-10']);
});
