'use strict';
// Run the exact archived JSON responder unchanged and with the proposed one-hunk
// header correction in disposable loopback servers. Pure synthetic ASCII bodies.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),http=require('node:http'),zlib=require('node:zlib'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const sha=buffer=>crypto.createHash('sha256').update(buffer).digest('hex');
const patch=path.resolve(__dirname,'../patches/c37-cache.patch');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'c37-header-'));
const source=fs.readFileSync('server.js','utf8');
assert.equal(sha(source),'f578fef289f06e00642ceab9d01ce0556dc0084a6e1ee158af43c9a5350accd3');
const extract=body=>{
 const i=body.indexOf('function json(res, obj, req) {');
 const j=body.indexOf('\n}\n',i)+2;
 assert.ok(i>0&&j>i);
 return body.slice(i,j);
};
const result={sha:process.env.AUDIT_SHA,node:process.version,sourceSha:sha(source),patchSha:sha(fs.readFileSync(patch)),
 scope:'Only the isolated JSON responder and synthetic payloads. Native login and pick review evidence are in the related owner test. No change to user identity, roles, routes or notifications.',
 outbound:0,serverMutations:0};
const compressed=({size,encoding})=>size>1024&&encoding==='gzip';
async function run(body,changed){
 const js=extract(body),answer=vm.runInNewContext('('+js+')',{_gzipOn:true,_curReq:null,Buffer,zlib});
 const cases=[];
 for(const declared of [null,'no-store','private, no-store','Private, No-Store'])
 for(const size of [1024,1025])
 for(const encoding of ['identity','gzip'])cases.push({declared,size,encoding});
 const server=http.createServer((req,res)=>{
  const i=Number(req.url.slice(1));
  if(!Number.isInteger(i)||!cases[i]||req.method!=='GET'){res.writeHead(400);res.end();return}
  const c=cases[i];
  if(c.declared)res.setHeader('Cache-Control',c.declared);
  answer(res,'X'.repeat(c.size-2),req);
 });
 try{
  await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));
  const port=server.address().port;
  for(const [i,c]of cases.entries()){
   const out=await new Promise((resolve,reject)=>{
    const q=http.get({hostname:'127.0.0.1',port,path:'/'+i,headers:{'Accept-Encoding':c.encoding},agent:false},res=>{
      const chunks=[];
      res.on('data',b=>chunks.push(b));res.once('error',reject);
      res.on('end',()=>{
       const gzip=res.headers['content-encoding']==='gzip';
       const b=Buffer.concat(chunks);
       const unzipped=gzip?zlib.gunzipSync(b):b;
       resolve({code:res.statusCode,gzip,vary:res.headers.vary??null,
        policy:res.headers['cache-control']??null,exact:unzipped.length===c.size&&JSON.parse(unzipped)==='X'.repeat(c.size-2)});
      });
    });
    q.setTimeout(5000,()=>q.destroy(new Error('loopback timeout')));q.once('error',reject);
   });
   assert.equal(out.code,200);assert.ok(out.exact);
   assert.equal(out.gzip,compressed(c));
   const expectPrivate=/private/i.test(c.declared||'');
   const actualPrivate=/private/i.test(out.policy||'');
   const matches=expectPrivate===actualPrivate;
   if(compressed(c)){
    assert.equal(out.vary,'Accept-Encoding');
    assert.match(out.policy,/no-store/i);
    assert.equal(actualPrivate,!!(changed&&expectPrivate));
   }else assert.equal(out.policy,c.declared);
   c.out=out;c.matches=matches;
  }
 }finally{await new Promise(resolve=>server.close(resolve))}
 return {responderSHA:sha(js),cases,policiesPreserved:cases.filter(c=>c.matches).length};
}
(async()=>{
 try{
  assert.equal(result.sha,'3e29ad446a3b3f053d8090ed46a85015617723fe');
  const server=path.join(root,'V6_BO','server.js');
  fs.mkdirSync(path.dirname(server));
  fs.writeFileSync(server,source);
  execFileSync('git',['apply','--whitespace=error-all',patch],{cwd:root,
    env:{PATH:process.env.PATH,HOME:root,GIT_OPTIONAL_LOCKS:'0'},stdio:'pipe'});
  const next=fs.readFileSync(server,'utf8');
  assert.equal(next.replace(extract(next),extract(source)),source);
  result.baseline=await run(source,false);
  result.proposal=await run(next,true);
  assert.equal(result.baseline.policiesPreserved,14);
  assert.equal(result.proposal.policiesPreserved,16);
  console.log(JSON.stringify(result,null,2));
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})().catch(()=>{process.exitCode=1});
