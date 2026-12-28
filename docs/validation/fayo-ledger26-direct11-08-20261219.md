# 11条未登记路由宿主直供形状预埋（08再下一波，2026-12-19）

> 范围：本地源草稿 PR #1149，未推送、未合并、未部署、零新增费用。
> 转完整 0/326，剩余 326，签收 453/1229 新增 0，不虚报。

## 问题

账本26 中 11 条在 `p1aSourceRouteFor` 无登记路由：EV09、EV10、
R14、R15、R18、REVIEW09、REVIEW11、REVIEW13、R20、REVIEW12、
C26（真源：`ledger26Handoff().unregisteredRoutes`）。路由表注入
（`{ '/api/...': 回包 }`）对这 11 条无从解包，`p1a-closeout`
如实 `missing: sourceRoute:未登记路由`。交接清单
（`fayo-ledger26-handoff-08-20261219.md`）只列了样本导出字段，
主工程若改走宿主直供载荷，此前无形状契约：供什么、缺什么、
落哪个入口无机器可读口径，缺供与错形状混在一起。

## 落地（新模块，不改既有判定/落账真源）

`V6_BO/public/nova/muse-ledger26-direct11-08.mjs`：

- `DIRECT11_IDS` / `DIRECT11_SHAPES` / `direct11Shapes()`：
  逐条必填/可选字段与类型口径；`denominatorBasis/threshold/
  sampleExport/entry/routeStatus` 直接取 `LEDGER26_HANDOFF`
  单一真源，不另抄防漂移。必填口径与各 `record*` 落账校验
  对齐且不宽于交接清单：清单列明而 record 允许省略者
  （REVIEW09.batchId、C26 rows[].day/close、REVIEW12 watch 行
  score）按清单必填——缺供报 missing，不以 day 冒充 batchId
  等方式造数。
- `validateDirect11(id, payload, {at})`：单条预检三态
  `missing`（字段缺失逐项列路径）/ `invalid`（有字段但形状或
  约束不对：代码集对账、hit 仅 selected、win/returnPct 符号、
  archiveDay/learningProfileDay 非未来、planDay>day、串股、
  重复行键、通知日志冒充 R14、敏感键、信封拒绝
  `payloadRejection`、模拟标记 `simulatedMarker`）/ `ready`。
  `at` 为调用方明示锚点才判未来日，未给 `futureCheck=
  skipped-no-at-anchor` 不臆造时点。阈值未定版者（R15 params.
  threshold、REVIEW11 样本量、R20 排行、REVIEW12 score）只
  warning 明示待主工程定版，本层不自定。
- `direct11FromHost(host, {at})`：宿主直供 map
  `{ EV09: {...}, ... }`（或 `{ direct11: {...} }`）逐条预检，
  输出 ready/missing/invalid 编号集；路由表键（`/api/...`）与
  未知键列明忽略，不拿别的路由回包冒充直供。
- `supplyDirect11(c1, host, {at})`：直供落账桥，仅 ready 条目
  调用既有 c1 入口（EV09/EV10/R14/R15/R18→`recordLedger7`，
  REVIEW09/11/13→`recordReview*`，R20→`recordR20`，
  REVIEW12→`recordReview12`，C26→`archiveC26`）；missing/
  invalid 条目不调用、不落账、不造数。权限边界：不自建账本、
  不绕写门，调用方须传正式入口 `ledger26Supply()` 的 edit
  门控 c1 面；c1 未供给如实 `missing: c1.<method>入口未供给`。

## 验证

- 新增专项 `V6_BO/test/muse-ledger26-direct11-08.test.mjs` 5/5：
  注册表与交接清单未登记 11 条同源；空宿主 11 条全 missing 且
  supply 零调用 c1（spy 计数）、路由表不冒充；合成直供齐备
  11 条 ready 并经既有 c1 落账 recorded、EV09/REVIEW09/C26
  回读 produced/ready；逐条反例（12 例）missing/invalid 分型
  + 信封/模拟拒绝 + 未来日锚点口径；部分直供只落 ready、
  c1 未供给如实 missing。
- 关联：ledger26 交接清单 + 架构门禁（判定真源覆盖/死 import/
  弱 ok）合跑 20/20；ledger26 供数 + 持久化 18/18。未跑全量
  （中央攒批）。

## 如实剩余

形状预埋≠真实供数已到。仍缺：主工程登记路由或按本形状直供
真实载荷/全集导出（11 条逐项）、正式阈值定版（R15/REVIEW11/
R20/REVIEW12）、C26 capture/import 授权、正式入口宿主侧接线
（中央集成把 `supplyDirect11(ledger26Supply(), hostDirect)` 接
入挂载面，本路未改 live-entry 防并行冲突）、真实回包逐卡、
真机/盘中、中央裁决、全量回归+CI。待中央统一攒批推送 #1149。

## 08闭环机制：宿主侧正式入口接线（2026-12-19 22:53）

绑定账本26不换任务。上一波剩余「正式入口宿主侧接线」已落地，
11条从形状预埋推进到供给→落账→派发回读完整闭环（离线口径）：

- `muse-live-entry.mjs`：mount 新增 `ledger26Direct11`（初始
  直供 map，身份清除同步清）/ `getLedger26Direct11`（宿主
  provider）选项；`ledger26Direct11Summary()` 预检汇总只报
  编号集/缺字段不回显直供值；`supplyLedger26Direct11(host?)`
  仅 ready 条目经 edit 门控 c1 落账，view/未知零落账，账本
  未供给如实 missing 入口不自建。
- 已落账直供冻结副本供 `dispatchLive` 同编号回读：身份键
  （poolId/day/runId/strategyId/batchId/archiveId/code）供
  ledger7 定位，聚合视图经 c1 `read*` produced payload 供
  `supplyById` 提取（原始行不冒充聚合）；宿主 executionSupply
  已供同编号不覆盖。合成直供齐备时 11/11 落账 recorded 且
  dispatchLive 逐号 `ready`、missing=[]，但 ok 恒 false
  （externalRemaining 未消除），不转完整不签收。
- 根因修复 `muse-p1a-closeout.mjs` unwrapRouteTable：正式入口
  给空载荷注入会话 role 后 `{role}` 被误判直供，挡住账本7
  回读与 supplyById；仅 role 键按无直供处理。
- 正式页 `muse-live.html`：`getLedger26Direct11` 只认宿主注入
  `window.__FAYO_LEDGER26_DIRECT11__`，本页不自造直供值；
  `__FAYO_LEDGER26_DIRECT11_STATUS__` 只读核查。
- 已有公开值逐号闭环：仅 C26 能闭——真实新浪日K 60根样本
  （`fayo-distill15-sina-daily60-sample-20261219.json`，600000）
  经正式入口落账 recorded、dispatchLive ready；采集/导入
  授权仍外部，ok=false。其余10条公开值无后端真值（学习档案/
  代码集/运行日志/扫描状态/信号账本/选股复盘/胜率样本/历史
  档案/策略排行/明日计划），逐项外部缺供，不拼凑造数。
- 验证：新增 `muse-ledger26-direct11-live-entry-08.test.mjs`
  5/5，与 direct11 形状 + ledger26 入口合跑 16/16；关联
  p1a-closeout + live-entry + ledger26-supply 31/31。架构
  门禁 1 红为并行线新文件 `muse-distill15-paper-closure.mjs`
  弱 ok，非本路，已登记待其整改，攒批前复跑。

### 逐号状态（完整 / 最后一步 / 外部）

- 真正完整（转完整）：0/11。326 还剩 326，签收新增 0。
- 只差最后一步（宿主真实直供一到即可落账回读 ready）：
  EV09/EV10/R14/R15/R18/REVIEW09/REVIEW11/REVIEW13/R20/
  REVIEW12 共10条，缺主工程登记路由或按形状直供真实载荷/
  全集导出；其中 R15/REVIEW11/R20/REVIEW12 另待正式阈值
  定版。C26 公开样本已闭环到 ready，差采集/导入授权与
  中央裁决。
- 外部记录：真实供数、阈值定版、C26 授权、登录逐卡、
  真机/盘中、全量回归+CI（中央攒批推送 #1149）。
