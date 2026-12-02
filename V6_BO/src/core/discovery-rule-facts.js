'use strict';
const {inspectCandidateAmount}=require('../strategy/risk-filter');
const {MAX_MARKET_INSTANT}=require('./a-share-calendar');
const {quoteUseEligibility}=require('./quote-observation-view');

// One row per distinct lab fact. IDs refer to the original catalog clauses.
// Keep the meaning at the frozen trigger time; a later close can differ.
const definitions=[
 ['turnoverHealthy',['6.3','17.3','23.5','42.3'],'换手率 5% 至 25%','turnover','%',v=>v>=5&&v<=25],
 ['turnoverTooLow',['66.1'],'换手率低于 2%','turnover','%',v=>v<2],
 ['turnoverTooHigh',['66.2'],'换手率高于 35%','turnover','%',v=>v>35],
 ['stockAmountEnough',['9.4'],'累计成交额至少 3 亿元','amount','亿元',v=>v>=3],
 ['stockAmountLow',['57.1'],'累计成交额低于 1 亿元','amount','亿元',v=>v<1],
 ['floatCapModerate',['8.3','13.2'],'流通市值 20 至 200 亿元','floatCap','亿元',v=>v>=20&&v<=200],
 ['stockLargeAmplitude',['60.1'],'当时振幅至少 18%','amplitude','%',v=>v>=18],
];

function discoveryRuleFacts(signal){
 const q=signal.originalQuote;
 const eligibility=q&&Number.isSafeInteger(signal.ts)&&signal.ts>0&&signal.ts<=MAX_MARKET_INSTANT?quoteUseEligibility(q,signal.ts):null;
 const conflict=eligibility?.missingReason==='conflicting-quote-evidence';
 const bound=!conflict&&q&&q.retracted!==true&&q.withdrawn!==true&&q.testSample!==true&&q.code===signal.code&&q.price===signal.price&&q.quoteAt===signal.quoteAt&&
  q.receivedAt===signal.receivedAt&&q.quoteSource==='eastmoney'&&q.quoteSource===signal.quoteSource&&
  q.quoteMode==='public-live-unverified'&&eligibility?.canNotify;
 const values={};
 if(bound){
  if(Number.isFinite(q.turnover)&&q.turnover>=0&&q.turnover<=100)values.turnover=q.turnover;
  const amount=inspectCandidateAmount(q);
  if(Number.isFinite(q.amount)&&Number.isFinite(amount.amountYuan))values.amount=amount.amountYuan/1e8;
  if(Number.isFinite(q.floatCap)&&q.floatCap>0&&(q.floatCapUnit==null||q.floatCapUnit==='CNY'))values.floatCap=q.floatCap/1e8;
  if([q.high,q.low,q.preClose].every(v=>Number.isFinite(v)&&v>0)&&q.low<=q.price&&q.price<=q.high)
   values.amplitude=100*(q.high-q.low)/q.preClose;
 }
 return definitions.map(([fact,criteria,label,field,unit,test])=>{
  const value=Number.isFinite(values[field])?values[field]:null;
  return {fact,criteria,label,value,unit,state:conflict?'conflict':value===null?'unknown':test(value)?'yes':'no'};
 });
}
module.exports={discoveryRuleFacts};
