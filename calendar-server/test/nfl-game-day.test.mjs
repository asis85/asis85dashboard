import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../server.js',import.meta.url),'utf8');
const helpers=source.slice(source.indexOf('function nflPossession('),source.indexOf('// Renderable field coordinates'));
const {nflCurrentDrive,nflReportedInt,nflDriveNumbers,nflStatusLabel}=new Function(helpers+'\nreturn {nflCurrentDrive,nflReportedInt,nflDriveNumbers,nflStatusLabel};')();
const competition={competitors:[{team:{id:'14',abbreviation:'LAR'}},{team:{id:'26',abbreviation:'SEA'}}]};
test('drive totals are current and belong to the confirmed offense',()=>{
 const drive={team:{id:'26'},description:'6 plays, 42 yards, 2:09',plays:[{},{}]};
 assert.deepEqual(nflCurrentDrive(competition,drive,'SEA'),{
  team:'SEA',description:drive.description,plays:6,yards:42,result:''
 });
 assert.equal(nflCurrentDrive(competition,drive,'LAR'),null);
 assert.equal(nflCurrentDrive(competition,drive,''),null);
 assert.equal(nflCurrentDrive(competition,{...drive,isComplete:true},'SEA'),null);
 assert.equal(nflCurrentDrive(competition,{...drive,result:'Punt'},'SEA'),null);
 assert.equal(nflCurrentDrive(competition,null,'SEA'),null);
});
test('missing/invalid totals are not invented; explicit 0, negative yards and yard totals are valid',()=>{
 assert.deepEqual(nflDriveNumbers({}),{plays:null,yards:null});
 assert.deepEqual(nflDriveNumbers({offensivePlays:0,yards:-4}),{plays:0,yards:-4});
 assert.deepEqual(nflDriveNumbers({playCount:8,yards:37,description:'6 plays, 42 yards'}),{plays:8,yards:37});
 assert.deepEqual(nflDriveNumbers({plays:[{},{}]}),{plays:2,yards:null});
 assert.deepEqual(nflDriveNumbers({plays:'',yards:false}),{plays:null,yards:null});
});
test('play clock is an explicit reported integer in 0–40, never a synthetic countdown',()=>{
 for(const value of [null,undefined,'',true,false,{},'  ',41,-1,NaN,3.4])assert.equal(nflReportedInt(value,0,40),null);
 for(const value of [0,25,40,'18'])assert.equal(nflReportedInt(value,0,40),Number(value));
 assert.equal(nflStatusLabel({type:{name:'STATUS_HALFTIME'}}),'Halftime');
 assert.equal(nflStatusLabel({type:{name:'STATUS_END_PERIOD'},period:3}),'End of Q3');
});
