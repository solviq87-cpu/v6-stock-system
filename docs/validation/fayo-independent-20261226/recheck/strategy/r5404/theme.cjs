'use strict';
// Expose only the internal pure helper from the exact original source, without writing to that source.
const fs=require('node:fs'),p=require('node:path'),M=require('node:module'),a=require('node:assert/strict'),crypto=require('node:crypto');
const R=p.resolve(process.argv[2]),O=__dirname,hash=b=>crypto.createHash('sha256').update(b).digest('hex'),H=f=>hash(fs.readFileSync(f)),get=f=>JSON.parse(fs.readFileSync(f));
const inputs=get(p.join(O,'inputs.json'));
const load=n=>{const name='fayo-1149-'+n+'.json',f=p.join(R,'docs/validation',name);a.equal(H(f),inputs.sourceBytes[name]);return get(f)};
const src='V6_BO/src/core/relay-close-review.js',view='V6_BO/public/nova/review-pool-contract.mjs';
const file=p.join(R,src),code=fs.readFileSync(file,'utf8'),m=new M(file);
m.filename=file;m.paths=M._nodeModulePaths(p.dirname(file));m._compile(code+'\nmodule.exports.reviewGroups=reviewGroups;\n',file);
const {reviewGroups}=m.exports,x=load('pool-review'),pair=x.pair,day=load('daily-themes'),ref=day.groups;
const {rankedReview}=require(p.join(R,view)),g=reviewGroups(pair,pair.items);
const out={pin:inputs.pin,hashes:Object.fromEntries([src,view,'V6_BO/src/core/shortline-structure.js','V6_BO/src/research/shortline-market-backfill.js'].map(f=>[f,H(p.join(R,f))])),scope:'Internal grouping helper only; pair already contains the original THS reasons. Read archived bytes, not a new network request, screen, or simulated identity.',day:pair.day,snapshot:x.snapshot,regenerated:hash(JSON.stringify(g)),original:hash(JSON.stringify(ref))};
a.deepEqual(g,ref);a.deepEqual(rankedReview({...pair,groups:g}),g);a.equal(H(file),hash(Buffer.from(code)));
const controls=[];
for(const name of ['missingReason','wrongSource','duplicateCode','lostLink','wrongRankHeight','invalidMember','lateClock']){
 const raw=structuredClone(pair.items),copy=structuredClone(g);
 let state;
 if(name==='missingReason'||name==='wrongSource'){
  if(name==='missingReason')raw[0].reason=null;else raw[0].reason.source='other';
  const regenerated=reviewGroups(pair,raw);a.equal(regenerated.tagged,49);a.equal(regenerated.themes,null);a.equal(regenerated.leaders,null);
  state='49-tagged-no-membership-or-ranking';
 }else{
  if(name==='duplicateCode')copy.themes[0].codes[1]=copy.themes[0].codes[0];
  if(name==='lostLink')copy.themes[0].codes.pop();
  if(name==='invalidMember')copy.themes[0].codes[0]='600000';
  if(name==='wrongRankHeight')copy.leaders[0].score=4;
  if(name==='lateClock')copy.knownAt=Date.now()+86400000;
  const view=rankedReview({...pair,groups:copy});state=view===null?'rejected':view.leaders===null?'leaders-discarded':'accepted';
  a.equal(state,name==='wrongRankHeight'?'leaders-discarded':'rejected');
 }
 controls.push({name,state});
}
const roll=load('theme-turnover'),idx=new Map(day.comparison.rows.map(r=>[r.name,r]));
a.equal(roll.rows.length,idx.size);
for(const row of roll.rows){const v=idx.get(row[0]);a(v);a.equal(+row[1],v.prior);a.equal(+row[2],v.today);a.equal(+row[3],v.today-v.continued.length);a.equal(+row[4],v.prior-v.continued.length)}
out.controls=controls;out.labelsFromExactArchive=pair.items.filter(v=>v.limitUp&&v.reason?.source==='同花顺涨停聚焦').length;
out.leaders=ref.leaders.filter(x=>x.roles.some(r=>r.role==='已核龙头')).map(x=>x.code);
out.helpers=ref.leaders.filter(x=>x.roles.some(r=>r.role==='助攻')).map(x=>x.code);
out.reproducedMemberLinks=ref.themes.reduce((u,t)=>u+t.codes.length,0);out.reportedTodayNames=roll.rows.length;
out.entriesWithinListedNames=roll.rows.reduce((u,r)=>u+Number(r[3]),0);
out.exitsWithinListedNames=roll.rows.reduce((u,r)=>u+Number(r[4]),0);
out.stillUnverified=['Prior-only names missing; rows absent from the current list are unknown.','Price limit levels from Eastmoney and associations from THS are separate. First seal is reported, not independently witnessed.','No whole-sector strength or capital transfer inferred.'];
fs.writeFileSync(p.join(O,'theme.json'),JSON.stringify(out,null,2)+'\n');console.log(out.reproducedMemberLinks,out.reportedTodayNames,out.leaders,out.helpers);
