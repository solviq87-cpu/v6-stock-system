// Run with node session-replay.cjs /path/to/checkout. Only the temporary fixture is instrumented.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');
const { setTimeout: delay } = require('node:timers/promises');
const root = path.resolve(process.argv[2] || '.');
const { createFixture } = require(path.join(root, 'V6_BO/tests/helpers/v6-studio-fixture'));
const sessions = [
  ['pre-open','03','08:50'], ['call-auction','03','09:18'], ['auction-match','03','09:25'],
  ['open','03','09:31'], ['morning','03','10:40'], ['lunch','03','12:05'],
  ['afternoon','03','13:10'], ['closing-auction','03','14:58'], ['close','03','15:05'],
  ['after-close','03','16:20'], ['weekend','05','10:00']
];
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const profile = `
;(() => {
  const { monitorEventLoopDelay, PerformanceObserver, performance } = require('node:perf_hooks');
  const fs = require('node:fs'), path = require('node:path');
  const started = performance.now(), cpu = process.cpuUsage();
  const histogram = monitorEventLoopDelay({resolution:10});histogram.enable();
  let collections = 0, gcMs = 0;
  const gc = new PerformanceObserver(list => {for (const e of list.getEntries()) {collections++;gcMs+=e.duration;}});
  gc.observe({entryTypes:['gc']});
  fs.writeFileSync(path.join(__dirname,'qa-measure-pid'),String(process.pid));
  process.once('SIGUSR2', () => {
    histogram.disable();gc.disconnect();
    const used=process.cpuUsage(cpu),memory=process.memoryUsage();
    fs.writeFileSync(path.join(__dirname,'qa-measure.json'),JSON.stringify({wallMs:performance.now()-started,
      cpuMs:(used.user+used.system)/1000,rssBytes:memory.rss,peakRssKiB:process.resourceUsage().maxRSS,
      delaySamples:histogram.count,eventLoopP95Ms:histogram.count?histogram.percentile(95)/1e6:null,
      gcCount:collections,gcMs}));
  });
})();
`;
async function run() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-session-clock-')), clock = path.join(temp,'clock');
  const instant = ([,day,time]) => Date.parse('2026-12-'+day+'T'+time+':00+08:00');
  function setClock(at) {
    fs.writeFileSync(clock+'.new',String(at));fs.renameSync(clock+'.new',clock);
  }
  setClock(instant(sessions[0]));
  const src=fs.readFileSync(path.join(root,'V6_BO/server.js'),'utf8');
  const start=performance.now();
  let f;
  try {
    // Append after the original app initialization (including its use-strict directive).
    f=await createFixture({count:120,clockFile:clock,serverSource:src+'\n'+profile});
    const bootMs=performance.now()-start, stages=[], readTimes=[];
    const credentials={edit:f.token,view:f.viewerToken};
    async function read(role){
      let result=await f.request('/api/state','GET',null,credentials[role]);
      if(result.body?.locked&&role==='edit'){
        const auth=await f.request('/api/lock/unlock','POST',{role,password:role==='edit'?f.password:f.password+'-viewer',fp:'stage3-session-'+role,name:'isolated'},'');
        assert.ok(auth.body?.ok,'isolated device reauthentication '+role);credentials[role]=auth.body.token;
        result=await f.request('/api/state','GET',null,credentials[role]);
      }
      return result;
    }
    for(const session of sessions) {
      setClock(instant(session));
      const before=performance.now();
      const [editor,viewer,anonymous]=await Promise.all([read('edit'),read('view'),f.request('/api/state','GET',null,'')]);
      const elapsedMs=performance.now()-before;
      assert.equal(editor.status,200);assert.equal(viewer.status,200);
      const e=editor.body,v=viewer.body,day='2026-12-'+session[1];
      assert.ok(anonymous.body.locked);assert.equal(e.sessionRole,'edit',session[0]);if(session[0]==='weekend'){assert.equal(v.locked,true,'viewer idle timeout');assert.equal(v.opportunityRadar,undefined);}
      else{assert.equal(v.sessionRole,'view',session[0]);assert.equal(v.marketClock.day,day);}
      assert.equal(e.marketClock.day,day);
      const displayDay=session[0]==='pre-open'?'2026-12-02':session[0]==='weekend'?'2026-12-04':day;
      assert.equal(e.opportunityRadar.day,displayDay,'archive day in '+session[0]);assert.equal(e.opportunityRadar.canTrade,false);
      assert.equal(e.systemReadiness.canTrade,false);assert.equal(e.systemReadiness.canNotify,false);
      assert.equal(v.systemReadiness,undefined);assert.equal(e.opportunityRadar.total,0);
      if(['pre-open','lunch','close','after-close','weekend'].includes(session[0]))assert.equal(e.marketClock.trading,false);
      if(['open','morning','afternoon'].includes(session[0]))assert.equal(e.marketClock.trading,true);
      const paper=Object.fromEntries(Object.entries(e.paper||{}).map(([key,a])=>[key,[a.cash,a.equity,a.realized]]));
      stages.push({phase:session[0],at:instant(session),day,displayDay,tradingClock:e.marketClock.trading,
        auctionPhase:e.auctionObservations?.phase??null,radarCount:e.opportunityRadar.total,
        accountDigest:digest(paper),editorRole:e.sessionRole,viewerRole:v.locked?'locked':v.sessionRole,
        readiness:e.systemReadiness.components.map(c=>[c.id,c.status]),externalDispatch:false});
      readTimes.push(elapsedMs);
    }
    assert.equal(new Set(stages.map(s=>s.accountDigest)).size,1);
    const pid=Number(fs.readFileSync(path.join(f.tmp,'qa-measure-pid'),'utf8'));
    process.kill(pid,'SIGUSR2');const receipt=path.join(f.tmp,'qa-measure.json');
    for(let i=0;i<100&&!fs.existsSync(receipt);i++)await delay(20);
    const stats=JSON.parse(fs.readFileSync(receipt,'utf8'));
    const size=dir=>fs.readdirSync(dir,{withFileTypes:true}).reduce((sum,x)=>{const p=path.join(dir,x.name);return sum+(x.isDirectory()?size(p):x.isFile()?fs.statSync(p).size:0);},0);
    return {sha:execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),node:process.version,
      scope:'isolated full HTTP fixture, synthetic empty opportunity cohort, 120 fixture stocks; journal/positive cases use discovery and account journeys',
      bootMs,readTimesMs:readTimes,stats,directoryBytes:size(f.tmp),stages};
  } finally {if(f)await f.close();fs.rmSync(temp,{recursive:true,force:true});}
}
run().then(result=>console.log(JSON.stringify(result,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
