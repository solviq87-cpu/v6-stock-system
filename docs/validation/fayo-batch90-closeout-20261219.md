# batch90 本地攒批统一收口（2026-12-19 晚）

基线远端 head `ed6a923e9c00a7f30fa313dea23fc9da5246e68d`
（分支 `feat/muse-frontend-wiring-20261218`，草稿 PR #1149，
台账 #168，正式签收 453/1229）。并行未推文件等稳定
（13:28Z 后无新写入）后攒批统一测试审查、单次推送，
禁止小批；未扩 research（wave20-23 仅并行已产凭据入批，
本批未新增调研）。不自报转完整、不改分布。

## 本批分组（95 文件 + 本凭据）

1. **rootcause 公共依赖 A-H**：转完整连续为 0 根因与 8 路
   打通——backend10 接派发、p3bc21 证据生产、p2a52 供数
   入口、p2b58 服务端承接（`V6_BO/server/`）、ledger26
   供数、p1b82 真实执行层（本地持久化+重启重放+回读
   幂等，countsAsReal 恒 false）、p3a69 本地后端、
   正式入口挂载（muse-live.html 本地源新建）。
2. **正式入口与中央接线**：live-entry、integration-hub、
   dispatch-truth、central-shared、candidate 更新。
3. **行情源 wave16-19**：源模块+专项测试+凭据；
   **wave20-23** 仅凭据（无新增免费授权源结论不变，
   主备定版不变）。
4. **326 真实注入与标准**：真实行情注入正式入口逐项验证
   （ok 0/326、consumed 9，转完整 0 如实）、326 转完整
   标准审计 C、326 真实历史批量 b（40 卡逐卡指标）。
5. **real-batch-A / real-cards-B / real-fix-D**：真实历史
   供数扩路由、40 卡供数、注入缺陷修复（parseSinaQuote
   丢名称/指数误判）、七清单汇总框架、六源授权清单。
6. **业务接线新模块**：kline-business（七档 K 线接六形态/
   十四条件/36 规则/22 池/Radar）、selfcalc-signal
   （自算涨速/放量/板块/封单异动证据层）。
7. **行情整合层**：source-mainflow（三源主力口径不混算）、
   source-supply（六源统一供数面）、source-field-router
   更新、market-scheduling（全市场 10 分钟/重点 5-10 秒/
   异动插队/15 秒未判定/主备切换）、workbench-market
   （等价实现标注，不冒充原始源码）及各自凭据。
8. **存量更新**：closure-batch4、wiring-state、
   wiring-sensitive、dispatch-cache-d、batch88 凭据更新、
   p2a52 卡供数/中央集成测试更新等。

## 收口整改：判定真源覆盖（架构门禁原反例）

首轮全量 2411 pass / 1 fail：架构门禁发现 9 个新模块
未接判定真源，其中 market-scheduling 的 decisionGate
只查新鲜度——ok:false/锁定/500 的新鲜行可 canSignal
产信号，为真缺陷。逐模块真接线（非死 import）：
decisionGate 先过 payloadRejection；p1b82 委托结果信封
拒绝不入日志不报成功；p2a sources 信封拒绝整批不供数；
real-batch-a 拒绝报价行不进路由表；real-batch-b B 路
拒绝载荷不合并、summarize ok 排除拒绝行；real-cards-b
supply 信封拒绝不喂卡；source-supply 拒绝回包不计成功/
健康、拒绝行不入供数；workbench 拒绝报价不产异动事件。
各补原反例回归测试。muse-real-batch-a.test.mjs 由
public/nova 移入 V6_BO/test（修正相对路径）。

## 三计数（分开，不混）

- 专项测试：判定真源整改受影响复跑 61/61 + 新增原反例
  回归所在文件 35/35；本地全量 2418 pass / 2419，
  fail 0、cancelled 0、skipped 1（LIVE 小量公开请求，
  离线跳过）。fail/cancelled 为 0 才推送。
- 功能完成：本批为并行成果攒批入仓 + 判定真源整改，
  不自报新增完成数；326 转完整仍 0，consumed/valued
  不等于转完整。
- 正式签收：453/1229，新增 0，分布不变；未合并、
  未部署、不签收、不申请交付。

## API 小审查

整批单次 gpt-5.6-sol 小审查，消耗 524 tokens
（prompt 305 + completion 219），非空返回，未重试。
审查残余风险登记：接真源须防仅过静态门禁（本批为
入口实际调用+原反例复跑）；嵌套/混杂/竞态/重放等
异常面未全覆盖；拒绝不入日志削弱审计面（p1b82 拒绝
仍透传 error 与 delegateState，隔离审计指标待后续）；
单批文件多审查面大（已做凭据模式扫描，无真实密钥）；
skipped 1 为 LIVE 请求离线跳过；未合并部署，测试绿
不证明生产链一致。以上如实登记，不冒充已闭环。

## 未验

真实回包逐卡、正式入口实测、真机双端、自然盘中实收、
飞书实发、真实写闭环、CI 终态均未验，待主工程集成
审查与统一回归。
