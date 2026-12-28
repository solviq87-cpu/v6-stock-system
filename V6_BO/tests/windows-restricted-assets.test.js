'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { createHash } = require('node:crypto');
const { installedAssets } = require('../deploy/windows-host/safe-updater');

test('owner-only upgrade checks both restricted files and all served modules without publishing private content', async t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'wsl-asset-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const preview='/nova/muse-wiring-preview.html',metadata='/nova/package.json',entry='/nova/tianshu.html';
  const files={
    [entry]:'<!doctype html>',[metadata]:'{"type":"module"}',[preview]:'private preview',
    '/nova/start.js':'// module','/sw.js':'// worker','/manifest.json':'{}','/assets/model-library-catalog.json':'{}'
  };
  const put=(file,data)=>{
    const p=path.join(root,file);
    fs.mkdirSync(path.dirname(p),{recursive:true,mode:0o700});
    fs.writeFileSync(p,data,{mode:0o600});
  };
  const writePackage=()=>{
    const manifest=Object.entries(files).map(([url,data])=>{
      put('app/public'+url,data);
      return {path:'public'+url,sha256:createHash('sha256').update(data).digest('hex')};
    });
    put('source-manifest.json',JSON.stringify({files:manifest}));
  };
  writePackage();
  let expose='',invalid=false;
  const requested=new Set();
  const server=http.createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost').pathname;
    requested.add(url);
    if(url===preview && expose!==preview){res.writeHead(404,{'Cache-Control':'no-store'});return res.end();}
    if(url===metadata && expose!==metadata)return res.end(JSON.stringify({ok:false,locked:true,needPassword:true,reason:'none',msg:'locked',...(invalid?{extra:1}:{})}));
    res.end(files[url==='/'||url==='/m'?entry:url]);
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>new Promise(r=>server.close(r)));
  put('run/process.json',JSON.stringify({port:server.address().port}));
  const sha='1'.repeat(40);
  const run=()=>installedAssets(root,{sha},{runtime:{checkHost:async()=>({code:'running',health:true,sourceSha:sha})}});
  await run();
  for(const url of [preview,metadata,'/nova/start.js'])assert.ok(requested.has(url));
  expose=preview;await assert.rejects(run(),{code:'candidate-retired-preview-exposed'});
  expose=metadata;await assert.rejects(run(),{code:'candidate-module-metadata-exposed'});
  expose='';invalid=true;await assert.rejects(run(),{code:'candidate-module-metadata-exposed'});
  invalid=false;
  for(const url of [preview,metadata]){
    put('app/public'+url,'tampered');
    await assert.rejects(run(),{code:'candidate-package-hash-mismatch'});
    writePackage();
    files[entry]='<script src="'+url+'"></script>';writePackage();
    await assert.rejects(run(),{code:'candidate-links-private-resource'});
    files[entry]='<!doctype html>';writePackage();
  }
});
