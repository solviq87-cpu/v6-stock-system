import {h,dateTime,format} from './ui.js';

const labels={'calendar-unknown':'日历缺失','pending-close':'待收盘','missing-bar':'缺少同口径收盘档案',
 'awaiting-review':'等待后台回验','invalid-bar':'原始日线证据无效',conflict:'多个原始版本冲突','suspended-or-no-volume':'停牌或无成交',
 'basis-unknown':'参考价口径未知','volume-unknown':'成交量未知','corporate-action-unknown':'公司行为待核验',observed:'已回验'};
export function settledReturnText(result){
 if(result?.status==='not-executed')return '人工记录未执行，无法计算成交收益';
 if(result?.status!=='reconciled-manual-outcome'||result.basis!=='manual-reconciled-round-trip'||
    result.brokerVerified!==false||![result.netPnlCny,result.netReturnPct,result.costBasisCny,result.feesCny].every(Number.isFinite)||
    result.costBasisCny<=0||result.feesCny<0)return '人工记录净收益未知';
 return '人工记录已对账 · 净盈亏 '+format(result.netPnlCny,2)+' 元 · 净收益率 '+format(result.netReturnPct,2)+'% · 买入含费成本 '+
  format(result.costBasisCny,2)+' 元 · 买卖费用 '+format(result.feesCny,2)+' 元 · 券商核验未知';
}
export function createDailyPickReview(ctx,{embedded=false}={}){
 const title=h('h2',{},'上一交易日选股复盘'),summary=h('p',{'aria-live':'polite'},ctx.role==='edit'?'正在读取冻结名单':'仅编辑可见');
 const body=h('div'),day=h('input',{type:'date','aria-label':'冻结名单日期'}),filter=h('input',{type:'search','aria-label':'按股票或策略筛选',placeholder:'股票代码或策略'});
 const detail=h('details',{class:'fy-details'},h('summary',{},'逐股依据和后续走势'),day,filter,body);
 let node;
 if(embedded){
  detail.firstElementChild.replaceChildren(title);
  detail.insertBefore(summary,day);
  summary.textContent='展开读取冻结名单与后续走势';node=detail;
 }else node=h('section',{class:'fy-section fy-panel fy-pick-review','aria-label':'冻结名单与回验'},title,summary,detail);
 let data=null,sequence=0,limit=15,requested='',busyRetry=null;
 const retry=h('button',{type:'button',onClick:()=>{void refresh();}},'重新读取冻结名单');retry.hidden=true;detail.append(retry);
 function cancelRetry(){clearTimeout(busyRetry);busyRetry=null;}
 ctx.signal?.addEventListener('abort',cancelRetry,{once:true});
 const redraw=()=>{
  body.replaceChildren();
  if(!data?.counts||!Array.isArray(data.rows))return;
  const diag=data.diagnostics;
  if(diag){
   const controls=diag.controls,paired=diag.pairedDay;
   body.append(h('details',{},h('summary',{},'漏选、拦截及策略对照'),
    h('p',{},'当时冻结的对照 '+controls.total+' · 有结果 '+controls.observed+' · 后续上涨 '+controls.up+' · 下跌 '+controls.down),
    paired?h('p',{},'季度预登记 · '+({training:'开发窗口',validation:'验证窗口',holdout:'最终留出窗口',purge:'相邻窗口隔离期'}[paired.phase])+
     (Number.isFinite(paired.matchedGrossDeltaPct)?' · 首次入选对同截面基准毛差 '+format(paired.matchedGrossDeltaPct,2)+' 个百分点':' · 缺少完整配对')):null,
    ...diag.warnings.map(w=>h('p',{},dateTime(w.at)+' · '+w.reason)),
    h('p',{},'同日分组 '+diag.cohortDays+' 天。尚无经独立验证的净收益增量。')));
  }
  const term=filter.value.trim().toLowerCase();
  const rows=data.rows.filter(r=>[r.code,r.name,...(r.strategies||[]).flatMap(s=>[s.id,s.label])].some(v=>String(v??'').toLowerCase().includes(term)));
  for(const row of rows.slice(0,limit)){
   const plan=row.plan,strategies=(row.strategies||[]).map(s=>s.label).join('、');
   const section=h('article',{},h('h3',{},row.code+' '+(row.name||'')+' · '+({selected:'首次入选',blocked:'风控对照',near:'接近门槛',contrast:'排序对照'}[row.role]||'研究')),
    h('p',{},dateTime(row.at)+' · '+(row.reason||'原因未知')+(strategies?' · '+strategies:'')),
    h('p',{},'原参考价 '+format(row.price,2)+' · '+(row.source||'来源未知')+' · 报价 '+dateTime(row.quoteAt)),
    plan?h('p',{},'确认区间 '+format(plan.buyLow,2)+'–'+format(plan.buyHigh,2)+' · 止损 '+format(plan.stop,2)+' · 目标 '+format(plan.target,2)):null);
   if(row.versions.length>1){
    const list=h('select',{'aria-label':'选择冻结版本'},row.versions.map((v,i)=>h('option',{value:v},(i+1)+' · '+v.slice(0,12))));
    const receipt=h('p');let selected=0;
    async function read(){
     const ticket=++selected,visibleSequence=sequence;
     receipt.textContent='正在读取原记录';
     try{
      const query=new URLSearchParams({day:data.day,code:row.code,revision:list.value});
      const result=(await ctx.api('/api/decision-center/pick-review?'+query,{signal:ctx.signal}))?.result;
      if(ctx.signal?.aborted||visibleSequence!==sequence||ticket!==selected)return;
      receipt.textContent=result?.status==='observed'&&result.revision===list.value?dateTime(result.at)+' · '+result.reason+
       ' · 原价 '+format(result.price,2)+' · '+result.source+' · 规则 '+result.rule:'该版本证据无法核对';
     }catch{if(ticket===selected&&!ctx.signal?.aborted)receipt.textContent='原记录读取失败';}
    }
    list.addEventListener('change',read);
    section.append(h('details',{onToggle:e=>{if(e.currentTarget.open)void read();}},h('summary',{},'查看 '+row.versions.length+' 份原始记录'),list,receipt));
   }
   if(row.sharedQuoteGroups?.length)section.append(h('p',{},'共同使用同一份原始报价 · '+row.sharedQuoteGroups.map(ids=>ids.map(id=>row.strategies?.find(s=>s.id===id)?.label||id).join('、')).join(' / ')));
   if(row.study?.without?.length&&row.role==='selected'){
    const stayed=row.study.without.filter(x=>x.codes.includes(row.code)).length;
    section.append(h('p',{},'保留相同个股门禁，逐组移除策略投票后，仍入选 '+stayed+' / '+row.study.without.length+' 组。独立收益待验证。'));
   }
   for(const w of row.windows){
    const o=w.ohlc;
    section.append(h('p',{},'T+'+w.days+' '+(w.target||'日期未知')+' · '+(labels[w.status]||'待核验')+
     (o?' · 开 '+format(o.open,2)+' 高 '+format(o.high,2)+' 低 '+format(o.low,2)+' 收 '+format(o.close,2):'')+
     (Number.isFinite(w.rawChangePct)?' · 原价变动 '+format(w.rawChangePct,2)+'%（未扣费）':'')+(w.benchmark?.status==='observed'?' · 同起点指数变动 '+format(w.benchmark.changePct,2)+'%':' · 同起点指数待核对')+(w.order?' · 同日触及目标与止损，先后未知':'')));
   }
   if(row.scenario)section.append(h('details',{},h('summary',{},'周五至周二的四个研究时点'),
    ...row.scenario.stages.map(stage=>h('p',{},stage.label+' · '+dateTime(stage.cutoff)+' · '+
      ({observed:'有当时留存的证据',conflict:'原始记录冲突',pending:'时点未到'}[stage.status]||'当时证据未知')+(stage.missing?' · '+stage.missing:''))),
    ...row.scenario.hypotheses.map(hyp=>h('p',{},hyp.name+' · 核对 '+hyp.confirm+' · 失效 '+hyp.invalidate+' · '+(hyp.evidence||[hyp.friday,hyp.monday].join(' / '))))));
   const execution=row.execution, paper=execution?.paper;
   if(execution?.plan)section.append(h('p',{},'原执行计划 · '+execution.plan.reason));
   section.append(h('p',{},(paper?'模拟买入 '+format(paper.price,2)+' × '+paper.quantity+' · '+dateTime(paper.at):'模拟成交缺少原决策关联回执')+' · 模拟净收益未知'),
    h('p',{},execution?.confirmed?.length?'人工确认 '+execution.confirmed.map(f=>(f.side==='buy'?'买入 ':'卖出 ')+format(f.price,2)+' × '+f.quantity+'，费用 '+format(f.fee,2)).join('；'):'人工确认成交未知'),
    h('p',{},settledReturnText(execution?.settledReturn)),
    h('small',{},'冻结记录 '+row.freezeHash.slice(0,12)));
   body.append(section);
  }
  if(!rows.length)body.append(h('p',{},term?'当前筛选没有匹配记录。已核对 '+data.rows.length+' 条冻结记录；其余股票当时是否扫描或未入选，缺少逐股证据。':'当日没有可展示的冻结记录。'));
  if(rows.length>limit)body.append(h('button',{type:'button',onClick:()=>{limit+=15;redraw();}},'显示更多记录'));
 };
 function paint(){
   if(data.day)day.value=data.day;
   title.textContent=(requested?'所选日期':'上一交易日')+'选股复盘'+(data.day?' · '+data.day:'');
   const c=data.counts;
   summary.textContent=c?(data.status==='coverage-incomplete'&&!c.selected?'扫描覆盖不完整，入选总数未知':'已冻结入选 '+c.selected)+' · T+1 已回验 '+c.observed+' · 上涨 '+c.up+' · 下跌 '+c.down+' · 持平 '+c.flat+' · 未知 '+c.unknown+' · 待收盘 '+c.pending+
     ' · 统计限于留存时段':
     data.status==='calendar-unknown'?'所属交易日历缺失':'当日没有冻结名单，入选数未知';
   redraw();
 }
 async function refresh(attempt=0){
  cancelRetry();retry.hidden=true;const id=++sequence;
  if(ctx.role!=='edit'||ctx.signal?.aborted||typeof ctx.api!=='function'){data=null;detail.hidden=true;summary.textContent=ctx.role!=='edit'?'仅编辑可见':'复盘读取通道不可用';redraw();return;}
  detail.hidden=false;
  try{
   const response=await ctx.api('/api/decision-center/pick-review'+(requested?'?day='+encodeURIComponent(requested):''),{signal:ctx.signal});
   if(id!==sequence||ctx.signal?.aborted||ctx.role!=='edit')return;
   if(response?.ok!==true||!response.result)throw Error();
   data=response.result;
   paint();
  }catch(error){
   if(id!==sequence||ctx.signal?.aborted)return;
   data=null;redraw();const busy=error.body?.code==='WORKSPACE_BUSY';
   summary.textContent=busy?'研究档案正在处理其他请求':'冻结名单读取失败';
   if(busy&&attempt<2&&detail.open){
    busyRetry=setTimeout(()=>{if(id===sequence&&detail.open&&!ctx.signal?.aborted)void refresh(attempt+1);},(attempt+1)*600);
   }else retry.hidden=false;
  }
 }
 day.addEventListener('change',()=>{requested=day.value;data=null;limit=15;summary.textContent='正在读取所选日期';redraw();void refresh();});
 filter.addEventListener('input',()=>{limit=15;redraw();});
 detail.addEventListener('toggle',()=>{if(detail.open&&!Array.isArray(data?.rows))void refresh();else if(!detail.open)cancelRetry();});
 detail.hidden=ctx.role!=='edit';
 return {node,snapshot(value){
  if(ctx.role!=='edit'||ctx.signal?.aborted||requested||detail.open)return;
  data=value||null;
  if(data)paint();else{summary.textContent='复盘读取失败，展开可重试';redraw();}
 }};
}
