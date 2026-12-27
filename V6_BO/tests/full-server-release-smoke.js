'use strict';
const {spawn}=require('node:child_process');
const http=require('node:http');
const assert=require('node:assert/strict');
const path=require('node:path');
const net=require('node:net');
const fs=require('node:fs');
const os=require('node:os');
const crypto=require('node:crypto');
const offlineBoot=process.argv.includes('--offline-normal-boot');
const source=path.resolve(__dirname,'..');
// Metadata only: never read the source checkout's private configuration/accounts.
function sourceDataInventory(){
 const rows=[];
 function walk(full,relative){
  if(!fs.existsSync(full))return;
  const s=fs.lstatSync(full);rows.push([relative,s.mode,s.size,s.mtimeMs,s.isSymbolicLink()]);
  if(s.isDirectory()&&!s.isSymbolicLink())for(const name of fs.readdirSync(full).sort())walk(path.join(full,name),relative+'/'+name);
 }
 walk(path.join(source,'data'),'data');
 for(const name of fs.readdirSync(source).sort())if(name.endsWith('.json')&&name!=='package.json'&&name!=='package-lock.json')walk(path.join(source,name),name);
 return rows;
}
function isolatedFixture(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-full-server-smoke-'));
 try{
  // Copy executable/static assets and the two public source catalogs only.
  for(const name of ['src','scripts','strategies','public','package.json'])fs.cpSync(path.join(source,name),path.join(root,name),{recursive:true});
  for(const name of fs.readdirSync(source))if(name.endsWith('.js'))fs.copyFileSync(path.join(source,name),path.join(root,name));
  fs.mkdirSync(path.join(root,'config'));fs.mkdirSync(path.join(root,'tmp'));
  for(const name of ['data-source-catalog.json','six-photo-sources.json'])fs.copyFileSync(path.join(source,'config',name),path.join(root,'config',name));
  const account=password=>{const salt=crypto.randomBytes(16).toString('hex');return {salt,hash:crypto.scryptSync(password,salt,32).toString('hex'),devices:{}};};
  // Fixture-only credentials; the isolated server cannot read real accounts or call the network.
  const access=account('V6-FIXTURE-EDIT-ONLY-20261114');const device=crypto.randomBytes(32).toString('hex');
  access.devices[crypto.createHash('sha256').update(device).digest('hex')]={role:'edit',fp:'fixture-device-1'};
  fs.writeFileSync(path.join(root,'access.json'),JSON.stringify(access),{mode:0o600});
  const guard=path.join(root,'smoke-isolation.cjs'),violations=path.join(root,'isolation-violations.log');
  fs.writeFileSync(guard,`'use strict';
const fs=require('node:fs'),path=require('node:path'),{fileURLToPath}=require('node:url');
const root=${JSON.stringify(root)},source=${JSON.stringify(source)},log=${JSON.stringify(violations)},append=fs.appendFileSync.bind(fs);
const deny=kind=>{append(log,kind+'\\n');throw Error('isolated smoke denied '+kind);};
const full=v=>typeof v==='string'?path.resolve(v):Buffer.isBuffer(v)?path.resolve(v.toString()):v instanceof URL?fileURLToPath(v):null;
const inside=(p,base)=>p===base||p.startsWith(base+path.sep);
const read=v=>{const p=full(v);if(p&&inside(p,source))deny('source-checkout-read');};
const write=v=>{const p=full(v);if(p&&!inside(p,root))deny('write-outside-fixture');};
for(const name of ['readFileSync','readFile','createReadStream']){const old=fs[name];fs[name]=function(file,...args){read(file);return old.call(this,file,...args);};}
for(const name of ['openSync','open']){const old=fs[name];fs[name]=function(file,flags,...args){read(file);if(typeof flags==='number'?(flags&(fs.constants.O_WRONLY|fs.constants.O_RDWR|fs.constants.O_CREAT|fs.constants.O_TRUNC|fs.constants.O_APPEND)):!/^rs?$/.test(flags))write(file);return old.call(this,file,flags,...args);};}
for(const name of ['writeFileSync','writeFile','appendFileSync','appendFile','createWriteStream','mkdirSync','mkdir','rmSync','rm','rmdirSync','rmdir','unlinkSync','unlink','truncateSync','truncate','chmodSync','chmod','chownSync','chown','utimesSync','utimes']){const old=fs[name];fs[name]=function(file,...args){write(file);return old.call(this,file,...args);};}
for(const name of ['renameSync','rename','linkSync','link','symlinkSync','symlink','copyFileSync','copyFile']){const old=fs[name];fs[name]=function(from,to,...args){write(from);write(to);return old.call(this,from,to,...args);};}
if(!${offlineBoot}){
for(const name of ['node:http','node:https']){const m=require(name);m.request=m.get=()=>deny('outbound-'+name);}
const net=require('node:net');net.connect=net.createConnection=net.Socket.prototype.connect=()=>deny('outbound-socket');require('node:tls').connect=()=>deny('outbound-tls');
const dns=require('node:dns');for(const m of [dns,dns.promises])for(const name of Object.keys(m))if(/^(lookup|resolve|reverse)/.test(name)){
 const old=m[name];m[name]=function(...args){if(name==='lookup'&&['127.0.0.1','::1'].includes(args[0]))return old.apply(this,args);return deny('outbound-dns');};
}
global.fetch=()=>deny('outbound-fetch');const cp=require('node:child_process'),spawnSync=cp.spawnSync;
for(const name of ['spawn','exec','execSync','execFile','execFileSync','fork'])cp[name]=()=>deny('child-process');
// Existing account initialization needs the local kernel-lock helper, with a fixture-only descriptor.
cp.spawnSync=(command,args,options)=>{
 let file=null;try{file=fs.readlinkSync('/proc/self/fd/'+options?.stdio?.[3]);}catch{}
 if(command==='flock'&&JSON.stringify(args)==='["-n","3"]'&&file&&inside(file,root))return spawnSync('/usr/bin/flock',args,options);
 return deny('child-process');
};
}
`);
  return {root,guard,violations,device};
 }catch(error){fs.rmSync(root,{recursive:true,force:true});throw error;}
}
async function stop(child){
 // Normal initialization can start collectors. They share the fixture process group.
 if(offlineBoot && child?.pid){
  const exited=child.exitCode===null && child.signalCode===null ? new Promise(resolve=>child.once('exit',resolve)) : Promise.resolve();
  try{process.kill(-child.pid,'SIGKILL');}catch(error){if(error.code!=='ESRCH')throw error;}
  await exited;
  return;
 }
 if(!child||child.exitCode!==null||child.signalCode!==null)return;
 const exited=new Promise(resolve=>child.once('exit',resolve));child.kill('SIGTERM');
 let timer;await Promise.race([exited,new Promise(resolve=>{timer=setTimeout(resolve,1000);})]);clearTimeout(timer);
 if(child.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');await exited;}
}
async function port(){return new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});}
function get(port,url,headers={}){return new Promise((resolve,reject)=>{const req=http.get({hostname:'127.0.0.1',port,path:url,headers,timeout:1000},res=>{res.setEncoding('utf8');let b='';res.on('data',c=>b+=c);res.on('end',()=>resolve({status:res.statusCode,body:b,headers:res.headers}));});req.on('error',reject);req.on('timeout',()=>req.destroy(Error('timeout')));});}
(async()=>{
 const before=sourceDataInventory(),fixture=isolatedFixture();let child,logs='',startError;
 try {
  const p=await port();
  // Do not inherit credentials, NODE_OPTIONS or configured paths to real data.
  const env={PATH:'/usr/bin:/bin',HOME:fixture.root,TZ:'UTC',LANG:'C.UTF-8',TMPDIR:path.join(fixture.root,'tmp'),PORT:String(p),HOST:'127.0.0.1',QD_CLOUD:'1',V6_ORDER_ACCOUNTS_DIR:path.join(fixture.root,'data','order-accounts')};
  const args=['--require',fixture.guard,'server.js'];
  let command=process.execPath;
  if(offlineBoot){
    command='/usr/bin/python3';
    args.unshift(path.join(__dirname,'helpers','deny-network-connect.py'),process.execPath);
  }else env.V6_ISOLATED_BOOT_SMOKE='1';
  child=spawn(command,args,{cwd:fixture.root,env,detached:offlineBoot,stdio:['ignore','pipe','pipe']});
  child.on('error',error=>{startError=error;});child.stdout.on('data',x=>logs+=x);child.stderr.on('data',x=>logs+=x);
  let ready=false;
  for(let i=0;i<60;i++){
   if(startError)throw startError;
   if(child.exitCode!==null)throw Error('server exited: '+logs.slice(-1500));
   try{const r=await get(p,'/api/lock/status');if(r.status===200){ready=true;break;}}catch{}
   await new Promise(r=>setTimeout(r,100));
  }
  assert.ok(ready,'完整 server.js 未在6秒内提供状态接口：'+logs.slice(-1000));
  const status=await get(p,'/api/lock/status');assert.equal(status.status,200);
  const parsed=JSON.parse(status.body);assert.ok(typeof parsed==='object');
  assert.ok(!Object.hasOwn(parsed,'devPwd')&&!Object.hasOwn(parsed,'viewPwd'));
  const index=await get(p,'/');assert.equal(index.status,200);assert.match(index.body,/<!doctype html|<html/i);
  for (const asset of ['/sw.js','/nova/tianshu-session.mjs','/nova/app.js','/nova/client.js','/nova/ui.js','/nova/market.js','/nova/market-evidence.js','/nova/close-review.js','/nova/tactics.js','/nova/fayo.css']) {
    const response=await get(p,asset);
    assert.equal(response.status,200,'release asset must be reachable: '+asset);
    assert.match(response.headers['cache-control'],/no-store/,'release asset must bypass the HTTP cache: '+asset);
  }
  const retired=await get(p,'/nova/data/close-review-20261120.js');
  assert.equal(retired.status,404,'retired hardcoded review asset cannot be served');
  const releaseVersion=JSON.parse(status.body).appVer;
  const nativeVersion=response=>response.body.match(/<meta\b[^>]*\bname=["']application-version["'][^>]*\bcontent=["']([^"']+)["']/i)?.[1];
  function nativeEntry(response,url){
    assert.equal(response.status,200,url+' must serve the current product');
    assert.match(response.headers['content-type'],/text\/html/,url+' must be HTML');
    assert.equal(nativeVersion(response),releaseVersion,url+' native HTML and authenticated service release must agree');
    assert.match(response.body,/绯曜\s+FAYO|FAYO\s*·/,url+' must identify the new product');
    assert.match(response.body,/<script\b[^>]*\btype=["']module["'][^>]*\bsrc=["']\/nova\/app\.js(?:\?[^"']*)?["']/i,url+' must load the independent native app');
    assert.match(response.body,/href=["']\/nova\/fayo\.css(?:\?[^"']*)?["']/i,url+' must use the independent native stylesheet');
    assert.doesNotMatch(response.body,/<iframe\b|\/assets\/(?:app|terminal-dashboard|unified-workspace|original-workspace)\.(?:js|css)/i,url+' must not silently return or embed the old interface');
  }
  const approvedTianshu=fs.readFileSync(path.join(source,'public','nova','tianshu.html'),'utf8');
  function formalEntry(response,url){
    assert.equal(response.status,200,url+' must serve the approved TianShu product');
    assert.match(response.headers['content-type'],/text\/html/,url+' must be HTML');
    assert.match(response.headers['cache-control'],/no-store/,url+' must bypass HTTP cache');
    assert.equal(nativeVersion(response),releaseVersion,url+' and authenticated service release must agree');
    assert.equal(response.body,approvedTianshu,url+' must serve the complete approved TianShu HTML');
    assert.doesNotMatch(response.body,/<iframe\b|\/assets\/(?:app|terminal-dashboard|unified-workspace|original-workspace)\.(?:js|css)/i,url+' must not embed a historical interface');
  }
  formalEntry(index,'/');
  nativeEntry(await get(p,'/nova/index.html'),'/nova/index.html');
  // The explicit authentication/recovery shell retains its native business map.
  // Formal aliases now serve the complete approved MUSE product instead.
  const nativeApp=await get(p,'/nova/app.js');
  const aliasSource=nativeApp.body.match(/\bconst\s+ALIASES\s*=\s*(\{[\s\S]*?\n\});/);
  assert.ok(aliasSource,'native client must publish a concrete entry-to-workspace map');
  const routes=new Map([...aliasSource[1].matchAll(/["']([^"']+)["']\s*:\s*\[\s*["']([^"']+)["']\s*,\s*["']([^"']+)["']\s*\]/g)].map(match=>[match[1],[match[2],match[3]]]));
  assert.match(nativeApp.body,/ALIASES\[location\.pathname\]/,'actual client route parsing must consume the entry map');
  for(const [url,target] of [
    ['/picks.html',['opportunities','quant']],
    ['/auction-picks.html',['opportunities','auction']],
    ['/reference-dashboard.html',['pulse','sectors']],
    ['/model-library.html',['lab','models']],
    ['/research.html',['lab','desk']],
  ]){
    formalEntry(await get(p,url),url);
    assert.deepEqual(routes.get(url),target,url+' must retain its native compatibility destination');
  }
  for(const url of ['/m','/index.html','/mobile.html','/v6-studio.html','/v6-matches.html','/v6-research.html','/v6-validation.html','/v6-paper.html','/v6-market-radar.html','/nova/'])formalEntry(await get(p,url),url);
  const workbookDenied=await get(p,'/api/research/import-workbook');
  assert.equal(JSON.parse(workbookDenied.body).locked,true,'Excel parser must require real authentication before spawning');
  const catalog=await get(p,'/assets/model-library-catalog.json');
  assert.equal(catalog.status,200);assert.match(catalog.headers['content-type'],/application\/json/);
  const publicModels=JSON.parse(catalog.body);assert.equal(publicModels.schemaVersion,1);assert.ok(publicModels.entries.length>24);assert.equal(publicModels.modelAPIsAdded,0);
  assert.equal(JSON.parse((await get(p,'/assets/not-public-config.json')).body).locked,true,'public catalog must not expose arbitrary JSON paths');
  const picksScript=await get(p,'/assets/picks-page.js');
  assert.equal(picksScript.status,200,'picks viewer script must be served');
  assert.match(picksScript.body,/clearProtectedResults/);
  // Recovery assets remain available for the historical frontend regression.
  // They are not the active product entry and do not certify the new frontend.
  for(const [url,expected] of [
    ['/assets/picks-periods.js','aggregate'],
    ['/assets/picks-three-k.js','loadOlder'],
    ['/assets/picks-three-k.css','.period-chart'],
  ]){
    const asset=await get(p,url);
    assert.equal(asset.status,200,'V6 service must serve '+url);
    assert.ok(asset.body.includes(expected),'Kline asset has unexpected or missing content '+url);
  }
  const auctionScript=await get(p,'/assets/auction-picks-page.js');
  assert.equal(auctionScript.status,200,'auction research page script must be served');
  assert.match(auctionScript.body,/\/api\/auction-resonance/);
  assert.match(auctionScript.body,/revoke\(\)/);
  // 真实 HTTP 越权回归：无开发者凭证不可列设备或撤权。
  const devices=await get(p,'/api/lock/devices');
  assert.equal(devices.status,200);
  const denied=JSON.parse(devices.body);
  assert.notEqual(denied.ok,true);
  assert.ok(!Array.isArray(denied.devices) && !Array.isArray(denied.items));
  const post=(url,data,headers={},timeout=1000)=>new Promise((resolve,reject)=>{
    const body=JSON.stringify(data),req=http.request({hostname:'127.0.0.1',port:p,path:url,method:'POST',headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),...headers},timeout},res=>{
      let b='';res.on('data',c=>b+=c);res.on('end',()=>resolve({status:res.statusCode,body:b}));
    });req.on('error',reject);req.on('timeout',()=>req.destroy(Error('timeout '+url)));req.end(body);
  });
  const revoke=await post('/api/lock/revoke',{id:'nonexistent',token:''});
  assert.notEqual(JSON.parse(revoke.body).ok,true);
  // Exercise the REAL password handler with a synthetic account in the isolated
  // copy. HTTP 200 without a valid role/token is not a successful login.
  const wrongLogin=await post('/api/lock/unlock',{password:'wrong-fixture-password',role:'auto',fp:'fixture-device-1'},{Authorization:'Bearer '+fixture.device});
  const wrong=JSON.parse(wrongLogin.body);
  assert.notEqual(wrong.ok,true,'wrong password granted an edit session');
  assert.equal(wrong.token,undefined);
  assert.equal(wrong.deviceToken,undefined);
  const goodLogin=await post('/api/lock/unlock',{password:'V6-FIXTURE-EDIT-ONLY-20261114',role:'auto',fp:'fixture-device-1',name:'CI synthetic only'},{Authorization:'Bearer '+fixture.device});
  const authenticated=JSON.parse(goodLogin.body);
  assert.equal(authenticated.ok,true,'isolated server rejected correct synthetic edit password');
  assert.equal(authenticated.role,'edit');
  assert.match(authenticated.token,/^[a-f0-9]{48}$/i,'successful login did not issue a short-lived session token');
  assert.ok(typeof authenticated.deviceToken==='string'&&authenticated.deviceToken.length>=16,
    'successful login did not issue an authorized device token');
  assert.ok(!goodLogin.body.includes('V6-FIXTURE-EDIT-ONLY-20261114'),'login response echoed plaintext password');
  assert.equal(JSON.parse((await post('/api/quote-cross-check?code=600001',{})).body).locked,true);
  assert.equal(JSON.parse((await get(p,'/api/stock-news-risk?code=600001')).body).locked,true);
  const headers={Authorization:'Bearer '+authenticated.token};
  const invalidReview='/api/close-review-evidence?date=2000-01-01';
  const reviewDenied=JSON.parse((await get(p,invalidReview)).body);
  assert.ok(reviewDenied.locked===true||reviewDenied.needAuth===true,'close evidence must require an authorized session');
  const reviewMissing=await get(p,invalidReview,headers);
  assert.equal(reviewMissing.status,404,'a non-current date cannot start a vendor request');

  const riskReply=await get(p,'/api/stock-news-risk?code=600001',headers),risk=JSON.parse(riskReply.body);
  assert.equal(risk.code,'600001');assert.equal(risk.status,'unknown');assert.equal(risk.canRecommend,false);
  assert.equal(riskReply.headers['cache-control'],'no-store');
  assert.equal(JSON.parse((await get(p,'/api/quote-cross-check?code=600001',headers)).body).ok,false,'GET must never contact providers');
  const missing=await get(p,'/nonexistent-test-asset-xyz');assert.ok([200,404].includes(missing.status));
  if(offlineBoot){
    formalEntry(await get(p,'/m'),'/m');
    const compared=JSON.parse((await post('/api/research/rule-comparison',{scores:{trendScore:80}},headers)).body);
    assert.equal(compared.ok,true);
    assert.equal(compared.analysis.rankingModified,false);
    assert.ok(compared.analysis.systems.gpt.some(strategy=>strategy.rules.some(rule=>rule.field==='trendScore'&&rule.status==='pass')));
    const failed=JSON.parse((await post('/api/research/live-market',{},headers,45000)).body);
    assert.equal(failed.ok,false);
    assert.equal(failed.verifiedLive,false);
    assert.match(failed.error,/行情获取失败|市场研究失败/);
    assert.ok(!failed.recentStructure,'离线采集失败不能产生新市场截面');
    assert.ok(child.exitCode===null,'正常启动路径应保持可用');
    console.log('PASS: 正常初始化、禁止出站连接、PC/手机共用服务、缺失证据保持未知');
  }
  console.log('PASS: 完整服务、16个天枢正式入口、原生认证/版本/兼容路由、恢复资产、404与真实鉴权拒绝/登录');
 } finally {
  await stop(child);
  const violations=fs.existsSync(fixture.violations)?fs.readFileSync(fixture.violations,'utf8'):'';
  fs.rmSync(fixture.root,{recursive:true,force:true});
  assert.equal(fs.existsSync(fixture.root),false,'temporary runtime directory must be removed');
  assert.deepEqual(sourceDataInventory(),before,'smoke must not create or modify source data/configuration files');
  assert.equal(violations,'','smoke attempted to read source private data, write outside temp, start a process or use egress: '+violations);
 }
 console.log('PASS: 临时副本与合成权限配置已清理，源目录数据清单保持一致');
})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
