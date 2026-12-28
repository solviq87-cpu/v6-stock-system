import versions from './versioned-source.cjs';
// WB-115: dated-market-coverage.js 的 compareDatedRosters / auditDatedMarket
// 在全仓零字面消费者。本测试驱动真实 CLI 执行链 scripts/audit-archived-funds.js
// 的 --compare-dated / --audit-dated，验证既有严格门原样透传、既有 --import/--day
// 逐字不变，并锁定诊断闭包与四名单。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {execFileSync,spawnSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url);
const ROOT=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
const CLI=path.join(ROOT,'scripts/audit-archived-funds.js');
const SOURCE=fs.readFileSync(CLI,'utf8');
const {diagnosticImplementationManifest,SEEDS}=require(path.join(ROOT,'src/core/evolution-diagnostic-version'));
const {buildSignalRuleSourceManifest}=require(path.join(ROOT,'src/core/signal-rule-manifest'));
const {compareDatedRosters,auditDatedMarket}=require(path.join(ROOT,'src/core/dated-market-coverage'));
const HEAD='47f7ef079682fb5494a70ee4e1a61821e15c4852';
const FROM='2026-12-10',TO='2026-12-11',ASOF=Date.parse(TO+'T10:00:00+08:00');
const sha=x=>createHash('sha256').update(x).digest('hex');
const FLAGS={researchOnly:true,canTrade:false,canNotify:false,productionWeightsChanged:false};
const row={code:'600000',quoteSource:'tencent',quoteAt:ASOF-15000,receivedAt:ASOF,price:10,volume:500,pct:0,priceBasis:'unadjusted'};
const QUOTES=[row,{...row,code:'920001',quoteAt:ASOF-15001},{...row,code:'000001'},{...row,code:'000001'}];
const coverage={schemaVersion:1,provider:'eastmoney',startedAt:ASOF-500,finishedAt:ASOF-400,
 status:'unavailable',requested:1,returned:0,observedMetricRows:0,completeTodayRows:0,
 originalTimeKnownRows:0,currentUseCertified:false,
 batches:[{index:0,codes:['600000'],attempts:1,returned:0,reasonCode:'SOURCE_RESTRICTED',
  missingCodes:['600000'],incompleteTodayCodes:[]}]};
const FUNDS={eligible:['600000'],rows:[],coverage};

function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'wb115-dated-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const day of [FROM,TO]){
  const dir=path.join(root,day);fs.mkdirSync(dir);
  const receivedAt=Date.parse(day+'T09:00:00+08:00');
  const sources=['sse-main','sse-star','szse','szse-meta','bse'].map(label=>{
   const raw=label==='bse'?'null([{"number":0,"totalPages":1}]);':'archive';
   fs.writeFileSync(path.join(dir,label+'.gz'),gzipSync(raw));
   return {label,receivedAt:new Date(receivedAt).toISOString(),sha256:sha(raw)};
  });
  const securities={'600000':['沪市主板',day===FROM?'原名':'新名',FROM],'688001':['科创板','乙',FROM],
   '000001':['深市主板','丙',FROM],'300001':['创业板','丁',FROM],'920001':['北交所','戊',FROM]};
  if(day===FROM)securities['600001']=['沪市主板','仅历史',FROM];
  const securitiesSha256=sha(JSON.stringify(Object.keys(securities).sort().map(c=>[c,securities[c]])));
  fs.writeFileSync(path.join(dir,'roster.json'),JSON.stringify({schema:1,day,receivedAt,sources,securities,securitiesSha256}));
 }
 const run=(...args)=>spawnSync(process.execPath,[CLI,root,...args],{encoding:'utf8'});
 const ok=(...args)=>{
  const r=run(...args);
  assert.equal(r.status,0,JSON.stringify(args)+' '+(r.stderr||''));
  return JSON.parse(r.stdout);
 };
 const bad=(...args)=>{
  const r=run(...args);
  assert.notEqual(r.status,0,JSON.stringify(args)+' 应当 fail-closed');
  assert.equal(r.stdout,'','失败不得输出 JSON 或补零 '+JSON.stringify(args));
  return (r.stderr||'').trim();
 };
 return {root,run,ok,bad};
}

test('WB115-01 真实 CLI 链：--compare-dated 接进 compareDatedRosters 且严格门原样透传',t=>{
 const f=fixture(t);
 assert.match(SOURCE,/const \{compareDatedRosters,auditDatedMarket\}=require\('\.\.\/src\/core\/dated-market-coverage'\);/);
 const direct=compareDatedRosters({root:f.root,from:FROM,to:TO,asOf:ASOF});
 const out=f.ok('--compare-dated',FROM,TO,String(ASOF));
 assert.deepEqual(out,direct,'CLI 输出与 compareDatedRosters 逐字一致');
 assert.equal(out.status,'observed');
 assert.equal(out.verifiedExternal,false);
 for(const [k,v] of Object.entries(FLAGS))assert.equal(out[k],v,k);
 assert.equal(out.changes.find(x=>x.code==='600001').observation,'absent');
 assert.equal(out.changes.find(x=>x.code==='600000').before.name,'原名');
 assert.equal(out.changes.find(x=>x.code==='600000').observation,'metadata-change');
 assert.equal(out.knownAt,Math.max(Date.parse(FROM+'T09:00:00+08:00'),Date.parse(TO+'T09:00:00+08:00')));
 assert.deepEqual(out.snapshots.map(s=>s.size),[6,5]);
 assert.equal(typeof out.snapshots[0].hash,'string');
 assert.equal(out.snapshots[0].hash.length,64);
 assert.equal(out.canTrade,false);
 // 与既有 tests/dated-market-coverage.test.js:28-32 的同源合同一致
 assert.deepEqual(f.ok('--compare-dated',FROM,TO,String(ASOF-7200000)).missing,[TO]);
});

test('WB115-02 真实 CLI 链：--audit-dated 接进 auditDatedMarket，reconcile/quoteObservationView/barOwnersMatch 与 FLAGS 原样透传',t=>{
 const f=fixture(t);
 const direct=auditDatedMarket({root:f.root,asOf:ASOF,quotes:QUOTES});
 const out=f.ok('--audit-dated',String(ASOF),JSON.stringify(QUOTES));
 assert.deepEqual(out,direct,'CLI 输出与 auditDatedMarket 逐字一致');
 assert.equal(out.status,'observed');
 assert.equal(out.scope.listed,5);
 assert.equal(out.scope.matched,3);
 assert.deepEqual(out.scope.missing,['300001','688001']);
 assert.equal(out.scope.sha256.length,64);
 assert.equal(out.totals['沪市主板'].recent,1);
 assert.equal(out.totals['北交所'].recent,0);
 assert.equal(out.datedBreadth.flat,2);
 assert.equal(out.datedBreadth.conflict,1);
 assert.equal(out.gaps.length,4);
 assert.equal(out.gaps.find(g=>g.code==='920001').quote,'stale-original-time');
 assert.equal(out.gaps.find(g=>g.code==='000001').quote,'identity-conflict');
 assert.equal(out.funds,null);
 assert.equal(out.marketWideCertified,false);
 for(const [k,v] of Object.entries(FLAGS))assert.equal(out[k],v,k);
 // 不补零、不写完成率/验收分母、不加认证字段
 assert.equal(out.completionRate,undefined);
 assert.equal(out.acceptanceDenominator,undefined);
 assert.equal(out.verifiedExternal,undefined);
 assert.equal(out.canTrade,false);
 for(const g of out.gaps)assert.equal(g.funds,null);
});

test('WB115-03 --audit-dated 显式 funds 参数经 auditFundBatch 严格门与错日门原样透传',t=>{
 const f=fixture(t);
 const direct=auditDatedMarket({root:f.root,asOf:ASOF,quotes:QUOTES,funds:FUNDS});
 const out=f.ok('--audit-dated',String(ASOF),JSON.stringify(QUOTES),JSON.stringify(FUNDS));
 assert.deepEqual(out,direct);
 assert.equal(out.funds.N,5);assert.equal(out.funds.E,1);assert.equal(out.funds.R,0);
 assert.equal(out.totals['沪市主板'].eligible,1);
 assert.equal(out.totals['沪市主板'].validEstimates,0);
 assert.equal(out.gaps.find(g=>g.code==='600000').funds,'not-returned');
 assert.equal(out.gaps.find(g=>g.code==='300001').funds,'not-applicable');
 assert.equal(out.marketWideCertified,false);
 assert.equal(out.canTrade,false);
});

test('WB115-04 --compare-dated 负例：非法窗口/越界日期/asOf/缺名册/归档损坏一律 fail-closed 不补零',t=>{
 const f=fixture(t);
 const future=String(Date.now()+86400000);
 const negatives=[
  [['--compare-dated','2026-13-01',TO,String(ASOF)],/名册比较窗口无效/],
  [['--compare-dated',FROM,'2026-12-32',String(ASOF)],/名册比较窗口无效/],
  [['--compare-dated',TO,FROM,String(ASOF)],/名册比较窗口无效/],
  [['--compare-dated',FROM,FROM,String(ASOF)],/名册比较窗口无效/],
  [['--compare-dated'],/名册比较窗口无效/],
  [['--compare-dated',FROM],/名册比较窗口无效/],
  [['--compare-dated',FROM,TO,'abc'],/名册时点无效/],
  [['--compare-dated',FROM,TO,'-1'],/名册时点无效/],
  [['--compare-dated',FROM,TO,'1.5'],/名册时点无效/],
  [['--compare-dated',FROM,TO,future],/名册时点无效/],
  [['--compare-dated',FROM,TO,'9007199254740992'],/名册时点无效/],
  [['--compare-dated',FROM,TO,String(ASOF),'extra'],/参数数量不符/],
 ];
 for(const [args,pattern] of negatives)assert.match(f.bad(...args),pattern,JSON.stringify(args));
 // 缺名册与归档损坏：既有 missing-dated-roster 门，不补零、不给 changes
 const missing=f.ok('--compare-dated',FROM,'2026-12-14',String(Date.parse('2026-12-14T10:00:00+08:00')));
 assert.equal(missing.status,'missing-dated-roster');
 assert.deepEqual(missing.missing,['2026-12-14']);
 assert.equal(missing.changes,undefined);
 for(const [k,v] of Object.entries(FLAGS))assert.equal(missing[k],v,k);
 fs.writeFileSync(path.join(f.root,FROM,'bse.gz'),'bad');
 const damaged=f.ok('--compare-dated',FROM,TO,String(ASOF));
 assert.equal(damaged.status,'missing-dated-roster');
 assert.deepEqual(damaged.missing,[FROM]);
 assert.equal(damaged.snapshots,undefined);
});

test('WB115-05 --audit-dated 负例：非法 asOf/报价行/JSON/funds/缺名册一律 fail-closed 不补零',t=>{
 const f=fixture(t);
 const q=JSON.stringify(QUOTES),future=String(Date.now()+86400000);
 const wrongDay=JSON.stringify({...FUNDS,coverage:{...coverage,startedAt:ASOF-86400000}});
 const badEligible=JSON.stringify({...FUNDS,eligible:['999999']});
 const badReturned=JSON.stringify({...FUNDS,coverage:{...coverage,returned:1}});
 const negatives=[
  [['--audit-dated','abc',q],/A股市场时间无效/],
  [['--audit-dated','',q],/名册时点无效|A股市场时间无效/],
  [['--audit-dated','-1',q],/名册时点无效|A股市场时间无效/],
  [['--audit-dated','1.5',q],/名册时点无效/],
  [['--audit-dated',future,q],/名册时点无效|A股市场时间无效/],
  [['--audit-dated',String(ASOF),'{}'],/报价行超限/],
  [['--audit-dated',String(ASOF),'null'],/报价行超限/],
  [['--audit-dated',String(ASOF),'"quotes"'],/报价行超限/],
  [['--audit-dated',String(ASOF),'not-json'],/JSON/],
  [['--audit-dated',String(ASOF)],/JSON|undefined/],
  [['--audit-dated',String(ASOF),q,'{}'],/资金名册或原批次回执无效/],
  [['--audit-dated',String(ASOF),q,wrongDay],/资金批次与名册错日/],
  [['--audit-dated',String(ASOF),q,badEligible],/资金名册重复或适用范围越界/],
  [['--audit-dated',String(ASOF),q,badReturned],/资金名册或原批次回执无效/],
  [['--audit-dated',String(ASOF),q,'not-json'],/JSON/],
  [['--audit-dated',String(ASOF),q,JSON.stringify(FUNDS),'extra'],/参数数量不符/],
 ];
 for(const [args,pattern] of negatives)assert.match(f.bad(...args),pattern,JSON.stringify(args));
 // 缺名册与归档损坏：status=missing-dated-roster，不生成 totals/gaps，不补零
 const noRoster=f.ok('--audit-dated',String(Date.parse('2026-12-14T10:00:00+08:00')),'[]');
 assert.equal(noRoster.status,'missing-dated-roster');
 assert.equal(noRoster.date,'2026-12-14');
 assert.equal(noRoster.totals,undefined);
 assert.equal(noRoster.gaps,undefined);
 for(const [k,v] of Object.entries(FLAGS))assert.equal(noRoster[k],v,k);
 fs.writeFileSync(path.join(f.root,TO,'roster.json'),'{}');
 const damaged=f.ok('--audit-dated',String(ASOF),q);
 assert.equal(damaged.status,'missing-dated-roster');
 assert.equal(damaged.date,TO);
 assert.equal(damaged.datedBreadth,undefined);
});

test('WB115-06 既有 --import/--day 逐字不变：与 HEAD 版本同参数矩阵逐字比对',t=>{
 const head=execFileSync('git',['show',HEAD+':V6_BO/scripts/audit-archived-funds.js'],
  {cwd:path.resolve(ROOT,'..'),encoding:'utf8'});
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'wb115-head-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const posix=ROOT.replace(/\\/g,'/');
 const baseline=path.join(tmp,'audit-archived-funds-head.js');
 fs.writeFileSync(baseline,head.replace(/require\('\.\.\/(src\/[^']+)'\)/g,(_,p)=>"require('"+posix+'/'+p+"')"));
 const root=path.join(tmp,'private');fs.mkdirSync(root);
 const inbox=path.join(root,'inbox.json');
 fs.writeFileSync(inbox,JSON.stringify({eligible:['600000']}));
 const cases=[
  ['--day',FROM],['--day',FROM,String(ASOF)],['--day',FROM,String(ASOF),'600000'],
  ['--day','bad',String(ASOF)],['--day',FROM,'abc'],['--day',FROM,String(ASOF),'60000'],
  ['--day',FROM,String(ASOF),'600000','extra'],
  ['--import','relative.json'],['--import',inbox],['--import',inbox,root],
  ['--import',inbox,root,'600000'],
 ];
 for(const args of cases){
  const a=spawnSync(process.execPath,[CLI,root,...args],{encoding:'utf8'});
  const b=spawnSync(process.execPath,[baseline,root,...args],{encoding:'utf8'});
  assert.equal(a.status,b.status,JSON.stringify(args)+' status');
  assert.equal(a.stdout,b.stdout,JSON.stringify(args)+' stdout');
  assert.equal(a.stderr,b.stderr,JSON.stringify(args)+' stderr');
 }
 // 既有分支源码逐字保留，main 参数形状未扩展
 for(const line of [
  "const {archiveFundBatch,readFundBatches}=require('../src/core/fund-batch-archive');",
  "const {readBoundedJson}=require('../src/core/bounded-evidence-json');",
  'function main([root,action,arg,extra,symbol,...rest]){',
  " if(rest.length||action==='--import'&&symbol!==undefined)throw Error('参数数量不符');",
  " if(!path.isAbsolute(arg)||extra!==undefined&&!path.isAbsolute(extra))throw Error('需要私有绝对路径');",
  "  const data=readBoundedJson(arg,{maxBytes:2*1024*1024,localOnly:true,rejectPublic:true,requireMode600:true});",
  "  if(!data||Object.keys(data).some(k=>!['eligible','rows','coverage','consumers'].includes(k)))throw Error('资金回执格式异常');",
  '  return archiveFundBatch({...data,root,rosterRoot:extra});',
  " if(action==='--day')return readFundBatches({root,day:arg,symbol,asOf:extra===undefined?Date.now():Number(extra)});",
  " try{console.log(JSON.stringify(main(process.argv.slice(2))));}",
  " catch(error){console.error(error.message);process.exitCode=1;}"])
  assert.ok(SOURCE.includes(line),'既有行逐字保留 '+line);
 const usage=SOURCE.split('\n').find(l=>l.includes("throw Error('用法"));
 assert.ok(usage);
 assert.ok(usage.startsWith(" throw Error('用法 node scripts/audit-archived-funds.js 私有目录 --import 私有回执 [名册目录] 或 --day 日期 [截止毫秒 [六位证券代码]]"));
 assert.match(usage,/或 --compare-dated 起始日期 结束日期 \[截止毫秒\]/);
 assert.match(usage,/或 --audit-dated 截止毫秒 报价JSON \[资金回执JSON\]/);
});

test('WB115-07 源码门：无新请求/定时器/写盘/端点/控件/认证字段，仅追加两分支',t=>{
 const start=SOURCE.indexOf(" if(action==='--compare-dated')"),end=SOURCE.indexOf(" throw Error('用法");
 assert.ok(start>0&&end>start);
 const added=SOURCE.slice(start,end);
 assert.match(added,/compareDatedRosters\(\{root,from:arg,to:extra,asOf:symbol===undefined\?Date\.now\(\):Number\(symbol\)\}\)/);
 assert.match(added,/auditDatedMarket\(\{root,asOf:Number\(arg\),quotes,funds\}\)/);
 assert.match(added,/const quotes=JSON\.parse\(extra\),funds=symbol===undefined\?undefined:JSON\.parse\(symbol\);/);
 assert.doesNotMatch(added,/fetch\(|XMLHttpRequest|https?:\/\/|require\('node:http|createServer|setTimeout|setInterval|setImmediate|process\.env|writeFile|appendFile|mkdir|createWriteStream|canTrade:\s*true|canNotify:\s*true|marketWideCertified:\s*true|verifiedExternal:\s*true/);
 assert.doesNotMatch(added,/\|\|\s*0|\?\?\s*0|完成率|验收分母|readBoundedJson|path\.resolve|Date\.now\(\)\s*\+/);
 assert.equal((SOURCE.match(/function main\(/g)||[]).length,1,'不新增第二套引擎');
 assert.equal((SOURCE.match(/require\.main===module/g)||[]).length,1);
 const run=fixture(t).run;
 assert.equal(run('--bogus-action').status,1,'未知动作仍由用法提示抛出');
});

test('WB115-08 诊断闭包与四名单冻结（显式 V6_BO 根，不使用 cwd）',()=>{
 const m=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(m);
 {
   const m = versions.historical().diagnostic;
   assert.equal(m.files.length,456);
   assert.equal(m.fingerprint,'76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525');
 }
 assert.equal(m.files.some(f=>String(f.path).includes('scripts/audit-archived-funds.js')),false);
 assert.equal(m.files.some(f=>String(f.path).includes('src/core/dated-market-coverage.js')),true);
 assert.equal(SEEDS.length,26);
 assert.equal(SEEDS.includes('scripts/audit-archived-funds.js'),false);
 const count=(file,pattern)=>{
  const match=fs.readFileSync(path.join(ROOT,file),'utf8').match(pattern);
  assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/evolution-diagnostic-version.js',/const SEEDS=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),26);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
 const s=buildSignalRuleSourceManifest(ROOT);
 assert.equal(s.status,'complete');
 assert.equal(s.files.length,25);
 assert.ok(s.files.every(f=>f.status==='known'));
 assert.equal(s.files.some(f=>String(f.path).includes('scripts/audit-archived-funds.js')),false);
});
