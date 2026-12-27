// Re-execute the pinned, pure decision gates only. Sources require a local Git object database. No service starts.
'use strict'
const fs=require('node:fs'), C=require('node:crypto'),vm=require('node:vm'),p=require('node:path'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process')
const R=process.argv[2],D=process.argv[3],O=__dirname
const file=(k)=>fs.readFileSync(p.join(O,k)), sha=b=>C.createHash('sha256').update(b).digest('hex'), data=JSON.parse(file('inputs.json'))
const upstream=fs.readFileSync(p.join(D,'aa52/push-time.json'));assert.equal(sha(upstream),data.upstreamGitReceipts)
const meta=JSON.parse(upstream),git=(...args)=>execFileSync('git',['-C',R,...args],{maxBuffer:16<<20}),path=k=>'docs/validation/fayo-1149-'+k+'.json'
const get=k=>{const b=git('show',data.pin+':'+path(k));assert.equal(sha(b),data.sourceBytes[p.basename(path(k))]);return JSON.parse(b)}
const source=(ref,n='server.js')=>git('show',ref+':V6_BO/'+n).toString()
const proof=k=>{
 const {introduced:ref,sha256,knownNoLaterThanUTC}=meta[path(k)]
 git('merge-base','--is-ancestor',ref,data.pin)
 assert.equal(sha(git('show',ref+':'+path(k))),sha256);assert.equal(sha256,data.sourceBytes[p.basename(path(k))]);assert.equal(data.remoteUpper[k],Date.parse(knownNoLaterThanUTC))
 return {ref,sha256,knownNoLaterThanUTC}
}
const fn=(s,k)=>{const i=s.indexOf('function '+k+'(');assert(i>=0,k);const j=s.indexOf('\n}',i);assert(j>i,k);return s.slice(i,j+2)}
const decl=(s,k)=>{const i=s.indexOf('const '+k+' = ');assert(i>=0,k);return s.slice(i,s.indexOf(';',i)+1)}
const stamp=(s,k)=>({sha256:sha(fn(s,k)),line:s.slice(0,s.indexOf('function '+k+'(')).split('\n').length})
const outer=source(data.pin),relay=proof('relay-ranking'),auction=proof('auction199'),S=source(relay.ref),A=source(auction.ref)
const core='src/core/relay-close-review.js',history=source(relay.ref,core)
const functions=['boardHeight','computeMainlineFor','themeKeyOf','themeOfSec','themeStrengthOf','classifySectorRoles','isMainlineStock']
const constants=['ZT_INFER_PUSH_PROB','GEO_PREFIX','GEO_SUFFIX','GEO_BOARD_RE','BOARD_BLACKLIST','THEME_RULES']
const compare=(a,b,k)=>({commit:stamp(a,k),candidate:stamp(b,k),same:fn(a,k)===fn(b,k)})
const output={pin:data.pin,inputs:sha(file('inputs.json')),relay,auction,sources:{server:[sha(S),sha(A),sha(outer)],core:[sha(history),sha(source(data.pin,core))]},code:{rankRelayClose:compare(history,source(data.pin,core),'rankRelayClose'),auctionTrapOf:compare(A,outer,'auctionTrapOf')}}
for (const k of functions.concat('scanYiEr','scanLianbanRelay'))output.code[k]=compare(S,outer,k)
for(const k of ['scanYiEr','scanLianbanRelay']){
 const s=fn(S,k);assert.match(s,/if \(!_ml.ok\)/);assert.match(s,/useProb < ZT_INFER_PUSH_PROB/);assert.match(s,/b.fused - a.fused \|\| String\(a.code\).localeCompare\(String\(b.code\)\)/)
 assert.ok(s.includes(k==='scanYiEr'?'out.slice(0, 8)':'out.slice(0, 6)'))
}
const norm=fn(source(relay.ref,'src/core/limit-reason-evidence.js'),'normalizeDay')
const sandbox={require:id=>{if(id==='./src/core/limit-reason-evidence')return {normalizeDay:vm.runInNewContext('('+norm+')')};assert(['./src/core/quote-observation-view','./src/core/a-share-calendar'].includes(id));return {}}}
const env=vm.runInNewContext([...constants.map(k=>decl(S,k)),...functions.map(k=>fn(S,k)),fn(A,'auctionTrapOf'),'({computeMainlineFor,themeStrengthOf,themeOfSec,isMainlineStock,auctionTrapOf,ZT_INFER_PUSH_PROB})'].join('\n'),sandbox,{timeout:1000})
const q=get('relay-ranking').strategy, map=new Map(get('pool-review').pair.items.map(v=>[v.code,v]))
assert(q.historicalOnly&&!q.canNotify&&!q.canTrade&&!q.decisionUsable&&q.floor===env.ZT_INFER_PUSH_PROB)
assert.equal(q.decisions.length,50);assert(q.knownAt<=data.remoteUpper['relay-ranking']&&data.remoteUpper['relay-ranking']<Date.parse('2026-12-21T09:15:00+08:00'))
const state={ztDay:q.day,historicalOnly:true,stockIndex:new Map(),sectors:[],ztPool:q.decisions.map(x=>{
 const t=map.get(x.code);assert(t.kind==='sealed'&&t.limitUpDays===x.level&&t.breakCount===x.breakCount&&t.sealedFundsCny===x.sealAmount&&t.firstSealTime.replaceAll(':','')===x.firstSeal&&t.day===q.day)
 assert.equal(env.themeOfSec(t.industry),x.sector)
 return {code:x.code,sector:x.sector,limitUpCount:x.level,sealAmount:x.sealAmount,amount:x.amount}
})}
state.mainline=env.computeMainlineFor(state)
output.mainline=state.mainline.items.map(({sector,count,maxLb})=>({sector,count,maxLb}));output.floor=q.floor
const rows=[]
for(const [i,z] of state.ztPool.entries()){
 const x=q.decisions[i],strength=env.themeStrengthOf(z,{closedDay:q.day,state});assert.equal(strength.inflowSum,null)
 const gate=env.isMainlineStock(z,strength,state),best=env.isMainlineStock(z,{...strength,score:strength.score+10},state)
 const basis=!gate.ok?'sector':!Number.isFinite(x.score)?'unknown':x.score<q.floor?'floor':'ranked'
 const match=basis==='sector'?x.status==='excluded'&&x.reason===gate.reason:basis==='floor'?x.status==='excluded'&&x.reason==='未达原排序门槛':basis==='ranked'&&x.status==='ranked'&&x.reason.includes(gate.reason)
 rows.push({code:z.code,group:x.level===1?'first':'relay',basis,scoreWithoutFlow:strength.score,fundBoundRobust:gate.ok===best.ok,archivedScore:x.score??null,match})
}
for(const group of ['first','relay']){
 const r=rows.filter(x=>x.group===group&&x.basis==='ranked').sort((a,b)=>b.archivedScore-a.archivedScore||a.code.localeCompare(b.code))
 assert(r.length<(group==='first'?8:6));r.forEach((v,i)=>{v.replayedRank=i+1;assert.equal(q.decisions.find(x=>x.code===v.code).rank,v.replayedRank)})
}
output.gate={scope:'Original sector and score floor gates with archived score. Missing inflows left null. Plus ten points is a sensitivity bound for the sector gate only. No regeneration of the archived model score or live admission.',rows,matches:rows.filter(x=>x.match).length,robust:rows.filter(x=>x.fundBoundRobust).length}
const raw=get('auction199')
output.auctionRows=raw.rows.map(r=>{
 const t=r.ticks,price=t?.preClose,seq=t?.bars??[],hit=env.auctionTrapOf(t,price),clock=r.auctionSignalEvidence
 const tag=(h)=>h?'trap':'clear';let path=[],prefix=[]
 if(seq.length){
   for(let i=1;i<=seq.length;i++){
    const v=seq[i-1],flag=env.auctionTrapOf({...t,bars:seq.slice(0,i)},price).trap
    if(v.t>='09:20'){path.push(tag(flag));prefix.push({end:v.t,flag})}
   }
   const stamps=seq.map(x=>x.t)
   assert(stamps.every((s,i)=>!i||s>stamps[i-1]))
 }
 const quoteTime=new Date(clock.quoteAt+8*3600*1000).toISOString().slice(11,16)
 return {code:r.code,phase:clock.phase,quoteTime,barCount:seq.length,lastBar:seq.at(-1)?.t??null,canTestBothSides:!!path.length,firstHit:prefix.find(x=>x.flag)?.end??null,flips:path.slice(1).filter((x,i)=>x!==path[i]).length,native:r.trap,replayed:hit.trap,textEqual:r.trapWhy===hit.why,prefix}
})
output.note='A missing tick path returns false in the original helper. Treat it as unknown for measuring effectiveness. A minute label cannot prove when its high or last price became available.'
fs.writeFileSync(p.join(O,'lineage.json'),JSON.stringify(output,null,2)+'\n')
console.log(output.gate.matches,output.gate.robust,rows.filter(x=>!x.match||!x.fundBoundRobust).map(x=>x.code),output.auctionRows.map(x=>[x.code,x.firstHit,x.flips,x.native===x.replayed,x.textEqual,x.lastBar,x.quoteTime]))
