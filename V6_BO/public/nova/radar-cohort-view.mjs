import {h,dateTime,format,percent} from './ui.js';
// Bounded read-only projection of the original editor cohort receipt.
const DAY=86400000;
const date=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const epoch=d=>Date.parse(d+'T00:00:00Z');
const codeOk=c=>typeof c==='string'&&/^\d{6}$/.test(c);
const time=t=>Number.isSafeInteger(t)&&t>0&&t<=8e15;
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=1024;
const label=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=160;
const equal=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
const fields=['samples','observed','pending','unknown','positive','negative','flat'];
const names={'radar/market-discovery':'市场异动','radar/prior-high':'突破前高','radar/small-up':'连续小阳观察','radar/flow-trend':'资金趋势','radar/limit-observation':'涨停观察'};
export function validCohortScope({fromDay,day,code=null}={},through=day){
 return date(fromDay)&&date(day)&&date(through)&&fromDay<=day&&day<=through&&(epoch(day)-epoch(fromDay))/DAY<31&&(code===null||codeOk(code));
}
const unknownLabels={
 'calendar-unknown':'交易日历待核','archive-incomplete':'档案不完整','original-anchor-unknown':'首次确认原价缺证',
 'awaiting-root-bound-outcome':'原信号待关联','outcome-archive-unavailable':'结果档案不可用','missing-bar':'缺日线',
 'awaiting-review':'待核对','invalid-bar':'日线无效','conflict':'证据冲突','suspended-or-no-volume':'停牌或无量',
 'basis-unknown':'复权口径待核','volume-unknown':'成交量缺证','corporate-action-present':'窗口发生公司行为',
 'corporate-action-unknown':'公司行为缺证','invalid-return':'价格变化无效','invalid-outcome':'结果回执无效'
};
function reasonCounts(s){
 if(!Object.hasOwn(s,'unknownByReason'))return true;
 const reasons=s.unknownByReason;
 return !!reasons&&typeof reasons==='object'&&!Array.isArray(reasons)&&
  Object.entries(reasons).every(([key,n])=>Object.hasOwn(unknownLabels,key)&&count(n)&&n>0)&&
  Object.values(reasons).reduce((a,n)=>a+n,0)===s.unknown;
}
function reasonLine(s){
 const parts=Object.entries(s.unknownByReason||{}).map(([k,n])=>unknownLabels[k]+' '+n);
 return parts.length?' · 未判定原因 '+parts.join('、'):'';
}
function stats(s){
 return s&&reasonCounts(s)&&fields.every(k=>count(s[k]))&&count(s.observedDays)&&s.observedDays<=s.observed&&
  s.observed+s.pending+s.unknown===s.samples&&s.positive+s.negative+s.flat===s.observed&&
  (s.samples?equal(s.coverage,s.observed/s.samples):s.coverage===null)&&
  (s.observed?finite(s.averagePriceChangePct)&&s.observedDays>0&&equal(s.positiveRatePct,100*s.positive/s.observed):
    s.averagePriceChangePct===null&&s.positiveRatePct===null);
}
function conserve(total,parts){
 if(!parts.every(stats)||!fields.every(k=>parts.reduce((n,p)=>n+p[k],0)===total[k]))return false;
 if(parts.some(p=>Object.hasOwn(p,'unknownByReason')!==Object.hasOwn(total,'unknownByReason')))return false;
 if(total.unknownByReason&&Object.keys(unknownLabels).some(k=>
  parts.reduce((n,p)=>n+(p.unknownByReason[k]||0),0)!==(total.unknownByReason[k]||0)))return false;
 if(parts.some(p=>p.observedDays>total.observedDays)||parts.reduce((n,p)=>n+p.observedDays,0)<total.observedDays)return false;
 if(!total.observed)return true;
 return equal(total.averagePriceChangePct,parts.reduce((n,p)=>n+(p.observed?p.averagePriceChangePct*(p.observed/total.observed):0),0));
}
function comparison(g,complete,mixed=false){
 const a=g.assessment,e=g.early,l=g.late;
 if(!a||a.decayCertified!==false||!stats(g)||!stats(e)||!stats(l)||!conserve(g,[e,l])||e.observedDays+l.observedDays!==g.observedDays)return false;
 const sufficient=s=>s.observed>=8&&s.observedDays>=3&&s.coverage>=.8;
 const gate=!complete?'cohort-incomplete':mixed?'mixed-provider-cohort':!sufficient(e)||!sufficient(l)?'insufficient-coverage':null;
 if(gate)return a.status===gate&&a.averageDeltaPct===null&&a.positiveRateDeltaPoints===null;
 const mean=l.averagePriceChangePct-e.averagePriceChangePct,rate=l.positiveRatePct-e.positiveRatePct;
 if(!finite(mean)||!finite(rate))return a.status==='insufficient-coverage'&&a.averageDeltaPct===null&&a.positiveRateDeltaPoints===null;
 const direction=mean<0&&rate<0?'descriptive-decline':mean>0&&rate>0?'descriptive-improvement':'descriptive-mixed-or-flat';
 return a.status===direction&&equal(a.averageDeltaPct,mean)&&equal(a.positiveRateDeltaPoints,rate);
}
const assessmentNames={'cohort-incomplete':'证据不完整，暂停比较','mixed-provider-cohort':'多供应商混合，不给合并方向','insufficient-coverage':'样本或覆盖不足','descriptive-decline':'描述性下降观察','descriptive-improvement':'描述性改善观察','descriptive-mixed-or-flat':'混合或持平'};
function summary(s){
 return '已观察 '+s.observed+'/'+s.samples+' · 待收盘 '+s.pending+' · 未知 '+s.unknown+' · 正/负/平 '+s.positive+'/'+s.negative+'/'+s.flat+
  ' · 观察日 '+s.observedDays+' · 结果覆盖 '+(s.coverage===null?'未知':format(s.coverage*100,1)+'%')+
  ' · 平均价格变化 '+percent(s.averagePriceChangePct)+' · 正向比例 '+(s.positiveRatePct===null?'未知':format(s.positiveRatePct,1)+'%');
}
function assessmentLine(a){
 return assessmentNames[a.status]+(a.averageDeltaPct===null?'':' · 后期−前期平均变化 '+format(a.averageDeltaPct)+' 个百分点 · 正向比例变化 '+format(a.positiveRateDeltaPoints)+' 个百分点');
}

function historicalRanking(strategies,complete){
 const header='历史表现观察排序（同一原供应商、策略版本分列）';
 if(!complete)return [header,'档案或规则归属不完整，暂停历史排序。'];
 const providers=new Map();
 const eligible=new Set(['descriptive-decline','descriptive-improvement','descriptive-mixed-or-flat']);
 for(const g of strategies)for(const p of g.providers){
  if(!providers.has(p.provider))providers.set(p.provider,{rows:[],excluded:0});
  const group=providers.get(p.provider);
  // The original two-window evidence gate must already have been verified.
  // Sort the displayed two-decimal historical price change, not a strategy
  // score or a predicted/realized return. Never pool different providers.
  if(!eligible.has(p.assessment.status)){group.excluded++;continue;}
  const mean=Number(format(p.averagePriceChangePct,2).replace(/,/g,''));
  if(!finite(mean)){group.excluded++;continue;}
  group.rows.push({id:g.id,version:g.version,mean:mean===0?0:mean,stats:p});
 }
 const groups=[...providers.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
 const out=[header,'按平均毛价格变化（两位小数）降序，同值并列；沿用每期8个观察、3个发现日、80%覆盖的原门槛。'];
 if(!groups.length)return [...out,'无可排序原规则记录。'];
 for(const [provider,group] of groups.slice(0,8)){
  const rows=group.rows.sort((a,b)=>b.mean-a.mean||a.id.localeCompare(b.id)||a.version.localeCompare(b.version));
  out.push('排序来源 '+provider+'：符合门槛 '+rows.length+' 个规则版本 · 未进入排序 '+group.excluded+' 个');
  if(rows.length<2){out.push('同源符合门槛的规则版本不足2个，不产生名次。');continue;}
  let rank=0,prior=null;
  for(const [i,row] of rows.slice(0,24).entries()){
   if(i===0||row.mean!==prior)rank=i+1;
   prior=row.mean;
   const title=Object.hasOwn(names,row.id)?names[row.id]+' ('+row.id+')':row.id;
   out.push('第'+rank+'名 · '+title+' · '+row.version+' · 平均价格变化 '+percent(row.mean)+
    ' · 已观察 '+row.stats.observed+'/'+row.stats.samples+' · 结果覆盖 '+format(row.stats.coverage*100,1)+'%'+
    ' · 正向比例 '+format(row.stats.positiveRatePct,1)+'%');
  }
  if(rows.length>24)out.push('该来源符合门槛共 '+rows.length+' 个，仅展示前24个排序结果，可能省略并列项。');
 }
 if(groups.length>8)out.push('共有 '+groups.length+' 个原供应商，仅展示前8个来源的独立排序。');
 return [...out,'各规则观察样本可重叠或不同；这是指定留存范围内的历史描述排序，不是可比收益认证、买卖建议或实时选股权重。'];
}
// A weekend can rule out an A-share close. The actual session still comes
// from the exchange calendar, which may move the observation later.
export function radarWeekend(d){
 return [0,6].includes(new Date(epoch(d)).getUTCDay());
}
function earliestCloseAfter(d){
 let t=Date.parse(d+'T15:10:00+08:00')+DAY;
 while(radarWeekend(new Date(t).toISOString().slice(0,10)))t+=DAY;
 return t;
}
function dailyReadout(r){
 const header='每日信号战绩（按原发现日期归集）';
 // An old backend may omit the additive field; never reconstruct it from totals.
 if(r.counts.observed&&r.asOf<earliestCloseAfter(r.fromDay))return null;
 if(r.daily===undefined)return [header,'当前服务未提供逐日回执；每日战绩未知。'];
 const rows=r.daily,c=r.counts,keys=new Set(),cellFields=['retainedCells','readCells','unavailableCells'];
 if(!Array.isArray(rows)||rows.length>31)return null;
 for(const d of rows){
  if(!stats(d)||!date(d.day)||d.day<r.fromDay||d.day>r.day||keys.has(d.day)||
   ![...cellFields,'discardedDuplicateOccurrences','unattributedRoots'].every(k=>count(d[k]))||
   !d.retainedCells||d.retainedCells>r.limits.securityDayCells||d.readCells+d.unavailableCells!==d.retainedCells||
   d.unattributedRoots>d.samples||d.observedDays!==(d.observed?1:0)||
   !d.readCells&&(d.samples!==0||d.discardedDuplicateOccurrences!==0))return null;
  if(d.observed&&r.asOf<earliestCloseAfter(d.day))return null;
  if(Object.hasOwn(d,'latestTargetDay')||Object.hasOwn(d,'latestReceivedAt')){
   if(!d.observed||!date(d.latestTargetDay)||d.latestTargetDay<=d.day||radarWeekend(d.latestTargetDay)||!time(d.latestReceivedAt)||
      d.latestReceivedAt<Date.parse(d.latestTargetDay+'T15:10:00+08:00')||d.latestReceivedAt>r.asOf)return null;
  }
  keys.add(d.day);
 }
 if(!conserve(c,rows)||rows.reduce((n,d)=>n+d.observedDays,0)!==c.observedDays||
  !cellFields.every(k=>rows.reduce((n,d)=>n+d[k],0)===r[k])||
  !['discardedDuplicateOccurrences','unattributedRoots'].every(k=>rows.reduce((n,d)=>n+d[k],0)===c[k]))return null;
 const lines=[header,'仅所请求留存范围；无记录日期不补零，不代表全市场或完整历史。'];
 if(!rows.length)return [...lines,'没有留存证券日单元。'];
 for(const d of [...rows].sort((a,b)=>a.day.localeCompare(b.day))){
  const detail=d.day+' · 已读证券日单元 '+d.readCells+'/'+d.retainedCells+' · 不可用 '+d.unavailableCells+
    ' · 排除重复出现 '+d.discardedDuplicateOccurrences+' · 未归属规则根 '+d.unattributedRoots;
  if(!d.readCells){lines.push(detail+' · 当日战绩未知（档案不可用）');continue;}
  lines.push(detail+((d.unavailableCells||d.discardedDuplicateOccurrences)?' · 仅可核验子集：':' · 留存范围：')+summary(d)+reasonLine(d));
 }
 return lines;
}
export function cohortReadout(r,request){
 const unknown=['跨日战绩回执待核验'];
 if(!validCohortScope(request)||r?.schemaVersion!==1||r.scope!=='editor-public-radar-strategy-cohort-v1'||
  r.fromDay!==request.fromDay||r.day!==request.day||r.code!==request.code||!time(r.asOf)||r.asOf>Date.now()||new Date(r.asOf+28800000).toISOString().slice(0,10)<r.day||
  r.basis!=='first-discovery-to-next-session-close-gross-price-change'||!['fullMarketCertified','historyCompletenessCertified','performanceCertified','rankingModified','canTrade'].every(k=>r[k]===false)||
  !['independentEvidenceCount','probability','winRate','realizedProfit'].every(k=>r[k]===null))return unknown;
 const header=(r.code||'所请求留存范围')+' · '+r.fromDay+' 至 '+r.day+' · 截至 '+dateTime(r.asOf);
 if(r.status==='range-too-broad'&&r.counts===null&&r.scopeComplete===false&&Array.isArray(r.strategies)&&!r.strategies.length)return [header,'超出原研究容量；请缩小日期范围或指定股票。未返回截断战绩。'];
 if(r.status==='archive-unavailable'&&r.counts===null&&r.scopeComplete===false&&Array.isArray(r.strategies)&&!r.strategies.length)return [header,'原档案不可用；不是零样本。'];
 const c=r.counts,p=r.assessmentPolicy,limits=r.limits;
 const cellLimit=limits?.securityDayCells;
 const validLimits=cellLimit===32&&limits.journalBytes===undefined&&limits.journalRecords===undefined||
  cellLimit===512&&limits.journalBytes===32*1024*1024&&limits.journalRecords===8192;
 if(!['available','partial','no-public-records'].includes(r.status)||!stats(c)||!['ambiguousRoots','unattributedRoots','discardedDuplicateOccurrences'].every(k=>count(c[k]))||
  c.unattributedRoots>c.samples||c.discardedDuplicateOccurrences<c.ambiguousRoots*2||c.samples+c.discardedDuplicateOccurrences>1024||
  !count(r.retainedCells)||!validLimits||r.retainedCells>cellLimit||!count(r.readCells)||!count(r.unavailableCells)||r.readCells+r.unavailableCells!==r.retainedCells||
  r.scopeComplete!==(r.unavailableCells===0&&c.ambiguousRoots===0)||r.status!==(r.scopeComplete?(c.samples?'available':'no-public-records'):'partial')||
  !Array.isArray(r.strategies)||r.strategies.length>512||r.splitDay!==new Date(epoch(r.fromDay)+Math.floor((epoch(r.day)-epoch(r.fromDay))/DAY/2)*DAY).toISOString().slice(0,10)||
  limits?.calendarDays!==31||limits.roots!==1024||limits.ruleVersions!==512||
  p?.scope!=='descriptive-review-heuristic-v1'||p.calibrated!==false||p.minObservedPerWindow!==8||p.minObservedDaysPerWindow!==3||p.minObservedCoverage!==.8)return unknown;
 const complete=r.scopeComplete&&c.unattributedRoots===0,keys=new Set(),lines=[];
 for(const g of r.strategies){
  const key=JSON.stringify([g?.id,g?.version]),ps=g?.providers;
  // Strategies can overlap. Each one is still a subset of the same roots.
  if(keys.has(key)||!label(g?.id)||!label(g.version)||!stats(g)||!g.samples||g.samples>c.samples-c.unattributedRoots||
    fields.some(k=>g[k]>c[k])||g.observedDays>c.observedDays||
    g.observed>0&&g.observed===c.observed&&!equal(g.averagePriceChangePct,c.averagePriceChangePct)||
    !Array.isArray(ps)||!ps.length||ps.length>g.samples||!conserve(g,ps)||g.providerScope!==(ps.length>1?'mixed-original-providers':'single-original-provider')||
    !comparison(g,complete,ps.length>1)||new Set(ps.map(x=>x.provider)).size!==ps.length||
    !ps.every(x=>label(x.provider)&&comparison(x,complete))||!conserve(g.early,ps.map(x=>x.early))||!conserve(g.late,ps.map(x=>x.late)))return unknown;
  keys.add(key);
  if(lines.length<24){
   const group=[(names[g.id]||g.id)+' · '+g.version,summary(g)+reasonLine(g),assessmentLine(g.assessment)];
   for(const x of ps.slice(0,8))group.push('原供应商 '+x.provider+'：'+summary(x),
    '前期 '+summary(x.early),'后期 '+summary(x.late),assessmentLine(x.assessment));
   if(ps.length>8)group.push('仅展示前8个供应商分层；请缩小范围查看其余。');
   lines.push(group);
  }
 }
 if(r.status==='no-public-records'&&r.strategies.length)return unknown;
 const daily=dailyReadout(r);if(!daily)return unknown;
 return [header,'留存证券日单元 '+r.readCells+'/'+r.retainedCells+' · 不可用 '+r.unavailableCells+(r.scopeComplete?'':' · 范围内证据有缺口'),
  '原根描述统计：'+summary(c)+reasonLine(c),'歧义根 '+c.ambiguousRoots+' · 排除重复出现 '+c.discardedDuplicateOccurrences+' · 未归属规则根 '+c.unattributedRoots,
  ...(r.status==='no-public-records'?['所请求留存范围没有公开记录；不代表全市场或完整历史零信号。']:[]),
  '观察起点只取首次公开确认时冻结的未复权原价，终点为下一交易日收盘。缺少原价不补算，不代表已送达或成交。',
  r.fromDay===r.day?'单日只看当日信号，不作前后期比较。':'前期截止 '+r.splitDay+'，后期为之后至 '+r.day+'；每期至少8个观察、3个发现日、80%覆盖，仅供研究比较。',
  ...daily,...historicalRanking(r.strategies,complete),...lines.flat(),...(r.strategies.length>24?['规则版本共 '+r.strategies.length+' 个，仅展示前24个，请缩小范围。']:[]),
  '不同规则样本可能重叠；价格变化不是实际盈亏、交易胜率、正式衰减认证或上涨概率。'];
}
export function createCohortReader(ctx,emit){
 let through=null,ticket=0,stopped=false;
 const allowed=()=>!stopped&&!ctx.signal?.aborted&&ctx.role==='edit';
 const idle=()=>emit({status:'idle',lines:['按日期与可选股票代码查询原跨日战绩；未发起请求。']});
 function sync(d,loading=false){
  const next=allowed()&&!loading&&date(d)?d:null;
  if(next===through)return false;through=next;ticket++;idle();return true;
 }
 function invalidate(){ticket++;idle();}
 function stop(){if(stopped)return;stopped=true;through=null;ticket++;emit({status:'idle',lines:[]});}
 ctx.signal?.addEventListener?.('abort',stop,{once:true});
 async function load(request){
  if(!allowed()||!through)return false;
  if(!validCohortScope(request,through)){ticket++;emit({status:'invalid',lines:['请选择不超过31个自然日的有效范围；股票代码须为6位或留空。']});return false;}
  const input={fromDay:request.fromDay,day:request.day,code:request.code},mine=++ticket;
  const active=()=>allowed()&&ticket===mine&&through!==null&&input.day<=through;
  emit({status:'loading',lines:['正在读取 '+input.fromDay+' 至 '+input.day+' 原档案；不沿用上次结果。']});
  try{
   const query='view=strategy-cohort&fromDay='+encodeURIComponent(input.fromDay)+'&day='+encodeURIComponent(input.day)+(input.code===null?'':'&code='+encodeURIComponent(input.code));
   const reply=await ctx.api('/api/opportunity-radar?'+query,{method:'GET',signal:ctx.signal});
   if(!active())return false;
   if(reply?.ok!==true)throw Error('receipt');
   const lines=cohortReadout(reply.result,input);
   if(lines[0]==='跨日战绩回执待核验'){emit({status:'unavailable',lines});return false;}
   emit({status:'received',lines});return true;
  }catch{if(active())emit({status:'unavailable',lines:['跨日战绩暂不可用；不保留上次结果。']});return false;}
 }
 return {sync,invalidate,load,stop};
}
export function createRadarCohortPanel(ctx){
 const from=h('input',{type:'date',required:true,'aria-label':'跨日战绩开始日期'}),to=h('input',{type:'date',required:true,'aria-label':'跨日战绩结束日期'});
 const code=h('input',{type:'text',inputmode:'numeric',pattern:'[0-9]{6}',maxlength:6,placeholder:'可留空','aria-label':'跨日战绩股票代码'});
 const output=h('div',{class:'fy-stack','aria-live':'polite'},h('p',{class:'fy-muted'},'按日期与可选股票代码查询原跨日战绩；未发起请求。'));
 const reader=createCohortReader(ctx,({lines})=>output.replaceChildren(...lines.map(x=>h('p',{class:'fy-muted'},x))));
 const submit=h('button',{type:'submit',class:'fy-button secondary'},'读取跨日战绩');
 const form=h('form',{class:'fy-stack',onSubmit:event=>{event.preventDefault();void reader.load({fromDay:from.value,day:to.value,code:code.value.trim()||null});}},
  h('div',{class:'fy-grid two'},h('label',{},'开始日期',from),h('label',{},'结束日期',to),h('label',{},'股票代码（可选）',code)),submit);
 const host=h('details',{class:'fy-details',hidden:ctx.role!=='edit'},h('summary',{},'每日战绩、跨日策略与历史表现观察'),form,
  h('small',{class:'fy-muted'},'最多31个自然日、512个留存证券日单元，实际容量以服务回执为准。超限时请缩小日期范围或指定股票，不展示截断战绩。只读原公开归档。'),output);
 for(const field of [from,to,code])field.addEventListener('input',reader.invalidate);
 function sync(d,loading=false){
  const allowed=ctx.role==='edit'&&!ctx.signal?.aborted&&!loading&&date(d);
  host.hidden=ctx.role!=='edit'||ctx.signal?.aborted===true;submit.disabled=!allowed;
  if(reader.sync(d,loading)&&allowed){to.value=d;from.value=new Date(epoch(d)-6*DAY).toISOString().slice(0,10);from.max=d;to.max=d;code.value='';}
 }
 ctx.signal?.addEventListener?.('abort',()=>{host.hidden=true;from.value='';to.value='';code.value='';},{once:true});
 return {host,sync};
}
