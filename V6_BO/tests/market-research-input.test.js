'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {marketResearchInput}=require('../src/server/market-research-input');
function run(body,query=''){
 const errors=[];
 const data=marketResearchInput(new URL('http://localhost/'+query),body,'local',(status,r)=>errors.push([status,r.ok]),8192);
 return {data,errors};
}
test('market and decision desk retain the exact score envelope and optional coverage',()=>{
 const input={scoreDate:'2024-02-29',scoreSource:'index',scores:{riskScore:0},minCoverage:1};
 assert.deepEqual(run(JSON.stringify(input),'?token=local'),{data:input,errors:[]});
 assert.deepEqual(run('{}'),{data:{},errors:[]});
});
test('malformed input fails before research, even with an otherwise valid score',()=>{
 for(const [body,query,status] of [['{}','?token=local&token=local',400],['{}','?token=other',400],
  ['{}','?now=1',400],['{"minCoverage":"1"}','',422],['{"scoreDate":"2026-02-29"}','',422],
  ['{"scores":{},"history":{}}','',400],['{"scoreSource":" "}','',422],['中'.repeat(2800),'',413]])
  assert.deepEqual(run(body,query),{data:null,errors:[[status,false]]});
});
