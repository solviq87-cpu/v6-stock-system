import {h,button,updateReadout,dateTime,percent,format,createExpiryRepaint} from './ui.js';
import {auctionDeadlines,indicativeCurrent,listingLabel,intradayDiscoveryPanel,POOLS,closeSessionDay,marketOverviewParts,poolStateResult,selectResearchPicks,homeCommandReadout} from './market.js';
import {projectHomeSession} from './home-session.mjs';
import {projectHomePick} from './home-pick-readout.mjs';

export function homeEmpty(label,summary,...content){
 return h('details',{class:'fy-home-empty'},
  h('summary',{},h('strong',{},label),h('span',{},summary)),...content);
}

// Keep both the actual panel and an expanded disclosure alive through ordinary ticks.
export function adaptivePanel(label,panel){
 const host=h('div',{class:'fy-home-panel-slot'}),message=h('span');
 const folded=h('details',{class:'fy-home-empty'},h('summary',{},h('strong',{},label),message));
 let previous;
 function update(ready,status){
  message.textContent=status;
  if(ready===previous)return;
  if(ready)host.replaceChildren(panel);
  else{folded.open=false;folded.append(panel);host.replaceChildren(folded);}
  previous=ready;
 }
 return {host,update};
}

// The session only chooses which existing observation to show first.
function sessionOf(state){
 return projectHomeSession(state,{now:Date.now(),closedDay:closeSessionDay(state)});
}

const channels=[
 ['ranked','精选','查看系统精选'],['auction','竞价引力','查看竞价引力'],
 ['movement','盘中异动','查看盘中异动'],['relay-first','一进二','查看一进二']
];

function opportunityLists(state,picks,session,editor){
 const day=session.day,now=Date.now(),tape=state.auctionObservations,moves=state.fastStockMoves;
 const select=p=>p?.day===day&&day&&Array.isArray(p.items)?p.items.flatMap(row=>{const readout=projectHomePick(row,{dataDay:day,now});return readout?[{row,readout,why:readout.why,source:[p.label,p.day].join(' · ')}]:[];}):[];
 // Only these channels display up to three observations; keep the original
 // producer order and evidence checks, without allocating an unused full list.
 // Do not truncate the authoritative ranked input or mutate any source rows.
 const firstVisible=(rows,admit,project)=>{
  const visible=[];
  if(!Array.isArray(rows))return visible;
  for(const row of rows){
   if(!admit(row))continue;
   visible.push(project(row));
   if(visible.length===3)break;
  }
  return visible;
 };
 const before=tape?.phase==='before-match';
 const auction=tape?.day===day&&day?(before?tape.indicative:tape.items):[];
 const opening=firstVisible(auction,r=>r?.day===day&&(!before||indicativeCurrent(tape,r,now))&&typeof r.code==='string'&&/^\d{6}$/.test(r.code)&&(r.source||r.sealSource)&&
  (r.sealSource&&!before||Number.isFinite(r.openPct))&&Number.isSafeInteger(r.knownAt)&&Number.isSafeInteger(r.quoteAt)&&
  r.quoteAt>0&&r.quoteAt<=r.knownAt&&r.knownAt<=now&&new Date(r.quoteAt+28800000).toISOString().slice(0,10)===day,
  row=>({row,why:before?'竞价指示涨幅 '+percent(row.openPct):row.sealSource?'09:25 封板':'竞价高开 '+percent(row.openPct),
   source:[row.sealSource||row.source,dateTime(row.quoteAt)].filter(Boolean).join(' · ')}));
 const movement=moves?.tradeDate===day&&day&&Number.isSafeInteger(moves.checkedAt)&&moves.checkedAt<=now?firstVisible(moves.items,r=>
  r&&typeof r.code==='string'&&/^\d{6}$/.test(r.code)&&Number.isFinite(r.risePct)&&Number.isFinite(r.spanMs)&&r.spanMs>0&&Number.isSafeInteger(r.quoteAt)&&r.quoteAt>0&&
  r.quoteAt<=moves.checkedAt&&new Date(r.quoteAt+28800000).toISOString().slice(0,10)===day&&(r.quoteSource||r.source),
  row=>({row,why:Math.round(row.spanMs/1000)+' 秒涨幅 '+percent(row.risePct),source:[row.quoteSource||row.source,dateTime(row.quoteAt)].join(' · ')})):[];
 const relay=editor?select(selectResearchPicks(state,{level:1,native:poolStateResult(POOLS.find(p=>p[0]==='relay-first'),state)})):[];
 return {ranked:select(picks),auction:opening,movement,'relay-first':relay};
}

// Keep the unit intact on narrow cards without rounding the source value.
function marketValue(value){
 const parts=value.match(/^([\d,.]+\s*)(家|万亿元?|亿元?|元)$/);
 return parts?h('strong',{},parts[1],h('small',{},parts[2])):h('strong',{},value);
}
function marketBasis(text){
 return h('p',{},(text||'').split(' · ').map(part=>h('span',{},part)));
}

export function createTradingHome(ctx,accountPanel,brief){
 const indexHost=h('div',{class:'fy-home-indices fy-terminal-index'}),climate=h('div',{class:'fy-home-climate'});
 const stamp=h('small',{class:'fy-home-stamp'});
 const command=h('div',{class:'fy-home-command','aria-label':'首页指挥台'});
 const market=h('section',{class:'fy-home-section fy-home-market','aria-label':'大盘一眼看'},
  h('header',{},h('h2',{},'大盘一眼看'),stamp),indexHost,climate,command);
 const detail=h('div',{class:'fy-home-opportunity-detail'}),tabList=h('div',{class:'fy-home-tabs',role:'group','aria-label':'机会类型'});
 // View memory belongs to this mounted route, not whichever route is active later.
 const memory=ctx.viewMemory;
 const live=()=>!ctx.signal?.aborted;
 const permitted=key=>channels.some(([id])=>id===key)&&(key!=='relay-first'||ctx.role==='edit');
 let chosen=memory?.homeChannel||null,lastLists=null,lastSession=null,lastRole=null,rankedScope=false;
 function remember(key){
  if(!live()||!permitted(key))return false;
  chosen=key;if(memory)memory.homeChannel=key;return true;
 }
 const controls=new Map(channels.map(([key,label])=>[key,h('button',{type:'button',disabled:key==='relay-first'&&ctx.role!=='edit',
  title:({auction:'开盘前集合竞价的同批观测',movement:'盘中短时间价格变动', 'relay-first':'前一交易日首板，观察能否接续第二板'})[key],onClick:()=>{if(remember(key))paintSelection();}},label)]));
 tabList.append(...controls.values());
 const go=button('查看全部推荐 →',()=>{if(live())ctx.navigate('opportunities','ranked');},'primary');
 const featured=h('div',{class:'fy-home-featured','aria-label':'系统精选'});
 let active='ranked';
 const opportunity=h('section',{class:'fy-home-section fy-home-opportunity','aria-label':'今日机会'},
  h('header',{},h('h2',{},'今日机会'),go),h('p',{class:'fy-muted'},'下方为研究观察，与上方后台正式决策分开。'),featured,tabList,detail,button('集合竞价与冻结回执',()=>ctx.navigate('opportunities','auction'),'quiet'));
 const riskFacts=h('div',{class:'fy-home-risk-facts'}),portfolio=h('div',{class:'fy-home-portfolio'});
 const positionCount=h('small',{class:'fy-home-position-count'});
 const holdingScope=h('div',{class:'fy-home-holding-scope','aria-label':'持仓口径'});
 const risk=h('section',{class:'fy-home-section fy-home-risk','aria-label':'风险与持仓'},
  h('header',{},h('h2',{},'风险与持仓'),positionCount,ctx.role==='edit'?button('查看风控',()=>{if(live()&&ctx.role==='edit')ctx.navigate('assets','risk');},'quiet'):null),riskFacts,holdingScope,portfolio);
 let accountReady,lastPaint=null;
 // Repaint existing evidence when the 15-second display boundary expires. No request.
 const expiry=createExpiryRepaint({signal:ctx.signal,repaint:()=>{if(lastPaint&&live())paint(...lastPaint);}});
 const researchFacts=readout=>readout?[
  h('small',{class:'fy-home-pick-source'},'板块 '+(readout.sector||'未知')+' · 原记录价（非当前行情） '+(readout.price===null?'未知':format(readout.price))+' · 涨跌 '+(readout.pct===null?'未知':percent(readout.pct))),
  h('small',{class:'fy-home-pick-source'},(readout.quoteSource||'来源未知')+' · '+(readout.quoteAt===null?'报价时点未知':dateTime(readout.quoteAt))+' · '+readout.quoteLabel),
  h('small',{class:'fy-home-pick-why'},readout.scoreLabel+' · '+readout.riskLabel),
  h('small',{class:'fy-home-pick-source'},readout.opportunityLabel)
 ]:[];
 function paintSelection(){
  if(!live())return;
  if(chosen&&!permitted(chosen)){if(memory?.homeChannel===chosen)delete memory.homeChannel;chosen=null;}
  // Never reuse an earlier role's opportunity rows while the next view is loading.
  if(lastLists&&lastRole!==ctx.role){lastLists=null;lastSession=null;rankedScope=false;updateReadout(featured);}
  const mode=lastSession?.mode,lists=lastLists;
  const preferred=(mode==='auction'?['auction','ranked','movement','relay-first']:mode==='market'?['movement','ranked','auction','relay-first']:
   ['ranked','relay-first','auction','movement']).filter(permitted);
  active=chosen||preferred.find(k=>lists?.[k]?.length)||preferred[0];
  for(const [key,tab] of controls){tab.disabled=!permitted(key);tab.setAttribute('aria-pressed',String(active===key));}
  if(!lastSession||!lists){updateReadout(detail,h('p',{class:'fy-muted',role:'status'},'正在读取本期机会…'));return;}
  const [,label]=channels.find(([key])=>key===active);
  if(active==='ranked' && lists.ranked.length && lists.ranked[0].row.pickSource!=='收盘观察精选'){
   updateReadout(detail);return;
  }
  const rows=lists[active];
  if(!rows.length){
   const notice={ranked:'尚无同日可核验的精选结果',auction:'本期暂无已核实记录',movement:'本期暂无同日异动记录','relay-first':'本期暂无符合条件的首板标的'}[active];
   const fold=homeEmpty(label,notice,h('p',{},[lastSession.day,'打开'+label+'可查看当期来源和筛选范围。'].filter(Boolean).join(' · ')));
   fold.id='fy-home-empty-'+active;
   updateReadout(detail,fold);
   return;
  }
  const channel=active;
  // Compact row first (name/code/why in one line); evidence folds away so a
  // phone list stays scannable and a wide screen does not stretch one card.
  const stock=({row,why,source,readout},i)=>h('article',{class:'fy-stock-card fy-home-stock','data-code':row.code},
   h('button',{type:'button',class:'fy-home-stock-main',
    onClick:event=>{if(lastRole===ctx.role&&active===channel&&remember(channel))ctx.selectStock(row.code,row,event.currentTarget);}},
    h('strong',{},row.name||row.code),h('small',{},row.code),
    h('span',{class:'fy-home-pick-why'},why||'原记录未提供具体依据')),
   h('details',{class:'fy-fold-detail fy-home-stock-evidence'},h('summary',{},'证据与风险'),
    i===0?h('span',{class:'fy-home-pick-source'},source):null,researchFacts(readout)));
  const others=rows.slice(1,3);
  const more=others.length?h('details',{class:'fy-home-other',id:'fy-home-other-'+channel,
   onToggle:event=>{if(lastRole===ctx.role&&active===channel&&event.currentTarget.open)remember(channel);}},
   h('summary',{},'更多同类观察 · '+others.length+' 只'),others.map((r,i)=>stock(r,i+1))):null;
  updateReadout(detail,...(active==='ranked'?[h('h3',{},'收盘观察 · 研究候选'),h('p',{class:'fy-muted'},'未列入系统精选的标的不计入精选数量，仅作研究观察。')]:[]),stock(rows[0],0),more);
 }
 function paint(state,picks,hasAccount,positions){
  if(!live())return;
  lastPaint=[state,picks,hasAccount,positions];
  const session=sessionOf(state),parts=marketOverviewParts(state,{homeDay:session.day});
  stamp.textContent=[session.label,session.day].filter(Boolean).join(' · ');
  stamp.dataset.marketPhase=session.phase;
  stamp.dataset.dataDay=session.day||'';
  const quotes=parts.indexAvailability;
  // One compact strip card for all three indices (point + change in a row);
  // the switchable chart detail lives in the market window, linked below.
  if(parts.indexStrip){
   parts.indexStrip.append(
   button('指数行情 · 分时/日K →',()=>{if(live())ctx.navigate('pulse','market-overview');},'quiet'));
   updateReadout(indexHost,parts.indexStrip);
  }else if(quotes.some(q=>q.ready))updateReadout(indexHost,...parts.indices.map((node,i)=>quotes[i].ready?node:homeEmpty(quotes[i].name,quotes[i].conflict?'来源冲突，待核验':'暂未收到报价',node)));
  else updateReadout(indexHost,homeEmpty('三大指数',quotes.some(q=>q.conflict)?'来源冲突，待核验':'暂未收到当期报价',...parts.indices));
  // The account panel itself must not stay mounted in an unauthorized disclosure.
  const canReadAccount=ctx.role==='edit';
  if(!canReadAccount){hasAccount=false;positions=null;}
  brief?.facts(session,positions,parts);
  positionCount.hidden=positions==null;
  positionCount.textContent=positions==null?'':'模拟持仓 '+positions+' 只';
  updateReadout(climate,parts.hasSentiment?parts.sentiment:homeEmpty('市场情绪','数据不足，暂不判断',parts.sentiment),
   parts.hasEnvironment?parts.environment:homeEmpty('市场环境','尚无同日判断',parts.environment));
  updateReadout(riskFacts,parts.hasRisk?parts.risk:homeEmpty('市场风险','本期暂无可核对指标',parts.risk));
  const cmd=homeCommandReadout(state,{role:ctx.role,positions});
  updateReadout(command,
   h('p',{class:'fy-home-command-headline','data-home-headline':''},h('strong',{},cmd.headlineSummary)),
   h('div',{class:'fy-count-strip fy-home-command-cells'},cmd.cells.map(([label,value])=>
    h('div',{'data-home-cell':label},h('span',{},label),marketValue(value)))),
   h('div',{class:'fy-home-market-basis'},marketBasis(cmd.marketBasis),marketBasis(cmd.amountBasis)),
   h('details',{class:'fy-home-market-diagnostics','data-fy-professional':'true'},h('summary',{},'统计口径与数据来源'),
    ...[...new Set(cmd.cells.map(([,,detail])=>detail))].map(text=>h('p',{},text)),
    h('p',{},cmd.headline),h('p',{},'重点跟踪 · '+cmd.focused.detail),
    h('p',{},listingLabel(state.exchangeListing))),
   h('div',{class:'fy-grid two'},
    h('article',{class:'fy-item','data-home-focused':''},h('h3',{},'重点跟踪'),
     h('p',{},cmd.focused.count===null?cmd.focused.detail:'共 '+cmd.focused.count+' 只'),
     cmd.focused.names.length?h('p',{class:'fy-muted'},cmd.focused.names.join('、')):
      h('p',{class:'fy-muted'},'当前名单未返回可展示名称'),
     button('查看重点跟踪名单',()=>{if(live())ctx.navigate('opportunities','focused');},'quiet')),
    h('article',{class:'fy-item','data-home-nextplan':''},h('h3',{},'次日计划'),
     h('p',{},cmd.nextplan.summary),h('p',{class:'fy-muted'},cmd.nextplan.invalid),
     button('查看次日计划',()=>{if(live())ctx.navigate('pulse','plans');},'quiet'))));
  updateReadout(holdingScope,
   h('p',{'data-holding-scope':'declared'},cmd.holding.declared),
   h('p',{'data-holding-scope':'paper'},cmd.holding.paper),
   ctx.role==='edit'?button('核对申报持仓',()=>{if(live()&&ctx.role==='edit')ctx.navigate('assets','holdings');},'quiet'):null);
  const accountMode=!canReadAccount?'locked':hasAccount?'ready':'missing';
  if(accountReady!==accountMode){
   portfolio.replaceChildren(accountMode==='ready'?accountPanel:accountMode==='missing'?homeEmpty('我的账户 · 模拟盘','本期暂无账户估值',accountPanel):homeEmpty('我的账户 · 模拟盘','仅研究账户可查看'));
   accountReady=accountMode;
  }
  lastSession=session;lastRole=ctx.role;lastLists=opportunityLists(state,picks,session,lastRole==='edit');
  rankedScope=!!session.day&&picks?.day===session.day&&Array.isArray(picks.items)&&picks.items.length>0&&picks.items.length===lastLists.ranked.length&&lastLists.ranked.some(item=>item.row.pickSource==='V6 策略命中');
  // Index evidence expires even if there are no selected stocks and no new response.
  expiry.watch([...Object.values(lastLists).flat().map(item=>item.readout?.quoteAt),
   ...quotes.filter(q=>!q.conflict&&q.kind?.startsWith('今日盘中报价')).map(q=>q.originalAt)].filter(Number.isSafeInteger).map(at=>at+15001).concat(auctionDeadlines(state.auctionObservations),cmd.deadlines||[]));
  const selected=lastLists.ranked.filter(item=>item.row.pickSource==='V6 策略命中');
  updateReadout(featured,h('h3',{},rankedScope?'系统精选 · '+selected.length+' 只 ':'系统精选 · 待核验 ',
    h('abbr',{class:'fy-term',tabindex:'0',title:'评分用于比较候选排序，最高展示三只。','aria-label':'什么是精选评分','data-help':'评分用于比较候选排序，最高展示三只。'},'?')),
   ...(selected.length?selected.map(({row,why,readout})=>h('article',{class:'fy-stock-card fy-home-stock','data-code':row.code},
    h('button',{type:'button',class:'fy-home-stock-main',
     onClick:event=>{if(live()&&lastRole===ctx.role)ctx.selectStock(row.code,row,event.currentTarget);}},
     h('strong',{},row.name||row.code),h('small',{},row.code),
     h('b',{class:'fy-home-pick-score'},readout.score!==null?readout.score+' 分':'源端未提供评分'),
     h('span',{class:'fy-home-pick-why'},why||'原记录未提供具体依据')),
    h('details',{class:'fy-fold-detail fy-home-stock-evidence'},h('summary',{},'证据与风险'),researchFacts(readout))))
    :[h('p',{class:'fy-muted'},'尚无同日可核验的精选结果；有效零入选以上方后台决策回执为准。')]));
  paintSelection();
 }
 paintSelection();
 return {market,indices:indexHost,opportunity,risk,paint};
}
