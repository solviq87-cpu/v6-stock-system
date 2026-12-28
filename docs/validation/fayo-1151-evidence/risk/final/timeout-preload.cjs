'use strict';
process.on("uncaughtExceptionMonitor",e=>console.error(e.stack?.split("\n").slice(0,7).join("\n")));
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const blocked=()=>{throw Error('offline, loopback only')};
const connect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){
 let a=Array.isArray(args[0])?args[0][0]:args[0];
 const addr=a?.host??args[1];
 if(!['127.0.0.1','localhost','::1'].includes(addr))blocked();
 return connect.apply(this,args);
};
const DateReal=Date;
let sample=Date.parse('2026-12-23T14:05:00+08:00');
global.Date=class extends DateReal{constructor(...v){super(...(v.length?v:[sample]))}static now(){return sample}};
if(require('node:worker_threads').isMainThread){
 const Module=require('node:module'),orig=Module._load;
 const code='000001',seen=()=>fs.appendFileSync('forbidden-send','1');
 Module._load=function(req,parent,isMain){
  const exported=orig.apply(this,arguments);
  if(req!=='./holdings'||parent.filename!==path.resolve('server.js'))return exported;
  return function(deps){
    Object.assign(deps.em,{fetchKline:async()=>null,fetchThsActiveBatch:async()=>[],fetchBatchSnapshot:async()=>[]});
    const hold=exported({...deps,pushAll:seen,em:{fetchKline:async()=>null,fetchThsActiveBatch:async()=>[],fetchBatchSnapshot:async()=>[]}});
    let stalled,receipt;
    const deliver=async label=>{
      if(label!=='start')sample+=5000;
      const snap={code,name:'本地对照',price:label==='trigger'?9:10,pct:0,mainInflow:0,mainPct:0,quoteAt:sample,receivedAt:sample,quoteSource:'eastmoney',quoteMode:'public-live-unverified',canNotify:true,canTrade:true};
      if(label==='hang'){
        stalled=Promise.withResolvers();
        receipt=hold.collectFocus([],hold.reserveFocus(new Set(),1),()=>stalled.promise);
        await Promise.resolve();
        sample+=5000;
        fs.writeFileSync('clock-ack',JSON.stringify({sample,label}));
        return;
      }
      if(label==='resume'){
        stalled.resolve([{...snap,price:9}]);
        await receipt;
        fs.writeFileSync('clock-ack',JSON.stringify({sample,label}));
        return;
      }
      const patch={withdrawn:{withdrawn:true},conflict:{sourceConflict:true},feedWithdrawn:{feedStatus:'withdrawn'},expired:{quoteAt:sample-15001},baseOnly:{quoteAt:sample-599000},boundary:{quoteAt:sample-15000},revokedAt:{revokedAt:sample}}[label];
      const picked=hold.reserveFocus(new Set(),1);
      if(picked.length!==1||picked[0]!==code)throw Error('focus not active');
      const rows=label==='missing'?[]:[{...snap,...patch}];
      deps.S.stocks=rows.map(row=>({...row,tradeDate:'2026-12-23',priceBasis:'unadjusted'}));
      if(label==='duplicate')deps.S.stocks.push({...deps.S.stocks[0],price:9});
      const out=await hold.collectFocus([],picked,async()=>rows);
      if(out.length)throw Error('private focus data reached public list');
      fs.writeFileSync('clock-ack',JSON.stringify({sample,label}));
    };
    const readline=require('node:readline').createInterface({input:process.stdin});
    readline.on('line',line=>deliver(line).catch(e=>fs.writeFileSync('clock-ack',JSON.stringify({error:e.message}))));
    return hold;
  };
 };
}
