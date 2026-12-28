# 326 模块15 · C3 内键真值 7 条（2026-12-19）

> 范围：#1149 本地源，未合并、未部署、不签收、零新增费用。
> 编号：FD004、FD005、FD017、FD091、FD118、FD119、FD261。

## 本批成果（复用既有隔离契约，不重复开发）

- 生产者/双读：`muse-backend-producers.mjs` 的 `P2A7_CONTRACTS` /
  `readP2aField`（muse-isolated-v1）。
- 消费端：`muse-p2a-complex52.mjs` 的 `p2a7Row`，证据统一带
  `contract:'muse-isolated-v1'`、`countsAsReal:false`、
  `truthStatus:'isolated-contract-unconfirmed'`、`dated/tradeDay`、
  `unknownKeys`、`missingFields`；敏感值不回显。
- 冲突登记：同文件导出 `P2A7_INNERKEY_CONFLICTS`，逐条登记仓内
  旧形状/语义表与隔离契约的不一致（FD004 reason、FD005 单键
  tradingDay、FD017 列表行形、FD091 旧 templates 形、FD118
  generatedAt、FD119 round、FD261 单键 enabled）。旧形状一律
  needs-backend，不别名映射、不消费。
- 日期三条（FD005/118/119）无可信 tradeDay fail-closed
  undetermined；旧 stale、未来 invalid；FD004 null 走契约面
  ok-null 并标注生产真值待确认，旧快照 null 不报 ok-null。

## 验证（本代理复跑）

`node --test muse-p2a-internal7-date-coverage + muse-p2a-complex52
+ muse-backend-producers`：35/35 pass，fail/cancelled 0。
含 326-15 新增反例（null 契约面、契约全形只记隔离 consumed、
敏感值不回显、冲突登记逐条）。

## 口径（如实）

- 转完整 **0/7**；326 剩余不变，正式签收 453/1229 新增 0。
- 隔离契约是 #1149 新定内键，非生产后端真值；须登录真实回包
  逐条核对内键。若主工程生产内键与契约冲突，7 条整组移 E3
  外部重算，确认前不转完整、不计签收。
- 待中央：统一攒批推送 #1149（本地全量门禁后串行推，防限流）。
