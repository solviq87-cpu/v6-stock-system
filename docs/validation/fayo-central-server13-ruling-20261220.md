# 中央裁决 server13 已裁定保留项接线与否（2026-12-20 加速批-底层）

只 #1149 本地源，未推送/未合并/未部署、不介入 #1148、
零新增费用、工作台未写仓库。**销账 0、剩余 307 不变、
签收 453/1229 新增 0**（本批为底层守卫裁决，不对应
307 编号转完整）。

## 裁决：接线 2 项、保留 11 项

原登记 13 项 = missing-truth-source 12 + weak-ok 1
（`muse-new-module-template-guard.test.mjs` adjudicated 集，
源头 `fayo-under-guard-batch-clear-20261220.md`）。

| 项 | 裁决 | 依据 |
|---|---|---|
| auth-contract missing | **接线** | 唯一消费外部回包作候选证据的校验器；探针实证 `simulated:true` 的 state/error 回包曾 `ok=true`。已接 `simulatedMarker` 真源，模拟/嵌套模拟整包 `simulated-marker` 不通过。只接 simulatedMarker 不接 payloadRejection：error 形状合法 `ok=false+error`、login 合法 `ok=true`，拒绝信封与契约形状不是同一口径，接全量会误杀合法 error 回包 |
| auth-contract weak-ok | **等价改写清零** | `p.ok !== false` 本为严格判定（error 须 ok 恒 false），检查器误报；改 `!Object.is(p.ok, false)` 语义不变、登记删除 |
| atomic-claim missing | 保留 | 跨进程原子占键基础设施，不消费候选载荷、无放行判定；强塞真源 import 即死 import 形式主义 |
| login-drill missing | 保留 | 演练编排委托 login-evidence-kit（已接 payloadRejection+simulatedMarker），自身 ready 由 kit 校验派生，无自有载荷放行判定 |
| server-auth missing | 保留 | 服务端权威会话签发/校验（密码学验证），是真值生产者非候选消费者 |
| server-auth-routes missing | 保留 | 身份字段由服务端会话派生（防自报），生产层 |
| server-entry missing | 保留 | 组装/入口层，判定在被组装的权威模块内 |
| server-module11 missing | 保留 | 只读 handler 生产层，身份经会话派生 |
| server-p2b-entry missing | 保留 | 组装/派发层，权限判定在 permission/preauth 权威模块 |
| server-permission missing | 保留 | 白名单真值权威；条目未知键 fail-closed，探针实证条目带 `simulated` 判 `unknown-entry-key`、valid=false，无需重复接线 |
| server-preauth missing | 保留 | 预认证门权威生产层，票据密码学/账本校验 |
| server-recon missing | 保留 | 再导出+只读 handler 委托层，无自有放行判定 |
| whitelist-finalization-kit missing | 保留 | 决策包未知键 fail-closed，探针实证包带 `simulated` 判 `unknown-packet-key`、readyForInjection=false，无需重复接线 |

原则：判定真源只接「消费外部载荷并产出 ok/ready 放行判定」
的面；权威生产/组装/委托层强塞 import 是死 import
形式主义（与既有裁决一致）；已未知键 fail-closed 的
校验器不重复加码。保留 11 项继续登记在模板守卫测试，
新增未裁定违规即 fail、owner 修掉不误红。

## 落地与验证

- `V6_BO/server/muse-auth-contract.mjs`：接
  `simulatedMarker`（`../public/nova/muse-wiring-state.mjs`）、
  weak-ok 等价改写。
- 模板守卫测试 adjudicated 集删 auth-contract 2 项，
  余 11 项保留并注明本裁决。
- 新增永久回归 `muse-under-server13-ruling.test.mjs`
  2 项（模拟 state/error/嵌套原反例+合法 error 不误杀；
  whitelist/permission 模拟键 fail-closed 实证）。
- 合跑 server13+auth-contract+template-guard **11/11 pass**
  （含全仓三目录自查只剩已裁定 11 项）。

未验：真实登录回包（本人 edit/view）、盘中、真机、
全量静默回归（归集成攒批）。countsAsReal=false。
