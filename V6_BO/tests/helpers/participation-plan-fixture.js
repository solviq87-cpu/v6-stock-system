'use strict';
const stamp=s=>Date.parse(s+'+08:00');
function fixture(mode='pullback'){
  const now=stamp('2026-11-02T10:00:00');
  const rows=Array.from({length:30},(_,i)=>({date:'2026-10-'+String(i+1).padStart(2,'0'),
    open:9.9,close:9.9,low:9.8,high:10,volume:2e6,amount:2e7,complete:true}));
  rows[5].high=11.1;rows[11].high=11.7;rows[17].high=12.2;
  const tail=mode==='pullback'?
    [[10.2,10.4,10.1],[10.3,10.5,10.25],[10.3,10.6,10.2],[10.4,10.7,10.3],[10.45,10.8,10.35]]:
    [[10.6,10.8,10.5],[10.6,10.75,10.5],[10.72,10.76,10.68],[10.72,10.77,10.65],[10.73,10.78,10.68],[10.74,10.79,10.7],[10.75,10.8,10.71]];
  tail.forEach(([close,high,low],i)=>Object.assign(rows[30-tail.length+i],{open:close,close,high,low}));
  const signal={signalId:'signal-structure-1',signalVersion:1,code:'600000',name:'隔离研究样本',strategyId:'structure',
    strategyName:'结构与波动研究',strategyVersion:'v1',dataAt:now-1000,expiresAt:now+2*86400000,horizon:{tradingDays:3},stage:'candidate',
    evidence:[{source:'eastmoney',dataAt:now-2000,availableAt:now-1000}],counterEvidence:['历史样本不足以认证策略有效'],risks:['跳空和流动性风险'],
    confirmation:{mode,conditions:[{id:'market-confirmed',field:'marketAcceptable',operator:'eq',value:true,description:'独立市场状态仍允许观察'}]},
    invalidation:['支撑或原信号失效']};
  const quote={code:'600000',price:mode==='pullback'?10.22:10.83,quoteAt:now,receivedAt:now,quoteSource:'eastmoney',canNotify:true,canTrade:true};
  const history={source:'eastmoney',priceBasis:'raw',availableAt:stamp('2026-10-30T16:00:00'),rows};
  const market={regime:'neutral',source:'fayo-market',dataAt:now-2000,availableAt:now-1000};
  const settings={costAssumptions:{source:'隔离费率研究假设',knownAt:stamp('2026-10-01T00:00:00'),referenceQuantity:1000,slippageBps:5,
    feePolicy:{version:'research-v1',knownAt:'2026-10-01T00:00:00+08:00',feeBps:3,minFee:5,sellTaxBps:5,transferBps:.1}}};
  const confirmations={signalId:signal.signalId,signalVersion:1,source:'fayo-structured-observation',dataAt:now,availableAt:now,
    values:{supportHeld:true,reboundConfirmed:true,breakoutHeld:true,volumeConfirmed:true,marketAcceptable:true}};
  return {signal,quote,history,market,settings,now,confirmations};
}

module.exports={fixture};
