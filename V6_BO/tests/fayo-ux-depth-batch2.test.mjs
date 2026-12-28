import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createResearchReplay} from '../public/nova/evidence-workbench.mjs';
class El {
 constructor(tag){this.tagName=tag;this.children=[];this.attributes={};this.listeners={};this.dataset={};this.value='';this.text='';this.disabled=false;this.clientWidth=320;}
 set textContent(value){this.text=value==null?'':String(value);this.children=[];}get textContent(){return this.text+this.children.map(c=>c.textContent).join('');}
 append(...children){this.children.push(...children.map(child=>child instanceof El?child:Object.assign(new El('#text'),{textContent:String(child)})));}replaceChildren(...children){this.text='';this.children=[];this.append(...children);}
 setAttribute(k,v){this.attributes[k]=String(v);}addEventListener(k,fn){this.listeners[k]=fn;}
}
const walk=node=>[node,...node.children.flatMap(walk)];
const byButton=(node,label)=>walk(node).find(e=>e.tagName==='button'&&e.textContent===label);
const click=node=>{assert.ok(node);if(!node.disabled)return node.listeners.click?.({preventDefault(){}});};
test('all original replay markers remain reachable after the first 100',async t=>{
 const prior={Node:globalThis.Node,document:globalThis.document};globalThis.Node=El;
 globalThis.document={createElement:tag=>new El(tag),createElementNS:(_,tag)=>new El(tag),createTextNode:value=>Object.assign(new El('#text'),{textContent:String(value)})};
 t.after(()=>Object.assign(globalThis,prior));
 const asOf=Date.parse('2026-11-10T15:30:00+08:00'),flags={researchOnly:true,canTrade:false,canNotify:false,accountMutated:false,productionWeightsChanged:false},id='a'.repeat(64);
 const result={...flags,protocol:'fayo-evidence-replay-v1',window:14,from:'2026-10-28',to:'2026-11-10',scope:'historical-readonly',symbol:'600000',asOf,runId:id,rows:[{date:'2026-11-10'}],boards:[],selectedBoard:null,missing:[],markers:Array.from({length:201},(_,i)=>({...flags,kind:'news',at:asOf-1000,knownAt:asOf-500,ref:'marker-'+i,source:'isolated-source',detail:{title:'事件'+String(i).padStart(3,'0'),supportStatus:'retracted'}}))};
 const view=createResearchReplay({role:'edit',api:async()=>({ok:true,result})},{symbol:'600000',runId:id,asOf});
 await click(byButton(view,'读取联动回放'));click(byButton(view,'2026-11-10 证据'));
 assert.match(view.textContent,/事件000/);assert.doesNotMatch(view.textContent,/事件200/);
 assert.match(view.textContent,/已撤稿/);
 click(byButton(view,'下一页证据'));assert.match(view.textContent,/事件100/);
 click(byButton(view,'下一页证据'));assert.match(view.textContent,/事件200/);assert.equal(byButton(view,'下一页证据').disabled,true);
 click(byButton(view,'上一页证据'));assert.match(view.textContent,/事件100/);
});
test('missing counts and missing comparison are not expressed as confirmed zeros or negative outcomes',()=>{
 const read=name=>readFileSync(new URL('../public/nova/'+name,import.meta.url),'utf8');
 assert.match(read('evolution-view.js'),/rowCountText\(w\.trades\?\.rows\)/);
 assert.match(read('advanced-risk-view.js'),/historicalMeanAboveCash===false/);
 assert.match(read('advanced-risk-view.js'),/比较结果未知/);
});
