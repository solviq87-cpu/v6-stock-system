import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderEvolution} from '../public/nova/evolution-view.js';

// Same minimal DOM/Element harness style as deep-research-shrinkage-readout.test.mjs:1-26,
// extended with the few query helpers renderEvolution() actually uses. No browser,
// no network, no archive and no privileged context: api() returns an isolated report.
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.attributes={};this.listeners={};this.dataset={};this.value='';this.text='';this.disabled=false;this.hidden=false;this.open=false;this.className='';this.isConnected=true;}
 append(...nodes){for(const n of nodes)if(n!=null&&n!==false)this.children.push(n instanceof Element?n:Object.assign(new Element('#text'),{textContent:String(n)}));}
 replaceChildren(...nodes){this.text='';this.children=[];this.append(...nodes);}
 setAttribute(key,value){this.attributes[key]=String(value);}
 getAttribute(key){return this.attributes[key]??null;}
 addEventListener(name,handler){(this.listeners[name]??=[]).push(handler);}
 removeEventListener(){}
 focus(){}setSelectionRange(){}contains(){return false;}matches(){return false;}remove(){}
 querySelectorAll(){return [];}
 get textContent(){return this.text+this.children.map(c=>c instanceof Element?c.textContent:String(c.textContent??c)).join('');}
 set textContent(value){this.text=value==null?'':String(value);this.children=[];}
 get childNodes(){return this.children;}
 get lastChild(){return this.children.at(-1);}
}
const all=node=>[node,...(node.children||[]).flatMap(all)];
const summaries=node=>all(node).filter(x=>x.tagName==='summary').map(x=>x.textContent);
const panels=node=>all(node).filter(x=>x.tagName==='details'&&x.children[0]?.tagName==='summary');
const LEGACY_IDS=['E04','E05','E06','E08','F01','F02','F04','F05','F08'];
const LEGACY_LABELS={E04:'缺失输入',E05:'冻结因子交互',E06:'跨窗口目标',E08:'分布外界限',F01:'伪事件对照',F02:'条件内排列',F04:'时序误差',F05:'同日配对',F08:'极端样本影响'};
const FLAGS={researchOnly:true,canTrain:false,canTrade:false,canNotify:false,productionWeightsChanged:false,autoPromotion:false,independentEffectVerified:false};
const item=taskId=>({taskId,status:'unknown',metrics:null,inputKnownAt:null,evidenceIds:[],reason:'original-common-cohorts-not-supplied',limits:['缺原共同候选，不填零。'],...FLAGS});
const items=ids=>ids.map(item);
const PANEL='研究校验、缺失与共同样本对照';
async function render(t,ids){
 const saved={Node:globalThis.Node,document:globalThis.document,requestAnimationFrame:globalThis.requestAnimationFrame,window:globalThis.window};
 globalThis.Node=Element;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:value=>Object.assign(new Element('#text'),{textContent:String(value)}),activeElement:null,scrollingElement:{scrollTop:0}};
 globalThis.requestAnimationFrame=()=>{};
 globalThis.window={scrollTo(){}};
 t.after(()=>Object.assign(globalThis,saved));
 const asOf=Date.now();
 const result={mode:'fayo-intelligence-evolution',code:'600001',asOf,workflow:{preferences:{revision:1,value:{}}},
  statistics:{diagnostics:{stage4Validation:{items:items(ids)}}}};
 const ctx={canEdit:true,signal:{aborted:false,addEventListener(){}},viewMemory:{},notify(){},navigate(){},api:async()=>({ok:true,result})};
 const root=renderEvolution(ctx);
 // renderEvolution() reads through queueMicrotask; let the original load settle.
 for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve));
 return root;
}
const validationPanel=root=>panels(root).find(x=>x.children[0].textContent===PANEL);

test('E03/E07 Chinese labels appear in the original stage4Validation panel exactly once',async t=>{
 const root=await render(t,[...LEGACY_IDS,'E03','E07']),panel=validationPanel(root);
 assert.ok(panel,'the original 研究校验、缺失与共同样本对照 panel is unchanged');
 const text=panel.textContent;
 assert.match(text,/E03 · 分组层级收缩 · 未知/);
 assert.match(text,/E07 · 样本权重三口径 · 未知/);
 assert.equal(summaries(panel).filter(x=>x.startsWith('E03 · ')).length,1);
 assert.equal(summaries(panel).filter(x=>x.startsWith('E07 · ')).length,1);
 assert.doesNotMatch(text,/undefined/,'the two new taskIds are mapped, not rendered as undefined');
 for(const [id,label] of Object.entries(LEGACY_LABELS))assert.equal(summaries(panel).filter(x=>x===id+' · '+label+' · 未知').length,1,id);
});

test('unknown readouts stay unknown and never become zeros or invented rates',async t=>{
 const root=await render(t,[...LEGACY_IDS,'E03','E07']),panel=validationPanel(root),text=panel.textContent;
 assert.match(text,/运行原诊断后读取。仅比较同一候选范围、版本、成本和成熟结果；缺少研究前提时保留未知，尚未认证样本外增益。/);
 assert.match(text,/样本外效果已认证\s*否/);
 for(const id of ['E03','E07']){
  const block=panels(panel).find(x=>x.children[0].textContent.startsWith(id+' · '));
  assert.ok(block,id);assert.match(block.textContent,/资料尚未满足本项研究前提；原策略与权限不受影响。/);
  assert.match(block.textContent,/original-common-cohorts-not-supplied/);
  assert.doesNotMatch(block.textContent,/0\.00%|成功率为 0|胜率 0|概率 0|已计算/);
 }
});

test('the nine original mappings and every other panel paragraph stay IDENTICAL',async t=>{
 const source=readFileSync(new URL('../public/nova/evolution-view.js',import.meta.url),'utf8');
 assert.match(source,/\({E03:'分组层级收缩',E04:'缺失输入',E05:'冻结因子交互',E06:'跨窗口目标',E07:'样本权重三口径',E08:'分布外界限',F01:'伪事件对照',F02:'条件内排列',F04:'时序误差',F05:'同日配对',F08:'极端样本影响'}\)\[item\.taskId\]/);
 assert.match(source,/\.\.\.arr\(\(diagnostics\|\|s\.diagnostics\)\?\.stage4Validation\?\.items\)\.map\(item=>details\(item\.taskId\+' · '/,'the original panel structure is retained');
 const control=await render(t,LEGACY_IDS),extended=await render(t,[...LEGACY_IDS,'E03','E07']);
 const a=validationPanel(control),b=validationPanel(extended);
 const itemSummaries=x=>summaries(x).filter(s=>/^[A-F]\d\d · /.test(s));
 assert.deepEqual(itemSummaries(a),itemSummaries(b).filter(x=>!x.startsWith('E03 · ')&&!x.startsWith('E07 · ')),'original nine summary texts are identical');
 const blocks=panel=>panels(panel).filter(x=>/^[A-F]\d\d · /.test(x.children[0]?.textContent||''));
 assert.equal(blocks(b).length,blocks(a).length+2);
 assert.deepEqual(blocks(a).map(x=>x.textContent),blocks(b).filter(x=>!x.children[0].textContent.startsWith('E03 · ')&&!x.children[0].textContent.startsWith('E07 · ')).map(x=>x.textContent));
 const muted=x=>all(x).filter(n=>n.tagName==='p'&&n.attributes?.class==='fy-muted').map(n=>n.textContent);
 assert.equal(muted(a)[0],muted(b)[0],'the original panel description paragraph is identical');
 assert.ok(muted(a).every(p=>muted(b).includes(p)),'no original muted paragraph text changed or disappeared');
 assert.equal((extended.textContent.match(/研究校验、缺失与共同样本对照/g)||[]).length,1);
});
