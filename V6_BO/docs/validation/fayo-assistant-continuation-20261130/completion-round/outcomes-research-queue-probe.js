'use strict';

const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const assert=require('node:assert/strict'),Module=require('node:module'),{createHash}=require('node:crypto');
const root='/workspace/scratch/0b55d9319a70/v6-stock-system/V6_BO';
const source=fs.readFileSync(path.join(root,'server.js'),'utf8');
const fixtureFile=path.join(root,'tests/assistant-review-producer.test.js');
const fixtureSource=fs.readFileSync(fixtureFile,'utf8');
const cut=fixtureSource.indexOf("const paths=['automatic'");assert.ok(cut>0);
const loaded=new Module(fixtureFile,module);loaded.filename=fixtureFile;loaded.paths=Module._nodeModulePaths(path.dirname(fixtureFile));
loaded._compile(fixtureSource.slice(0,cut)+'\nmodule.exports={fixture};',fixtureFile);
const {fixture}=loaded.exports;
const date='20261130',stamp=time=>Date.parse('2026-11-30T'+time+':00+08:00');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);}
const entries=section('function researchNotificationOptions(', '// Durable market-only view:');
const start=source.indexOf('  let _outcomesBusy = false;'),end=source.indexOf('\n  }, 60000);',start)+'\n  }, 60000);'.length;
assert.ok(start>=0&&end>start);
const roots=[],results=[];
function prepare({enabled=true,accepted=true}={}){
  const f=fixture({preferences:{enabled},now:stamp('17:00')}),dir=fs.mkdtempSync(path.join(os.tmpdir(),'outcomes-real-queue-review-'));
  roots.push(dir);fs.mkdirSync(path.join(dir,'.kline_cache'));
  const log=status=>JSON.stringify([{ts:stamp('10:00'),status,title:'原入选股票提醒',codes:['600000']}]);
  fs.writeFileSync(path.join(dir,'pushlog.json'),log(accepted?'gateway-accepted':'⚠️ 送达结果未知(私密)'));
  fs.writeFileSync(path.join(dir,'.kline_cache/600000.json'),JSON.stringify({src:'isolated-original-cache',rows:[{
    code:'600000',date,close:10,pct:2,receivedAt:stamp('15:01'),isLimitUp:false}]}));
  Object.assign(f.c,{fs,path,__dirname:dir,outcomesReportSentDate:null});f.c.process.env.V6_PUSH_OUTCOME_ROOT=dir;
  vm.runInContext(entries+'\n'+source.slice(start,end),f.c);
  const tick=f.timers.at(-1);assert.equal(tick.ms,60000);
  return Object.assign(f,{dir,file:path.join(dir,'learn_pushed_outcomes_review.json'),tick:async()=>{await tick.callback();await f.settle();},
    accept:()=>fs.writeFileSync(path.join(dir,'pushlog.json'),log('gateway-accepted'))});
}
(async()=>{
  try{
    {
      const f=prepare({enabled:false}),input=fs.readFileSync(path.join(f.dir,'pushlog.json'));
      await f.tick();await f.dispatch();assert.equal(f.sent.length,0);assert.equal(f.c.outcomesReportSentDate,null);
      const raw=fs.readFileSync(f.file),saved=JSON.parse(raw);assert.equal(saved.samples.length,1);assert.equal(saved.schemaVersion,2);
      assert.equal(saved.samples[0].outcomeReceivedAt,stamp('15:01'));assert.equal(saved.sourceVerified,undefined);assert.equal(saved.trainEligible,false);
      f.S.config.investmentAssistant.enabled=true;f.now+=60000;await f.tick();await f.dispatch();
      assert.equal(f.sent.length,1);assert.match(f.sent[0],/当日 1 只证券收盘观测/);assert.equal(f.publicSent.length,0);assert.equal(f.quota.total,0);
      assert.equal(f.c.outcomesReportSentDate,date);assert.deepEqual(fs.readFileSync(f.file),raw);assert.deepEqual(fs.readFileSync(path.join(f.dir,'pushlog.json')),input);
      results.push({case:'disabled-still-generates-then-enable-original-private-queue',ok:true,generatedSamples:1,gatewayCalls:1,ordinaryQuota:0,rewrite:false});
    }
    {
      const f=prepare();await f.tick();fs.writeFileSync(f.file+'.lock','independent-writer');await f.dispatch();
      assert.equal(f.sent.length,0);assert.equal(fs.readFileSync(f.file+'.lock','utf8'),'independent-writer');assert.equal(f.publicSent.length,0);
      assert.equal(f.c.outcomesReportSentDate,date,'an already admitted original daily reservation is retained');
      results.push({case:'writer-lock-after-admission-blocks-real-private-queue',ok:true,gatewayCalls:0,writerLockPreserved:true,dailyReservationRetained:true});
    }
    {
      const f=prepare({accepted:false});await f.tick();f.now+=60000;await f.tick();await f.dispatch();
      assert.equal(fs.existsSync(f.file),false);assert.equal(f.sent.length,0);assert.equal(fs.existsSync(f.file+'.lock'),false);
      f.accept();f.now+=60000;await f.tick();await f.dispatch();
      assert.equal(f.sent.length,1);assert.equal(JSON.parse(fs.readFileSync(f.file,'utf8')).samples[0].outcomeReceivedAt,stamp('15:01'));
      results.push({case:'zero-accepted-samples-preserve-no-file-then-real-receipt-recovers',ok:true,gatewayCalls:1,originalReceiptPreserved:true});
    }
    {
      const f=prepare();f.transport={ok:false,msg:'送达结果未知：socket timeout'};await f.tick();await f.dispatch();
      f.now+=60000;await f.tick();await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.publicSent.length,0);
      assert.equal(f.c.outcomesReportSentDate,date);assert.equal(f.queues.reduce((n,q)=>n+q.stats().retried,0),0);assert.deepEqual(f.releases,[]);
      results.push({case:'unknown-original-gateway-result-is-not-retried-or-released',ok:true,gatewayCalls:1,queueRetries:0});
    }
    for(const kind of ['learn','missed']){
      const f=prepare();Object.assign(f.c,{KLINE_CACHE:path.join(f.dir,'.kline_cache'),_kbfProg:{day:date,scanned:1,added:1,fail:0},
        laDb:()=>({n:10}),zpDb:()=>({n:3}),empTable:()=>({}),bigMoneyStats:()=>null,similarStats:()=>null,trendStats:()=>null,
        loadAuctionLog:()=>[],_secSurgeFired:new Set(),learnReportSentDate:null,
        readJsonSafe:file=>{try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch(error){if(error.code==='ENOENT')return null;throw error;}}});
      f.S.stocks=[{code:'000001',name:'原复盘证券',price:10,preClose:9,pct:10,open:9,turnover:1}];f.S.ztSentLog=[];
      vm.runInContext(section('function atomicWrite(file, text, onFailure) {','// ⛔ 落盘失败统一留痕')+'\n'+
        section('const LEARN_MISSED_FILE =',"setInterval(guard('learnMissed'"),f.c);
      if(kind==='learn')f.c.pushLearnReport();else f.c.learnMissedSeals();
      await f.dispatch();assert.equal(f.sent.length,1,kind);assert.equal(f.publicSent.length,0);assert.equal(f.quota.total,0);
      if(kind==='missed')assert.equal(JSON.parse(fs.readFileSync(path.join(f.dir,'learn_missed_seals.json'),'utf8')).days.length,1);
      results.push({case:kind+'-original-producer-reaches-original-private-queue',ok:true,gatewayCalls:1,ordinaryQuota:0});
    }
    const report={checkedAt:new Date().toISOString(),root,kind:'independent actual server generator + strict reader + real pushAll + original private queue; isolated gateway and files',
      files:['server.js','scripts/pushed-outcome-review.js','src/server/assistant-research-producer.js'].map(file=>({file,sha256:digest(fs.readFileSync(path.join(root,file)))})),
      relevantServerSectionSha256:digest(entries+'\n'+source.slice(start,end)),tests:results.length,pass:results.filter(r=>r.ok).length,results,realMessagesSent:false};
    fs.writeFileSync('/workspace/scratch/0b55d9319a70/validation/producer-review/outcomes-research-queue-review.json',JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report,null,2));
  }finally{for(const dir of roots)fs.rmSync(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
