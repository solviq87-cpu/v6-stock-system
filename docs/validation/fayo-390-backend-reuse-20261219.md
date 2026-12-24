# 390 后台接口可复用盘点（2026-12-19）

> 范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src`，只读盘点，
> 未改代码、未推送、未合并、未部署、不签收。正式签收仍 453/1229，新增 0。
> 依据（机器提取，非手抄）：`muse-wiring-registry` FIELD_BINDINGS（268 字段）、
> `muse-wiring-permissions` 白名单、`muse-wiring-write` WRITE_READBACK_ROUTES、
> `V6_BO/server/` 四模块、SPECS_423、C329_BINDINGS 标题路由、
> `muse-p2a-fdget158`、`muse-p3a-write-closeout`、`muse-p2b-permission-guard`；
> 390 分桶引 `fayo-390-ledger-20261219.md`，接线状态引
> `fayo-390-wiring-map-20261219.md`，模块复用引 `fayo-reuse-inventory-20261219.md`
> （本文件只盘**后台接口**，不重复模块清单）。
> 口径铁律：`路由被引用 ≠ 白名单放行 ≠ 处理器已注册 ≠ 真实回包验收 ≠ 签收`。
> 本地源无主工程后端实现，凡称「可复用」均指契约/白名单/字段表已在仓内
> 对齐、可直接对接主工程既有接口；接口在生产是否真实存在与回包形态，
> 须登录真实回包逐条验证，本盘点未验。

## 结论：五档复用判定

| 档 | 接口面 | 判定 |
|---|---|---|
| A 直接复用（读） | 白名单 GET 68 条（view 可读 24、edit-only 44） | 权限真源已定版，候选页/提取器可直接按路由取数；只差正式入口挂载+真实回包 |
| B 复用写链（须注入） | 白名单 POST 9 条 + 回读映射 9 对 + `V6_BO/server/` 执行器 | 规格/幂等/回读/身份模块齐备但未挂载，主工程注入真实 apply/readback 后复用；不得前端直发冒充 |
| C 有引用、不可直接复用 | 注册表/标题引用的 POST 中 13+ 条不在白名单（见 §3） | 查询型还是写、幂等/回读/权限字母未定性；扩白名单须主工程逐条裁决，禁止批量放行 |
| D 无接口、靠上游/新建 | 390 中无独立路由者（见 §2 各桶） | 靠上游载荷字段、样本导出或后端账本新建，前端复用不了不存在的接口 |
| E 敏感/预认证、禁止匿名复用 | lock/auth/config 类 POST + 预认证窄入口 | 须后台真实身份/限速/一次性票据承接；前端守卫不构成权限 |

## 1. 可直接复用的接口面（A+B）

### 1.1 读接口（A）

- 权限真源 `muse-wiring-permissions.mjs`：`READ_ONLY_ROUTES` 68 条 GET，
  其中 `EDIT_ONLY_ROUTES` 44 条仅 edit 可读，view 可读 24 条；
  未知角色/路由/方法默认拒绝。正式集成直接复用此真源，禁止各处再抄白名单。
- 字段注册表 `FIELD_BINDINGS` 268 字段覆盖 42 条 method+route
  （GET 23 路由/181 字段、POST 19 路由/87 字段），40 卡逐卡字段
  已绑定路由/路径/类型/权限字母，可直接驱动逐卡取数与深消费；
  其中 GET 侧与白名单全对齐（edit 判定全放行）。
- 高复用读路由（字段绑定数）：`GET /api/state` 20、`/api/kline` 15、
  `/api/holdings` 12、`/api/v6/matches` 11、`/api/preseal` 11、
  `/api/analyze` 10、四池（quant-picks/auction-resonance/intraday-strong/
  wash-trend）各 8–9、`/api/shortline` 8、`/api/diag` 7、
  `/api/decision-center/pick-review` 7。390 多桶共用同一批读路由
  （见 §2），一处真实回包样本可同时喂多桶复核，不要逐桶重复取数。
- research 读路由组（stock-memory/stock-observations/
  stock-observation-status/news-evidence/public-sectors/workspace/
  agent-status/adaptive-latest/learning-runtime/capabilities 等）
  均在 edit-only 白名单内，P1-A 中等 21 中 11 条独立 GET 即在此组
  （FN085/015/079/080/084/081/076/092/094/100/102），提取器已接，
  只等真实回包。

### 1.2 写接口与服务端执行层（B）

- 白名单写路由仅 9 条 POST：`/api/backtest`、`/api/holdings`、
  `/api/fast-stock-moves/watch`、`/api/opportunity-radar/receiver`、
  `/api/risk-workbench/alerts`、`/api/lock/pending-approve`、
  `/api/lock/revoke`、`/api/lock/devices`、`/api/paper`；
  后三条为敏感写（`SENSITIVE_WRITE_ROUTES`），须后台真实身份校验。
- 每条写路由已有回读映射 `WRITE_READBACK_ROUTES` 9 对
  （如 backtest→`/api/backtest/result`、pending-approve→
  `/api/lock/pending-list`、revoke/devices→`/api/lock/devices`、
  alerts→`/api/risk-workbench`），写后回读核对可直接复用，
  不必新造回读口径。
- 服务端隔离模块 `V6_BO/server/` 可整套复用、待主工程注入挂载：
  `muse-server-auth`（token 验签/服务端会话/角色真源）、
  `muse-server-write`（规格校验→幂等→执行→回读）、
  `muse-server-handler`（401 身份→403 权限→501 未注册→GET 脱敏/
  POST 写闭环）、`muse-atomic-claim`（跨进程原子占键）。
  现状：不监听端口、不读生产配置、readHandlers/writeHandlers
  均靠注入——**处理器未注册时如实 501**，复用前提是主工程注入
  真实数据/落库实现，本盘点不宣称已接通。

## 2. 390 各桶的后台接口复用面（对账 390）

| 桶 | 条数 | 可复用接口面 | 不可复用/缺口 |
|---|---:|---|---|
| P1-A | 43 | 中等 21 中 11 条独立 GET（research 组+`/api/kline-marks`，A 档） | 10 条靠上游载荷字段（D）；复杂 22 在 SPECS_423 中**全部无 route**（D，须后端账本/数据源新建：分母/胜率/cohort/封单、ETF/政策新闻/运行日志、回测/助手/明日计划、R22 真机） |
| P1-B | 113 | 复杂 50 中 16 条标题 POST 在白名单内（`/api/holdings` 11、`/api/paper` 5，B 档写链） | 中等 63 标题均无路由（D，须 `createReconHealthReadHandler(loadRows)` 样本导出注入+分母指纹）；复杂 23 条 research 类 POST 不在白名单（C，见 §3）；11 条无路由（RT041/042、R21、C15、RT011、RT065、SYS31、UI06、ACT14/15、RT071，D/外部） |
| P2-A | 52 | 52 条字段全落在 20 条 GET 路由上，edit 白名单全放行（A 档）；view 仅 23 条可达，其余 edit-only 不得降权取数 | 接口可复用但**契约未定**：对象/整行子键、单位、权限/配置真值须后端真回包样本逐字段定（FD005/118/119/091/261 等 needs-backend）；路由在≠字段语义已核 |
| P2-B | 69 | 51 条契约已接 hub（路由 29+专用 2+动作 11+自定义 3+SYS/报告/状态 6），复用 `permissionFor` 真源判定 | 18 条 blocked：T 字母 3 定义、预认证 7 窄入口、RT095 V/E 冲突等（E/裁决）；51 条后端权限真值/step-up 绑定未验，守卫通过≠后端放行 |
| P3-A | 77 | lock4 在敏感写白名单内（pending-approve/devices/revoke，B 档，隔离干跑已成） | query15 全为 POST 且不在白名单（pending-list 6、evidence-workbench 3、public-context/linked-intelligence/public-factors/disk-scan/learning-runtime/cache-scan 各 1，C 档查询定性）；pool35 四池 POST 不在白名单（C，POST 定性/幂等/回读未定，现仅响应终态校验）；sensitive23 共 10 路由不在白名单（E，见 §3） |
| P3-BC | 36 | 无新增后台接口需求，复用既有读路由回包+仓内权威名册组装证据 | REPORT04/11 权威分母、SITE05 真实隔离入口引用待主工程（D）；STATE/真机/盘中/长周期为外部实证，非接口问题 |
| **合计** | **390** |  | 43+113+52+69+77+36=390，与台账对账无差 |

## 3. C/E 档：被引用但不在白名单的 POST（不可直接复用清单）

注册表 19 条 POST 路由中 13 条不在写白名单（机器核对
`permissionFor('edit',…)` 全拒）：

- 四池 POST：`/api/quant-picks`、`/api/auction-resonance`、
  `/api/intraday-strong`、`/api/wash-trend`（各 8–9 字段，
  与同名 GET 并存；pool35 依赖此组）；
- 查询/计算型 POST：`/api/research/evidence-workbench`、
  `/api/lock/pending-list`（GET 版在白名单、POST 版不在）；
- 敏感/认证 POST（E 档）：`/api/config`、`/api/lock/change`、
  `/api/lock/forgot`、`/api/lock/verify-code`、`/api/lock/bind-phone`、
  `/api/auth/code`、`/api/test-push`。

注册表外、仅标题/规格引用的 research POST（P1-B 复杂 23 +
P3-A query/sensitive 中的 research 组）同样不在白名单，如
`/api/research/{adaptive-market,complete-run,scan,ledger,cache-ledger,
disk-ledger,disk-save,disk-scan,cache-scan,observed-regime,live-market,
import-workbook,history-refresh,decision-pipeline,rule-comparison,
order-account,paper-account,public-context,linked-intelligence,
public-factors,observe-stock,sector-capture-relations}`、
`/api/reference-strategy-research`、`/api/learn-status`(POST)、
`/api/research/strategy36/observe`。

处置口径（防假复用）：

1. 上述 POST 在主工程逐条定性（只读查询/计算扫描/真实写）、
   定权限字母、幂等与回读契约之前，**一律按不可复用登记**；
   前端现有隔离干跑/响应校验只封假成功，不构成接口已通。
2. 禁止为推进 390 批量扩白名单；扩一条须带原反例
   （错路由/错 method/自报身份/垃圾值全拒）与后端身份校验证据。
3. ack/回读形态碰撞三处（FN100 conditions[].ok、FD064 ack state、
   FD086 revoked）须主工程定契约或词表豁免后，相关写路由才算
   可复用闭环，前端不自行放宽判定。

## 4. 复用顺序建议（给中央攒批/主工程）

1. 先用 A 档 68 GET + 注册表 268 字段跑登录真实回包逐卡
   （40 卡 responseVerified 现 0/40），一处样本多桶复用；
   P2-A 52 借此定子键/单位，P1-A 11 条借此复跑提取器。
2. B 档 9 写路由由主工程注入 server 四模块的真实
   apply/readback 后再谈写闭环；敏感 3 条先行身份/归属核定。
3. C 档 POST 逐条定性清单交主工程裁决（四池 4 条影响 pool35，
   优先级最高；research 组按 P1-B/P3-A 依赖排序），裁决一条
   放行一条并补永久回归。
4. D 档不排接口复用：P1-A 复杂 22、P1-B 中等 63 样本导出、
   P3-BC 权威分母分别走后端账本/导出/名册通道。
5. 外部免费行情源复用（腾讯/新浪等）已在模块复用清单与
   核心链登记，本文件不重复；东财分钟资金流维持隔离不采用。

## 5. 三计数与未验（如实登记）

- 本盘点：接口面五档分类完成（A 68 GET、B 9 POST+9 回读对、
  C 注册表 13 条+research 组、D/E 见 §2/§3），390 六桶对账无差；
  未跑专项测试（只读盘点，不以测试数报进展）。
- 1229 分布（冻结基线）：已签 453 + 代码完整等集成 362 +
  还需开发 390 + 外部阻断 24 = 1229，本文件不改分布。
- 正式签收：453/1229，本盘点新增 0。
- 未验：全部接口的真实存在性与回包形态、正式入口挂载、
  server 模块注入挂载、真机双端、自然盘中、飞书实发、
  写实调、全量回归与 CI 终态。未合并、未部署、不申请交付。
