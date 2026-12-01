import {h, icon, format, dateTime} from './ui.js';

// Readouts consume the decision board and the same dated market, sector and
// account projections already painted in their workspaces. Rendering never requests data.
export function createDecisionBrief(ctx) {
  const go = (view, sub) => {
    if (!ctx.signal?.aborted) ctx.navigate(view, sub);
  };
  const jump = (label, view, sub, attrs = {}) => h('button', {
    type:'button', ...attrs, onClick:() => go(view, sub)
  }, label);
  const sessionLabel = h('span'), environment = h('b'), headline = h('h2'), reason = h('p');
  const weather = h('div', {class:'fy-decision-weather fy-brief-weather',role:'status'},
    h('i', {class:'fy-weather-light', 'aria-hidden':'true'}), environment, sessionLabel);
  const selected = h('strong'), positions = h('strong'), asOfDay = h('strong');
  const metric = (label,value) => h('div', {}, h('small', {}, label), value);
  const hero = h('section', {class:'fy-brief-hero','aria-label':'决策摘要'},
    h('div',{class:'fy-brief-copy'}, weather, headline, reason,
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
  const stamp = h('small'), decisionTime = h('small');
  const overview = h('section',{class:'fy-brief-overview','aria-label':'盘面速览'},
    h('div',{class:'fy-brief-section-head'},h('h2',{},'盘面速览'),h('div',{class:'fy-brief-times'},stamp,decisionTime)),
    h('div',{class:'fy-brief-columns'},
      h('div',{class:'fy-brief-tiles'},market.node,sector.node,participation.node,risk.node),
      h('aside',{class:'fy-brief-watch'},h('h3',{},'接下来观察'),h('ol',{},
        watch('新信号是否进入精选池','opportunities','ranked',signal),
        watch('重大事件是否已有原文','inbox','all',eventText),
        watch('强弱板块能否同日比较','pulse','sectors',sectorText)))));
  const ledger = tile('模拟账本','assets','assets','ledger'), notice = tile('私密通知','bell','inbox','push');
  const confirmed = tile('确认成交持仓','assets','assets','holdings');
  const sources = tile('行情来源','pulse','lab','sources');
  const account = h('section',{class:'fy-brief-accounts','aria-label':'账户与数据'},
    h('h2',{},'账户与数据'),h('div',{},confirmed.node,ledger.node,notice.node,sources.node));
  let session=null, pos=null, breadth=null, breadthBasis='', sectorLabel='', sectorNote='', sectorDay=null, board=null, failed='';
  function render() {
    const editor = ctx.role === 'edit', verified = Number.isSafeInteger(board?.calculatedAt);
    const count = verified ? board.cards.length : null;
    hero.dataset.hasPlans=String(count>0);
    sessionLabel.textContent=session?.label || '交易时段待核验';
    environment.textContent='市场环境 · '+(verified ? board.weather.label : '待核验');
    weather.dataset.weather=verified ? board.weather.status : 'unknown';
    headline.textContent = !verified ? '等待决策数据' : count>0 ? '关注当期入选的 '+count+' 只股票' :
      '暂无入选，等待信号';
    reason.textContent = failed || (verified ? board.weather.summary : board?.reasons?.[0]) || '正在核对后台决策依据。';
    selected.textContent = count===null ? '待核验' : count+' / 3 只';
    positions.textContent = !editor ? '仅编辑可见' : pos===null ? '待核验' : pos===0 ? '空仓' : pos+' 只';
    asOfDay.textContent = session?.day || '待核验';
    stamp.textContent = [session?.historical?'收盘或历史观测':'行情观测',session?.day].filter(Boolean).join(' · ');
    decisionTime.textContent=verified ? '决策计算 · '+dateTime(board.calculatedAt)+'（北京时间）' : '决策时点待核验';
    market.set(breadth===null?'市场广度待核实':'上涨占比 '+format(breadth,1)+'%',breadthBasis || '等待同日、同口径的涨跌分布。');
    const sameSector=!!session?.day && sectorDay===session.day;
    sector.set(sameSector&&sectorLabel ? sectorLabel : '领涨与回落待核实', sameSector&&sectorNote ? sectorNote : '等待同日可比的板块观测。');
    participation.set(count===null?'参与条件待核验':count?'查看入选依据':'暂无可参与标的',count ? '核对有效买区、最新报价与独立风控。' : '缺少有效信号或报价时保留观望。');
    risk.node.disabled=!editor;
    risk.set(!editor?'仅编辑可见':pos===null?'持仓待核验':pos===0?'精选模拟账户空仓':'精选模拟持仓 '+pos+' 只',
      !editor?'账户持仓和风险按身份展示。':pos===0?'当前账户没有模拟持仓。':'查看逐项风险、触发原因及解除条件。');
    signal.textContent=count ? '查看当期入选股票与价格有效期。':'核对入选理由、报价时点和追高限制。';
    eventText.textContent='查看新闻与公告的来源、时点和影响范围。';
    sectorText.textContent='对照原始交易日、统计范围与成分。';
    confirmed.node.disabled=!editor; ledger.node.disabled=!editor; notice.node.disabled=!editor;
    confirmed.set(editor?'查看已确认持仓':'仅编辑可见','按逐笔确认成交查看持仓和跟踪记录。');
    ledger.set(!editor?'仅编辑可见':'查看分账户流水','精选与预选分别核对');
    const channel=ctx.state?.feishuSecReady;
    notice.set(!editor?'仅编辑可见':channel===true?'私密通道已配置':channel===false?'通道未配置':'配置待核验','发送与设备回执分项核验');
    sources.set('行情来源与质量','主备、时点与缓存状态');
  }
  return {hero,overview,account,
    decisions(next,error='') {board=next;failed=error;render();},
    facts(next,holding,wide,basis) {session=next;pos=holding;breadth=wide;breadthBasis=basis;render();},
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
