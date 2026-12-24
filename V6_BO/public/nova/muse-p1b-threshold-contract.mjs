// P1-B9/31 阈值配置契约（145 内部闭环之阈值一半）。
// 背景：复算层阈值原由样本导出载荷 ctx 自报（panicThresholdPct/
// maxParticipationPct/minSamples/tradeDate/asOfDay 等），导出方把
// minSamples 改 1、恐慌阈值改 -0.1 即可自证通过，与 manifest 自报
// expected/now 同类自证。本层把阈值改为集成方（server/hub 调用方）
// 可信注入，口径：
//  1) 注入形态 thresholdOpts={requireThresholdConfig?,configVersion,
//     values:{...},byId:{<编号>:{...}}}，byId 覆盖 values；
//     configVersion 必填（无版本配置不可审计），未知键/错拼键/
//     越域值/未知编号一律 fail-closed，不静默忽略；
//  2) 每编号必填键由规格表派生（统计类 minSamples + 各条专用
//     阈值/时点钉住），缺任一即 missing-required 拒绝，不回落
//     载荷自报值；30.d/30.f/30.g 无阈值，必填为空集；
//  3) 生效方式是覆盖+剥离：有效 ctx = 载荷 ctx 剥离全部已知
//     配置键后叠加可信值，未钉住的阈值回落代码既有默认
//     （minSamples 30 等），载荷自报永不参与判定；被覆盖/被
//     剥离的键逐项列明，配置指纹绑定 configVersion+生效值；
//  4) 无注入时 legacy 行为不变，但如实标
//     unverified-no-trusted-config；requireThresholdConfig=true
//     而无配置即拒绝。载荷内自带 thresholdOpts 不参与（只认
//     调用方 opts，见 readback 派发层）。
// 红线：本层只证明"生效阈值来自集成方注入且域内自洽"，不证明
// 数值是主工程确认的正式阈值（formalValuesConfirmed 恒 false，
// 正式值确认仍属外部条件）；不自定任何正式数值，域界只取复算
// 语义本身（如参与率 (0,100]、恐慌阈值 [-100,0)）；
// acceptance 恒 not-formally-accepted，不升级层级、不计签收。
import {RECON_HEALTH9_SPECS} from './muse-p1b-recon-health-recalc.mjs';
import {STUDY21_SPECS} from './muse-batch71-line04-recalc.mjs';
import {payloadRejection,simulatedMarker} from './muse-wiring-state.mjs';

const fin=v=>typeof v==='number'&&Number.isFinite(v);
const isObj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const dayOk=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&
  !Number.isNaN(Date.parse(v+'T00:00:00Z'))&&
  new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;

// 已知配置键全集 = 复算层实际读取的 ctx 键（9 条 + 研究21 + STR05），
// 域校验逐键定义；新增 ctx 键须先在此登记，否则注入即未知键拒绝。
const DOMAINS={
  minSamples:v=>Number.isSafeInteger(v)&&v>=1&&v<=50000,
  panicThresholdPct:v=>fin(v)&&v>=-100&&v<0,
  maxParticipationPct:v=>fin(v)&&v>0&&v<=100,
  riseThresholdPct:v=>fin(v)&&v>0&&v<=10000,
  minEffectPct:v=>fin(v)&&v>0&&v<=10000,
  thresholdPct:v=>fin(v)&&v>=-100&&v<=10000,
  tradeDate:dayOk,asOfDay:dayOk,stageStart:dayOk,stageEnd:dayOk,
  experienceCutoffDay:dayOk,
  reportPeriod:v=>typeof v==='string'&&/^\d{4}Q[1-4]$/.test(v),
  expectedSource:v=>typeof v==='string'&&v.trim()!==''&&v.length<=128,
  filterName:v=>typeof v==='string'&&v.trim()!==''&&v.length<=128,
  factor:v=>typeof v==='string'&&v.trim()!==''&&v.length<=128,
  newsFirstKnownChecked:v=>v===true,
};
export const THRESHOLD_CONFIG_KEYS=Object.freeze(Object.keys(DOMAINS));

// 每编号必填：统计类 minSamples（规格表派生）+ 专用阈值/时点。
const EXTRA_REQUIRED={
  '11.a':['panicThresholdPct','tradeDate'],
  '13.a':['tradeDate'],
  '40.a':['maxParticipationPct'],
  'STR09':['asOfDay'],
  '09.a':['stageStart','stageEnd'],
  '41.c':['riseThresholdPct'],'44.a':['riseThresholdPct'],
  '48.c':['minEffectPct'],'48.e':['minEffectPct'],
  '49.d':['newsFirstKnownChecked'],'49.e':['reportPeriod'],
  '49.g':['experienceCutoffDay'],
};
const SPECS={...STUDY21_SPECS,...RECON_HEALTH9_SPECS,
  STR05:{id:'STR05',statistical:true}};
export const THRESHOLD_REQUIREMENTS=Object.freeze(Object.fromEntries(
  Object.entries(SPECS).map(([id,s])=>[id,Object.freeze([
    ...(s.statistical?['minSamples']:[]),
    ...(EXTRA_REQUIRED[id]??[])])])));
const BY_LOWER=new Map(Object.keys(SPECS)
  .map(id=>[id.toLowerCase(),id]));

// ---- 确定性指纹（cyrb53 双种子，与 manifest 层同算法族）----
const canon=v=>Array.isArray(v)?`[${v.map(canon).join(',')}]`:
  isObj(v)?`{${Object.keys(v).sort()
    .map(k=>`${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`:
  JSON.stringify(v)??'"#undefined"';
function hash53(str,seed=0){
  let h1=0xdeadbeef^seed,h2=0x41c6ce57^seed;
  for(let i=0;i<str.length;i++){const ch=str.charCodeAt(i);
    h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677);}
  h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);
  h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
  return(4294967296*(2097151&h2)+(h1>>>0)).toString(16).padStart(14,'0');}
const fpOf=v=>`${hash53(canon(v),1)}-${hash53(canon(v),2)}`;

const BASE={acceptance:'not-formally-accepted',
  formalValuesConfirmed:false,
  conclusionScope:'trusted-injected-thresholds-only',
  externalRemainder:'阈值正式值主工程确认/真实全集样本导出/正式入口集成/签收'};

// 结构校验（与编号无关）：server/handler 构造期 fail-fast 用，
// 派发层亦复用同一口径 fail-closed。返回错误键名清单（不回显值）。
export function validateThresholdOptsShape(opts){
  const errors=[];
  if(opts===undefined)return errors;
  if(!isObj(opts)||payloadRejection(opts)||simulatedMarker(opts))
    return['thresholdOpts-not-object-or-rejected'];
  for(const k of Object.keys(opts))
    if(!['requireThresholdConfig','configVersion','values','byId']
      .includes(k))errors.push(`unknown-key:${k}`);
  if(opts.requireThresholdConfig!==undefined&&
     typeof opts.requireThresholdConfig!=='boolean')
    errors.push('requireThresholdConfig-not-boolean');
  const hasConfig=opts.values!==undefined||opts.byId!==undefined;
  if(hasConfig||opts.requireThresholdConfig===true){
    const cv=opts.configVersion;
    if(!((typeof cv==='string'&&cv.trim()!==''&&cv.length<=128)||
         (Number.isSafeInteger(cv)&&cv>=0)))
      errors.push('configVersion-missing-or-invalid');}
  const checkValues=(vals,where)=>{
    if(!isObj(vals)){errors.push(`${where}-not-object`);return;}
    for(const[k,v]of Object.entries(vals)){
      if(!Object.hasOwn(DOMAINS,k))errors.push(`${where}-unknown-key:${k}`);
      else if(!DOMAINS[k](v))errors.push(`${where}-out-of-domain:${k}`);}
    if(dayOk(vals.stageStart)&&dayOk(vals.stageEnd)&&
       vals.stageStart>vals.stageEnd)
      errors.push(`${where}-stageStart-after-stageEnd`);};
  if(opts.values!==undefined)checkValues(opts.values,'values');
  if(opts.byId!==undefined){
    if(!isObj(opts.byId))errors.push('byId-not-object');
    else for(const[id,vals]of Object.entries(opts.byId)){
      if(!BY_LOWER.has(id.trim().toLowerCase()))
        errors.push(`byId-unknown-id:${id}`);
      else checkValues(vals,`byId.${BY_LOWER.get(id.trim().toLowerCase())}`);}}
  return errors;
}

// 把可信配置应用到单编号入参。返回 {input,verdict}：
// 无注入 verdict.state='unverified-no-trusted-config' 且 input 原样；
// 注入但不合规 verdict.ok=false 且 input 原样（派发层据此拒绝、
// 保留 recalcStatus）；合规则 input.ctx 已剥离+覆盖。
export function applyThresholdConfig(id,input,thresholdOpts){
  const canonId=typeof id==='string'
    ?BY_LOWER.get(id.trim().toLowerCase())??null:null;
  const requiredKeys=canonId?[...THRESHOLD_REQUIREMENTS[canonId]]:[];
  const verdict=(state,extra={})=>({...BASE,state,
    ok:state==='verified',id:canonId??id??null,requiredKeys,...extra});
  if(thresholdOpts===undefined)
    return{input,verdict:verdict('unverified-no-trusted-config',
      {note:'无集成方阈值注入,ctx 阈值为导出自报未验'})};
  const shapeErrors=validateThresholdOptsShape(thresholdOpts);
  if(shapeErrors.length)
    return{input,verdict:verdict('invalid-config',
      {errors:shapeErrors,note:'阈值配置结构/域不合规,fail-closed 不放行'})};
  const hasConfig=thresholdOpts.values!==undefined||
    thresholdOpts.byId!==undefined;
  if(!hasConfig){
    if(thresholdOpts.requireThresholdConfig===true)
      return{input,verdict:verdict('required-but-missing',
        {configVersion:thresholdOpts.configVersion??null,
         note:'集成方要求阈值配置但未注入 values/byId,不回落载荷自报'})};
    return{input,verdict:verdict('unverified-no-trusted-config',
      {note:'thresholdOpts 未带配置,ctx 阈值为导出自报未验'})};}
  const byIdEntry=Object.entries(thresholdOpts.byId??{})
    .find(([k])=>BY_LOWER.get(k.trim().toLowerCase())===canonId);
  const values={...(thresholdOpts.values??{}),...(byIdEntry?.[1]??{})};
  const missingKeys=requiredKeys.filter(k=>values[k]===undefined);
  if(missingKeys.length)
    return{input,verdict:verdict('missing-required',
      {configVersion:thresholdOpts.configVersion,missingKeys,
       note:'必填阈值未由集成方钉住,不回落载荷自报值'})};
  const payloadCtx=isObj(input?.ctx)?input.ctx:{};
  const strippedKeys=THRESHOLD_CONFIG_KEYS
    .filter(k=>payloadCtx[k]!==undefined&&values[k]===undefined);
  const overriddenKeys=Object.keys(values)
    .filter(k=>payloadCtx[k]!==undefined&&
      canon(payloadCtx[k])!==canon(values[k]));
  const ctx={...payloadCtx};
  for(const k of THRESHOLD_CONFIG_KEYS)delete ctx[k];
  Object.assign(ctx,values);
  return{input:{...(isObj(input)?input:{}),ctx},
    verdict:verdict('verified',{
      configVersion:thresholdOpts.configVersion,
      appliedKeys:Object.keys(values).sort(),
      appliedValues:{...values},
      overriddenKeys:overriddenKeys.sort(),
      strippedKeys:strippedKeys.sort(),
      fingerprint:fpOf({id:canonId,
        configVersion:thresholdOpts.configVersion,values}),
      ...(fin(values.minSamples)&&values.minSamples<30
        ?{belowLegacyDefaultMinSamples:true}:{}),
      note:'生效阈值来自集成方注入并覆盖载荷自报;数值是否为正式值待主工程确认'})};
}
