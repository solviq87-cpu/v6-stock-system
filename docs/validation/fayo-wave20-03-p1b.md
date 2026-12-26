# Wave20 第3路：P1-B 模块 hub/入口接线缺口（只读核查）

范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src`（非 git 快照，
无分支/head 可核）。只读静态核查 + 空载荷运行时探针（`dispatchIntegrated`
/ `dispatchTruthFor` / `dispatchLive` 逐编号），未改代码、未跑全量测试、
未推送、未合并、未部署、不签收。编号真源：
`docs/validation/fayo-p1b-handler169-20261219.md`（简单 56 + 中等 63 +
复杂 50 = 169，探针复核去重 169）；剩余口径 P1-B113 = 中等 63 + 复杂 50。
口径：`模块已成 ≠ hub 可达 ≠ 入口可达 ≠ 业务完成 ≠ 签收`，正式签收
仍 453/1229、本路新增 0。

## 1. 结论先行

- hub 层（`muse-integration-hub.mjs:dispatchIntegrated`）P1-B 只接两段：
  简单 56（`p1b-handler169`）+ 中等中对账/策略健康 31
  （`p1b-recon-health-readback`），另 MD17/MD18 经 batch82 市场时效
  分支顺带可达（非 P1-B 专用接线）。**113 条中 hub 可达 33、不可达 80。**
- 入口层（候选页 `muse-candidate.html` btn423 → `muse-live-entry`
  `dispatchLive` → 三派发真源 `muse-dispatch-truth`）：113 条中
  owner=integrated 33、owner=batch72 24、**owner=null 56**
  （中等 12 + 复杂 44），null 者入口直接 fail-closed 未判定，
  连 batch72/423 影子都不跑。简单 56 入口全可达。
- 隔离模块已成但未接 hub/入口的共 6 个（见 §4），覆盖的恰是
  owner=null 与 batch72-only 的大部；接线缺口主要是「中央 import +
  真源名册登记 + 载荷/可信 ctx 注入面」，不是再写判定逻辑。
  但多层判定重叠（p1b82 通用层 vs 专用层 vs batch72 vs recon31），
  接线前必须先定每编号唯一 owner，禁止叠加双判定。
- 正式入口（muse-live.html）在本地源不存在；只有候选页
  `muse-candidate.html` 与旧预览页 `muse-wiring-preview.html`
  （后者不 import hub/live-entry/P1-B 任何模块）。server 侧
  `muse-server-recon` 回读路由只被测试与 README 引用，
  无生产注册点。**P1-B 全部接线目前只到候选页/隔离层。**

## 2. 逐层可达对账（空载荷探针实测）

| 分档 | 条数 | hub wired | 入口 owner | 空载荷状态 |
|---|---:|---:|---|---|
| 简单 | 56 | 56（p1b-handler169） | integrated 56 | rejected 28 / unknown 28，无一冒充完整 |
| 中等 | 63 | 33（recon31 + MD17/18 batch82） | integrated 33 / batch72 18 / null 12 | recon31 全 `incomplete-denominator`；MD17/18 `missing`；余 30 hub `undecided` |
| 复杂 | 50 | 0 | batch72 6 / null 44 | hub 全 `undecided` |
| 合计剩余 | 113 | 33 | 33 + 24 + 56 = 113 | — |

中等 batch72-only 18：wire05 雷达 8（16.a/16.b/20.a/21.a/21.b/22.b/
23.a/25.a）、wire02 6（17.a/27.a/28.a/31.a/31.b/32.j）、wire01 3
（04.a/04.b/SYS04）、wire03 1（14.b）。
中等 owner=null 12：R01/R02/R03/R10/R11/R13/R16/R19/R23、SYS50、
15.b、12.a。
复杂 batch72-only 6：FN038/FN043/FN046（wire03 别名归一）、
FN090/FN115（wire02）、FN110（wire01）；其余 44 owner=null，
含全部 FN 写链、RT041/RT042/RT011/RT065/RT071、R21、C15、SYS31、
UI06、ACT14/ACT15。

计数防混：`INTEGRATION_WIRED.p1b=56` 不含 recon31（另有
`p1bReconHealth=31`/`p1bReconHealth9=9` 键，9 是 31 的子集）；
三键相加即重复计数，汇总方须只取 56+31 且注明 MD17/18 不在内。

## 3. hub 内部接线现状与形状缺口

- `muse-integration-hub.mjs:2,21-23` 只 import 三个 P1-B 模块：
  `muse-p1b-handler-complete`（简单 56）、
  `muse-p1b-recon-health-recalc`（仅取 `RECON_HEALTH9_IDS` 计数，
  判定已统一走 readback 层，无双路）、
  `muse-p1b-recon-health-readback`（31 条）+ `muse-p1b-recon2`
  （双账回读命名入口 `ledgerReconReadback`，无 1229 编号、
  不进 `dispatchIntegrated`）。
- 判定顺序（hub:256-330）：P2-B 守卫 → 简单 56（MD01/02/03/11/13/27
  与 batch82 双核取严）→ P3-BC → P2-A → batch82（MD17/18 在此命中）
  → recon31 → P1-A → P3-A。P1-B 中等/复杂其余编号在此顺序下
  无任何分支，落 `undecided/wired:false`，如实不冒充——缺口在
  「没分支」，不在「分支判错」。
- 形状不统一（入口展示实害）：recon31 结果只有 `status` 无 `state`
  （探针 31 条 `state=undefined`），候选页
  `muse-candidate.html:1107` 读 `integrated.state` 显示为「状态 —」，
  计数判定行靠 live-entry 的 `stateOf`（state??status）才显示
  `incomplete-denominator`。两行口径不一致，用户易误读为无状态。
  MD17/18 经 batch82 返回无 `route` 字段，真源表标
  `batch82-market`，hub 结果本身不自证路由。
- `ledgerReconReadback`/`createReconHealthReadbackHandler`/
  `createLedgerReconReadbackHandler` 三个命名入口候选页、
  live-entry、dispatch-truth 均不消费；只有 server 注入点
  （§5）与测试在用。双读回读闭环在入口层等于不存在，
  入口只能单读派发 recon31。

## 4. 未接隔离模块清单（模块已成、hub/入口未接）

静态 import 核查：以下 6 模块生产代码零引用（仅各自测试；
p1b82 另被 research38b/research16 引用，仍未达 hub/入口）。

| 模块 | 覆盖 | 与现 owner 关系 | 接线前须定 |
|---|---|---|---|
| `muse-p1b-backend10-isolation` | R01/R02/R03/R10/R11/R13/R16/R19/R23/SYS50（10） | 全 owner=null | 需后台实例持有注册表/队列/证据库，同步 `dispatchIntegrated(id,payload)` 形状装不下，须命名入口或 server 路由，不能硬塞派发 |
| `muse-p1b-research38a-pipeline` | 研究前半 19 | 全在 recon31 内（owner=integrated） | 与 recon31 双判定：逐行原始派生 vs 声称复算，二选一为 owner 或定「补充证据不计数」，禁止两路都报 |
| `muse-p1b-research38b-radar` | 研究后半 19（含雷达样本 7） | 53.e/STR05/MD17/MD18 已有 owner，余 15 为 batch72-only 或 null（12.a） | 同上；MD17/18 现走 batch82 时效，接本层须先裁决 owner 迁移 |
| `muse-p1b-ledger-isolation` | FN022–032 + FN035–039（16） | FN038 batch72-only，余 15 null | 有状态账本（revision/幂等/账号隔离），须 server 侧实例 + 可信 ctx.permissions，入口同步派发只能贴标 |
| `muse-p1b-authority-route-contract` | FN040/042–046/097 + RT041/042/011/065/071（12） | FN043/FN046 batch72-only，余 10 null | 文件头明示以本层为准、p1b82 为旧层；接线即须在真源表把 FN043/FN046 owner 从 batch72 迁出 |
| `muse-p1b-research16-idem-readback` | research handler 16 | FN090/FN115/FN110 batch72-only，余 13 null | 隔离 POST→GET 回读闭环，同步派发装不下；同 P3-A19 先例走异步隔离环展示 |
| `muse-p1b82-isolation`（底座） | 82 = 研究 38 + 后端 44 | 与上四行大面积重叠 | 通用层只作底座被专用层委托，不单独登记 owner，防 82 条与专用层双计数 |

无任何隔离模块覆盖的剩余编号：15.b（仅
`muse-semantics-mod060302` 有 partial 语义规格，未进三派发名册）、
R21（飞书实发）、C15（设备授权）、SYS31（长稳）、UI06（验证码）、
ACT14/ACT15（双端真机）、FN114 已在 research16 内。
前 6 条（15.b 除外）属外部/真机/实发，接线解决不了，如实留 null。

已接但只作底座的：`muse-p1b-manifest`（分母指纹）、
`muse-p1b-threshold-contract`（阈值可信注入）经 readback 层与
server-recon 引用，hub 派发可透传 `opts.manifestOpts/thresholdOpts`
（hub:305-313）——但入口层传不进来，见 §5。

## 5. 入口层缺口（候选页 / live-entry / server）

1. **可信注入面在入口断裂**：`muse-live-entry.mjs:dispatchLive`
   组装 opts 只含 `now/tradeDay/roster`（:263-264），
   `manifestOpts/thresholdOpts` 无通道；候选页 `checkCtx()`
   也不产出这两项。后果：经入口派发的 recon31 恒
   `manifest.state=unverified`、`thresholdConfig.state=
   unverified-no-trusted-config`（探针 09.a/11.a/STR05 实测），
   严格分母/阈值契约在入口层永远验不了，只能靠 server 路由或
   直调 hub。接线须给 live-entry 加宿主注入位（同 getSessionRole
   口径，只认宿主不认载荷）。
2. **载荷形状错位**：recon31 需单载荷 `{rows,claimed,ctx,manifest?}`，
   入口载荷来源是手动粘贴 JSON / 宿主注入 `/api/` 路由表 /
   页面已取回包路由表。路由表喂给 recon31 必然 rows 缺失判
   `incomplete-denominator`；真实样本导出没有对应 `/api/` 路由
   喂入点（server 侧 `/api/research/recon-health-readback` 是
   裁决路由、不是样本导出路由）。手动粘贴可达但标注非真实回包，
   不计验收。简单 56 同理多为结构化入参，路由表回包能命中的
   只有少数，入口「可达」不等于「有真实载荷可判」。
3. **owner=null 56 条入口零信息**：候选页只显「不在三派发名册内
   未判定」，不区分「隔离模块已成待接线」（约 50 条）与
   「外部阻断」（R21/C15/SYS31/UI06/ACT14/ACT15）。真源表
   `INTEGRATED_BRANCH_IDS/BATCH72_WIRE_IDS` 无 P1-B 隔离分支登记，
   接线时须同步登记，否则 hub 加了分支、入口仍 null
   （hub 与真源名册是两处真源，靠人工同步，已是漂移风险点：
   真源表手工列分支、hub 手工写顺序，注释称「顺序一致」无机器校验
   覆盖 P1-B 新分支）。
4. **server 回读路由无生产注册**：`V6_BO/server/muse-server-recon.mjs`
   `createReconReadHandlers`（样本 31 双读 + 双账回读，
   edit-only 只读裁决）仅测试（central4/manifest/threshold 三测）
   与 `V6_BO/server/README.md` 示例引用；本地源无 server 启动入口
   把它注册进 `createServerHandler`，`loadRows/loadLedger`
   真实导出函数无注入方。正式后端接线归主工程，此处只登记缺口。
5. **正式入口未挂载**：本地源无 muse-live.html，
   `createLiveEntryMount` 唯一消费方是候选页；
   `window.__FAYO_LIVE_ENTRY__.injectRealPayloads` 注入面
   无宿主调用方（候选页内自挂）。P1-B 简单 56 + recon31 的
   「入口可达」仅指候选页 btn423 逐项校验，不是业务页面功能入口；
   40 卡/业务视图无 P1-B 判定消费点（候选页 import hub 仅
   p1aCoreChain/p2a52CardView/dispatchP3aWriteIsolated 三处）。

## 6. 建议接线顺序（供中央集成，非本路实施）

1. 先修形状与注入面（小、解锁验收）：recon31 结果补 `state`
   别名或候选页改读 `state??status`；live-entry 增加
   manifest/threshold 宿主注入位；真源表与 hub 分支加机器一致性
   校验（每分支编号集 = hub 实际 wired 集，空载荷探针可复跑）。
2. 无状态可同步派发的先接：research38a/b 与 recon31 定唯一 owner
   后接 hub + 真源登记（覆盖中等 batch72-only 18 中的研究类与
   12.a）；backend10 中只读核对类（R01/R02/SYS50）评估同步化，
   其余走命名入口。
3. 有状态写链（ledger16/authority12/research16）走 server 隔离
   实例 + 异步隔离环展示（仿 P3-A19），入口同步派发只贴标
   `classified/isolated, countsAsReal:false`，不执行真实写；
   同步迁移 FN038/FN043/FN046/FN090/FN110/FN115 的 owner，
   batch72 降为影子或移除，防双判定。
4. 15.b 语义规格登记进真源名册（owner 待裁决）；R21/C15/SYS31/
   UI06/ACT14/ACT15 维持 null 并在入口标注外部阻断类别。
5. 每步出口：全量回归 + 原反例复跑 + 空载荷探针复核
   （hub wired / owner 分布变化逐条对账），接线成立不转完整、
   不计签收；真实全集样本、后端 POST 回读、飞书实发、真机、
   正式入口挂载仍属外部/主工程。

## 7. 三计数

- 接线层（本路探针）：P1-B169 中 hub 可达 89（56+33）、
  入口 owner 可达 113（89 integrated + 24 batch72）、
  owner=null 56；剩余 113 中 hub 可达 33/113。
- 1229 分布：未动（冻结 453+362+390+24，派生仅 P1-A21）；
  本路不自报转完整。
- 正式签收：453/1229，新增 0。真实回包、正式入口、真机双端、
  飞书实发、写闭环全部未验；未合并、未部署、不申请交付。
