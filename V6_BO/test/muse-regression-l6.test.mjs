import { ownerWriteSession } from './muse-owner-session.mjs';
// 永久回归（任务C）：汇总全部已整改项原反例，防复发。来源：
//  五级整改 P0-1..10 (docs/validation/fayo-five-level-remediation-20261218.md)
//  红队整改 (docs/validation/fayo-redteam-20261218.md)
//  L6 红蓝三批 (docs/validation/fayo-redblue-l6-20261218.md)
// 每条断言对应原反例；改代码致任一失败即视为复发，不得改断言迁就。
import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dispatchBinding,bindingDispatchSummary,permissionFor,createRequestLayer,writeReadback,C329_BINDINGS} from '../public/nova/muse-wiring-runtime.mjs';
import {registry} from '../public/nova/muse-wiring-registry.mjs';
import {planWrite,executeWrite} from '../public/nova/muse-wiring-write.mjs';
import {isSensitiveKey} from '../public/nova/muse-wiring-sensitive.mjs';
import {extractRows} from '../public/nova/muse-wiring-cards.mjs';
import {aggregateKline} from '../public/nova/muse-wiring-stock.mjs';
import {pickFresher,rankSources,classifyState,circuitStep,quotaGate,backoffMs} from '../public/nova/takeover-01.mjs';
import {judgeEvidence,validateBars,dedupeMoves,poolState} from '../public/nova/takeover-02.mjs';
import {fuseQuotes,cacheGet,calcSpeed,mainFundFlow,orderBook,radarEvents,screenSources,failoverState,volumeRatio,turnover} from '../public/nova/takeover-03.mjs';
import {reconcileLedgers,signoffGate,regressionVerdict,concentration,limitFill,sellableQty,tradeCost,riskAlert} from '../public/nova/takeover-04.mjs';
import {timeSplit,rollingHitRate,strategyHealth,windowReturn,hitRate,updateWeight} from '../public/nova/takeover-05.mjs';
import {rolePermission,sessionExpired,backupManifest,lockLease,integrityCheck,maskSensitive,sanitizeLog,validateInput,circuitBreaker} from '../public/nova/takeover-06.mjs';
import {runPipeline,auditChainCoverage} from '../public/nova/muse-pipeline.mjs';

const NOW=1797600000000;
const preview=readFileSync(new URL('../public/nova/muse-wiring-preview.html',import.meta.url),'utf8');

// ---- 五级 P0 ----
test('R01 P0-1/红队 分发: 空载荷329零executed、双参handler可达',()=>{
  const s=bindingDispatchSummary({});
  assert.equal(s.total,329);assert.equal(s.distribution.executed??0,0);
  assert.equal(dispatchBinding('C13',{}).ok,false);
  assert.equal(dispatchBinding('C13',{role:'edit',action:'read'}).state,'executed');
  for(const b of C329_BINDINGS)assert.notEqual(dispatchBinding(b.id,{}).state,'executed',b.id);
});
test('R02 P0-2 权限fail-closed: 未知路由/角色/方法拒绝，view不可写',()=>{
  assert.equal(permissionFor('view','GET','/api/nope').allowed,false);
  assert.equal(permissionFor('__proto__','GET','/api/state').allowed,false);
  assert.equal(permissionFor('view','POST','/api/paper').allowed,false);
  assert.equal(rolePermission('__proto__','read').allowed,false);
  assert.equal(rolePermission('view','write').allowed,false);
});
test('R03 P0-5/L6-016 写假成功: 业务拒绝/回读不一致/空body不verified',async()=>{
  assert.equal(planWrite({route:'/api/holdings',role:'edit',body:{action:'hack'}}).ok,false);
  assert.equal(planWrite({route:'/api/paper',role:'edit',body:{action:'toggle',amount:-5}}).ok,false);
  assert.equal(planWrite({route:'/api/holdings',role:'edit',body:{action:'add',token:'x'}}).ok,false);
  const rej=await executeWrite({client:{api:async()=>({ok:false,error:'denied'})},
    route:'/api/paper',role:'edit',body:{action:'toggle',accountId:'a'},confirmed:true,writeEnabled:true,...ownerWriteSession()});
  assert.equal(rej.ok,false);
  const empty=await writeReadback(createRequestLayer({api:async(r,o={})=>o.method==='POST'?{ok:true}:{}}),
    {...ownerWriteSession(), route: '/local/pref',body:{theme:'dark'},role:'edit',confirm:true});
  assert.equal(empty.ok,false,'空body回读不得verified');
});
test('R04 P0-6/L6-007 脱敏: apiKey/sharecode/pwd/dsn/deviceId全脱敏',()=>{
  for(const k of ['apiKey','sharecode','pwd','dsn','deviceId','webhook','otp','sessionId'])
    assert.equal(isSensitiveKey(k),true,k);
  const out=JSON.stringify(maskSensitive({apiKey:'SECRETVAL',name:'visible'}).value);
  assert.ok(!out.includes('SECRETVAL')&&out.includes('visible'));
  assert.ok(!JSON.stringify(sanitizeLog({token:'SECRETVAL'})).includes('SECRETVAL'));
});
test('R05 P0-9 sellable T+1: 昨日可卖/当日扣减/坏输入null',()=>{
  assert.equal(sellableQty({qty:1000,date:'2026-12-17'},'2026-12-18'),1000);
  assert.equal(sellableQty({qty:1000,date:'2026-12-18',todayBuy:1000},'2026-12-18'),0);
  assert.equal(sellableQty({qty:-1,date:'2026-12-17'},'2026-12-18'),null);
  assert.equal(sellableQty({qty:100,date:'2026-12-19'},'2026-12-18'),null);
});
test('R06 P0-3/10/L6-059/061 预览: 代次守卫定义、无直连假正常标题',()=>{
  assert.match(preview,/function beginSec\(/);assert.match(preview,/function curSec\(/);
  assert.doesNotMatch(preview,/423条第一轮/);
});

// ---- 红队行情守卫 ----
test('R07 红队/L6-005 fuseQuotes: 串股/无code/tolNaN/估算洗白/同源投票',()=>{
  assert.equal(fuseQuotes([{code:'600000',price:10,at:NOW,source:'a'},{code:'000001',price:10.01,at:NOW,source:'b'}],NOW).kind,'missing');
  assert.equal(fuseQuotes([{price:10,at:NOW,source:'a'}],NOW).kind,'missing');
  assert.equal(fuseQuotes([{code:'600000',price:10,at:NOW,source:'a'},{code:'600000',price:20,at:NOW,source:'b'}],NOW,NaN).kind,'missing');
  assert.equal(fuseQuotes([{code:'600000',price:10,at:NOW,source:'m',kind:'estimated'}],NOW).kind,'estimated');
  assert.equal(fuseQuotes([{code:'600000',price:10,at:NOW,source:'a'}],NOW).confidence,'low');
  assert.equal(fuseQuotes([{code:'600000',price:20,prevClose:10,at:NOW,source:'a'}],NOW).kind,'missing','昨收偏离>21%');
});
test('R08 红队 cacheGet/calcSpeed: 未来缓存/串股涨速拒绝，kind保留',()=>{
  assert.equal(cacheGet({value:10,at:NOW+3600000},NOW).kind,'missing');
  assert.equal(cacheGet({value:null,at:NOW},NOW).kind,'missing');
  assert.equal(cacheGet({value:10,at:NOW,kind:'estimated'},NOW).kind,'estimated');
  assert.equal(calcSpeed([{code:'600000',price:10,at:NOW-59000},{code:'000001',price:11,at:NOW}],60000,NOW).kind,'missing');
});
test('R09 红队/L6-031 mainFundFlow/orderBook/screenSources',()=>{
  assert.equal(mainFundFlow([{code:'600000',amount:2e6,side:'buy'},{code:'000001',amount:2e6,side:'sell'}],1e6).kind,'missing');
  assert.equal(mainFundFlow([{code:'600000',amount:1e6,side:'unknown'}],1e5).kind,'missing');
  assert.equal(orderBook({code:'600000',at:NOW,bids:[{price:11,vol:1}],asks:[{price:10,vol:1}]},NOW).kind,'missing');
  assert.equal(orderBook({code:'600000',at:NOW,bids:[{price:-5,vol:1}],asks:[{price:10,vol:1}]},NOW).kind,'missing');
  assert.equal(orderBook({code:'600000',at:NOW,bids:[{price:9,vol:1},{price:10,vol:1}],asks:[{price:12,vol:1},{price:11,vol:1}]},NOW).spread,1);
  assert.equal(screenSources([{id:'f',cost:'free',license:'explicit',reachable:true,fields:['price'],evidence:'doc',latencyMs:-99999}]).accepted.length,0);
  assert.equal(screenSources([{id:'x',cost:'free',license:'explicit',reachable:true,fields:['price']}]).accepted.length,0,'无授权证据');
  assert.equal(volumeRatio(-1,10).kind,'missing');assert.equal(turnover(100,-1).kind,'missing');
});
test('R10 红队 radar未来事件不顶掉fresh',()=>{
  const r=radarEvents([{code:'600000',type:'x',at:NOW},{code:'600000',type:'x',at:NOW+3600000}],NOW);
  assert.equal(r[0].freshness,'fresh');
});
test('R11 红队/L6-030 pickFresher/rankSources/circuit/failover',()=>{
  assert.equal(pickFresher({code:'600000',price:10,quoteAt:NOW-1000},{code:'000001',price:-3,quoteAt:NOW+86400000},NOW).value,null);
  assert.equal(pickFresher({price:9,quoteAt:1},{price:9,quoteAt:2},NOW).value,null);
  assert.equal(rankSources([{id:'a',successRate:2,staleRate:-1,conflictRate:0,samples:100}])[0].score,null);
  assert.equal(rankSources([{id:'a',successRate:1,staleRate:0,conflictRate:0,samples:5}])[0].score,null,'样本<30不排序');
  assert.equal(circuitStep({status:'open',failures:5,openedAt:NOW},'success',NOW+1000).status,'open','未冷却success不关闭');
  assert.equal(failoverState({fails:3,openUntil:NOW+60000},true,NOW).mode,'open');
  assert.equal(classifyState({value:'abc'}),'unknown');
  assert.equal(quotaGate({used:-1,limit:10}).allow,false);
  assert.equal(backoffMs(-1),null);
});
test('R12 红队 注册表空回包/NaN不标已确认',()=>{
  const vm=registry.buildCardViewModel('C01',{'/api/state':{},'/api/diag':{}});
  for(const r of vm.routes)assert.notEqual(r.dataState,'ok',r.path);
  const c06=registry.buildCardViewModel('C06',{'/api/kline':{code:'000001',rows:[{date:'2020-01-01',open:NaN,close:0}]}});
  assert.notEqual(c06.routes.find(r=>r.path==='/api/kline').dataState,'ok');
});

// ---- L6 第一批 ----
test('R13 L6-006 双账勾稽: equity勾稽/坏日期/负现金/成本双缺',()=>{
  const base={account:'A',date:'2026-12-18',revision:1,fingerprint:'a'.repeat(64),status:'reconciled',
    cash:1000,availableCash:800,reservedCash:200,equity:11000,marketValue:10000,
    positions:[{code:'600000',shares:1000,cost:10}]};
  assert.equal(reconcileLedgers(base,base).ok,true);
  assert.equal(reconcileLedgers({...base,equity:999999},{...base,equity:999999}).ok,false);
  assert.equal(reconcileLedgers({...base,date:'2026-99-99'},{...base,date:'2026-99-99'}).ok,false);
  assert.equal(reconcileLedgers({...base,cash:-100,availableCash:-300},{...base,cash:-100,availableCash:-300}).ok,false);
});
test('R14 L6-011 签收/回归基线门禁',()=>{
  assert.equal(signoffGate({total:1,passed:1,failed:0,blocked:0,untested:0,unknown:0},
    {caseId:'x',log:'x',revision:'x',fingerprint:'x'}).allowed,false);
  assert.equal(signoffGate({total:1,passed:1,failed:0,blocked:0,untested:0,unknown:0},
    {caseId:'case-1',log:'log-log-log',revision:'a'.repeat(40),fingerprint:'b'.repeat(64)},1229).allowed,false,'覆盖缩水');
  assert.equal(regressionVerdict({passed:1,failed:0},{}).pass,false);
  assert.equal(regressionVerdict({passed:10,failed:0,cancelled:1,total:11},{passed:10}).pass,false);
});
test('R15 L6-026/027 extractRows/aggregateKline坏行',()=>{
  assert.deepEqual(extractRows({warnings:[{msg:'x'}]}),[]);
  assert.equal(extractRows({rows:[],items:[{code:'600000'}]}).length,1);
  const k=aggregateKline([{date:'2026-01-05',open:-5,high:1,low:99,close:0,volume:-100},
    {date:'2026-01-05',open:10,high:11,low:9,close:10,volume:100}],'week');
  assert.equal(k.rows[0].volume,100);assert.equal(k.skipped,1);
});
test('R16 L6-029 judgeEvidence op白名单/validateBars/dedupeMoves时区',()=>{
  assert.equal(judgeEvidence([{id:1,value:10,threshold:10,op:'>'}])[0].status,'miss');
  assert.equal(judgeEvidence([{id:1,value:5,threshold:10,op:'=='}])[0].status,'miss');
  assert.equal(judgeEvidence([{id:1,value:5,threshold:10,op:'??'}])[0].status,'unknown');
  assert.equal(validateBars([{date:'2026-02-30',open:-5,high:-1,low:-9,close:-2,volume:-100}],'600000').ok,false);
  assert.equal(dedupeMoves([{code:'600000',type:'up',at:'2026-12-18T10:00:00+08:00'},
    {code:'600000',type:'up',at:'2026-12-18T03:00:00Z'}])[0].at,'2026-12-18T03:00:00Z');
});
test('R17 L6-032 concentration/limitFill',()=>{
  assert.equal(concentration([{code:'600000',qty:1000,price:10},{code:'000001',qty:100000}],100000).kind,'missing');
  assert.equal(concentration([{code:'600000',qty:4000,price:10},{code:'600000',qty:4000,price:10}],100000).maxSingle.pct,80);
  assert.equal(limitFill('buy',999,11,9,1).fillable,false);
  assert.equal(limitFill('whatever',10,11,9,100).fillable,false);
});
test('R18 L6-033 学习: timeSplit/rolling/strategyHealth/windowReturn/hitRate',()=>{
  assert.equal(timeSplit(Array.from({length:30},()=>({time:1000}))).kind,'missing');
  assert.equal(rollingHitRate([...Array(19).fill(null),5],20).value.at(-1),null);
  assert.notEqual(strategyHealth([100,...Array(29).fill(-1)]).health,'healthy');
  assert.equal(windowReturn([10,11],0,1,-1).kind,'missing');
  assert.equal(hitRate([1,2],NaN).kind,'missing');
  assert.equal(updateWeight(0.5,NaN,{samples:100}).kind,'missing');
});
test('R19 L6-034 安全: session/backup/lock/integrity',()=>{
  assert.equal(sessionExpired({issuedAt:NOW-86400000},NOW).expired,true);
  assert.equal(backupManifest({version:'1',createdAt:Date.now(),
    files:[{name:'../../etc/passwd',size:0,hash:'d41d8cd98f00b204e9800998ecf8427e'}]}).recoverable,false);
  assert.equal(lockLease({},NOW,undefined).granted,false);
  assert.equal(integrityCheck('x','x','bogus').ok,false);
});
test('R20 L6-050 脏入参不抛错: tradeCost/validateInput/circuitBreaker/riskAlert',()=>{
  assert.equal(tradeCost(10000,'buy',{commission:-1}).kind,'missing');
  assert.equal(validateInput({code:'600000',date:'2026-02-30'}).ok,false);
  assert.equal(circuitBreaker({failures:20,total:10}).state,'unknown');
  assert.equal(riskAlert('bogus','warning').state,'unknown');
  assert.equal(poolState(null).state,'unknown');
});

// ---- L6 第二/三批 + 链路 ----
test('R21 L6-063/064/020 wash路径/敏感写标注(源码锁定)',()=>{
  assert.match(preview,/wash-trend|poolState|radarEvents|reconcileLedgers/);
  const b13=readFileSync(new URL('../public/nova/muse-wiring-batch13.mjs',import.meta.url),'utf8');
  assert.match(b13,/\/api\/wash-trend/);
});
test('R22 第三批 takeover业务链: pipeline六模块真实调用+模拟标注',()=>{
  const r=runPipeline({provenance:'simulated',now:NOW,code:'600000',role:'view',
    dataDay:'2026-12-18',targetDay:'2026-12-18',isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10,at:NOW-1000,source:'sim'}]});
  assert.equal(r.simulated,true);
  assert.ok(r.takeoverModulesUsed.length>=5,r.takeoverModulesUsed.join(','));
  assert.notEqual(r.verdict.status,'candidate','判据不全不得candidate');
});
test('R23 全量逐项: C329+40卡+105路由空载荷/fail-closed零失败',()=>{
  const a=auditChainCoverage();
  assert.equal(a.total,474);assert.equal(a.failed.length,0);
  assert.equal(a.full1229.status,'unverifiable-locally','1229不得冒充本地全核');
});
