'use strict';

// Existing trace/reference fixtures keep their deliberately small batch limits
// and original sender assertions, but enter through the real producer instead
// of constructing the old private buffer representation by hand.
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../../server.js'),'utf8');
function install(context){
  if(!vm.isContext(context))vm.createContext(context);
  context.structuredClone=structuredClone;
  context.S ||= {};context.S.config ||= {};
  context.HD ||= {raw:{items:[]}};
  context.fastStockWatch ||= {read:()=>[]};
  context.userConfigStore ||= {verify:()=>0};
  context.setTimeout ||= ()=>({isolated:true});context.clearTimeout ||= ()=>{};
  context.INTRADAY_MIN_GAP ??= 180000;context.INTRADAY_MAX_WAIT ??= 60000;
  context.INTRADAY.lastSent ??= 0;context.INTRADAY.timer ??= null;
  context._assistantIntradayProducer=null;
  for(const name of ['assistantIntradayProducer','releaseIntradayEntry','logIntradaySubscriptionBlock',
    'intradaySendOptions','armIntradayFlush','enqueueIntraday','enqueueIntradayMsg','flushIntraday']){
    const start=source.indexOf('function '+name+'('),end=source.indexOf('\n}\n',start)+2;
    if(start<0||end<=start)throw Error('missing actual intraday function '+name);
    vm.runInContext(source.slice(start,end),context);
  }
  return context;
}
module.exports={install};
