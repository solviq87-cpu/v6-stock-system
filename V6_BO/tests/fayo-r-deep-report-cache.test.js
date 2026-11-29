'use strict';
// Compile the actual singleton functions, publication callback, both consumer
// expressions and original config revocation. No parallel cache implementation.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const helper=source.match(/function currentDeepResearchReport[\s\S]*?^}\nfunction rememberDeepResearchReport[\s\S]*?^}/m)?.[0]||'';
const writer=source.match(/onReport:(report=>rememberDeepResearchReport\(report\)|report=>\{[^\n]*_deepResearchReport=report;\})/)[1];
const readers=[...source.matchAll(/deepResearch:(currentDeepResearchReport\(now\)|currentDeepResearchReport\(Date\.now\(\)\)|!isReplica\(\)\?_deepResearchReport:null)/g)].map(r=>r[1]);
assert.equal(readers.length,2,'both original risk consumer sites are covered');
const save=source.match(/const saveCfg = \(\) => \{[\s\S]*?\n\};/)[0];
const T=Date.parse('2026-11-28T10:00:00+08:00');
const report=(revision=1,generatedAt=T)=>({mode:'fayo-deep-research',generatedAt,revision,replica:false,researchOnly:true,canTrade:false,canNotify:false,writesAccount:false,riskObservations:[]});
function fixture(){
 const x={S:{config:{pushRole:'primary'}},clock:T+10,CFG_FILE:'isolated-no-disk-write',atomicWrite:()=>true,userConfigStore:{persist:()=>1},_diskFail:()=>false,
  require:n=>{assert.equal(n,'./src/research/shortline-notice-scheduler');return require('../src/research/shortline-notice-scheduler');}};
 x.Date=class extends Date{static now(){return x.clock;}};x.isReplica=()=>x.S.config.pushRole==='replica';vm.createContext(x);
 vm.runInContext('let _deepResearchReport=null,_deepResearchReportAuthority=null;'+helper+'\n'+save+';this.save=saveCfg;this.accept='+writer+';this.readResearch=now=>('+readers[0]+');this.readApi=()=>('+readers[1]+');',x);
 x.publish=(value,at=T+10)=>{x.clock=at;x.accept(value);};
 x.reads=(at=T+10)=>{x.clock=at;return [x.readResearch(at),x.readApi()];};return x;
}
function same(x,value,at){for(const r of x.reads(at))assert.deepEqual(r,value);}
test('deep singleton normal primary publication reaches both original consumers',()=>{const x=fixture();same(x,null);const a=report();x.publish(a);same(x,a);});
test('deep singleton replica refuses publication without modifying account or notification permissions',()=>{const x=fixture();x.S.config.pushRole='replica';x.publish(report());same(x,null);});
test('deep singleton original saveCfg revoke then restore cannot revive a previously accepted cache',()=>{const x=fixture();x.publish(report());x.S.config.pushRole='replica';x.save();same(x,null);x.S.config.pushRole='primary';same(x,null);});
test('deep singleton new authority may accept a fresh report without inheriting the old owner version privilege',()=>{const x=fixture();x.publish(report(9));x.S.config.pushRole='replica';x.save();x.S.config.pushRole='primary';const a=report(1,T+1);x.publish(a);same(x,a);});
test('deep singleton equal-clock lower journal revision cannot replace the latest report in either consumer',()=>{const x=fixture(),a=report(2);x.publish(a);x.publish(report(1));same(x,a);});
test('deep singleton older knowledge time cannot replace a newer report even with higher journal revision',()=>{const x=fixture(),a=report(2,T+1);x.publish(a);x.publish(report(3,T));same(x,a);});
test('deep singleton same revision at a later knowledge time still refreshes normally',()=>{const x=fixture();x.publish(report(2));const a=report(2,T+1);x.publish(a);same(x,a);});
test('deep singleton neither consumer exposes a report later than its actual reader cutoff',()=>{const x=fixture();x.publish(report(2,T+2));same(x,null,T+1);});
test('deep singleton a report captured on replica cannot populate a newly promoted primary cache',()=>{const x=fixture(),a=report();a.replica=true;x.publish(a);same(x,null);});
