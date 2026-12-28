import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {receiptOk} from '../public/nova/muse-wiring-state.mjs';
import {matchScopeText,reconciledQuantStages} from '../public/nova/close-scan-panel.mjs';

const page=fs.readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
const start=page.indexOf('  function requestFailure('), end=page.indexOf('  /* live 请求',start);
assert.ok(start>0&&end>start);
const path='/api/quant-picks?board=all&max=50';
const read=vm.runInNewContext(page.slice(start,end)+';requestFailure',{
  CFG:{endpoints:{stock:'/api/analyze',opportunities:'/api/quant-picks',matches:'/api/v6/matches',paperLedger:'/api/paper/ledger',paper:'/api/paper',workspace:'/api/research/workspace'}},
  envelope:(data,status,error)=>({data,status,error}),matchScopeText,reconciledQuantStages,receiptOk
});
const result=(status,body,p=path)=>read({status,body},'测试读取',false,p,true);
test('C03 已评估为零不能把未判定显示成零命中，排除项仅在合计相符时解释',()=>{
  const scanCoverage={scope:'received-stock-rows',receivedRows:3,evaluated:0,missingHistory:2,invalidHistory:0,
    invalidIdentifiers:0,duplicateRows:0,ambiguousSymbols:0,invalidQuote:1,outsideBoard:0,
    excludedByPolicy:0,excludedOutsideListing:0,completeForScope:false,rule5:'not-evaluated'};
  const body={ok:false,status:'unavailable',completeForScope:false,count:null,items:[],totalScanned:0,scanCoverage};
  const env=result(200,body);
  assert.equal(env.error.code,'NOT_READY');
  assert.equal(env.data.count,null);
  assert.match(env.error.message,/收到 3 行，已评估 0 只.*无效报价 1 行.*日线缺失 2 只.*命中数未知/);
  for(const other of [{...scanCoverage,evaluated:1},{...scanCoverage,missingHistory:null},
    {...scanCoverage,receivedRows:2},null]){
    const problem=result(200,{...body,scanCoverage:other});
    assert.doesNotMatch(problem.error.message,/日线缺失|收到/);
    assert.equal(problem.error.allowDigest,false);
  }
});
test('C01/02/08/18/24/27 读取失败不借用服务错误码二次读取，无私密文本回显',()=>{
  for(const [status,body,code] of [
    [200,{ok:false},'REJECTED'],[200,null,'INVALID_RESPONSE'],[401,{readOnly:true},'LOCKED'],
    [200,{needAuth:true},'LOCKED'],[200,{locked:true,readOnly:true},'READ_ONLY'],
    [200,{hidden:true},'READ_ONLY'],[403,{},'READ_ONLY'],[405,{},'METHOD_NOT_ALLOWED'],[404,{},'NOT_FOUND'],
    [429,{},'RATE_LIMITED'],[500,{},'SERVICE_ERROR'],[409,{},'CONFLICT']]){
    const r=result(status,body&&{...body,error:'私人文本',code:'UNREACHABLE'});
    assert.equal(r.error.code,code);assert.equal(r.error.allowDigest,false);
    assert.doesNotMatch(JSON.stringify(r),/私人文本/);
  }
  const paper={ok:false,error:'模拟盘账务数据需要编辑权限'};
  assert.equal(result(200,paper,'/api/paper/ledger').error.code,'READ_ONLY');
  assert.equal(result(200,paper).error.code,'REJECTED');
  assert.equal(result(200,{ok:false,status:'snapshot-changed'}).data.status,'snapshot-changed');
  assert.equal(result(422,{code:'EMPTY_ARCHIVE'},'/api/research/workspace?view=archive').error.code,'EMPTY_ARCHIVE');
});
test('取消、超时、投影异常不产生摘要请求，保留离线与临时网关故障的降级路径',()=>{
  for(const name of ['AbortError','TimeoutError','TypeError']){
    for(const transport of [true,false]){
      const e=read({name},'行情',false,'/api/state',transport).error;
      assert.equal(e.allowDigest,transport&&name==='TypeError');
    }
  }
  for(const status of [502,503,504])assert.equal(result(status,{}).error.allowDigest,true);
  assert.equal(result(503,{needAuth:true}).error.allowDigest,false);
});
test('写入结果未确认、短信校验及用途保留原回执',()=>{
  const failed=read(new Error(),'保存',true);
  assert.equal(failed.error.code,'UNCONFIRMED');
  const otp=read({status:200,body:{ok:false,code:'OTP_REQUIRED',purpose:'test'}},'提交',true);
  assert.equal(otp.error.code,'OTP_REQUIRED');
  assert.equal(otp.error.purpose,'test');
});
test('全部命中凭原快照库区分未发布和损坏，拒绝使用错误正文或矛盾计数',async t=>{
  const {createV6MatchesSnapshotStore}=await import('../src/core/v6-matches-snapshot.js');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const dir=fs.mkdtempSync(join(tmpdir(),'fayo-matches-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'archive.json'),url='/api/v6/matches?limit=50';
  const empty=createV6MatchesSnapshotStore({file}).page();
  const err=result(200,empty,url);
  assert.equal(err.error.code,'NOT_READY');
  assert.equal(err.data.status,'not-ready');
  assert.equal(err.data.count,null);
  assert.match(err.error.message,/未发布.*命中数未知/);
  fs.writeFileSync(file,'{');
  const broken=createV6MatchesSnapshotStore({file,onError:()=>{}}).page();
  for(const suffix of ['', '&cursor=next']){
    const rejected=result(200,{...broken,error:'私密文件名'},url+suffix);
    assert.equal(rejected.error.code,'ARCHIVE_INVALID');
    assert.equal(rejected.error.allowDigest,false);
    assert.equal(rejected.data,null);
    assert.match(rejected.error.message,/原档.*校验/);
    assert.doesNotMatch(rejected.error.message,/未发布|私密文件名/);
  }
  for(const extra of [{scope:'other'},{items:[]},{count:0},{totalStocks:0},{archiveStatus:'restored'},{snapshotId:'bad'}])
    assert.equal(result(200,{...empty,...extra},url).error.code,'REJECTED');
  assert.equal(result(200,empty,path).error.code,'REJECTED');
  assert.equal(result(200,{...empty,hidden:true},url).error.code,'READ_ONLY');
  assert.equal(result(429,empty,url).error.code,'RATE_LIMITED');
  assert.equal(result(503,empty,url).error.code,'SERVICE_ERROR');
});
test('C19 个股数据缺失仅解释本股的原始拒读回执，不覆盖鉴权和历史批次错误',()=>{
  const body={ok:false,code:'003025',error:'暂无K线和可核验的行情'},url='/api/analyze?code=003025';
  const receipt=result(200,body,url);
  assert.equal(receipt.error.code,'NOT_READY');
  assert.match(receipt.error.message,/日线.*行情/);
  assert.equal(receipt.error.allowDigest,false);
  assert.equal(receipt.data,null);
  for(const [other,p] of [[{...body,code:'600000'},url],[{...body,error:'私密详情'},url],
    [body,url+'&date=2026-12-25'],[body,url+'&code=600000'],[body,'/api/stock-news-risk?code=003025']]){
    const failure=result(200,other,p);
    assert.equal(failure.error.code,'REJECTED');
    assert.doesNotMatch(failure.error.message,/私密详情|日线/);
  }
  assert.equal(result(401,body,url).error.code,'LOCKED');
  assert.equal(result(200,{...body,hidden:true},url).error.code,'READ_ONLY');
});
