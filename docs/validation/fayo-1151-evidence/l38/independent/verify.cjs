'use strict';
// Run from the evidence folder after the isolated replay, or against retained receipts.
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const files={before:'411e6c45d5240030a776499a7dee27da4b399890ee2fdbebbcac694b7e7fd88e',detail:'a7b5f6aea719239c8fe91993a8bc0d928bf1bdbcdd5545ae9a49affd9688ed4c',aggregate:'4147c30e0da7b563c84099bf081533dd3a4cd09c09a50de3f653ae81b62cdbe9'};
function read(folder,key){
 const r=JSON.parse(fs.readFileSync(folder+'/out/review.json','utf8'));assert.equal(r.marketSha256,files[key]);assert.deepEqual(r.errors,[]);
 if(fs.existsSync(folder+'/market.js'))assert.equal(sha(fs.readFileSync(folder+'/market.js')),files[key]);
 return r.tests;
}
const result={scope:'local Chromium plus isolated published-market fixture and synthetic stale labels only',files};
const fields=['oldWhy','oldRisk','oldHit'];
const red=read('redall','before'),redAgg=read('aggpre','before').aggregation;
for(const field of fields)assert(red.drawer[field]&&red.evidence[field]&&!red.card[field]);
assert.equal(red.isolatedView.role.after,1);assert(redAgg[0].card&&redAgg[0].pending&&redAgg[0].why);
result.before={oldFieldsReentered:fields.length,roleRepaint:red.isolatedView.role.after,unconfirmedAggregate:redAgg[0].status};
const expected={drawer:'14.56',evidence:'14.56',newerQuote:'15.67',expiredQuote:'待核验',recovery:'16.78',withdrawn:'待核验'};
for(const folder of ['phone','active']){
 const t=read(folder,'detail');
 for(const k of ['card',...Object.keys(expected)])for(const f of fields)assert.equal(t[k][f],false,k+' '+f);
 for(const [key,value] of Object.entries(expected))assert.deepEqual(t[key].prices,{current:value,record:'8.25',...(key==='expiredQuote'?{base:'15.67'}:{})});
 assert.equal(t.card.count,1);assert(t.card.currentPrice&&t.card.recordPrice);
 for(const [key,value] of Object.entries({searchHidden:0,searchShown:1,switchHidden:0,switchShown:1,clearedAfterEmpty:0,restoredAfterEmpty:1}))assert.equal(t[key],value,key);
 assert.deepEqual(t.clearedAfter401,{cards:0,oldMarkerPresent:false});
 const v=t.isolatedView;
 for(const k of ['pending','pendingNoPrice','pendingWithdrawn','pendingFuture','foreign'])assert.equal(v.membership[k].items,0,k);
 assert.equal(v.membership.confirmed.items,1);
 for(const k of ['pendingWithdrawn','pendingFuture','foreign'])assert.equal(v.membership[k].records,0,k);
 for(const k of ['role','abort','empty','clear-focus'])assert.deepEqual(v[k],{before:0,after:0,detachedClicks:0});
 assert.deepEqual(v.transition.map(x=>x.oldReasons),[false,true,false]);assert(v.transition.every(x=>x.bound));
 const layout=t.layout;assert.equal(layout.viewport,folder==='phone'?390:1440);
 for(const box of [layout.document,layout.drawer,...layout.prices]){
   assert(box.left>=0&&box.right<=layout.viewport);assert.equal(box.scrollWidth,box.clientWidth);
 }
 result[folder]={width:layout.viewport,drawerWidth:layout.drawer.clientWidth,noHorizontalOverflow:true,oldFieldsReentered:0,independent:expected,record:'8.25',expiryBase:'15.67',roleRepaint:0,detachedClicks:0,emptyAnd401Cleared:true,markerByPendingConfirmedPending:v.transition.map(x=>x.oldReasons)};
}
const finalAgg=read('aggfinal','aggregate').aggregation;
assert.deepEqual(finalAgg[0],{pending:true,card:false,status:'候选数量待核验'});
assert.equal(finalAgg[1].status,'已汇总 1 只候选');
assert.equal(finalAgg[1].click.code,'600000');assert.equal(finalAgg[1].why,true);
result.after={unconfirmedAggregate:finalAgg[0].status,confirmedAggregate:finalAgg[1].status};
const a="items:state.dashboard?.rows||[],snapshotDay:state.dashboard?.snapshotDay",b="items:selectionUnconfirmed(state)?[]:state.dashboard?.rows||[],snapshotDay:state.dashboard?.snapshotDay";
const file=fs.existsSync('aggfinal/market.js')?'aggfinal/market.js':process.argv[2];
if(file){const source=fs.readFileSync(file,'utf8');assert.equal(sha(source),files.aggregate);assert.equal(sha(source.replace(b,a)),files.detail);result.onlyDelta='renderAllOpportunities.entries omits pending home candidates';}
console.log(JSON.stringify(result,null,2));
