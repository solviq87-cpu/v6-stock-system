// batch71 line04 策略健康研究21逐样本复算层离线框架回归(独立新文件)
import test from 'node:test';
import assert from 'node:assert/strict';
import {STUDY21_IDS,recalcStudy21,strategyHealthRecalc}
  from '../public/nova/muse-batch71-line04-recalc.mjs';

const T=Date.parse('2026-12-10T00:00:00Z');
const row=(i,o={})=>({sampleId:`s${i}`,source:'pick-review-export',
  firstKnownAt:T,decisionAt:T+i*86400000,...o});
const rows=(n,f)=>Array.from({length:n},(_,i)=>row(i,f(i)));

test('21条齐全且编号与batch68研究类一致',()=>{
  assert.deepEqual(STUDY21_IDS,['09.a','09.o','09.p','09.r','41.c','41.d','42.b',
    '44.a','45.a','45.b','48.c','48.e','49.b','49.d','49.e','49.g',
    '51.a','51.b','51.c','51.d','53.e']);
});

test('09.o 价格逐样本复算收益+聚合比对通过,证据层级price-recomputed',()=>{
  const r=rows(30,i=>({code:'600000',gateDecision:'reject',benchmarkReturnPct:1,
    buyPrice:10,sellPrice:i<20?9:11,costPct:0.1}));
  const out=recalcStudy21('09.o',{rows:r,claimed:{denominator:30,numerator:20,ratePct:66.67}});
  assert.equal(out.status,'ok-recalculated');
  assert.equal(out.evidenceTier,'price-recomputed');
  assert.equal(out.longCycleConclusion,'not-assessed-no-long-cycle-promise');
  assert.equal(out.acceptance,'not-formally-accepted');
});

test('声称聚合与逐行复算不符=mismatch;未知声称键不静默通过',()=>{
  const r=rows(30,()=>({code:'600000',gateDecision:'reject',benchmarkReturnPct:0,returnPct:-1}));
  const out=recalcStudy21('09.o',{rows:r,claimed:{denominator:30,numerator:29,foo:1}});
  assert.equal(out.status,'mismatch');
  assert.deepEqual(out.uncomparedClaimedKeys,['foo']);
  assert.equal(out.evidenceTier,'claimed-returns');
});

test('未来函数/同id冲突/价格与声称收益不符/资格外混入=rejected',()=>{
  const base=rows(30,()=>({code:'600000',gateDecision:'reject',benchmarkReturnPct:0,returnPct:-1}));
  assert.equal(recalcStudy21('09.o',{rows:[...base.slice(1),
    row(99,{code:'600000',gateDecision:'reject',benchmarkReturnPct:0,returnPct:-1,firstKnownAt:T+999*86400000})]}).status,'rejected');
  assert.equal(recalcStudy21('09.o',{rows:[...base,{...base[0],returnPct:5}]}).status,'rejected');
  assert.equal(recalcStudy21('09.o',{rows:rows(30,()=>({code:'600000',gateDecision:'reject',
    benchmarkReturnPct:0,buyPrice:10,sellPrice:9,returnPct:50}))}).status,'rejected');
  assert.equal(recalcStudy21('09.o',{rows:rows(30,i=>({code:'600000',gateDecision:i>0?'reject':'accept',
    benchmarkReturnPct:0,returnPct:-1}))}).status,'rejected');
});

test('无效行不静默缩小分母=incomplete;相同重复行去重计数',()=>{
  const r=rows(30,()=>({code:'600000',gateDecision:'reject',benchmarkReturnPct:0,returnPct:-1}));
  const bad=recalcStudy21('09.o',{rows:[...r,{sampleId:'x'}]});
  assert.equal(bad.status,'incomplete-denominator');
  assert.equal(bad.computed.denominator,30);
  const dup=recalcStudy21('09.o',{rows:[...r,r[0]],claimed:{denominator:30,numerator:30}});
  assert.equal(dup.status,'ok-recalculated');
  assert.equal(dup.duplicatesExcluded,1);
});

test('样本不足不判统计结论:42.b 10样本=insufficient,edgeClaimAllowed=false',()=>{
  const out=recalcStudy21('42.b',{rows:rows(10,()=>({returnPct:5,marketReturnPct:1}))});
  assert.equal(out.status,'insufficient-samples');
  assert.equal(out.computed.metrics.edgeClaimAllowed,false);
  assert.equal(out.computed.metrics.excessPct,4);
});

test('48.c/48.e 配对消融逐行复算,门槛方向错判拒绝',()=>{
  const strong=rows(40,i=>({factor:'f',fullHit:i<30,ablatedHit:i<10}));
  assert.equal(recalcStudy21('48.c',{rows:strong,ctx:{minEffectPct:5}}).status,'recalculated-unclaimed');
  assert.equal(recalcStudy21('48.e',{rows:strong,ctx:{minEffectPct:5}}).status,'rejected');
  const weak=rows(40,i=>({factor:'f',fullHit:i<20,ablatedHit:i<19}));
  assert.equal(recalcStudy21('48.e',{rows:weak,ctx:{minEffectPct:5}}).status,'recalculated-unclaimed');
});

test('49.d 新闻泄漏/49.g 经验越截止/串类拒绝',()=>{
  const news=rows(30,i=>({dataKind:'news',baseHit:i<10,withHit:i<20,
    newsFirstKnownAt:T+i*86400000}));
  assert.equal(recalcStudy21('49.d',{rows:news,ctx:{newsFirstKnownChecked:true}}).status,'recalculated-unclaimed');
  assert.equal(recalcStudy21('49.d',{rows:news,ctx:{}}).status,'rejected');
  assert.equal(recalcStudy21('49.b',{rows:news}).status,'rejected');
  const hist=rows(30,i=>({dataKind:'history',baseHit:i<10,withHit:i<20,experienceDate:'2026-12-20'}));
  assert.equal(recalcStudy21('49.g',{rows:hist,ctx:{experienceCutoffDay:'2026-12-01'}}).status,'rejected');
});

test('51.a 公平排名:同hash通过,异hash拒绝;44.a原因合计=分子',()=>{
  const h='a'.repeat(64);
  const fair=[row(0,{dataHash:h}),row(1,{dataHash:h})];
  assert.equal(recalcStudy21('51.a',{rows:fair,claimed:{denominator:2,numerator:2}}).status,'ok-recalculated');
  assert.equal(recalcStudy21('51.a',{rows:[row(0,{dataHash:h}),row(1,{dataHash:'b'.repeat(64)})]}).status,'rejected');
  const missed=rows(10,i=>({missedRiser:i<3,reason:i<3?(i<2?'gate':'data'):undefined,
    returnPct:i<3?8:0}));
  const out=recalcStudy21('44.a',{rows:missed,ctx:{riseThresholdPct:5}});
  assert.equal(out.computed.numerator,3);
  assert.equal(out.computed.metrics.reasons.reduce((s,x)=>s+x.count,0),3);
});

test('45.b 对照组逐行复算分母=filter组;09.p/53.e分期期望',()=>{
  const ctl=[...rows(30,i=>({group:'filter',filterName:'f',hit:i<18})),
    ...Array.from({length:30},(_,i)=>row(100+i,{group:'control',filterName:'f',hit:i<9}))];
  const out=recalcStudy21('45.b',{rows:ctl});
  assert.equal(out.computed.denominator,30);
  assert.equal(out.computed.metrics.controlRatePct,30);
  assert.equal(out.computed.metrics.filterDeltaPct,30);
  const periods=[...rows(20,()=>({strategy:'s',period:'baseline',returnPct:2})),
    ...Array.from({length:20},(_,i)=>row(100+i,{strategy:'s',period:'recent',
      returnPct:-1,regimeAdjustedReturnPct:3}))];
  assert.equal(recalcStudy21('09.p',{rows:periods}).computed.metrics.degraded,true);
  const decay=recalcStudy21('53.e',{rows:periods});
  assert.equal(decay.computed.metrics.trueDecay,false); // 环境调整后不退化
});

test('strategyHealthRecalc:>=30逐样本复算比对,<30恒unknown不承诺长周期',()=>{
  const r=rows(30,i=>({buyPrice:10,sellPrice:i<15?11:9.5,costPct:0}));
  const out=strategyHealthRecalc({rows:r,claimed:{total:30,health:'healthy'}});
  assert.equal(out.status,'ok-recalculated');
  assert.equal(out.computed.winRate,50);
  const few=strategyHealthRecalc({rows:r.slice(0,10)});
  assert.equal(few.computed.health,'unknown');
  assert.equal(few.status,'insufficient-or-unknown');
  assert.equal(few.longCycleConclusion,'not-assessed-no-long-cycle-promise');
});

test('21条逐条最小样本冒烟:无信封字段碰撞,均可复算',()=>{
  const h='a'.repeat(64);
  const cases={
    '09.a':[rows(3,i=>({code:'60000'+i,tradeDate:'2026-12-10',dataComplete:i<2})),{}],
    '09.r':[rows(3,i=>({missed:true,anomalyKind:i<1?'stale':null})),{}],
    '41.c':[rows(30,i=>({selected:false,returnPct:i<5?9:0})),{ctx:{riseThresholdPct:5}}],
    '41.d':[rows(30,i=>({excluded:true,excludeReason:'risk',benchmarkReturnPct:1,returnPct:i<20?-2:3})),{}],
    '45.a':[rows(30,i=>({gateKind:'risk',returnPct:i<20?-3:2})),{}],
    '49.b':[rows(30,i=>({dataKind:'capital',baseHit:i<10,withHit:i<18})),{}],
    '49.e':[rows(30,i=>({dataKind:'fundamental',reportPeriod:'2026Q3',baseHit:i<10,withHit:i<18})),
      {ctx:{reportPeriod:'2026Q3'}}],
    '51.b':[[row(0,{from:'2026-01-01',to:'2026-12-01'}),row(1,{from:'2026-01-01',to:'2026-12-01'})],{}],
    '51.c':[[row(0,{benchmark:'CSI300'}),row(1,{benchmark:'CSI300'})],{}],
    '51.d':[[row(0,{fillRule:'next-open',costPct:0.1}),row(1,{fillRule:'next-open',costPct:0.1})],{}],
  };
  for(const[id,[r,extra]]of Object.entries(cases)){
    const out=recalcStudy21(id,{rows:r,...extra});
    assert.equal(out.status,'recalculated-unclaimed',`${id}:${JSON.stringify(out.violations)}`);
  }
  assert.ok(h);
});
