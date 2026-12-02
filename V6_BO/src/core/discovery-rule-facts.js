'use strict';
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
 const bound=q&&q.code===signal.code&&q.price===signal.price&&q.quoteAt===signal.quoteAt&&
  q.receivedAt===signal.receivedAt&&q.quoteSource==='eastmoney'&&q.quoteSource===signal.quoteSource&&
  q.quoteMode==='public-live-unverified'&&quoteUseEligibility(q,signal.ts).canNotify;
 const values={};
 if(bound){
  if(Number.isFinite(q.turnover)&&q.turnover>=0&&q.turnover<=100)values.turnover=q.turnover;
  for(const key of ['amount','floatCap']){
   if(Number.isFinite(q[key])&&q[key]>=0&&(key!=='floatCap'||q[key]>0))values[key]=q[key]/1e8;
  }
  if([q.high,q.low,q.preClose].every(v=>Number.isFinite(v)&&v>0)&&q.low<=q.price&&q.price<=q.high)
   values.amplitude=100*(q.high-q.low)/q.preClose;
 }
 return definitions.map(([fact,criteria,label,field,unit,test])=>{
  const value=Number.isFinite(values[field])?values[field]:null;
  return {fact,criteria,label,value,unit,state:value===null?'unknown':test(value)?'yes':'no'};
 });
}
module.exports={discoveryRuleFacts};
