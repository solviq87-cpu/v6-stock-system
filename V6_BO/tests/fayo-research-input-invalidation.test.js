'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
// Execute the actual native workbench function with a small DOM adapter; the
// accompanying browser gate exercises the same behavior through original HTTP.
function fixture(){
 const source=fs.readFileSync(require.resolve('../public/nova/research.js'),'utf8');
 const start=source.indexOf('function workbench('),end=source.indexOf('function importEvidence(',start);assert.ok(start>=0&&end>start);
 const node=(tag,text='')=>({tag,textContent:text,children:[],handlers:{},disabled:false,isConnected:true,matches:()=>false,querySelector:()=>null,contains(x){return this.children.includes(x);},setAttribute(){},append(...xs){this.children.push(...xs);},replaceChildren(...xs){this.children=xs;},get firstChild(){return this.children[0];},addEventListener(type,fn){this.handlers[type]=fn;}});
 const automatic=[];
 const context={n:node,toolbar:()=>node('toolbar'),box:()=>node('section'),append:(el,...xs)=>{el.append(...xs);return el;},btn:(label,run)=>Object.assign(node('button',label),{click:run}),renderReport:x=>x,onResearchRead:(_ctx,run,invalidate)=>automatic.push({run,invalidate})};
 vm.createContext(context);vm.runInContext(source.slice(start,end)+'\nthis.make=workbench;',context);
 const abort=new AbortController(),w=context.make({role:'edit',signal:abort.signal},'title','description');
 const edit=()=>w.body.handlers.input({target:{matches:()=>true}});return {w,edit,abort,automatic};
}
test('changing research input removes old result and allows a fresh equivalent result',async()=>{
 const {w,edit}=fixture(),result={value:0};const button=w.action('run',async()=>result);
 await button.click();assert.equal(w.output.firstChild,result);edit();assert.equal(w.output.firstChild,undefined);assert.match(w.status.textContent,/原结果已失效/);
 await button.click();assert.equal(w.output.firstChild,result);assert.equal(button.disabled,false);
});
test('nested replay controls keep their own report and lifecycle instead of erasing their host',async()=>{
 const {w}=fixture(),nested={matches:()=>true};w.output.replaceChildren(nested);
 w.body.handlers.input({target:nested});assert.equal(w.output.firstChild,nested);
 w.body.handlers.change({target:nested});assert.equal(w.output.firstChild,nested);
});
test('background research invalidation cannot discard an explicit custom research response',async()=>{
 const {w,automatic}=fixture();let resolve;const button=w.action('run',()=>new Promise(r=>resolve=r),{archive:'systems'});
 const pending=button.click();automatic[0].invalidate({domains:['research','model','risk']});resolve({value:'manual result'});await pending;
 assert.equal(w.output.firstChild?.value,'manual result');
});
test('an ordinary snapshot detecting a new research receipt preserves submitted custom inputs',async()=>{
 const {w,automatic}=fixture();let resolve;const button=w.action('run',()=>new Promise(r=>resolve=r),{archive:'systems'});
 const pending=button.click();automatic[0].invalidate({receiptOnlyResearchChange:true});resolve({value:'submitted inputs'});await pending;
 assert.equal(w.output.firstChild?.value,'submitted inputs');
});
test('background automatic reads do not supersede an in-flight explicit read',async()=>{
 const {w,automatic}=fixture();let resolve,calls=0;const button=w.action('read',()=>{calls++;return new Promise(r=>resolve=r);},{auto:true});
 const pending=button.click();automatic[0].invalidate({domains:['research']});await automatic[0].run({});assert.equal(calls,1);
 resolve({value:'explicit result'});await pending;assert.equal(w.output.firstChild?.value,'explicit result');
});
test('scoped delivery changes preserve edited manual research while the automatic card stays quiet',async()=>{
 const {w,automatic,edit}=fixture();let calls=0;edit();
 const button=w.action('read',async()=>{calls++;return {value:0};},{auto:true});
 await button.click();automatic[0].invalidate({domains:['push']});await automatic[0].run({});
 assert.equal(w.output.firstChild?.value,0);assert.equal(calls,1);
});
test('withdrawn evidence and unknown authority changes still invalidate an explicit pending result',async()=>{
 for(const meta of [{domains:['evidence','research','risk']},{}]){
  const {w,automatic}=fixture();let resolve;const button=w.action('run',()=>new Promise(r=>resolve=r),{archive:'systems'});
  const pending=button.click();automatic[0].invalidate(meta);resolve({value:'obsolete'});await pending;
  assert.equal(w.output.firstChild,undefined);assert.match(w.status.textContent,/原结果已失效/);
 }
});
test('input change excludes a late successful response and its exportable result',async()=>{
 const {w,edit}=fixture();let resolve;const button=w.action('run',()=>new Promise(r=>resolve=r));
 const pending=button.click();edit();resolve({value:'obsolete'});await pending;
 assert.equal(w.output.firstChild,undefined);assert.match(w.status.textContent,/原结果已失效/);assert.equal(button.disabled,false);
});
test('invalid new input cannot restore the previous result and leaving the pane clears evidence',async()=>{
 const {w,edit,abort}=fixture();let invalid=false;const button=w.action('run',async()=>{if(invalid)throw Error('invalid input');return {value:1};});
 await button.click();edit();invalid=true;await button.click();assert.equal(w.output.firstChild,undefined);assert.equal(w.status.textContent,'invalid input');
 invalid=false;await button.click();assert.ok(w.output.firstChild);abort.abort();assert.equal(w.output.firstChild,undefined);
});
