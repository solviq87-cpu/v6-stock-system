'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const M=require('../myrules');
const {compareRuleSystems}=require('../src/strategy/rule-comparison');
const stock={code:'600001',name:'样本股份',price:90,floatCap:80e8,limitUpCount:0};
const bars=(close=i=>10)=>Array.from({length:61},(_,i)=>({date:new Date(Date.UTC(2026,8,1+i)).toISOString().slice(0,10),close:close(i),high:close(i)+.2,volume:100,pct:0}));
const input=rows=>({stock,rows});
const evaluate=(rows,cfg)=>M.evaluateOne(input(rows),cfg,{includePatternEvidence:true});
const pattern=(r,id)=>r.patternEvidence.patterns.find(p=>p.id==='fourteen/'+id);
const volumeBars=close=>{const rows=bars();rows[60]={...rows[60],close,high:Math.max(close,10.2),volume:180};return rows;};
test('opt-in original receipt cannot change any of the legacy native results',()=>{
 const rows=volumeBars(11),legacy=M.evaluateOne(input(rows)),{patternEvidence,...candidate}=evaluate(rows);
 a.deepEqual(candidate,legacy);a.equal(legacy.patternEvidence,undefined);
 a.equal(patternEvidence.patterns.length,4);a.equal(patternEvidence.barCount,61);a.equal(patternEvidence.inputEndDate,rows.at(-1).date);
});
test('actual native MA bull and channel can pass while glue branch fails',()=>{
 const r=evaluate(bars(i=>10+i));a.equal(r.items.find(x=>x.i===3).ok,true);
 a.equal(pattern(r,'ma-bull').status,'pass');a.equal(pattern(r,'ma-glue-break').status,'fail');a.equal(pattern(r,'rising-channel').status,'pass');
});
test('native volume boundary is inclusive but prior high breakout is strict',()=>{
 const yes=evaluate(volumeBars(11)),no=evaluate(volumeBars(10.2));
 a.equal(yes.items.find(x=>x.i===13).ok,true);a.equal(pattern(yes,'volume-left-peak').status,'pass');
 a.equal(pattern(yes,'volume-left-peak').observed.volumeRatio,1.8);
 a.equal(no.items.find(x=>x.i===13).ok,false);a.equal(pattern(no,'volume-left-peak').status,'fail');
 a.equal(pattern(no,'volume-left-peak').observed.close,10.2);
});
test('insufficient bars and malformed explicit threshold cannot become confirmed pattern evidence',()=>{
 const empty=evaluate([]);a.ok(empty.patternEvidence.patterns.every(x=>x.status==='unknown'));
 const cfg={volRatio:'1.8'},rows=volumeBars(11),legacy=M.evaluateOne(input(rows),cfg),r=evaluate(rows,cfg);
 a.equal(pattern(r,'volume-left-peak').status,'unknown');a.deepEqual(r.items,legacy.items);
});
test('existing comparison exposes original native pattern evidence without adding scoring rules',()=>{
 const rows=volumeBars(11),raw=evaluate(rows);
 const out=compareRuleSystems({pack:[],myrulesInput:input(rows)}).systems.fourteen;
 a.deepEqual(out.patternEvidence,raw.patternEvidence);a.equal(out.rules.length,14);
 a.equal(out.nativeHits,raw.hits);a.equal(out.patternEvidence.canTrade,false);a.equal(out.patternEvidence.verifiedLive,false);
});
