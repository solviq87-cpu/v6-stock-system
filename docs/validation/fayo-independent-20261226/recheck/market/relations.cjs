'use strict';
const fs=require('fs'),p=require('path'),a=require('assert/strict'),crypto=require('crypto');
const r=p.resolve(process.argv[2],'V6_BO/src');
const paths=['strategy/sector-relations.js','core/sector-relations-capture-bridge.js'];
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const {analyzeSectorRelations}=require(r+'/'+paths[0]);
const {buildSectorRelationsCaptureInput}=require(r+'/'+paths[1]);
const input=JSON.parse(fs.readFileSync(p.resolve(process.argv[3],'relations-input.json')));
const {history,latePoint,expected}=input;
const asOf=Math.max(Date.parse(latePoint.observedAt),...history.map(x=>Date.parse(x.observedAt)));
const tradeDates=history.map(s=>s.tradeDate);
const res=analyzeSectorRelations({history,asOf,tradeDates});
a.equal(res.edges.length,91);
a(res.edges.every(e=>e.sameDayCorrelation.knownMatchedCount===84&&e.sameDayCorrelation.coefficient===null&&e.sameDayCorrelation.reason==='membership-unknown'));
const late=analyzeSectorRelations({history:[latePoint],asOf,tradeDates:[latePoint.tradeDate]});
a(late.nodes.every(n=>n.members===null));
a(late.edges.every(e=>e.membershipOverlap.jaccard===null));
const receipt=buildSectorRelationsCaptureInput([{snapshot:{date:latePoint.tradeDate,retrievedAt:latePoint.observedAt},membership:{provider:latePoint.source,sectors:latePoint.sectors},archive:{tradeDate:latePoint.tradeDate}}],{asOf,calendar:{source:'imported',tradeDates}});
a.equal(receipt.status,'unknown');
function corr(x,y){
 const sum=v=>v.reduce((s,u)=>s+u,0);
 const dot=(z,w)=>sum(z.map((v,i)=>v*w[i]))*z.length-sum(z)*sum(w);
 return dot(x,y)/Math.sqrt(dot(x,x)*dot(y,y));
}
const get=k=>history.map(w=>w.sectors.find(x=>x.code===k).changePct);
const m=history.map(w=>w.marketChangePct);let maxDrift=0;
for(const row of expected){
 const x=get(row.left),y=get(row.right),xy=corr(x,y),xm=corr(x,m),ym=corr(y,m);
 const residual=(xy-xm*ym)/Math.sqrt((1-xm*xm)*(1-ym*ym));
 maxDrift=Math.max(maxDrift,Math.abs(row.pearson-xy),Math.abs(row.netOf399106-residual));
}
a(maxDrift<5.1e-10);
console.log(JSON.stringify({sourceSHA:Object.fromEntries(paths.map(f=>[f,sha(r+'/'+f)])),checked:expected.length,calculation:'Direct Pearson sums and partial correlation compared with Python sample covariance and residuals',maxDrift9Places:maxDrift,nativeIndexOnly:{pairs:res.edges.length,completeReturnsButMembershipUnknown:res.edges.filter(e=>e.sameDayCorrelation.reason==='membership-unknown').length,canTrade:res.canTrade,canNotify:res.canNotify},lateMembers:{industryLabels:late.nodes.length,reportedEdges:late.edges.length,usable:late.nodes.filter(x=>x.members).length},bridge:{status:receipt.status,reason:receipt.reason,rejectedEntries:receipt.provenance.rejectedEntries,missingSessions:receipt.provenance.missingTradeDates.length},scope:'Public historical evidence is deliberately not recast as a same-session Baostock capture.'},null,2));
