'use strict';
// Original DTL80 61/73/76: finite synthetic scan-only workload, no notifier/account.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),{performance}=require('node:perf_hooks');
const ROOT=path.resolve(__dirname,'../../../..'),HERE=__dirname;
const NOW=Date.parse('2026-11-04T15:00:00+08:00'),BARS=61,MAX_HEAP_MIB=512,TIMEOUT_MS=55000;
const CASES=[...['up','down'].flatMap(direction=>[100,1000,5000].map(n=>({id:`${direction}-${n}`,direction,n,requireReal:false}))),
 {id:'up-1000-repeat',direction:'up',n:1000,requireReal:false,replicateOf:'up-1000'},
 {id:'strict-up-100',direction:'up',n:100,requireReal:true,control:'synthetic-rejected-by-real-feed-gate'}];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),digest=o=>sha(JSON.stringify(o));
const read=p=>fs.readFileSync(path.join(ROOT,p));
function implementation(){
 const files=[];
 function walk(relative){for(const name of fs.readdirSync(path.join(ROOT,relative)).sort()){
  const full=path.join(ROOT,relative,name),stat=fs.lstatSync(full);assert.equal(stat.isSymbolicLink(),false,'implementation symlink not admitted');
  if(stat.isDirectory())walk(path.posix.join(relative,name));else if(/\.(?:[cm]?js|json)$/.test(name))files.push(path.posix.join(relative,name));
 }}
 walk('V6_BO/src');walk('V6_BO/strategies');files.push('V6_BO/myrules.js','V6_BO/bazi.js');
 let bytes=0;const rows=files.sort().map(file=>{const body=read(file);bytes+=body.length;return {path:file,sha256:sha(body)};});
 return {fingerprint:digest(rows),fileCount:rows.length,totalBytes:bytes,scannerSha256:sha(read('V6_BO/src/strategy/universe-scanner.js')),strategyPackSha256:sha(read('V6_BO/strategies/a-share-strategy-pack.json'))};
}
function stocksFor(spec){
 const end=Date.UTC(2026,10,4),dates=Array.from({length:BARS},(_,i)=>new Date(end-(BARS-1-i)*86400000).toISOString().slice(0,10));
 const stocks=[];let barCount=0;const seenArrays=new WeakSet(),seenBars=new WeakSet(),symbols=new Set();
 for(let index=0;index<spec.n;index++){
  const symbol=String(600000+index),base=8+(index%100)/10,round=n=>Math.round(n*100)/100;
  const bars=dates.map((date,i)=>{
   const mid=round(base+i*.06);let open=mid,close=round(mid+.02),high=round(close+.12),low=round(open-.12),volume=1000000+(index%19)*1000;
   if(i===BARS-1){const previous=round(base+(i-1)*.06+.02),sign=spec.direction==='up'?1:-1;open=round(previous*(1+sign*.01));close=round(previous*(1+sign*.09));high=round(Math.max(open,close)+.02);low=round(Math.min(open,close)-.02);volume=10000000+(index%19)*1000;}
   const bar={date,open,high,low,close,volume,symbol,market:'main'};assert.equal(seenBars.has(bar),false);seenBars.add(bar);barCount++;return bar;
  });
  assert.equal(seenArrays.has(bars),false);seenArrays.add(bars);assert.equal(symbols.has(symbol),false);symbols.add(symbol);
  stocks.push({symbol,name:`明确合成${spec.direction==='up'?'上涨':'下跌'}${symbol}`,market:'main',bars,feed:{source:'simulated',timestamp:NOW}});
 }
 return {stocks,identity:{uniqueSymbols:symbols.size,distinctBarArrays:stocks.length,distinctBarObjects:barCount,sharedBarObjects:false}};
}
function inputHash(stocks,requireReal){const h=crypto.createHash('sha256');h.update('{"stocks":[');for(let i=0;i<stocks.length;i++){if(i)h.update(',');h.update(JSON.stringify(stocks[i]));}h.update(`],"now":${NOW},"maxAgeMs":900000,"requireReal":${requireReal}}`);return h.digest('hex');}
function project(scan){
 const count={},strategy={},playbooks={};
 const bump=(map,key)=>{map[key]=(map[key]||0)+1;};
 const items=scan.items.map(item=>{
  const strategies=(item.strategy?.strategies||[]).map(row=>{const id=row.strategyId||row.id||row.name||'unnamed-original-strategy';const state=strategy[id]||(strategy[id]={evaluated:0,passed:0});state.evaluated++;if(row.pass)state.passed++;return {id,pass:row.pass===true};});
  for(const row of item.strategy?.playbookAnalysis?.playbooks||[]){const id=row.id||row.name||'unnamed-original-playbook',state=playbooks[id]||(playbooks[id]={evaluated:0,candidate:0});state.evaluated++;if(row.status==='candidate')state.candidate++;}
  const patterns=(item.patterns?.matched||[]).map(row=>{bump(count,row.id);return {id:row.id,side:row.side,status:row.status};});
  return {symbol:item.symbol,usable:item.quality.usable,fresh:item.quality.fresh,simulated:item.quality.simulated,tradable:item.tradable,score:item.score,
   strategyPass:item.strategy?.pass??null,strategyConfigHash:item.strategy?.configHash??null,strategies,patterns,
   patternPositiveCount:item.patterns?.positiveCount??null,patternRiskCount:item.patterns?.riskCount??null,
   ladder:item.ladder?{eligible:item.ladder.eligible,stage:item.ladder.stage,reason:item.ladder.reason}:null};
 });
 const projection={asOf:scan.asOf,total:scan.total,eligible:scan.eligible,rejected:scan.rejected,simulated:scan.simulated,
  patternPoolCount:scan.patternPoolCount,patternPools:Object.fromEntries(Object.entries(scan.patternPools).map(([key,rows])=>[key,rows.map(r=>r.symbol)])),items};
 return {projection,counts:{total:scan.total,usable:scan.items.filter(r=>r.quality.usable).length,fresh:scan.items.filter(r=>r.quality.fresh).length,
  eligible:scan.eligible,rejected:scan.rejected,simulated:scan.simulated,strategyPasses:strategy,playbookCandidates:playbooks,matchedPatterns:count,
  patternPoolCount:scan.patternPoolCount,patternPoolSizes:Object.fromEntries(Object.entries(scan.patternPools).map(([key,rows])=>[key,rows.length]))}};
}
function child(id){
 delete process.env.V6_OPTIONAL_RESEARCH_FILE;
 const spec=CASES.find(c=>c.id===id);assert.ok(spec,'only predeclared cases admitted');
 const impl=implementation(),buildStart=performance.now(),{stocks,identity}=stocksFor(spec),fingerprint=inputHash(stocks,spec.requireReal),inputBuildElapsedMs=performance.now()-buildStart;
 const {scanUniverse}=require(path.join(ROOT,'V6_BO/src/strategy/universe-scanner'));
 const cpu=process.cpuUsage(),start=performance.now();
 const scan=scanUniverse({stocks,now:NOW,maxAgeMs:900000,requireReal:spec.requireReal});
 const scanElapsedMs=performance.now()-start,usage=process.cpuUsage(cpu),projected=project(scan);
 assert.equal(projected.counts.total,spec.n);assert.equal(scan.items.length,spec.n);
 if(spec.requireReal){assert.equal(projected.counts.usable,0);assert.equal(projected.counts.eligible,0);assert.equal(projected.counts.rejected,spec.n);}
 const rss=process.resourceUsage().maxRSS;
 return {case:spec,state:'completed-synthetic-scan-only',classification:'synthetic-data-not-historical-market',virtualNow:NOW,barsPerStock:BARS,
  inputIdentity:identity,inputFingerprint:fingerprint,implementation:impl,projectionFingerprint:digest(projected.projection),counts:projected.counts,
  metrics:{scanElapsedMs,inputBuildElapsedMs,cpuUserMs:usage.user/1000,cpuSystemMs:usage.system/1000,maxRssKiB:rss,maxRssScope:'sampled after scan/projection construction and before projection hashing/final output; observed child maximum through that point, not post-exit lifetime peak or scanner-only RSS'},
  environment:{node:process.version,platform:process.platform,arch:process.arch,execArgv:process.execArgv},optionalResearchFileUnset:true,
  canTrade:false,canNotify:false,verifiedLive:false,productionChanged:false};
}
function filename(runId,spec){return path.join(HERE,`scan-pressure-${runId}-${spec.id}.json`);}
function render(runId,records,plan){
 const rows=records.map(r=>r.state==='completed-synthetic-scan-only'?`|${r.case.id}|${r.counts.total}|${r.counts.usable}|${r.counts.eligible}|${r.counts.rejected}|${r.metrics.scanElapsedMs.toFixed(1)}|${(r.metrics.maxRssKiB/1024).toFixed(1)}|`:`|${r.case.id}|${r.case.n}|未完成|未完成|未完成|${r.failure.elapsedMs.toFixed(1)}（外层）|未知|`).join('\n');
 const repeat=records.find(r=>r.case.replicateOf),first=records.find(r=>r.case.id==='up-1000');
 const comparison=repeat&&first&&repeat.state===first.state&&first.state==='completed-synthetic-scan-only'?{state:repeat.inputFingerprint===first.inputFingerprint&&repeat.projectionFingerprint===first.projectionFingerprint?'matched':'mismatch-preserved',inputFingerprint:first.inputFingerprint,projectionFingerprint:first.projectionFingerprint,repeatProjectionFingerprint:repeat.projectionFingerprint}:{state:'not-comparable',reason:'one or both fixed cases did not complete'};
 const manifest={schemaVersion:1,scope:'DTL original80 61/73/76, scanner-only finite synthetic workload',runId,plan,records:records.map(r=>({case:r.case,state:r.state,path:path.basename(filename(runId,r.case)),sha256:sha(fs.readFileSync(filename(runId,r.case)))})),replication:comparison,
  limits:{maxOldSpaceSizeMiB:MAX_HEAP_MIB,outerTimeoutMs:TIMEOUT_MS,caseRetries:0},network:'existing deny-network-connect kernel filter on each child; optional research file unset',measurementClarification:'RSS sampled after scan/projection construction, before projection hashing/final output; not a post-exit lifetime peak or scanner-only RSS',
  limitations:['not notification flood, account, queue, production process or historical replay','only this machine/Node/load sample; no production maximum capacity certified','61 synthetic calendar-day bars, not actual exchange sessions; RPS120 is not supported by this window','formal simulated provenance remains; no strategy/filter thresholds changed; zero actual matches retained'],canTrade:false,canNotify:false,verifiedLive:false};
 const target=path.join(HERE,`scan-pressure-${runId}-summary.json`);fs.writeFileSync(target,JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
 const md=`# 原扫描器在合成集中涨跌中的有限压力样本\n\n本次仅复用真实scanUniverse，未替换正式策略或降低条件。行情明确为simulated，虚拟时间固定2026-11-04 15:00（上海）。每股61个独立bar对象、唯一标识；最后一根相对前收约±9%，并有合成放量。日期是构造的自然日序列，不冒充历史交易日。既有16只磁盘缓存基准保留，本次没有重跑它。\n\n|情景|证券数|数据可用|原扫描eligible|质量拒绝|扫描毫秒|RSS采样峰值MiB|\n|---|---:|---:|---:|---:|---:|---:|\n${rows}\n\n每个主情景只跑一次；up-1000-repeat专用于同输入投影复现，状态：**${comparison.state}**。耗时/RSS不进入结果投影hash；这是一次复现对照，不是性能均值或真实策略效果。strict-up-100使用同样合成来源但requireReal=true，按原真实行情门禁验证拒绝。原策略、战法和形态实际触发计数在各case JSON的counts中，零命中保留；仅覆盖该原扫描入口，不代表全部生产策略。\n\n每个子进程显式--max-old-space-size=512，外层55秒后终止，内核禁止新连接/数据报，unset可选研究文件。512MiB是V8 old-space参数，不是整个进程RSS承诺；RSS在scan与投影对象构建后、投影hash及最终输出前采样，含输入/源码摘要，不是退出后完整生命周期峰值。超时/OOM/失败会保存signal/退出码/错误并停止该case，无自动重试、无虚构耗时或结果。\n\n[结构化回执](scan-pressure-${runId}-summary.json)记录输入、原实现、投影及文件摘要、环境、资源和全部失败。只扫描、不采集、不通知、不接账户，不证明通知洪峰、全系统最大承载或原61全部验收。61根不能提供RPS120统计；模拟来源的牛形态即使匹配也不冒充真实正式池准入。\n\n复现须选择新的run-id保留旧结果，或只显式选一个预声明case；工具不会覆盖已有记录。\n\n\`\`\`sh\nnode V6_BO/docs/validation/digital-twin-20261211/scan-pressure.cjs --run-id another-run\nnode V6_BO/docs/validation/digital-twin-20261211/scan-pressure.cjs --run-id one-case --case up-1000\n\`\`\`\n\n未改核心、策略、费用、UI、生产或原容量研究。该数据纯合成，不用于市场分类、收益、真实成交或策略晋级；零新增费用。\n`;
 fs.writeFileSync(path.join(HERE,`scan-pressure-${runId}.md`),md,{flag:'wx'});
 return manifest;
}
function main(args){
 if(args[0]==='--case-child'){assert.equal(args.length,2);process.stdout.write(JSON.stringify(child(args[1]))+'\n');return;}
 let runId='baseline',selected=null;
 for(let i=0;i<args.length;i++){if(args[i]==='--run-id'&&args[i+1])runId=args[++i];else if(args[i]==='--case'&&args[i+1])selected=args[++i];else throw Error('use --run-id unique-id [--case predeclared-id]');}
 assert.match(runId,/^[a-zA-Z0-9][a-zA-Z0-9-]{0,39}$/);if(selected)assert.ok(CASES.some(c=>c.id===selected));
 const cases=selected?CASES.filter(c=>c.id===selected):CASES,plan={version:'dtl80-finite-scanner-pressure-v1',cases,virtualNow:NOW,barsPerStock:BARS,implementation:implementation(),driverSha256:sha(fs.readFileSync(__filename)),fixture:'existing feed-scan-backtest shape plus explicit unique synthetic owners and last-bar concentrated +/-9% movement',seed:{state:'not-applicable',reason:'fully deterministic construction; no random draws'}};
 for(const spec of cases)assert.equal(fs.existsSync(filename(runId,spec)),false,'existing evidence must not be overwritten or retried implicitly');
 const records=[];
 for(const spec of cases){
  const env={...process.env};delete env.V6_OPTIONAL_RESEARCH_FILE;
  const started=performance.now(),proc=spawnSync('python3',[path.join(ROOT,'V6_BO/tests/helpers/deny-network-connect.py'),process.execPath,`--max-old-space-size=${MAX_HEAP_MIB}`,__filename,'--case-child',spec.id],{cwd:ROOT,env,encoding:'utf8',timeout:TIMEOUT_MS,killSignal:'SIGKILL',maxBuffer:4*1024*1024});
  let record;
  if(proc.status===0&&!proc.error){try{record=JSON.parse(proc.stdout);assert.equal(record.implementation.fingerprint,plan.implementation.fingerprint);}catch(error){record={case:spec,state:'failed-preserved',failure:{elapsedMs:performance.now()-started,message:error.message,stdout:proc.stdout.slice(-4000)}};}}
  else record={case:spec,state:'failed-preserved',failure:{elapsedMs:performance.now()-started,exitCode:proc.status,signal:proc.signal,errorCode:proc.error?.code??null,message:proc.error?.message??null,stderr:proc.stderr?.slice(-12000)??'',stdout:proc.stdout?.slice(-4000)??''}};
  fs.writeFileSync(filename(runId,spec),JSON.stringify(record,null,2)+'\n',{flag:'wx'});records.push(record);
  console.log(JSON.stringify({case:spec.id,state:record.state,elapsedMs:record.metrics?.scanElapsedMs??record.failure.elapsedMs,maxRssKiB:record.metrics?.maxRssKiB??null,total:record.counts?.total??null,eligible:record.counts?.eligible??null}));
 }
 assert.equal(implementation().fingerprint,plan.implementation.fingerprint,'original program changed during experiment');
 const manifest=render(runId,records,plan);console.log(JSON.stringify({summary:`scan-pressure-${runId}-summary.json`,completed:records.filter(r=>r.state==='completed-synthetic-scan-only').length,failed:records.filter(r=>r.state!=='completed-synthetic-scan-only').length,replication:manifest.replication.state}));
}
if(require.main===module){try{main(process.argv.slice(2));}catch(error){console.error(error.stack||error.message);process.exitCode=1;}}
module.exports={stocksFor,project,implementation,CASES};
