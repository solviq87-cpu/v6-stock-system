# batch72-only17 hub 接线批量（加速批-模块，2026-12-20）

只 #1149 本地源，未推送/未合并/未部署，不介入 #1148，零新增费用，工作台未写仓库。

## 根因

P1-B82 名册中原 batch72-only20，FN038/043/046 先行迁 hub 后余17号
（14.b、16.a、16.b、17.a、20.a、21.a、21.b、22.b、25.a、27.a、
28.a、31.a、31.b、32.j、FN090、FN110、FN115）此前仅 batch72
wire01/02/03/05 判定，hub `dispatchIntegrated` 恒
`undecided/wired:false`，入口层只能走 batch72 一路、与 hub 分叉。

## 接线（单一判定真源，不双判）

- `muse-integration-hub.mjs`：新增 `BATCH72_ONLY17_HUB_IDS/
  BATCH72_ONLY17_HUB_WIRING` 与 dispatchIntegrated 分支
  `p1b-batch72-hub`（wire03 分支后、p1b82 前），委托
  `dispatchBatch72` 中央派发原判定（wire 路由顺序/wire10 信封
  prepare/归一封顶不另写）；名册由真源派生不手抄
  （P1B82 ∩ batch72 五路，剔除 hub 其他分支/423 已认领与已迁
  wire03 三号；其他认领按来源重算，STR05/MD17/MD18 同时在 wire
  与 recon/batch82 名册不被抢线）；大小写归一；拒绝/模拟信封先经
  `payloadRejection/simulatedMarker` 整包拒。结果 state 归一
  （wire01/02 的 status/evidence.state），恒 `wired:true,
  level:partial, proof:isolated, countsAsReal:false,
  realPost:false, signoffDelta:0`。
- `muse-dispatch-truth.mjs`：INTEGRATED_BRANCH_IDS 同批登记
  `p1b-batch72-hub`（顺序与 hub 一致），17号 owner 迁 integrated、
  batch72 记影子、dualRunRecommended=false；batch72-only 登记
  17→0，verify 硬门同步逐号核 owner/分支/影子。
- 计数：union 741 不变，byOwner integrated 695→712 /
  batch72 46→29 / dispatch423 0；memberships integrated 712；
  integrated∩batch72 26→43、shadowed 209→226。

## 验证（实跑）

- 空载荷17号 hub 全 `wired:true/route:p1b-batch72-hub`，
  missing 8（14.b/17.a/27.a/28.a/31.a/31.b/32.j/FN110）+
  rejected 9（wire05 七号守卫拦截、FN090/FN115 动作串项），
  ok/countsAsReal 恒 false，不冒充完整；与 dispatchBatch72
  直调 state 逐号一致。
- 模拟/拒绝信封17号全 `rejected`；大小写归一（16.A/fn110）正确；
  STR05/MD17 既有认领不被抢。
- 新增永久回归 `muse-batch72-only17-hub-wiring.test.mjs` 2 项；
  合跑新测+fn038+dispatch-truth+central-shared+central7+
  live-entry+batch72-dispatch **35/36 pass**，1 红为并行线
  `muse-real-cards-d.mjs` 含 node: 引用进 hub 传递依赖
  （central7 浏览器安全），非本批引入、未擅改；
  ready100 next18/c2d28 组装合跑全绿（c2d28 的 FN038 旧断言
  同根因一并同步）；架构门禁 1 红为并行新模块
  `muse-checkpoint9-backend-sample-pack` 未接判定真源，非本批。
- 既有计数/owner 断言同步（dispatch-truth/central-shared/
  central7/live-entry/fn038/next18/c2d28），未放宽判定。

## 口径

真正完整 0、销账 0、**剩余 307 不变**，签收 453/1229 新增 0。
差最后一步：17号真实样本全集/后端回包（研究样本来源时点、
handler16 隔离 POST→GET 回读、FN110 历史刷新真实供给）逐号
核对后中央裁决；盘中/真机未验。
