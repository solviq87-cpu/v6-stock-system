// P1-B113 对账/策略健康研究9条逐行复算专项（合成行只验算术与拒绝逻辑）
import test from 'node:test';
import assert from 'node:assert/strict';
import {recalcReconHealth9,RECON_HEALTH9_IDS,createReconHealthReadHandler}
  from '../public/nova/muse-p1b-recon-health-recalc.mjs';
import {dispatchIntegrated,INTEGRATION_WIRED} from '../public/nova/muse-integration-hub.mjs';

const T=Date.parse('2026-12-18T07:00:00Z');
const row=(i,extra={})=>({sampleId:`s${i}`,source:'export-a',
  firstKnownAt:T,decisionAt:T,...extra});
const rows=(n,fn)=>Array.from({length:n},(_,i)=>row(i,fn(i)));
const code=i=>String(600000+i);

test('9条编号齐全且与113中等清单对账/策略健康子集一致',()=>{
  assert.deepEqual([...RECON_HEALTH9_IDS],
    ['11.a','11.b','13.a','30.d','30.f','30.g','40.a','STR04','STR09']);
  assert.equal(INTEGRATION_WIRED.p1bReconHealth9,9);
});

test('11.a 普跌:逐行复算下跌/恐慌/扩散/选中超额,声称不符mismatch,串日拒绝',()=>{
  const rs=rows(40,i=>({code:code(i),tradeDate:'2026-12-18',
    sector:i<20?'bank':'tech',selected:i%2===0,
    returnPct:i<30?-6:2}));
  const ctx={tradeDate:'2026-12-18',panicThresholdPct:-5};
  const r=recalcReconHealth9('11.a',{rows:rs,ctx,
    claimed:{denominator:40,numerator:30,declinerRatePct:75,panicCount:30}});
  assert.equal(r.status,'ok-recalculated');
  assert.equal(r.computed.metrics.sectorDiffusionPct,50); // bank全跌扩散,tech半跌未过半
  assert.equal(r.acceptance,'not-formally-accepted');
  const bad=recalcReconHealth9('11.a',{rows:rs,ctx,claimed:{declinerRatePct:50}});
  assert.equal(bad.status,'mismatch');
  const cross=recalcReconHealth9('11.a',{rows:rs.map((x,i)=>
    i===0?{...x,tradeDate:'2026-12-17'}:x),ctx});
  assert.equal(cross.status,'rejected');
  // 样本不足不判统计结论
  assert.equal(recalcReconHealth9('11.a',{rows:rs.slice(0,10),ctx}).status,
    'insufficient-samples');
});

test('11.b 暴露:逐策略暴露合计>100拒绝,过滤价值逐行复算',()=>{
  const rs=rows(40,i=>({strategy:i<20?'A':'B',code:code(i),
    passedFilter:i%2===0,wrongPick:i%4===0,
    exposurePct:i%2===0?2:0}));
  const r=recalcReconHealth9('11.b',{rows:rs});
  assert.equal(r.status,'recalculated-unclaimed');
  assert.equal(r.computed.denominator,20);
  assert.ok(r.computed.metrics.byStrategy.A.exposurePct<=100);
  const over=rows(40,i=>({strategy:'A',code:code(i),passedFilter:true,
    wrongPick:false,exposurePct:10}));
  // 全 passed 无对照组 + 暴露400% 双违规
  assert.equal(recalcReconHealth9('11.b',{rows:over}).status,'rejected');
});

test('13.a 涨停:limitFill复算买不进,自报fillable矛盾拒绝,千股口径如实',()=>{
  const rs=rows(10,i=>({code:code(i),tradeDate:'2026-12-18',
    atLimitUp:i<6,hit:i<4,price:11,limitUp:11,limitDown:9,
    volume:i<3?0:1000}));
  const r=recalcReconHealth9('13.a',{rows:rs,ctx:{tradeDate:'2026-12-18'}});
  assert.equal(r.status,'recalculated-unclaimed');
  assert.equal(r.computed.metrics.limitUpCount,6);
  assert.equal(r.computed.metrics.isThousandLimitUp,false);
  assert.equal(r.computed.numerator,3); // 无量三只，触限有量一只单列未知
  assert.equal(r.computed.denominator,3);
  assert.equal(r.computed.metrics.hitCount,4);
  assert.equal(r.computed.metrics.unknownFillHitCount,1);
  assert.equal(r.computed.metrics.fillableHitCount,0);
  const lie=rs.map((x,i)=>i===0?{...x,fillable:true}:x);
  assert.equal(recalcReconHealth9('13.a',
    {rows:lie,ctx:{tradeDate:'2026-12-18'}}).status,'rejected');
});

test('30.d/30.f/30.g 恢复顺序:未恢复不混入顺序,串类与非核心拒绝',()=>{
  const mk=(key,i)=>row(i,{[key]:key==='code'?code(i):`${key}${i}`,
    ...(key==='code'?{isCore:true}:{}),
    troughDate:'2026-12-01',recovered:i<2,
    ...(i<2?{recoverDate:`2026-12-0${3+i}`}:{})});
  for(const[id,key]of[['30.d','sector'],['30.f','code'],['30.g','strategy']]){
    const r=recalcReconHealth9(id,{rows:[0,1,2].map(i=>mk(key,i))});
    assert.equal(r.status,'recalculated-unclaimed',id);
    assert.equal(r.computed.metrics.recoveryOrder.length,2,id);
    assert.equal(r.computed.metrics.unrecovered.length,1,id);
    assert.equal(r.computed.metrics.medianRecoveryDays,2.5,id);
  }
  const nonCore=[0,1].map(i=>({...mk('code',i),isCore:i===0}));
  assert.equal(recalcReconHealth9('30.f',{rows:nonCore}).status,'rejected');
  const contra=[{...mk('sector',0),recovered:false,recoverDate:'2026-12-05'}];
  assert.equal(recalcReconHealth9('30.d',{rows:contra}).status,'rejected');
  assert.equal(recalcReconHealth9('30.d',
    {rows:[mk('sector',0)],kind:'core-stock-recovery-order'}).status,'rejected');
});

test('40.a 容量:参与率金额复算,声称不符与超门槛不可执行',()=>{
  const rs=rows(40,i=>({code:code(i),plannedAmount:i<20?1e6:2e7,
    avgDailyAmount:1e8,floatMarketCap:5e9}));
  const r=recalcReconHealth9('40.a',{rows:rs,ctx:{maxParticipationPct:5}});
  assert.equal(r.status,'insufficient-samples');
  assert.equal(r.computed.numerator,0);
  assert.equal(r.computed.denominator,20);
  assert.equal(r.computed.metrics.participationEligibleCount,20);
  assert.equal(r.computed.metrics.ineligibleCount,20);
  assert.equal(r.computed.metrics.unknownCount,20);
  assert.equal(r.computed.metrics.coveragePct,50);
  assert.equal(r.computed.metrics.buckets['>5%'].n,20);
  const priced=rs.map(r=>({...r,price:10,limitUp:11,limitDown:9,volume:1200}));
  const available=recalcReconHealth9('40.a',{rows:priced,ctx:{maxParticipationPct:5}});
  assert.equal(available.status,'recalculated-unclaimed');
  assert.equal(available.computed.numerator,20);
  assert.equal(available.computed.denominator,40);
  assert.equal(available.computed.metrics.coveragePct,100);
  const lie=rs.map((x,i)=>i===0?{...x,participationPct:9}:x);
  assert.equal(recalcReconHealth9('40.a',
    {rows:lie,ctx:{maxParticipationPct:5}}).status,'rejected');
  assert.equal(recalcReconHealth9('40.a',{rows:rs}).status,'rejected'); // 缺门槛不自定
});

test('STR04 分层:逐行分 regime 复算期望/胜率/健康,加权勾稽',()=>{
  const rs=rows(80,i=>({regime:i<40?'bull':'bear',
    returnPct:i<40?2:-1}));
  const r=recalcReconHealth9('STR04',{rows:rs,
    claimed:{weightedExpectancyPct:0.5,regimes:2}});
  assert.equal(r.status,'ok-recalculated');
  assert.equal(r.computed.metrics.strata.bull.health,'healthy');
  assert.equal(r.computed.metrics.strata.bear.health,'degraded');
  assert.deepEqual(r.computed.metrics.insufficientRegimes,[]);
  const one=rows(40,()=>({regime:'bull',returnPct:1}));
  assert.equal(recalcReconHealth9('STR04',{rows:one}).status,'rejected');
});

test('STR09 名册:退市停牌被排除拒绝,未来名册拒绝,齐备复算',()=>{
  const rs=rows(5,i=>({code:code(i),includedInStudy:true,
    rosterStatus:['listed','listed','delisted','trading-halt','ST'][i],
    listedDate:'2020-01-01',
    ...(i===2?{delistDate:'2026-06-01'}:{})}));
  const r=recalcReconHealth9('STR09',{rows:rs,ctx:{asOfDay:'2026-01-01'}});
  assert.equal(r.status,'recalculated-unclaimed');
  assert.equal(r.computed.metrics.delisted,1);
  const excl=rs.map((x,i)=>i===2?{...x,includedInStudy:false}:x);
  assert.equal(recalcReconHealth9('STR09',
    {rows:excl,ctx:{asOfDay:'2026-01-01'}}).status,'rejected');
  const future=rs.map((x,i)=>i===0?{...x,listedDate:'2027-01-01'}:x);
  assert.equal(recalcReconHealth9('STR09',
    {rows:future,ctx:{asOfDay:'2026-01-01'}}).status,'rejected');
});

test('通用门:未来函数/重复冲突/无效行不缩分母/价格复算',()=>{
  const base=rows(40,i=>({regime:i<20?'a':'b',returnPct:1}));
  const future=base.map((x,i)=>i===0?{...x,firstKnownAt:T+1}:x);
  assert.equal(recalcReconHealth9('STR04',{rows:future}).status,'rejected');
  const dup=[...base,{...base[0],returnPct:9}];
  assert.equal(recalcReconHealth9('STR04',{rows:dup}).status,'rejected');
  const invalid=[...base,row(99,{regime:'a'})].map((x,i)=>
    i===40?{...x,source:''}:x);
  assert.equal(recalcReconHealth9('STR04',{rows:invalid}).status,
    'incomplete-denominator');
  const priced=rows(40,i=>({regime:i<20?'a':'b',buyPrice:10,sellPrice:11,
    returnPct:i===0?50:10}));
  assert.equal(recalcReconHealth9('STR04',{rows:priced}).status,'rejected');
});

test('hub派发接线:大小写归一,空载荷不冒充,未知编号仍undecided',()=>{
  const rs=rows(5,i=>({code:code(i),includedInStudy:true,rosterStatus:'listed'}));
  const r=dispatchIntegrated('str09',{rows:rs,ctx:{asOfDay:'2026-01-01'}});
  // 中央集成4：9 条改经 readback 统一派发（单入口防双路），
  // route 随之统一并附 manifest 分母清单状态，无清单如实 unverified。
  assert.equal(r.wired,true);assert.equal(r.route,'p1b-recon-health-readback');
  assert.equal(r.manifest.state,'unverified');
  assert.equal(r.id,'STR09');
  const empty=dispatchIntegrated('11.A',{});
  assert.equal(empty.wired,true);
  assert.equal(empty.status,'incomplete-denominator');
  assert.equal(dispatchIntegrated('NOPE-404',{}).state,'undecided');
});

test('后台只读接口适配:注入导出才算,缺导出如实unknown,未知编号拒绝',async()=>{
  const h=createReconHealthReadHandler(async id=>
    id==='STR09'?{rows:rows(3,i=>({code:code(i),includedInStudy:true,
      rosterStatus:'listed'})),ctx:{asOfDay:'2026-01-01'}}:null);
  const ok=await h({query:{id:'STR09'}});
  assert.equal(ok.ok,true);assert.equal(ok.state,'recalculated-unclaimed');
  const miss=await h({query:{id:'11.a'}});
  assert.equal(miss.ok,false);assert.equal(miss.state,'unknown');
  const bad=await h({query:{id:'FN022'}});
  assert.equal(bad.ok,false);assert.equal(bad.state,'rejected');
  assert.throws(()=>createReconHealthReadHandler(null));
});

test('触限有量不能证明本单可成交，双向越界拒绝',async()=>{
  const {limitFill}=await import('../public/nova/takeover-04.mjs');
  assert.deepEqual(limitFill('buy',14.51,14.51,11.87,14673600),
    {fillable:null,reason:'limit-up-queue-unconfirmed'});
  assert.deepEqual(limitFill('sell',9,11,9,1200),
    {fillable:null,reason:'limit-down-queue-unconfirmed'});
  for(const side of ['buy','sell']){
    assert.equal(limitFill(side,10,11,9,1200).fillable,true);
    assert.equal(limitFill(side,8.99,11,9,1200).fillable,false);
    assert.equal(limitFill(side,11.01,11,9,1200).fillable,false);
  }
  const rs=rows(1,i=>({code:'000158',tradeDate:'2024-10-08',
    atLimitUp:true,hit:true,price:14.51,limitUp:14.51,limitDown:11.87,volume:14673600}));
  const r=recalcReconHealth9('13.a',{rows:rs,ctx:{tradeDate:'2024-10-08'}});
  assert.equal(r.computed.numerator,0);
  assert.equal(r.computed.denominator,0);
  assert.equal(r.computed.ratePct,null);
  assert.equal(r.computed.metrics.unknownFillHitCount,1);
});

test('13.a 与 40.a 缺价量或触限有量均未知，零成交另列',()=>{
  for(const id of ['13.a','40.a']){
    const ctx={tradeDate:'2026-12-25',maxParticipationPct:5};
    const run=extra=>recalcReconHealth9(id,{ctx,rows:rows(1,i=>({code:'002101',tradeDate:ctx.tradeDate,
      plannedAmount:1066,avgDailyAmount:1e8,hit:true,atLimitUp:true,price:10.66,limitUp:10.66,
      limitDown:8.72,volume:14620600,...extra}))});
    for(const data of [{},{price:null},{price:undefined},{limitUp:null},{limitUp:undefined},
                        {volume:undefined},{volume:null}]){
      const r=run(data);
      assert.equal(r.computed.denominator,0);
      assert.equal(r.computed.ratePct,null);
    }
    const none=run({volume:0}).computed;
    assert.equal(none.denominator,1);
    assert.equal(none.numerator,id==='13.a'?1:0);
  }
});

test('12.a 与 ACT15 不把缺量、相反方向触限或未知声称当已执行',async()=>{
  const {limitFill}=await import('../public/nova/takeover-04.mjs');
  const {semanticHandlerFor}=await import('../public/nova/muse-wiring-semantics.mjs');
  const {C329_BINDINGS}=await import('../public/nova/muse-wiring-runtime.mjs');
  const run=semanticHandlerFor(C329_BINDINGS.find(x=>x.id==='12.a'));
  for(const side of ['buy','sell']){
    assert.equal(limitFill(side,10,11,9,0).fillable,false);
    for(const [price,volume] of [[9,100],[11,100],[10,null],[10,undefined]]){
      const q={side,price,volume,limitUp:11,limitDown:9};
      assert.equal(limitFill(side,price,11,9,volume).fillable,null);
      assert.equal(run(q).state,'missing');
    }
  }
  const {MOD050810_SPECS:{ACT15}}=await import('../public/nova/muse-semantics-mod050810.mjs');
  for(const claim of [true,false,null]){
    const orders=['desktop','mobile'].flatMap(client=>[
      {client,orderId:'a',ruleSet:'A',side:'buy',price:11,limitUp:11,limitDown:9,volume:200,claimedFillable:claim},
      {client,orderId:'b',ruleSet:'B',side:'sell',price:10,limitUp:11,limitDown:9,volume:200,claimedFillable:true}]);
    assert.equal(ACT15.check(ACT15,{orders}).state,'missing');
  }
});
