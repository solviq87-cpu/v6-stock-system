# 规则归属台账接续：H01 / H02

日期：2026-11-30。工程基线 `d86d0c091960d4dcdcd569e5b60ad85913833a94`。规则来源为另一专项已固定的本地提交 `8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb`，规则版本 `2026-11-30.2`。本轮只读加载该固定规则及其隔离验收助手，未复制、安装或修改另一专项的规则目录。

## 本轮工程变化

- 目录规则返回 `allow` 后，工程适配器封存 `policy.deliveryScope`，内容仅为 `schemaVersion/userId/accountId/eventVersion/change`。用户及账户来自同一可信输入，事件版本与阶段必须匹配同一 `sourcePolicy`；私密通道所有者必须匹配。不存在从当前登录身份补写历史归属的路径。
- 原 runtime 的白名单保存此归属，原索引中的 `policy` 同步保留。出队、重试复查发现用户或账户变化时拒绝旧消息；同一序号但政策归属不同的台账行报冲突。原持久索引 schema 保持 1，不另建文件或第二发送实例。
- 原 runtime 提供深冻结 `assistantReport` 给既有发送适配器，用于复查同一报告期限及调度。该字段不是绕过任何准入检查的许可。
- 原索引新增 `projectRuleDeliveryHistory(rows)` 与 `readRuleDeliveryHistory(readLog, query)`。前者接收完整成功读取的当前台账快照或可验证状态链；后者在同步原读接口之上调用前者。成功返回 `{ok:true,rows}`；读取失败、异步结果、损坏行、冲突身份、缺失历史归属返回 `{ok:false,reason}`，没有 `rows`，调用方不得改成空数组。
- 投影先校验全部行，再按用户、账户、事件及版本分组。同序号仅精确相同的重复读回可幂等；不同序号按原 `nextRecord` 逐段验证连续性、不可变身份、合法迁移和时钟，缺段、同序号矛盾或终结后重写都拒绝。每组仅投影已证明的最后状态，避免旧 `queued` 覆盖后续已确认拒绝；单条最新索引项继续兼容原读取合同。

新字段格式：

```json
{
  "deliveryScope": {
    "schemaVersion": 1,
    "userId": "原用户标识",
    "accountId": "原账户标识或显式null",
    "eventVersion": 1,
    "change": "first"
  }
}
```

标识必须符合工程有界标识格式；`accountId:null` 仅表示该原事实本来不属于账户事件，不是默认账户。额外属性、getter、无效版本和与原政策阶段不一致均拒绝。旧无归属记录继续按旧兼容读取合同保留去重保护；目录规则历史投影拒绝使用它们，不能临时填补所有者后宣称已迁移。

## 状态投影合同

| 原工程状态 | 规则状态 | 含义 |
|---|---|---|
| queued | queued | 保留当前或其他任务的占位 |
| sending | unknown | 仅凭持久化的在途状态无法证明尚未出网 |
| gateway-accepted | accepted | 仅代表原网关回执受理 |
| unknown | unknown | 继续占位，不自动补发 |
| failed | rejected | 原记录必须是明确网关拒绝 |
| expired | rejected | 原记录必须确认到期守卫在发送前阻断 |
| revoked | rejected | 原记录必须确认本地最终复查阻断 |

所有输入先经过原严格 schema。任何条目均不会被投影为 `receiver-confirmed`。有效其他用户/账户的记录保留，由同一规则引擎匹配；未知或损坏的外来条目不能被丢弃。

## H01 仍然阻断，不能通过工程侧伪造解决

实际 `.2` 规则 D08 将同用户、账户、事件版本的 `queued/accepted/unknown/receiver-confirmed` 都视为去重占位。本轮固定规则联探针证明：初审空台账允许的报告，加入自己的合法 `queued` 后立即返回 `DUPLICATE_EVENT_VERSION`；`sending` 保守投影为 `unknown` 后同样拒绝。

当前规则没有“继续本进程所拥有的尚未结算预留”的契约。工程适配不能无条件过滤本消息、清空历史、提升事件版本或把在途消息标为拒绝。本轮维持这些拒绝结果。

需要规则专项与总管共同定义的新合同：由原权威队列校验不可由消息载荷伪造的活动预留，绑定消息、用户/账户、事件版本、原规则版本、实例/权限代次和当前持久序号；仅让确证仍处于当前合法排队尝试的同一预留继续。其他任务的预留、已受理、结果未知、撤权、过期和规则变化仍拒绝；重启不能恢复旧进程的活动许可。未收到该正式版本前，不宣称 H01 已解决。

## 实际验证

1. 原生四组专项最终共 **83 项通过，0 失败、0 跳过**。包括新增归属/状态链投影/重启/用户与账户漂移行为及原规则桥、原额度/持久化、原 runtime 用例；早先 78 项记录保留，不混计。
2. 负对照只加载固定工程父版的原 runtime/index，不改共享工作树。用户与账户漂移的两项实际 `beforeSend` 均错误返回允许：**0/2**。当前源码同用例均返回 `assistant-policy-revoked`。
3. 固定规则联探针使用该规则专项原 `fixtureOnly:true` 输入和原验收助手，保留所有 fixture 标签。`queued/sending/unknown/gateway-accepted` 投影后均按实际 D08 拒绝重复；明确拒绝映 `rejected` 后才可重新审核，其他账户不会误用当前账户去重。工程生产解析器明确拒绝这些隔离证据。
4. 首次新测试运行 77 项中 72 通过、5 失败，原因是新隔离报告夹具遗漏原订阅授权；补齐夹具后通过，未放宽生产授权或原断言。原始失败日志保留在本轮验证工作目录。
5. 总管复核指出初版投影缺少完整状态链验证：五项新反例在修前 **0/5**，修后全部通过。固定规则联探针追加 `queued→sending→failed` 完整确认拒绝链，最终仅投影 `rejected` 并能重新审核；同序号矛盾回执、终结后重写、缺少中间迁移均在投影阶段阻断，未调用规则更不生成许可。活动自身占位仍保留，H01 状态不变。

复现工程专项：

```bash
cd V6_BO
node --test --test-reporter=tap tests/assistant-delivery-ledger.test.js tests/assistant-catalog-rule-adapter.test.js tests/investment-assistant-runtime.recovered-subset.test.js tests/assistant-message-quota-persistence.test.js
```

复现固定规则联探针：

```bash
cd V6_BO
node tests/fixtures/assistant-catalog-ledger-handoff.js /path/to/fixed-rules-repository 8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb
```

脚本核验 HEAD 及规则/原验收助手无工作树漂移后运行。输出同时声明 `productionEvidenceReady:false` 与 `realMessagesSent:false`。

**验收边界：** H02 的归属保存、状态投影、复查和原索引恢复能力已经获得局部工程证据。可信生产事件/审核档案、完整跨日历史、全部生产者接线和 H01 活动预留合同仍需正式集成，不能将投影函数或隔离联探针当成真实业务推送已接通；真实网关、用户手机、容器恢复与唯一主实例也不由此证明。
