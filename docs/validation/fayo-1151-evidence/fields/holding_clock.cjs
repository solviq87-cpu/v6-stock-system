'use strict';
// #168 MD36 C08 C09. Node 22, Linux, full local checkout. A new controlled
// replay of the claimed 18 -> 0, not a recovered pre-fix trace or live quotes.
// The historical "late-base" file already used the patched holdings module.
// Execute the original dependency sets only in disposable private directories.
const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs');
const {createRequire}=require('node:module'),{execFileSync}=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../../..'),risk=path.join(__dirname,'../risk');
const git=(...args)=>execFileSync('git',args,{cwd:root,maxBuffer:64*1024*1024});
const ref=id=>git('rev-parse','--verify',id+'^{commit}').toString().trim();
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const arrayHash=rows=>hash(JSON.stringify(rows));
const source='1ca78963efe390c02172ecdcc1ddbb24dc1d75ba';
const integrated='12b42c5e9fe94f49c4dd85123f5f25dd42e2b43d';
const parent=ref(integrated+'^'),candidate=ref('HEAD');
const fixtureBytes=git('show',integrated+':V6_BO/tests/fayo-holding-focus-cache.test.js');
const holdings=git('show',integrated+':V6_BO/holdings.js');
const fixtureText=fixtureBytes.toString(),end=fixtureText.indexOf('function unknown(');
assert.ok(end>0);
assert.equal(hash(fixtureBytes),'68c276dd171898b8365d93932cfad8155a3ccd8e33215e9d0e850e2ee8d4a22d');
const preserved={};
function retained(name,digest){
 const bytes=fs.readFileSync(path.join(risk,name));assert.equal(hash(bytes),digest);
 preserved[name]=digest;
 return JSON.parse(bytes);
}
const summary=retained('summary.json','444d351d5cb7c9eab13d5b9ba96fae29db7ebb4557e2aaf7983142a1a049809c');
const isolated=retained('late-base-complete.json','d51bde20545d3fdab28f4ce909328ac6509587c084bb2fe0a3b1bf082dddf5eb');
const combined=retained('late-combined-complete.json','54b9f019da49f651d825bad0aef7b5d86a681f62da2c74ad30881efeb60aeb17');
assert.equal(source,summary.baseline);assert.equal(hash(holdings),summary.holdingsSha);
const {producerMs:step,maxGapMs:gap}=summary.cadence.focus,window=summary.notifyWindowInclusiveMs;
assert.deepEqual([step,gap,window],[5000,10000,15000]);
const offsets=[step-1,step,step+1,gap,gap+1];
const marks=['absent','withdrawn','duplicates','conflict','feedStatus','expired'];
const grid=marks.flatMap(mark=>offsets.map(offset=>({mark,offset})));
assert.equal(grid.length,summary.clockCases);
for(const rows of [isolated,combined])assert.deepEqual(rows.map(({mark,offset})=>({mark,offset})),grid);

async function trial(base,ref,patch,expectedUrgent,comparison){
 const dir=fs.mkdtempSync(path.join(base,'trial-'));
 const files=git('archive',ref+':V6_BO','holdings.js','analysis.js','src','strategies','package.json','config');
 execFileSync('tar',['-xf','-','-C',dir],{input:files});
 if(patch)fs.writeFileSync(path.join(dir,'holdings.js'),holdings);
 const local=createRequire(path.join(dir,'tests','fayo-holding-focus-cache.test.js'));
 const fixture=Function('require',fixtureText.slice(0,end)+'\nreturn fixture;')(local);
 const rows=[];
 for(const {mark,offset} of grid){
  const {state,quote,focus,read}=fixture();
  // An old stop remains available to the ordinary fallback. A newer focus
  // receipt is absent, withdrawn, ambiguous, conflicting or already late.
  const old=quote({price:9});
  state.stocks.push(old);
  await focus([old]);
  state.now+=step;
  await focus({
   absent:[],withdrawn:[quote({withdrawn:true})],duplicates:[quote(),quote({price:9})],
   conflict:[quote({sourceConflict:true})],feedStatus:[quote({feedStatus:'withdrawn'})],
   expired:[quote({quoteAt:state.now-window-1})]
  }[mark]);
  state.now+=offset;
  const book=await read(),row=book.items[0];
  const data={mark,offset,age:row.quoteQuality.quoteAgeMs,live:row.quoteQuality.canNotify,
   price:row.price,status:book.valuationStatus,urgent:row.acts.some(a=>a.urgent),fetches:state.fetches};
  if(data.urgent){
   assert.equal(row.price,old.price);assert.equal(data.age,step+offset);
   assert.ok(row.acts.some(a=>a.type==='止损'&&a.urgent));
  }
  assert.equal(data.urgent,expectedUrgent>0&&offset>=step&&step+offset<=window);
  rows.push(data);
 }
 const urgent=rows.filter(r=>r.urgent).length;
 assert.equal(urgent,expectedUrgent);
 if(comparison)assert.deepEqual(rows,comparison);
 // A valid new stop is still observable. The fixture's send hook fails this
 // test if a read path attempts to dispatch the warning.
 const {quote,focus,read}=fixture();
 await focus([quote({price:9})]);
 const positive=(await read()).items[0];
 assert.ok(positive.acts.some(a=>a.urgent&&a.type==='止损'));
 return {ref,holdingsSha256:hash(fs.readFileSync(path.join(dir,'holdings.js'))),
  patchedModuleOnly:patch,samples:rows.length,urgent,live:rows.filter(r=>r.live).length,
  warningOffsets:offsets.filter(t=>rows.some(r=>r.offset===t&&r.urgent)),
  perMark:marks.map(m=>rows.filter(r=>r.mark===m&&r.urgent).length),
  newStopPreserved:true,retainedRowsMatched:comparison?.length??null,arraySha256:arrayHash(rows)};
}
async function main(){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-holding-clock-'));
 try{
  const tests={};
  tests.original=await trial(tmp,source,false,18);
  tests.parent=await trial(tmp,parent,false,18);
  tests.isolated=await trial(tmp,source,true,0,isolated);
  tests.integrated=await trial(tmp,integrated,false,0,combined);
  tests.candidate=await trial(tmp,candidate,false,0,combined);
  assert.equal(tests.original.urgent,summary.revivedAlertsBefore);
  assert.equal(tests.integrated.urgent,summary.revivedAlertsAfter);
  console.log(JSON.stringify({scope:'controlled-replay',node:process.version,liveCadenceVerified:false,
   recoveredOriginalBeforeTrace:false,dispatch:false,preserved,fixtureSha256:hash(fixtureBytes),
   marks,offsets,step,window,tests},null,2));
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e.name,e.message?.slice(0,180));process.exitCode=1;});
