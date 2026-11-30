'use strict';
// Provider-shaped offline receipts adapted from center-history.test.js. They
// are confined to a copied test deployment and never certify a live provider.
const days=['2026-11-23','2026-11-24','2026-11-25','2026-11-26'];
function providers(history,code,day,at,record=()=>{}){
 const dates=[...new Set([days[0],day])];
 const calendarRows=Array.from({length:(Date.parse(days.at(-1))-Date.parse('2026-01-01'))/86400000+1},(_,i)=>{
  const date=new Date(Date.parse('2026-01-01')+i*86400000).toISOString().slice(0,10);
  return {calendar_date:date,is_trading_day:days.includes(date)?'1':'0'};
 });
 return {
  clock:()=>at,
  fetchEastmoney:async()=>{
   record('eastmoney-public-history',code);
   const raw=Buffer.from(JSON.stringify({rc:0,data:{code,market:1,name:'isolated fixture security',
    klines:dates.map(date=>[date,10,10,10.1,9.9,1000,1000000,2,0,0,1].join(','))}}));
   return history.normalizeEastmoney(raw,{code,day,historyDays:160,receivedAt:at-150});
  },
  fetchBaoStock:async()=>{
   record('baostock',code);
   const receivedAt=at-100;
   const raw=Buffer.from(JSON.stringify({schemaVersion:1,source:'baostock',code,captureKind:'sdk-field-snapshot',
    startedAt:receivedAt-100,receivedAt,completedAt:receivedAt+50,
    request:{frequency:'d',adjustflag:'1',start:'2026-01-01',end:day},
    rows:dates.map(date=>({date,code:'sh.'+code,open:'10',high:'10.1',low:'9.9',close:'10',volume:'100000',amount:'1000000',adjustflag:'1',tradestatus:'1',turn:'1'})),
    calendar:{source:'baostock:query_trade_dates',receivedAt:receivedAt+50,start:'2026-01-01',end:days.at(-1),rows:calendarRows},
    canTrade:false,canNotify:false}));
   return history.normalizeBaoStock(raw,{code,day,historyDays:160,receivedAt:at});
  }
 };
}
function archive(code,day){
 const known=Date.parse(day+'T15:30:00+08:00');
 return {scope:'live',bars:[],checks:[{id:'isolated-'+code+'-'+day,code,date:day,asOf:new Date(known).toISOString(),
  createdAt:new Date(known).toISOString(),factorObservations:{'TL-01':{factorCode:'TL-01',symbol:code,tradeDate:day,
   knownAt:known,source:'eastmoney-public-history',unit:'score',value:12,sampleSet:'real'}}}],plans:[],trades:[]};
}
module.exports={providers,archive};
