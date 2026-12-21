# 东财日线恢复探测复核

关联 MD09、MD10、MD18。FAYO 基线 `3c949197cfbdcb76255617f95a01ee3d6e798ddb`，半开逻辑来自 `9deb846`，上游原理及许可见 [trace.csv](trace.csv) 日线恢复行。独立复核及修复均沿用本库代码。环境为 Node 22.24.0、模拟 HTTP、虚拟时钟，未访问外部行情、变更限频或新增数据授权。仅覆盖日线故障恢复，正式验收 0 项。

## 发现与修复

`V6_BO/em.js` 的 `_fetchKlineCore` 原本将除 `MARKET_RESTRICTED` 之外的所有异常送入 `_emKlineBad`。实际 `src/core/market-request-governor.js` 的 `run → item.reject` 会对尚未出站的本地拒绝打上 `rejectedBeforeStart`。半开探测遇到本地排队压力，根本没有收到供应商结果，却会再断 5 分钟。现排除此类未出站错误，保留 `rawGet` 已记录 `earlierDispatch` 的实际请求失败，仍由 `finally` 唤醒等待者，保留腾讯、同花顺各自预算。

|半开后注入条件|日线主源启动数|原冷却剩余|修复后剩余|结果|
|---|---:|---:|---:|---|
|同族已有 101 个任务，队列满，观察时刻 +1 ms|0|299999 ms|0|两只证券分别取到腾讯，压力解除后下次按需探测成功|
|同族已有 30 个任务，等待超过 30 秒，观察时刻 +30001 ms|0|299999 ms|0|同上，无等待泄漏|
|主源实际断连一次，300 ms 后重试因队满被拒，观察时刻 +301 ms|1|299999 ms|299999 ms|保留供应商失联证据，当次取腾讯|

在 `V6_BO` 运行 `node --test --test-name-pattern='local queue' tests/em-request-budget.test.js`。只加测试时 1 通过、2 失败，修复后三项全过。基线原预算测试 61/61。修复后运行 `node --test tests/em-request-budget.test.js tests/market-request-governor.test.js` 通过 111/111，含原并发、代码身份、日历缺口、限制传播等用例。

## 额外隔离复核

修复后由另一名供数审查者独立复查。断网重跑两套用例 111/111 通过，并以 8 只证券及同族 30 或 101 项占位重做排队到期、队满两种压力模拟。两种场景均未误断，下一单在夹具中实际启动主源请求。

- 新探测尚未返回时释放上一代成功回调，不能放行其他证券。新探测失败后，等待者逐只回退腾讯。反向释放旧失败回调，不增加已恢复一代的失败数。
- 299999 ms 不发主源，300000 ms 才尝试。首次 429 后依照 120 秒限制，119999 ms 没有再次尝试，到 120000 ms 才有新请求。腾讯空回应时同花顺可独立接续。
- 无回包时，单一逻辑探测沿用三次物理尝试，分别在 0、6300、12900 ms 启动。18900 ms 后才启动腾讯，4 只全部成功回退，最终在途数 0。此时长来自虚拟时钟且随机抖动为零，不能当作实盘延迟指标。
- **仍有边界。** 首次 10 只同时请求、持续空 HTTP 200 时，2 秒后第三次失败触发业务熔断。已在限频器排队的 7 次仍按预算发出，10 只均转腾讯。旧回调未延期，15.5 秒时冷却剩余 286.5 秒。单探测节省针对冷却后的下一批，不能推及首次故障风暴。此处与 HTTP 403/429 立即拒绝队列的供应商限制分开。

下列五项额外复核在 `V6_BO` 目录运行通过。仅在内存扩展已有夹具来模拟无响应、控制回调顺序。保留实际源选择、限频器及业务判定。

```bash
export EXTRA="$(cat <<'EXTRA'

test('redteam: old delayed success while new probe outstanding then real fail', async()=>{
  const h = fixture({respond:url => historyResponse(url)});
  vm.runInContext("const oldEM=fetchKlineEM, hold={};fetchKlineEM=async (...args)=>{const k=await oldEM(...args);return new Promise(resolve=>hold[args[0]]=valid=>resolve(valid?k:null))}",h.context);
  const a=h.api.fetchKline("000001",1);await h.advance(10);
  openEmCircuit(h);await h.advance(300000); const b=h.api.fetchKline("000002",1), c=h.api.fetchKline("000003",1);await h.advance(10);
  vm.runInContext("(hold['000001'])(true)",h.context);await h.advance(10);assert.equal((await a).src,'em');
  assert.equal(h.api.backoffStats().emKlineProbing,true);
  const d=h.api.fetchKline("000004",1);await h.advance(1500);
  assert.equal(emStarts(h).length,2);
  vm.runInContext("(hold['000002'])(false)",h.context);await h.advance(2000);
  assert.equal(h.api.backoffStats().emKlineDownLeft,298000);
  assert.deepEqual((await Promise.all([b,c,d])).map(k=>k.src),['tx','tx','tx']);
  assert.equal(h.api.inflightSize(),0);
});
test('redteam: late failed completion after genuine successful recovery', async()=>{
  const h=fixture({respond:url=>historyResponse(url)});
  vm.runInContext("const oldEM=fetchKlineEM, hold={};fetchKlineEM=async (...args)=>{const k=await oldEM(...args);return args[0]==='000001'?new Promise(resolve=>hold[args[0]]=()=>resolve(null)):k}",h.context);
  const a=h.api.fetchKline("000001",1);await h.advance(10);
  openEmCircuit(h);await h.advance(300000);const b=h.api.fetchKline("000002",1);await h.advance(500);
  assert.equal((await b).src,'em');assert.equal(h.api.emKlineDown(),false);
  vm.runInContext("(hold['000001'])()",h.context);await h.advance(10);
  assert.equal((await a).src,'tx');assert.equal(vm.runInContext("_emKlineFail",h.context),0);
  assert.equal(h.api.inflightSize(),0);
});
test('redteam: cooldown 299999/300000 with 429 + TX then THS', async()=>{
  const h=fixture({respond:url=>url.includes('eastmoney.com')?{status:429,headers:{'retry-after':'120'}}:url.includes('10jqka.com.cn')?{body:thsBars}:{body:'{}'}});
  openEmCircuit(h);await h.advance(299999);const a=h.api.fetchKline('000001',2);await h.advance(0);
  assert.equal((await a).src,'ths');assert.equal(emStarts(h).length,0);
  await h.advance(1);const b=h.api.fetchKline('000001',2);await h.advance(1500);
  assert.equal((await b).src,'ths');assert.equal(emStarts(h).length,1);
  await h.advance(118499);const c=h.api.fetchKline('000001',2);await h.advance(0);
  assert.equal((await c).src,'ths');assert.equal(emStarts(h).length,1);
  await h.advance(1);const d=h.api.fetchKline('000001',2);await h.advance(1500);
  assert.equal((await d).src,'ths');assert.equal(emStarts(h).length,2);
  assert.equal(h.api.inflightSize(),0);
});
test('redteam: physical timeout',async t=>{
  const h=fixture({respond:url=>url.includes('eastmoney.com')?{hang:true}:historyResponse(url)});
  openEmCircuit(h);await h.advance(300000);
  const probes=Array.from({length:4},(_,n)=>h.api.fetchKline('00000'+(n+1),2));
  await h.advance(18900);
  assert.deepEqual(emStarts(h).map(it=>it.at-300000),[0,6300,12900]);assert.equal(h.api.backoffStats().emKlineDownLeft,300000);
  console.log('timeout',emStarts(h).map(it=>it.at-300000),'tx starts',h.starts.filter(x=>x.url.includes('gtimg')).map(it=>it.at-300000),'cooldown',h.api.backoffStats().emKlineDownLeft,'probing',h.api.backoffStats().emKlineProbing);
  await h.advance(5000);
  console.log('fallback',(await Promise.all(probes)).map(x=>x.code+':'+x.src),h.api.inflightSize());
});
test('redteam: first wave',async t=>{
  const h=fixture({respond:url=>historyResponse(url,[])});
  const probes=Array.from({length:10},(_,n)=>h.api.fetchKline(String(n+1).padStart(6,'0'),2));
  await h.advance(2500);
  console.log('first',emStarts(h).length,'cooldown',h.api.backoffStats().emKlineDownLeft);
  await h.advance(13000);
  assert.equal(emStarts(h).length,10);assert.equal(h.api.backoffStats().emKlineDownLeft,286500);
  console.log('final',emStarts(h).length,'cooldown',h.api.backoffStats().emKlineDownLeft,'fallback',(await Promise.all(probes)).map(x=>x.src));
});
EXTRA
)"
node --test-name-pattern=redteam - <<'END'
const p=require.resolve('./tests/em-request-budget.test.js'),M=require('node:module'),o=new M(p,module);o.filename=p;o.paths=M._nodeModulePaths(require('node:path').dirname(p));o._compile(require('node:fs').readFileSync(p,'utf8').replace("if (input.error)","if(input.hang)return; if (input.error)").replace("return {api: context.module.exports","return {context,api: context.module.exports")+'\n'+process.env.EXTRA,p)
END
unset EXTRA
```
