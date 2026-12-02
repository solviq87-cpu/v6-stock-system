'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const root = path.resolve(process.argv[2]);
const v6 = path.join(root, 'V6_BO');
const {createFixture} = require(path.join(v6,'tests/helpers/v6-studio-fixture'));
const {workbook} = require(path.join(v6,'tests/helpers/stock-workbook-fixture'));
const read = file => fs.readFileSync(file,'utf8');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const started = new Date().toISOString();
assert.deepEqual(Object.keys(os.networkInterfaces()),['lo'],'requires network namespace with loopback only');
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-functional-'));
process.env.RELEASE_BOX = path.join(dir,'box');
process.env.RELEASE_LIST_DIR = path.join(dir,'boards');
process.env.CHANGES_STATE_FILE = path.join(dir,'changes.json');
fs.mkdirSync(process.env.RELEASE_BOX);
const requestFile = 'fixture-row.md';
fs.writeFileSync(path.join(process.env.RELEASE_BOX,requestFile),'- 状态：pending\n- 改动摘要：隔离功能验收\n');
const source = read(path.join(v6,'server.js'));
const anchor = 'let _quantPicksCache = { ts: 0, data: null, busy: false };';
assert.equal(source.split(anchor).length,2);
const seed = `
// Optional external flow intake is explicitly empty in this stock/K-line fixture.
em.fetchBatchFlowEM=async()=>[];
S.candidatePool=[{code:'600000',name:'isolated reference',strategy:'十四条选股',price:10},{code:'600000',strategy:'rule14',price:10},{code:'600001',strategy:'GPT五策略',price:11}];
Object.assign(S,{marketBreadthScore:60,indexTrendScore:65,marketVolumeScore:62,sentimentScore:61,volatilityScore:41,marketRiskScore:30});
`;
const cases = {};
async function test(id,scope,fn){
  try {const details=await fn();cases[id]={passed:true,scope,details};}
  catch(error){cases[id]={passed:false,scope,error:String(error.stack).split('\n').slice(0,4).join('\n').slice(0,450)};}
}
async function main(){
  const f=await createFixture({count:3,serverSource:source.replace(anchor,anchor+seed)});
  const get=async(url,token=f.token)=>(await f.request(url,'GET',null,token)).body;
  const post=async(url,data,token=f.token)=>(await f.request(url,'POST',data,token)).body;
  const yes=b=>{assert.equal(b?.ok,true,b?.error);return b;};
  try {
    const code=f.stocks[0].code;
    const date=f.rows.at(-8).date;
    const day=date.replaceAll('-','');
    await test('search','local HTTP, seeded market snapshot',async()=>{
      const hit=yes(await get('/api/search?q=600000')).items;assert.equal(hit.length,1);assert.deepEqual(hit[0],{code,name:f.stocks[0].name,price:10.4,pct:4});
      assert.deepEqual(yes(await get('/api/search?q=absent-fixture')).items,[]);return {matched:1,absent:0};
    });
    await test('kline','local HTTP, paged injected bars',async()=>{
      const b=yes(await get('/api/kline?code='+code+'&n=20'));assert.equal(b.rows.length,20);
      const old=yes(await get('/api/kline?code='+code+'&n=20&end='+b.nextEnd));assert.ok(old.rows.at(-1).date<b.rows[0].date);
      assert.equal(b.rows.at(-1).close,10.4);return {pageRows:20,olderLast:old.rows.at(-1).date,first:b.rows[0].date};
    });
    await test('analyze','local HTTP, average independently calculated',async()=>{
      const b=yes(await get('/api/analyze?code='+code));assert.equal(b.code,code);assert.equal(b.price,10.4);
      assert.ok(Math.abs(b.ma.ma5-f.rows.slice(-5).reduce((a,x)=>a+x.close,0)/5)<1e-9);return {code,ma5:b.ma.ma5};
    });
    await test('marks','local HTTP, historical focus and private projection',async()=>{
      const b=yes(await get('/api/kline-marks?code='+code+'&date='+day,f.viewerToken));
      assert.equal(b.asOf,date);assert.ok(b.focus);assert.equal(b.flow,null);assert.equal(b.canSeePaper,false);assert.equal(b.paper,undefined);return {date:b.asOf,canSeePaper:false};
    });
    fs.writeFileSync(path.join(f.tmp,'auction_log.json'),JSON.stringify([{code,date:day,name:'synthetic-auction',score:88}]));
    await test('auctionLog','local HTTP, seeded original auction archive',async()=>{
      const b=yes(await get('/api/auction-log'));assert.equal(b.count,1);assert.equal(b.items[0].date,day);assert.equal(b.items[0].score,88);assert.ok(b.items[0].outcome);return {rows:b.count,day};
    });
    await test('auctionReview','local HTTP, event joined to its archived candle',async()=>{
      const b=yes(await get('/api/auction-review?code='+code+'&date='+day));assert.equal(b.signal.score,88);assert.deepEqual(b.sigDay,{date:day,open:10,high:10.6,low:9.9,close:10,volume:200000});return {code,day,close:b.sigDay.close};
    });
    await test('strategyStats','local HTTP, explicitly attributed duplicate fixture',async()=>{
      const b=await get('/api/reference-strategy-stats');assert.equal(b.items.rule14.count,1);assert.equal(b.items.rule14.attributedRows,2);assert.equal(b.items.gpt.count,1);return {distinct14:1,rows14:2,gpt:1};
    });
    await test('strategyDashboard','local HTTP, seeded market and candidate inputs',async()=>{
      const b=await get('/api/strategy/dashboard');assert.equal(b.evidence.candidateRows,3);assert.ok(b.items.some(x=>x.code===code&&Number.isFinite(x.finalScore)));assert.deepEqual(b.evidence.missing,[]);return {candidates:3,returned:b.items.length,regime:b.regime};
    });
    let completed;
    await test('backtestStart','local HTTP, original asynchronous engine',async()=>{
      assert.equal((await get('/api/backtest/result')).empty,true);assert.equal((await post('/api/backtest',{})).pending,true);
      for(let n=0;n<40;n++){completed=await get('/api/backtest/result');if(completed.pending===false)break;await new Promise(r=>setTimeout(r,100));}
      assert.equal(completed.pending,false);assert.equal(completed.股票数,3);assert.ok(completed.recordedAt>=Date.parse(started));return {universe:3,samples:completed.总样本};
    });
    await test('backtestRead','local HTTP, read completed run as viewer',async()=>{
      const b=await get('/api/backtest/result',f.viewerToken);assert.ok(Number.isInteger(b.总样本));assert.equal(b.股票数,3);assert.equal(b.recordedAt,completed.recordedAt);return {rows:b.总样本,recordedAt:b.recordedAt};
    });
    await test('online','local HTTP, active fixture session list',async()=>{
      const stream=await new Promise((resolve,reject)=>{
        const request=http.get({host:'127.0.0.1',port:f.port,path:'/api/stream',headers:{Authorization:'Bearer '+f.token}},res=>{
          if(!res.headers['content-type']?.includes('text/event-stream')){res.destroy();return reject(Error('expected isolated editor stream'));}
          res.once('data',()=>resolve(res));
        }); request.on('error',reject);request.setTimeout(3000,()=>request.destroy(Error('isolated stream timeout')));
      });
      let b;try{b=yes(await get('/api/devices'));} finally{stream.destroy();}
      assert.ok(b.edit>=1);assert.equal(b.edit,b.items.filter(x=>x.role==='edit').length);assert.equal(b.ips,new Set(b.items.map(x=>x.ip||'未知')).size);return {edit:b.edit,groupCount:b.groups.length};
    });
    const edit='public/nova/market.js',disk=path.join(f.tmp,edit),prior=read(disk),marker='\n// isolated harmless verification of source retention\n';
    await test('source','local HTTP, compare exact bytes with disposable source',async()=>{
      const b=yes(await get('/api/source?file='+edit));assert.equal(b.content,prior);return {file:edit,sha256:hash(prior)};
    });
    await test('sourceSave','local HTTP, read back change and exact backup in disposable clone',async()=>{
      yes(await post('/api/source',{file:edit,content:prior+marker}));assert.equal(read(disk+'.bak'),prior);
      assert.equal(yes(await get('/api/source?file='+edit)).content,prior+marker);return {file:edit,backup:hash(prior),updated:hash(read(disk))};
    });
    await test('sourceAll','local HTTP, export includes exact changed public text',async()=>{
      const b=yes(await get('/api/source-all'));assert.equal(b.size,b.source.length);assert.ok(b.source.includes(prior+marker));assert.ok(!b.source.includes('source: access.json '));return {bytes:Buffer.byteLength(b.source),filesListed:b.count};
    });
    await test('releaseRequests','local HTTP, reads isolated pending file',async()=>{
      const b=yes(await get('/api/release/requests'));assert.equal(b.count,1);assert.equal(b.requests[0].file,requestFile);assert.equal(b.requests[0].status,'pending');return {count:1,status:'pending'};
    });
    await test('releaseUpdate','local HTTP, confirm synthetic row and verify archive',async()=>{
      const b=yes(await post('/api/release/update',{file:requestFile,stage:'confirmed',detail:'local verification'}));assert.equal(b.stage,'confirmed');
      const r=yes(await get('/api/release/requests')).requests[0];assert.equal(r.status,'confirmed');assert.ok(r.events.length);assert.match(read(path.join(process.env.RELEASE_BOX,requestFile)),/状态：confirmed/);return {stage:r.status,timeline:r.events.length};
    });
    await test('releasePublish','local primary, queues synthetic file with no consumer or release',async()=>{
      const payload={files:[requestFile]};assert.equal(yes(await post('/api/release/publish',payload)).queued,true);
      const second=yes(await post('/api/release/publish',payload));assert.equal(second.dedup,true);
      const queue=path.join(f.tmp,'release_command.d'),files=fs.readdirSync(queue);assert.equal(files.length,1);
      const cmd=JSON.parse(read(path.join(queue,files[0])));assert.equal(cmd.status,'pending');assert.deepEqual(cmd.files,payload.files);return {admitted:1,repeated:0,executed:0};
    });
    await test('pendingList','local HTTP, correlate newly requested viewer with pending list',async()=>{
      const pending=await post('/api/lock/unlock',{role:'view',password:f.password+'-viewer',fp:'functional-pending',name:'synthetic pending'},'');
      assert.equal(pending.pending,true);const b=yes(await post('/api/lock/pending-list',{}));
      const item=b.list.find(x=>x.req===pending.req);assert.ok(item);assert.equal(item.name,'synthetic pending');return {listed:true,stats:b.stats.pending};
    });
    await test('workbook','local HTTP, synthetic XLSX through Python importer',async()=>{
      const base64=workbook({sheets:[{name:'验证',rows:[['代码','名称'],['000001','测试甲'],['600001','测试乙'],['000001','测试甲']]}]}).toString('base64');
      const r=yes(await post('/api/research/import-workbook',{base64})).result;assert.deepEqual(r.preview.items.map(x=>x.code),['000001','600001']);assert.equal(r.preview.duplicates.length,1);assert.equal(r.persisted,false);return {rows:2,duplicates:1,persisted:false};
    });
    const bars=Array.from({length:65},(_,i)=>{const p=10+i*.03;return {date:new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10),open:p,high:p+.2,low:p-.2,close:p+.05,volume:100000,amount:1000000};});
    const history={source:'fixture',asOf:bars.at(-1).date,stocks:[{symbol:code,market:'main',volumeUnit:'shares',bars}]};
    await test('nativeDaily','local HTTP, 65 synthetic bars consumed by four native research rules',async()=>{
      const r=yes(await post('/api/reference-strategy-research',{history})).research;assert.equal(r.details.length,65);assert.equal(r.coverage.python.unknown,65);assert.equal(r.canTrade,false);return {days:65,systems:Object.keys(r.coverage),pythonUnknown:65};
    });
    await test('complete','local HTTP, run research worker and reconcile derived paper and backtest books',async()=>{
      const r=yes(await post('/api/research/complete-run',{history})).result;assert.equal(r.reconciliation.paper.balanced,true);assert.equal(r.reconciliation.backtest.balanced,true);assert.equal(r.verifiedLive,false);assert.equal(r.strategies.details.length,65);return {balancedLedgers:2,days:65};
    });
    await test('historicalPaper','local HTTP, advance private synthetic session, read hash, replay idempotently',async()=>{
      const url='/api/research/paper-account',accountId='fixture-history';const before=yes(await get(url+'?accountId='+accountId));assert.equal(before.empty,true);
      const payload={action:'append',accountId,history};const b=yes(await post(url,payload));assert.ok(b.updated);assert.equal(b.reconciliation.balanced,true);
      const again=yes(await post(url,payload));assert.equal(again.updated,false);const latest=yes(await post(url,{action:'read',accountId}));assert.equal(latest.account.reportHash,b.account.reportHash);return {revision:b.account.revision,duplicateUpdated:false,reportHash:b.account.reportHash};
    });
    await test('observedRegime','local HTTP, supplied synthetic breadth retained descriptively and excluded from decision',async()=>{
      const date='2026-11-05',scores={indexTrendScore:65,marketVolumeScore:60,riskScore:20,volatilityScore:30,sentimentScore:70};
      const snapshot={date,source:'synthetic-breadth',universeSize:4,stocks:[2,1,-1,0].map((pctChange,i)=>({code:String(600000+i),pctChange}))};
      const r=yes(await post('/api/research/observed-regime',{snapshot,scores,scoreSource:'synthetic-index',scoreDate:date})).analysis;
      assert.equal(r.usable,false);assert.equal(r.regime,null);assert.equal(r.breadth.decisionUsable,false);assert.equal(r.breadth.up,2);assert.equal(r.breadth.down,1);assert.equal(r.breadth.flat,1);return {up:2,down:1,flat:1,regime:r.regime};
    });
    await test('ruleComparison','local HTTP, independent condition boundaries',async()=>{
      const r=yes(await post('/api/research/rule-comparison',{scores:{trendScore:60,relativeStrengthScore:59}})).analysis;
      assert.deepEqual(r.systems.gpt[0].rules.map(x=>x.status),['pass','fail','unknown']);assert.equal(r.rankingModified,false);return {gptRuleStatuses:['pass','fail','unknown'],rankingModified:false};
    });
    await test('strategy36Catalog','local HTTP, unique rules and scope',async()=>{
      const c=yes(await get('/api/research/strategy36')).catalog;assert.equal(new Set(c.strategies.map(x=>x.id)).size,36);assert.ok(c.strategies.every(x=>Array.isArray(x.rules)));assert.equal(c.canTrade,false);return {unique:36};
    });
    await test('strategy36Evaluate','local HTTP, stable missing-evidence boundary on empty stock facts',async()=>{
      const r=yes(await post('/api/research/strategy36',{stock:{code},asOf:Date.now()})).result;assert.equal(r.matched,0);assert.equal(r.canNotify,false);return {matched:0,canNotify:false};
    });
  } finally {await f.close();}
}
main().then(()=>{
  const rev=cp.execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
  console.log(JSON.stringify({head:rev,serverSha256:hash(source),started,ended:new Date().toISOString(),network:'loopback-only',cases},null,2));
  if(Object.values(cases).some(x=>!x.passed))process.exitCode=1;
}).catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
