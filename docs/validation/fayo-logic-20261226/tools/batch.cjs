// Inject only isolated in-memory receipts, preserving the native controllers and session setup.
const fs=require('node:fs'),req=require('node:module').createRequire(process.cwd()+'/server.js');
const {createOpenFixture}=req('./tests/helpers/v6-studio-fixture');
const src=fs.readFileSync('server.js','utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
(async()=>{
let errors=0;
for(const mode of ['same','wrong-version','both-null','wrong-clock','foreign-day','missing']){
const f=await createOpenFixture({count:3,withQuoteClock:true,serverSource:src.replace(anchor,anchor+`
S.stocksVersion=${mode==='both-null'?'null':"'a'.repeat(64)"};
S.marketAcquisition=${mode==='missing'?'null':`{snapshotVersion:${mode==='wrong-version'?"'b'.repeat(64)":'S.stocksVersion'},publishedAt:Date.now()-${mode==='foreign-day'?86400000:0},stockSnapshotAt:S.stocksAt-${mode==='wrong-clock'?1:0},quoteGovernance:{fixtureCheck:true}}`};`)});
try{
for(const [role,token] of [['edit',f.token],['view',f.viewerToken]]){
for(const path of ['/api/state','/api/diag']){
 const {status,body}=await f.request(path,'GET',null,token);
 const acquisition=!!body?.marketAcquisition,governance=body?.marketQuoteGovernance?.fixtureCheck===true;
 const ok=status===200&&governance===(mode==='same')&&(path!=='/api/state'||acquisition===(mode==='same'));
 console.log(JSON.stringify({mode,role,path,status,acquisition,governance,ok}));if(!ok)errors++;
}
}
}finally{await f.close()}
}
process.exitCode=Number(!!errors)
})()
