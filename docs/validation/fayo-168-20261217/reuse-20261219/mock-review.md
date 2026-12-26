# 模拟数据与验收边界独立复核

检查了 #1148 `3c949197cfbdcb76255617f95a01ee3d6e798ddb` 与 #1149 `bdd59ad245a892566814d4c705272dbbc5cc30cd`。以下均在 Node 22.24.0 隔离环境使用离线样本。未调用行情网关、推送、交易或正式签收入口，未改两仓库文件。

## 结果和边界

| 路径 | 指定提交上的实测 | 风险 |
|---|---|---|
| #1148 原始行情 → 自选条件 | 单行或信封附带模拟标记，仍可产出“自选条件成立”事件 | 条件性 P0，后述修补版已拦截复现样本 |
| #1148 已标准化行情 → 自选条件 | 显式 simulated、mock、fixture、synthetic 与 quoteMode=replay 均被拦，replay=true 等别名可进入 | 与上一项共用底层修复 |
| #1149 离线 40 卡审查 | 已修复原始信封及拒绝路由证据串入问题，部分子路由和独立来源声明仍漏判 | 影响候选统计 |
| #1149 单字段派发 | FD134 的计数和展示可报 ok，统一形状仍为 partial，ok=false，签收增量 0 | 影响候选展示 |
| 正式签收、发信或实盘 | 本次未发现模拟样本通过正式签收的执行链，未验证实际发送、成交 | 无新增销账，不能将局部事件等同于正式信号或推送 |

## #1148 原始行情丢失禁止声明

在 `V6_BO/em.js`，`fetchBatchSnapshotEM` 原本从返回体提取 `data.diff`，`normalizeStock` 读取供应商字段和 f124 后创建 `canTrade:true` 的行情，沿用新鲜度生成 `canNotify`。若模拟或失败声明位于外层、data 或原始行，投影会丢掉它。全市场 `fetchAllStocksEM.recordPage` 也调用相同映射。行情接收后，原 `fetchBatchSnapshot` 的内部校验只能看到投影后的值。

`V6_BO/server.js` 约 7437–7505 行读取监控快照。在自选权限复核后调用 `src/core/watch-condition-alert.js` 的 `currentWatchInputs` 与 `watchConditionAlert`。后者以 `quoteUseEligibility(...).canNotify` 作为门槛。若事件存在，服务器按 `recordKind:'observation'` 冻结，持久化成功后可进入 `S.signals` 和提醒队列。本次探针执行至事件构造，后面的持久化、队列和发送仅做代码检查。未证明真实供应商返回过这种矛盾输入，也未发现候选页面能将手工样本写到这一供应商读链。

### 可复现的最小测试

仅用离线函数替代网络和次级供应商。保留原东财批量解析、时钟处理、主备调度与自选判定。命令需在相应版本的 V6_BO/tests 运行。

```bash
# 在 #1148 指定版本的 V6_BO/tests 下运行，沿用仓库测试的无网时钟和提供器隔离
{
  sed -e 's/fetchBatchSnapshotEM = fixturePrimary/get = fixturePrimary/' -e "/^test('/,\$d" batch-quote-publication.test.js
  cat <<'JS'
const {watchConditionAlert,currentWatchInputs}=require('../src/core/watch-condition-alert');
const item={code:'000001',condition:{direction:'above',price:9,approachDistance:1,expiresAt:start+60000}};
(async()=>{
  for(const marked of [false,true]){
    const raw={f12:item.code,f13:0,f14:'样本股份',f2:10,f3:0,f5:200,f6:200000,f124:start/1000};
    if(marked)raw.simulated=true;
    const read=async()=>({data:{diff:[raw]}});
    const h=harness({primary:read,rawEM:read,secondary:async()=>[]});
    const rows=await h.api.fetchBatchSnapshot([item.code],{monitor:true});
    const [w]=currentWatchInputs([item],[item],rows,[item.code]);
    const event=w&&watchConditionAlert(w.watched,w.quote,{now:start});
    console.log(marked,rows.length,rows[0]?.canNotify,event?.type||null);
  }
})();
JS
} | node
```

原提交两组均为 1 行、canNotify=true、“自选条件成立”。扩展探针把标记改为 `mock:true`、`fixture:true`、`quoteMode:'replay'`、`testSample:true`，或放在外层 `ok:false`，同样形成事件。直接给已标准化行情加 `testSample:true` 时，原来的 `quoteUseEligibility`、`quoteSnapshotFields` 再校验和 `baseQuoteEligibility` 都放行，但 em 批量已有对此标记的拒绝，事件未产生。原标准化行情加 `replay:true`、`status:'mock'`、`isSimulated:true`、`demo:true` 或 `real:false`，批量和事件均通过。

### 修补与再次验证

主代理修补版工作树中，`em.js` 对应 Git 对象 `fcc24cb8b294fb82d3adcd5b8a849e63e59b4a27`，`src/core/quote-observation-view.js` 对应 `6dc898ec45c5f4aa0d31a24d961312ca10a8a8bf`。东财原始层 `invalidSpotPayload` 检查信封、data 和逐行声明，`nonMarketQuote` 统一否决别名，拒绝信息可保留至投影再校验。正常样本结果不变，带标记样本均为 0 行、无自选事件。额外复测 `source:'mock'`、`status:'error'`、`env:'test'`、`isMock:true`、`isReplay:true`、`canNotify:'false'` 均被原始层拦截。

编辑期间六套测试首次跑出 192/193，失败项为新增的原始报价样本。待修补更新后该项独跑 1/1，重新运行六套得到 193/193，跳过与取消均为 0。

```bash
# V6_BO
node --test --test-concurrency=2 tests/{batch-quote-publication,quote-contract-integrity,fast-stock-watch-identity,em-request-budget,quant-quote-use-flag-types,quote-anomaly-intake}.test.js
```

已测范围是东财扁平原始字段、两级信封与已标准化行情。自定义嵌套对象 `snapshot:{mock:true}` 未纳入供应商契约，探针仍可得到事件。若新增返回嵌套快照的适配器，需要在解析该快照时显式传递禁止声明。没有标记的模拟数据也无法只靠字段检查识别，仍需供应商身份、权限、原始报文和盘中实测佐证。

## #1149 旧反例及遗漏

`V6_BO/public/nova/muse-real-cards-b.mjs` 的 `verifyRealCardsB` 现按信封检查并从 payloadCounted 读取证据路由。使用 `test/muse-real-cards-b.test.mjs` 的 `supply()`，校验时钟为样本 fetchedAt，正常样本原始 42、逐证据 38。根信封分别加 `status:'mock'`、`replay:true`、`demo:true`、`isSimulated:true`、`real:false` 或 `env:'test'` 均为 0/0。单独标记 `/api/state` 为 simulated 后为 22/22，单独标记 `/api/kline` 则为 33/29，拒绝的路由未出现在 fedRoutes 或对应卡证据里。

仍有两种局部遗漏。将 `supply().payloadByRoute['/api/analyze'].status` 或 `/api/search` 的 status 设为 mock，或仅把 `supply().provenance['/api/analyze'].source` 设为 mock，仍为 38。原因是 `muse-wiring-state.mjs:342` 的 `observationSimulated` 对非行情、非状态路由提前返回，且信封检查剔除了独立来源表。应让所有路由都检查显式模拟状态，并按当前路由核实其来源，避免任一异常项清空其他合法证据。

第二个反例只需交易日与一条模拟声明。在 #1149 的 V6_BO/test 下运行。

```bash
node --input-type=module <<'JS'
import {createLiveEntryMount} from '../public/nova/muse-live-entry.mjs';
const tradeDay='2026-12-18',now=Date.parse(tradeDay+'T14:00:00+08:00');
const mount=createLiveEntryMount({getSessionRole:()=> 'view',getCtx:()=>({now,tradeDay})});
const r=mount.dispatchLive('FD134',{fetchedByRoute:{
  '/api/state':{simulated:true,marketClock:{day:tradeDay}}
}});
console.log(r.countingVerdict,r.displayState,r.shape.state,r.ok,r.acceptance,r.signoffDelta);
JS
```

原提交结果为 `ok ok partial false not-formally-accepted 0`。同路径加 `ok:false` 则被拒绝。FD024、FD025 和 FD138 另有专用拦截，测试了带 mock 状态的路由，结果均 blocked。FD134 在 `muse-integration-hub.mjs:776` 调用 `muse-p2a-fdget158.mjs:259` 的 `extractField`，只检查 isRejectedOk。应按 spec.route 核对当前字段的数据来源，并保留未使用路由独立判断。单改 `muse-live-entry.mjs:85` 的路由展示不足以修复计数，335–342 行仍按原字段结果决定。

`verifyRealCardsB` 在候选批次脚本和测试中使用，`responseVerifiedCards` 与 `signoffDelta` 固定为 0，`canNotify`、`canTrade` 均为 false。单字段入口 `muse-live-entry.mjs:398` 同样返回 0，`muse-dispatch-truth.mjs:42` 将验收状态固定为 not-formally-accepted。因此不能以局部字段计数认定 40 卡正式通过，不能推断已经生成、发送或成交。


### #1149 修补复测

在上述 #1149 基础上，复测以下三个候选文件。哈希为 Git 文件对象 ID。

| V6_BO/public/nova 下的文件 | Git 对象 |
|---|---|
| muse-p2a-fdget158.mjs | 3589bed539fb6306b07b9a92003f16c672ac2b08 |
| muse-real-cards-b.mjs | 6f28689f00f558493d59db3e921666a5abe641ec |
| muse-wiring-state.mjs | a2e5039451970be9a40ffab5836362d629dae5c2 |

修补后 FD134 原样本和状态别名均为 rejected。另用 #1148 的 `session-index-feed.sinaIndices` 解析仓库既有指数样本，经 `dashboardView` 生成完整仪表盘投影，在无关路由 `/api/analyze` 注入 simulated=true，FD134 对无标记状态路由仍正常计数，当前路由带模拟声明则拒绝。FD138 指数时钟恰好 15 秒时 consumed，多 1 毫秒时 stale。

在卡片离线复核中，独立把 `/api/analyze`、`/api/search`、`/api/kline`、`/api/state` 的状态改为 mock，逐证据计数从 38 分别降为 30、33、29、22。仅在来源表标记 `/api/analyze` 为 mock，逐证据计数也降至 30。受影响路由均从 fedRoutes 排除。所有反例 `canTrade` 与 `canNotify` 均 false。八套测试 57/57 通过，无跳过或取消。

```bash
# V6_BO
node --test --test-concurrency=2 test/muse-{real-cards-b,card-tier-verify,kline-field-contract,fd138-dashboard,p2a-fdget158,live-entry,card-gap,central6-p3bc29-card-gap}.test.mjs
```

本次复核只支持上述候选修补与隔离回归结论。没有替代登录、授权行情、盘中实测或逐卡正式验收。
