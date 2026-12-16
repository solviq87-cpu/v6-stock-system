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
- （已由下文补充接通：七池逐池、auth 写、推送偏好/静音/自选、检测重跑。）
- 正式入口切换、SW precache 纳入、生产部署均不在本 PR。

## 验证
- `V6_BO/tests/tianshu-ui-integration.test.js`：适配层/mock-live 诚实性/endpoints 路由存在性/原入口未改。
- 本地硬门禁结果见 PR 正文。

## live 实际调用（2026-12-15 补充）
- `?live=1` 切 live：market/opportunities(七池逐池路由)/stock/kline(月年由日K聚合)/search/holdings/risk/review/pushLog/diagnostics/auth/testPush(POST) 均实际请求真实路由并归一化渲染；同股注册表跨卡一致；失败显未接通不回退演示。
- 本地隔离服务实测：`/nova/tianshu.html` 200、`/api/state` 200、`/api/lock/status` 200（feishuReady=false，如实未验证真实通道）、`/api/diag` 200 ok、`/api/search` 200（本地无快照 items 空）、`/api/quant-picks` 200（本地无归档 items 空、canTrade/canNotify=false）。本地无真实行情快照/飞书配置，真实数据正确性待统一联调在真实环境逐卡验收，不冒充。
- 缺口登记（经 #168 与 GPT 协调，不重复开发）：字段级形状逐卡核对、研究子卡细分入口（auth 写/推送偏好/静音/自选/检测重跑已接通）。

## 剩余独立工作完成记录（2026-12-15 晚，冻结候选）
- CI：head `6420cdb0` 17 项中 15 success、verify failure（53s 快速失败）、visual-geometry 运行中。
  同基线 `3618cbcc` 的 #1122/#1123/#1124 verify 全部失败（#1124 visual 亦失败），判定基线 CI 前置问题，
  非本 PR 引入；登记不拿 CI 试错、不改无关文件，待 GPT 统一审计处理基线。
- 写操作接通（live，沿原权限/OTP 机制，二次确认保留）：
  改密 POST /api/lock/change（编辑/只读，OTP_REQUIRED 时经 forgot purpose=change-password + verify-code 取 otpToken）；
  设备 GET /api/lock/devices + pending-list，批准/拒绝 pending-approve，撤销 lock/revoke，清理 prune；
  授权码 POST /api/auth/code；找回手机 GET lock/phone、bind-phone（适配层已备，UI 更换入口待统一联调接表单）；
  推送偏好 GET/POST /api/config investmentAssistant 部分更新（enabled/categories/mode/minimumPriority/
  quietHours/maxOrdinaryPerDay/cooldownMinutes + expectedRevision 乐观锁，保存前确认，edit 权限沿原机制）；
  单只静音 POST /api/holdings {action:'mute',code,muted}（持仓静音语义，非持仓后端如实拒绝）；
  特别关注/自选 GET/POST /api/fast-stock-moves/watch（自选监控，上限 20 只，可带价格条件；
  opportunity-radar receiver focus[] 仅雷达接收关注标记，不作推送关注）；
  检测单项 live 重拉 /api/diag、风控巡检 live 拉持仓接口；testPush 后日志以后端为准不本地伪造；
  日志重试/查状态 live 封堵（未知不盲重发）；身份切换/退出 live 明示走正式入口；模式切换整页重载防半屏演示。
- 逐卡字段核对：state.dashboard.indices/sectors/mood、quant-picks items、analyze code/name/price/pct/brief/wash、
  kline rows(date/open/high/low/close/volume)、search items(code/name/price/pct)、holdings 编辑权限门禁、
  push-log 编辑权限、pick-review day/revision 参数校验、diag buildSelfCheck，均与适配层归一化对齐；缺字段标未知不编造。
- 缺口登记（依赖 GPT/生产，统一联调验收，不重复开发）：
  1) 推送偏好/静音/特别关注/自选已接通（见上）；剩余：非持仓股静音无后端语义、量比/证据分自选条件无对应
     condition 形状、发送通道切换走飞书通道变更流程，验收=统一联调逐项核对；
  2) 飞书通道变更表单（settings/feishu 候选确认码全流程）：原型仅说明弹窗，验收=统一联调按 nova operations 同契约接；
  3) 找回手机更换表单 UI、研究子卡细分入口、SW precache、正式入口切换：统一验收后进行；
  4) 真实数据正确性：本地无行情快照/飞书配置，验收=生产环境逐卡 live 核对；
  5) 基线 verify/visual 失败：GPT 全仓审计处理后本 PR 重跑 CI。
- 冻结：本候选保留 PR #1125，暂不合并、不切换正式入口、不部署。

## 最终前后台统一集成（2026-12-16）
- 同步最终 dev `b23623a7`（合并无冲突），继承交接资料 `docs/validation/fayo-muse-handoff-20261215/`
  （268 字段记录、40 卡验收表原字节保留）；51 条延期不变，三项生产待办
  （网关兼容/归档内存与九字段/BACKUP_SOURCE_CHANGED）保留归 GPT/WorkBuddy，不阻塞工程集成。
- 修复三处锁定误报：liveGet/livePost 统一判定 `locked/needPassword===true` 返回 LOCKED 错误信封，
  覆盖 GET /api/quant-picks、GET /api/push-log、POST /api/fast-stock-moves/watch，锁定不渲染成功、写不显示已保存。
- 外部字体门禁：移除 Google Fonts 外部资源，改系统字体回退（Songti/PingFang/YaHei/ui-monospace），
  保留定版视觉令牌与布局，不新增外部依赖/费用。
- 持仓布尔约定：mute 动作使用 `{action:"mute",code,muted:boolean}`，与当前合同一致，测试锁定。
- 自定义 apiBase 切换整页重载（apiBase 仅接受 https），避免演示数据残留与旧身份在途操作。
- 验证：定向测试 tianshu-ui-integration 6/6；`npm run check` 通过；隔离服务实测
  `/nova/tianshu.html` 200、`/api/lock/status` 200（feishuReady=false 如实）、
  `/api/quant-picks` 200（本地无归档空池）、`/api/push-log` 200。
  本地全量 `npm test`（并发 2）：16500 tests / 16439 pass / 55 fail / 1 cancelled / 5 skipped，
  失败均为基线负载/ML-Python/日历锁类且与本改动无交集（无 tianshu 用例失败），如实登记不冒充零 fail；
  以 CI verify/visual 终态为准。
- 逐卡验收：40 卡真实路由映射与写操作接通见上文及交接 cards.csv；真实数据正确性、iOS 真机、
  飞书实发、正式入口切换属生产待验证，合并后等待统一生产发布，不部署、不切换现网、不虚假签署生产验收。
