# 鉴权下一：51 whitelist 定版材料（2026-12-20，#1149 本地源）

> 剩余 **307** 不变（按当前台账口径；本文初版 308 已
> superseded），本批销账 0、转完整 0、签收
> 453/1229 新增 0。未推送/未合并/未部署，零新增费用。
> 承接登录批之三与模块9「差最后一步：51 whitelist roles
> 定版注入」——本批不替主工程/所有者定 roles，只把定版
> 决策做成可逐行填写、机器校验、指纹对账的材料包；
> 条件齐备时主工程填完即可注入，不再手工抄表。

## 原缺口（实测复现后修复）

1. **未决与定版拒绝不可分**：`whitelistTemplate()` 63 条
   `roles:[]` 校验判 valid+complete、`createWhitelistTruth`
   判 `finalized:true`（骨架指纹
   `24fe1544b46d0d98eb7ba97113044c59dfa62644e4ca082a709556e4d73c0764`），
   「还没决定」与「定版全拒绝」同形，骨架误注入时承接面
   看不出 0 放行。修：决策包每行 `decision/roles/
   stepUpUpgrade/rationale` 初始 `null`=未决，与
   `roles:[]` 定版拒绝严格区分；承接报告新增放行计数，
   全拒绝列缺口 `whitelist-all-deny`、
   `structureReady=false`（`finalized` 语义不变）。
2. **收窄无留痕**：roles 收窄/定版拒绝/step-up 升级此前
   无理由字段，中央无法分辨有意收窄与漏填。修：deny、
   收窄（roles⊊maxRoles）、step-up 升级必须写
   `rationale`，无理由整包不 ready；收窄/拒绝行在校验
   结果 `warnings` 逐行列明（登录证据按 maxRoles 采集，
   收窄行证据口径不一致须中央知悉）。
3. **材料可改写上限**：手工抄表时 maxRoles/stepUpRequired
   被改写无机器拦截。修：决策包真源字段（kind/letter/
   maxRoles/stepUpRequired/stepUpPurpose/collisionGroup）
   逐行与 `P2B51_TRUTH_SPECS` 对账，篡改整包拒绝。

## 材料构成（真源派生，不另抄）

- 机器决策包：`fayo-51-whitelist-finalization-20261220.json`
  （`buildWhitelistDecisionPacket()` 生成，63 行全未决）。
- 构成：51 号 = route 29 + special-route 2 + action 11 +
  custom 3（C14/C34/C35）+ evidence 6，逐 (route,method)
  展开 63 条目；view 上限仅 3 条（RT003/RT019/RT049 的
  GET，letter M），其余 60 条上限 edit；step-up 必需
  12 号（C14、FN051/052/054/056/057/058/059/060/061/
  062/064）。
- 碰撞 9 组 18 行（同 route+method 多编号，含 step-up
  与非 step-up 并存）：GET /api/source（FN051/RT097）、
  GET /api/source-all（FN052/RT098）、POST /api/source
  （FN064/RT097）、POST /api/config（FN062/RT009）、
  POST /api/auth/code（FN058/RT005）、POST
  /api/lock/devices（FN054/RT029）、POST
  /api/lock/pending-approve（FN056/RT032）、POST
  /api/lock/revoke（FN057/RT035）、POST /api/lock/change
  （FN059/FN060）。定版逐编号决定；宿主派发语义仍须
  主工程定版（按路由猜 id 会绕 step-up，见 Q4 §5），
  本材料不解除该项。
- 阻断 18（含 RT095）不入包、入包整包拒绝；RT095
  维持 pending-ruling，不放开。

## 主工程定版步骤（条件齐备时执行）

1. 逐行填 `decision`（allow/deny）、`roles`（allow 非空
   且 ⊆ maxRoles；deny 必须 `[]`+rationale）、
   `stepUpUpgrade`（必需行填 null；非必需行显式
   true/false，true 须 rationale）、包头 `version`
   （1..64 无空白）/`decidedBy`/`decidedAt`（不得未来）。
2. `validateWhitelistDecisionPacket(packet)` 查缺：
   `undecided` 逐行列明，扩权/篡改/串号/敏感键/未知键
   整包拒绝；`counts` 回 allow/deny/收窄/view/edit/
   step-up 计数。
3. `finalizeWhitelistPacket(packet)` 产
   `{entries, version, fingerprint, counts,
   completionReady, warnings}`，注入
   `createP2bServerEntry({whitelist:{entries,version}})`
   或 `createBackendPermission`；中央以 fingerprint+
   counts 对账，`describe().whitelistDecisionCounts`
   与承接报告同口径复核。
4. 定版后仍须本人 edit/view 真实登录采集（登录证据
   套件）逐号裁决：定版齐备≠51 完成，deny/收窄行
   `completionReady=false` 明示，批量定版≠批量销账。

## 落地与验证（隔离层，不计销账）

- 新增 `V6_BO/server/muse-whitelist-finalization-kit.mjs`
  （决策包构建/校验/产出）与
  `V6_BO/test/muse-whitelist-finalization-kit.test.mjs`
  5 项原反例永久回归（未决 63 行列明、全拒绝警告+
  承接缺口、扩权/篡改/无理由收窄/串号/敏感/未来整包
  拒绝、收窄升级带理由可定版但不 completionReady）。
- `muse-server-permission.mjs`：校验/真值/describe/
  承接报告新增 `decisionCounts`，全拒绝列
  `whitelist-all-deny`；`V6_BO/server/README.md` 补
  定版走决策包口径。
- 合跑 whitelist-kit + server-permission + preauth +
  p2b-entry-backend + server-p2b-entry + login-kit +
  module09：**65/65 pass**，fail/cancelled 0。未跑全量
  （并行线同树作业，全量归统一代理串行攒批）。

## 复核补记（2026-12-20，63 行全未决复核）

- 未决≠定版拒绝复验：63 行 `decision/roles/stepUpUpgrade/
  rationale` 全 `null`、包头 `version/decidedBy/decidedAt`
  全 `null`；未决包 `undecided=63`、不产注入表。全拒绝
  定版（deny+`roles:[]`+rationale）可注入但
  `completionReady=false`、警告 `all-deny-no-51-completion`、
  承接报告缺口 `whitelist-all-deny`、`structureReady=false`，
  与骨架同指纹靠计数层区分。
- 补齐逐行决策选项/证据列（真源派生、不预填结论）：
  `options{decision:[allow,deny], rolesByDecision{allow:
  maxRoles 非空子集, deny:[[]]}, stepUpUpgrade: 必需行
  [null]/非必需 [true,false], rationaleRequiredWhen}` 与
  `evidence{loginRoles:maxRoles, stepUp: required/
  only-if-upgraded, denyOrNarrowBlocksCompletion:true,
  collisionHostIdPending}`；校验逐行对账，篡改选项/证据
  整包拒绝。JSON 已由 `buildWhitelistDecisionPacket()`
  重新生成，63 行仍全未决。
- 修复两处实测缺陷：① `templateFingerprint` 此前不校验，
  篡改/缺失仍判 ready——现与骨架真源对账，整包拒绝；
  ② `decidedAt` 此前宽松解析（`'0'`/无时区亦通过）——
  现须带时区 ISO 日期时间，未来时间仍拒绝。
- 验证：whitelist-kit + server-permission + preauth +
  p2b-entry-backend + server-p2b-entry + login-evidence-kit
  + module09 + server-auth 合跑 **83/83 pass**，
  fail/cancelled 0。未跑全量（并行线同树，全量归统一
  代理串行攒批）。

## 差最后一步（外部，不变）

主工程/所有者逐行定版 roles（本包 63 行全未决，未预填
放行）+ 本人 edit/view 登录条件 + 真实 handlers/真源/
持久 store + 碰撞路由宿主 id 语义 + 正式入口集成。
未验：真实登录回包、生产权限生效、双设备、验证码
通道、真机。`countsAsReal=false`、`signoffDelta=0`。
