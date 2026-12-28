'use strict';
// One public batch outside the earlier watch sample. No server/account actions.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {readRoster}=require('../src/server/exchange-roster');
const {auctionSourceRows}=require('../src/core/auction-source-rows');
const {quoteUseEligibility}=require('../src/core/quote-observation-view');
const em=require('../em');
const [root,baseline,out]=process.argv.slice(2);
async function verify(){
 const first=JSON.parse(fs.readFileSync(baseline));
 const {day}=first,at=Date.parse(day+'T09:25:00+08:00'),roster=readRoster(root,day),start=Date.now();
 assert(roster&&roster.receivedAt<=start&&start>=at&&start<at+300000&&!fs.existsSync(out));
 const codes=[...roster.codes].filter(c=>/^(00|60)\d{4}$/.test(c)&&!first.codes.includes(c)).sort().slice(0,60);
 assert.equal(codes.length,60);
 const rows=await em.fetchBatchSnapshotTx(codes),end=Date.now();
 const opening=auctionSourceRows(rows,3,end);
 const instant=opening.filter(r=>quoteUseEligibility(r,end).canTrade).map(r=>r.code);
 const stale=opening.filter(r=>r.quoteFreshness==='stale');
 assert(stale.every(r=>!instant.includes(r.code)&&r.canNotify===false&&r.canTrade===false));
 assert.equal(auctionSourceRows(rows,0,at+300000).length,0);
 fs.writeFileSync(out,JSON.stringify({day,start,end,roster:roster.sha256,codes,rows,accepted:opening.map(r=>r.code),stale:stale.length,instant},null,2),{flag:'wx'});
 console.log(rows.length,opening.length,stale.length,instant.length);
}
verify().catch(e=>{console.error(e.message);process.exitCode=1;});
