import test from 'node:test';
import assert from 'node:assert/strict';
import {distinctDestinations,productRows,activeProduct,visibleProductRows} from '../public/nova/product-workspaces.mjs';
import {createReadingMode} from '../public/nova/ui.js';

test('all 17 canonical destinations survive for the owner only',()=>{
 assert.equal(productRows.length,17);
 for(const row of productRows)assert.equal(activeProduct(row[2],row[3])?.[0],row[0]);
 assert.equal(activeProduct('pulse','')?.[0],'home');
 assert.deepEqual(visibleProductRows('view'),[]);assert.equal(visibleProductRows('edit').length,17);
});
test('destination dedup keeps alias search and denies restricted destinations',()=>{
 const rows=[['策略','lab','strategies'],['旧策略别名','lab','strategies'],['安全','settings','security','edit']];
 assert.equal(distinctDestinations(rows,'view').length,0);
 assert.equal(distinctDestinations(rows,'edit',{query:'旧策略别名'})[0][0],'旧策略别名');
 assert.deepEqual(distinctDestinations(rows,'view',{query:'安全'}),[]);
 assert.equal(distinctDestinations(rows,'edit').length,2);
 const seen=new Set();assert.equal(distinctDestinations(rows,'edit',{seen}).length,2);assert.equal(distinctDestinations(rows,'edit',{seen}).length,0);
});
function fixture(){
 const nodes=[],host={contains:n=>n===host||nodes.includes(n),querySelectorAll:()=>nodes.filter(x=>x.marked)},make=(marked,open=false)=>({marked,open,matches:()=>marked,querySelectorAll:()=>[]});
 let notify,stopped=false;
 class Observer{constructor(fn){notify=fn;}observe(){}disconnect(){stopped=true;}}
 const abort=new AbortController(),marked=make(true,true),unmarked=make(false,true);nodes.push(marked,unmarked);
 const mode=createReadingMode(host,{signal:abort.signal,Observer});
 return {nodes,mode,marked,unmarked,abort,add(marked){const node=make(marked);nodes.push(node);notify([{addedNodes:[node]}]);return node;},get stopped(){return stopped;}};
}
test('ordinary/professional modes only change explicitly marked passive disclosures',()=>{
 const f=fixture();assert.equal(f.mode.mode,'plain');assert.equal(f.marked.open,false);assert.equal(f.unmarked.open,true);
 assert.equal(f.mode.setMode('professional'),true);assert.equal(f.marked.open,true);assert.equal(f.unmarked.open,true);
 assert.equal(f.mode.setMode('plain'),true);assert.equal(f.marked.open,false);assert.equal(f.nodes.length,2);
});
test('new passive sections respect selected mode, manual close survives unrelated mutation',()=>{
 const f=fixture();f.mode.setMode('professional');assert.equal(f.add(true).open,true);f.marked.open=false;f.add(false);assert.equal(f.marked.open,false);
 assert.equal(f.mode.setMode('invalid'),false);assert.equal(f.mode.mode,'professional');
});
test('end of authenticated session disconnects observer and prevents further mutations',()=>{
 const f=fixture();f.abort.abort();assert.equal(f.stopped,true);assert.equal(f.mode.setMode('professional'),false);assert.equal(f.marked.open,false);
});
