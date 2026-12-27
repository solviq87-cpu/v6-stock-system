'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const get=(name)=>require(path.resolve(name)),hash=data=>crypto.createHash('sha256').update(data).digest('hex'),cent=x=>Math.round(x*100);
function data(repo,issuer,fixed=false){
 const root=path.resolve(repo),src=path.join(root,'docs/validation/fayo-wb122-real-market-input-20261225.json');
 const raw=fs.readFileSync(src),notice=fs.readFileSync(issuer),x=JSON.parse(raw),acts=JSON.parse(notice);
 assert.equal(acts.wbSha256,hash(raw));assert.equal(acts.coverage,11);
 assert.equal(acts.pin,'649386b78cd12f41f0698da6368d01a2973d6f23');
 const whole=get('src/core/total-taskbook-closure-runtime.cjs').businessLoop(root);
 const run=fixed?whole.fixedHorizon:whole;
 if(fixed)assert.equal(whole.preferredReview,'fixedHorizon');
 const sha=process.env.AUDIT_SHA;assert.ok([acts.pin,'19739e0ab5c7fef6c40ec41002877c2fe1c30e89'].includes(sha));
 const {exactLimitPrices}=get('src/core/a-share-price-limit');
 const bars=new Map(x.stocks.map(p=>[p.symbol,new Map(p.bars.map(b=>[b.date,b]))]));
 const dates=x.tradeDates;
 const byDay=(code,day)=>bars.get(code).get(day);
 const bounds=(code,day)=>{
  const match=acts.notices.find(v=>v.symbol===code&&v.ex===day),prior=byDay(code,dates[dates.indexOf(day)-1]);
  const preClose=match?Number(match.referenceAfterRounding):prior.close;
  const lim=exactLimitPrices({code,st:false,preClose,asOf:day});assert.equal(lim.status,'ok');
  return {lowerLimit:lim.limitDownCents/100,upperLimit:lim.limitUpCents/100,ex:!!match};
 };
 const events={};
 for(const a of ['candidate','baseline']){
  const arm=run[a];assert.equal(arm.initialCash,1e6);assert.equal(arm.feeBps,8);assert.equal(arm.sellTaxBps,5);
  assert.equal(arm.closedTradeDetails.length,a==='candidate'?(fixed?128:132):(fixed?103:105));
  events[a]=acts.notices.flatMap(n=>arm.closedTradeDetails.filter(t=>t.code===n.symbol&&t.buyDay<=n.record&&t.sellDay>=n.ex)
  .map(t=>({code:t.code,record:n.record,ex:n.ex,filing:n.filing,held:t.shares,recordedCashCents:cent(t.shares*Number(n.cashEntitledPerShare)),buy:t.buyDay,sell:t.sellDay})));
 }
 assert.equal(events.candidate.length,3);assert.equal(events.baseline.length,1);
 return {run,x,events,dates,byDay,bounds,source:{sha,...(sha===acts.pin?{}:{issuerSource:acts.pin,fixed}),input:hash(raw),issuer:hash(notice),node:process.version}};
}
module.exports={data,get,hash,cent};
