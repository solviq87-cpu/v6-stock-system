# 五级验证四级否决退回整改（开发员工级）

- 范围：同一分支 PR #1149 本地源码整改，推送由协调者统一走 GitHub 连接器；不合并、不部署、不操作真实账户、不发真实通知、零新增费用。
- 口径降级：329 编号为「12类通用判定覆盖329编号未逐条验收」，不声称逐条验收；423 四态由逐项清单计算，已完成视图层不等于正式签收。

## 必修 P0 整改结果

1. dispatchBinding：`ok:false`/`allowed:false`/`success:false`/error 非空/`false` 判 rejected，`'missing'`/`'unknown'`/null/undefined/kind:missing 判 missing，抛错判 error，部分 unknown 判 partial，其余才 executed；输出脱敏。`bindingDispatchSummary({})` 真实遍历 329 编号，空载荷分布 missing 46 / rejected 177 / error 106 / executed 0。预览 bbindall 删除死代码改真实遍历并显分布。
2. permissionFor 白名单默认拒绝：新增单一真源 `muse-wiring-permissions.mjs`（EDIT_ONLY/READ_ONLY/WRITE 路由），cards/runtime/write/preview 共用同一对象；未知角色/路由/方法拒绝，view 仅白名单读且非编辑路由，edit 仅白名单读 + 白名单写。雷达 receiver 归编辑路由，view 不再可写。
3. 预览全部查询改走 `layer.api + permissionFor`（无 `client.api` 直连）；bboard EDITB 真用，b14 receiver/资金/复盘、b13 代次+权限、bpool 代次+角色守卫；view 零编辑请求。401 清全部结果区 + 代次 bump + 清 store，晚到响应丢弃。
4. 假正常：classifyState/fetchCard/board/pool/diag/strategyDashboard/competition/ruleEvidence/klineField/fourteen 及 strategy36/stats、boards、shell pool、batch13/14/15/16 视图统一查 ok/error/allowed/日期/身份，缺失不 ready（partial/missing/error 分列）。
5. 写假成功：executeWrite 业务拒绝判失败 + 写后回读（默认严格同键同值核对），writeReadback 默认 verify 严格、业务拒绝判失败；planWrite action 枚举（holdings/paper/risk/receiver/devices）、金额/数量/代码/敏感字段校验。
6. 脱敏白名单：新增单一真源 `muse-wiring-sensitive.mjs`，safeDisplay/safeText/fieldView/stripSensitive/maskSensitive（batch15/takeover-06）补 apiKey/auth/session/cookie/sharecode/webhook/phone/otp 等，顶层标量与错误文本脱敏，fieldView 不带原 value，registry 敏感字段只显脱敏标记。
7. 请求层：去重键含 role+gen，invalidate 默认生效（飞行中晚到丢弃），GET 仅网络/5xx 退避重试、429 不重试、POST 不重试，超时 AbortController abort，401 精确按 HTTP 状态判定（403/消息文本不清身份），定时器清理。
8. FOUR_STATE 改由 423 条逐项清单（id/module/state 入代码）计算，删除循环自证测试，改与第十六批凭据文档逐条独立核对；reportView 未知状态计 unknown 不吞数。
9. sellableQty 昨日买今日可卖、当日买扣减、负数/未来日期返回 null；signoffGate 统计字段齐全且合计核对，regressionVerdict 合计/取消/覆盖下降核对，reconcileLedgers 与 paperView 对账字段补全（cash/available/reserved/equity/marketValue/initial/positions/trades）。
10. XSS：预览全部模板插值经 escapeHtml，拼接变量逐一转义，回归测试源码扫描锁定。

## 测试

- 新增 `V6_BO/test/muse-five-level-remediation.test.mjs`（8 项，逐项对应 P0）。
- 更新既有测试口径：cards 角色必填、diag 分区缺失不 ready、paper 对账字段、reportView unknown、receiver view 禁写、executeWrite 回读、sellable 昨日可卖、reconcile 全字段、cardShell 角色、audit1 四态独立核对。
- 全专项：`node --test V6_BO/test/*.test.mjs` 164/164 通过（基线 156 + 新增 8）。

## 剩余（未验/待主工程）

- 真实接口回包、iOS 真机、盘中行情、飞书实发、写开启与真实回读：未验，归主工程集成验收。
- planWrite action 枚举为前端白名单口径，待主工程确认后台契约后对齐；未知 action 默认拒绝。
- 329 编号未逐条验收、423 已完成视图层非正式签收，正式签收归主工程。
