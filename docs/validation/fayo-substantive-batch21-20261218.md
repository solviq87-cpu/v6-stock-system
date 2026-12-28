# 蓝方整改 batch21 凭据（2026-12-18）

基线 batch20 529/529，同一分支 feat/muse-frontend-wiring-20261218 /
PR #1149，不合并、不部署、不申请交付、不签收；本轮不推送，主线统一推。
清红方 A/B 致命 1 + 高约 14 + 中多项，逐项实际改代码 + 永久回归
muse-closure-batch21（27 条）。干净轮次仍 0：须下一轮红方独立复攻确认
无新致命/高后才计干净轮次。

## 致命/高清零

1. B-H1 会话淘汰吊销：publicSession 每 sid 上限 slice 淘汰时同步
   sessionAuthority.revoke 被淘汰会话；revokeSession 先吊销全部已签发
   快照再落盘；setSessionRole 覆盖全部已签发；authorize 与 executor
   gate 同口径（快照吊销/过期/角色篡改/账户篡改/权威复核任一失败
   不 allow，过期记录不 allow）。毒化记录 getter 抛错 fail-closed
   不 throw（authorize/verifyToken/revoke/setSessionRole/prune）。
2. B-H2 semantics gate 真源：gate 全信封结构校验（total/items/date/
   revision 矛盾、嵌套 status{}/coverage>100 invalid，structuralOnly
   与业务拒绝分离、业务行 stale/pending 不误杀）；非枚举/Symbol/
   原型链 ok/id 直探拒绝；semanticHandlerFor handler 内置 gate，
   dispatch423/dispatchBinding 对任意对象载荷恒过 gate（invalid 映射
   rejected）。validateEnvelope 嵌套全校验：非行节点类型/revision/
   total/count 非负整数、total<行数、coverage 越界、归一重复键、
   包装链 revision/date/total/count 矛盾。
3. B-H3 boards/shell 角色：reviewBoard/sectorBoard/learningBoard/
   evidenceBoard 加 role 参数默认 view；edit-only/未知角色 forbidden
   不透传行（口径同 poolBoard）；未知路由（sector-capture-relations）
   不建板块。预览页/候选页调用方同步传 sessionRole。
4. B-H4 analyzeView identity_mismatch/missing/error/simulated/invalid
   清全部业务字段，price 负/非数值、pct 非数值、asOf 日期垃圾不 ok；
   marketOverview missing（双源皆缺）/信封非法/模拟/拒绝清
   indices/mood/tradeDate/snapshotDay/sessionRole。注：digest 单源
   存在时按移动摘要源判 ok（原口径 state 缺失标 missing 却透传
   digest indices 自相矛盾，本轮统一）。
5. B-H5 poolBoard：expectDay 已知时 close/route/state 三分支无日期
   =missing 不 ready；snapshotDay 与 marketClock.day 矛盾三分支同
   口径 stale 不透传行；日期格式 20261218 与 2026-12-18 归一比较。
6. B-H6 handler GET rejected 只回 {ok:false,error:'business-rejected',
   reason:'business-rejected'} 机器码，不透传业务体；GET handler
   执行期间会话吊销/降级/换主体复核 403 不透传（POST 归属移除复核
   既有保留）。
7. A-H1 请求去重键覆盖全部透传 opts（token/account/session.token/
   baseUrl/user/auth 等规范编码入键），含函数/类实例等不可规范化
   opts 不去重；去重结果克隆隔离（M4）。
8. A-H2 writeVerification ack 节点矛盾 fail-closed：任一节点异 id/
   异账户/异 code/同组异状态/allow/enabled 矛盾即拒，id 别名字段
   （id/holdingId、id/alertId、id/deviceId、pending req/id/requestId）
   交叉核对，存在性证明不覆盖异 id；ack 正向须 ok（M1，见下）。
9. A-H3 写回读 body 深克隆冻结隔离：executeWrite/writeReadback
   核对基准 deepFreeze 克隆、发送独立克隆，POST 中途改写嵌套字段
   不偷换目标；verify 回调收克隆且 strict 先算，改写回读不偷换。
10. A-H4 fuseQuotes kind 归一 trim/大小写/分隔，任一 estimated
    参与融合 kind=estimated 不得原生/计算，confidence low。
11. A-H5 pipeline 源白名单：源标识归一（tencent/腾讯、sina/新浪、
    eastmoney/东财等别名同源），有 sourcesMeta 只用 accepted
    （未登记/被拒源报价与 primary/backup 均不用），同源别名不计
    独立源（fuseQuotes/screenSources 同口径）。
12. A-H6 pipeline 池 poolState 非 hit 不判入池（freezeUnavailable/
    notRun/locked/unavailable 带行亦不入池），模拟池/行不入池。
13. A-H7 pipeline paper：order.code 必须等于目标代码（缺失亦阻断），
    input.positions 与双账持仓按代码+数量对账，frozen/locked 扣
    可卖（sellableQty 布尔锁定=0、数值冻结扣减，账本冻结合并）。
14. A-H8 simulatedMarker 词干归一：isDemoData/sandbox/mock/fake/
    dummy/placeholder/example/seeded/stub 布尔键、environment
    dev/local、kind paper-trading-account 等判模拟；kind:'paper'
    双账账本、sourceType:'real'、environment:'production' 不误杀。
15. A-H9 脱敏：转义 JSON password/token、Slack webhook 全 URL、
    空格 *Key 标签（api Key/kms Key，含无冒号）、kmsKey/dataKey/
    wrappedKey/dek/kek 敏感键与文本标签；planWrite 经 redactText
    口径拒 Slack webhook 文本。

## 中风险清零

- classifyState 标量 pending/simulated/mock/loading 等弱同义词不 ok，
  status 参数与 dataObj state/status 同口径。
- envelope 嵌套 status{}/revision 负/total 矛盾/coverage>100；
  outcome 包装完整性（partial/coverage/dataQuality 同信封层，
  outcome.result='pending' 业务状态不误杀）；弱状态同义词完整性
  词干（M3：loading/syncing/draft/草稿/同步中、incomplete 标志、
  dataQuality weak/unknown、completePct<100 等）。
- executor 工厂 authority 钉死不可单次覆盖（工厂与单次不一致
  401；集成义务：handler 传入的 auth.sessionAuthority 须与工厂
  authority 同一对象或工厂不设）、claimStore/accountAuthority/
  factoryAuthority 能力构造期校验、mutex timeout 映射
  in-progress 409。
- atomic fencing gen 不复用：release 留墓碑保留 gen，下一持有人
  gen+1；墓碑文件靠下次 claim 回收覆盖（无独立 prune，集成义务
  定期清理 claim 目录陈旧文件）。
- 候选链嵌套旧日期深扫（非集合嵌套 date/tradeDate/asOf/day/
  snapshotDay 与期望日不一致 stale，bars/items 历史行除外）。
- 否定子串 classifyRole（非龙头不分类）/evidenceBoard（未形成
  N字反转不计数）；listView/hitReasons/search select/boardShell
  拒绝模拟行、敏感字段脱敏不透传。
- M1 overlay 弱绑定：prune 须 prunedCount/remainingCount/存在性
  证明之一（清单本身不证明曾存在）；receiver enabled 同实体
  （无关行 enabled 不拼凑）；backtest 须 runId/jobId 专用标识且
  回读同标识（通用 id 不绑定）；ack 正向须 ok/success/allowed
  或终态 status（id/revision 单独不算正向）。
- M2 ack 业务 state 误杀修复：acked/running/paused/stopped 等
  业务 state 不 invalid 亦不作正向，pending 行仍拒，信封层未知
  status 仍 invalid。
- M4 规范编码类型域隔离（每类值带类型标签，{__num:'-0'} 与 -0、
  "1" 与 1、[1] 与 {0:1} 不碰撞）+ 去重结果克隆。
- M5 writeReadback readRoute 权限门（默认回读路由取
  WRITE_READBACK_ROUTES 映射，无权限不发写）+ 在途去重
  duplicate-in-flight。
- M6 pipeline 现金（买入超可用现金/现金未知阻断）、集中度
  （市值超净资产/单票超调用方上限阻断）、tolPct 上限 0.5、
  bars 时效（最新 bar 晚于目标日或早于目标日 10 天不 candidate）、
  order 账户交叉、series 须带目标 code。
- M7 卡号 13-15 位 Luhn 通过脱敏（普通长数字不误杀）、裸 UUID、
  api.key/confirm 标签、sso/confirm URL 路径与查询脱敏。
- M8 strictReadbackMatch 按路径核对（嵌套 prefs.enabled 不被无关
  节点 enabled 拼凑，顶层标量同节点口径保留）。

## 夹具契约更新（收紧口径的正常更新，非放宽）

- muse-closure-batch19 ack 正向：{id}/{revision}/{data:{id}}/
  {result:{revision}} 不再算 ack 正向，须 ok（M1）。
- muse-wiring-boards / muse-wiring-shell：reviewBoard/sectorBoard/
  learningBoard/evidenceBoard 默认 view，edit-only 板块夹具传
  'edit'（B-H3）。
- muse-pipeline / muse-closure-batch20：order 夹具补
  code:'600000'（A-H7 order.code=目标）。
集成义务：boards 调用方须传会话 role；order 须带目标 code；
ack 须带 ok 正向；prune ack 须计数/剩余/存在性证明；backtest
ack 须 runId/jobId；executor 工厂 authority 与 handler 传入
authority 须一致。

## 跑通（分开统计）

- 专项测试：556/556（529 + 27 永久回归 muse-closure-batch21，
  全量 node --test V6_BO/test/*.test.mjs）。
- 实际功能：仍 partial 口径；真实回包逐卡、正式入口集成、真机、
  盘中、飞书、写闭环实调未验。
- 真实业务签收：453/1229，本批新增 0。

## 改动文件

- server：muse-server-auth.mjs、muse-server-handler.mjs、
  muse-server-write.mjs、muse-atomic-claim.mjs
- public/nova：muse-wiring-state.mjs、muse-wiring-envelope.mjs、
  muse-wiring-semantics.mjs、muse-semantics-423.mjs、
  muse-wiring-runtime.mjs、muse-wiring-boards.mjs、
  muse-wiring-shell.mjs、muse-wiring-stock.mjs、
  muse-wiring-batch1.mjs、muse-wiring-sensitive.mjs、
  muse-wiring-write.mjs、muse-pipeline.mjs、takeover-03.mjs、
  takeover-04.mjs、muse-closure-batch5.mjs、
  muse-wiring-preview.html、muse-candidate.html
- test：muse-closure-batch21.test.mjs（新增 27 条）、
  muse-closure-batch19.test.mjs、muse-closure-batch20.test.mjs、
  muse-wiring-boards.test.mjs、muse-wiring-shell.test.mjs、
  muse-pipeline.test.mjs（夹具契约更新，见上）

## 剩余 / 无法独立

- 干净轮次仍 0，须红方独立复攻（不复用蓝方测试）确认，连续两轮
  无新致命/高未达成。
- 口径残余：kind:'paper' 账本种类不判模拟；coverage=1 按比率
  满格、coveragePct 不入完整性口径；marketOverview digest 单源
  判 ok（见 B-H4 注）；集中度单票上限仅调用方给出时核（策略阈值
  归主工程）；atomic claim 墓碑文件无独立 prune；ephemeral MAC
  跨进程/重启须注入固定 recordSecret（既有残余不变）。
- partial 真实回包逐卡、6 卡字段契约、RT095、正式入口集成、真机、
  盘中/飞书/写闭环实调；D24、453 逐条清单、真实凭据核查、自然
  盘中、真机、正式签收与集成归主工程。
