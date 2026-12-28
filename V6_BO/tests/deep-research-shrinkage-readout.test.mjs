import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {covarianceReadout} from '../public/nova/deep-research.js';
const require=createRequire(import.meta.url);
const {fromAlignedArchiveWindows}=require('../src/core/portfolio-covariance-diagnostics');
// Same minimal DOM harness as runtime-acceptance-view.test.mjs:1-19.
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attrs={};this.text='';this.listeners={};}
 replaceChildren(...nodes){this.children=nodes;this.text='';}
 addEventListener(name,handler){this.listeners[name]=handler;}
 dispatch(name){this.listeners[name]?.({currentTarget:this,target:this});}
 append(...nodes){this.children.push(...nodes);}
 setAttribute(key,value){this.attrs[key]=value;}
 get textContent(){return this.text+this.children.map(child=>child instanceof Element?child.textContent:String(child)).join(' ');}
 set textContent(value){this.text=String(value);this.children=[];}
}
function render(t,result){
 const saved={document:globalThis.document,Node:globalThis.Node};
 globalThis.Node=Element;globalThis.document={createElement:tag=>new Element(tag),createTextNode:text=>Object.assign(new Element('#text'),{textContent:text})};
 t.after(()=>{globalThis.document=saved.document;globalThis.Node=saved.Node;});
 return covarianceReadout(result,result.asOf);
}
function details(node,label){
 const found=[];
 const walk=x=>{if(!(x instanceof Element))return;if(x.tagName==='details'&&x.children[0]?.tagName==='summary'&&x.children[0].textContent===label)found.push(x);for(const c of x.children)walk(c);};
 walk(node);return found;
}
function diagnostics(){
 const dates=Array.from({length:21},(_,i)=>new Date(Date.UTC(2026,8,1+i)).toISOString().slice(0,10));
 return fromAlignedArchiveWindows({symbols:['600000','000001'],horizonDays:1,source:'explicit-aligned-test-archive',
  priceBasis:'unadjusted-with-explicit-entitlements',knownAt:Date.parse('2026-09-22T16:00:00+08:00'),asOf:Date.parse('2026-09-23T10:00:00+08:00'),
  windows:dates.slice(1).map((end,i)=>({start:dates[i],end,values:i%2?[.01,.02]:[-.01,-.02]}))});
}
const label='G06 收缩协方差研究对照（只读）';
function comparison(d){
 return {schemaVersion:1,status:'descriptive-aligned-history',assets:2,days:d.sampleCount,
  sampleFingerprint:d.sampleFingerprint,source:d.source,knownAt:d.knownAt,asOf:d.asOf,priceBasis:d.priceBasis,
  shrinkageIntensity:.375,rawPSD:false,shrunkPSD:true,smallSample:false,
  estimator:'ledoit-wolf-style-intensity-not-optimal',note:'原始样本协方差非正定，收缩后可分解；两者并列，风险结论以保守口径为准',
  researchOnly:true,canTrade:false,canNotify:false,weightsChanged:false,actualExecutionClaim:false,
  limitations:['不是 Ledoit–Wolf 最优强度估计，只是描述性强度对照','不认证权重，也不改原相关性、预测、组合权重或交易权限']};
}

test('usable diagnostics keep their original readout when shrinkageComparison is absent',t=>{
 const host=render(t,diagnostics()),text=host.textContent;
 assert.match(text,/共同成熟窗口数/);assert.match(text,/固定收缩强度对照/);assert.match(text,/原样本协方差与半正定诊断/);
 assert.match(text,/零阈值下行半协方差/);assert.doesNotMatch(text,/共同窗口协方差质量未知/);
 const block=details(host,label);assert.equal(block.length,1);
 assert.match(block[0].textContent,/收缩协方差研究对照未知/);
});

test('verified shrinkage comparison is read-only and avoids probability / optimality wording',t=>{
 const d=diagnostics(),sc=comparison(d),host=render(t,{...d,shrinkageComparison:sc});
 const text=host.textContent,block=details(host,label)[0].textContent;
 assert.match(text,/共同成熟窗口数/);assert.match(text,/固定收缩强度对照/,'original usable content still renders');
 assert.match(block,/收缩强度（描述性对照）/);assert.match(block,/0\.375/);
 assert.match(block,/原始样本半正定（PSD）\s*否/,'rawPSD:false is never written as PD');
 assert.match(block,/收缩后半正定（PSD）\s*是/);assert.match(block,/小样本提示/);
 assert.match(block,new RegExp(d.sampleFingerprint));assert.match(block,/研究备注/);
 assert.doesNotMatch(block,/概率|最优|胜率|上涨率/);
 assert.doesNotMatch(block,/正定（PD）/);
 assert.equal(d.comparisons.length,4,'the new block does not alter the four fixed-intensity comparisons');
});

test('tampered or unrelated shrinkage comparison stays unknown and keeps the original receipt reason',t=>{
 const d=diagnostics(),sc=comparison(d);
 for(const mutate of [x=>{x.sampleFingerprint='f'.repeat(64);},x=>{x.source='other-source';},x=>{x.knownAt=d.knownAt+1;},
  x=>{x.asOf=d.asOf+1;},x=>{x.priceBasis='qfq';},x=>{x.canTrade=true;},x=>{x.weightsChanged=true;},
  x=>{x.actualExecutionClaim=true;},x=>{x.researchOnly=false;},x=>{x.shrinkageIntensity=1.4;},
  x=>{x.shrinkageIntensity='0.375';},x=>{x.rawPSD='false';},x=>{x.shrunkPSD=null;},x=>{x.smallSample=1;},
  x=>{x.assets=3;},x=>{x.days=19;},x=>{x.estimator='ledoit-wolf-optimal';},x=>{delete x.limitations;}]){
  const changed=comparison(d);mutate(changed);changed.reason='shrinkage-estimate-unverified';
  const host=render(t,{...d,shrinkageComparison:changed}),block=details(host,label)[0].textContent;
  assert.match(block,/收缩协方差研究对照未知/);
  assert.match(block,/原回执原因：shrinkage-estimate-unverified/);
  assert.doesNotMatch(block,new RegExp(d.sampleFingerprint));
  assert.match(host.textContent,/固定收缩强度对照/);
 }
 const unknown=render(t,{...d,shrinkageComparison:{status:'unknown',reason:'incomplete-aligned-return-windows'}});
 assert.match(details(unknown,label)[0].textContent,/原回执原因：incomplete-aligned-return-windows/);
});
