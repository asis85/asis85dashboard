import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const app=await readFile(new URL('../../app.js',import.meta.url),'utf8');
const source=app.slice(app.indexOf('let takeoverChoice='),app.indexOf('function refreshGameTakeover('));
test('takeover coordination rotates through Plex and every game; respects priority, dismissals and reminders',()=>{
 const state={s:{takeoverPriority:'rotate',takeoverPlexSeconds:'15',takeoverSportsSeconds:'15',experienceGameDay:true,plexMode:'full'},now:0,games:['nfl:1','mlb:2'],plex:true,blocked:false};
 const run=new Function('state',`const frameEligible=()=>false;let s=state.s,syncConfigTag='x',plexDismissed='',plexPlayback={title:'Movie'},dismissedGames=new Set();
 const document={get hidden(){return state.blocked},body:{classList:{contains:()=>false}}},$=()=>null,plexActive=()=>state.plex,allFavoriteGames=()=>state.games.map(key=>({key,data:{game:{status:{state:'live'}}}}));
 ${source}
 return {step:(dt=1000)=>{state.now+=dt;return coordinateTakeover(state.now)},dismiss:key=>dismissedGames.add(key)}`)(state);
 assert.equal(run.step(),'plex');
 for(let i=0;i<15;i++)run.step();
 assert.equal(run.step(0),'nfl:1');
 state.blocked=true;for(let i=0;i<40;i++)assert.equal(run.step(),'');
 state.blocked=false;assert.equal(run.step(),'nfl:1');
 for(let i=0;i<15;i++)run.step();
 assert.equal(run.step(0),'mlb:2');
 state.plex=false;run.dismiss('mlb:2');assert.equal(run.step(),'nfl:1');
 state.plex=true;state.s.takeoverPriority='plex';assert.equal(run.step(),'plex');
 state.s.takeoverPriority='sports';assert.equal(run.step(),'nfl:1');
 state.s.takeoverPriority='notify';assert.equal(run.step(),'plex');
 state.games=[];state.plex=false;assert.equal(run.step(),'');
});
test('notifications baseline existing games, only selected teams and no duplicate score after regression',()=>{
 const src=app.slice(app.indexOf('let sportsNoticeScope='),app.indexOf('function refreshSportsNotice('));
 const state={s:{sportsNotify:true,sportsNotifyFinal:true},game:{id:'1',status:{state:'scheduled'},teams:[{abbr:'SEA',score:0,home:true},{abbr:'SF',score:0,home:false}]}};
 const run=new Function('state',`const s=state.s,syncConfigTag='x',isProfilePreview=false,favoriteTeams=()=>['SEA'],allFavoriteGames=()=>[{key:'nfl:1',league:'nfl',data:{game:state.game}}];let nflLiveDetail=null,mlbLiveDetail=null;
 ${src}
 return ()=>{observeSportsNotices();return sportsNoticeQueue.map(x=>x.label)}`)(state);
 assert.deepEqual(run(),[]);
 state.game.status.state='live';assert.deepEqual(run(),['GAME STARTING']);
 state.game.teams[1].score=7;assert.equal(run().length,1);
 state.game.teams[0].score=7;assert.equal(run().length,2);assert.equal(run().length,2);
 state.game.teams[0].score=0;run();state.game.teams[0].score=7;assert.equal(run().length,2);
 state.game.status.state='final';assert.equal(run().at(-1),'FINAL SCORE');assert.equal(run().length,3);
});
