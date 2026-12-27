'use strict';
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const D=process.env.FAYO_PRIVATE,O=__dirname;
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const parse=(n,b=false)=>{const buf=fs.readFileSync(path.join(D,n));return JSON.parse(b?z.gunzipSync(buf):buf)};
const X=parse('warm.json.gz',true),old=parse('panel.json.gz',true),memo=parse('memo84.json');
const digest=sha(path.join(D,'warm.json.gz'));
assert.equal(digest,require('./warm-receipts.json').digest);
assert.equal(sha(path.join(O,'warm-plan.json')),require('./warm-receipts.json').plan);
assert.deepEqual(memo.days,X.calendar.slice(-84));
const keys=['six','fourteen'],days=X.calendar,K=days.length,clocks=days.map(d=>{
  const q=X.sources.filter(x=>x.days?.includes(d)||x.name.startsWith('quotes')&&x.name.slice(6,16)<=d&&x.name.slice(16,26)>=d);
  assert.equal(q.length,1);return Date.parse(q[0].knownAt);
});
assert.equal(K,143);assert.ok(Math.min(...clocks)>Date.parse(days.at(-1)+'T16:00:00+08:00'));
function get(dir){
 const req=require('node:module').createRequire(path.join(path.resolve(dir),'V6_BO/server.js'));
 const P=req('./src/core/radar-pattern-execution.js'),M=req('./myrules.js'),A=req('./analysis.js');
 return input=>{
  const q={};P.capturePatternChecks(q,input);
  const y=M.evaluateOne(input,M.DEFAULTS,{includePatternEvidence:true,includeComparisons:true});
  const six=q.patternChecks.map((t,j)=>{assert.equal(t.id,old.summary.mapped.six[j].ref);return ({pass:'p',fail:'f',unknown:'?'})[t.status]}).join('');
  const fourteen=y.items.map((t,j)=>{assert.equal(String(t.i),old.summary.mapped.fourteen[j].ref);return t.unknown?'?':t.ok?'p':'f'}).join('');
  assert.equal(six.length,6);assert.equal(fourteen.length,14);
  return {six,fourteen};
 };
}
const before=get(process.argv[2]),after=get(process.argv[3]),fixed=parse('panel-trend.json.gz',true);
function error(c,r,prior,d){
 if(!r)return 'absent';
 if(!(r[7]>0&&r[8]>0))return 'suspended_or_no_amount';
 if(/ST|退/i.test(r[0]))return 'flagged';
 if(!(r[1]>0&&r[3]>=Math.max(r[2],r[5])&&r[4]<=Math.min(r[2],r[5])&&r[4]>0))return 'invalid';
 if(r[3]>Math.floor((11*r[1]+5)/10)||r[4]<Math.floor((9*r[1]+5)/10))return 'outside_ordinary_limit';
 if(memo.events[d]?.includes(c))return 'ex_memo';
 if(prior&&prior[5]!==r[1])return 'reference_break';
 return null;
}
const flags={},all=[],changed=[],paths=[],additions={},enabled={};
let recalcs=0,unchanged=0;
const note=(obj,k)=>obj[k]=(obj[k]??0)+1;
for(const [u,c] of X.codes.entries()){
 let prefix=[];const q=X.prices[c],errors=[];
 for(let i=0;i<K;i++){
  const b=q[i],d=days[i],fail=error(c,b,q[i-1],d),t=clocks[i];
  note(flags,(i<K-84?'prior.':'recent.')+(fail??'valid'));errors.push(fail);
  if(fail)prefix=[];
  else prefix.push({code:c,date:d,open:b[2]/100,high:b[3]/100,low:b[4]/100,close:b[5]/100,pct:b[6]/100,volume:b[7],amount:b[8],
   observedAt:t,availableAt:t,recordedAt:t,final:true,priceBasis:'unadjusted',source:'szse-1815-stock-snapshot-all-trades'});
  if(i<K-60)continue;
  const s=old.rows[all.length],p=fixed.rows[all.length],n=Math.min(80,prefix.length),bound=Math.min(80,s.prefix);
  assert.equal(s.code,c);assert.equal(s.day,d);assert.equal(s.fail,fail);
  let first={six:s.six,fourteen:s.fourteen},second={six:p.six,fourteen:p.fourteen};
  if(n!==bound){
   const input={rows:prefix.slice(-n),stock:{code:c,name:b[0],price:b[5]/100}};
   first=before(input);second=n>=60?after(input):first;recalcs++;
  }else unchanged++;
  for(const k of keys)for(let j=0;j<first[k].length;j++){
   const id=k+'/'+old.summary.mapped[k][j].ref;
   if(first[k][j]!==s[k][j])note(additions,id+'/'+s[k][j]+first[k][j]);
   if(first[k][j]!==second[k][j])changed.push({code:c,date:d,id,actual:first[k][j],expected:second[k][j],prefix:n});
  }
  if(!first.six.includes('?'))note(enabled,'full');
  all.push({code:c,day:d,prefix:n,prior:s.prefix,fail,...first,after:second});
 }
 paths.push(errors);
 if(u%200===199)console.log(u+1);
}
const summary={archive:digest,panel:sha(path.join(D,'panel.json.gz')),patched:sha(path.join(D,'panel-trend.json.gz')),flags,additions,enabled,rows:all.length,recalcs,reused:unchanged,changedCells:changed.length,changedWindows:new Set(changed.map(r=>r.code+r.date)).size};
fs.writeFileSync(path.join(D,'warm-panel.json.gz'),z.gzipSync(JSON.stringify({summary,rows:all,changed,paths})));
fs.writeFileSync(path.join(O,'warm-panel.json'),JSON.stringify(summary,null,2)+'\n');
console.log(summary);
