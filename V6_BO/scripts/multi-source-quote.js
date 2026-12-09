#!/usr/bin/env node
'use strict';
// Single bounded research probe, not a daemon and never an order/fill price.
const {checkMultiPublicPrices}=require('../src/core/multi-source-price-consensus');
const {createBudgetedIfindQuote}=require('../src/core/ifind-stock-quote');
const {session}=require('../src/core/quote-dual-source-diagnostic');
// A configured shared free allowance is automatically used. The old flag
// explicitly requests the same budgeted diagnostic, not a second allowance.
async function run(args,{env=process.env,check=checkMultiPublicPrices,readBudgeted}={}){
 if(args.length!==1&&!(args.length===2&&args[1]==='--ifind'))throw Error('用法: node scripts/multi-source-quote.js <6位沪深A股代码> [--ifind]');
 // B43: a token proves neither a verified free plan nor a remaining allowance.
 // Preserve the adapter and public/iFinD diagnostics; do not forward credentials
 // to the optional iTick transport until a trusted zero-cost admission exists.
 const options={code:args[0]};
 const itickConfigured=typeof env.V6_ITICK_TOKEN==='string'&&env.V6_ITICK_TOKEN.trim()!=='';
 const withItickGate=result=>itickConfigured?{...result,itickProbe:{status:'cost-unverified',reason:'trusted-zero-cost-plan-unverified',requestAttempted:false,canTrade:false}}:result;
 if(args.length===1&&!env.V6_IFIND_BUDGET_FILE)return withItickGate(await check(options));
 // B43: the legacy numeric balance cannot be reserved across invocations.
 // Use the original private persistent grant in both modes. An absent grant
 // is handled by the real budgeted reader without dispatch or auto-refill.
 const read=env.V6_IFIND_BUDGET_FILE&&readBudgeted?readBudgeted:createBudgetedIfindQuote({env});
 const source=await read(args[0],{isOpenDay:session});
 const result=await check({...options,extraSources:[source]});
 return withItickGate({...result,ifindProbe:{status:source.status,reason:source.reason??null,requestAttempted:source.requestAttempted,dataVol:source.dataVol,receivedAt:source.receivedAt??null,quoteAt:source.quote?.quoteAt??null,canTrade:false}});
}
if(require.main===module)run(process.argv.slice(2)).then(x=>{
 console.log(JSON.stringify(x,null,2));
}).catch(e=>{console.error('多源行情核对失败：'+String(e.message||e).slice(0,150));process.exitCode=1;});
module.exports={run};
