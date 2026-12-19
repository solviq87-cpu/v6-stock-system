# 架构收敛第八轮凭据（2026-12-18）

基线 batch18 496/496，同一分支 feat/muse-frontend-wiring-20261218 /
PR #1149，不合并、不部署、不申请交付、不签收；本轮不推送，主线统一推。
清第七轮登记剩余中风险七项，逐项实际改代码 + 永久回归
muse-closure-batch19（17 条）。干净轮次仍 0：本轮为蓝方整改，
须下一轮红方独立复攻确认无新致命/高后才计干净轮次。

## 剩余中风险清零

1. ack 无关嵌套 id/revision 正向证据：validateEnvelope(kind:'ack')
   正向证据（ok/success/allowed/status 终态/id/revision）只认顶层与
   data/result 实体包装层；detail.user.id、meta.revision、items/history
   行 id/revision、任意深层 ok/status 不再证明写入生效。负向标志
   （模拟/noop/未生效/非终态 status）仍全嵌套 fail-closed。
   残余口径：{entity:{id}} 形 ack 现判 invalid（fail-closed），集成
   ack 须顶层或 data/result 携带正向证据。
2. alerts history 行证明：writeVerification 的 collectRows 收敛到与
   envelope.authoritative 同口径（顶层数组/集合键/data·result 包装/
   paper·account·entity·item·receiver 实体），history/audit/ops 历史行
   不再证明 alerts 已处理、paper 当前状态、prune 剩余数、receiver
   enabled；authoritative 实体键补 receiver 与 overlay 一致。
3. semanticsEntryGate rows/members/history 嵌套：集合键扩至 rows/
   members/history/list/results/alerts/holdings/positions/devices/
   pending/watchlist/bars/records/picks/stocks/candidates/audit/ops/log，
   行内强信封拒绝（ok/error/denied/failed/unauthorized 等）与身份串项
   不因键名绕过；业务集合行内 locked/stale/expired/frozen/disabled
   是行状态数据（如 MD05 rows stale 率）不误杀，items/data/detail
   信封集合维持原强口径。
4. classifyState/extractRows 数组拒绝模拟行：数组载荷与对象同口径，
   拒绝行 classify 不报 ok（locked→permission、stale→stale、余 error）、
   模拟行标 simulated，期望代码/日期核行身份；extractRows 数组含
   拒绝/模拟行返回 []。
5. boards/shell/stock 视图层模拟透传：marketOverview/analyzeView/
   搜索 select、poolBoard（state/路由/收盘档案/子池，标 simulated、
   rows=null、count=null 不计 0，修正模拟空池误标真实空池）、
   evidenceBoard、listView、boardShell（含数组行/paper 显式模拟
   标记）、hitReasons、aggregateKline（模拟 bar 跳过计 skipped）
   均标 simulated 或清空，不透传为真实数据。
6. atomic claim 互斥陈旧回收竞态：lockdir 内 owner token 标识
   持有人，持锁心跳刷新 mtime（异步 IO 慢的活持有人不被偷锁），
   释放核 token、锁已换代绝不删除继任者 lockdir（旧无条件 rmdir
   会删新锁放第三方闯入）；陈旧回收 rename 后复核 grave 新鲜度
   （心跳竞态放回原位），grave 递归清理不泄漏；mutexStaleMs/
   mutexWaitMs 可注入（有界校验）供测试与集成调参；renew/release
   目录已删 fail-closed 不抛。残余：持有人事件循环阻塞超陈旧阈值
   时心跳无法运行，仍靠 fencingToken 由下游拒绝旧持有人。
7. fetchSinaQuotes body 超时/大小上限：总时限覆盖响应头+body
   全程（慢滴 body 不再无限挂起），body 上限按代码数缩放
   （256KB 起、每码 2KB、硬顶 16MB，maxBodyBytes 只可收紧），
   content-length 声明超限预拒、流式读取超限截断 cancel、
   arrayBuffer 回退超限拒解析，无可读 body 如实 error；
   timeoutMs 非法/非正回退 8000、上限 60s。残余：无流式 reader
   的环境 arrayBuffer 仍先全量入内存后判超限（真 fetch 均有 reader）。

## 跑通（分开统计）

- 专项测试：513/513（496 + 17 永久回归 muse-closure-batch19，
  全量 node --test test/*.test.mjs）。
- 实际功能：仍 partial 口径；真实回包逐卡、正式入口集成、真机、盘中、
  飞书、写闭环实调未验。
- 真实业务签收：453/1229，本批新增 0。

## 剩余 / 无法独立

- 第七轮登记中风险七项本轮清零；干净轮次归零仍 0，须红方独立
  复攻（不复用蓝方测试）确认，连续两轮无新致命/高未达成。
- accountId/uuid 结构化出口仍保留原值（绑定核对口径）；ephemeral MAC
  跨进程/重启须注入固定 recordSecret（第七轮残余不变）。
- partial 真实回包逐卡、6 卡字段契约、RT095、正式入口集成、真机、
  盘中/飞书/写闭环实调；D24、453 逐条清单、真实凭据核查、自然盘中、
  真机、正式签收与集成归主工程。
