import {deferredOpportunityMap} from './discovery-map.mjs';
import {dabankePanels,closingLadder} from './dabanke-view.js';
import {groupRoles,roleBadge} from './stock-roles.js';
import {h,button,empty,section,format,money,percent,dateTime,direction,safeLink} from './ui.js';
import {reviewDate,reviewCoverage,summarizeReview,stockCard,closeSessionDay,distributionPanel,publishedReasons} from './market.js';
import {dailyReviewEvidence,recoveredMetric} from './market-evidence.js';
import {renderSourceReviewPool} from './review-pool.js';

const headings=[
 ['mood','市场情绪总览','市场情绪'],['themes','题材主线划分','题材主线'],
 ['ladder','完整连板梯队','连板梯队'],['seats','龙虎榜梳理','龙虎榜'],
 ['risks','市场矛盾与风险','风险'],['watch','下一交易日观察清单','观察清单']
];
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const count=(value,suffix=' 只')=>Number.isSafeInteger(value)&&value>=0?value+suffix:'—';
const levelName=level=>level===1?'首板':Number.isSafeInteger(level)?level+' 板':'板次待核验';
const arr=value=>Array.isArray(value)?value:[];
const ths=value=>/^(?:ths|10jqka|同花顺(?:涨停聚焦|\s*F10)?)$/i.test(value||'');
const signedMoney=value=>value>0?'+'+money(value):money(value);
const providerLink=['东方财富涨停板行情','https://quote.eastmoney.com/ztb/'];
const seatLink=['东方财富龙虎榜','https://data.eastmoney.com/stock/tradedetail.html'];
const marketLink=['腾讯沪深指数报价','https://qt.gtimg.cn/q=sh000001,sz399001'];
const northLink=['东方财富沪深股通','https://data.eastmoney.com/hsgt/index.html'];
const thsLink=['同花顺涨停聚焦','https://data.10jqka.com.cn/limit_up/'];
const retainedLabels={sealed:'涨停池',broken:'炸板池',previousPool:'上一交易日涨停池',down:'跌停数',
 marketTurnover:'沪深成交',northTurnover:'北向成交',seats:'龙虎榜',reasons:'涨停原因'};

function timeLabel(value){
 const digits=typeof value==='string'?value.replaceAll(':',''):'';
 return /^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(digits)&&digits!=='000000'
  ?digits.replace(/(..)(..)(..)/,'$1:$2:$3'):null;
}
const rate=(numerator,denominator)=>denominator?format(numerator/denominator*100,1)+'%':'—';
// 封单占流通市值的只读描述性比值：与凤凰交接的 sealRatio = fund/ltsz*100 同口径。
// 仅当同源两项观测均为有限数且流通市值为正、比值落在 0~100% 时才计算；
// 缺失、非法或口径不明一律返回 null，不补零、不拿成交额或总市值代入。
// 总市值偏好（沪深主板 50 至 300 亿元）是另一条独立口径，不与流通市值混用。
export function sealFloatCapRatioPct(row){
 const cap=row?.floatCap,seal=row?.sealAmount;
 if(!finite(cap)||cap<=0||!finite(seal)||seal<0)return null;
 const ratio=100*seal/cap;
 return Number.isFinite(ratio)&&ratio>=0&&ratio<=100?ratio:null;
}
export function sealFloatCapFacts(row){
 const ratio=sealFloatCapRatioPct(row);
 return [['流通市值',money(row?.floatCap)],['封单 / 流通市值',ratio==null?'—':format(ratio,2)+'%']];
}
const SEAL_FLOAT_CAP_NOTE='封单 / 流通市值为只读描述性比值，只使用流通市值口径；沪深主板总市值偏好 50 至 300 亿元，区间外不因此剔除，不与流通市值混用；不等于可成交性、收益或风险认证。';
// 同一东财四池响应的 tshare（总市值）与 ltsz（流通市值）是两条独立口径。
// 仅当总市值同源观测为有限正数时才回显；缺失、非法、零或负一律不补零、不拿流通市值代入。
export function totalCapFacts(row){
 const cap=row?.totalCap;
 if(!finite(cap)||cap<=0)return [];
 // Near a boundary, rounding may display exactly 50 or 300 for an outside value.
 const label=money(cap);
 const shown=cap<50e8&&label===money(50e8)?'不足 50 亿':
  cap>300e8&&label===money(300e8)?'超过 300 亿':label;
 return [['总市值',shown]];
}
// The sealed archive supplies totalCapCny. Display only, never sort or filter the original population.
export function capPreferenceFacts(row){
 const v=row?.totalCap;
 if(typeof row?.code!=='string'||!/^(?:60[0-9]{4}|00[0-3][0-9]{3})$/.test(row.code)||!finite(v)||v<=0)return [];
 return [['总市值偏好',v>=50e8&&v<=300e8?'在偏好区间内 · 仅标注':'偏好区间外 · 不排除']];
}
export function capSummary(row){
 const value=totalCapFacts(row)[0]?.[1];
 if(!value)return '';
 const preference=capPreferenceFacts(row)[0]?.[1];
 return '总市值 '+value+(preference?' · '+preference:'');
}
const TOTAL_CAP_NOTE='总市值来自同一东财四池响应的 tshare；封单 / 流通市值仍只使用 ltsz 口径，沪深主板总市值偏好 50 至 300 亿元，区间外不因此剔除，两者不混用；只读描述，不等于可成交性、收益或风险认证。';
// Read-only presentation: refreshing only re-reads review archives. Broker
// arrival has no receipt in this system and is outside this page's scope,
// so it stays unknown and is never replaced by review records.
export const CLOSE_REVIEW_READONLY_TEXT='只读呈现：本页不下单、不改账户、不发通知，刷新仅重新读取复盘档案；券商实际到账不在本页核验范围内，保持未知，不以复盘记录替代。';

// 自动复盘报告入口：仅用户点击并二次确认后才 POST /api/review-digest，
// 本页打开/刷新不外发。生成状态只读接口回包或投递流水（push-log），
// 网关受理≠手机送达，未取得设备回执不称已送达。
export function reviewDigestReadout(reply,log){
  const rows=arr(log).filter(row=>row&&typeof row==='object'&&
    (String(row.title||'').includes('每日复盘')||String(row.status||'').includes('复盘')));
  if(rows.length){
    const at=row=>{const v=row.ts??row.at??row.recordedAt;const t=typeof v==='number'?v:Date.parse(v);return Number.isFinite(t)?t:null;};
    const row=rows.reduce((best,item)=>(at(item)??-Infinity)>=(at(best)??-Infinity)?item:best,rows[0]);
    const reason=typeof row.error==='string'&&row.error?row.error:
      typeof row.note==='string'&&row.note?row.note:null;
    const accepted=/✅|已发送|已受理|受理|推送成功/.test(String(row.status||''));
    return {state:'log',text:'投递流水最新复盘记录：'+(row.status||'状态未知')+
      (at(row)?' · '+dateTime(at(row)):'')+(reason?' · '+reason:'')+
      (accepted?' · 网关受理≠手机送达，未取得设备回执。':'')};
  }
  if(reply?.ok===true&&reply.pending===true)return {state:'pending',
    text:'已受理生成请求，正在计算'+(typeof reply.note==='string'&&reply.note?'：'+reply.note:'')+
    '；受理≠送达，完成后按原通道推送，可刷新生成状态或查投递追踪核对。'};
  if(reply?.ok===false||reply?.error)return {state:'failed',
    text:'生成失败：'+(reply.error||reply.message||'接口未返回具体原因')+'；未确认已外发，勿重复点击，先刷新状态核对。'};
  if(reply?.ok===true)return {state:'accepted',
    text:'接口已回包'+(typeof reply.note==='string'&&reply.note?'：'+reply.note:'')+'；受理≠送达，未取得设备回执。'};
  return {state:'unknown',text:'未判定 · 待补：尚未取得生成回包或投递流水中的复盘记录，不代表已生成或已送达。'};
}
function reviewDigestPanel(ctx){
  const editable=ctx.role==='edit';
  const status=h('p',{class:'fy-muted',role:'status','data-review-digest-status':true},
    editable?'尚未读取生成状态。':'生成或发送复盘报告需验证所有者身份。');
  const confirmBox=h('div',{class:'fy-stack','data-review-digest-confirm':true,hidden:true},
    h('p',{},'确认后将调用 POST /api/review-digest 生成自动复盘，并按原通道推送到手机。不点击确认不会外发；网关受理≠手机送达。'));
  let busy=false;
  const generate=button('生成 / 补发自动复盘报告',()=>{
    if(!editable||busy)return;
    confirmBox.hidden=false;
    confirmBox.querySelector('[data-review-digest-confirm-yes]')?.focus();
  },'primary');
  generate.disabled=!editable;
  generate.dataset.reviewDigestGenerate='true';
  const refreshStatus=button('刷新生成状态',()=>{void loadStatus();},'quiet');
  refreshStatus.disabled=!editable;
  async function loadStatus(){
    if(!editable||ctx.signal?.aborted||!ctx.api)return;
    try{
      const data=await ctx.api('/api/push-log?n=50',{signal:ctx.signal});
      if(ctx.signal?.aborted)return;
      status.textContent=reviewDigestReadout(null,arr(data?.log)).text;
    }catch(error){
      if(!ctx.signal?.aborted)status.textContent='生成状态未判定 · 待补：投递流水读取失败（'+
        (error?.message||'未知原因')+'），不代表已生成或已送达。';
    }
  }
  const confirmYes=button('确认生成并推送',async()=>{
    if(!editable||busy||ctx.signal?.aborted)return;
    busy=true;confirmYes.disabled=true;generate.disabled=true;
    status.textContent='正在提交生成请求…';
    try{
      const reply=await ctx.api('/api/review-digest',{method:'POST',body:{},signal:ctx.signal});
      if(ctx.signal?.aborted)return;
      status.textContent=reviewDigestReadout(reply,null).text;
      confirmBox.hidden=true;
    }catch(error){
      if(ctx.signal?.aborted)return;
      status.textContent='生成失败：'+(error?.body?.error||error?.message||'未知原因')+
        '；未确认是否已受理，勿重复点击，先刷新生成状态或查投递追踪。';
    }finally{busy=false;confirmYes.disabled=false;generate.disabled=!editable;}
  },'danger');
  confirmYes.dataset.reviewDigestConfirmYes='true';
  const cancel=button('取消',()=>{confirmBox.hidden=true;generate.focus();},'quiet');
  confirmBox.append(h('div',{class:'fy-toolbar'},cancel,confirmYes));
  const panelNode=section('自动复盘报告',
    '上方复盘呈现为只读；本入口仅在你点击并二次确认后才生成并按原通道推送，不擅自外发。',
    status,h('div',{class:'fy-toolbar'},generate,refreshStatus,
      button('查看投递追踪',()=>ctx.navigate('inbox','push'),'quiet')),confirmBox);
  panelNode.dataset.reviewDigest='true';
  if(editable)queueMicrotask(()=>{void loadStatus();});
  return panelNode;
}

export function cloudReport(state,supplement){
 const day=closeSessionDay(state)||reviewDate(state.review?.date);
 const raw=day&&reviewDate(state.review?.date)===day?state.review:null;
 const coverage=reviewCoverage(raw);
 const summary=summarizeReview(raw);
 const evidence=dailyReviewEvidence(state);
 const sourceRows=day&&evidence.day===day?new Map(evidence.rows.filter(row=>row.dateMatched).map(row=>[row.code,row])):new Map();
 const providerRows=day===reviewDate(state.ztReviewPoolMeta?.tradeDate)
  ?new Map(arr(state.ztReviewPool).filter(row=>reviewDate(row.sourceTradeDate||row.tradeDate)===day&&
    (!row.sourceTradeDate||!row.tradeDate||reviewDate(row.sourceTradeDate)===reviewDate(row.tradeDate))&&
    !row.heldRecord&&row.currentSourceConfirmed!==false).map(row=>[row.code,row])):new Map();
 const extra=supplement?.day===day?supplement:null;
 const denied=extra?.poolRejections?.day===day?extra.poolRejections:null;
 const blockSealed=denied?.sealed===true||denied?.archiveUnavailable===true;
 const blockBroken=denied?.broken===true||denied?.archiveUnavailable===true;
 const blockPromotion=blockSealed||denied?.previousSealed===true;
 const sameStudy=day&&extra?.dabanke?.day===day?extra.dabanke:null;
 const index=sameStudy?.index,external=closingLadder(index,day);
 const sealed=!blockSealed&&extra?.sealed?.complete&&extra.sealed.tradeDate===day?extra.sealed:null;
 const acquiredReasons=new Map(arr(extra?.reasons).map(row=>[row.code,row]));
 const observations=new Map(summary.rows.filter(row=>[row.tradeDate,row.sourceTradeDate].every(value=>!value||reviewDate(value)===day)).map(row=>[row.code,row]));
 const fallbackRows=[...observations.values()];
 const pool=blockSealed?[]:sealed?sealed.records.map(row=>({
  code:row.symbol,name:row.name,level:row.consecutiveLimits,firstSeal:row.firstSealTime,
  lastSeal:row.lastSealTime,breakCount:row.breakCount,amount:row.amountCny,sector:row.industry,
  turnover:row.turnoverPct,sealAmount:row.sealedFundsCny,floatCap:row.floatCapCny,totalCap:row.totalCapCny
 })):fallbackRows.length?fallbackRows.map(row=>({
  code:row.code,name:row.name,level:row.limitUpCount,amount:row.amount,sector:row.sector,role:row.role,firstSeal:row.firstSeal,lastSeal:row.lastSeal,breakCount:row.breakCount
 })):external.rows||[];
 const ladderLogic=new Map((extra?.dabanke?.index?.day===day?extra.dabanke.index.tiers||[]:[]).flatMap(t=>t.members.filter(r=>r.reasonDay===day&&r.reason).map(r=>[r.code,r.reason])));
 const rows=pool.map(row=>{
  const original=observations.get(row.code),source=sourceRows.get(row.code),provider=sealed?null:providerRows.get(row.code);
  const acquired=acquiredReasons.get(row.code);
  const existing=ths(original?.reasonSource)&&original.reasonDateStatus==='matched'&&reviewDate(original.reasonTradeDate)===day
   ?original.reasonRaw:ths(source?.reasonSource)&&source.reasonDay===day?source.reason:null;
  const useAcquired=!!acquired&&(acquired.source!=='同花顺 F10'||!existing);
  const official=(useAcquired?acquired.text:existing)||ladderLogic.get(row.code);
  const turnover=[row.turnover,original?.turnover,provider?.turnover].find(v=>finite(v)&&v>=0&&v<=100);
  // A ratio must use one observation. A missing sealed fund is never
  // repaired by combining a different review snapshot with this float cap.
  const sealSource=sealed||row.sealAmount!=null||row.floatCap!=null?row:provider||original||row;
  const floatCap=finite(sealSource.floatCap)&&sealSource.floatCap>0?sealSource.floatCap:null;
  return {...row,name:row.name||original?.name||row.code,
   level:Number.isSafeInteger(row.level)&&row.level>0?row.level:null,
   // The selected pool owns its population and classification. Another dated
   // stock view may provide a reason, but not replace this pool's membership.
   tags:[row.sector].filter(value=>typeof value==='string'&&value.trim()),
   amount:finite(row.amount)&&row.amount>0?row.amount:null,
   firstSeal:timeLabel(row.firstSeal??provider?.firstSeal),
   lastSeal:timeLabel(row.lastSeal??provider?.lastSeal),
   breakCount:row.breakCount??provider?.breakCount,turnover,floatCap,
   totalCap:finite(row.totalCap)&&row.totalCap>0?row.totalCap:null,
   sealAmount:finite(sealSource.sealAmount)&&sealSource.sealAmount>=0?sealSource.sealAmount:null,
   mainInflow:[original?.mainInflow,provider?.mainInflow].find(finite),flowSource:original?.flowSource||provider?.flowSource,
   reason:typeof official==='string'?official.trim():null,reasonSource:useAcquired?acquired.source||'同花顺':existing?'同花顺':ladderLogic.has(row.code)?'打板客同日梯队':null,reasonUrl:useAcquired?acquired.url:null};
 });
 const groups=new Map();
 for(const row of rows){
  const name=row.tags[0];
  if(!name)continue;
  if(!groups.has(name))groups.set(name,[]);
  groups.get(name).push(row);
 }
 const themes=[...groups].map(([name,items])=>{
  const local=groupRoles(items,name);
  const roleInfo=Object.fromEntries(items.map(row=>[row.code,local.get(row.code)]).filter(([,info])=>info));
  const roles=Object.fromEntries(Object.entries(roleInfo).map(([code,info])=>[code,info.label]));
  return {name,codes:items.map(row=>row.code),roles,roleInfo,classification:items.length===1?'单只封板':items.length+'只封板'};

 });
 const promotion=blockPromotion?null:extra?.promotion?.stages||external.stages;
 const prior=arr(promotion).filter(stage=>stage.level>=2);
 const promoted=prior.reduce((sum,stage)=>sum+stage.promoted,0);
 const eligible=prior.reduce((sum,stage)=>sum+stage.total,0);
 const broken=blockBroken?null:extra?.broken?.complete&&extra.broken.tradeDate===day?extra.broken.records.map(row=>[row.symbol,row.name,row.changePct]):external.broken??null;
 const failed=blockPromotion?null:extra?.promotion?.failed?.map(row=>[row.code,row.name,null,row.level])??external.failed??null;
 const upCount=sealed?.totalCount??coverage.source?.reportedCount;
 const distribution=external.distribution;
 const coreLimits=Number.isSafeInteger(sealed?.totalCount)&&Number.isSafeInteger(extra?.down);
 const limitStat=blockSealed?['涨停池','待核验','原专题证据已拒绝或档案不可用']:coreLimits?['涨停 / 跌停',sealed.totalCount+' / '+extra.down,'东方财富专题池口径']:
   distribution?['涨停 / 跌停',distribution.upLimit+' / '+distribution.downLimit,distribution.scope+' · 打板客']:
   Number.isSafeInteger(upCount)?['涨停',count(upCount),sealed?'东方财富专题池口径':'原始复盘覆盖']:null;
 const highest=rows.reduce((height,row)=>Math.max(height,row.level||0),0);
 const riskRows=rows.filter(row=>row.breakCount>0).sort((a,b)=>b.breakCount-a.breakCount);
 const pair=extra?.poolPair,paired=!!sealed&&!blockBroken&&extra?.broken?.complete===true&&extra.broken.tradeDate===day&&pair?.compatible===true;
 const riskGroups=new Map();let unclassifiedBroken=0;
 if(paired)for(const [kind,source] of [['sealed',sealed.records],['broken',extra.broken.records]])for(const row of source){
  const name=typeof row.industry==='string'?row.industry.trim():'';
  if(!name){if(kind==='broken')unclassifiedBroken++;continue;}
  if(!riskGroups.has(name))riskGroups.set(name,{name,sealed:0,broken:0,codes:[]});
  const group=riskGroups.get(name);group[kind]++;if(kind==='broken')group.codes.push(row.symbol);
 }
 const themeRisk={status:paired?'descriptive-only':'unknown',tradeDate:day,
  originalPairReceivedAt:paired?pair.originalPairReceivedAt:null,
  source:sealed?.source||null,scope:sealed?.scope||sealed?.universeScope||sealed?.board||null,
  groups:[...riskGroups.values()].filter(g=>g.broken).sort((a,b)=>b.broken-a.broken||a.name.localeCompare(b.name,'zh-CN')),
  unclassifiedBroken,canTrade:false,canNotify:false};
 const riskDescription=paired?(themeRisk.groups.slice(0,5).map(g=>g.name+'：'+g.sealed+'只封板、'+g.broken+'只炸板').join('；')||'没有已分类的炸板样本')+
  (themeRisk.groups.length>5?'；另有'+(themeRisk.groups.length-5)+'类':'')+(unclassifiedBroken?'；'+unclassifiedBroken+'只炸板行业未取得':'')+'。'+day+' · '+
  (themeRisk.source==='eastmoney'?'东方财富':themeRisk.source||'来源未声明')+' · '+(themeRisk.scope||'专题池范围未声明')+' · 同批观察；不据此判定退潮或必然下跌。':
  '未取得同日同范围的有效涨停与炸板配对，题材退潮风险待核验。';
 const top=rows.filter(row=>row.level===highest&&highest>=2).slice(0,4).map(row=>row.code);
 const named=match=>themes.flatMap(group=>Object.entries(group.roles||{}).filter(([,role])=>role===match).map(([code])=>code)).slice(0,4);
 return {day,rows,groups:themes,themeRisk,poolRejections:denied,dabanke:sameStudy,thsBrief:extra?.thsBrief||state.marketRecovery?.thsBrief,broken,failed,promotion,retained:arr(extra?.retained).map(key=>retainedLabels[key]).filter(Boolean),seats:arr(extra?.seats),seatsStatus:extra?.seatsStatus,
  sources:{market:providerLink,stocks:providerLink,seats:seatLink,ladder:external.sealed?['打板客同日复盘',index.url]:null,themes:extra?.thsBrief?.day===day?['同花顺每日复盘',extra.thsBrief.url]:thsLink,north:northLink,turnover:marketLink},
  // An empty ladder must not mask sections already acquired for the day
  // (seats, turnover, promotion, retained records): say the ladder itself
  // is missing instead of claiming the whole day is still loading.
  coverage:blockSealed||blockBroken||blockPromotion?'原专题证据已拒绝或档案不可用；独立来源保留其单独口径，不补写原专题结论。':sealed?'梯队按东方财富同日涨停池。涨停及炸板统计采用同一供应商口径。':
   !rows.length&&((extra&&(arr(extra.seats).length||finite(extra.marketTurnover)||finite(extra.northTurnover)||
    Number.isSafeInteger(extra.down)||extra.broken?.complete||arr(extra.promotion?.stages).length||
    arr(extra.retained).length||arr(extra.reasons).length||extra.dabanke))||
    external.distribution||arr(external.broken).length||arr(external.stages).length)?
    '涨停梯队名单未取得；已取得的统计、席位、成交与晋级等在各分区分别展示，不以空梯队掩盖。':
   raw?'梯队按原始复盘返回的股票。源端总数与分析明细分别保留。':external.rows?.length?'梯队来自打板客同日短线池，按全组封板数量核对。':'正在读取该交易日的公开复盘。',
  reasonStatus:extra?.reasonChannels?.primaryCount===0?
   '同花顺涨停聚焦未返回可核实的同日原标注。F10 复核 '+extra.reasonChannels.f10Count+' / '+extra.reasonChannels.f10Attempted+' 只前排样本。':
   rows.some(row=>row.reason)?'逐股列出同日原标注及来源，同花顺优先。':
   '尚未取得与本交易日匹配的同花顺逐股原标注。可展开来源涨停池核对渠道。',
  phaseProof:state.marketRecovery?.emotion?.date===day?state.marketRecovery.emotion:null,
  phase:state.marketRecovery?.emotion?.date===day?recoveredMetric(state.marketRecovery,'emotion',day)?.value:null,
  phaseNote:state.marketRecovery?.emotion?.date===day&&recoveredMetric(state.marketRecovery,'emotion',day)?
    '多日收盘证据 · 规则判定分 '+state.marketRecovery.emotion.confidence+' / 100（非胜率）':
    extra?.dabanke?.index?.ecology?.length?'打板客同日封板与晋级数据见下方短线池。':'按已核对的交易日展示盘面事实。',
  stats:[
   limitStat,
   blockBroken?['收盘炸板','待核验','原炸板证据不可用']:['收盘炸板',broken?count(broken.length):'—',extra?.broken?.complete?'东方财富 · 盘中触板，收盘未封住':'打板客 · 短线池不含 ST'],
   blockSealed||blockBroken?['封板率','待核验','不可使用被拒绝的原专题证据']:finite(extra?.sealRate)?['封板率',format(extra.sealRate*100,1)+'%','东方财富 · 同源涨停数 / 触板总数']:
    external.sealed&&['封板率',rate(external.sealed.success,external.sealed.total),'打板客 · 短线池不含 ST'],
   ['最高连板',highest?levelName(highest):'—','已返回名单高度'],
   Array.isArray(promotion)&&['昨日连板晋级',eligible?rate(promoted,eligible):'0 只可晋级',eligible?promoted+' / '+eligible+' · 昨日至少二板':'上个交易日的完整名单中没有二板及以上标的'],
   finite(extra?.marketTurnover)?['沪深成交',money(extra.marketTurnover),'腾讯沪深收盘报价合计']:
    finite(external.market?.amount)&&[external.market.amountLabel,external.market.amountText,'打板客 · 沪深北三个市场合计'],
   ['北向成交',money(extra?.northTurnover),finite(extra?.northTurnover)?'沪股通及深股通成交合计':'尚无已核实的北向成交额']
  ].filter(item=>item&&item[1]!=='—'),
  risks:[
   ['盘中开板后回封',riskRows.length?'已返回名单中 '+riskRows.length+' 只收盘封住，但盘中有开板记录。':'暂无可核实的回封样本。',riskRows.slice(0,5).map(row=>row.code)],
   ['昨日高位断板',failed?failed.length+' 只昨日至少二板的股票未完成连续晋级。':'等待上一交易日完整池以核对。',failed?.slice(0,4).map(row=>row[0])||[]],
   ['题材炸板观察',riskDescription,themeRisk.groups.flatMap(g=>g.codes).slice(0,6)]
  ],
  watch:[
   ['龙头承接','比较高位股开盘后的涨跌、成交与首次分歧时的板块宽度。',top],
   ['中军支撑','检验高成交标的相对板块涨跌及量能变化。',named('中军')],
   ['新题材卡位','验证是否出现同源归因的多个涨停股及连续晋级。',[]],
   ['断板修复','检查断板股回撤是否收敛、再触板后能否维持。',failed?.slice(0,4).map(row=>row[0])||[]]
  ]
 };
}

function sourceLinks(report,keys){
 const refs=keys.map(key=>report.sources[key]).filter(Boolean);
 return refs.length?h('div',{class:'fy-close-links'},[...new Set(refs)].map(([label,url])=>safeLink(url,label))):null;
}

export function renderCloseReview(ctx,additional){
 const view=h('div',{class:'fy-reference-review fy-close-review','data-close-review':true});
 // Revoke the whole view, including late responses and queued retries.
 let retired=false;
 function inactive(){
  if(retired)return true;
  if(ctx.role==='edit'&&!ctx.signal?.aborted)return false;
  retired=true;
  view.replaceChildren(h('p',{class:'fy-muted',role:'status'},'请先验证本人身份。'));
  return true;
 }
 if(inactive())return view;
 const status=h('p',{class:'fy-close-status',role:'status'});
 const dateSelect=h('select',{'aria-label':'复盘交易日'});
 const refresh=button('刷新复盘',async()=>{
  refresh.disabled=true;
  try{if(!selected)await ctx.refresh();await loadDates(true);await loadSupplement(true);}finally{refresh.disabled=false;}
 },'primary');
 const header=h('header',{class:'fy-close-hero'},
  h('div',{},h('h1',{},'A 股收盘复盘'),status,
   h('p',{class:'fy-muted','data-close-readonly':true},CLOSE_REVIEW_READONLY_TEXT)),
  h('div',{class:'fy-close-actions'},dateSelect,
   button('原始报告',()=>ctx.navigate('pulse','review-details')),refresh));
 const cards=h('div',{class:'fy-close-grid'});
 const nav=h('nav',{class:'fy-close-nav','aria-label':'复盘章节'},headings.map(([key,,label])=>
  button(label,()=>cards.querySelector('[data-review-section="'+key+'"]')?.scrollIntoView({block:'start'}),'quiet')));
 let updatePool;
 const pool=renderSourceReviewPool({
  get state(){return ctx.state;},signal:ctx.signal,selectStock:(...args)=>ctx.selectStock(...args),onState:fn=>{updatePool=fn;}
 },stockCard);
 view.append(header,reviewDigestPanel(ctx),nav,cards,pool,deferredOpportunityMap(ctx,{getDay:()=>selected||activeDay,review:true}),additional);
 let selected='',activeKey='',activeDay='',fingerprint='',renderedScope='';
 let selectedStock='',seatFilter='全部',latest='',listed=[],listKey='',listAt=0,listRequest=null;
 const receipts=new Map(),pending=new Map(),failures=new Map(),refreshAt=new Map();
 let timer,calendarTimer,calendarFailed=false,archived=[],backupFor='',backupDay='',backupRequest;
 const stateDay=()=>closeSessionDay(ctx.state||{})||reviewDate(ctx.state?.review?.date);
 const currentDay=()=>selected||latest||stateDay();
 const dayOK=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&new Date(d+'T00:00:00Z').toJSON()?.slice(0,10)===d;

 function hasDatedState(day){
  const state=ctx.state||{};
  return (reviewDate(state.review?.date)===day&&summarizeReview(state.review).rows.length>0)||
   state.marketRecovery?.closeWatch?.day===day||state.dabanke?.day===day&&Boolean(state.dabanke.revision);
 }
 function project(){
  const target=currentDay();
  const standby=!selected&&target===backupFor&&backupDay&&!receipts.has(target)&&!hasDatedState(target);
  const day=standby?backupDay:target,key=selected||standby?'archive':'cloud';
  const options=[['cloud',(latest||stateDay()||'最近交易日')+' · 自动复盘'],
   ...listed.filter(d=>d!==latest).map(d=>[d,d+' · 历史收盘'])];
  const optionKey=JSON.stringify(options);
  if(dateSelect.dataset.options!==optionKey){
   dateSelect.replaceChildren(...options.map(([value,label])=>h('option',{value},label)));
   dateSelect.dataset.options=optionKey;
  }
  dateSelect.value=selected||'cloud';
  if(activeKey!==key||activeDay!==day){selectedStock='';seatFilter='全部';activeKey=key;activeDay=day;}
  const receipt=receipts.get(day);
  const distribution=receipt?.dabanke?.index?.distribution;
  const state=ctx.state||{};
  const base=!selected&&day===stateDay()?state:{closeSession:{day}};
  const viewState={...base,marketRecovery:{...base.marketRecovery,referenceDay:day,
   emotion:receipt?.emotion?.date===day?receipt.emotion:base.marketRecovery?.emotion,
   coverage:[...arr(base.marketRecovery?.coverage),...(distribution?[distribution]:[])]}};
  const report=cloudReport(viewState,receipt);
  return {key,report,viewState};
 }

 function paint(force=false){
  if(inactive())return;
  const {key,report,viewState}=project();
  const scope=key+':'+report.day;
  const current=JSON.stringify([scope,report,selectedStock,seatFilter]);
  const sameScope=scope===renderedScope;
  const focused=cards.contains(document.activeElement)?document.activeElement:null;
  const focusKey=focused?.dataset.reviewControl;
  const held=!selected&&report.day&&report.day!==currentDay();
  const caption=held?'已存收盘 · 正在补采 '+currentDay():failures.get(report.day)||(pending.has(report.day)?'正在同步收盘回执':key==='archive'?'历史收盘':'自动复盘');
  const receipt=receipts.get(report.day);
  const arrived=Math.max(receipt?.receivedAt||0,receipt?.dabanke?.knownAt||0);
  status.textContent=[report.day,caption,calendarFailed?'交易日列表连接中断，将自动重试':'',arrived&&arrived<=Date.now()?'资料取得 '+dateTime(arrived):''].filter(Boolean).join(' · ');
  // Membership, retained flags and reasons can change independently of
  // the six report sections. Hide a previous day's pool even during focus.
  const state=ctx.state||{};
  const sourceDay=reviewDate(Array.isArray(state.ztReviewPool)?state.ztReviewPoolMeta?.tradeDate:state.ztDay);
  pool.hidden=key==='archive'||!sourceDay||sourceDay!==report.day||report.poolRejections?.sealed===true||report.poolRejections?.archiveUnavailable===true;
  if(!pool.hidden)updatePool?.();
  if(!force&&(current===fingerprint||sameScope&&focused&&!focusKey))return;
  fingerprint=current;
  renderedScope=scope;
  for(const item of cards.querySelectorAll('[data-review-detail]')){
   expanded.set(item.dataset.reportKey+':'+item.dataset.reviewDetail,item.open);
  }
  const openStock=(code,row={})=>{
   const member=report.rows.find(r=>r.code===code);
   const closeRole=report.groups.find(g=>g.roleInfo?.[code])?.roleInfo[code];
   ctx.selectStock(code,{...member,...row,code,poolDay:report.day,...(key==='archive'?{historicalClose:true,closeRole,closeFact:receipt?.extraFacts?.[code]}: {})});
  };
  const scoped={state:viewState,selectStock:openStock};
  const dbk=dabankePanels(report.dabanke,scoped);
  additional.hidden=key==='archive';
  const names=new Map([...report.rows.map(row=>[row.code,row.name]),...arr(report.failed),...arr(report.broken),...report.seats.map(row=>[row.code,row.name])]);
  const stock=code=>{const name=names.get(code);return button(h('span',{},name||code),()=>openStock(code,{name}),'quiet');};
  const list=items=>h('div',{class:'fy-close-stocks'},items.map(stock));
  const card=(index,description,...children)=>{
   const [id,title]=headings[index];
   const node=section(title,description,...children);
   node.dataset.reviewSection=id;
   return node;
  };
  const rowByCode=new Map(report.rows.map(row=>[row.code,row]));
  const turnoverTotal=group=>group.codes.reduce((sum,code)=>sum+(rowByCode.get(code)?.amount||0),0);
  const completeTurnover=group=>group.codes.every(code=>finite(rowByCode.get(code)?.amount));
  const groups=[...report.groups].sort((a,b)=>b.codes.length-a.codes.length||
   (completeTurnover(a)&&completeTurnover(b)?turnoverTotal(b)-turnoverTotal(a):Number(completeTurnover(b))-Number(completeTurnover(a)))||
   a.name.localeCompare(b.name,'zh-CN'));
  const themeMax=groups[0]?.codes.length||1;
  const openReason=code=>{
   selectedStock=code;
   paint(true);
   cards.querySelector('[data-reason-selected]')?.focus();
  };
  const levelMap=new Map();
  for(const row of report.rows){
   const level=row.level??0;
   if(!levelMap.has(level))levelMap.set(level,[]);
   levelMap.get(level).push(row);
  }
  const chosen=rowByCode.get(selectedStock)||report.rows.find(row=>row.reason)||report.rows[0];
  const ladder=[];
  const levels=[...levelMap].sort(([left],[right])=>right-left);
  for(let index=0;index<levels.length;index++){
   const [level,rows]=levels[index];
   ladder.push(h('div',{class:'fy-close-level'},
    h('div',{class:'fy-close-level-title'},h('strong',{},level?levelName(level):'板次待核验'),h('small',{},count(rows.length))),
    h('div',{class:'fy-close-stocks'},rows.map(row=>{
     const pick=button(row.name,()=>openReason(row.code),chosen?.code===row.code?'active':'quiet');
     pick.dataset.reviewControl='stock:'+row.code;
     pick.setAttribute('aria-pressed',String(chosen?.code===row.code));
     return pick;
    }))));
   const next=levels[index+1]?.[0]??1;
   if(level-next>1)ladder.push(h('div',{class:'fy-close-level fy-close-gap'},h('span',{},level-1===next+1?levelName(next+1):levelName(next+1)+'至 '+levelName(level-1)),h('span',{},'当前名单空缺')));
  }
  const reasons=chosen?h('article',{class:'fy-close-reason',tabindex:'-1','data-reason-selected':true,'data-review-control':'reason'},
   h('div',{class:'fy-close-reason-heading'},h('div',{},h('h3',{},chosen.name,' ',h('small',{},chosen.code)),h('span',{class:'fy-muted'},chosen.tags.join(' / ')||'题材待核验')),
    button('个股详情',()=>openStock(chosen.code,chosen))),
   h('p',{},h('strong',{},'涨停原因'),h('br'),h('span',{'data-reason-text':true},chosen.reason||'公开来源尚未披露该股当日原因。')),
   h('dl',{class:'fy-close-facts'},[
    ['连板高度',levelName(chosen.level)],['首次封板',chosen.firstSeal||'—'],['最后封板',chosen.lastSeal||'—'],
    ['开板次数',count(chosen.breakCount,' 次')],['换手率',finite(chosen.turnover)?format(chosen.turnover,2)+'%':'—'],
    ['成交额',money(chosen.amount)],['封单金额',money(chosen.sealAmount)],...sealFloatCapFacts(chosen),...totalCapFacts(chosen),...capPreferenceFacts(chosen),
    ['主力净额',money(chosen.mainInflow)]
   ].filter(([,value])=>value!=='—').map(([label,value])=>h('div',{},h('dt',{},label),h('dd',{},value)))),
   chosen.flowSource&&h('small',{class:'fy-muted'},chosen.flowSource+' · '+report.day),
   h('small',{class:'fy-muted','data-seal-float-cap-note':true},chosen.totalCap!=null?TOTAL_CAP_NOTE:SEAL_FLOAT_CAP_NOTE),
   chosen.streak&&h('p',{class:'fy-muted'},'区间累计 '+chosen.streak),
   chosen.reasonUrl?safeLink(chosen.reasonUrl,chosen.reasonSource):chosen.reason?h('small',{class:'fy-muted'},chosen.reasonSource+' · '+report.day):
    safeLink('https://basic.10jqka.com.cn/'+chosen.code+'/event.html','核对同花顺 F10')):null;
  const incidents=(title,items,withLevel)=>h('div',{class:'fy-close-incident'},
   h('h3',{},title),
   items===null?h('p',{class:'fy-muted'},'名单未取得。'):!items.length?h('p',{class:'fy-muted'},'同口径没有记录。'):
    h('div',{class:'fy-close-stocks'},items.map(([code,name,pct,level])=>
     button(h('span',{},name||code,withLevel&&level?' · 昨 '+levelName(level):'',finite(pct)?h('b',{class:direction(pct)},' '+percent(pct)):null),
      ()=>openStock(code,{name}),'quiet'))));
  const categories=[...new Set(report.seats.map(row=>row.category))];
  const visibleSeats=report.seats.filter(row=>seatFilter==='全部'||row.category===seatFilter);
  const seatRows=visibleSeats.map(row=>h('li',{},h('div',{},stock(row.code),h('small',{},row.dept,row.reason?' · '+row.reason:'')),
   h('strong',{class:direction(row.net)},signedMoney(row.net))));
  const renderItems=items=>h('div',{class:'fy-close-items'},items.map(([label,description,codes])=>
   h('article',{},h('h3',{},label),h('p',{},description),codes.length?list(codes):null)));
  cards.replaceChildren(
   card(0,null,
    distributionPanel(viewState,report.day),
    h('div',{class:'fy-close-phase'},h('strong',{},report.phase||'收盘情绪观测'),h('p',{},report.phaseNote)),
    report.phaseProof?.evidence?.length||report.phaseProof?.missing?.length?h('details',{class:'fy-details','data-review-detail':'emotion'},
     h('summary',{},'情绪判据与数据覆盖'),h('ul',{},arr(report.phaseProof.evidence).map(x=>h('li',{},x))),
     report.phaseProof.missing?.length?h('p',{},'待补采字段　'+report.phaseProof.missing.join('、')):null):null,
    h('div',{class:'fy-close-kpis'},report.stats.map(([label,value,meta])=>
     h('article',{class:'fy-close-kpi'},h('span',{},label),h('strong',{},value),h('small',{},meta)))),
    h('p',{class:'fy-muted'},report.coverage),
    report.retained?.length?h('p',{class:'fy-muted','data-retained-review':true},'使用已核实记录 · '+report.retained.join('、')):null,
    report.promotion?.length?h('p',{class:'fy-muted'},report.promotion.map(stage=>stage.level+' 进 '+(stage.level+1)+' '+stage.promoted+'/'+stage.total).join(' · ')):null,
    ...dbk.mood,sourceLinks(report,['market','pools','ladder','turnover','north'])),
   card(1,'按涨停家数排序，同家数比较已核实的样本成交额。',
    publishedReasons(viewState,scoped,report),
    groups.length?h('div',{class:'fy-close-themes'},groups.map(group=>
     h('details',{class:'fy-close-theme','data-review-detail':'theme:'+group.name,open:groups.indexOf(group)<1},
      h('summary',{},h('div',{},h('strong',{},group.name),h('small',{},group.classification)),
       h('div',{},h('strong',{},count(group.codes.length)),h('small',{},completeTurnover(group)?money(turnoverTotal(group)):'成交额未齐'))),
      h('div',{class:'fy-close-track','aria-hidden':'true'},h('span',{style:'width:'+100*group.codes.length/themeMax+'%'})),
      group.note&&h('p',{},group.note),
      h('div',{class:'fy-close-stocks'},group.codes.map(code=>
       button(h('span',{},names.get(code)||code,group.roleInfo?.[code]?roleBadge(group.roleInfo[code]):group.roles?.[code]?h('b',{},' · '+group.roles[code]):null),
        ()=>openReason(code),'quiet')))))):dbk.themes.length?null:empty('暂无同日题材样本'),
    ...dbk.themes,sourceLinks(report,['themes','sectors'])),
   card(2,report.reasonStatus,ladder.length?ladder:empty('暂无同日连板明细'),reasons,
    ...dbk.ladder,incidents('收盘炸板',report.broken),incidents('昨日高位断板',report.failed,true),sourceLinks(report,['stocks','ladder'])),
   card(3,key==='archive'?'当日榜、机构专用、互联互通和营业部分开查看。':'东方财富公开买方明细中的已观察席位。按上榜记录展示。',
    ...dbk.seats,categories.length?h('div',{class:'fy-close-stocks','aria-label':'席位分类'},['全部',...categories].map(category=>{
     const filter=button(category,()=>{seatFilter=category;paint(true);[...cards.querySelectorAll('[data-seat-filter]')].find(node=>node.dataset.seatFilter===category)?.focus();},seatFilter===category?'active':'quiet');
     filter.dataset.seatFilter=category;filter.dataset.reviewControl='seat:'+category;filter.setAttribute('aria-pressed',String(seatFilter===category));return filter;
    })):null,seatRows.length?h('ul',{class:'fy-close-seats'},seatRows):
     dbk.seats.length?null:empty(report.seatsStatus==='pending'?'该交易日龙虎榜尚未公布':'已读取，本期没有可核实的同日席位','可从公开榜单核对上榜日期。'),
    report.seatsStatus==='partial'?h('p',{class:'fy-muted'},'龙虎榜有部分明细尚未获取。'):null,
    sourceLinks(report,['seats','aliases'])),
   card(4,null,...dbk.risks,renderItems(report.risks),sourceLinks(report,['pools','ladder'])),
   card(5,'逐项记录下一交易日的验证条件。',renderItems(report.watch),...dbk.watch)
  );
  for(const item of cards.querySelectorAll('[data-review-detail]')){
   item.dataset.reportKey=key+':'+report.day;
   const detailKey=item.dataset.reportKey+':'+item.dataset.reviewDetail;
   if(expanded.has(detailKey))item.open=expanded.get(detailKey);
   item.querySelector('summary').dataset.reviewControl=detailKey;
   item.addEventListener('toggle',()=>{if(item.isConnected)expanded.set(detailKey,item.open);});
  }
  if(focused){
   const replacement=sameScope&&focusKey?[...cards.querySelectorAll('[data-review-control]')].find(node=>node.dataset.reviewControl===focusKey):null;
   (replacement||dateSelect).focus({preventScroll:true});
  }
 }
 const expanded=new Map();
 cards.addEventListener('focusout',()=>queueMicrotask(()=>paint()));
 dateSelect.addEventListener('change',()=>{
  selected=dateSelect.value==='cloud'?'':dateSelect.value;
  clearTimeout(timer);paint(true);void loadSupplement();
 });

 async function readBackup(target){
  if(selected||!dayOK(target)||receipts.has(target)||hasDatedState(target)||backupRequest||backupFor===target)return;
  const day=archived.find(d=>d<target);
  if(!day)return;
  backupRequest=target;
  try{
   const data=receipts.get(day)||((await ctx.api('/api/close-review-evidence?date='+day+'&retained=1',{signal:ctx.signal,timeoutMs:12000})).result);
   if(data?.day!==day||inactive()||selected||currentDay()!==target||receipts.has(target))return;
   receipts.set(day,data);backupFor=target;backupDay=day;paint();
  }catch{/* Keep the requested date and retry on the next connection. */}
  finally{backupRequest=null;}
 }

 async function loadDates(force=false){
  if(inactive()||!ctx.api)return;
  const key=stateDay()||'live';
  if(listRequest)return listRequest;
  if(!force&&key===listKey&&Date.now()<listAt)return;
  listKey=key;
  listRequest=(async()=>{
   try{
    const data=await ctx.api('/api/close-review-evidence?list=1',{signal:ctx.signal,timeoutMs:10000});
    if(inactive())return;
    if(!dayOK(data?.latestDay)||!Array.isArray(data.recentDays)||!Array.isArray(data.archivedDays))throw Error('交易日列表不完整');
    calendarFailed=false;clearTimeout(calendarTimer);
    latest=data.latestDay;archived=arr(data.archivedDays).filter(d=>dayOK(d)&&d<=latest).sort().reverse();
    listed=[...new Set([...arr(data.recentDays),...arr(data.archivedDays)].filter(d=>dayOK(d)&&d<=latest))].sort().reverse();
    if(selected&&!listed.includes(selected))selected='';
    listAt=Date.now()+300000;
    paint();void loadSupplement();
    if(!archived.includes(latest))void readBackup(latest);
   }catch{
    if(!inactive()){
     calendarFailed=true;listAt=Date.now()+30000;clearTimeout(calendarTimer);
     calendarTimer=setTimeout(wake,30000);paint();
    }
   }
   finally{if(listAt<=Date.now())listAt=Date.now()+30000;listRequest=null;}
  })();return listRequest;
 }

 function retryVisible(day,delay){
  clearTimeout(timer);
  if(day!==currentDay()||inactive()||!Number.isFinite(delay))return;
  timer=setTimeout(wake,Math.min(Math.max(0,delay),2147483647));
 }
 async function loadSupplement(force=false){
  const day=currentDay();
  if(!dayOK(day)||inactive()||!ctx.api)return;
  if(pending.has(day))return pending.get(day);
  const now=Date.now(),today=new Date(now+28800000).toISOString().slice(0,10);
  if(Date.parse(day+'T15:00:00+08:00')>now)return;
  const revision=ctx.state?.dabanke?.day===day?ctx.state.dabanke.revision||'':'';
  const afterSeats=now>=Date.parse(day+'T18:00:00+08:00');
  const stamp=day+':'+revision+':'+afterSeats,prior=refreshAt.get(day);
  if(!force&&prior?.stamp===stamp&&now<prior.next){retryVisible(day,prior.next-now);return;}
  const retrying=failures.has(day);
  failures.delete(day);
  const job=Promise.resolve().then(async()=>{
   if(inactive())return;
   let delay=120000;
   try{
    const data=await ctx.api('/api/close-review-evidence?date='+encodeURIComponent(day),{signal:ctx.signal,timeoutMs:42000});
    if(inactive())return;
    if(data?.result?.day!==day)throw Error('交易日不匹配');
    const receipt=data.result;
    receipts.set(day,receipt);if(backupFor===day){backupFor='';backupDay='';}
    delay=receipt.refreshPending?5000:receipt.retryAfterMs>0?Math.max(120000,receipt.retryAfterMs):receipt.sealed?.complete?Infinity:300000;
    if(day===today)delay=Math.min(delay,afterSeats?3600000:300000);
   }catch{
    if(!inactive()){
     if(!retrying)delay=5000;
     failures.set(day,receipts.has(day)?'沿用该日收盘回执，联网后自动补采':'正在重连该日公开来源');
     if(day===currentDay()&&!selected&&!receipts.has(day))void readBackup(day);
    }
   }finally{
    pending.delete(day);refreshAt.set(day,{stamp,next:Date.now()+delay});
    if(!inactive()&&currentDay()===day){paint();retryVisible(day,delay);}
   }
  });
  pending.set(day,job);paint();return job;
 }
 function wake(){
  if(inactive()||globalThis.document?.hidden||globalThis.navigator?.onLine===false)return;
  void loadDates();void loadSupplement();
 }
 const reconnect=()=>{
  listAt=0;refreshAt.delete(currentDay());
  wake();
 };
 ctx.signal?.addEventListener('abort',()=>{clearTimeout(timer);clearTimeout(calendarTimer);inactive();},{once:true});
 if(ctx.signal){globalThis.addEventListener?.('online',reconnect,{signal:ctx.signal});document.addEventListener('visibilitychange',wake,{signal:ctx.signal});}
 ctx.onState?.(()=>{paint();wake();});
 paint();wake();
 return view;
}
