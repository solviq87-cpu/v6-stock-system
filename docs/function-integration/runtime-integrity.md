# 投资助理回执、权限与重启连续验证

同一份日程报告已有持久化回执时，原助理预览会重新生成当天正文，把新正文及新审核状态附在旧回执旁。已撤回、网关受理、进程退出前尚无终态三种记录在真正的 Node 进程重启后均能复现。另一种情况发生在预览等待生成期间，原调度已完成发送并落盘，预览仍表示当前可派发。原分析和派发去重已有作用，缺陷位于回执与预览正文之间的身份关联。

修复集中在 `investment-assistant-runtime.js` 的原 `preview()`。已存在的事件直接读取持久化消息编号、网关状态与原阶段，无法核实原文时只展示元数据。新事件仍走原生成、来源校验与审核。异步生成结束后再次读取原账本，识别等待期间的并发派发。原 PC/手机共用的助理视图继续读取同一预览。使用已撤回证据不会得到本次播报授权。[源码](../../V6_BO/src/server/investment-assistant-runtime.js) · [独立进程专项](../../V6_BO/tests/function-integration-notification-recovery.test.js)

## 两版对照

|条件|融合基线 `02ce5c2`|修复后|
|---|---|---|
|消息已撤回，重启时当天又生成新正文|旧 `revoked` 携带新正文|原消息编号、阶段及网关拒绝保留；新建报告次数为零|
|本地网关受理旧稿，重启时新正文已有审核条件|旧 `gateway-accepted` 携带新正文|保留网关受理及 `receiverConfirmed:false`，未知收件情况保持未知|
|旧进程在 `sending` 退出，重启|未知结果携带新正文|持久化一次 `restart-unconfirmed`，后续重启无新写入或重发|
|预览正在构建，原调度先完成并落盘|预览仍为 `approved`|稳定展示已提交回执，重复派发资格关闭|

基线和修复版运行相同 4 项测试，分别是 0/4 和 4/4。另运行 62 个现有及专项测试文件与跨组 readiness 原入口，共 843 项通过，零失败、零跳过、零取消。组合同时覆盖已有新闻原始日志更正、终止撤回、配额旧格式、原存储校验、保留独立审核、分日回执及私有渠道失效。[基线失败日志](validation/runtime-before.tap.gz) · [修复后日志](validation/runtime-after.tap.gz) · [关联组合日志](validation/runtime-combined.tap.gz)

## 原队列回执进入助理账本

在提交 `4869401864f319430181b41e2e1e02c1ff29b166` 上沿原出队路径复验，发现仅含 `{ok:true}` 的回执会在服务端适配时被补为已受理。私密队列的成功合同是 `ok === true` 且 `msg === 'ok'`。修复限定在助理发送适配器，保留原消息编号核对和本地撤回检查。单凭布尔值、只有状态、其他成功文案、错误码、拒绝发送标记、超时与彼此矛盾的回执进入未知；原提供商明确拒绝进入失败；合法回执只记录网关受理。三类结果均保留原事件去重，测试没有接入外部网关。

同一套原新闻队列与助理专项在基线为 9/10，修复后 10/10。新增用例在同一个实际服务端发送适配器及原运行时上逐一注入 17 种回执，同时保留原队列正常返回 `(true, 'ok')` 的控制用例。相同 63 文件的关联组合复跑 844/844，零失败、零跳过。私密主发送函数不在本次适配变更内。[原桥失败 TAP](validation/runtime-bridge-before.tap.gz) · [适配后原桥 TAP](validation/runtime-bridge-after.tap.gz) · [适配后组合 TAP](validation/runtime-bridge-combined.tap.gz)

在最终功能提交 `da9326d346d867d5494fa69299be2b55c13f48ed` 的分离工作树，从同一测试的终态断言前输出输入对象与真实归档结果。17 路中 14 路为未知、1 路为明确拒绝、2 路为网关受理，全部 `receiverConfirmed:false`。本次隔离诊断只在用例副本添加输出语句，逐项输入、消息编号及落盘前状态保存在机器回执中。[逐项诊断 TAP](validation/runtime-bridge-cases.tap.gz) · [输入及实际终态](validation/runtime-integrity.json)

## 连续操作与存储

独立复验对四种场景各建立一个临时私有目录，初始文件只含旧版索引、测试配额及哨兵字段。每种场景启动三个独立 Node 进程，依次生成或撤回、重启、再次重启。测试直接装载本树 server 中的 `loadPushGov`、`appendAssistantDispatchRecord`、`readAssistantDispatchLog` 和 `atomicWrite` 原函数，文件读写、重命名、同步与读回使用本机文件系统。日历、系统时钟、消息内容与网关受理由本地夹具提供。每次重启均记录同一私有文件的前后 SHA-256、消息编号、状态序号、生成数、排队数、测试传输数与原配额。[逐次进程回执及测试文件清单](validation/runtime-integrity.json)

- 每个事件的持久化链为排队、派发中以及唯一终态。不同进程重启后同一消息编号保持一致。四种场景的最后一次重启前后文件摘要均一致。
- 归档保留测试配额 2 和原无关字段。收到本地网关成功回执仍不标记终端已读。进程退出前无明确回执的事件保持未知。
- E1 的五个原始采集键经 `readMarketSource.health` 进入 `systemReadinessFor` 及既有 readiness 接口。跨组入口实际调用生产函数验证回调时点及历史截点；测试中回调成功时 `evidenceVerified` 保持 false，撤回原事实后 #666 推荐核验拒绝播报、模拟队列没有调用本地传输。双端 readiness 当前直接消费组件列表；逐源健康字段的逐条界面展示未在本项实测。
- 外部传输、正式通知、真实终端回执和账户交易计数为零。15 条通知的正式端到端投递仍需实际接收方和授权。孤立夹具及本地网关结果只用于验收消息身份和状态变迁。

从融合工程根目录复跑。第一条测试在隔离临时目录中启动实际子进程，第二段按回执中的固定清单运行全部关联用例。

```bash
node --test --test-reporter=tap V6_BO/tests/function-integration-notification-recovery.test.js
python3 - <<'PY'
import json, subprocess
with open('docs/function-integration/validation/runtime-integrity.json') as stream:
    files = json.load(stream)['testFiles']
subprocess.run(['node', '--test', '--test-concurrency=3', '--test-reporter=tap', *files], check=True)
PY
```

回退预览变更可还原原助理预览函数，回退回执适配可还原 `server.js` 中 `investmentAssistantRuntime.send` 的回调，然后重跑上述原入口用例。同一批修复没有变更磁盘格式、生产路由、现有通知配额与授权设置。保留历史 `pushgov.json` 及其备份，避免丢失已受理、已撤回及结果未知记录。
