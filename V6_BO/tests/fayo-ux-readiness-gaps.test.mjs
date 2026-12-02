import test from 'node:test';
import assert from 'node:assert/strict';
import gap from '../src/core/evidence-gap-ledger.js';
import {projectReadinessGaps,createEvidenceGapPanel} from '../public/nova/evidence-workbench.mjs';
const now=Date.parse('2026-12-01T10:00:00+08:00');
const fixture=(components,dependencies=[])=>({schemaVersion:1,protocol:'fayo-system-readiness-v1',asOf:now,instanceRole:'primary',components,dependencies,evidenceGapLedger:gap.buildEvidenceGapLedger({components,dependencies,asOf:now,replica:false}),readOnly:true,canTrade:false,canNotify:false,writesAccount:false});
test('original readiness ledger is joined without strengthening receipts or changing the source',()=>{
 const c=[{id:'quotes',label:'报价',status:'missing-data',reasonCodes:['QUOTE_SOURCE_CONFLICT'],missing:['原始报价冲突'],affects:['盘面']},{id:'history-financial',label:'财报',status:'unverified',reasonCodes:['FINANCIAL_ARCHIVE_VALIDATION_PENDING']},{id:'ok',label:'已有回执',status:'normal'}];
 const d=[{id:'actual-notification-delivery',ready:false,missing:['实际设备回执']}],r=fixture(c,d),before=JSON.stringify(r),v=projectReadinessGaps(r,now);
 assert.equal(v.status,'observed');assert.equal(v.rows.length,3);assert.equal(v.normal.length,1);
 assert.ok(v.rows.some(x=>x.kind==='conflict'&&x.affects[0]==='盘面'));assert.ok(v.rows.some(x=>x.progress.includes('校验中')));
 assert.equal(JSON.stringify(r),before);
});
test('bad coverage, identities, role, future time and dispatch flags fail closed',()=>{
 const r=fixture([{id:'quotes',status:'missing-data',reasonCodes:['DATA_GAP']}]),g=r.evidenceGapLedger;
 for(const patch of [{asOf:now+1},{instanceRole:'replica'},{evidenceGapLedger:{...g,rows:[],gapCount:0}},{evidenceGapLedger:{...g,rows:[{...g.rows[0],dispatchAllowed:true}]}}])
 assert.equal(projectReadinessGaps({...r,...patch},now).status,'unknown');
 assert.equal(projectReadinessGaps(null,now).status,'unknown');
});
test('bounded zero requires a valid original zero ledger',()=>{
 const v=projectReadinessGaps(fixture([{id:'quotes',status:'normal'}]),now);assert.equal(v.status,'observed');assert.equal(v.rows.length,0);assert.equal(v.normal.length,1);
});

class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.attributes={};this.listeners={};this.value='';this.text='';this.disabled=false;this.dataset={};}
 set textContent(v){this.text=v==null?'':String(v);this.children=[];}
 get textContent(){return this.text+this.children.map(c=>c.textContent).join('');}
 append(...c){this.children.push(...c.map(v=>v instanceof Element?v:Object.assign(new Element('#text'),{textContent:String(v)})));}
 replaceChildren(...c){this.text='';this.children=[];this.append(...c);}
 setAttribute(k,v){this.attributes[k]=String(v);}
 addEventListener(k,fn){this.listeners[k]=fn;}
}
const descendants=node=>[node,...node.children.flatMap(descendants)];
function panelFixture(report){
 let current=report,update,role='edit',refreshes=0;
 const ctx={get role(){return role;},get state(){return {systemReadiness:current};},onState(fn){update=fn;},refresh(){refreshes++;},navigate(){}};
 const node=createEvidenceGapPanel(ctx),button=label=>descendants(node).find(e=>e.tagName==='button'&&e.textContent===label);
 const click=label=>{const b=button(label);assert.ok(b);if(!b.disabled)b.listeners.click?.({currentTarget:b});};
 return {node,button,click,setRole(v){role=v;update();},get refreshes(){return refreshes;}};
}
test('rendered gap panel pages through the original list, does not auto-dispatch, and clears on role revocation',t=>{
 const previous={Node:globalThis.Node,document:globalThis.document};globalThis.Node=Element;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:value=>Object.assign(new Element('#text'),{textContent:String(value)})};
 t.after(()=>Object.assign(globalThis,previous));
 const report=fixture(Array.from({length:21},(_,i)=>({id:'task/x'+String(i).padStart(2,'0'),label:'缺口样本'+String(i).padStart(2,'0'),status:'missing-data',reasonCodes:['DATA_GAP'],missing:['原缺项']})));
 const f=panelFixture(report);
 assert.match(f.node.textContent,/缺口样本00/);assert.doesNotMatch(f.node.textContent,/缺口样本20/);
 assert.equal(f.refreshes,0);f.click('下一页缺口');assert.match(f.node.textContent,/缺口样本20/);assert.ok(f.button('下一页缺口').disabled);
 assert.equal(f.refreshes,0);f.click('读取最新状态');assert.equal(f.refreshes,1);
 f.setRole('view');assert.equal(f.node.textContent,'');
});
