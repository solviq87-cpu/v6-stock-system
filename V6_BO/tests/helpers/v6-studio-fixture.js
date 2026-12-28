'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function request(port,url,method='GET',body=null,token=''){
 return new Promise((resolve,reject)=>{
  // Date.now() may be frozen by market-time tests. Measure the real socket
  // phases without logging a URL, query, credentials or a response body.
  const started=process.hrtime.bigint();
  const elapsed=()=>Number((process.hrtime.bigint()-started)/1000000n);
  const phases={connectedMs:null,sentMs:null,headersMs:null,bytes:0};
  const data=body===null?'':JSON.stringify(body);
  // On Node 22 a reused socket may inherit a 4 s idle timeout from
  // Keep-Alive: timeout=5. Give each isolated request its own 5 s budget.
  const req=http.request({hostname:'127.0.0.1',port,path:url,method,timeout:5000,agent:false,
   headers:{...(data?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}:{}),...(token?{Authorization:'Bearer '+token}:{})}},res=>{
   phases.headersMs=elapsed();
   const chunks=[];res.on('data',b=>{phases.bytes+=b.length;chunks.push(Buffer.from(b));});res.on('end',()=>{const raw=Buffer.concat(chunks).toString('utf8');let body;try{body=JSON.parse(raw);}catch{}resolve({status:res.statusCode,body,raw,headers:res.headers});});
  });
  req.once('socket',socket=>{
   if(socket.connecting)socket.once('connect',()=>{phases.connectedMs=elapsed();});
   else phases.connectedMs=elapsed();
  });
  req.once('finish',()=>{phases.sentMs=elapsed();});
  req.once('error',reject);
  req.once('timeout',()=>{
   const phase=phases.connectedMs===null?'connect':phases.sentMs===null?'write':phases.headersMs===null?'headers':'body';
   const operation=url.split('?')[0]==='/api/research/evolution'?'evolution':'fixture';
   req.destroy(Error('studio fixture timeout '+JSON.stringify({operation,phase,elapsedMs:elapsed(),...phases})));
  });
  req.end(data);
 });
}
function adaptLegacyFrontendSource(source,legacyController){
 const versionDeclaration=/^const APP_VER = '([0-9]{8}[a-z]{2})';/gm;
 const serviceVersions=[...source.matchAll(versionDeclaration)],legacyVersions=[...legacyController.matchAll(versionDeclaration)];
 if(serviceVersions.length!==1)throw Error('legacy fixture service version declaration missing or ambiguous');
 if(legacyVersions.length!==1)throw Error('legacy fixture controller version declaration missing or ambiguous');
 const nativeEntries=/^  const fayoEntries = new Set\([^\n]+\);\r?\n  if \(fayoEntries\.has\(p\)\) p = '\/nova\/(?:index|tianshu)\.html';\r?\n/gm;
 if([...source.matchAll(nativeEntries)].length!==1)throw Error('legacy fixture native entry anchor missing or ambiguous');
 // In a temporary directory only, serve the named recovery pages with
 // their matching controller version. Leave API authorization intact.
 const archivedAssets=/if \(relative\.startsWith\('legacy\/'\) \|\| relative === 'assets\/app\.js' \|\| relative === 'nova\/muse-wiring-preview\.html' \|\|\s+relative\.endsWith\('\.html'\) && !relative\.startsWith\('nova\/'\)\)/g;
 if([...source.matchAll(archivedAssets)].length!==1)throw Error('legacy fixture archive anchor missing or ambiguous');
 return source.replace(versionDeclaration,`const APP_VER = '${legacyVersions[0][1]}';`)
  .replace(nativeEntries,"  if (p === '/') p = '/index.html';\n  if (p === '/m') p = '/mobile.html';\n")
  .replace(archivedAssets,guard=>`if (!/^(?:(?:index|mobile|research|v6-(?:studio|matches|research|validation|market-radar|paper))\\.html|assets\\/app\\.js)$/.test(relative) && (${guard.slice(4,-1)}))`);
}
// Keep the simulated browser's credential across restarts of its own temporary volume.
// The server still checks both the password and an actual pre-authorized device.
const knownDevices=new Map(), privateMailboxes=new Map();
async function createFixture({count=250,privateRoute=false,serverSource,legacyFrontend=false,clockFile,clockOffsetMs=0,privateSettingsDir,loginPassword,loginToken,defaultPhone,bootstrap=false,enrolled=[],seedDevices={},withQuoteClock=false,barEndAtLatestSession=false,extraGuard=''}={}){
 if(!Number.isSafeInteger(clockOffsetMs)||Math.abs(clockOffsetMs)>366*86400000||clockFile&&clockOffsetMs)throw Error('fixture clock configuration invalid');
 const root=path.resolve(__dirname,'../..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'v6-studio-'));
 for(const name of ['server.js','src','scripts','strategies','public','package.json','package-lock.json'])if(fs.existsSync(path.join(root,name)))fs.cpSync(path.join(root,name),path.join(tmp,name),{recursive:true});
 for(const name of fs.readdirSync(root))if(name.endsWith('.js')&&name!=='server.js')fs.copyFileSync(path.join(root,name),path.join(tmp,name));
 // Copy the public static dependencies needed by lineage, the calendar and the
 // research source manifest. Private/operator configuration never enters this fixture.
 const catalogDir=path.join(tmp,'config');fs.mkdirSync(catalogDir,{recursive:true});
 for(const name of ['close-membership-receipts.json','data-source-catalog.json','data-source-registry-2026.json','six-photo-sources.json','research-calendar-2026.json','public-model-comparison-20261114.json','deep-research-tasks.json','intelligence-center.json','open-model-library-20261114.json'])
  fs.copyFileSync(path.join(root,'config',name),path.join(catalogDir,name));
 // The installed pure catalog requires exactly these three public rule tables.
 // Keep the fixture's explicit allowlist; never copy private/operator config.
 const ruleCatalogDir=path.join(catalogDir,'push-rules');fs.mkdirSync(ruleCatalogDir,{recursive:true});
 for(const name of ['mandatory.v1.json','conditional-prohibited.v1.json','workflow-priority.v1.json'])
  fs.copyFileSync(path.join(root,'config','push-rules',name),path.join(ruleCatalogDir,name));

 const salt='studio-fixture-only-salt',password='studio-fixture-only-password';
 const viewerToken=crypto.randomBytes(32).toString('hex');
 const seededDevice=crypto.randomBytes(32).toString('hex');
 const seedDigest=crypto.createHash('sha256').update(seededDevice).digest('hex');
 const devices={...seedDevices,[seedDigest]:{role:'edit',fp:'studio-fixture-admin',name:'fixture-admin',ts:Date.now()}};
 // Additional devices are explicitly pre-enrolled for multi-client business tests.
 // New-device enrollment tests start empty and perform the private OTP exchange.
 const knownTokens=new Map();
 for(const fp of enrolled){
  const credential=crypto.randomBytes(32).toString('hex');
  knownTokens.set(fp,credential);
  devices[crypto.createHash('sha256').update(credential).digest('hex')]={role:'edit',fp,name:fp,ts:Date.now()};
 }
 // Deliberately retain a historical viewer credential for negative access checks.
 const view={salt,hash:crypto.scryptSync(password+'-viewer',salt,32).toString('hex'),devices:{[crypto.createHash('sha256').update(viewerToken).digest('hex')]:{role:'view',ts:Date.now()}}};
 let identity,privateHook='';
 if(privateRoute){
  if(bootstrap)throw Error('bootstrap has no pre-authorized private mailbox');
  const {preparePrincipalIdentity,preparePrivateChannelOwnerBinding}=require('../../src/server/assistant-principal-identity');
  const verifiedAt=(clockFile?Number(fs.readFileSync(clockFile,'utf8')):Date.now()+clockOffsetMs)-1000;
  const channelId=privateMailboxes.get(privateSettingsDir)??crypto.randomUUID();
  if(privateSettingsDir)privateMailboxes.set(privateSettingsDir,channelId);
  identity=preparePrincipalIdentity({},{verifiedAt,verify:()=>true,verifiedAction:'initial-setup'}).identity;
  const binding=preparePrivateChannelOwnerBinding(identity,{channelId,channelRevision:1,verifiedAt,verify:()=>true});
  privateHook=new URL('/open-apis/bot/v2/hook/'+channelId,'https://open.feishu.cn').href;
  fs.writeFileSync(path.join(tmp,'config.json'),JSON.stringify({feishuPrivateRevision:1,feishuPrivateOwnerBinding:binding}),{mode:0o600});
 }
 if(!bootstrap)fs.writeFileSync(path.join(tmp,'access.json'),JSON.stringify({salt,hash:crypto.scryptSync(password,salt,32).toString('hex'),devices,view,identity}));
 const setupToken=bootstrap?crypto.randomBytes(32).toString('hex'):'';
 const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
 const rows=Array.from({length:601},(_,i)=>({date:new Date(Date.parse(today)-(600-i)*86400000).toISOString().slice(0,10),
  open:10,high:10.6,low:9.9,close:i===600?10.4:10,volume:i===600?100000:200000,amount:2000000,pct:4,turnover:6}));
 const stocks=Array.from({length:count},(_,i)=>({code:String(600000+i),name:'隔离测试'+i,price:10.4,pct:4,turnover:6,floatCap:100e8,profitRatio:.8}));
 fs.writeFileSync(path.join(tmp,'studio-fixture.json'),JSON.stringify({rows,stocks}));
 const entry=path.join(tmp,'server.js'),original=serverSource??fs.readFileSync(entry,'utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 if(!original.includes(anchor))throw Error('studio fixture anchor missing');
 let fixtureSource=original;
 if(legacyFrontend){
  // Historical controllers remain recovery evidence. Remove the native entry
  // remapping only in this disposable server copy, never in production or the
  // default fixture used to verify the current FAYO product.
  fixtureSource=adaptLegacyFrontendSource(fixtureSource,fs.readFileSync(path.join(tmp,'public/assets/app.js'),'utf8'));
 }
 // Only the temporary server copy receives synthetic state. Production has no fixture endpoint.
 // Opt-in chart fixtures use the actual server calendar, including holidays.
 // Preserve count/OHLC and never relax klineRows' rejection of future sessions.
 const alignBars=barEndAtLatestSession?`const fixtureClock=new Date(Date.now()+28800000); let fixtureBarDay=latestTradeDate();
 if(fixtureBarDay===fixtureClock.toISOString().slice(0,10)&&fixtureClock.getUTCHours()*60+fixtureClock.getUTCMinutes()<570)
  fixtureBarDay=prevTradeDay(new Date(fixtureBarDay+'T12:00:00+08:00'));
 const fixtureBarShift=Date.parse(fixtureBarDay)-Date.parse(studioFixture.rows.at(-1).date);
 for(const bar of studioFixture.rows)bar.date=new Date(Date.parse(bar.date)+fixtureBarShift).toISOString().slice(0,10);`:'';
 fs.writeFileSync(entry,fixtureSource.replace(anchor,`const studioFixture = JSON.parse(fs.readFileSync(path.join(__dirname,'studio-fixture.json'),'utf8')); ${alignBars} S.stocks=studioFixture.stocks;
${withQuoteClock?"S.stocksAt=Date.now();for(const stock of S.stocks)Object.assign(stock,{quoteAt:Date.now()-1000,receivedAt:Date.now()-500,quoteSource:'tencent'});":""}
for (const stock of S.stocks) klineSet(stock.code,{code:stock.code,rows:studioFixture.rows${barEndAtLatestSession?',receivedAt:Date.now()':''}});\n`+anchor));
 const guard=path.join(tmp,'deny-external.cjs');
 fs.writeFileSync(guard,`for(const name of ['http','https']){const m=require(name);for(const key of ['request','get']){const original=m[key];m[key]=function(...args){const v=args[0],h=typeof v==='string'?new URL(v).hostname:v?.hostname||v?.host||'localhost';if(!['127.0.0.1','localhost','::1'].includes(h))throw Error('studio fixture denies external network');return original.apply(this,args);};}}const originalFetch=global.fetch;global.fetch=function(url,...args){if(!['127.0.0.1','localhost','::1'].includes(new URL(url).hostname))throw Error('studio fixture denies external fetch');return originalFetch(url,...args);};`);
 if(clockFile){fs.appendFileSync(guard,`\nconst TestDate=global.Date,testClockFile=${JSON.stringify(clockFile)};global.Date=class extends TestDate{constructor(...args){super(...(args.length?args:[Number(require('node:fs').readFileSync(testClockFile,'utf8'))]));}static now(){return Number(require('node:fs').readFileSync(testClockFile,'utf8'));}};`);}
 if(clockOffsetMs)fs.appendFileSync(guard,`\nconst ShiftDate=global.Date;global.Date=class extends ShiftDate{constructor(...args){super(...(args.length?args:[ShiftDate.now()+${clockOffsetMs}]));}static now(){return ShiftDate.now()+${clockOffsetMs};}};`);
 // The fixture may advance its clock by hours. Its simulated attempts
 // must never reserve supplier slots in the developer's real HOME.
 // Permit the real kernel account lock without exposing curl or other
 // host tools to the network-isolated child.
 const tools=path.join(tmp,'fixture-bin');
 fs.mkdirSync(tools,{mode:0o700});
 const flock=['/usr/bin/flock','/bin/flock'].find(file=>fs.existsSync(file));
 if(flock)fs.symlinkSync(flock,path.join(tools,'flock'));
 if(extraGuard)fs.appendFileSync(guard,'\n'+extraGuard);
 const sandbox={V6_MARKET_REQUEST_STATE_DIR:path.join(tmp,'market-requests'),PATH:tools};
 const child=spawn(process.execPath,['--require',guard,'server.js'],{cwd:tmp,env:{...process.env,...sandbox,V6_USER_SETTINGS_DIR:privateSettingsDir || tmp,QD_BOUND_PHONE:defaultPhone || '',V6_FEISHU_PRIVATE_WEBHOOK:privateHook,V6_FEISHU_PRIVATE_SECRET:'',PORT:'0',HOST:'127.0.0.1',QD_CLOUD:'1',V6_ISOLATED_BOOT_SMOKE:'1',V6_OPTIONAL_RESEARCH_FILE:'',V6_SIX_PHOTO_FILE:'',...(bootstrap?{QD_REQUIRE_SETUP_TOKEN:'1',QD_SETUP_TOKEN:setupToken}:{})},stdio:['ignore','pipe','pipe','ipc']});
 // Never probe an unused port and relinquish it before launching. Concurrent
 // jobs could otherwise hit the wrong service with a real owner login.
 let port;
 child.on('message',m=>{
  if(!port&&m?.type==='dashboard-listening'&&Number.isInteger(m.port)&&m.port>0&&m.port<=65535)port=m.port;
 });
 let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
 async function close(){child.kill('SIGTERM');if(child.exitCode===null&&child.signalCode===null)await Promise.race([new Promise(resolve=>child.once('exit',resolve)),wait(1200)]);if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');fs.rmSync(tmp,{recursive:true,force:true});}
 try{
  let ready=false,lastReadyError=null;for(let i=0;i<80;i++){if(child.exitCode!==null)throw Error('studio fixture exited '+logs.slice(-900));if(!port){await wait(100);continue;}try{await request(port,'/api/lock/status');ready=true;break;}catch(error){lastReadyError=error;}await wait(100);}
  if(!ready)throw Error('studio fixture not ready '+JSON.stringify({lastReadyError:lastReadyError?.message||null})+' '+logs.slice(-900));
  if(bootstrap)return {port,tmp,root,password,setupToken,request:(url,method='GET',body=null,tok='')=>request(port,url,method,body,tok),close,logs:()=>logs};
  const login=await request(port,'/api/lock/unlock','POST',{role:'edit',password:loginPassword || password,fp:'studio-fixture-admin',name:'fixture-admin'},loginToken??knownDevices.get(privateSettingsDir)??seededDevice);
  if(!login.body?.ok||!login.body.token)throw Error('studio fixture login failed');
  const token=login.body.token;
  if(privateSettingsDir)knownDevices.set(privateSettingsDir,login.body.deviceToken);
  knownTokens.set('studio-fixture-admin',login.body.deviceToken);
  async function relogin(fp='studio-fixture-admin',name=fp){
   if(!knownTokens.has(fp))throw Error('unknown fixture device: use a real private challenge to enroll first');
   const result=await request(port,'/api/lock/unlock','POST',{role:'edit',password:loginPassword || password,fp,name},knownTokens.get(fp));
   if(result.body?.ok && result.body.deviceToken){
    knownTokens.set(fp,result.body.deviceToken);
    if(privateSettingsDir && fp==='studio-fixture-admin')knownDevices.set(privateSettingsDir,result.body.deviceToken);
   }
   return result;
  }
  return {port,tmp,root,token,relogin,deviceToken:login.body.deviceToken,viewerToken,password,rows,stocks,request:(url,method='GET',body=null,tok=token)=>request(port,url,method,body,tok),
   scan:()=>request(port,'/api/quant-picks?board=all&max=50&force=1','GET',null,token),close,logs:()=>logs};
 }catch(e){await close();throw e;}
}
// Scanner/budget tests explicitly run in a reproducible open session. Closing
// tests keep the real policy and drive their own shared clock file instead.
async function createOpenFixture(options={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-open-clock-')),clockFile=path.join(dir,'clock');fs.writeFileSync(clockFile,String(Date.parse('2026-11-16T14:00:00+08:00')));
 try{const f=await createFixture({...options,clockFile}),close=f.close;f.close=async()=>{try{await close();}finally{fs.rmSync(dir,{recursive:true,force:true});}};return f;}catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e;}
}
module.exports={createFixture,createOpenFixture,request,adaptLegacyFrontendSource};
