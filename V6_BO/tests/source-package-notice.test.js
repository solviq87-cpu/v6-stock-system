'use strict';

// The original uploader, original single pushgov writer and actual producer
// guard run against disposable files. Only the final provider is isolated.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createRequire}=require('node:module');
const serverFile=path.resolve(__dirname,'../server.js'),requireServer=createRequire(serverFile);
const source=fs.readFileSync(process.env.FAYO_OPERATIONS_SERVER_SOURCE||serverFile,'utf8');
const NOW=Date.parse('2026-11-30T10:00:00+08:00');
function part(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);}
function fn(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}',a);return a<0?'':source.slice(a,b+2);}
const code=`const PUSH_GOV={day:'',total:0,codes:new Map()};
${part('const MOD_DAY_CAP = ','// 给面板看：')}
${fn('modDayRelease')}
${part('const PUSH_GOV_FILE = ','function govResetIfNewDay(')}
${fn('operationsNoticeGuard')}
${part('const SRCPKG_DIR = ','// ── 设备令牌「世代号」')}
return {ship:srcPkgShip,mods:_modDay,load:loadPushGov,document:()=>_pushGovPersistence.document};`;
function temp(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-srcpkg-notice-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}
function fixture(root){
  const h={now:NOW,revision:1,preferences:undefined,primary:true,private:true,authorized:true,
    fault:'',logs:[],calls:[],waits:[],result:{ok:true,status:'accepted'},holdBefore:false,holdReceipt:false};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[h.now]));}static now(){return h.now;}}
  const today=()=>new Date(h.now+28800000).toISOString().slice(0,10).replaceAll('-','');
  const io={...fs,fsyncSync(fd){if(h.fault==='sync')throw Error('isolated sync failure');return fs.fsyncSync(fd);}};
  const scopedRequire=name=>name==='./src/server/assistant-operations-producer'
    ? {createOperationsProducerGuard:options=>requireServer(name).createOperationsProducerGuard({...options,clock:()=>h.now})}:requireServer(name);
  const deps={require:scopedRequire,fs:io,path,crypto,Buffer,__dirname:root,Date:Clock,process:{env:{QD_PUBLIC_URL:'https://isolated.invalid'}},
    S:{fastinRepeat:new Map()},todayStr:today,isReplica:()=>!h.primary,privReady:()=>h.private,
    researchNoticeConfiguration:()=>({revision:h.revision,configured:h.preferences!==undefined,preferences:h.preferences}),
    atomicWrite(file,text){if(h.fault==='write')return false;fs.writeFileSync(file+'.tmp',text);fs.renameSync(file+'.tmp',file);return true;},
    pushedToday:re=>h.logs.some(row=>re.test(row.text)&&(/送达结果未知/.test(row.status)||row.status.startsWith('✅'))),
    pushLog:(status,text,extra)=>h.logs.push({status,text,extra}),feishuSecId:()=> 'isolated-private',
    feishuSecMask:()=> 'isolated',feishuChannel:()=>({secret:'',revision:1}),
    feishuProbe(id,secret,text,unused,beforeSend){
      return new Promise(resolve=>{
        const run=()=>{
          if(beforeSend&&beforeSend()!==true){resolve({ok:false,status:'rejected',msg:'未发送'});return;}
          h.calls.push({text,stored:fs.existsSync(path.join(root,'pushgov.json'))?JSON.parse(fs.readFileSync(path.join(root,'pushgov.json'),'utf8')):null});
          if(h.holdReceipt)h.waits.push(()=>resolve(h.result));else resolve(h.result);
        };
        if(h.holdBefore)h.waits.push(run);else run();
      });
    },console:{log(){},warn(){},error(){}}};
  Object.assign(h,new Function(...Object.keys(deps),code)(...Object.values(deps)));
  const zip=Buffer.alloc(2048,0);zip.write('PK');
  h.upload=()=>h.ship(zip.toString('base64'),'isolated-version','isolated.zip',()=>h.authorized);
  h.disk=()=>JSON.parse(fs.readFileSync(path.join(root,'pushgov.json'),'utf8'));
  return h;
}

test('saved ordinary operations preferences stop source-package notices without hiding the original upload',async t=>{
  const h=fixture(temp(t));h.preferences={enabled:true,categories:{operations:false}};
  const result=await h.upload();assert.equal(result.ok,true);assert.equal(result.sent,false);assert.equal(h.calls.length,0);
  assert.match(result.note,/暂停|设置/);assert.equal(h.mods.n.srcpkg||0,0);
});

test('source-package accepted receipt proves only gateway acceptance and reserves through the original writer before dispatch',async t=>{
  const h=fixture(temp(t)),result=await h.upload();
  assert.equal(result.sent,true);assert.equal(result.gatewayStatus,'accepted');assert.equal(result.receiverConfirmed,false);
  assert.equal(h.calls[0].stored.modDay.n.srcpkg,1);assert.equal(h.disk().modDay.n.srcpkg,1);
  assert.match(h.logs.at(-1).status,/网关已受理/);assert.equal(h.logs.at(-1).extra.detail,'accepted');
  assert.doesNotMatch(h.logs.at(-1).status,/已送达/);assert.doesNotMatch(h.calls[0].text,/已剔除/);
});

test('unknown and malformed gateway results keep the daily reservation across a fresh producer lifetime without display history',async t=>{
  for(const result of [{ok:false,status:'unknown',msg:'请求超时'},{ok:true},{ok:false},null]){
    const root=temp(t),h=fixture(root);h.result=result;
    const first=await h.upload();assert.equal(first.sent,false);assert.equal(first.gatewayStatus,'unknown');
    assert.equal(first.receiverConfirmed,false);assert.match(h.logs.at(-1).status,/送达结果未知/);
    const restarted=fixture(root),second=await restarted.upload();
    assert.equal(second.sent,false);assert.equal(restarted.calls.length,0);assert.equal(restarted.disk().modDay.n.srcpkg,1);
  }
});

test('simultaneous original uploads cannot both enter the private provider while the first request is in flight',async t=>{
  const h=fixture(temp(t));h.holdReceipt=true;
  const first=h.upload();assert.equal(h.calls.length,1);
  const second=h.upload(),requests=h.calls.length;
  for(const finish of h.waits.splice(0))finish();
  assert.equal((await second).sent,false);assert.equal(requests,1);
  assert.equal((await first).gatewayStatus,'accepted');
});

test('unconfirmed original quota writes or syncs prevent any outbound source-package request',async t=>{
  for(const fault of ['write','sync']){
    const h=fixture(temp(t));h.fault=fault;
    const result=await h.upload();assert.equal(result.sent,false);assert.equal(h.calls.length,0);
    assert.match(result.note,/持久|保存|记录/);
  }
});

test('only explicit rejection releases a current-day reservation for a subsequent authorized upload',async t=>{
  const h=fixture(temp(t));h.result={ok:false,status:'rejected',msg:'code=19021'};
  assert.equal((await h.upload()).gatewayStatus,'rejected');assert.equal(h.disk().modDay.n.srcpkg,0);
  h.result={ok:true,status:'accepted'};assert.equal((await h.upload()).gatewayStatus,'accepted');assert.equal(h.calls.length,2);
});

test('queued settings changes, request revocation and source replacement are rechecked at the actual private dispatch',async t=>{
  const mutations=[h=>{h.revision++;},h=>{h.preferences=undefined;h.revision++;},h=>{h.authorized=false;},h=>{
    const file=fs.readdirSync(path.join(h.root,'.srcpkg')).find(file=>file.endsWith('.zip'));
    fs.appendFileSync(path.join(h.root,'.srcpkg',file),'changed');
  }];
  for(const mutate of mutations){
    const root=temp(t),h=fixture(root);h.root=root;h.preferences={enabled:true};h.holdBefore=true;
    const waiting=h.upload();assert.equal(h.waits.length,1);mutate(h);h.waits.shift()();
    const result=await waiting;assert.equal(result.gatewayStatus,'rejected');assert.equal(h.calls.length,0);
    assert.equal(h.disk().modDay.n.srcpkg,0);
  }
});

test('a late rejection from the preceding day cannot release the new day reservation',async t=>{
  const h=fixture(temp(t));h.holdReceipt=true;
  const previous=h.upload();assert.equal(h.calls.length,1);const finishPrevious=h.waits.shift();
  h.now+=86400000;const current=h.upload();assert.equal(h.calls.length,2);const finishCurrent=h.waits.shift();
  h.result={ok:false,status:'rejected',msg:'code=19021'};finishPrevious();await previous;
  assert.equal(h.disk().modDay.n.srcpkg,1);
  h.result={ok:true,status:'accepted'};finishCurrent();await current;assert.equal(h.disk().modDay.n.srcpkg,1);
});
