'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
// Execute the actual native workbench function with a small DOM adapter; the
// accompanying browser gate exercises the same behavior through original HTTP.
function fixture(){
 const source=fs.readFileSync(require.resolve('../public/nova/research.js'),'utf8');
 const start=source.indexOf('function workbench('),end=source.indexOf('function importEvidence(',start);assert.ok(start>=0&&end>start);
 const node=(tag,text='')=>({tag,textContent:text,children:[],handlers:{},disabled:false,setAttribute(){},append(...xs){this.children.push(...xs);},replaceChildren(...xs){this.children=xs;},get firstChild(){return this.children[0];},addEventListener(type,fn){this.handlers[type]=fn;}});
 const context={n:node,toolbar:()=>node('toolbar'),box:()=>node('section'),append:(el,...xs)=>{el.append(...xs);return el;},btn:(label,run)=>Object.assign(node('button',label),{click:run}),renderReport:x=>x};
 vm.createContext(context);vm.runInContext(source.slice(start,end)+'\nthis.make=workbench;',context);
 const abort=new AbortController(),w=context.make({role:'edit',signal:abort.signal},'title','description');
 const edit=()=>w.body.handlers.input({target:{matches:()=>true}});return {w,edit,abort};
}
test('changing research input removes old result and allows a fresh equivalent result',async()=>{
 const {w,edit}=fixture(),result={value:0};const button=w.action('run',async()=>result);
 await button.click();assert.equal(w.output.firstChild,result);edit();assert.equal(w.output.firstChild,undefined);assert.match(w.status.textContent,/原结果已失效/);
 await button.click();assert.equal(w.output.firstChild,result);assert.equal(button.disabled,false);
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
