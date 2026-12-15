# 天枢智策 UI 集成（2026-12-15，独立 PR，暂不合并/不切换入口/不部署）

基线 dev `3618cbcc`。完整界面写入 `V6_BO/public/nova/tianshu.html`（单文件四分区：样式/结构/适配层/UI），
原 `public/index.html`、`public/mobile.html` 与正式入口映射未改，旧界面作回退。默认 `mode:"mock"` 演示预览并明确标识；
切 live 只请求下表已核对存在的真实路由，失败/未联调显未接通，不回退演示冒充真实。不改选股/策略/飞书/复盘/后台逻辑，
不影响原 80 项/452 条验收，零新增费用。

## 真实接口映射（已与 server.js 路由核对存在；字段级联调待统一阶段逐卡完成）

| 适配入口 | 真实路由 | 备注 |
|---|---|---|
| market() | GET /api/state | 快照/指数；mobile-digest、reference-indexes 亦存在 |
| opportunities() | GET /api/quant-picks | 七池另有 auction-resonance、intraday-strong、wash-trend、preseal、shortline、v6/matches，逐池切换待联调 |
| stock() | GET /api/analyze | kline-marks 存在 |
| kline() | GET /api/kline | 日/月/年参数口径待联调 |
| holdings()/risk() | GET/POST /api/holdings | 写操作确认与权限待联调 |
| review() | GET /api/decision-center/pick-review | auction-log/auction-review、learn-status 存在 |
| pushLog() | GET /api/push-log | 回执状态字段待联调 |
| pushPrefs()/config | /api/config | edit 权限、密钥不回显 |
| testPush() | /api/test-push | 真实发送，须二次确认 |
| diagnostics() | GET /api/diag | readiness 字段待联调 |
| search() | GET /api/search | |
| auth.me() | GET /api/lock/status | devices、lock/change、lock/phone、auth/code 存在，写操作待联调 |
| research.capitalPolicy() | GET /api/research/deep/capital-policy | edit 只读 |
| research.* | GET /api/research/evidence-workbench | opportunity-radar、investment-assistant、strategy/dashboard、paper 存在，逐卡细分待联调 |

## 缺失/待登记（不重复开发后台）
- 字段级形状适配（各路由返回 → 卡片字段）未做，属统一联调阶段。
- 七池逐池入口、auth 写操作（改密/设备/找回）、推送偏好写、检测单项触发，未接线，live 下显未接通/报错不冒充。
- 正式入口切换、SW precache 纳入、生产部署均不在本 PR。

## 验证
- `V6_BO/tests/tianshu-ui-integration.test.js`：适配层/mock-live 诚实性/endpoints 路由存在性/原入口未改。
- 本地硬门禁结果见 PR 正文。

## live 实际调用（2026-12-15 补充）
- `?live=1` 切 live：market/opportunities(七池逐池路由)/stock/kline(月年由日K聚合)/search/holdings/risk/review/pushLog/diagnostics/auth/testPush(POST) 均实际请求真实路由并归一化渲染；同股注册表跨卡一致；失败显未接通不回退演示。
- 本地隔离服务实测：`/nova/tianshu.html` 200、`/api/state` 200、`/api/lock/status` 200（feishuReady=false，如实未验证真实通道）、`/api/diag` 200 ok、`/api/search` 200（本地无快照 items 空）、`/api/quant-picks` 200（本地无归档 items 空、canTrade/canNotify=false）。本地无真实行情快照/飞书配置，真实数据正确性待统一联调在真实环境逐卡验收，不冒充。
- 缺口登记（经 #168 与 GPT 协调，不重复开发）：字段级形状逐卡核对、auth 写操作、推送偏好写、检测单项触发、研究子卡细分入口。
