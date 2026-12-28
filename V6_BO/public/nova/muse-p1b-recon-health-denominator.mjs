// 326 路02 对账全集/分母指纹：B1 9 + C2a 分母子集 21 = 30 条统一
// 全集判定层。既有三层各管一段：recalc 逐行复算（只证给定行自洽，
// 无清单时也报 ok-recalculated）、readback 双读+旧两键清单、manifest
// 严格三指纹（只证行集与给定清单自洽）。缺口：没有一层回答"这批行
// 是不是该编号的全集"，消费者读到 ok-recalculated 容易误当全集已验；
// 历史行（事后取数）与当时名册（as-of roster，含事后退市/停牌）
// 也无标注区分，幸存者偏差可蒙混。本层补统一 fail-closed 判定：
//  1) 30 条注册表逐条登记全集定义/来源要求/缺真值清单；49.d 为
//     E4 外部项不在本波范围，如实标注不纳入；
//  2) 来源标注 exportLabel.kind 必填（字段名避开信封 provenance 强来源键碰撞，同 STR09 改名口径）：asof-roster-export /
//     backend-export / historical-rows / live-export。名册类
//     （11.a/13.a 当日全市场名册、STR09 当时名册）只认
//     asof-roster/backend 导出，historical-rows 一律标
//     historical-rows-not-asof-roster 停在 unverified，不冒充
//     当时名册；研究样本类历史行合法，但须如实标注；
//  3) 全集成立须四件齐：逐行复算通过 + 严格 manifest 三指纹
//     verified + 来源标注合规 + 集成方 opts 钉住期望（身份/
//     分母指纹/分母计数至少一件）。载荷自带 expected* 不参与
//     判定，导出方自签清单不能自证全集；
//  4) 缺真值如实分级：无行 missing；有行缺件 unverified 并逐件
//     列 missingTruth；清单/指纹不符 mismatch；违规 rejected。
//     未达 verified-candidate 时 denominator 停显（null），复算值
//     只以 diagnosticComputed 呈现并标注非全集结论。
// 红线：verified-candidate 只是提请中央裁决的候选，不转完整、
// 不签收；acceptance 恒 not-formally-accepted。本层不造行、不读
// 生产库、不联网；真实全集行由集成方注入。
import {payloadRejection,simulatedMarker} from './muse-wiring-state.mjs';
import {dispatchReconHealth,normalizeReconHealthId,hasStrictManifest,
  rowsFingerprint,sampleIdSetFingerprint}
  from './muse-p1b-recon-health-readback.mjs';
import {verifySampleManifest,denominatorFingerprint}
  from './muse-p1b-manifest.mjs';
import {RECON_HEALTH9_IDS,RECON_HEALTH9_SPECS}
  from './muse-p1b-recon-health-recalc.mjs';
import {STUDY21_SPECS} from './muse-batch71-line04-recalc.mjs';

const isObj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const fin=v=>typeof v==='number'&&Number.isFinite(v);
const dayOk=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&
  !Number.isNaN(Date.parse(v+'T00:00:00Z'))&&
  new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;

// C2a 中归 recon-health 回读判定的分母子集（中央台账 2026-12-19）：
// 研究 20（STUDY21 除 49.d 外）+ STR05。49.d 属 E4 外部数据，
// 不在本波 30 条内，单独标注防误纳。
export const RECON_C2A_DENOMINATOR_IDS=Object.freeze(
  ['09.a','09.o','09.p','09.r','41.c','41.d','42.b','44.a','45.a',
   '45.b','48.c','48.e','49.b','49.e','49.g','51.a','51.b','51.c',
   '51.d','53.e','STR05'].sort());
export const RECON_B1_IDS=RECON_HEALTH9_IDS;
export const RECON_DENOMINATOR_IDS=Object.freeze(
  [...RECON_B1_IDS,...RECON_C2A_DENOMINATOR_IDS].sort());
export const RECON_EXTERNAL_IDS=Object.freeze(['49.d']);

// 全集定义与来源要求。category: roster-day=当日/当时名册类，
// 历史行不冒充；universe-rows=全集行导出类；study-samples=研究
// 样本类（历史行合法须标注）。missingTruth 为当前真实缺件登记，
// 集成方供数后逐件销项，不预先声称已供。
const B1_SPECS={
 '11.a':{category:'roster-day',universe:'普跌日当日全市场名册行（代码/板块/选中标记/当日收益）',
   ctxRequired:['tradeDate','panicThresholdPct'],
   missingTruth:['当日全市场名册真实导出','恐慌阈值正式值','严格manifest','集成方钉住期望']},
 '11.b':{category:'universe-rows',universe:'普跌日各策略候选全集行（过滤判定/暴露/错选标记）',
   ctxRequired:[],missingTruth:['策略候选全集真实导出','严格manifest','集成方钉住期望']},
 '13.a':{category:'roster-day',universe:'当日全市场名册行（涨停标记/命中标记/价量可成交性）',
   ctxRequired:['tradeDate'],
   missingTruth:['当日全市场名册真实导出','严格manifest','集成方钉住期望']},
 '30.d':{category:'universe-rows',universe:'全部板块恢复序列行（谷底日/恢复日/回撤）',
   ctxRequired:[],missingTruth:['板块全集恢复序列真实导出','严格manifest','集成方钉住期望']},
 '30.f':{category:'universe-rows',universe:'核心股全集恢复序列行（isCore 资格须后端真值）',
   ctxRequired:[],missingTruth:['核心股资格真值','恢复序列真实导出','严格manifest','集成方钉住期望']},
 '30.g':{category:'universe-rows',universe:'全部策略信号恢复序列行',
   ctxRequired:[],missingTruth:['策略信号全集真实导出','严格manifest','集成方钉住期望']},
 '40.a':{category:'universe-rows',universe:'机会全集行（计划金额/日均成交额流动性分母）',
   ctxRequired:['maxParticipationPct'],
   missingTruth:['机会全集与成交额真实导出','容量门槛正式值','严格manifest','集成方钉住期望']},
 'STR04':{category:'universe-rows',universe:'各市场环境分层样本全集行（regime/收益/决策时点）',
   ctxRequired:[],missingTruth:['分层样本真实导出','严格manifest','集成方钉住期望']},
 'STR09':{category:'roster-day',universe:'asOfDay 当时名册全集行（含事后退市/停牌/ST，上市退市日）',
   ctxRequired:['asOfDay'],
   missingTruth:['当时名册真实导出（含退市停牌）','严格manifest','集成方钉住期望']},
};
const studySpec=id=>({category:'study-samples',
  universe:`研究样本全集行（${STUDY21_SPECS[id]?.title??id}，逐样本时点/来源齐备）`,
  ctxRequired:[],missingTruth:['研究样本全集真实导出','严格manifest','集成方钉住期望']});
export const RECON_DENOMINATOR_SPECS=Object.freeze(Object.fromEntries(
  RECON_DENOMINATOR_IDS.map(id=>{
    const base=RECON_B1_IDS.includes(id)?B1_SPECS[id]
      :id==='STR05'?{category:'study-samples',
          universe:'同一样本单信号/共振两臂配对全集行',
          ctxRequired:[],missingTruth:['同一样本对照真实导出','严格manifest','集成方钉住期望']}
        :studySpec(id);
    const meta=RECON_HEALTH9_SPECS[id]??STUDY21_SPECS[id]??
      {kind:'resonance-gain-paired',title:'共振增益同一样本对照',statistical:true};
    return[id,Object.freeze({id,
      group:RECON_B1_IDS.includes(id)?'B1':'C2a',
      kind:meta.kind,title:meta.title,statistical:meta.statistical,
      ...base,missingTruth:Object.freeze([...base.missingTruth]),
      ctxRequired:Object.freeze([...base.ctxRequired])})];
  })));

export const PROVENANCE_KINDS=Object.freeze(
  ['asof-roster-export','backend-export','historical-rows','live-export']);
// 分母指纹束：编号+入分母ID集指纹+全行内容指纹，任一换行/换编号
// 必变；供集成方钉住 expectedDenominatorFingerprint 比对。
export function denominatorBundleFingerprint(id,rows){
  const canonId=normalizeReconHealthId(id);
  if(!canonId||!Array.isArray(rows))return null;
  const denom=denominatorFingerprint(rows);
  if(!denom)return null;
  return `${canonId}:${denom}:${rowsFingerprint(rows)}`;
}

const BASE={route:'p1b-recon-health-denominator',level:'partial',
  acceptance:'not-formally-accepted',fullSetConclusion:'not-established',
  externalRemainder:'真实全集导出/正式入口集成/中央裁决/主工程签收'};

// input:{rows,claimed?,ctx?,manifest?,exportLabel?}
// opts（集成方可信注入，载荷同名字段不参与判定）:
// {expected?,expectedDenominatorFingerprint?,expectedDenominatorCount?,
//  previousManifest?,maxAgeMs?,now?,thresholdOpts?}
export function verifyReconDenominator(id,input={},opts={}){
  const canonId=normalizeReconHealthId(id);
  const spec=canonId?RECON_DENOMINATOR_SPECS[canonId]:undefined;
  if(!spec)return{...BASE,ok:false,id:canonId??id??null,state:'rejected',
    reason:canonId&&RECON_EXTERNAL_IDS.includes(canonId)
      ?'external-e4-not-in-wave02-scope':'unknown-recon-denominator-id',
    denominator:null,missingTruth:canonId?['外部数据真源（E4）']:[]};
  const safeOpts=isObj(opts)?opts:{};
  const head={...BASE,ok:false,id:canonId,group:spec.group,
    category:spec.category,universe:spec.universe,denominator:null};
  // 合法 provenance.kind（如 historical-rows=真实历史行）不是模拟
  // 标记：通用 simulatedMarker 把 historical 词干判模拟会误杀真实
  // 历史样本。仅剥离已校验的 kind 枚举值再查模拟，其余字段
  // （含 provenance 其他来源字段）仍全量检查，不开绕过口。
  const simProbe=isObj(input)&&isObj(input.provenance)&&
      PROVENANCE_KINDS.includes(input.provenance.kind)
    ?{...input,provenance:{...input.provenance,kind:undefined}}
    :input;
  if(!isObj(input)||payloadRejection(input)||simulatedMarker(simProbe))
    return{...head,state:'rejected',reason:'input-rejected-or-simulated',
      missingTruth:[...spec.missingTruth]};
  const rows=Array.isArray(input.rows)?input.rows:null;
  const prov=isObj(input.exportLabel)?input.exportLabel:null;
  const provKind=prov&&PROVENANCE_KINDS.includes(prov.kind)?prov.kind:null;
  const missingTruth=[];
  if(!rows||!rows.length)missingTruth.push(...spec.missingTruth);
  if(!provKind)missingTruth.push('exportLabel来源标注');
  if(!hasStrictManifest(input.manifest))missingTruth.push('严格manifest');
  const pinned=safeOpts.expected!=null||
    typeof safeOpts.expectedDenominatorFingerprint==='string'||
    Number.isSafeInteger(safeOpts.expectedDenominatorCount);
  if(!pinned)missingTruth.push('集成方钉住期望');
  const fingerprints=rows&&rows.length?{
    denominatorBundle:denominatorBundleFingerprint(canonId,rows),
    sampleIdHash:sampleIdSetFingerprint(rows),
    rowsHash:rowsFingerprint(rows)}:null;
  const diag={rowCount:rows?rows.length:null,fingerprints,
    exportLabel:provKind??'unlabeled',
    missingTruth:[...new Set(missingTruth)]};
  if(!rows||!rows.length)
    return{...head,...diag,state:'missing',reason:'full-set-rows-missing',
      recalcStatus:null,diagnosticComputed:null,
      note:'真实全集行未供，如实missing，不以聚合自报/样本池冒充'};
  // 来源时点自洽：标注日与 ctx 日不一致即串日；取数早于标注日不可能。
  const ctx=isObj(input.ctx)?input.ctx:{};
  const provDay=prov?.asOfDay??prov?.tradeDate??null;
  const ctxDay=ctx.asOfDay??ctx.tradeDate??null;
  if(provDay!==null&&!dayOk(provDay))
    return{...head,...diag,state:'rejected',reason:'export-label-day-invalid'};
  if(provDay&&ctxDay&&provDay!==ctxDay)
    return{...head,...diag,state:'mismatch',reason:'export-label-day-mismatch',
      differences:[`exportLabel日${provDay}≠ctx日${ctxDay}`]};
  if(provDay&&fin(prov?.fetchedAt)&&
     prov.fetchedAt<Date.parse(provDay+'T00:00:00Z'))
    return{...head,...diag,state:'rejected',
      reason:'export-label-fetched-before-day'};
  // 逐行复算（诊断层）：状态不通过直接映射，不进入全集判定。
  const recalc=dispatchReconHealth(canonId,input,
    {thresholdOpts:safeOpts.thresholdOpts});
  const recalcOk=recalc.status==='ok-recalculated'||
    recalc.status==='recalculated-unclaimed';
  const withRecalc={...head,...diag,recalcStatus:recalc.status,
    diagnosticComputed:recalc.computed??null,
    violations:recalc.violations??[]};
  if(!recalcOk){
    // dispatch 层清单不符以 rejected 停算，本层还原为 mismatch 语义
    const manifestMismatch=recalc.manifest?.state==='mismatch'||
      recalc.manifestStrict?.state==='mismatch'||
      (recalc.violations??[]).some(v=>typeof v==='string'&&
        v.includes('manifest-mismatch'));
    return{...withRecalc,
      state:manifestMismatch?'mismatch'
        :recalc.status==='incomplete-denominator'
          ?'incomplete-denominator':recalc.status,
      reason:manifestMismatch?'manifest-mismatch':'recalc-not-passed',
      note:'逐行复算未通过，全集判定不成立；diagnosticComputed非全集结论'};}
  // 严格 manifest 三指纹：缺失 unverified，不符 mismatch/拒绝。
  const strict=verifySampleManifest({rows,manifest:input.manifest,
    expected:safeOpts.expected,
    previousManifest:safeOpts.previousManifest,
    maxAgeMs:safeOpts.maxAgeMs,
    now:typeof safeOpts.now==='function'?safeOpts.now():safeOpts.now});
  const manifestStrict={state:strict.state,reason:strict.reason??null,
    ...(strict.differences?{differences:strict.differences}:{}),
    ...(strict.missingFields?{missingFields:strict.missingFields}:{})};
  if(strict.state!=='verified')
    return{...withRecalc,manifestStrict,
      state:strict.state==='mismatch'?'mismatch'
        :strict.state==='unverified'?'unverified':strict.state,
      reason:`strict-manifest-${strict.state}`,
      note:'严格manifest未verified，分母完整性未成立，停显分母'};
  // 来源合规：名册类历史行不冒充当时名册（幸存者偏差防线）。
  if(spec.category==='roster-day'&&
     provKind!=='asof-roster-export'&&provKind!=='backend-export')
    return{...withRecalc,manifestStrict,state:'unverified',
      reason:'historical-rows-not-asof-roster',
      exportLabel:'historical-rows-not-asof-roster',
      missingTruth:[...new Set([...diag.missingTruth,
        '当时名册导出（asof-roster/backend）'])],
      note:'历史行标注如实保留，但事后取数名册含幸存者偏差，不冒充当时名册'};
  if(!provKind)
    return{...withRecalc,manifestStrict,state:'unverified',
      reason:'export-label-unlabeled',
      note:'来源未标注，全集来源不可核，停在unverified'};
  // 集成方钉住：自签清单不能自证全集，须外部期望至少一件全等。
  if(!pinned)
    return{...withRecalc,manifestStrict,state:'unverified',
      reason:'no-integrator-pinned-expectation',
      note:'清单与行集自洽不等于全集；缺集成方钉住期望，不放行候选'};
  const pinDiffs=[];
  if(typeof safeOpts.expectedDenominatorFingerprint==='string'&&
     safeOpts.expectedDenominatorFingerprint!==
       fingerprints.denominatorBundle)
    pinDiffs.push('denominatorFingerprint');
  if(Number.isSafeInteger(safeOpts.expectedDenominatorCount)&&
     safeOpts.expectedDenominatorCount!==strict.denominator)
    pinDiffs.push('denominatorCount');
  if(pinDiffs.length)
    return{...withRecalc,manifestStrict,state:'mismatch',
      reason:'pinned-expectation-mismatch',differences:pinDiffs,
      note:'实际分母指纹/计数≠集成方钉住期望（漏行/串集），停显分母'};
  return{...withRecalc,manifestStrict,state:'verified-candidate',
    ok:true,denominator:strict.denominator,
    excludedCount:strict.excludedCount,
    duplicateCount:strict.duplicateCount,
    computed:recalc.computed,missingTruth:[],
    fullSetConclusion:'candidate-pending-central-adjudication',
    note:'全集四件齐（复算+严格manifest+来源标注+集成方钉住），'+
      '仅为提请中央裁决候选，不转完整不签收'};
}

// 30 条统一审计：inputsById/optsById 缺省即全 missing（当前真实
// 状态），供中央一键复跑；candidate 只列编号不计数转完整。
export function auditReconDenominator(inputsById={},optsById={}){
  const inputs=isObj(inputsById)?inputsById:{};
  const optsMap=isObj(optsById)?optsById:{};
  const verdicts=RECON_DENOMINATOR_IDS.map(id=>
    verifyReconDenominator(id,inputs[id]??{},optsMap[id]??{}));
  const byState={},byGroup={};
  for(const v of verdicts){
    byState[v.state]=(byState[v.state]??0)+1;
    byGroup[v.group]??={total:0,byState:{}};
    byGroup[v.group].total++;
    byGroup[v.group].byState[v.state]=
      (byGroup[v.group].byState[v.state]??0)+1;
  }
  return{route:BASE.route,total:verdicts.length,byState,byGroup,
    candidates:verdicts.filter(v=>v.state==='verified-candidate')
      .map(v=>v.id),
    convertedToFull:0,acceptance:'not-formally-accepted',
    note:'候选≠转完整；转完整须中央裁决登记，本审计恒报0',
    verdicts};
}
