# 架构收敛第九轮凭据（2026-12-18）

基线 batch19 513/513，同一分支 feat/muse-frontend-wiring-20261218 /
PR #1149，不合并、不部署、不申请交付、不签收；本轮不推送，主线统一推。
清第八轮红方高风险 H1-H6，逐项实际改代码 + 永久回归
muse-closure-batch20（16 条）。中风险七项任务未枚举明细，按同域相邻面
尽量清（见下「中风险相邻面」），未枚举项无法逐项对账，如实登记。
干净轮次仍 0：本轮为蓝方整改，须下一轮红方独立复攻确认无新致命/高
后才计干净轮次。

## 高风险 H1-H6 清零

1. H1 writeReadback 绕过 overlay：runtime.writeReadback 与
   closure-batch3 隔离写闭环统一走 writeVerification（与 executeWrite/
   服务端 executor 同一 overlay），不再直用基础层 writePostcondition。
   paper toggle（archive echo+任意状态）、prune（echo action）、
   holdings remove / alerts ack / lock revoke / pending-approve
   （缺席无 ack 绑定/存在性证明）均不 verified，绑定才 verified；
   receiver read 在 writeReadback 不发 POST、不 verified
   （read-not-write）；watch 模拟行（sourceType:'paper'）回读信封拒绝。
   strictReadbackMatch 非权威容器扩至 archive/snapshot/backup/cache/
   echo/request/previous/old/trash/deleted，模拟节点不拼凑匹配。
   全仓 writePostcondition 直用仅剩 overlay 内部；预览页 import
   runtime.writeReadback 自动继承。
2. H2 请求层去重串户：去重键头归一支持 Headers 实例（forEach）、
   数组对、Map、普通对象（Object.entries 对 Headers 为空曾致不同
   Authorization 串户）；opts.accountId/actor/sub/userId/tenantId/
   session sub·sid/query/params 入键；body 改规范编码（区分
   Map/Set/Date/-0）；头形态不可归一时不去重（fail-closed）。
   同户同请求仍去重。
3. H3 模拟标记盲区：来源键扩 sourceType/dataSourceType/originKind/
   dataNature/sourceKind/originNature/provenanceType/dataOrigin/
   dataKind/accountType/accountKind/tradeMode/tradingMode/
   executionMode/dataSourceKind/sourceNature/provenanceKind（强来源键
   裸 paper/virtual/虚拟 判模拟）；值扩 paper-trading/virtual-trading/
   backtest/backtesting/replay/虚拟盘/虚拟交易/虚拟账户/仿真/纸面交易/
   回测/重演/回放；布尔键扩 isPaper/paperTrading/paperMode/virtual/
   isVirtual/virtualMode/sandboxMode/isSandbox/isTest/testing/
   isTesting/simMode/isBacktest/backtestMode/isReplay/replayMode 及
   账户类变体。口径保留：kind:'paper' 是双账账本种类业务字段不误杀
   （kind:'paper-trading' 仍判模拟）；sourceType:'real'/'live'、
   isPaper:false 不误杀。
4. H4 弱状态任意包装：弱状态判定层扩至任意包装键（payload/response/
   content/body/envelope/wrapper/output/reply/document/root/value/
   record/entity/item）与信封形节点（键全为信封/集合键且有佐证键）；
   数据完整性弱状态 partial/incomplete 任意非行节点拒绝；流程弱状态
   pending/queued 等仅信封层（outcome:{result:'pending'}、业务行
   pending 不误杀）。新增完整性拒绝：complete/isComplete 明确 false、
   truncated/isTruncated 真值、partial/isPartial 信封层真值、
   dataQuality/quality 为 partial/low/degraded/incomplete（含对象
   status/level/complete:false）、coverage/completeness 低（比率<1
   或百分比<100，=1/>=100 满格，coveragePct 业务指标不入此口径）。
5. H5 stripSensitive 键位秘密：普通对象键位秘密与 Map 共用
   isSecretLikeKey（邮箱/手机/卡号/令牌形态、长 hex>=16、uuid、
   长随机串）键掩码为 •••，股票代码键/pattern6Count 类业务键保留；
   Map hex 键掩码。*Key 加密语境复合键敏感：gpgKey/keyMaterial/
   keystore/tlsKey/certKey/walletKey/encryptionMaterial 及同族
   （keypair/keyblob/cryptoMaterial/(gpg|tls|cert|wallet|…)key/
   key(material|store|pair|file|data|blob|bytes|pem|der)），
   sortKey/cacheKey/primaryKey/monkey/keyboard 不误杀；
   redactText 同步 *Key/key 材料文本标签脱敏。
6. H6 pipeline：账户交叉核对（input/account/双账/持仓/订单账户标识
   不一致=account-cross 阻断；account 缺失=account-missing 阻断；
   account 无标识与账本无从核对=account-unbound 不 candidate；
   双账缺日期不判平衡）；模拟扫描扩 book/trades/series/primary/
   backup/order（上限 candidate-simulated）；池行日期必填且须等于
   目标日（缺失不入池）；sourcesMeta 被拒源报价不进融合/时效、
   primary/backup 被拒源不用（剔除数记 market detail，不降级；
   全被拒则 quote-missing 阻断）；T+1 字符串 qty 规范化参与核对
   （订单/持仓 qty 数字字符串转数值，非法 qty=order-qty-invalid
   阻断，sell 可卖未知不判可卖）。

## 中风险相邻面（任务未枚举，尽量清）

- prune prunedIds 为空须 remainingCount 绑定回读行数，空清单+任意
  集合不证明已清理。
- simulatedMarker 非枚举 own 键/symbol 描述键/原型链继承键直探，
  Map/Set 容器同口径，不因容器形态绕过。
- pipeline series/trades 异股行剔除并降级（与雷达异股口径一致）。
- 请求去重身份字段与不可归一头不去重（见 H2）。
- strictReadbackMatch 模拟节点/非权威容器排除（见 H1）。
未枚举的七项若与上列不重合，仍待红方下一轮点名复攻对账。

## 夹具契约更新（收紧口径的正常更新，非放宽）

- muse-pipeline / muse-closure-batch18 candidate 夹具：池行补
  date=目标日、account 补 accountId 与账本一致。集成义务：池行须
  携带日期、account 须携带与账本一致的账户标识，否则不 candidate。

## 跑通（分开统计）

- 专项测试：529/529（513 + 16 永久回归 muse-closure-batch20，
  全量 node --test test/*.test.mjs）。
- 实际功能：仍 partial 口径；真实回包逐卡、正式入口集成、真机、盘中、
  飞书、写闭环实调未验。
- 真实业务签收：453/1229，本批新增 0。

## 剩余 / 无法独立

- 干净轮次仍 0，须红方独立复攻（不复用蓝方测试）确认，连续两轮
  无新致命/高未达成；中风险七项未枚举明细，无法逐项对账。
- 口径残余：kind:'paper' 账本种类不判模拟（双账语义）；coverage=1
  按比率满格、coveragePct 不入完整性口径；uuid/accountId 值位
  结构化出口保留原值（键位已掩码）；ephemeral MAC 跨进程/重启须
  注入固定 recordSecret（既有残余不变）。
- partial 真实回包逐卡、6 卡字段契约、RT095、正式入口集成、真机、
  盘中/飞书/写闭环实调；D24、453 逐条清单、真实凭据核查、自然盘中、
  真机、正式签收与集成归主工程。
