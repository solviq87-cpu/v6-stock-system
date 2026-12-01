// Inject only into a disposable test deployment. The supplier boundary returns
// synthetic observations. The native worker, disk archive and raw validator run.
'use strict';
const crypto=require('node:crypto');
function fixtureProviders(parseFinancials,clock=Date.now) {
  function rawEvidence(value,receivedAt,source){
    const bytes=Buffer.from(JSON.stringify(value));
    return {data:bytes.toString('base64'),encoding:'base64',sha256:crypto.createHash('sha256').update(bytes).digest('hex'),
      byteLength:bytes.length,receivedAt,source};
  }
  return {
    async fetchHistory({symbol}){
      const at=clock(),bars=Array.from({length:26},(_,i)=>({
        date:new Date(Date.UTC(2026,8,i+1)).toISOString().slice(0,10),
        open:10,high:10.5,low:9.8,close:10.2,volume:20000,knownAt:at}));
      const raw=rawEvidence({symbol,bars},at,'tencent');
      return {status:'observed-unverified',source:'tencent',provider:'tencent',priceBasis:'unadjusted',retrievedAt:at,
        rawHash:raw.sha256,rawEvidence:raw,units:{volume:'shares',amount:null},errors:[],
        provenance:{source:'tencent',rawHash:raw.sha256,firstObservedAt:at,sourceTimestamp:null},
        stock:{symbol,name:'合成输入',source:'tencent',provider:'tencent',priceBasis:'unadjusted',observedAt:at,bars}};
    },
    async fetchFinancials({symbol}){
      const at=clock(),source='eastmoney-financials';
      const rows=[2025,2026].map(year=>({SECURITY_CODE:symbol,SECUCODE:symbol+'.SH',CURRENCY:'CNY',
        REPORT_DATE:year+'-09-30',NOTICE_DATE:year+'-10-30',UPDATE_DATE:'2026-10-30',
        ROEJQ:year===2026?12:10,ZCFZL:40,PARENTNETPROFITTZ:20,TOTALOPERATEREVETZ:10}));
      const body=array=>({success:true,result:{data:array}});
      const rawP=rawEvidence(body(rows),at,source),rawQ=rawEvidence(body(rows.slice(1)),at,source);
      const period=parseFinancials(Buffer.from(rawP.data,'base64'),{symbol,kind:'period',receivedAt:at});
      const quarter=parseFinancials(Buffer.from(rawQ.data,'base64'),{symbol,kind:'quarter',receivedAt:at,period});
      return {symbol,source,datasets:{period,quarter},rawEvidence:[rawP,rawQ]};
    },
  };
}
module.exports={fixtureProviders};
