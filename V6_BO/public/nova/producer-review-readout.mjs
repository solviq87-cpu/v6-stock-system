import {h,dateTime,format} from './ui.js';
import {corporateActionDatesText,SCAN_STAGE_LABELS,PRODUCER_LABELS,PRODUCER_WINDOW_STATES as states} from './producer-review-contract.mjs';
export {PRODUCER_LABELS} from './producer-review-contract.mjs';

const count=n=>Number.isSafeInteger(n)&&n>=0;
const digest=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const day=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const windows=new Set([1,3,5,10,20]);
export const currentStates={selected:'原发布可观察',withdrawn:'原发布已撤回',superseded:'已有后续版本',
 incomplete:'原依据缺失',contra:'原风险反对','unconfirmed-in-later-publication':'后续名单未确认，不能推断已退出'};

// Read the original independent-producer contract. Never add its denominator
// to the decision-center sample, infer a missing result, or calculate a return.
export function readProducerReview(value){
 if(value?.scope!=='independent-dated-producers'||value.centralCoverageCertified!==false||value.performanceCertified!==false||
  !['recorded','no-producer-freeze'].includes(value.status)||!count(value.freezeCount)||!count(value.taskCount)||!Array.isArray(value.rows)||
  !Array.isArray(value.sourceHashes)||value.sourceHashes.length!==value.freezeCount||!value.sourceHashes.every(digest)||
  value.status==='recorded'&&value.freezeCount===0||value.status==='no-producer-freeze'&&(value.freezeCount!==0||value.taskCount!==0||value.rows.length!==0))return null;
 const producers=Object.entries(PRODUCER_LABELS).map(([id,label])=>{
  const c=value.producerCounts?.[id];
  const valid=c&&['observed-publications','unobserved'].includes(c.status)&&
   ['publications','sourceRowCount','uniqueSignalVersions','selected','missing','withdrawn','incomplete','contra'].every(k=>count(c[k]));
  return {id,label,counts:valid?c:null};
 });
 const rows=value.rows.filter(r=>r&&Object.hasOwn(PRODUCER_LABELS,r.producer)&&/^\d{6}$/.test(r.code||'')&&digest(r.signalId));
 return {status:value.status,freezeCount:value.freezeCount,taskCount:value.taskCount,producers,rows,
  omitted:value.rows.length-rows.length,sourceHashes:value.sourceHashes,reviewHash:digest(value.reviewHash)?value.reviewHash:null};
}
const originalGaps=new Map([
 ['ORIGINAL_SELECTION_EVIDENCE_INCOMPLETE','原入选依据不完整'],
 ['ORIGINAL_PRICE_BASIS_UNVERIFIED','原记录价未核实为未复权价'],
 ['ORIGINAL_PROVIDER_UNSUPPORTED','原来源不支持同源原价回验'],
 ['ORIGINAL_SELECTION_PRICE_UNAVAILABLE','原入选价格缺失或无效']
]);
function producerCoverage(c){
 const w=c.windowCoverage;
 if(!w)return '';
 const parts=[w.verified,w.pendingClose,w.missingOriginal,w.unresolved];
 if(!count(w.total)||!parts.every(count)||parts.reduce((a,b)=>a+b,0)!==w.total)return ' · 回验计数待核对';
 return ' · 回验窗口 '+w.total+' 个，其中已核实 '+w.verified+'、待收盘 '+w.pendingClose+'、原发布缺证 '+w.missingOriginal+'、其他未判定 '+w.unresolved;
}
export function producerWindowReadout(row,task){
 const missing=Array.isArray(task?.missingOriginal)?[...new Set(task.missingOriginal.map(v=>originalGaps.get(v)||'原始依据待核对'))]:[];
 const o=task?.ohlc;
 const validPrices=o&&['open','high','low','close'].every(k=>Number.isFinite(o[k])&&o[k]>0)&&
  o.high>=Math.max(o.open,o.close,o.low)&&o.low<=Math.min(o.open,o.close,o.high);

 const valid=windows.has(task?.days),status=valid&&Object.hasOwn(states,task.status)?task.status:'unknown';
 const observed=status==='observed'&&validPrices&&missing.length===0&&
  (task.outcomeStatus==null||task.outcomeStatus==='observed')&&task.originalWindowVerified===true&&digest(row?.signalId)&&
  ['signalId','producer','sourceDay','code','source'].every(key=>row[key]===task[key])&&
  day(row.sourceDay)&&task.target>row.sourceDay&&task.performanceCertified===false&&task.netReturn===null&&
  row?.canObserve===true&&row.priceBasis==='unadjusted'&&['tencent','eastmoney'].includes(row.source)&&
  Number.isFinite(task.changePct)&&day(task.target);
 const prices=observed?o:null;
 const blocked=status==='awaiting-original-evidence'&&missing.length>0;
 return {days:valid?task.days:null,target:day(task?.target)?task.target:null,
  label:blocked?'原发布证据不足，暂不可回验':status==='observed'&&!observed?'原窗口依据待核验':states[status]||'原窗口状态待核验',changePct:observed?task.changePct:null,prices,
  outcome:(observed||task?.outcomeStatus!=='observed')&&typeof task?.outcomeStatus==='string'?task.outcomeStatus:null,
  missing};
}

function selectionText(value){
 if(value.stage!=='published')return '';
 const s=value.selection;
 if(!s||![s.signalId,s.inputHash,s.snapshotVersion,s.ruleFingerprint].every(digest)||
    ![s.quoteAt,s.receivedAt,s.evaluatedAt].every(count)||!s.quoteAt||s.quoteAt>s.receivedAt||
    s.receivedAt>s.evaluatedAt||s.evaluatedAt>value.finishedAt||s.canTrade!==false||s.canNotify!==false||
    ![s.score,s.threshold,s.price].every(Number.isFinite)||s.price<=0||![0,1].includes(s.fundingGate)||
    typeof s.quoteSource!=='string'||!s.quoteSource||typeof s.strategyVersion!=='string'||!s.strategyVersion)
  return ' 入池条件凭证不足。';
 return ' 历史入池核对，非即时确认。原报价 '+s.quoteSource+' '+s.price+' 元（'+dateTime(s.quoteAt)+'），接收 '+dateTime(s.receivedAt)+
  ' · 首选分支 '+dateTime(s.evaluatedAt)+' 评分 '+s.score+'，门槛 ≥ '+s.threshold+
  ' · 资金分支 '+(s.fundingGate?'通过':'未通过')+(s.missingMultiDayAllowed?'（原规则允许缺多日资金，不代表资金流入）':'')+
  ' · 兜底分支'+(s.fallback===true?'触发':s.fallback===false?'未触发':'未知')+
  ' · 扫描版本 '+s.snapshotVersion+' · 策略版本 '+s.strategyVersion+' · 规则指纹 '+s.ruleFingerprint+
  ' · 入池信号 '+s.signalId+' · 输入摘要 '+s.inputHash+'。仅列原档可核条件，不代表全市场覆盖完整。';
}
export function frozenScanText(value,code,date,now=Date.now()){
 const unknown='原扫描阶段待核对，不能推断未命中。';
 if(!day(date)||!/^\d{6}$/.test(code)||value?.ok!==true||value.source!=='frozen-candidate-pool-archive'||
    value.rejectionCauseVerified!==false||value.code!==code||value.day!==date)return unknown;
 const label=date+' · '+code+' · ';
 if(value.status==='unknown'&&value.reason==='no-candidate-pool-freeze-for-day')
  return label+'没有当日精选池冻结记录，是否入池未知。';
 if(value.status!=='valid'||!digest(value.stagesHash)||!digest(value.freezeHash)||
    !Object.hasOwn(SCAN_STAGE_LABELS,value.stage)||value.stage==='not-recorded'||
    !Number.isSafeInteger(value.capturedAt)||value.capturedAt<=0||value.capturedAt>now||
    !Number.isSafeInteger(value.finishedAt)||value.finishedAt<=0||value.finishedAt>value.capturedAt)return label+unknown;
 return label+SCAN_STAGE_LABELS[value.stage]+' · 扫描完成 '+dateTime(value.finishedAt)+' · 冻结 '+dateTime(value.capturedAt)+
  ' · 阶段凭据 '+value.stagesHash+' · 冻结凭据 '+value.freezeHash+'。阶段不证明具体拒绝原因或通知送达。'+selectionText(value);
}

export function createProducerReviewReadout(ctx){
 const query=h('input',{type:'search','aria-label':'独立发布股票筛选',placeholder:'股票名称或六位代码'});
 const producer=h('select',{'aria-label':'独立发布策略筛选'},h('option',{value:'all'},'全部独立策略'),
  ...Object.entries(PRODUCER_LABELS).map(([id,label])=>h('option',{value:id},label)));
 const summary=h('p',{role:'status'}),countsHost=h('div',{class:'fy-producer-counts'}),rowsHost=h('div',{class:'fy-producer-rows'});
 const status=h('p',{class:'fy-muted'}),receipt=h('details',{},h('summary',{},'原发布与回验凭据'));
 const filters=h('div',{class:'fy-review-filter-bar'},h('label',{class:'fy-field'},h('span',{},'独立发布策略'),producer),
  h('label',{class:'fy-field'},h('span',{},'股票'),query));
 const node=h('section',{class:'fy-producer-review','data-producer-review':true},h('h3',{},'七类独立发布 · 五期限回验'),
  h('p',{},'研究观察与后台正式决策分别留档；原价变动未扣费用，不是交易收益或正式业绩。'),summary,countsHost,filters,status,rowsHost,receipt);
 let data=null,input=Symbol('unread'),limit=15;
 const live=()=>!ctx.signal?.aborted&&ctx.role==='edit';
 function rowNode(row){
  const open=h('button',{type:'button',class:'fy-button quiet',onClick:e=>{if(live())ctx.selectStock?.(row.code,ctx.findStock?.(row.code),e.currentTarget);}},(row.name||row.code)+' '+row.code+' · 查看当前证券');
  const details=h('details',{'data-producer-signal':row.signalId},h('summary',{},'T+1 / T+3 / T+5 / T+10 / T+20 原窗口与凭据'));
  let rendered=false;
  details.addEventListener('toggle',()=>{
   if(!details.open||rendered||!live())return;rendered=true;
   const tasks=Array.isArray(row.tasks)?row.tasks:[];
   for(const days of windows){
    const matches=tasks.filter(t=>t?.days===days),w=producerWindowReadout(row,matches.length===1?matches[0]:null);
    details.append(h('p',{'data-producer-window':days},'T+'+days+' · '+(w.target||'日期未知')+' · '+w.label+corporateActionDatesText(matches.length===1?matches[0]:null)+
     (w.changePct===null?' · 原价变动未知':' · 相对原记录价 '+format(w.changePct,2)+'%（未扣费）')+
     (w.prices?' · 开 '+format(w.prices.open)+' 高 '+format(w.prices.high)+' 低 '+format(w.prices.low)+' 收 '+format(w.prices.close):'')+
     (w.outcome&&w.outcome!==matches[0]?.status?' · 原回执 '+(Object.hasOwn(states,w.outcome)?states[w.outcome]:'状态待核验'):'')+(w.missing.length?' · 缺项 '+w.missing.join('、'):'')));
   }
   details.append(h('p',{},'原来源 '+(row.source||'未提供')+' · 原价口径 '+(row.priceBasis==='unadjusted'?'未复权':row.priceBasis||'未知')),
    h('p',{},'原报价 '+dateTime(row.quoteAt)+' · 原来源接收 '+dateTime(row.sourceReceivedAt)),
    h('p',{},'首次捕获 '+dateTime(row.firstCapturedAt)+' · 首次归档 '+dateTime(row.firstRecordedAt)),
    h('p',{},'信号 '+row.signalId),h('p',{},'首次冻结 '+(digest(row.firstFreezeHash)?row.firstFreezeHash:'未知')),
    h('p',{},'原策略版本 '+(row.strategyVersion||'未提供')),
    h('p',{},'原规则指纹 '+(row.ruleFingerprintConflict?'版本冲突':digest(row.ruleFingerprint)?row.ruleFingerprint:'未知')));
   const q=row.originalClose;
   if(q?.status==='aligned'&&digest(q.quoteRecordId)&&q.code===row.code&&q.tradeDate===row.sourceDay&&
      q.price===row.price&&q.price===q.adjustedClose&&q.source===row.source&&q.quoteAt===row.quoteAt&&
      q.receivedAt===row.sourceReceivedAt&&row.priceBasis==='unadjusted'&&q.historyReceivedAt<=row.firstCapturedAt){
    details.append(h('p',{'data-close-receipt':q.quoteRecordId},
     '同源收盘核对 · 原报 '+format(q.price)+' 元 · 前复权日线收盘 '+format(q.adjustedClose)+' 元 · 日线接收 '+dateTime(q.historyReceivedAt)+
     ' · 原报价凭据 '+q.quoteRecordId+'。仅供发布后观察，不代表可成交价。'));
   }
   if(row.producer==='candidate-pool')details.append(h('p',{},'首次冻结扫描阶段 · '+
    (row.scanStageStatus==='valid'&&digest(row.scanStagesHash)&&digest(row.firstFreezeHash)&&Object.hasOwn(SCAN_STAGE_LABELS,row.scanStage)?
     SCAN_STAGE_LABELS[row.scanStage]+' · '+row.scanStagesHash:'待核对')));
   for(const v of Array.isArray(row.versions)?row.versions:[])details.append(h('small',{},'版本 '+(digest(v.freezeHash)?v.freezeHash:'未知')+' · 捕获 '+dateTime(v.capturedAt)+' · 归档 '+dateTime(v.recordedAt)));
  });
  return h('article',{class:'fy-producer-row','data-producer-code':row.code,'data-producer':row.producer},
   h('header',{},open,h('span',{class:'fy-tag'},PRODUCER_LABELS[row.producer])),
   h('p',{},(row.sourceDay||'原日期未知')+' · 原记录价 '+(Number.isFinite(row.price)&&row.price>0?format(row.price)+' 元':'未知')+' · '+(currentStates[row.currentStatus]||'当前发布状态待核验')),
   details);
 }
 function paintRows(){
  if(!live()||!data){rowsHost.replaceChildren();return;}
  const term=query.value.trim().toLowerCase(),rows=data.rows.filter(r=>(producer.value==='all'||r.producer===producer.value)&&[r.code,r.name].some(v=>String(v||'').toLowerCase().includes(term)));
  status.textContent='当前匹配 '+rows.length+' 条原信号版本；显示 '+Math.min(limit,rows.length)+' 条。同股多策略分别保留，不视为独立共振概率。';
  rowsHost.replaceChildren(...rows.slice(0,limit).map(rowNode));
  if(rows.length>limit)rowsHost.append(h('button',{type:'button',class:'fy-button quiet',onClick:()=>{limit+=15;paintRows();}},'显示更多独立发布记录'));
  if(!rows.length)rowsHost.append(h('p',{},data.freezeCount&&data.taskCount?'本切片没有可展示的逐股记录；摘要不代表全市场零入选。':'当前未取得匹配的独立发布原记录，不推断策略未运行或零入选。'));
 }
 for(const control of [query,producer])control.addEventListener(control===query?'input':'change',()=>{limit=15;paintRows();});
 return {node,filterCode(code){
  if(!live()||!data)return;
  query.value=code;producer.value='all';limit=15;paintRows();
 },update(value){
  if(!live()){data=null;input=null;node.hidden=true;rowsHost.replaceChildren();return;}
  node.hidden=false;if(input===value)return;input=value;data=readProducerReview(value);limit=15;
  countsHost.replaceChildren();receipt.replaceChildren(h('summary',{},'原发布与回验凭据'));
  if(!data){summary.textContent='该版本未提供可核对的独立发布复盘合同；正式决策统计不代替本区。';filters.hidden=true;status.textContent='';rowsHost.replaceChildren();return;}
  filters.hidden=false;summary.textContent='原发布归档 '+data.freezeCount+' 份 · 五期限任务 '+data.taskCount+' 个；仅证明实际发布范围，不认证全市场扫描覆盖。';
  for(const p of data.producers){const c=p.counts;countsHost.append(h('div',{'data-producer-summary':p.id},h('strong',{},p.label),
   h('span',{},!c?'原计数待核验':c.status==='unobserved'?'未取得发布档案':'发布 '+c.publications+' 次 · 原行 '+c.sourceRowCount+' · 信号版本 '+c.uniqueSignalVersions+(count(c.repeatedRows)&&c.repeatedRows>0?' · 重复发布 '+c.repeatedRows+' 行，保留首次登记':'')+' · 可观察 '+c.selected+' · 撤回 '+c.withdrawn+' · 后续未确认 '+c.missing+' · 缺依据 '+c.incomplete+' · 风险反对 '+c.contra+producerCoverage(c))));}
  receipt.append(h('p',{},'回验哈希 '+(data.reviewHash||'本切片未提供已保存的回验凭据')),
   ...data.sourceHashes.map(hash=>h('p',{},'原发布 '+hash)));
  if(data.omitted)receipt.append(h('p',{},data.omitted+' 条原行的证券或信号身份无法核对，未冒补展示。'));
  paintRows();
 }};
}
