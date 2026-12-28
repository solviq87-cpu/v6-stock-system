// batch67: 新增日线指标组治理台账(2026-12-19 用户调整开发方式)。
// 背景:batch30-66 逐组新增指标并逐组推送触发 CI,效率低且有
// 无目的扩充风险。本模块把已新增指标组按与原 1229 条任务及
// 实际策略需求的对应关系分三档,作为后续开发/推送的硬约束:
// - strategy:1229 标题或六形态/十四/36/量比换手等正式需求
//   可直接对应,允许继续接策略计算与卡片证据;
// - business:对应复盘/风控/证据展示等业务需求,只作证据,
//   不自创策略阈值;
// - research:1229 标题无对应、十四/36 具体内容未确认前无法
//   证明属策略需求,冻结扩充,只保留已有研究证据,不升级
//   裁决、不再新增同类;去留由主工程按正式策略决定。
// 核对方法:723 条语义标题关键词检索(RSI/MACD/KDJ/ADX/MFI/
// OBV/CCI/Williams/Ichimoku/SAR/Aroon/Vortex/Chaikin/
// Ultimate/Keltner/布林/ATR/VWAP 均无标题命中;量比/换手/
// 回撤/形态/十四/36 有命中)+ 卡片字段契约(/api/analyze 已有
// ma.ma5/ma10/ma20,主工程已供均线,本地 technical 仅作离线
// 交叉核对,不重复造正式口径)。
// API sol 分类意见已参考但从严修正:sol 以"常见触发"把
// oscillators/ADX 判 strategy,属推测,十四/36 内容未确认前
// 一律 research。纯台账模块,不参与裁决计算。
import {payloadRejection,simulatedMarker} from './muse-wiring-state.mjs';
const G=(id,module,tier,taskRefs,note)=>({id,module,tier,taskRefs,note,
  noExpansion:tier==='research',mayUpgradeVerdict:false});
export const INDICATOR_GROUPS=[
  G('technical','muse-technical.mjs','strategy',
    ['POOL13','EV02','EV03'],
    'MA5/10/20/60 对应均线粘合/强势趋势形态与十四/36 证据;量比5 对应量比复算。主工程 /api/analyze 已供 ma5/10/20,正式口径以主工程为准,本地仅离线交叉核对'),
  G('volumeStructure','muse-volume-structure.mjs','strategy',
    ['EV02','EV03'],
    '量能结构对应量比/成交量确认类证据'),
  G('returns','muse-returns.mjs','business',
    ['REVIEW01'],
    '收益/最大回撤对应复盘净值路径与失败案例,证据用途'),
  G('pricePosition','muse-price-position.mjs','business',[],
    '价格位置作池/雷达排序上下文证据,无独立任务标题'),
  G('volatility','muse-volatility.mjs','business',[],
    'ATR/布林作波动与风控上下文证据;1229 无 ATR/布林标题,不作策略触发'),
  G('costStructure','muse-cost-structure.mjs','business',[],
    'VWAP 近似作持仓成本上下文;日线近似非逐笔均价'),
  G('gapStructure','muse-gap-structure.mjs','business',[],
    '跳空结构作形态证据上下文,无独立任务标题'),
  G('candleStructure','muse-candle-structure.mjs','business',[],
    'K线实体影线作形态证据上下文,无独立任务标题'),
  G('oscillators','muse-oscillators.mjs','research',[],
    'RSI/MACD/KDJ 无任务标题;十四/36 内容未确认前不证明属策略需求'),
  G('trendStrength','muse-trend-strength.mjs','research',[],
    'ADX 无任务标题;强势趋势形态已有 patterns6 排列/斜率证据,ADX 为替代度量'),
  G('moneyFlowIndex','muse-money-flow-index.mjs','research',[],
    'MFI 与量能结构/主力资金(日级)重叠'),
  G('accumulation','muse-accumulation.mjs','research',[],
    'OBV/A-D 与量能结构重叠,非主力净流入'),
  G('cciWilliams','muse-cci-williams.mjs','research',[],
    'CCI/Williams%R 无任务标题,与 oscillators 重叠'),
  G('ichimoku','muse-ichimoku.mjs','research',[],
    '一目均衡表为独立框架,正式需求未提及'),
  G('parabolicSar','muse-parabolic-sar.mjs','research',[],
    'SAR 无任务标题,止损口径归主工程风控'),
  G('aroon','muse-aroon.mjs','research',[],
    'Aroon 为替代趋势时点度量'),
  G('vortex','muse-vortex.mjs','research',[],
    'Vortex 为替代趋势方向度量'),
  G('chaikin','muse-chaikin.mjs','research',[],
    'Chaikin 与 accumulation/量能重叠'),
  G('ultimateOscillator','muse-ultimate-oscillator.mjs','research',[],
    'Ultimate Oscillator 与 oscillators 重叠'),
  G('keltner','muse-keltner.mjs','research',[],
    'Keltner 与布林/ATR 通道重叠'),
];
export function auditIndicatorGovernance(groups=INDICATOR_GROUPS){
  if(!Array.isArray(groups)||payloadRejection(groups)||simulatedMarker(groups))
    return {total:0,counts:{strategy:0,business:0,research:0},
      byTier:{strategy:[],business:[],research:[]},
      problems:['台账输入被判定真源拒绝'],ok:false,rule:''};
  const byTier={strategy:[],business:[],research:[]};
  const problems=[];
  if(groups.length===0)problems.push('台账为空:无指标组不算治理自洽'); // batch78
  const seen=new Set(),seenModule=new Set();
  for(const g of groups){
    if(!g||typeof g.id!=='string'||!g.id.trim()||seen.has(g.id))problems.push(`重复或缺失 id: ${g?.id}`);
    seen.add(g?.id);
    // batch78: 同一模块挂两个 id 此前审计 ok,属重复开发洗白
    if(typeof g?.module==='string'&&g.module){
      if(seenModule.has(g.module))problems.push(`module 重复: ${g.module}`);
      seenModule.add(g.module);
    }
    if(!byTier[g?.tier]){problems.push(`未知 tier: ${g?.id}`);continue;}
    byTier[g.tier].push(g.id);
    if(g.tier==='research'&&g.taskRefs?.length)
      problems.push(`research 组不应挂任务编号冒充需求: ${g.id}`);
    if(g.tier==='strategy'&&!g.taskRefs?.length)
      problems.push(`strategy 组必须给出任务编号依据: ${g.id}`);
    if(!Object.is(g.mayUpgradeVerdict, false))
      problems.push(`指标组不得升级裁决: ${g.id}`);
    if(g.tier==='research'&&g.noExpansion!==true)
      problems.push(`research 组必须冻结: ${g.id}`);
    // 红方(batch67):防改档位/伪造编号洗白——编号须为已知台账
    // 格式且组内不重复;business 挂编号须同样过格式校验。
    const refs=Array.isArray(g.taskRefs)?g.taskRefs:[];
    if(g.taskRefs!=null&&!Array.isArray(g.taskRefs))
      problems.push(`taskRefs 非数组: ${g.id}`); // batch78: 此前直接抛错
    if(new Set(refs).size!==refs.length)
      problems.push(`taskRefs 重复: ${g.id}`);
    for(const r of refs)
      if(!/^(C|EV|FN|POOL|REVIEW|R|RT|FD|ACT|UI|REPORT|SYS|STR|FLOW|MD|OUT|STATE)\d{1,3}$/.test(r))
        problems.push(`taskRefs 格式非法: ${g.id} ${r}`);
  }
  return {total:groups.length,
    counts:Object.fromEntries(Object.entries(byTier).map(([k,v])=>[k,v.length])),
    byTier,problems,ok:problems.length===0,
    rule:'同类指标 10-20 组攒批统一测试审查推送;research 冻结不再新增同类;优先原未完成业务闭环'};
}
// 新增指标准入:无任务编号依据或与已有组重叠的,一律拒绝新增,
// 防止无目的扩充。主工程正式策略明确要求时以 taskRefs 申报。
export function admitNewIndicator(candidate,groups=INDICATOR_GROUPS){
  if(!candidate||typeof candidate.id!=='string'||!candidate.id.trim())
    return {admitted:false,reason:'缺 id'};
  if(!Array.isArray(groups))
    return {admitted:false,reason:'台账输入非法,拒绝准入'}; // batch78: 此前抛错
  if(candidate.tier==='research')
    return {admitted:false,reason:'research 冻结,不再新增研究指标组'};
  if(groups.some(g=>g.id===candidate.id))
    return {admitted:false,reason:'与已有指标组重复,复用已有模块'};
  if(typeof candidate.module==='string'&&candidate.module&&
     groups.some(g=>g.module===candidate.module))
    return {admitted:false,reason:'与已有指标组同模块,复用已有模块'};
  if(!Array.isArray(candidate.taskRefs)||candidate.taskRefs.length===0)
    return {admitted:false,reason:'无 1229 任务编号/正式策略依据,禁止无目的扩充'};
  if(new Set(candidate.taskRefs).size!==candidate.taskRefs.length||
     candidate.taskRefs.some(r=>!/^(C|EV|FN|POOL|REVIEW|R|RT|FD|ACT|UI|REPORT|SYS|STR|FLOW|MD|OUT|STATE)\d{1,3}$/.test(r)))
    return {admitted:false,reason:'taskRefs 格式非法或重复,疑似伪造依据'};
  if(candidate.overlapsExisting===true)
    return {admitted:false,reason:'与已有组重叠,优先复用主工程/已有模块'};
  return {admitted:true,reason:'有任务依据且不重叠;攒入下一批 10-20 组统一推送'};
}
