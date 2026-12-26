'use strict';
// Read a previously approved private COPY only. Never install, restart, sign or publish.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const vm=require('node:vm');
const patch=require('./fayo-gateway-authority-patch.cjs');
const prefix={
  'gateway.js':'2c0a323a096fd76499212219','mcp.js':'7603e1d602350abd8f6e172c',
  'guardian.js':'966c5375fad98ea862c13a73','guardian-proxy.js':'15bfdfcfcfc48701d3970e41',
  'dev-fetch.js':'d69bba6e3422c85d643cebb1','dev-package.js':'0aab2d8585014a06cb22dfeb',
  'ops-extended.js':'4f36a35cdf178daf0345e461','release-gates.js':'bfbd1993a194e8813c236c01'
};
const transforms={'gateway.js':patch.patchGatewaySource,'mcp.js':patch.patchMcpSource,
  'guardian.js':patch.patchGuardianSource,'guardian-proxy.js':patch.patchGuardianProxySource};
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function check(ok,why){if(!ok)throw Error(why)}
function read(file){
  check(fs.realpathSync(file)===file && fs.lstatSync(file).isFile(),'NOT_REGULAR');
  return fs.readFileSync(file);
}
function prepare(file,bytes){
  check(Object.hasOwn(prefix,file) && hash(bytes).startsWith(prefix[file]),'BASELINE_MISMATCH '+file);
  const source=bytes.toString('utf8');
  const stable=patch.patchStablePaths(source);
  const output=transforms[file]?transforms[file](stable):stable;
  check(!output.includes(patch.LEGACY_ARTIFACT) && output!==source,'UNPATCHED '+file);
  new vm.Script(output,{filename:file});
  return Buffer.from(output);
}
function stage(input,destination){
  const src=path.resolve(input),dest=path.resolve(destination);
  check(fs.realpathSync(src)===src && fs.statSync(src).isDirectory(),'NOT_A_COPY');
  check(![src,dest].some(p=>p==='/workspace/v6-fayo'||p.startsWith('/workspace/v6-fayo/')),'LIVE_ROOT_FORBIDDEN');
  const parent=path.dirname(dest);
  check(fs.realpathSync(parent)===parent && !(fs.statSync(parent).mode&0o077) &&
        !dest.startsWith(src+path.sep) && !fs.existsSync(dest),'PRIVATE_NEW_DESTINATION_REQUIRED');
  const gw=path.join(src,'deploy-gateway');
  check(hash(read(path.join(src,'server.js')))==='f6f8540ec638461bf2cc4011f520420b2159fb98cbd8915285ef2f2e1f322d96',
        'SERVER_BASELINE_MISMATCH');
  const moduleName='operator-authority.cjs';
  check(!fs.readdirSync(gw).includes(moduleName),'ALREADY_INSTALLED_REVIEW_DIFF');
  const before={},after={};
  for(const file of Object.keys(prefix)){
    before[file]=read(path.join(gw,file));
    after[file]=prepare(file,before[file]);
  }
  after[moduleName]=read(path.join(__dirname,'fayo-operator-authority.cjs'));
  new vm.Script(after[moduleName].toString());
  const manifest={format:1,productionAuthorized:false,rollbackRemoveOnlyIfMatching:moduleName,
                  before:{},after:{},taskBindingRequired:true};
  const work=fs.mkdtempSync(path.join(parent,'.private-stage-'));
  try {
    for(const [side,files] of Object.entries({before,after})){
      fs.mkdirSync(path.join(work,side),{mode:0o700});
      for(const [name,bytes] of Object.entries(files)){
        const target=path.join(work,side,name);
        fs.writeFileSync(target,bytes,{mode:0o600,flag:'wx'});
        const sha=hash(bytes);
        check(hash(read(target))===sha,'STAGING_READBACK');
        manifest[side][name]=sha;
      }
    }
    for(const [file,sha] of Object.entries(manifest.before)){
      check(hash(read(path.join(gw,file)))===sha,'SOURCE_DRIFT');
    }
    fs.writeFileSync(path.join(work,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{mode:0o600});
    fs.renameSync(work,dest);
    return manifest;
  }finally{fs.rmSync(work,{recursive:true,force:true})}
}
module.exports={prepare,stage};
if(require.main===module){
  try{
    check(process.argv.length===4,'usage: node authority-stage.cjs APPROVED_COPY PRIVATE_NEW_DIRECTORY');
    console.log(JSON.stringify(stage(...process.argv.slice(2)),null,2));
  }catch(err){console.error('STAGE_BLOCKED',err.code||err.message);process.exitCode=1}
}
