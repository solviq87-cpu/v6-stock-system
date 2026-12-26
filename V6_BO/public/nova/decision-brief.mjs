import {h, button, icon, format, dateTime, plainResearchMeaning} from './ui.js';
import {createDailyPickReview} from './daily-pick-review.mjs';
import {latestSourcedNews} from './market-evidence.js';
import {channelStatusFor,watchChannelStatus} from './push-log-readout.mjs';

// A decision timestamp confirms a calculation, while its scan receipt determines
// whether an empty display represents an observed zero.
export function decisionSelectionSummary(board){
 if(!Number.isSafeInteger(board?.calculatedAt)||board.calculatedAt<=0||!Array.isArray(board.cards))return {count:null,title:'等待决策数据',metric:'待核验'};
 const count=board.cards.length,scan=board.scan;
 if(count)return {count,title:'关注当期入选的 '+count+' 只股票',metric:count+' / 3 只'};
 if(scan?.outcome==='disabled')return {count:null,title:'决策模块未启用',metric:'未运行'};
 if(scan?.outcome==='session-closed'||board.sessionOpen===false)return {count:null,title:'已休市，等待有效决策时段',metric:'已休市'};
 if(scan?.status==='finished'&&['screened-empty','risk-blocked'].includes(scan.outcome)){
  return {count:0,title:scan.outcome==='risk-blocked'?'市场风险拦截，本次零入选':'本次有效筛选零入选',metric:'0 / 3 只'};
 }
 const status={partial:'部分行情或证据缺失',stale:'上次扫描已过期','source-unavailable':'行情源未取得样本',finished:'复核证据不足'};
 return {count:null,title:status[scan?.status]||'扫描完成情况未知',metric:'待核验'};
}

// Only a checked readDecisionBoard projection reaches this presentation.
export function decisionReadingGuide(board,readError=''){
 const selection=decisionSelectionSummary(board),weather=board?.weather;
 if(readError||!Number.isSafeInteger(board?.calculatedAt)||board.calculatedAt<=0||!weather)
  return {watch:'核对原行情与决策回执',avoid:'不把待核验或历史候选当成有效信号'};
 if(board.sessionOpen!==true)return {watch:'查看已有行情、公告及历史复盘',avoid:'不把休市研究当成当前可执行计划'};
 if(weather.canConsider!==true||!['green','yellow'].includes(weather.status)||weather.missing?.length)
  return {watch:'优先查看市场风险和缺失依据',avoid:'原风险或证据门禁尚未通过，不据此参与'};
 if(selection.count===0)return {watch:'查看本次未入选原因',avoid:'不因零入选而强行推荐股票'};
 if(selection.count>0)return {watch:'核对后台入选股票的原计划与失效条件',avoid:'不将研究评分、目标价或预填计划当成成交保证'};
 return {watch:'等待本次完整筛选回执',avoid:'不把普通研究候选当成正式入选'};
}

// Readouts consume the decision board and the same dated market, sector and
// account projections already painted in their workspaces. Rendering never requests data.
export function createDecisionBrief(ctx,{separateWeather=false}={}) {
  const review=createDailyPickReview(ctx);
  const go = (view, sub) => {
    if (!ctx.signal?.aborted) ctx.navigate(view, sub);
  };
  const jump = (label, view, sub, attrs = {}) => h('button', {
    type:'button', ...attrs, onClick:() => go(view, sub)
  }, label);
  const sessionLabel = h('span'), environment = h('b'), headline = h('h2'), reason = h('p',{class:'fy-brief-reason'}),watchToday=h('span'),avoidToday=h('span');
  const weather = h('div', {class:'fy-decision-weather fy-brief-weather',role:'status'},
    h('i', {class:'fy-weather-light', 'aria-hidden':'true'}), environment, sessionLabel);
  const selected = h('strong'), positions = h('strong'), asOfDay = h('strong');
  const metric = (label,value) => h('div', {}, h('small', {}, label), value);
  const hero = h('section', {class:'fy-brief-hero','aria-label':'决策摘要'},
    h('div',{class:'fy-brief-copy'}, separateWeather?null:weather, headline, reason,
      h('dl',{class:'fy-brief-guidance','aria-label':'适合关注与应避免'},h('div',{},h('dt',{},'适合关注'),h('dd',{},watchToday)),h('div',{},h('dt',{},'应避免'),h('dd',{},avoidToday))),
      jump('查看系统选股依据 →','opportunities','ranked',{class:'fy-brief-link'})),
    h('div',{class:'fy-brief-stats'},metric('决策入选',selected),metric('精选模拟持仓',positions),metric('行情基准日',asOfDay)));

  function tile(label,symbol,view,sub) {
    const title=h('strong'),detail=h('small');
    const node=jump([h('span',{class:'fy-brief-tile-label'},icon(symbol),label),title,detail],view,sub,{class:'fy-brief-tile'});
    return {node,set:(value,note)=>{title.textContent=value;detail.textContent=note;}};
  }
  const market = tile('市场行情','pulse','pulse','market-overview');
  const sector = tile('板块强弱','spark','pulse','sectors');
  const participation = tile('参与条件','lab','opportunities','ranked');
  const risk = tile('模拟持仓风险','assets','assets','risk');
  const signal = h('span'), eventText = h('span'), sectorText = h('span');
  const watch = (label,view,sub,text) => h('li',{},jump(label,view,sub),text);
  const stamp = h('small'), decisionTime = h('small'), scanBody=h('div');
  let scanShown=null;
  const scanInfo=h('details',{class:'fy-details'},h('summary',{},'选股覆盖范围与缺口'),scanBody);
  const overview = h('section',{class:'fy-brief-overview','aria-label':'盘面速览'},
    h('div',{class:'fy-brief-section-head'},h('h2',{},'盘面速览'),h('div',{class:'fy-brief-times'},stamp,decisionTime)),
    h('div',{class:'fy-brief-columns'},
      h('div',{class:'fy-brief-tiles'},market.node,sector.node,participation.node,risk.node),
      h('aside',{class:'fy-brief-watch'},h('h3',{},'接下来观察'),h('ol',{},
        watch('新信号是否进入精选池','opportunities','ranked',signal),
        watch('重大事件是否已有原文','inbox','all',eventText),
        watch('强弱板块能否同日比较','pulse','sectors',sectorText)))),scanInfo);
  const ledger = tile('模拟账本','assets','assets','ledger'), notice = tile('私密通知','bell','inbox','push');
  const confirmed = tile('确认成交持仓','assets','assets','holdings');
  const sources = tile('行情来源','pulse','lab','sources');
  const retryPrivate=button('重新读取账户摘要',()=>refreshPrivate(true));
  retryPrivate.hidden=true;
  const account = h('section',{class:'fy-brief-accounts','aria-label':'账户与数据'},
    h('h2',{},'账户与数据'),h('div',{},confirmed.node,ledger.node,notice.node,sources.node),retryPrivate);
  let session=null, pos=null, breadth=null, breadthBasis='', sectorLabel='', sectorNote='', sectorDay=null, board=null, failed='';
  let privateSummary=null, privateStatus='loading', inFlight=false, lastRead=-Infinity, marketParts=null;
  function refreshPrivate(force=false){
    if(typeof ctx.api!=='function'){privateStatus='failed';return;}
    if(globalThis.document?.visibilityState!=='visible'||ctx.role!=='edit'||ctx.signal?.aborted||inFlight||(!force&&performance.now()-lastRead<60000))return;
    inFlight=true;lastRead=performance.now();
    if(force){privateStatus='retrying';paintAccounts(true);}
    ctx.api('/api/decision-center/account-summary',{signal:ctx.signal}).then(reply=>{
      if(ctx.signal?.aborted||ctx.role!=='edit')return;
      if(reply?.ok!==true||reply.summary?.schemaVersion!==1||!Number.isSafeInteger(reply.summary.asOf)||reply.summary.asOf<=0||
        !['positions','pool','pre','notice'].every(k=>['observed','empty','unavailable'].includes(reply.summary[k]?.state)))throw Error();
      privateSummary=reply.summary;privateStatus='ready';
    }).catch(()=>{privateSummary=null;privateStatus='failed';}).finally(()=>{
      inFlight=false;
      if(!ctx.signal?.aborted&&ctx.role==='edit'){render();review.snapshot(privateSummary?.pickReview);}
    });
  }
  function paintAccounts(editor){
    const data=editor?privateSummary:null;
    retryPrivate.disabled=inFlight;
    retryPrivate.hidden=!editor||!(privateStatus==='failed'||privateStatus==='retrying'||
      ['positions','pool','pre','notice'].some(k=>data?.[k]?.state==='unavailable'));
    const unavailable=!editor?'仅编辑可见':['loading','retrying'].includes(privateStatus)?'正在读取':'原档案无法读取';
    const readTime=data?' · 读于 '+dateTime(data.asOf):'';
    const p=data?.positions,n=data?.notice;
    const pending=data?.archiveIssue==='WORKSPACE_HOME_TIMEOUT'?'确认成交档案读取超时':
      data?.archiveIssue==='WORKSPACE_BUSY'?'确认成交档案繁忙':unavailable;
    confirmed.set(p?.state==='observed'||p?.state==='empty'?p.open+' 个持仓期':pending,
      p?.lastFillAt?'最近确认成交 '+dateTime(p.lastFillAt):'逐笔确认成交'+readTime);
    const ledgerLine=(id,label)=>{
      const account=data?.[id];
      if(!account||account.state==='unavailable')return label+'待核验';
      const source=account.authoritative?'':'副本 · ';
      if(account.state==='empty')return label+' '+source+'现存 0 条'+(account.dropped?'（有更早流水）':'');
      const trade=account.last;
      return label+' '+source+(trade?(trade.side==='BUY'?'买入 ':'卖出 ')+trade.code+' '+(trade.at?dateTime(trade.at):account.lastDay):account.lastDay+' 日内顺序未知');
    };
    ledger.set(data?ledgerLine('pool','精选'):unavailable,data?ledgerLine('pre','预选'):'分账户模拟流水');
    const delivered=n?.state==='observed'||n?.state==='empty';
    const when=t=>t?dateTime(t):'未见记录';
    const channel = editor?channelStatusFor(ctx,'private'):null;
    notice.set(channel?channel.label:unavailable,
      (channel?channel.reason+' · ':'')+(delivered?'最近 '+n.window+' 条助理状态 · 网关受理 '+when(n.acceptedAt)+' · 未确认 '+when(n.unknownAt)+' · 失败 '+when(n.failedAt)+' · 设备送达与已读待核验':'私密投资助理状态回执 · '+unavailable+readTime));
  }
  function render() {
    const editor = ctx.role === 'edit', verified = Number.isSafeInteger(board?.calculatedAt);
    const selection=decisionSelectionSummary(board), count=selection.count;
    hero.dataset.hasPlans=String(count>0);
    sessionLabel.textContent=session?.label || '交易时段待核验';
    environment.textContent='市场环境 · '+(verified ? board.weather.label : '待核验');
    weather.dataset.weather=verified ? board.weather.status : 'unknown';
    headline.textContent=selection.title;
    const guide=decisionReadingGuide(board,failed);watchToday.textContent=guide.watch;avoidToday.textContent=guide.avoid;
    reason.textContent = failed || (verified ? board.weather.summary : board?.reasons?.[0]) || '正在核对后台决策依据。';
    if(verified&&session?.day&&session.day!==board.day){
      reason.textContent+=' · 决策 '+board.day+'，下方市场观测 '+session.day+'，分日展示。';
    }
    selected.textContent=selection.metric;
    positions.textContent = !editor ? '仅编辑可见' : pos===null ? '待核验' : pos===0 ? '空仓' : pos+' 只';
    asOfDay.textContent = session?.day || '待核验';
    stamp.textContent = [session?.historical?'收盘或历史观测':'行情观测',session?.day].filter(Boolean).join(' · ');
    decisionTime.textContent=verified ? '决策计算 · '+dateTime(board.calculatedAt)+'（北京时间）' : '决策时点待核验';
    market.set(breadth===null?'市场广度待核实':'上涨占比 '+format(breadth,1)+'%',breadthBasis ? breadthBasis+' · 有效 '+(marketParts?.breadthCount??'未知')+' / 范围 '+(marketParts?.breadthTotal??'未知')+' · '+session?.day : '等待同日、同口径的涨跌分布。');
    const sameSector=!!session?.day && sectorDay===session.day;
    sector.set(sameSector&&sectorLabel ? sectorLabel : '领涨与回落待核实', sameSector&&sectorNote ? sectorNote : '等待同日可比的板块观测。');
    const scan=board?.scan, receipt=scan?.receipt;
    if((receipt?.finishedAt??'missing')!==scanShown){
      scanShown=receipt?.finishedAt??'missing';scanBody.replaceChildren();
      const coverage=receipt?.coverage;
      scanBody.append(h('p',{},coverage?'源端去重 '+coverage.uniqueReceived+' · 正价格 '+coverage.positivePrices+
        ' · 重复身份 '+coverage.duplicates+' · 无效身份 '+coverage.invalidIdentifiers+(coverage.listing?' · 同日三所挂牌 '+coverage.listing.listed+' · 名册内收到 '+coverage.listing.matched+' · 缺行情 '+coverage.listing.missing.length+' · 名册外 '+coverage.listing.outside.length:' · 应覆盖的挂牌证券总数未知。'):'尚无原扫描覆盖回执。'));
      if(coverage)for(const facet of [['exchange','交易所'],['sector','板块'],['liquidity','成交额分组'],['suspension','停牌状态'],['listingDate','上市日期']]){
        const rows=coverage.groups.filter(row=>row.dimension===facet[0]);
        scanBody.append(h('details',{},h('summary',{},facet[1]),...rows.map(row=>h('p',{},row.name+' · 收到 '+row.received+
          ' · 有价 '+row.positivePrice+' · 预筛 '+row.prescreened+' · 已评分 '+row.scored))));
      }
    }
    const status={unconfirmed:'扫描完成情况未知',partial:'部分数据缺失',stale:'上次扫描已过期','source-unavailable':'行情源未取得样本',finished:'已完成预筛'};
    const scanLabel=status[scan?.status]||'扫描待核验';
    const counts=scan?'收到 '+(receipt?.observed??'未知')+' · 预筛 '+(receipt?.prescreened??'未知')+
      ' · 决策复核 '+scan.examined+' · 有效报价 '+scan.validQuotes+' · 排序前拦截 '+scan.blockedBeforeRanking:'缺少原始扫描回执';
    participation.set(count===null?selection.title:count?'入选 '+count+' 只':scanLabel,
      counts+(selection.count===0&&scan?.outcome==='screened-empty'?' · '+plainResearchMeaning('有效零入选'):'')+(board?.blockedCounts&&Object.keys(board.blockedCounts).length?' · '+Object.keys(board.blockedCounts)[0]:''));
    risk.node.disabled=!editor;
    risk.set(!editor?'仅编辑可见':pos===null?'持仓待核验':pos===0?'精选模拟账户空仓':'精选模拟持仓 '+pos+' 只',
      !editor?'账户持仓和风险按身份展示。':pos===0?'当前账户没有模拟持仓。':'查看逐项风险、触发原因及解除条件。');
    const first=board?.cards?.[0];
    const expiry=first?Math.min(first.quoteAt+15000,board.calculatedAt+15000):null;
    signal.textContent=count&&Number.isFinite(expiry)?'首只 '+first.code+' · 报价与计划最迟至 '+dateTime(expiry):
      board?.reasons?.[0]||'等待原策略与行情回执';
    const news=latestSourcedNews(ctx.state||{});
    eventText.textContent=news?news.title+' · '+news.source+' · 发布 '+dateTime(news.publishedAt)+
      (news.receivedAt?' · 接收 '+dateTime(news.receivedAt):' · 接收时间未知'):'未取得可核对原文的当前版本';
    if(news)eventText.append(' ',h('a',{href:news.url,target:'_blank',rel:'noopener noreferrer'},'查看原文'));
    sectorText.textContent='对照原始交易日、统计范围与成分。';
    confirmed.node.disabled=!editor; ledger.node.disabled=!editor; notice.node.disabled=!editor;
    paintAccounts(editor);
    const quote=marketParts?.indexAvailability?.find(q=>q.ready&&q.source&&q.day===session?.day);
    const age=quote?.originalAt?Date.now()-quote.originalAt:null;
    sources.set(quote?quote.name+' · '+quote.source:'同日来源待核验',quote?quote.conflict?'来源冲突':
      quote.originalAt?dateTime(quote.originalAt)+' · '+(age>=0&&age<=15000?'15 秒内观测':'历史报价'):quote.kind+' · '+quote.day+' · 原始报价时点未知':'缺少带来源和日期的指数观测');

  }
  watchChannelStatus(ctx,()=>paintAccounts(ctx.role==='edit'));
  return {hero,weather,overview,account,review:review.node,
    decisions(next,error='') {board=next;failed=error;render();},
    facts(next,holding,parts) {session=next;pos=holding;marketParts=parts;breadth=parts.breadth;breadthBasis=parts.breadthLabel;render();refreshPrivate();},
    sectors(day,rows) {
      sectorDay=day;
      let high=null,low=null,n=0;
      for(const item of rows) {
        if(!Number.isFinite(item.pct))continue;
        if(!high || item.pct>high.pct)high=item;
        if(!low || item.pct<low.pct)low=item;
        n++;
      }
      sectorLabel = n>1 ? high.name+' '+format(high.pct,2)+'%' : '';
      sectorNote = n>1 ? '同日样本 '+n+' 个 · 最低 '+low.name+' '+format(low.pct,2)+'%' : '';
      render();
    }
  };
}
