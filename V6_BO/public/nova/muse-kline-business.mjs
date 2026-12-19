// 多周期K线业务接线层(20261219): 5/15/30/60/日/周/月七档 ->
// 压力/支撑/突破/站稳/回踩承接/假突破/冲高回落 -> 六形态/十四/
// 36规则/22池/Radar 辅助证据。复用 muse-multitimeframe-kline 的
// 取数解析与结构计算,不重写指标;本层补 wave20-09 登记的缺口:
//  (1) 预取 byScale 弱校验: 逐根验 code/scale/source/adjust/单位/
//      OHLC/单调,伪造 bars 整档隔离,不进结构计算;
//  (2) 卡片七档恒占行: 缺失/样本不足/无效显未判定+原因,布尔
//      null 显未判定不冒充否,补站稳/回踩/趋势/距压力支撑/复权/
//      交叉校验/未完成标记;
//  (3) consumers 不再只宣称: 五个消费方各有 attach 函数,校验
//      对方形状(六形态6名/十四14条/36评估/22池/Radar事件数组)
//      后才挂辅助证据,形状不符拒绝挂载不洗白。
// 硬口径: 复权 adjust='sina-unverified' 随证据暴露,不与未复权
// 混算,更不喂给标 adjust='none' 的六形态复算冒充未复权;
// 量 volumeShares(股)/volumeHands(手=股/100) 双单位一致才收;
// forming 未完成K线与 barEnd>signalAt 未来K线一律剔除并计数
// (防未来);同族 kline-structure 七档只计1票,挂到五个消费方
// 新增票数恒0,不改形态/十四/36计数、不造入池、不造雷达事件、
// 不升级裁决。正式阈值/签收归主工程,acceptance 不自签。
import {SINA_SCALES,SINA_SCALE_LABEL,multiTimeframeEvidence,evidenceFlag as yn,trendAlignment}
  from './muse-multitimeframe-kline.mjs';
import {PATTERNS6} from './muse-wiring-batch1.mjs';
import {payloadRejection,simulatedMarker} from './muse-wiring-state.mjs';

export const KLINE_BUSINESS_CONSUMERS=Object.freeze(
  ['patterns6','fourteen','rules36','pools22','radar']);
const fin=v=>typeof v==='number'&&Number.isFinite(v);
const isObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const SIGNAL_AT=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const BAR_END=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
// batch91: 形态对不等于真实日历时刻(2026-02-30 99:99:99 此前整档 ok)。
const validStamp=v=>typeof v==='string'&&BAR_END.test(v)&&
  new Date(Date.parse(v.slice(0,10)+'T00:00:00Z'))
    .toISOString().slice(0,10)===v.slice(0,10)&&
  +v.slice(11,13)<=23&&+v.slice(14,16)<=59&&+v.slice(17,19)<=59;

// 逐根严格校验一档 bars;返回可用(已完成且不晚于 signalAt)子集。
// 任一根形状/来源/单位造假 -> 整档 invalid(不挑可用项洗白);
// forming/未来根是正常时点状态,只剔除计数不判整档无效。
export function validateKlineBars(bars,code,scale,signalAt){
  const out={scale,status:'missing',usable:[],total:0,
    excludedForming:0,excludedFuture:0,issues:[]};
  if(!SINA_SCALES.includes(scale)){out.status='invalid';
    out.issues.push('scale-unverified');return out;}
  if(bars==null)return out;
  if(!Array.isArray(bars)||bars.length>1023||
     payloadRejection(bars)||simulatedMarker(bars)){
    out.status='invalid';out.issues.push('bars-not-array-or-rejected');
    return out;}
  out.total=bars.length;
  if(bars.length===0)return out;
  let prevEnd='';
  for(const b of bars){
    const bad=!isObj(b)||b.code!==code||b.scale!==scale||
      b.source!=='sina-kline'||b.kind!=='native'||
      b.adjust!=='sina-unverified'||
      !validStamp(b.barEnd)||b.barEnd<=prevEnd||
      !['closed','forming'].includes(b.barState)||
      !['open','high','low','close','volumeShares','volumeHands']
        .every(k=>fin(b[k]))||
      b.open<=0||b.high<=0||b.low<=0||b.close<=0||b.high>1e6||
      b.volumeShares<0||b.volumeShares>1e12||
      // 单位一致: 手必须等于股/100,单位错位(把手当股)整档拒
      Math.abs(b.volumeHands-b.volumeShares/100)>
        Math.max(1e-9,b.volumeShares/100*1e-9)||
      b.low>Math.min(b.open,b.close)||
      b.high<Math.max(b.open,b.close)||
      payloadRejection(b)||simulatedMarker(b);
    if(bad){out.status='invalid';out.usable=[];
      out.issues.push('bar-shape-source-unit-or-ohlc-invalid');
      return out;}
    // 分钟/日档相邻收盘跳变>50%为字段错位;周/月档真实波动可超,不误杀
    const prev=out.usable[out.usable.length-1];
    // 只校验将进判定的根;forming/未来根已剔除,其价格不连坐整档
    if(scale<=240&&prev&&b.barState==='closed'&&
       !(typeof signalAt==='string'&&b.barEnd>signalAt)&&
       Math.abs(b.close/prev.close-1)>0.5){
      out.status='invalid';out.usable=[];
      out.issues.push('close-jump-over-50pct');return out;}
    prevEnd=b.barEnd;
    if(b.barState==='forming'){out.excludedForming++;continue;}
    if(typeof signalAt==='string'&&b.barEnd>signalAt){
      out.excludedFuture++;continue;}
    out.usable.push(b);
  }
  out.status=out.usable.length?'ok':'missing';
  if(!out.usable.length)out.issues.push('no-closed-bar-at-or-before-signalAt');
  return out;
}

const num=v=>fin(v)?String(v):'未判定';

// 七档恒占行卡片: 缺失档显未判定+原因,null 布尔显未判定。
export function klineBusinessCardRows(biz){
  if(!isObj(biz)||!Array.isArray(biz.perScaleState))
    return SINA_SCALES.map(s=>({label:`${SINA_SCALE_LABEL[s]}结构`,
      value:'未判定(业务证据缺失)',scale:s,state:'missing'}));
  return biz.perScaleState.map(st=>{
    const label=`${SINA_SCALE_LABEL[st.scale]}结构`;
    if(st.state!=='ok')
      return{label,scale:st.scale,state:st.state,
        value:`未判定(${st.reason})`,asOf:null};
    const m=st.metrics;
    return{label,scale:st.scale,state:'ok',asOf:st.asOf,
      value:`压力${num(m.resistance?.price)} 支撑${num(m.support?.price)} `+
        `距压力${num(m.distToResistancePct)}% 距支撑${num(m.distToSupportPct)}% `+
        `突破${yn(m.breakout)} 站稳${yn(m.stood)} 回踩承接${yn(m.pullbackAccept)} `+
        `假突破${yn(m.falseBreakout)} 冲高回落风险${yn(m.rushFallRisk)} `+
        `趋势向上${yn(m.trendUp)} 量比20=${num(m.volumeRatio20)} `+
        `放量${yn(m.volumeExpansion)} 复权未核实`+
        `${st.crossChecked===true?' 末根与报价已交叉校验':
          st.crossChecked===false?' 末根与报价未对齐':' 末根未与报价校验'}`+
        `${st.incompleteLast?' 末根未完成(不进判定)':''}`};
  });
}

function summarizeFrames(states){
  const frames=states.filter(s=>s.state==='ok');
  const where=k=>frames.filter(s=>s.metrics[k]===true).map(s=>s.scale);
  return {breakoutScales:where('breakout'),stoodScales:where('stood'),
    pullbackAcceptScales:where('pullbackAccept'),falseBreakoutScales:where('falseBreakout'),
    rushFallScales:where('rushFallRisk'),trendUpScales:where('trendUp'),
    trendAligned:trendAlignment(frames.map(s=>({status:s.state,metrics:s.metrics})))};
}

// 主入口: byScale 为 parseSinaKline/fetchMultiTimeframeKline 的
// bars(或等形预取);perScale 可选带 crossChecked/incompleteLast。
export function buildKlineBusiness({code,signalAt,byScale,perScale}={}){
  const base={kind:'calculated',source:'sina-kline-multitimeframe',
    adjust:'sina-unverified',volumeUnit:'volumeShares=股,volumeHands=手(股/100)',
    voteGroup:'kline-structure',structureVotes:0,evidenceVotesAdded:0,
    canUpgradeVerdict:false,canCreatePoolMembership:false,
    canCreateRadarEvent:false,auxiliaryOnly:true,
    acceptance:'not-formally-accepted'};
  if(typeof code!=='string'||!/^\d{6}$/.test(code)||
     !validStamp(signalAt)||
     !isObj(byScale))
    return{...base,status:'invalid',code:code??null,signalAt:signalAt??null,
      perScaleState:[],okScales:[],issues:['code-signalAt-or-byScale-invalid']};
  const issues=[];
  for(const k of Object.keys(byScale))
    if(!SINA_SCALES.includes(Number(k)))
      issues.push(`unknown-scale-${k}-ignored`);
  const validated={},perScaleState=[];
  for(const scale of SINA_SCALES){
    const v=validateKlineBars(byScale[scale],code,scale,signalAt);
    validated[scale]=v.usable;
    const meta=isObj(perScale?.[scale])?perScale[scale]:{};
    perScaleState.push({scale,label:SINA_SCALE_LABEL[scale],
      state:v.status==='invalid'?'invalid'
        :v.usable.length>=10?'ok':'missing',
      reason:v.status==='invalid'?v.issues.join(',')
        :v.usable.length>=10?'ok'
        :v.total===0?'该档无数据'
        :`已完成K线${v.usable.length}根不足10根`,
      barsTotal:v.total,barsUsable:v.usable.length,
      excludedForming:v.excludedForming,
      excludedFuture:v.excludedFuture,
      incompleteLast:v.excludedForming>0||meta.incompleteLast===true,
      crossChecked:typeof meta.crossChecked==='boolean'
        ?meta.crossChecked:null,
      adjust:'sina-unverified',metrics:null,asOf:null});
    if(v.status==='invalid')issues.push(`scale-${scale}:${v.issues.join(',')}`);
  }
  const ev=multiTimeframeEvidence(validated,code,signalAt);
  for(const st of perScaleState){
    const f=ev.frames?.[st.scale];
    if(st.state==='ok'&&f?.status==='ok'){
      st.metrics=f.metrics;st.asOf=f.asOf;
    }else if(st.state==='ok'){st.state='missing';
      st.reason='结构计算样本不足';}
  }
  const okScales=perScaleState.filter(s=>s.state==='ok').map(s=>s.scale);
  const biz={...base,status:okScales.length?'ok':'missing',code,signalAt,
    date:signalAt.slice(0,10),perScaleState,okScales,
    missingScales:SINA_SCALES.filter(s=>!okScales.includes(s)),
    // 压力/支撑/突破/回踩跨周期汇总: 只列档位不叠加票数
    summary:summarizeFrames(perScaleState),
    structureVotes:ev.structureVotes??0,
    voteNote:'同指标族跨周期只计1票,挂五消费方新增0票,不抬高成功率',
    consumers:Object.fromEntries(KLINE_BUSINESS_CONSUMERS.map(c=>
      [c,'auxiliary-attachable'])),
    issues};
  biz.cardRows=klineBusinessCardRows(biz);
  return biz;
}

// 挂载前业务证据自洽校验: 伪造票数/可升级/异股/未来 asOf 整组拒。
function businessOk(biz,consumerCode){
  if(!isObj(biz)||biz.status!=='ok'||!/^\d{6}$/.test(biz.code??'')||
     !validStamp(biz.signalAt)||
     biz.adjust!=='sina-unverified'||
     biz.voteGroup!=='kline-structure'||
     ![0,1].includes(biz.structureVotes)||
     biz.evidenceVotesAdded!==0||biz.canUpgradeVerdict!==false||
     biz.canCreatePoolMembership!==false||
     biz.canCreateRadarEvent!==false||biz.auxiliaryOnly!==true||
     !Array.isArray(biz.okScales)||biz.okScales.length===0||
     biz.okScales.some(s=>!SINA_SCALES.includes(s))||
     new Set(biz.okScales).size!==biz.okScales.length||
     !Array.isArray(biz.perScaleState)||
     biz.perScaleState.length!==SINA_SCALES.length)
    return 'business-shape-or-vote-forged';
  if(consumerCode!==biz.code)
    return 'code-mismatch';
  if(!Array.isArray(biz.missingScales)||
     JSON.stringify([...biz.okScales,...biz.missingScales]
       .sort((a,b)=>a-b))!==JSON.stringify(SINA_SCALES)||
     !Array.isArray(biz.cardRows)||biz.cardRows.length!==7||
     !isObj(biz.summary))
    return 'missingScales-cardRows-or-summary-forged';
  for(const k of['breakoutScales','stoodScales','pullbackAcceptScales',
      'falseBreakoutScales','rushFallScales','trendUpScales'])
    if(!Array.isArray(biz.summary[k])||
       biz.summary[k].some(x=>!biz.okScales.includes(x)))
      return 'summary-scales-forged';
  for(const st of biz.perScaleState){
    if(!isObj(st)||!SINA_SCALES.includes(st.scale))
      return 'perScaleState-forged';
    if(st.state==='ok'){
      if(!isObj(st.metrics)||!validStamp(st.asOf)||
         st.asOf>biz.signalAt)
        return 'frame-asOf-after-signalAt-or-metrics-missing';
      const m=st.metrics;
      const boolOrNull=v=>v===null||typeof v==='boolean';
      const lvl=v=>v===null||(isObj(v)&&fin(v.price)&&v.price>0);
      if(!lvl(m.resistance)||!lvl(m.support)||
         !['breakout','stood','pullbackAccept','falseBreakout',
           'rushFallRisk','trendUp','volumeExpansion']
           .every(k=>boolOrNull(m[k]))||
         !(m.volumeRatio20===null||
           (fin(m.volumeRatio20)&&m.volumeRatio20>=0))||
         !['distToResistancePct','distToSupportPct']
           .every(k=>m[k]===null||fin(m[k])))
        return 'frame-metrics-domain-forged';
    }
  }
  // 复核每一组汇总的具体周期与票数，不能只检查档位是否合法。
  const derived=summarizeFrames(biz.perScaleState);
  if(new Set(biz.perScaleState.map(s=>s.scale)).size!==SINA_SCALES.length||
     Object.entries(derived).some(([k,v])=>JSON.stringify(biz.summary[k])!==JSON.stringify(v))||
     biz.structureVotes!==Number(derived.breakoutScales.length>0)||
     JSON.stringify(biz.cardRows)!==
       JSON.stringify(klineBusinessCardRows(biz)))
    return 'perScaleState-trend-or-cardRows-forged';
  const okFromState=biz.perScaleState.filter(s=>s.state==='ok')
    .map(s=>s.scale);
  if(JSON.stringify(okFromState)!==JSON.stringify(biz.okScales))
    return 'okScales-mismatch-perScaleState';
  return null;
}
const auxiliaryOf=biz=>({code:biz.code,signalAt:biz.signalAt,
  adjust:biz.adjust,volumeUnit:biz.volumeUnit,
  voteGroup:biz.voteGroup,structureVotes:biz.structureVotes,
  evidenceVotesAdded:0,okScales:[...biz.okScales],
  missingScales:[...biz.missingScales],summary:biz.summary,
  cardRows:biz.cardRows,auxiliaryOnly:true,
  canUpgradeVerdict:false,canCreatePoolMembership:false,
  canCreateRadarEvent:false});
const clone=v=>JSON.parse(JSON.stringify(v));
const rejected=(consumer,reason)=>({status:'rejected',reason,consumer,
  votesAdded:0,membershipChanged:false,eventsCreated:0,
  verdictChanged:false});
const attached=(consumer,biz,extra={})=>({status:'attached',
  consumer:{...clone(consumer),klineAuxiliary:auxiliaryOf(biz)},
  votesAdded:0,membershipChanged:false,eventsCreated:0,
  verdictChanged:false,...extra});

// 六形态: 须为 computePatterns6 同形(6名顺序一致);K线复权未核实,
// 只挂辅助,不改形态指标/判定,更不冒充未复权输入。
export function attachToPatterns6(result,biz){
  if(!isObj(result)||!Array.isArray(result.patterns)||
     result.patterns.length!==PATTERNS6.length||
     result.patterns.some((p,i)=>!isObj(p)||p.name!==PATTERNS6[i]))
    return rejected(result,'patterns6-shape-invalid');
  const bad=businessOk(biz,result.code);
  if(bad)return rejected(result,bad);
  return attached(result,biz,{patternsUnchanged:result.patterns.length});
}
// 十四: 须为 recheckFourteen 同形(total=14);不改 hit/miss/unknown。
export function attachToFourteen(recheck,biz){
  if(!isObj(recheck)||recheck.total!==14||
     !['hit','miss','unknown'].every(k=>Number.isInteger(recheck[k])&&
       recheck[k]>=0&&recheck[k]<=14)||
     recheck.hit+recheck.miss+recheck.unknown!==14)
    return rejected(recheck,'fourteen-shape-invalid');
  const bad=businessOk(biz,recheck.code);
  if(bad)return rejected(recheck,bad);
  return attached(recheck,biz,{countsUnchanged:{
    hit:recheck.hit,miss:recheck.miss,unknown:recheck.unknown}});
}
// 36规则: 接受 evaluations 数组形(core-chain 证据行)或
// {evaluations:[...]} 视图形;不改研究候选/未命中计数,不判正式hit。
export function attachToRules36(rules36,biz,code){
  const rows=Array.isArray(rules36)?rules36
    :isObj(rules36)&&Array.isArray(rules36.evaluations)
      ?rules36.evaluations:null;
  const targetCode=code??rows?.[0]?.code??null;
  if(!rows||rows.length===0||rows.length>36||
     rows.some(r=>!isObj(r)||r.code!==targetCode)||
     new Set(rows.map(r=>r.id).filter(x=>x!=null)).size!==
       rows.filter(r=>r.id!=null).length)
    return rejected(rules36,'rules36-shape-invalid');
  const bad=businessOk(biz,code??rows[0].code??null);
  if(bad)return rejected(rules36,bad);
  const wrapped=Array.isArray(rules36)?{evaluations:rules36}:rules36;
  return attached(wrapped,biz,{evaluationsUnchanged:rows.length});
}
// 22池: poolBoard 数组形,恰22池 id 唯一;只挂辅助,入池/计数不变。
const POOL22_IDS=new Set(['ranked','quant','auction','intraday',
  'relay-first','relay-second','relay-next','movement','conditions',
  'focused','matches','trend','ztpre','scan','steady','smallyang',
  'pre','buzhang','limits','wash','preseal','shortline']);
export function attachToPools22(poolBoard,biz,code){
  // batch91: 任意 22 个伪造 id/负计数此前照常 attached。
  if(!Array.isArray(poolBoard)||poolBoard.length!==22||
     poolBoard.some(p=>!isObj(p)||!POOL22_IDS.has(p.id)||
       !(p.count==null||(Number.isInteger(p.count)&&p.count>=0)))||
     new Set(poolBoard.map(p=>p.id)).size!==22)
    return rejected(poolBoard,'pools22-shape-invalid');
  const bad=businessOk(biz,code);
  if(bad)return rejected(poolBoard,bad);
  const countsBefore=poolBoard.map(p=>p.count??null);
  const r=attached({pools:poolBoard},biz,
    {poolsUnchanged:22,countsBefore});
  r.countsAfter=r.consumer.pools.map(p=>p.count??null);
  r.membershipChanged=JSON.stringify(countsBefore)!==
    JSON.stringify(r.countsAfter);
  return r;
}
// Radar: computeRadarOffline 同形(events 数组);不造事件、不改新鲜数。
export function attachToRadar(radar,biz){
  if(!isObj(radar)||!Array.isArray(radar.events)||
     radar.events.length>1000||
     radar.events.some(e=>!isObj(e)||
       (e.code!=null&&e.code!==radar.code)))
    return rejected(radar,'radar-shape-invalid');
  const bad=businessOk(biz,radar.code);
  if(bad)return rejected(radar,bad);
  return attached(radar,biz,{eventsUnchanged:radar.events.length});
}
