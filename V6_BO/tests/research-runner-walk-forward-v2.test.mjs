import versions from './versioned-source.cjs';
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
const require=createRequire(import.meta.url);
const path=require('node:path');
// Explicit V6_BO root resolved from this file's URL; never from process.cwd().
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>fs.readFileSync(path.join(ROOT,file),'utf8');
const RUNNER='tools/research-runner.js';
const ENGINE='../src/strategy/research-v2-walk-forward-backtest';
const FINGERPRINT='76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525';
const BASE_MODES=['scan','ledger','holdout','models','public-factors','preopen','stress'];
const MODE='walk-forward-v2';
const EXTRA_MODE='launch-gap-holdout';
const {walkForward}=require(ENGINE);
const {ledgerBacktest}=require('../src/strategy/research-v2-position-ledger-backtest');
const {holdoutBacktest}=require('../src/strategy/holdout-backtest');
const {diagnosticImplementationManifest}=require('../src/core/evolution-diagnostic-version');
const {buildSignalRuleSourceManifest}=require('../src/core/signal-rule-manifest');
// One shared point-in-time 50-bar fixture; weekday-only increasing dates keep
// the original alignment gate satisfied without inventing a second engine.
function dates(){
 const out=[];
 for(let i=0;out.length<50;i++){const d=new Date(Date.UTC(2026,0,1+i));if(d.getUTCDay()%6)out.push(d.toISOString().slice(0,10));}
 return out;
}
function legalPayload(){
 const factors={trendScore:95,relativeStrength:99,volumeScore:99,capitalScore:98,
  amount:1e9,positionScore:95,breakoutScore:95,momentumScore:95};
 const bars=dates().map(date=>({date,open:10,low:9.9,high:10.1,close:10,volume:1e6,factors}));
 return {stocks:[{symbol:'000001',market:'main',bars}],start:27,end:40};
}
const pending=new Set();
function withFixture(payload,fn){
 const file=path.join(os.tmpdir(),`fayo-wb115-b-${process.pid}-${randomUUID()}.json`);
 fs.writeFileSync(file,typeof payload==='string'?payload:JSON.stringify(payload));
 pending.add(file);
 try{return fn(file);}finally{pending.delete(file);fs.unlinkSync(file);}
}
after(()=>{for(const file of pending)if(fs.existsSync(file))fs.unlinkSync(file);});
// The real CLI chain: relative runner path resolved against the explicit ROOT.
function cli(args){
 try{
  const stdout=execFileSync(process.execPath,[RUNNER,...args],
   {cwd:ROOT,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:60000});
  return {status:0,stdout,stderr:''};
 }catch(e){
  return {status:e.status??1,stdout:e.stdout??'',stderr:e.stderr??''};
 }
}
let negativeCli=0;
function expectFail(args,fragment){
 negativeCli++;
 const r=cli(args);
 assert.notEqual(r.status,0,`应 fail-closed: ${args.join(' ')}`);
 assert.equal(r.stdout,'',`失败时不得输出回执: ${args.join(' ')}`);
 assert.match(r.stderr,/研究工具执行失败：/);
 if(fragment)assert.match(r.stderr,fragment);
 return r;
}

test('真实 CLI 执行链：walk-forward-v2 合法输入产出引擎原始回执',()=>{
 const payload=legalPayload();
 withFixture(payload,file=>{
  const r=cli([MODE,file]);
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stderr,'');
  const out=JSON.parse(r.stdout);
  assert.equal(out.dataProvenance.mode,'strategy-scanner');
  assert.ok(Array.isArray(out.trades),'trades 数组');
  assert.ok(Array.isArray(out.equity),'equity 数组');
  assert.ok(out.trades.length>0);
  assert.ok(out.equity.length>0);
  assert.equal(Object.hasOwn(out,'canTrade'),false,'不得新增认证字段');
  assert.equal(Object.hasOwn(out,'verifiedLive'),false,'不得新增认证字段');
  // No wrapping, no prefilled defaults: the CLI is a pass-through to walkForward.
  assert.equal(r.stdout,JSON.stringify(walkForward(payload),null,2)+'\n');
 });
});

test('Object.hasOwn 模式门与用法提示：非法 mode/缺 file 一律 fail-closed',()=>{
 withFixture(legalPayload(),file=>{
  for(const mode of ['walk-forward','walk-forward-v3','Walk-Forward-V2','__proto__','constructor',
   'toString','hasOwnProperty','valueOf','scan|ledger','', '  ']){
   expectFail([mode,file],/用法: node tools\/research-runner\.js /);
  }
  expectFail([],/用法: node tools\/research-runner\.js /);
  expectFail([MODE],/用法: node tools\/research-runner\.js /);
  const bad=expectFail(['not-a-mode'],/用法: node tools\/research-runner\.js /);
  assert.match(bad.stderr,new RegExp('用法: node tools/research-runner\\.js '+
   [...BASE_MODES,MODE,EXTRA_MODE].join('\\|')+' 输入\\.json'));
  assert.equal(bad.stderr.split('|').length,9);
 });
});

test('既有 Array.isArray(payload.stocks) 门：缺/非数组/空 stocks 一律 fail-closed',()=>{
 const cases=[
  [{},/输入需要 stocks 数组/],
  [{start:27,end:40},/输入需要 stocks 数组/],
  [{stocks:null},/输入需要 stocks 数组/],
  [{stocks:'000001'},/输入需要 stocks 数组/],
  [{stocks:{0:{}}},/输入需要 stocks 数组/],
  [{stocks:27},/输入需要 stocks 数组/],
  [[],/输入需要 stocks 数组/],
  [[{symbol:'000001'}],/输入需要 stocks 数组/]
 ];
 for(const [payload,fragment] of cases)withFixture(payload,file=>expectFail([MODE,file],fragment));
 withFixture({stocks:[],start:27,end:40},file=>expectFail([MODE,file],/回测需要历史股票数据/));
});

test('非法 JSON / 空文件 / 不存在文件不得产出回执',()=>{
 withFixture('{not json',file=>expectFail([MODE,file],/JSON|Unexpected|Expected/));
 withFixture('[1,2,',file=>expectFail([MODE,file],/JSON|Unexpected|Expected/));
 withFixture('',file=>expectFail([MODE,file],/JSON|Unexpected|Expected/));
 withFixture('null',file=>expectFail([MODE,file],/stocks|Cannot read/));
 const missing=path.join(os.tmpdir(),`fayo-wb115-b-absent-${randomUUID()}.json`);
 expectFail([MODE,missing],/ENOENT|no such file/);
 for(const mode of BASE_MODES)expectFail([mode,missing],/ENOENT|no such file/);
});

test('引擎参数门逐项保持不包装、不预填默认值',()=>{
 const cases=[
  [{start:26},/非法回测参数/],
  [{start:'27'},/非法回测参数/],
  [{start:27.5},/非法回测参数/],
  [{holdDays:0},/非法回测参数/],
  [{holdDays:-1},/非法回测参数/],
  [{holdDays:1.5},/非法回测参数/],
  [{holdDays:'1'},/非法回测参数/],
  [{topN:0},/非法回测参数/],
  [{topN:-3},/非法回测参数/],
  [{topN:2.5},/非法回测参数/],
  [{feeBps:-1},/非法回测参数/],
  [{feeBps:'8'},/非法回测参数/],
  [{feeBps:10000},/非法回测参数/],
  [{slippageBps:-0.1},/非法回测参数/],
  [{slippageBps:10000},/非法回测参数/],
  [{initialCash:0},/非法回测参数/],
  [{initialCash:-100},/非法回测参数/],
  [{initialCash:'100000'},/非法回测参数/],
  [{end:'40'},/非法回测参数/],
  [{end:40.5},/非法回测参数/]
 ];
 for(const [overrides,fragment] of cases)
  withFixture({...legalPayload(),...overrides},file=>expectFail([MODE,file],fragment));
 // The unchanged runner gate, not a pre-filled default, rejects these payloads.
 withFixture({...legalPayload(),start:26},file=>{
  const other=expectFail(['ledger',file],/回测参数不合法|历史数据不足/);
  assert.equal(other.status,1);
 });
 assert.equal(read(RUNNER).includes('start=27'),false);
});

test('既有 7 个模式键/顺序/行为逐字不变，仅追加模式',()=>{
 const usage=expectFail(['unused-mode'],/用法/).stderr;
 const keys=usage.match(/research-runner\.js ([^ ]+) 输入\.json/)[1].split('|');
 assert.deepEqual(keys,[...BASE_MODES,MODE,EXTRA_MODE]);
 const payload={...legalPayload(),splitDay:34};
 withFixture(payload,file=>{
  for(const [mode,engine] of [['ledger',ledgerBacktest],['holdout',holdoutBacktest]]){
   const r=cli([mode,file]);
   assert.equal(r.status,0,`${mode}: ${r.stderr}`);
   assert.equal(r.stderr,'');
   assert.equal(r.stdout,JSON.stringify(engine(payload),null,2)+'\n',`${mode} 逐字一致`);
  }
 });
});

test('源码门：唯一 require、无新引擎/认证字段/写盘/定时器/端点',()=>{
 const src=read(RUNNER);
 assert.equal((src.match(/require\('\.\.\/src\/strategy\/research-v2-walk-forward-backtest'\)/g)||[]).length,1);
 assert.match(src,/'walk-forward-v2':require\('\.\.\/src\/strategy\/research-v2-walk-forward-backtest'\)\.walkForward/);
 assert.match(src,/if\(!Object\.hasOwn\(commands,mode\)\|\|!file\)throw Error\('用法: node tools\/research-runner\.js '\+Object\.keys\(commands\)\.join\('\|'\)\+' 输入\.json'\)/);
 assert.match(src,/if\(!Array\.isArray\(payload\.stocks\)\)throw Error\('输入需要 stocks 数组'\)/);
 assert.match(src,/process\.stdout\.write\(JSON\.stringify\(out,null,2\)\+'\\n'\)/);
 for(const forbidden of ['canTrade','verifiedLive','module.exports','function walkForward','new ',
  'writeFileSync','setInterval','setTimeout','http.createServer','fetch(','app.get(','axios',
  'dataProvenance','trades:',"require('http",'require(\'node:timer'])assert.equal(src.includes(forbidden),false,forbidden);
 assert.equal((src.match(/require\(/g)||[]).length,11);
 assert.equal(src.split('\n').filter(Boolean).length,23);
});

test('456 文件诊断闭包、冻结指纹、25 文件 complete 与四份名单保持不变',()=>{
 const m=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(m);
 {
   const m = versions.historical().diagnostic;
   assert.equal(m.files.length,456);
   assert.equal(m.fingerprint,FINGERPRINT);
 }
 assert.match(m.fingerprint,/^[a-f0-9]{64}$/);
 assert.equal(m.files.some(f=>f.path==='tools/research-runner.js'),false,'运行器在闭包外');
 assert.equal(m.files.some(f=>f.path==='src/strategy/research-v2-walk-forward-backtest.js'),false,'引擎在闭包外');
 const sm=buildSignalRuleSourceManifest(ROOT);
 assert.equal(sm.status,'complete');
 assert.equal(sm.files.length,25);
 assert.equal(sm.files.some(f=>f.path==='tools/research-runner.js'||f==='tools/research-runner.js'),false);
 const count=(file,pattern)=>{
  const match=read(file).match(pattern);assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/evolution-diagnostic-version.js',/const SEEDS=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),26);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
 assert.ok(negativeCli>=15,'fail-closed 负例数');
});
