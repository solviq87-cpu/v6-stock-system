# 326 协调波次表（2026-12-19 晚，协调子代理）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149，
> 未合并、未部署、零新增费用、不签收、不申请交付。
> 本文件只做协调与实测登记，不改分布、不自报转完整。
> 实际并发如实：本协调代理深度 2/2 不能再派子代理，自身并发=1；
> 其余并行组由父代理调度（本地源 13:55–14:02 UTC 有 70 文件落地，
> 含任务D 63提取器/统一供数/206全双跑、UI冻结壳恢复、batch94、
> remaining7-taskc）。禁止虚报 200 并发。

## 实测基线（本代理复跑，非抄台账）

- 台账解析 326 唯一；空载荷 `dispatchByTruth` 逐项：
  missing 144 / rejected 34 / partial 1（REPORT03 未达标）/
  incomplete-denominator 30 / classified 69 /
  classified-isolated-contract 48；`ok:true` **0/326**；耗时约 3.4s。
- 派发真源：union 741，owner integrated 692 / batch72 49 /
  dispatch423 0；shadowed 206、dualRunRecommended 144（与任务D
  口径一致，五类数字重叠不可相加）。
- 接线层：已接可达 150 + 隔离层 176 + 未接 0 = 326；外部 43 另计。
- **转完整 0/326，剩余 326；正式签收 453/1229，新增 0。**
- 真实历史（2026-12-18 收盘，批次b）：consumed 15 / undetermined 1 /
  其余 310 须后端真值；consumed ≠ 转完整。

## 转完整口径（统一，不许各组自创）

五条件缺一不转：①标题语义逐项实现且正式入口单链可达
（编号映射/注册表/通用判定/隔离贴标不算）②缺失/拒绝/冲突
如实呈现（不填零、不借旧值、不估算冒充）③原反例复跑+永久
回归 ④证据边界标注（来源/时点/adapter-mapped 不冒充后端
回包）⑤中央/主工程裁决登记。开发侧只提候选，不自报转完整。
合成样本只到候选；真实历史只验消费/复算语义，不验盘中新鲜度、
池资格、生产权限。

## 20 路一波分工（按共同依赖，非按编号均分）

文件边界原则：每路只改自己 owner 模块 + 自己专项测试 + 本凭据
追加节；`muse-live-entry.mjs`/`muse-integration-hub.mjs`/
`muse-dispatch-truth.mjs`/`muse-live.html` 为中央串行文件，
各路只提需求不直改，中央攒批统一集成、串行推送防 GitHub 限流
（同类 10–20 组攒批、本地等价全量 fail/cancelled=0 才推）。

| 路 | 共同依赖 | 覆盖编号 | owner 文件（互斥） | 本波交付标准（业务真跑通） |
|---|---|---|---|---|
| 01 | P3-BC 证据生产 | A18+B3=21 | muse-p3bc-closeout / muse-p3bc36-evidence | 证据原件逐编号产出→overlay 判定，缺权威分母如实 missing |
| 02 | 对账全集/分母指纹 | B1 9 + C2a 分母子集 | muse-p1b-recon-health-* | 真实全集行复算+指纹，历史行标注不冒充当时名册 |
| 03 | 权限白名单真值 | B2 51（前半） | server/muse-server-permission | 白名单逐条核对+step-up 绑定，守卫过≠后端放行 |
| 04 | 权限/预认证承接 | B2 51（后半）+C4 7 | server/muse-server-preauth / p2b-entry | server 入口承接+session 真源复跑 |
| 05 | 字段供数·行情类 | B4 45 中行情可供 | muse-p2a-producer-feed / fdget158 | 真实历史注入逐条 consumed/如实 missing+反例 |
| 06 | 字段供数·后端类 | B4 45 中 lock/config/holdings 等 | muse-backend-producers | 路由回包形状供数翻译，缺回包不造 |
| 07 | P3-A 写执行回读 | B5 19 | muse-p3a69-local-backend | 本地写+回读+账号隔离逐条，隔离不计真实 |
| 08 | P1-A 账本供数 | C1 17 | muse-p1a-p1b-ledger26-supply | 账本输入供数+提取判定，合成只到候选 |
| 09 | 研究复算样本 | C2a 38（前半） | muse-p1b-research38a-pipeline | 样本全集 ingest+复算执行回读 |
| 10 | 研究/Radar 样本 | C2a 38（后半） | muse-p1b-research38b-radar | 同上，合法样本源核实失败整组移外部重算 |
| 11 | backend10 执行供数 | C2b 10 | muse-p1b-backend10-isolation | 已接 owner，执行供数翻译逐条 ok/如实拒绝 |
| 12 | research handler 执行 | C2c 16 | muse-p1b82-execution（handler 面） | 非 classified 贴标：真执行+回读 |
| 13 | 账本写链持久化 | C2d 28（holdings/paper） | muse-p1b82-execution（账本面） | 幂等+重启恢复复跑 |
| 14 | authority/route 契约 | C2d 28（authority/route） | muse-p1b-authority-route-contract | 后端契约真值核对，缺真值如实 |
| 15 | 内键真值 | C3 7 | muse-p2a-complex52（内键面） | 内键逐条核对，冲突整组移 E3 |
| 16 | 四池 POST 语义 | C5a 35 | muse-p3a69-entry-display / pool 面 | 池语义裁决前只做本地执行回读，不转 |
| 17 | sensitive 定性 | C5b 15 | muse-p3a-role-gate | 身份/落库定性待裁决，本地执行证据单列 |
| 18 | STATE/UI05 | C6 8 | muse-p3bc21-producer | STATE 生产注入真值缺失如实，UI05 离线复跑 |
| 19 | 63 提取器供数 | 63（与 326 交集 0，P1-A 116 内） | muse-p1a-closeout | 路由回包/池分母逐条供数，不计 326 转完整 |
| 20 | 206 遮蔽/144 双跑分歧裁决准备 | 206 中 326 内 53 | muse-dispatch-truth（只读分析，中央改） | 影子 vs owner 分歧逐条清单供中央裁决 |

103 rolePermission：与 326 交集 58（B2 51+C4 7），归 03/04 路，
粗粒度 handler 不是执行路径，不改标签冒充。
29 无统一入口：仓内无对应编号清单（任务D 实测），已补
executionSupply 统一供数+p3a69 统一派发执行；待中央指明
编号后逐条复核，不虚构清单。

## 剩余真阻断分类（326 一条不转的理由，按性质）

- 真值型（开发侧不可自产）：B2 白名单、C3 内键、C5a 池语义、
  C6 STATE 生产注入、B3 权威分母、B1/C1/C2 全集供数、
  池成员资格、账本/研究样本真源。
- 执行型（可自主推进）：C2b 执行供数、B4 行情字段扩供数、
  B5/C2c/C2d/C5 本地执行回读逐编号登记、C4 server 承接、
  A18 证据生产复跑、63 提取器供数。
- 验收型（另计不卡开发）：登录真实回包逐卡、真机双端、
  自然盘中、飞书实发、真实写实调、全量回归+CI 终态、签收。

## 下一波清单（本波后按序）

1. 中央裁决：A18 候选、FD024/FD138 候选、206 分歧口径、
   FD173 卡层 vs 326 层口径不一致、29 编号清单指明。
2. 真实后端回包注入（登录会话喂数路由）逐项复跑 326，
   替代继续扩行情源。
3. 执行型六项逐编号证据包（编号/实现路径/真实注入来源时点/
   反例复跑/边界标注）齐后进待裁决队列。
4. 盘中子集（quote 新鲜度/三池一致性/池更新/飞书自然触发）
   自然盘中验，不冻结全体。
5. 全量回归攒批门禁 + 串行推送，CI 限流时暂停远程不降门禁。

## 本波集成门禁实测（协调代理，2026-12-19 22:12 CST）

- 本地全量 `node --test V6_BO/test/*.test.mjs`（295 文件）：
  tests 2505 / pass 2504 / fail 0 / cancelled 0 / skipped 1
  （LIVE 小量公开请求离线跳过），exit 0，耗时约 339s。
  fail/cancelled=0 满足攒批推送门禁前置；推送由中央串行统一
  执行，本代理未推送、未合并、未部署。
- 同期并行组落地（避冲突未直改）：任务D 63/统一供数/206全
  双跑、UI 冻结壳恢复、remaining7 任务C 策略证据贯通、
  独立审查分支 B 36 组接收（复用 34/36，剩余 F1 候选页
  401 深链、F5 920xxx/decisionClock 候选页段待 A 分支逐段
  适配，勿整页覆盖）。
- 全量绿 ≠ 转完整：转完整仍 **0/326，剩余 326**；正式签收
  453/1229 新增 0。下一波按上表 20 路推进，优先执行型六项
  + 中央裁决五项 + 真实后端回包注入。
