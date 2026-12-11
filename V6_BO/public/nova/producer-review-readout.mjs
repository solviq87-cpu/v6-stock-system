import {h,dateTime,format} from './ui.js';

export const PRODUCER_LABELS=Object.freeze({'candidate-pool':'精选池','trend-pool':'趋势池',ztPre:'涨停前形态',trendScan:'全市场趋势',steadyUp:'连续收涨',yier:'一进二',lianban:'连板接力'});
const count=n=>Number.isSafeInteger(n)&&n>=0;
const digest=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const day=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const windows=new Set([1,3,5,10,20]);
const states={'pending-close':'等待对应交易日收盘',registered:'已登记',observed:'原价窗口已回验',
 'awaiting-original-evidence':'等待同源原始行情', 'calendar-unknown':'交易日历未核实',
 'original-evidence-incomplete':'原入选依据不完整','late-observation':'事后登记，非前瞻样本',
 conflict:'原始版本冲突','missing-bar':'缺少原始日线','invalid-bar':'原价证据无效',
 'basis-unknown':'复权口径未核实','volume-unknown':'成交量未知',
 'suspended-or-no-volume':'停牌或无成交','corporate-action-unknown':'公司行为待核验'};
const currentStates={selected:'原发布可观察',withdrawn:'原发布已撤回',superseded:'已有后续版本',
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
export function producerWindowReadout(row,task){
 const valid=windows.has(task?.days),status=valid&&Object.hasOwn(states,task.status)?task.status:'unknown';
 const observed=status==='observed'&&task.performanceCertified===false&&task.netReturn===null&&
  row?.canObserve===true&&row.priceBasis==='unadjusted'&&['tencent','eastmoney'].includes(row.source)&&
  Number.isFinite(task.changePct)&&day(task.target);
 const o=observed?task.ohlc:null;
 const prices=o&&['open','high','low','close'].every(k=>Number.isFinite(o[k])&&o[k]>0)?o:null;
 return {days:valid?task.days:null,target:day(task?.target)?task.target:null,
  label:status==='observed'&&!observed?'原窗口依据待核验':states[status]||'原窗口状态待核验',changePct:observed?task.changePct:null,prices,
  outcome:typeof task?.outcomeStatus==='string'?task.outcomeStatus:null,
  missing:Array.isArray(task?.missingOriginal)?task.missingOriginal.filter(v=>typeof v==='string'):[]};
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
    details.append(h('p',{'data-producer-window':days},'T+'+days+' · '+(w.target||'日期未知')+' · '+w.label+
     (w.changePct===null?' · 原价变动未知':' · 相对原记录价 '+format(w.changePct,2)+'%（未扣费）')+
     (w.prices?' · 开 '+format(w.prices.open)+' 高 '+format(w.prices.high)+' 低 '+format(w.prices.low)+' 收 '+format(w.prices.close):'')+
     (w.outcome?' · 原回执 '+w.outcome:'')+(w.missing.length?' · 缺项 '+w.missing.join('、'):'')));
   }
   details.append(h('p',{},'原来源 '+(row.source||'未提供')+' · 原价口径 '+(row.priceBasis==='unadjusted'?'未复权':row.priceBasis||'未知')),
    h('p',{},'原报价 '+dateTime(row.quoteAt)+' · 原来源接收 '+dateTime(row.sourceReceivedAt)),
    h('p',{},'首次捕获 '+dateTime(row.firstCapturedAt)+' · 首次归档 '+dateTime(row.firstRecordedAt)),
    h('p',{},'信号 '+row.signalId),h('p',{},'首次冻结 '+(digest(row.firstFreezeHash)?row.firstFreezeHash:'未知')),
    h('p',{},'原策略版本 '+(row.strategyVersion||'未提供')));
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
 return {node,update(value){
  if(!live()){data=null;input=null;node.hidden=true;rowsHost.replaceChildren();return;}
  node.hidden=false;if(input===value)return;input=value;data=readProducerReview(value);limit=15;
  countsHost.replaceChildren();receipt.replaceChildren(h('summary',{},'原发布与回验凭据'));
  if(!data){summary.textContent='该版本未提供可核对的独立发布复盘合同；正式决策统计不代替本区。';filters.hidden=true;status.textContent='';rowsHost.replaceChildren();return;}
  filters.hidden=false;summary.textContent='原发布归档 '+data.freezeCount+' 份 · 五期限任务 '+data.taskCount+' 个；仅证明实际发布范围，不认证全市场扫描覆盖。';
  for(const p of data.producers){const c=p.counts;countsHost.append(h('div',{'data-producer-summary':p.id},h('strong',{},p.label),
   h('span',{},!c?'原计数待核验':c.status==='unobserved'?'未取得发布档案':'发布 '+c.publications+' 次 · 原行 '+c.sourceRowCount+' · 信号版本 '+c.uniqueSignalVersions+' · 可观察 '+c.selected+' · 撤回 '+c.withdrawn+' · 后续未确认 '+c.missing+' · 缺依据 '+c.incomplete+' · 风险反对 '+c.contra)));}
  receipt.append(h('p',{},'回验哈希 '+(data.reviewHash||'本切片未提供已保存的回验凭据')),
   ...data.sourceHashes.map(hash=>h('p',{},'原发布 '+hash)));
  if(data.omitted)receipt.append(h('p',{},data.omitted+' 条原行的证券或信号身份无法核对，未冒补展示。'));
  paintRows();
 }};
}
