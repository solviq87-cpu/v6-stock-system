# 326 第14路凭据：authority/route 契约真值核对（2026-12-19）

> 范围：C2d 28 中 authority 7（FN040/042/043/044/045/046/097）
> + route 5（RT041/042/011/065/071）= 12 条。holdings/paper 16 条
> 归第13路，本路未碰。
> 边界：只改 `muse-p1b-authority-route-contract.mjs` + 自己测试
> + 本凭据；未改中央文件（live-entry/hub/dispatch-truth/live.html）、
> 未推送、未合并、未部署、零新增费用、不签收。
> **转完整 0/12，剩余 12；正式签收新增 0。** 本路交付是契约
> 真值核对结果 + fail-closed 补强，不是转完整证据。

## 真值核对方法与结果（缺真值如实）

仓内可核真源只有三层，**均非生产后端回包**：

1. **C329_BINDINGS 标题**（`muse-wiring-runtime.mjs`）：12 条标题
   的路由/动作/逐方法字母与本层契约表逐条一致，新增测试
   「真值核对①」机器对标题（含同路由他编号 RT078/RT079/
   FN114/FN112 存在性，路由不能反推编号）。标题只证明编号
   语义，不证明后端载荷形状。
2. **前端守卫白名单**（`muse-wiring-permissions.mjs`
   `permissionFor`，view/edit 两角色）：新增导出
   `guardTruthAudit()` 逐方法核对 14 项（FN 7×POST +
   RT 7 个方法），实测判定：
   - `consistent` **1**：RT011 GET E（守卫 edit-only，一致）。
   - `conflict` **2**：RT042 GET/POST 标 V，但守卫
     `/api/opportunity-radar/receiver` 为 edit-only、POST 写需
     edit——view 角色实际被拒，与 V 字母冲突，待中央/主工程
     裁决（改字母还是放开守卫，本路不擅自选）。
   - `letter-semantics-undefined` **1**：RT041 GET M，仓内无
     M 对应角色（仅 V=view、E=edit 有 p1b82 注释依据），而
     守卫对 `/api/opportunity-radar` GET 是 view/edit 均放行。
     M 语义未明示前不发明映射。
   - `route-missing-from-guard-whitelist` **10**：FN040/042/
     043/044/045/046/097、RT041 POST、RT065、RT071 的 POST
     路由不在守卫 WRITE_ROUTES，edit 角色也 `unknown-route`
     全拒。即正式入口按现守卫根本发不出这些请求——这是接线
     缺口登记，不是本层放行依据；`dispatch` 判定未因此放松。
   - 既有冲突仍在：FN040/FN046 动作字母 V 与路由级 RT078
     POST E 冲突（`contractFor().routeLetterConflict`）。
3. **p1b82 契约表**：与本层同源抄录（路由/动作/字母逐条
   相同），不构成独立真值，仅证明两层口径未漂移。

**缺失真值（开发侧不可自产）**：生产后端对 12 条的真实载荷
形状（字段名/必填/枚举）、字母 M 语义、RT042 V 与守卫冲突
的裁决、FN040/046 V 读在 POST E 路由下的放行口径、后端
幂等/expectedRevision 契约、风控上限白名单真值（本层
LIMIT_SPECS 为隔离层自设）、证据 kind 全集与 requiredKinds
权威分母、真实回包样本。`guardTruthAudit()` 与
`authorityRouteStatus()` 均明示
`backendPayloadTruth: 'missing-in-repo'`。

## 本路代码改动（owner 文件内，判定只严不松）

- 新增 `guardTruthAudit()` 导出 + `authorityRouteStatus()`
  加法字段 `guardTruthSummary`/`backendPayloadTruth`（不改
  既有字段，第13路 `muse-p1b82-execution` 只用
  `P1B_AUTHORITY_ROUTE_IDS`/`createAuthorityLedger`，兼容）。
- 归一化修分裂：`ctx.accountId`、幂等键、证据 kind/ref
  去空白后同义（此前 `' acct-a '` 与 `'acct-a'` 是两个账本、
  `' risk '` 证据对分母 `'risk'` 假阴性未齐备）。
- fail-closed 补强：载荷嵌套深度 >32 拒绝（此前深嵌套靠
  递归爆栈）；可信 ctx 坏 `today`/`nowMs` 明示拒绝（此前
  静默回退系统时钟改判定口径）；证据单批 >1000、结算
  positions >10000 拒绝分片；RT041 `since` 日期形须真实
  日历日（`2026-02-30` 此前 Date.parse 滚动放行）。
- FN097 `sourceRef` 不再静默丢弃：坏类型拒绝、合法值记录
  进批次结果。
- 预检令牌防堆积：新预检时清退过期/已消费令牌，未消费
  上限 100，超限拒绝（不静默驱逐）。注意：清退后旧令牌
  提交报 `preview-not-found` 而非 `preview-expired`，均拒绝。

## 测试（本路专项，实测）

`node --test V6_BO/test/muse-p1b-authority-route-contract.test.mjs`
**21/21 pass，fail 0，cancelled 0**（原 16 + 新增 5：
C329 标题真源、守卫审计 14 项判定、归一化、fail-closed
补强、预检上限/清退）。
关联只读复跑 `muse-p1b82-execution.test.mjs` 7/7 pass
（首次跑时第13路正并行改该文件曾瞬时失败，复跑通过，
非本路改动引起）。
未跑全量（中央攒批门禁统一跑，防并行组互相干扰）。

## 剩余与阻断（12 条一条不转的理由）

- 真值型阻断：上节缺失真值清单——后端载荷/字母语义/冲突
  裁决/权威分母，须主工程或真实回包注入，本路不可自产。
- 接线型阻断：10 项 POST 路由不在前端守卫白名单，正式
  入口不可达；放开守卫属中央/权限路（03/04）裁决，本路
  只登记审计结果供裁决。
- 验收型（另计）：登录真实回包逐条、真实写/回读实调、
  真机双端、全量回归+CI、主工程签收。
- 本层已知未做：receipts/idem 映射无上限（隔离层内存
  态，持久化与容量归第13路执行层）；结算 qty 小数、负
  cash 等未发明后端规则，保持现状待真值。
