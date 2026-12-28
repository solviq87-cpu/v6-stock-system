'use strict';
// Run from the repository root after applying the isolated proposals.
// unshare -rn bash -ec 'ip link set lo up; node --test --test-reporter=tap scripts/fayo-c/http/research.test.cjs'
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const os = require('node:os');
const http = require('node:http');
const crypto = require('node:crypto');
const {spawn} = require('node:child_process');
const {setTimeout:pause} = require('node:timers/promises');
const root = process.cwd();
const source = path.join(root,'V6_BO');
const digest = v => crypto.createHash('sha256').update(v).digest('hex');
const random = () => crypto.randomBytes(32).toString('hex');
const complete = '/api/research/complete-run', adaptive = '/api/research/adaptive-market';

function availablePort() {
  return new Promise((resolve,reject)=>{
    const listener = net.createServer().once('error',reject);
    listener.listen(0,'127.0.0.1',()=>{
      const port = listener.address().port;
      listener.close(()=>resolve(port));
    });
  });
}

function request(port,url,input,token) {
  return new Promise((resolve,reject)=>{
    const data = input === null ? '' : JSON.stringify(input);
    const req = http.request({hostname:'127.0.0.1',port,path:url,method:data?'POST':'GET',agent:false,
      headers:{...(data?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}:{}),
        ...(token?{Authorization:'Bearer '+token}:{})},timeout:35000},res=>{
      const chunks=[];
      res.on('data',buf=>chunks.push(buf));
      res.once('error',reject);
      res.once('end',()=>{
        try {
          const body=JSON.parse(Buffer.concat(chunks));
          resolve({status:res.statusCode,body,noStore:/no-store/.test(res.headers['cache-control']||'')});
        } catch { reject(Error('invalid JSON response '+res.statusCode)); }
      });
    });
    req.once('error',reject);
    req.once('timeout',()=>req.destroy(Error('isolated HTTP timeout')));
    req.end(data);
  });
}

async function start(t) {
  // External network isolation is supplied by the caller's Linux namespace.
  assert.deepEqual(fs.readFileSync('/proc/net/dev','utf8').trim().split('\n').slice(2).map(line=>line.split(':')[0].trim()),['lo'],
    'Run inside unshare -rn after bringing up loopback');
  assert.ok(Object.values(os.networkInterfaces()).flat().every(x=>x.internal));
  const port = await availablePort();
  const tmp = fs.mkdtempSync(path.join(__dirname,'.isolated-'));
  let proc;
  t.after(async()=>{
    const running = () => proc && proc.exitCode===null && proc.signalCode===null;
    if (running()) {
      const stopped = new Promise(resolve=>proc.once('exit',resolve));
      proc.kill('SIGTERM');
      await Promise.race([stopped,pause(1000,null,{ref:false})]);
      if (running()) { proc.kill('SIGKILL'); await stopped; }
    }
    fs.rmSync(tmp,{recursive:true,force:true});
  });
  for(const name of fs.readdirSync(source)) {
    if (/\.js$/.test(name) || ['src','strategies','config','public','scripts','package.json','package-lock.json'].includes(name))
      fs.cpSync(path.join(source,name),path.join(tmp,name),{recursive:true});
  }
  const salt=random(), password=random(), device=random(), fp=random().slice(0,24);
  const access={salt,hash:crypto.scryptSync(password,salt,32).toString('hex'),devices:{[digest(device)]:{role:'edit',fp}}};
  fs.writeFileSync(path.join(tmp,'access.json'),JSON.stringify(access),{mode:0o600});
  proc=spawn(process.execPath,['server.js'],{cwd:tmp,stdio:'ignore',
    env:{HOME:tmp,TMPDIR:tmp,PATH:process.env.PATH,HOST:'127.0.0.1',PORT:String(port),
      QD_CLOUD:'1',V6_ISOLATED_BOOT_SMOKE:'1',V6_OPTIONAL_RESEARCH_FILE:'',V6_SIX_PHOTO_FILE:''}});
  let ready=false;
  for(let i=0;i<120;i++) {
    assert.equal(proc.exitCode,null,'isolated server stopped');
    try { if((await request(port,'/api/lock/status',null)).status===200) {ready=true;break;} } catch {}
    await pause(100);
  }
  assert.ok(ready,'isolated server not ready');
  const login=await request(port,'/api/lock/unlock',{role:'edit',password,fp},device);
  assert.ok(login.status===200 && login.body.ok===true && typeof login.body.token==='string' && login.body.token.length);
  const paths=['server.js','src/core/adaptive-market-lab.js','src/core/complete-workbench.js',
    'src/core/research-commission-stress.js','src/strategy/cost-stress.js','src/server/research-worker.js',
    'src/server/research-job.js','src/server/adaptive-research-job.js'];
  t.diagnostic(JSON.stringify({runtime:process.version,network:'isolated-loopback',anonymousTest:true,role:'isolated-editor',
    sources:Object.fromEntries(paths.map(file=>[file,digest(fs.readFileSync(path.join(tmp,file)))]))}));
  return (url,body,anon=false)=>request(port,url,body,anon?null:login.body.token);
}

test('FN095 / FN096 real server and research workers in a loopback-only namespace',async t=>{
  const post=await start(t);
  await t.test('FN095 / FN096 refuse unauthenticated requests without returning a result',async t=>{
    for (const route of [complete,adaptive]) {
      const {status,body}=await post(route,{},true);
      t.diagnostic(JSON.stringify({route,anonymousStatus:status,ok:body.ok,locked:body.locked,needPassword:body.needPassword,resultPresent:Object.hasOwn(body,'result')}));
      // The server returns a locked JSON envelope with HTTP 200 for no token.
      assert.equal(status,200);
      assert.equal(body.ok,false);
      assert.equal(body.locked,true);
      assert.equal(body.needPassword,true);
      assert.equal(body.reason,'none');
      assert.equal(Object.hasOwn(body,'result'),false);
    }
  });
  const {factorHistory}=require(path.join(source,'tests/workbench-cost-stress-fixture.mjs'));
  const {ledgerBacktest}=require(path.join(source,'src/strategy/research-v2-position-ledger-backtest'));
  const history=factorHistory();
  const policy={version:'v1',effectiveFrom:'2025-01-01',feeBps:3,minFee:5,sellTaxBps:4,transferBps:1};
  history.feeSchedules=[policy,{...policy,version:'v2',effectiveFrom:history.stocks[0].bars[34].date,
    feeBps:1,minFee:20,sellTaxBps:5}];
  const payload={history,includeCostStress:true,costStressOptions:{feeBps:0,sellTaxBps:0}};
  await t.test('FN096 / STR06 HTTP stress reads both fee versions and reproduces each ledger',async t=>{
    const {body,status,noStore}=await post(complete,payload);
    assert.equal(status,200);
    assert.ok(noStore && body.ok);
    const r=body.result.costStress;
    assert.equal(r.status,'observed');
    assert.equal(r.readOnly,true);
    for (const field of ['canTrade','weightsChanged','verifiedLive']) assert.equal(r[field],false);
    const expected={baseline:[1,10],doubleFee:[2,10],doubleSlip:[1,20],combined:[2,20]};
    assert.deepEqual(r.scenarios.map(s=>s.name),Object.keys(expected));
    const rows=[];
    for(const s of r.scenarios) {
      const [multiplier,slippageBps]=expected[s.name];
      const feeSchedules=history.feeSchedules.map(p=>({...p,feeBps:p.feeBps*multiplier,minFee:p.minFee*multiplier}));
      const ledger=ledgerBacktest({...history,start:history.splitDay,feeSchedules,slippageBps});
      const versions=[...new Set(ledger.orders.map(o=>o.feeEvidence?.version))];
      assert.deepEqual(versions,['v1','v2']);
      assert.ok(ledger.trades.length && ledger.orders.some(o=>o.feeEvidence.commission===20*multiplier));
      assert.deepEqual(s.metrics,ledger.metrics);
      assert.equal(s.feeBps,3*multiplier);
      assert.equal(s.sellTaxBps,4);
      assert.equal(s.realizedNetPnl,+ledger.trades.reduce((n,r)=>n+r.netPnl,0).toFixed(2));
      rows.push({name:s.name,versions,slippageBps:s.slippageBps,feeBps:s.feeBps,closed:s.metrics.closedTrades,
        finalEquity:s.metrics.finalEquity,realizedNetPnl:s.realizedNetPnl});
    }
    assert.ok(rows[1].finalEquity<rows[0].finalEquity);
    t.diagnostic(JSON.stringify({route:complete,status,noStore,source:history.source,canTrade:r.canTrade,
      fixtureDigest:digest(JSON.stringify(payload)),feeSchedules:history.feeSchedules,rows}));
  });
  await t.test('FN096 suppresses invalid double commission even on HTTP 200',async t=>{
    const invalid=structuredClone(payload);
    invalid.history.feeSchedules[0].feeBps=51;
    const {body,status,noStore}=await post(complete,invalid);
    assert.equal(status,200);
    assert.ok(noStore && body.ok);
    const r=body.result.costStress;
    assert.equal(r.status,'unavailable');
    assert.match(r.reason,/两倍佣金/);
    assert.equal(r.scenarios,undefined);
    assert.equal(r.canTrade,false);
    t.diagnostic(JSON.stringify({route:complete,status,noStore,feeBps:51,stress:r.status,reason:r.reason,canTrade:r.canTrade}));
  });
  await t.test('FN095 rejected invalid worker input and body size above 2 MiB have no result',async t=>{
    // The shared research size guard runs before the route-specific guard.
    for(const [input,expected] of [[{},422],[{payload:'x'.repeat(2*1024*1024)},200]]) {
      const {body,status}=await post(adaptive,input);
      assert.equal(status,expected);
      assert.equal(body.ok,false);
      assert.equal(Object.hasOwn(body,'result'),false);
      if(expected===200) assert.match(body.error,/研究请求超过2MB限制/);
      t.diagnostic(JSON.stringify({route:adaptive,status,reason:body.error,bytes:Buffer.byteLength(JSON.stringify(input)),ok:body.ok}));
    }
  });
  await t.test('FN095 WB122 stock-only archive has no qualifying decision or learning update',async t=>{
    const bytes=fs.readFileSync(path.join(root,'docs/validation/fayo-wb122-real-market-input-20261225.json'));
    const archiveSha=digest(bytes);
    assert.equal(archiveSha,'0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6');
    const a=JSON.parse(bytes), asOf=a.tradeDates.at(-1);
    const data={schemaVersion:1,source:'imported',version:'WB122',provider:a.provider,asOf,
      decisionAt:asOf+'T16:00:00+08:00',stocks:a.stocks};
    const {body,status,noStore}=await post(adaptive,data);
    assert.equal(status,200);
    assert.ok(noStore && body.ok);
    const r=body.result;
    assert.equal(r.canTrade,false);
    assert.equal(r.latest.ranking.length,24);
    assert.deepEqual(r.latest.ranking.map(s=>s.symbol).sort(),a.stocks.map(s=>s.symbol).sort());
    assert.ok(r.latest.ranking.every(s=>!s.eligible && s.gate.reasons.includes('MISSING_FOUR_INDEX_CONTEXT')));
    assert.equal(r.learning.autoUpdated,false);
    assert.equal(r.learning.liveRulesChanged,false);
    assert.ok(Object.values(r.learning.state).every(s=>s.samples===0));
    t.diagnostic(JSON.stringify({route:adaptive,status,noStore,archiveSha,asOf,stocks:r.latest.ranking.length,
      eligible:r.latest.ranking.filter(s=>s.eligible).length,market:r.market,learning:r.learning.state,
      autoUpdated:r.learning.autoUpdated,liveRulesChanged:r.learning.liveRulesChanged,canTrade:r.canTrade}));
  });
});
