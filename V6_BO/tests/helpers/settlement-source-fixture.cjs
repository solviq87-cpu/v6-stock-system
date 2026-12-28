'use strict';
// FN043: only temporary, anonymous simulated accounts. No real entitlements,
// credentials or private journals are read by these controls.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFixture}=require('./v6-studio-fixture');
const day='2026-11-16',next='2026-11-17',at=Date.parse(day+'T10:00:00+08:00');
const route='/api/research/order-account';
function input(extra={}){
 return {eventId:'payment-a',actionId:'announcement-a',sourceRecordId:'receipt-a',symbol:'600000',
  kind:'cash-dividend',source:'imported',provider:'isolated-no-payment',effectiveDate:day,
  publishedAt:day+'T08:00:00+08:00',expectedQuantity:0,expectedCostBasis:0,cashDelta:10.03,basisDelta:0,shareDelta:0,...extra};
}
function temporary(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-settlement-source-'));
 const accounts=path.join(dir,'temporary-ledgers'),clockFile=path.join(dir,'clock');
 fs.writeFileSync(clockFile,String(at));
 const file=id=>path.join(accounts,id+'.json');
 const open=()=>createFixture({count:1,clockFile,extraGuard:'process.env.V6_ORDER_ACCOUNTS_DIR='+JSON.stringify(accounts)+';'});
 return {file,open,clockFile,close:()=>fs.rmSync(dir,{recursive:true,force:true})};
}
module.exports={day,next,at,route,input,temporary};
