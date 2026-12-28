// Bind the unverified import to its own ledger. Empty trading days are valid,
// missing daily valuations and missing security status are not.
const finite=Number.isFinite;
const shares=n=>Number.isSafeInteger(n)&&n>0;
const basis=row=>[row.priceBasis,row.adjust,row.adjustment,row.priceAdjustment?.mode].filter(x=>x!=null);
const raw=value=>value==='unadjusted';
const fail=reason=>{throw Error('研究账本回执'+reason+'，请重新核对。');};

function checkSource(data,expected){
  const r=data?.result,source=r?.dataProvenance,h=source?.historicalEvidence;
  if(data?.ok!==true||data.verifiedLive!==false||data.provenance!==expected||
     r?.executionModel!=='position-ledger'||r.researchOnly!==true||r.canTrade!==false||
     source?.source!=='imported'||source.mode!=='strategy-scanner'||source.syntheticOrImported!==true||
     source.verifiedExternal!==false||h?.dates!=='aligned-dated'||h.strictHistoricalStatus!==true||
     h.securityStatus!=='bar-declared-unverified'||h.priceBasis!=='declared-unadjusted')
    fail('来源、逐日证券状态或未复权口径不符');

}

export function checkLedgerReceipt(data,payload){
  checkSource(data,'user-uploaded-unverified');
  const stocks=payload?.stocks,inputs=data.cacheEvidence;
  if(!Array.isArray(stocks)||!stocks.length||!Array.isArray(inputs)||inputs.length!==stocks.length||
     stocks.some(s=>!Array.isArray(s?.bars)||!s.bars.length))fail('缺少原始行情范围');
  const symbols=new Map(),start=payload.start??27;
  const end=Math.min(payload.end??Infinity,...stocks.map(s=>s.bars.length-1));
  if(!Number.isInteger(start)||start<27||!Number.isInteger(end)||end<=start)fail('日期区间无效');
  for(const stock of stocks){
    const code=stock.symbol||stock.code,bars=stock.bars,item=inputs.find(x=>x?.symbol===code);
    if(typeof code!=='string'||!/^\d{6}$/.test(code)||symbols.has(code)||!item||
       !['imported','simulated'].includes(item.provider)||item.provider!==stock.feed?.source||
       !finite(item.observedAt)||item.observedAt!==stock.feed.timestamp||item.bars!==bars.length||
       item.from!==bars[0]?.date||item.to!==bars.at(-1)?.date||!raw(item.priceBasis))
      fail('股票、采集时间或价格范围不符');
    const inherited=[...basis(payload),...basis(stock)];
    if(!inherited.every(raw)||bars.some((bar,i)=>{
      if(!bar)return true;
      const own=basis(bar);
      return !own.every(raw)||(!own.length&&!inherited.length)||(
        !/^\d{4}-\d{2}-\d{2}$/.test(bar.date)||bar.date!==stocks[0].bars[i].date||
        i>0&&bar.date<=bars[i-1].date||['isST','suspended','tradable'].some(key=>typeof bar[key]!=='boolean'));
    }))fail('与逐日状态、日期或价格声明不符');
    symbols.set(code,bars[end].close);
  }

  return reconcile(data,symbols,start,end,payload.initialCash??100000);
}

export function checkCachedLedgerReceipt(data,path,scope){
  if(!['disk-ledger','cache-ledger'].includes(path))fail('路径无效');
  checkSource(data,path==='disk-ledger'?'persisted-unverified-cache':'server-memory-cache-unverified');
  const evidence=data.cacheEvidence,codes=scope.codes??[],common=scope.commonWindow===true;
  if(!Array.isArray(data.skipped)||data.skipped.length||!Array.isArray(evidence)||!evidence.length||
     evidence.length>100||data.accepted!==evidence.length||data.selected!==evidence.length||
     (codes.length&&codes.length!==evidence.length)||(data.window!=null)!==common)fail('范围不符');
  const symbols=new Map(),first=evidence[0];
  for(const x of evidence){
    if(typeof x?.symbol!=='string'||!/^\d{6}$/.test(x.symbol)||symbols.has(x.symbol)||
       codes.length&&!codes.includes(x.symbol)||!Number.isSafeInteger(x.observedAt)||x.observedAt<=0||
       !x.provider||!Number.isSafeInteger(x.bars)||x.bars<29||!raw(x.priceBasis)||
       !finite(x.lastClose)||x.lastClose<=0||!/^\d{4}-\d{2}-\d{2}$/.test(x.from)||
       !/^\d{4}-\d{2}-\d{2}$/.test(x.to)||x.from>=x.to||
       x.from!==first.from||x.to!==first.to||x.bars!==first.bars||
       common&&(x.from!==data.window.from||x.to!==data.window.to||x.bars!==data.window.sessions))
      fail('历史区间、证券或原始价格不符');
    symbols.set(x.symbol,x.lastClose);
  }
  // Both cache workers run the full aligned range with the engine defaults.
  return reconcile(data,symbols,27,first.bars-1,100000);
}

function reconcile(data,symbols,start,end,initialCash){
  const r=data.result,{equity,orders,trades,openPositions,metrics:m}=r;
  if(![equity,orders,trades,openPositions].every(Array.isArray)||equity.length!==end-start+1||
     !finite(m?.initialCash)||m.initialCash<=0||m.initialCash!==initialCash)
    fail('账期、资金或明细缺失');
  const inRange=day=>Number.isInteger(day)&&day>=start&&day<=end;
  let peak=m.initialCash,drawdown=0;
  for(const [i,e] of equity.entries()){
    if(e?.day!==start+i||![e.cash,e.marketValue,e.value].every(finite)||
       Math.abs(e.value-e.cash-e.marketValue)>0.010001||
       !Number.isInteger(e.openPositions)||e.openPositions<0||e.openPositions>symbols.size||
       !Array.isArray(e.unpriced)||e.unpriced.length)fail('逐日净值不连续或无法对账');
    peak=Math.max(peak,e.value);
    drawdown=Math.max(drawdown,1-e.value/peak);
  }
  const changed=new Set();
  for(const order of orders){
    if(!inRange(order?.day)||!['filled','blocked','risk-paused','corporate-action','corporate-settlement'].includes(order.status)||
       !(order.status==='risk-paused'&&order.symbol===undefined)&&!symbols.has(order.symbol)||
       order.status==='filled'&&(!['buy','sell'].includes(order.side)||!shares(order.shares)||!finite(order.price)||order.price<=0))
      fail('订单范围或成交记录不符');
    if(['filled','corporate-action','corporate-settlement'].includes(order.status))changed.add(order.day);
  }
  // Marked prices may move on a day without fills. Cash and holdings may not.
  for(const [i,e] of equity.entries()){
    const prior=equity[i-1];
    if((e.openPositions===0&&e.marketValue!==0)||(!changed.has(e.day)&&
       (e.cash!==(prior?.cash??+m.initialCash.toFixed(2))||e.openPositions!==(prior?.openPositions??0))))
      fail('资金或持仓变动缺少对应记录');
  }
  for(const t of trades){
    if(!symbols.has(t?.symbol)||!inRange(t.sellDay)||!changed.has(t.sellDay)||!finite(t.netPnl)||
       t.execution!=='provider-settlement'&&(!inRange(t.buyDay)||t.buyDay>=t.sellDay||
         t.holdingDays!==t.sellDay-t.buyDay||!shares(t.shares)))fail('平仓明细不符');
  }
  const last=equity.at(-1),held=new Set();
  let marked=0;
  for(const p of openPositions){
    if(!symbols.has(p?.symbol)||held.has(p.symbol)||!shares(p.shares)||!inRange(p.buyDay))fail('期末持仓不符');
    held.add(p.symbol);
    marked+=p.shares*symbols.get(p.symbol);
  }
  if(last.openPositions!==held.size||last.marketValue!==+marked.toFixed(2)||r.cash!==last.cash||
     m.finalEquity!==last.value||m.closedTrades!==trades.length||
     m.returnPct!==+((last.value/m.initialCash-1)*100).toFixed(4)||m.maxDrawdownPct!==+(drawdown*100).toFixed(4)||
     m.winRatePct!==(trades.length?+(100*trades.filter(t=>t.netPnl>0).length/trades.length).toFixed(2):null))
    fail('期末净值、收益、回撤或胜率与明细不符');
  return data;
}
