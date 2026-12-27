// Local pure views only. No credentials, network, business writes or notification calls.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const root=path.resolve(process.argv[2],'V6_BO/public/nova');
const load=file=>import(pathToFileURL(path.join(root,file+'.mjs')));
const {decisionAccountReviewRows,reviewEnvelopeState}=await load('daily-pick-review');
const {selectionContextRows}=await load('phoenix-business-readouts');
const {createWorkspaceReader}=await import(pathToFileURL(path.join(root,'client.js')));
const board={day:'2026-12-25',cards:[{code:'600000'}]};
const section={schemaVersion:1,asOf:Date.parse('2026-12-25T15:10:00+08:00'),positions:{state:'observed',open:2},
 pool:{state:'empty',count:0,authoritative:true},notice:{state:'observed',window:3}};
const result=[];
function check(label,input,sectionShown,boardShown,status){
 const rows=new Map(decisionAccountReviewRows(input));
 const state=reviewEnvelopeState(input);
 const shown=[rows.has('确认成交持仓'),rows.has('当期入选'),state];
 const expected=[sectionShown,boardShown,status];
 result.push({label,shown,expected,match:expected.every((v,i)=>v===shown[i])});
 assert.match(rows.get('券商到账'),/未知/);
}
check('raw-section',{accountSummary:section,decisionCenter:board},true,true,'ok');
check('live-envelope',{accountSummary:{summary:section,ok:true},decisionCenter:{ok:true,...board}},true,true,'ok');
check('missing',{accountSummary:null,decisionCenter:null},false,false,'empty');
check('sibling-still-visible',{accountSummary:{ok:false,summary:section},decisionCenter:board,partialErrors:['account']},false,true,'stale');
check('unflagged-envelope',{accountSummary:{summary:section}},false,false,'empty');
for(const flag of [false,0,1,'false','true',null,{},[]]){
 const note=JSON.stringify(flag);
 check('account:'+note,{accountSummary:{ok:flag,summary:section}},false,false,'empty');
 check('nested:'+note,{accountSummary:{ok:true,summary:{ok:flag,...section}}},false,false,'empty');
 check('board:'+note,{decisionCenter:{ok:flag,...board}},false,false,'empty');
 const rows=selectionContextRows({ok:flag,day:'2026-12-25',coverage:{total:2}});
 result.push({label:'context:'+note,match:!JSON.stringify(rows).includes('2026-12-25')});
}
for(const key of ['locked','hidden','denied','needPassword']){
 check('inner-'+key,{accountSummary:{ok:true,summary:{[key]:true,...section}}},false,false,'empty');
 check('board-'+key,{decisionCenter:{[key]:true,...board}},false,false,'empty');
}
let accesses=0;
const cb=Object.defineProperty({...board},'ok',{get(){accesses++;return true}});
check('accessor',{decisionCenter:cb},false,false,'empty');
check('inherited',{decisionCenter:Object.assign(Object.create({ok:true}),board)},false,false,'empty');
result.push({label:'accessors-read',accesses,match:accesses===0});
// Real busy-reader off-network controls. Never call the browser's write transport.
const readerCases=[];
for(const [label,url,opts,status,expected] of [
 ['allow-listed GET','/api/research/workspace',{},503,2],
 ['export','/api/research/workspace?export=1',{},503,1],
 ['other read','/api/research/decision-pipeline',{},503,1],
 ['POST','/api/research/workspace',{method:'POST'},503,1],
 ['body','/api/research/workspace',{body:'{}'},503,1],
 ['no retry','/api/research/workspace',{retryWorkspaceBusy:false},503,1],
 ['unrelated status','/api/research/workspace',{},403,1],
 ['cancelled','/api/research/workspace',{},503,0]]){
 const stop=new AbortController();if(expected===0)stop.abort();
 const actual=stop.signal;let count=0;
 const reader=createWorkspaceReader(async (u,o)=>{
   assert.equal(url,u);assert.equal(o.signal,actual);count++;
   if(count===1)throw Object.assign(Error('controlled'),{status,body:{code:'WORKSPACE_BUSY'}});
   return {ok:true};
 });
 if(expected===2)assert.equal((await reader(url,opts,actual)).ok,true);
 else await assert.rejects(()=>reader(url,opts,actual),expected?{message:'controlled'}:{name:'AbortError'});
 assert.equal(count,expected);readerCases.push({label,count});
}
const view=fs.readFileSync(path.join(root,'tianshu.html'),'utf8');
const line=view.split('\n').find(t=>t.includes('var finished=kind==="ztpre"'));
assert.ok(line);
const {receiptOk}=await load('muse-wiring-state');
const finish=Function('kind','env','receiptOk',line+'\nreturn finished');
for(const [name,ingest,expected] of [['no-ingest',undefined,false],['no-flag',{},false],['nonboolean',{ok:'false'},false],['reject',{ok:false},false],['both',{ok:true},true]]){
 const shown=finish('ztpre',{data:{scan:{ok:true},ingest}},receiptOk);
 result.push({label:'ztpre:'+name,shown,expected,match:shown===expected});
}
const rejected=result.filter(t=>!t.match);
console.log(JSON.stringify({count:result.length,mismatch:rejected.length,result,readerCases},null,1));
if(process.argv.includes('--check'))assert.deepEqual(rejected,[]);
