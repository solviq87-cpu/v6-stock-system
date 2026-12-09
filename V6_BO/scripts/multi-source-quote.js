#!/usr/bin/env node
'use strict';
// Single bounded research probe, not a daemon and never an order/fill price.
const {checkMultiPublicPrices}=require('../src/core/multi-source-price-consensus');
const {fetchIfindStockQuote,createBudgetedIfindQuote}=require('../src/core/ifind-stock-quote');
const {session}=require('../src/core/quote-dual-source-diagnostic');
// A configured shared free allowance is automatically used. The old flag
// remains an explicit, individually confirmed one-shot diagnostic.
async function run(args,{env=process.env,fetchIfind=fetchIfindStockQuote,check=checkMultiPublicPrices,readBudgeted}={}){
 if(args.length!==1&&!(args.length===2&&args[1]==='--ifind'))throw Error('用法: node scripts/multi-source-quote.js <6位沪深A股代码> [--ifind]');
 // B43: a token proves neither a verified free plan nor a remaining allowance.
 // Preserve the adapter and public/iFinD diagnostics; do not forward credentials
 // to the optional iTick transport until a trusted zero-cost admission exists.
 const options={code:args[0]};
 const itickConfigured=typeof env.V6_ITICK_TOKEN==='string'&&env.V6_ITICK_TOKEN.trim()!=='';
 const withItickGate=result=>itickConfigured?{...result,itickProbe:{status:'cost-unverified',reason:'trusted-zero-cost-plan-unverified',requestAttempted:false,canTrade:false}}:result;
 if(args.length===1&&!env.V6_IFIND_BUDGET_FILE)return withItickGate(await check(options));
 const raw=env.V6_IFIND_REMAINING_CELLS;
 const remainingCells=typeof raw==='string'&&/^[0-9]{1,7}$/.test(raw)?Number(raw):null;
 const source=env.V6_IFIND_BUDGET_FILE?await (readBudgeted??createBudgetedIfindQuote({env}))(args[0],{isOpenDay:session}):await fetchIfind({code:args[0],token:env.V6_IFIND_ACCESS_TOKEN,freePlanConfirmed:env.V6_IFIND_FREE_PLAN_CONFIRMED==='1',remainingCells});
 const result=await check({...options,extraSources:[source]});
 return withItickGate({...result,ifindProbe:{status:source.status,reason:source.reason??null,requestAttempted:source.requestAttempted,dataVol:source.dataVol,receivedAt:source.receivedAt??null,quoteAt:source.quote?.quoteAt??null,canTrade:false}});
}
if(require.main===module)run(process.argv.slice(2)).then(x=>{
 console.log(JSON.stringify(x,null,2));
}).catch(e=>{console.error('多源行情核对失败：'+String(e.message||e).slice(0,150));process.exitCode=1;});
module.exports={run};
