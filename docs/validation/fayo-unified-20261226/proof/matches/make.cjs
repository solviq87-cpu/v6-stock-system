'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createV6MatchesSnapshotStore}=require(path.resolve('src/core/v6-matches-snapshot'));
const {quantUniverse}=require(path.resolve('src/core/candidate-scan-coverage'));
const dir=process.argv[2],file=path.join(dir,'data','v6-matches-display-snapshot.json');
fs.mkdirSync(path.dirname(file),{recursive:true});
const at=Date.parse('2026-11-16T13:00:00+08:00');
const items=Array.from({length:51},(_,i)=>({
 code:String(600001+i),name:'隔离标的'+i,sector:'测试板块',price:10+i/100,pct:1,score:40,
 hit:[{id:'1',text:'测试一'},{id:'2',text:'测试二'}],quoteAt:at-2,receivedAt:at-1,quoteSource:'tencent'
}));
const {counts}=quantUniverse([],at);
Object.assign(counts,{receivedRows:51,evaluated:51,stockSnapshotAt:at,stockSnapshotVersion:'f'.repeat(64)});
const store=createV6MatchesSnapshotStore({file});
const r=store.publish({items,asOf:at,totalScanned:51,board:'all',evidence:{hotSectorsReady:true,scanCoverage:counts}});
assert.equal(r.ok,true);assert.equal(createV6MatchesSnapshotStore({file}).page().totalStocks,51);
