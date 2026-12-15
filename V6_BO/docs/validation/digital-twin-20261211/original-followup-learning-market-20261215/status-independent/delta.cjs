'use strict';
const {fs,root,head,prior,git,src,load,reg,due,row}=require('./status-source.cjs');
const assert=require('node:assert/strict'),vm=require('node:vm');
const hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const tree=git('rev-parse',head+'^{tree}').toString().trim();assert.equal(tree,'a26cd4f70a8aa676122fe08f1bb945e070ef8865');
const prefix='docs/validation/digital-twin-20261211/next-original-relay-status-20261215/';
const d=JSON.parse(src(prefix+'receipt.json'));
const cal='config/research-calendar-2026.json',pc='src/core/probability-contract.js';
for(const n of [cal,pc,'src/core/trading-calendar.js','src/core/a-share-calendar.js']){
 assert(src(n).equals(src(n,prior))&&src(n).equals(fs.readFileSync(root+'/'+n)));
}
const priorI=load(prior),I=load(head);
for(const k of Object.keys(priorI))if(k!=='status')assert.equal(priorI[k].toString(),I[k].toString());
const server=(h)=>src('server.js',h).toString();
const old=server(prior),fresh=server(head);
const unique=s=>s.match(/function uniqueMaturedLearning\(\) \{[^]*?\n\}/)[0];
assert(old.replace(unique(old),unique(fresh))===fresh);
const ui='public/assets/learning-workbench.js';
const text=h=>src(ui,h).toString().replace(/node\('p','[^']+',(summary|breakdown),'learning-muted'\);/g,'');
assert(text(head)===text(prior));
const loadp=f=>fs.readFileSync('/workspace/private-prod-evidence/'+f+'.json');
const agg=loadp('legacy-zt-extra-target-flags-aggregate'),p=loadp('legacy-zt-learning-private-research-projection');
const x=JSON.parse(agg),{sourceFileSha256,rows}=JSON.parse(p);
assert.equal(hash(agg),'dd160162cd9ab6dd200f7472bb3ba2be0236222bbe42519eaa7900bb2906fb28');
assert.equal(hash(p),d.projectionSha256);assert.equal(x.parentProjectionSha256,hash(p));assert.equal(x.contractSha256,hash(src(pc)));
assert.equal(x.sourceFileSha256,sourceFileSha256);assert.equal(sourceFileSha256,d.sourceFileSha256);assert.equal(hash(src(cal)),d.calendar);
assert.equal(x.counts.rows,rows.length);assert(Object.entries(x.counts).every(([name,v])=>name==='rows'||v===0));
const at=Date.parse(d.asOf),saved=JSON.stringify(rows);
const before=priorI.status(rows,{}),after=I.status(rows,{},at);
assert.deepEqual(before.counts,d.before);assert.deepEqual(after.counts,d.after);assert.deepEqual({...after.byType},d.byType);
assert.deepEqual(before.evidenceReview.relayBase,d.relayBase);assert.deepEqual(after.evidenceReview.relayBase,d.relayBase);
const changed={},retained={nextSealed:0,nextNotSealed:0,up:0,down:0,failedWithBaseConflict:0};
for(const r of rows){
 const old=priorI.status([r],{}).counts,k=['posthoc','pending','matured'].find(t=>old[t]===1);
 const fresh=I.statusCategory(r,at);assert(k);changed[k+'->'+fresh]=(changed[k+'->'+fresh]||0)+1;
 assert.equal(I.validNext(r),r.originalIntegrity.validNext);assert.equal(I.validSameDay(r),r.originalIntegrity.validSameDay);
 assert.equal(fresh,r.originalIntegrity.validNext?'matured':'pending');
 if(fresh==='matured'){
  retained[r.nd.limitUp?'nextSealed':'nextNotSealed']++;
  if(r.nd.closeGain!==0)retained[r.nd.closeGain>0?'up':'down']++;
  if(r.originalIntegrity.validSameDay&&!r.resolved.limitUp&&!r.nd.limitUp)retained.failedWithBaseConflict++;
 }
}
assert.deepEqual(changed,{'matured->matured':18,'posthoc->matured':57,'pending->pending':3});
assert.deepEqual(retained,d.retained);assert.equal(saved,JSON.stringify(rows));
const op=(R,now)=>vm.runInNewContext(unique(fresh)+'\nuniqueMaturedLearning()',{Date:{now:()=>now},S:{learn:{signals:R}},LearningIntegrity:I});
assert.equal(op(rows,at),75);assert.equal(op([...rows,...rows],at),75);
const control=[];
function check(category,patch,now=due){
 const r={...row,...patch};assert.equal(I.statusCategory(r,now),category);
 const c=I.status([r],{},now).counts;
 assert.equal(c[category],1);assert.equal(c.total,1);assert.equal(c.total,c.live+c.backtest+c.void+c.posthoc+c.malformed);
 assert.equal(c.live,c.pending+c.invalid+c.matured);
 assert.equal(op([r],now),Number(category==='matured'));
 control.push(category);
}
for(const patch of [{eventTarget:'up3Next'},{_fz:{target:'ztToday'}},{eventTarget:'ztNext',_fz:{target:'up3Next'}},{eventTarget:'ztToday',_fz:{target:'zt'}},{eventTarget:'unknown'},{eventTarget:'up3'},{sourceConflict:true},{nd:{...row.nd,limitUp:null}},{nd:{...row.nd,integrity:{...row.nd.integrity,revoked:true}}},{nd:{...row.nd,code:'600001'}}])check('invalid',patch);
for(const ts of [null,undefined,0,-1,NaN,Infinity,Number.MAX_SAFE_INTEGER,{},[],{toString:'x'},'202612071530',reg-1,due+1])check('pending',{ts});
check('pending',{nd:null});check('pending',{},due-1);check('pending',{date:'20261209',ts:reg+2*86400000});
check('posthoc',{ts:reg+86400000},due+86400000);check('void',{void:true});
for(const patch of [{type:'histzt'},{hist:true},{nd:{...row.nd,mode:'历史回测'}},{resolved:{...row.resolved,mode:'历史回测'}}])check('backtest',patch);
for(const patch of [{},{type:'lianban',eventTarget:'ztNext'},{eventTarget:'zt',_fz:{target:'ztNext'}},{resolved:{...row.resolved,limitUp:false}}])check('matured',patch);
console.log(JSON.stringify({head,tree,prior,projectionSha256:hash(p),aggregateSha256:hash(agg),changed,retained,controlsExcludingMalformedTarget:control.length,legacyOpMatured:op(rows,at),aggregateRows:x.counts},null,2));
