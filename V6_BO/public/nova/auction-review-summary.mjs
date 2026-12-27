function arMedian(arr) {
  const v = (arr || []).filter(x => Number.isFinite(x)).map(Number).sort((a, b) => a - b);
  const n = v.length; if (!n) return null;
  const m = n >> 1; return n % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
// 小数收益率 → 百分比串（null/非法 → '—'，⛔ 不显示 0.00% 冒充有数据）
function arPctFmt(x) {
  if (!Number.isFinite(x)) return '—';
  const v = Number(x);
  return (v > 0 ? '+' : '') + (v * 100).toFixed(2) + '%';
}
// 条目徽章 / 详情弹窗共用的一对（⛔ 同一概念只许这一份实现，两边都调它）；
// 「高」= 日内口径（次日盘中高点），「收」= 持股口径（次日收盘）。
function arOutcomeBadges(o) {
  if (!o || o.pending) return '<span class="muted">次日待生成</span>';
  const hi = o.nd_limit ? '<span class="tag" style="background:#ffe3e3;color:#c92a2a">高·触板</span>'
    : o.nd_p3 ? '<span class="tag" style="background:#fff3bf;color:#92400e">高·+3%</span>'
    : o.nd_p3 !== false ? '<span class="muted">高·?</span>'
    : '<span class="tag" style="background:#f1f3f5;color:#868e96">高·&lt;3%</span>';
  const cp = (!Number.isFinite(o.closePct)) ? null : Number(o.closePct);
  const cl = cp == null ? '<span class="muted">收·?</span>'
    : cp >= 0.03 ? '<span class="tag" style="background:#ffe3e3;color:#c92a2a">收·+3%</span>'
    : cp === 0 ? '<span class="muted">收·平</span>'
    : cp > 0 ? '<span class="tag" style="background:#fff0f0;color:#c92a2a">收·涨</span>'
    : '<span class="tag" style="background:#e6fcf5;color:#087f5b">收·跌</span>';
  return hi + cl;
}
// 双口径聚合头（items = /api/auction-log 的 r.items，每项带 outcome）。
// 纯函数、不碰 DOM —— 守门 _test_auction_review.js 直接 eval 真跑（⛔ 别引入 esc/sign/cls 等
// 文件内其他符号，沙箱没有它们，一引就整段 ReferenceError）。
function arAggregate(items) {
  const rows = Array.isArray(items) ? items : [];
  const primary=rows.filter(x=>x?.outcome&&x.tier!=='sub');
  const list=primary.filter(x=>x.reviewScope==='opening');
  const indicative=primary.filter(x=>x.reviewScope==='indicative').length;
  const unknown=primary.length-indicative-list.length;
  const secondary = rows.filter(x=>x?.tier==='sub').length;
  const rs = list.filter(x => !x.outcome.pending).filter(({outcome:o})=>
    o.pending===false && typeof o.nd_limit==='boolean' && typeof o.nd_p3==='boolean' &&
    Number.isFinite(o.closePct) && Number.isFinite(o.highPct) && o.highPct>=o.closePct);   // 只统计已出次日结果的
  const n = rs.length;
  const ds = list.map(x => typeof x.date==='string'?x.date:'').filter(d => /^\d{8}$/.test(d)).sort();
  const md = d => (d && d.length === 8) ? d.slice(4, 6) + '-' + d.slice(6, 8) : (d || '-');
  const win = ds.length ? md(ds[0]) + ' ~ ' + md(ds[ds.length - 1]) : '-';
  let h = '<div style="border:1px solid var(--line,#e5e8ec);border-radius:10px;padding:10px 12px;margin-bottom:10px;background:var(--surface2,var(--card,#fff))">';
  h += '<div style="display:flex;flex-wrap:wrap;align-items:baseline;gap:8px"><b>🎯 聚合口径</b><span style="font-size:12px;color:#c92a2a">日内型信号 · 冲高兑现，非次日持股依据</span></div>';
  h += '<div class="muted" style="font-size:11.5px;margin:3px 0 8px">窗口 ' + win + ' 共 ' + list.length + ' 条留档，其中 ' + n + ' 条已出次日结果（T+1 收盘后可见；未出结果的不计入、不按 0 命中算）' + (n > 0 && n < 10 ? ' · ⚠ 样本 &lt;10，比率噪声大' : '') + '</div>';
  if(indicative||unknown)h+='<p>撮合前指示价 '+indicative+' 条，时点待核 '+unknown+' 条，均不计入开盘样本。</p>';
  if(secondary)h+='<p>次强档另列 '+secondary+' 条，不进入强势池分母。</p>';
  if(!rows.length)h+='<p>未取得竞价留档，不能判断当天是否有命中。</p>';
  // ⛔ dz+ 轮（决策表 D9）：必须写明样本来源 —— 这些票是「每日 09:25 竞价强势池」，
  //    不是全市场。不写这一句，读者会把「强势池命中率」当成「全市场竞价命中率」放大解读。
  h += '<div class="muted" style="font-size:11.5px;margin:-4px 0 8px">样本来源为 09:25 撮合后、连续交易前记录的竞价强势池，<b>不是全市场基线</b> —— 比率只在这批票内部可比。</div>';
  // ⛔ dz+ 轮（决策表 D3）：prob 档小表改成「prob 档 vs 当日封板率」。
  //    原因：prob 预测的是**信号日当天封板**（§8bis），而次日结果 T+1 才有 ——
  //    原来把「次日最高≥3% / 收盘中位」摆在 prob 档旁边，两个不同语义并排，
  //    读者必然理解成「prob 准不准」，等于用错口径检验模型。
  //    ⛔ 当日口径**不依赖次日结果**：只要信号日 K 线在（收盘+前收）就能判，
  //       所以这张表用 list 而不是 rs —— 否则 T+1 收盘前整张表消失，白等一天。
  //    ⛔ sameDayLimit=null 是「判不出」（缺前收/缺信号日K线），单列计数、不进分母。
  const sd = list.filter(x => typeof x.outcome.sameDayLimit==='boolean');
  const sdUnknown = list.length - sd.length;
  const probTable = () => {
    const BK = [[0, 40, '&lt;40'], [40, 50, '40-49'], [50, 60, '50-59'], [60, 70, '60-69'], [70, 80, '70-79'], [80, Infinity, '80+']];
    let rows = '';
    for (const b of BK) {
      const g = sd.filter(x => { const p = Number(x.prob); return Number.isFinite(x.prob) && p>=0 && p<=100 && p >= b[0] && p < b[1]; });
      if (!g.length) { rows += '<tr><td>' + b[2] + '</td><td class="muted">0</td><td class="muted">—</td><td class="muted">—</td></tr>'; continue; }
      const hit = g.filter(x => x.outcome.sameDayLimit === true).length;
      rows += '<tr><td>' + b[2] + '</td><td>' + g.length + '</td><td>' + hit + '</td><td><b>' + (hit / g.length * 100).toFixed(0) + '%</b></td></tr>';
    }
    const noProb = sd.filter(x => !Number.isFinite(x.prob) || x.prob<0 || x.prob>100).length;
    let t = '<div class="muted" style="font-size:11px;margin:9px 0 3px">prob 档位 vs 当日封板（<b>同口径</b>：prob 就是「当日封板」的预测值，所以这里拿它检验 prob；当日封板＝收盘价达涨停价，严口径）'
      + (noProb ? ' · ' + noProb + ' 条 prob 未记录不计入' : '')
      + (sdUnknown ? ' · ' + sdUnknown + ' 条判不出当日封板（缺前收或信号日K线）不计入' : '') + '</div>';
    t += '<table style="width:100%;max-width:440px;border-collapse:collapse;font-size:12px"><tr class="muted"><td>prob 档位</td><td>n</td><td>当日封板</td><td>封板率</td></tr>' + rows + '</table>';
    return t;
  };
  if (!n) {
    h += '<div class="muted" style="font-size:12px">暂无已出次日结果的样本——两个「次日」口径要等 T+1 收盘后才有；下面这张表看的是<b>当日封板</b>，不受影响。</div>' + probTable() + '</div>';
    return h;
  }
  const cnt = f => rs.filter(f).length;
  const hiP3 = cnt(x => x.outcome.nd_p3), hiLim = cnt(x => x.outcome.nd_limit);
  const clP3 = cnt(x => { const c = Number(x.outcome.closePct); return isFinite(c) && c >= 0.03; });
  const clDn = cnt(x => { const c = Number(x.outcome.closePct); return isFinite(c) && c < 0; });
  const med = arMedian(rs.map(x => x.outcome.closePct));
  const p1 = k => (k / n * 100).toFixed(1) + '%';
  const cmed = med == null ? '' : (med > 0 ? 'up' : med < 0 ? 'down' : '');
  h += '<div style="display:flex;flex-wrap:wrap;gap:8px">';
  h += '<div style="flex:1;min-width:230px;padding:8px 10px;border:1px solid var(--line,#e5e8ec);border-radius:8px">'
    + '<div class="muted" style="font-size:11px">日内口径 · 看次日盘中高点（冲高兑现）</div>'
    + '<div style="margin-top:5px;font-size:13px">最高≥+3% <b style="color:#c92a2a">' + p1(hiP3) + '</b> <span class="muted">(' + hiP3 + '/' + n + ')</span></div>'
    + '<div style="margin-top:3px;font-size:13px">最高触板 <b>' + p1(hiLim) + '</b> <span class="muted">(' + hiLim + '/' + n + ')</span></div></div>';
  h += '<div style="flex:1;min-width:230px;padding:8px 10px;border:1px solid var(--line,#e5e8ec);border-radius:8px">'
    + '<div class="muted" style="font-size:11px">持股口径 · 看次日收盘（过夜说话）</div>'
    + '<div style="margin-top:5px;font-size:13px">收盘≥+3% <b>' + p1(clP3) + '</b> <span class="muted">(' + clP3 + '/' + n + ')</span> · 收跌 <b style="color:#0ca678">' + p1(clDn) + '</b> <span class="muted">(' + clDn + '/' + n + ')</span></div>'
    + '<div style="margin-top:3px;font-size:13px">收盘中位收益 <b class="' + cmed + '">' + arPctFmt(med) + '</b></div></div>';
  h += '</div>';
  h += probTable();
  h += '</div>';
  return h;
}

export {arAggregate,arOutcomeBadges};

// The first retained observation can belong to the missed-seal study,
// even if the security was ineligible for the strong pool at that moment.
const secondaryLabel='次强档 · 仅供研究';

export function arMinutes(h,{signal,reviewScope,minuteArchive:a},dateTime){
  const box=h('section',{'data-auction-minutes':a?.status||'missing'},h('h3',{},'竞价留档分时'));
  const secondary=signal?.tier==='sub';
  if(secondary)box.append(h('p',{},secondaryLabel+'，不计入竞价强势池。'));
  if(['indicative','opening'].includes(reviewScope)){
    const e=signal.auctionSignalEvidence;
    box.append(h('p',{},'接收 '+dateTime(e.receivedAt)+' · 观察 '+dateTime(e.observedAt)+' · 未独立核价'));
    for(const [label,list] of [[secondary?'留档说明':'入选依据',signal.why],['风险提示',signal.risk]]){
      const items=Array.isArray(list)?list.filter(x=>typeof x==='string'&&x.trim()):[];
      if(items.length)box.append(h('p',{},label+' · '+items.join('，')));
    }
  }
  if(a?.status!=='archived'){
    box.append(h('p',{},a?.status==='invalid'?'分时时序、归属或价格待核对':'未留存该股竞价分时'));
    return box;
  }
  const rows=a.minutes;
  box.append(h('p',{},rows.length+' 个分钟点'+(a.preClose==null?'':' · 昨收 '+a.preClose+' 元')+
    (a.gaps?' · 中间缺 '+a.gaps+' 分钟':'')+' · 仅供历史复盘，分时未单独记录来源和接收时间'));
  const svg=(tag,attrs,text)=>{
    const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
    if(text!=null)node.textContent=text;
    return node;
  };
  const chart=svg('svg',{viewBox:'0 0 340 126',width:'100%',role:'img','aria-label':'竞价分钟价格及高低范围（元）'});
  const lo=Math.min(...rows.map(b=>b.low)),hi=Math.max(...rows.map(b=>b.high));
  const y=p=>hi===lo?53:94-82*(p-lo)/(hi-lo);
  const x=b=>55+26*(Number(b.t.slice(3))-15);
  const label=(x,y,text)=>svg('text',{x,y,fill:'currentColor','font-size':11},text);
  for(const p of new Set([lo,hi]))chart.append(label(1,y(p)+4,p));
  for(let i=0;i<rows.length;i++){
    const b=rows[i],prev=rows[i-1];
    if(prev&&x(b)-x(prev)===26)chart.append(svg('line',{x1:x(prev),y1:y(prev.price),x2:x(b),y2:y(b.price),stroke:'currentColor'}));
    chart.append(svg('line',{x1:x(b),x2:x(b),y1:y(b.low),y2:y(b.high),stroke:'currentColor','stroke-width':2}));
    const dot=svg('circle',{cx:x(b),cy:y(b.price),r:3,fill:'currentColor'});
    dot.append(svg('title',{},b.t+' · '+b.price+' 元 · '+b.low+' 至 '+b.high));
    chart.append(dot);
  }
  for(const t of ['09:15','09:20','09:25'])chart.append(label(x({t})-15,118,t));
  const tr=(tag,values)=>h('tr',{},values.map(v=>h(tag,{},v)));
  box.append(chart,h('details',{},h('summary',{},'逐分钟核对（元）'),h('table',{},
    h('thead',{},tr('th',['时间','价格','最高','最低'])),
    h('tbody',{},rows.map(b=>tr('td',[b.t,b.price,b.high,b.low]))))));
  return box;
}

export function arFollowup(h,row,f,dateTime,detail=false){
  // In list mode this is the common per-stock readout. Detail already
  // identifies the tier in arMinutes, including for an unknown phase.
  if(!detail&&row?.tier==='sub')
    return h('div',{},h('p',{},secondaryLabel),followupObservation(h,row,f,dateTime,detail));
  return followupObservation(h,row,f,dateTime,detail);
}

function followupObservation(h,row,f,dateTime,detail){
  if(!f)return null;
  const caption={'opening-required':'缺可核对的开盘价或09:25成交留档','print-unreadable':'逐笔留档不可读','print-conflict':'逐笔成交待核对','duplicate':'同批证券重复','before-record':'报价未晚于竞价留档',
   'basis-conflict':'开盘价或昨收口径冲突','same-day-required':'缺少同日行情批次'};
  if(f.status!=='historical-observation')return h('p',{},'开盘后观察待核 · '+(caption[f.reason]||'缺同源同口径连续竞价报价'));
  const e=row?.auctionSignalEvidence,print=f.matchedPrint;
  const openAt=Date.parse(f.day+'T09:30:00+08:00');
  const gap=(f.open/f.preClose-1)*100,change=(f.price/f.open-1)*100;
  const session=stamp=>stamp>=openAt&&stamp<openAt+7200000?1:
    stamp>=openAt+12600000&&stamp<openAt+19620000?2:0;
  const opening=print?[1,2].includes(e?.phase)&&f.source==='tencent'&&print.source==='腾讯逐笔成交与当日分时'&&
    f.open===print.price&&print.quoteAt===Date.parse(f.day+'T09:25:00+08:00')&&
    Number.isSafeInteger(print.knownAt)&&print.knownAt>=print.quoteAt&&print.knownAt<openAt+52200000&&
    Number.isSafeInteger(print.lots)&&print.lots>0&&Number.isSafeInteger(print.amountYuan)&&print.amountYuan>0&&
    (/^68[89]\d{3}$/.test(f.code)
      ?Number.isSafeInteger(print.volumeShares)&&print.volumeShares>0&&Math.round(print.volumeShares/100)===print.lots&&
        Math.abs(print.volumeShares*f.open-print.amountYuan)<=1
      :print.volumeShares===undefined)&&
    Math.abs(print.amountYuan-print.lots*100*f.open)<=100*f.open&&Math.round(gap*100)/100===print.openPct:
    e?.phase===3&&f.open===e.price&&f.source===e.source;
  if(!row||!/^\d{6}$/.test(row.code)||typeof row.date!=='string'||typeof f.day!=='string'||
     f.code!==row.code||f.day.replaceAll('-','')!==row.date.replaceAll('-','')||
     !Number.isFinite(openAt)||!session(f.quoteAt)||session(f.quoteAt)!==session(f.publishedAt)||
     row.ticks?.preClose!=null&&row.ticks.preClose!==f.preClose||
     +gap.toFixed(6)!==f.openingGapPct||+change.toFixed(6)!==f.fromOpenPct||
     (f.price<f.open?'below':f.price>f.open?'above':'flat')!==f.direction||
     !opening||f.availableAt!==Math.max(f.publishedAt,print?.knownAt??0)||f.availableAt>Date.now()||f.priceBasis!=='unadjusted'||
     ![f.price,f.open,f.preClose].every(x=>Number.isFinite(x)&&x>0)||
     ![f.openingGapPct,f.fromOpenPct].every(Number.isFinite)||
     ![e.recordedAt,f.quoteAt,f.receivedAt,f.publishedAt].every(Number.isSafeInteger)||
     !(e.recordedAt<f.quoteAt&&f.quoteAt<=f.receivedAt&&f.receivedAt<=f.publishedAt&&f.publishedAt<=Date.now())||
     !/^[a-f0-9]{64}$/.test(f.snapshotVersion)||f.canNotify!==false||f.canTrade!==false||f.researchOnly!==true)
    return h('p',{},'开盘后观察与竞价留档不符');
  // Wall time from 09:30 is descriptive, never an execution or hit window.
  const seconds=Math.floor((f.quoteAt-openAt)/1000);
  const elapsed=Math.floor(seconds/60)+'分'+seconds%60+'秒';
  const observation=f.open>f.preClose&&f.price<f.open?
    f.price<f.preClose?'高开后低于昨收':f.price===f.preClose?'高开后回到昨收':'高开后回落，仍高于昨收':
    f.price<f.open?'低于开盘价':f.price>f.open?'高于开盘价':'与开盘价持平';
  return h('div',{'data-auction-followup':f.code},
    print&&h('p',{},'09:25 成交 '+print.price+' 元 · 逐笔取得 '+dateTime(print.knownAt)),
    print&&detail&&h('p',{},print.source+' · '+(print.volumeShares===undefined?print.lots+' 手':
      print.volumeShares+' 股（'+print.volumeShares/100+' 手，逐笔显示 '+print.lots+' 手）')+' · '+print.amountYuan+' 元 · 合并可知 '+dateTime(f.availableAt)),
    h('p',{},'历史观察 · '+dateTime(f.quoteAt)+' · '+f.price+' 元 · 较开盘 '+f.fromOpenPct.toFixed(2)+'%'),
    detail&&h('p',{},'距09:30已过'+elapsed+' · '+observation+' · 较昨收 '+((f.price/f.preClose-1)*100).toFixed(2)+'%'),
    detail&&h('p',{},'昨收 '+f.preClose+' 元 · 开盘 '+f.open+' 元 · 开盘涨跌幅 '+f.openingGapPct.toFixed(2)+'%'),
    detail&&h('p',{},f.source+' 不复权 · 接收 '+dateTime(f.receivedAt)+' · 快照 '+dateTime(f.publishedAt)+' · '+f.snapshotVersion.slice(0,12)),
    detail&&h('p',{},'仅比较单个观察点与开盘价，未判定信号失效或实际收益。'));
}

// The server measures the next close against the signal-day close. Auction
// indications are separate observations and must never serve as that base.
function compactDay(value){
 if(typeof value!=='string'||!/^(?:\d{8}|\d{4}-\d{2}-\d{2})$/.test(value))return null;
 const key=value.replaceAll('-',''),iso=key.slice(0,4)+'-'+key.slice(4,6)+'-'+key.slice(6);
 const ms=Date.parse(iso);
 return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===iso?key:null;
}
export function auctionCardRow(signal,scope=signal?.reviewScope,o=signal?.outcome){
 const code=signal?.code,date=compactDay(signal?.date);
 if(!date||typeof code!=='string'||!/^\d{6}$/.test(code))return null;
 const e=signal.auctionSignalEvidence;
 const known=['indicative','opening'].includes(scope)&&e?.status==='observed-unverified'&&
   (e.code==null||e.code===code)&&Number.isFinite(e.price)&&e.price>0;
 const next=compactDay(o?.date);
 const mature=known&&o?.pending===false&&next&&next>date&&
  Number.isFinite(o.sigClose)&&o.sigClose>0&&Number.isFinite(o.close)&&o.close>0&&
  Number.isFinite(o.closePct)&&Math.abs(o.close/o.sigClose-1-o.closePct)<1e-9&&
  (o.signalDay==null||compactDay(o.signalDay.date)===date&&o.signalDay.close===o.sigClose);
 return {code,date,name:signal.name||code,secondary:signal.tier==='sub',aucPrice:known?e.price:null,
  aucPct:known&&Number.isFinite(signal.auctionPct)?signal.auctionPct:null,
  close:mature?o.close:null,nextPct:mature?o.closePct*100:null,nextDay:mature?next:null,raw:signal};
}
