# batch97 本地攒批统一收口（2026-12-20 凌晨）

基线远端 head `49434f2be0`（分支
`feat/muse-frontend-wiring-20261218`，草稿 PR #1149，台账 #168，
正式签收 453/1229）。注：开工后远端已被「19-20统一集成集中
攒批」7 分片推进至 `6cfd330516`，本地同目录另有执行线并行
开发；本批 14 组整改已落共享树且被其后续改动保留，推送前
须核远端 head 与本批文件未被覆盖。本地攒 14 组统一测试
审查、单次推送，禁止小批；未扩 research、未扩指标。对象为
batch88–96 未覆盖面红队探针实证缺陷，原反例复跑留永久
回归（muse-batch97-offline-defects，全部注入桩不真发请求）。

## 本批 14 组（14 模块 + 专项测试 + 本凭据）

1. 飞书卡：cardType='constructor' 原型链取继承函数
   .required 读 filter 抛错 → 只认自有键 unknown-card-type。
2. 飞书通知：emptyFeishuReceipt(null)/
   createFeishuNotifyChain(null) 解构抛错 → 降空；
   恢复校验 cardType 原型键同口径。
3. 回测风控：limits/signal/opts=null 抛错 → 降空；
   天文量 bars Math.min 展开爆栈 → 迭代求最小。
4. 筛选：scoreRow factors=null、runScreeningFunnel/
   consensus/ledger/evaluate/provider ctx null 抛错
   → 降空；权重溢出 score=null 仍报 scored → 未判定；
   provider 单源天文量行整表回显 → 钳 20000 登记
   overflow，timeoutMs 域钳制。
5. 供数扫描：buildSupplySnapshot/runSupplyScan null
   入参抛错 → 降空；scenario='constructor' 原型链
   冒充场景 → 只认自有键。
6. 复盘期限：firstSignalCredential/reviewHorizon-
   Performance opts=null 抛错 → 降空。
7. 双账证据：formatPaperDualEvidence(null/畸形)
   读 verdict 抛错 → 未判定一行。
8. P2B 路由：白名单外天文量/巨型键整表回显
   （reason 逾 1MB）→ 钳 64 键/64 字登记总数。
9. 源期限：request 非函数同步抛错 → Promise 拒绝；
   畸形 parentSignal 降级忽略。
10. ack 碰撞：FN100 天文量条件/巨型条件名整表
    判定回显 → >512 条或名 >128 字 invalid。
11. 信封碰撞表：id 原型键只认自有键；天文量键
    整表复制回显 → >4096 键 payload:null 登记
    payload-oversize。
12. 蒸馏核心：validateSnapshot/cacheKey/
    truncationInvariance/preTradeCheck null 入参
    抛错 → 降空/ invalid-input 不假绿。
13. 信封校验：validateEnvelope opts=null 抛错 → 降空。
14. 搜索会话：巨型关键词整表留存、对象 sourceCard
    （含敏感字段）整表留存 → 关键词钳 128、
    sourceCard 只认短字符串。

## 三计数（分开，不混）

- 专项测试：本批新增原反例 14/14。
- 功能完成：本批为离线缺陷整改，不自报新增完成数，
  1229 分布不变。
- 正式签收：453/1229，新增 0；未合并、未部署、
  不签收、不申请交付。
- 全量与推送结果见推送提交信息（fail/cancelled
  为 0 才推送）。

## API 小审查

整批单次 gpt-5.6-sol 小审查，消耗 392 tokens
（prompt 130 + completion 262）。结论：静默降级/
钳制可能掩盖调用错误与数据失真、overflow/total
口径须统一监控、阈值须明示字符口径、桩测试不覆盖
真实 provider/并发。本地核对：本批降空后均走
missing/undetermined/invalid 不报成功，钳制均登记
overflow/total/oversize；阈值为字符数口径（与既有
批次一致），真实回包与并发待主工程集成验证。

## 未验

真实回包逐卡、正式入口实测、真机双端、自然盘中
实收、飞书实发、真实写闭环、CI 终态均未验，
待主工程集成审查与统一回归。
