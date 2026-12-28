// P1-B113 对账/策略健康回读接线+STR05配对复算专项（合成行只验逻辑）
import test from 'node:test';
import assert from 'node:assert/strict';
import {P1B_RECON_HEALTH_IDS,dispatchReconHealth,recalcStr05,
  verifyExportManifest,verifyReadbackPair,createReconHealthReadbackHandler,
  sampleIdSetFingerprint,rowsFingerprint,normalizeReconHealthId}
  from '../public/nova/muse-p1b-recon-health-readback.mjs';
import {STUDY21_IDS} from '../public/nova/muse-batch71-line04-recalc.mjs';
import {RECON_HEALTH9_IDS}
  from '../public/nova/muse-p1b-recon-health-recalc.mjs';

const T=Date.parse('2026-12-18T07:00:00Z');
const row=(i,extra={})=>({sampleId:`s${i}`,source:'export-a',
  firstKnownAt:T,decisionAt:T,...extra});
const rows=(n,fn)=>Array.from({length:n},(_,i)=>row(i,fn(i)));
const code=i=>String(600000+i);
// STR05 正样本：40 样本，单信号命中16、共振命中24，增益20pp
const str05Rows=()=>rows(40,i=>({code:code(i),
  singleHit:i<16,combinedHit:i<24,
  singleReturnPct:i<16?2:-1,combinedReturnPct:i<24?2:-1}));

test('31条注册表=研究21+对账健康9+STR05,无重叠,大小写归一',()=>{
  assert.equal(P1B_RECON_HEALTH_IDS.length,31);
  assert.equal(new Set(P1B_RECON_HEALTH_IDS).size,31);
  for(const id of [...STUDY21_IDS,...RECON_HEALTH9_IDS,'STR05'])
    assert.ok(P1B_RECON_HEALTH_IDS.includes(id),id);
  assert.equal(normalizeReconHealthId('str05'),'STR05');
  assert.equal(normalizeReconHealthId('11.A'),'11.a');
  assert.equal(normalizeReconHealthId('FN022'),null);
  assert.equal(dispatchReconHealth('FN022',{}).wired,false);
});

test('STR05 同一样本配对复算:命中率/增益/四象限/期望增益,声称比对',()=>{
  const r=recalcStr05({rows:str05Rows(),
    claimed:{denominator:40,numerator:24,singleRatePct:40,
      combinedRatePct:60,gainPct:20}});
  assert.equal(r.status,'ok-recalculated');
  assert.equal(r.computed.metrics.bothHit,16);
  assert.equal(r.computed.metrics.combinedOnly,8);
  assert.equal(r.computed.metrics.singleOnly,0);
  assert.equal(r.computed.metrics.neither,16);
  assert.ok(r.computed.metrics.expectancyGainPct>0);
  assert.equal(r.acceptance,'not-formally-accepted');
  const bad=recalcStr05({rows:str05Rows(),claimed:{gainPct:30}});
  assert.equal(bad.status,'mismatch');
  const unk=recalcStr05({rows:str05Rows(),claimed:{foo:1}});
  assert.deepEqual(unk.uncomparedClaimedKeys,['foo']);
});

test('STR05 拒绝面:缺一臂/未来函数/重复冲突/样本不足/无效行不缩分母',()=>{
  const missArm=str05Rows().map((x,i)=>i===0?{...x,combinedHit:undefined}:x);
  assert.equal(recalcStr05({rows:missArm}).status,'rejected');
  const future=str05Rows().map((x,i)=>i===0?{...x,firstKnownAt:T+1}:x);
  assert.equal(recalcStr05({rows:future}).status,'rejected');
  const dup=[...str05Rows(),{...str05Rows()[0],combinedHit:false}];
  assert.equal(recalcStr05({rows:dup}).status,'rejected');
  assert.equal(recalcStr05({rows:str05Rows().slice(0,10)}).status,
    'insufficient-samples');
  const invalid=[...str05Rows(),row(99,{singleHit:true,combinedHit:true,source:''})];
  const r=recalcStr05({rows:invalid});
  assert.equal(r.status,'incomplete-denominator');
  assert.equal(r.computed.denominator,40);
  // 收益只给一臂拒绝；全无收益降级 hits-only 不冒充
  const halfRet=str05Rows().map((x,i)=>i===0?{...x,combinedReturnPct:undefined}:x);
  assert.equal(recalcStr05({rows:halfRet}).status,'rejected');
  const hitsOnly=str05Rows().map(({singleReturnPct,combinedReturnPct,...x})=>x);
  const h=recalcStr05({rows:hitsOnly});
  assert.equal(h.computed.metrics.evidenceTier,'paired-hits-only');
  assert.equal(h.computed.metrics.expectancyGainPct,null);
});

test('统一派发:研究21与对账9经本层可达,空载荷不冒充',()=>{
  const study=rows(30,i=>({code:'600000',gateDecision:'reject',
    benchmarkReturnPct:1,buyPrice:10,sellPrice:i<20?9:11,costPct:0.1}));
  const r1=dispatchReconHealth('09.O',{rows:study});
  assert.equal(r1.wired,true);assert.equal(r1.id,'09.o');
  assert.equal(r1.status,'recalculated-unclaimed');
  assert.equal(r1.manifest.state,'unverified'); // 无清单不冒充全集
  const roster=rows(5,i=>({code:code(i),includedInStudy:true,
    rosterStatus:'listed'}));
  const r2=dispatchReconHealth('str09',
    {rows:roster,ctx:{asOfDay:'2026-01-01'}});
  assert.equal(r2.status,'recalculated-unclaimed');
  assert.equal(dispatchReconHealth('11.a',{}).status,'incomplete-denominator');
});

test('导出清单:齐备全等verified,漏行mismatch停算,缺失unverified',()=>{
  const rs=str05Rows();
  const manifest={rowCount:40,sampleIdHash:sampleIdSetFingerprint(rs),
    exportRevision:'rev-1'};
  assert.equal(verifyExportManifest({rows:rs,manifest}).state,'verified');
  const ok=dispatchReconHealth('STR05',{rows:rs,manifest});
  assert.equal(ok.status,'recalculated-unclaimed');
  assert.equal(ok.manifest.state,'verified');
  // 清单声称40行实际只给39行（漏行）→ 停算，保留原复算状态备查
  const leaked=dispatchReconHealth('STR05',{rows:rs.slice(0,39),manifest});
  assert.equal(leaked.status,'rejected');
  assert.equal(leaked.recalcStatus,'recalculated-unclaimed');
  assert.equal(leaked.manifest.state,'mismatch');
  // 串样本：行数对但样本集指纹不符
  const swapped=rs.map((x,i)=>i===0?{...x,sampleId:'other'}:x);
  assert.equal(verifyExportManifest({rows:swapped,manifest}).state,'mismatch');
  assert.equal(verifyExportManifest({rows:rs}).state,'unverified');
  assert.equal(verifyExportManifest({rows:rs,manifest:{rowCount:40}}).state,
    'unverified');
});

test('指纹:行序不敏感,内容敏感',()=>{
  const rs=str05Rows();
  assert.equal(rowsFingerprint(rs),rowsFingerprint([...rs].reverse()));
  const changed=rs.map((x,i)=>i===0?{...x,combinedHit:false}:x);
  assert.notEqual(rowsFingerprint(rs),rowsFingerprint(changed));
});

test('双读回读:一致才算,漂移停算不呈现计算值,缺失/错误如实unknown',async()=>{
  const input={rows:str05Rows(),
    manifest:{rowCount:40,sampleIdHash:sampleIdSetFingerprint(str05Rows()),
      exportRevision:'rev-1'}};
  const ok=verifyReadbackPair('STR05',input,structuredClone(input));
  assert.equal(ok.ok,true);
  assert.equal(ok.readback.state,'consistent');
  assert.equal(ok.readback.reads,2);
  // 行序不同不算漂移
  const reordered={...input,rows:[...input.rows].reverse()};
  assert.equal(verifyReadbackPair('STR05',input,reordered).ok,true);
  // 回读时样本被改 → drift，只报差异组件名不回显载荷
  const drifted=structuredClone(input);
  drifted.rows[0].combinedHit=false;
  const d=verifyReadbackPair('STR05',input,drifted);
  assert.equal(d.ok,false);assert.equal(d.state,'readback-drift');
  assert.deepEqual(d.differences,['rows']);
  assert.equal(d.computed,undefined);
  // revision 漂移同样停
  const revDrift=structuredClone(input);
  revDrift.manifest.exportRevision='rev-2';
  assert.equal(verifyReadbackPair('STR05',input,revDrift).state,
    'readback-drift');
  assert.equal(verifyReadbackPair('STR05',input,null).state,'unknown');
  assert.equal(verifyReadbackPair('NOPE',input,input).state,'rejected');

  let calls=0;
  const h=createReconHealthReadbackHandler(async(id,q,phase)=>{
    calls++;assert.ok(phase==='read'||phase==='readback');
    return structuredClone(input);});
  const viaHandler=await h({query:{id:'str05'}});
  assert.equal(viaHandler.ok,true);assert.equal(calls,2);
  const missing=createReconHealthReadbackHandler(async()=>null);
  assert.equal((await missing({query:{id:'STR05'}})).state,'unknown');
  const boom=createReconHealthReadbackHandler(async()=>{throw new Error('x');});
  const e=await boom({query:{id:'STR05'}});
  assert.equal(e.state,'unknown');assert.equal(e.reason,'sample-export-error');
  assert.equal((await h({query:{id:'FN022'}})).state,'rejected');
  assert.throws(()=>createReconHealthReadbackHandler(null));
});
