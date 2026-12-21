// Replay only the duplicate consumer using original Tencent receipts.
// The role is injected; this does not measure a live Eastmoney failover.
const {createMarketBatchEvidence}=require(process.cwd()+'/src/core/market-batch-evidence');
const fs=require('fs'),assert=require('assert/strict');
const input=JSON.parse(fs.readFileSync('../docs/validation/fayo-1149-batch206.json'));
const proof={receipt:'fayo-1149-batch206.json',live:false,transportRoleInjected:true,source:'tencent',groups:0,same:0,reversed:0,isolatedPriceControls:0,credited:0};
for(const {code,price,quoteAt,receipts} of input.repeated){
 const packets=receipts.map(receivedAt=>({code,price,receivedAt,quoteAt,quoteSource:'tencent'}));
 const t=receipts.at(-1),roster={codes:new Set([code]),day:input.day,receivedAt:receipts[0]};
 for(const reverse of [false,true])for(const control of [false,true]){
  const work=createMarketBatchEvidence({clock:()=>receipts[0],active:()=>true});
  const rows=packets.slice();if(control)rows[0]={...rows[0],price:price+0.01};
  work.onPrimary(reverse?rows.reverse():rows,roster,receipts[0],t,'returned');
  const {result}=work.commit([packets.at(-1)],null,t,roster);
  assert.equal(result.sourceComparison.duplicatePrimary,1);
  assert.equal(result.sourceComparison.conflicts,Number(control));
  assert.equal(result.sourceComparison.backupRescued,0);proof.credited+=result.sourceComparison.backupRescued;
  proof[control?'isolatedPriceControls':reverse?'reversed':'same']++;
 }
 proof.groups++;
}
assert.equal(proof.groups,14);console.log(JSON.stringify(proof,null,2));
