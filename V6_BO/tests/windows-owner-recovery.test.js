'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const { randomBytes }=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const vm=require('node:vm');
const { createRequire }=require('node:module');
const { childEnvironment }=require('../deploy/windows-host/host-runtime');
const { sameOriginOk }=require('../src/server/request-security');
const { enroll }=require('../src/server/owner-recovery');

test('only the normal desktop child can redeem a local recovery key, once, on a direct loopback request',t=>{
  const file=path.resolve(__dirname,'../server.js');
  const source=fs.readFileSync(file,'utf8');
  const start=source.indexOf('function reserveOwnerRecovery('),end=source.indexOf('function invalidateSensitiveOtp(',start);
  assert.ok(start>0&&end>start);
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'owner-desktop-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const ACCESS_FILE=path.join(base,'access.json');
  const accessSecret={hash:randomBytes(32).toString('hex'),salt:randomBytes(16).toString('hex'),gen:5};
  fs.writeFileSync(ACCESS_FILE,JSON.stringify(accessSecret),{mode:0o600});
  const {code}=enroll(ACCESS_FILE,'reset-password');
  const env=childEnvironment({},8787,false);
  const smoke=childEnvironment({V6_WINDOWS_OWNER_RECOVERY:'1'},8787,true);
  assert.equal(smoke.V6_WINDOWS_OWNER_RECOVERY,undefined);
  const attempt=({environment=env,requestHeaders={},socket={},config={},key=code}={})=>{
    const S={config:{pushRole:'replica',syncUpstream:{enabled:false},...config}};
    const req={socket:{remoteAddress:'127.0.0.1',localAddress:'127.0.0.1',localPort:8787,...socket},
      headers:{host:'127.0.0.1:8787',origin:'http://127.0.0.1:8787',...requestHeaders}};
    const reserve=vm.runInNewContext(source.slice(start,end)+'\nreserveOwnerRecovery',
      {S,process:{env:environment},PORT:environment.PORT,HOST:environment.HOST,ACCESS_FILE,accessSecret,require:createRequire(file),
        isReplica:()=>S.config.pushRole==='replica',sameOriginOk});
    return reserve(key,'reset-password',req);
  };
  const ordinary={...env};delete ordinary.V6_WINDOWS_OWNER_RECOVERY;
  for(const environment of [ordinary,smoke,{...env,V6_USER_SETTINGS_DIR:''},{...env,V6_USER_SETTINGS_DIR:base},{...env,HOST:'0.0.0.0'},{...env,QD_PUBLIC_URL:'https://remote.invalid'},
    {...env,V6_ISOLATED_BOOT_SMOKE:'1'},{...env,QD_TRUSTED_PROXY_IPS:'127.0.0.1'}]){
    assert.equal(attempt({environment}),false);
  }
  for(const config of [{pushRole:'primary'},{syncUpstream:{enabled:true}},{syncUpstream:{}},{syncUpstream:{enabled:false,token:'configured'}}]){
    assert.equal(attempt({config}),false);
  }
  for(const socket of [{remoteAddress:'192.0.2.8'},{localAddress:'192.0.2.9'},{localPort:8790}])assert.equal(attempt({socket}),false);
  for(const requestHeaders of [{host:'wrong.invalid:8787'},{origin:'https://wrong.invalid'},{'sec-fetch-site':'cross-site'},
    {'x-forwarded-host':'127.0.0.1:8787'},{'x-real-ip':'127.0.0.1'},{'x-forwarded-for':'127.0.0.1'}, {forwarded:'for=127.0.0.1'}]){
    assert.equal(attempt({requestHeaders}),false);
  }
  assert.equal(attempt({key:'FYR1-'+randomBytes(32).toString('base64url')}),false);
  assert.ok(attempt());
  assert.equal(attempt(),false);
});
