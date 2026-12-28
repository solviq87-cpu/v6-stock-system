# 40卡语义未知3字段材料：mask/tip/paperHidden（2026-12-20）

本地源 `~/workspace/fayo-frontend-wiring-src`，只 #1149，未推送/未合并/未部署，零新增费用。剩余307不变，销账0，转完整0，responseVerified 0/40。承接 semantic15 凭据（12收录/3未知），本批逐字段核契约消费者、候选语义与证据、样本判定协议，本地能补的契约登记/未判定展示已补，不猜语义填值。

## 逐字段核

| 字段 | 契约 | 消费者 | 候选（全未确认） |
|---|---|---|---|
| POST /api/test-push mask | masked string，权限E，C11/C25 | 无本地消费者；C11/C25注记未提mask | 私密通道掩码标识（飞书回读 masked=feishu-bot:****a1b2 先例+同包channel）/接收人手机掩码（boundPhone先例，但test-push为飞书私密发送）/接收人·群标识掩码/webhook地址掩码（本地口径地址永不回前端，最弱） |
| POST /api/test-push tip | string，权限E，C11/C25 | 无本地消费者；成功判定只认ok+gatewayStatus | 下一步查收提示/失败原因提示/固定免责提示（受理≠实收） |
| GET /api/analyze paperHidden | string，权限M，C06 | contract18 closeC06Gaps（非空≤64计valued）、c06-amount透传；无渲染消费者 | 模拟区块显隐枚举/隐藏原因码（string非boolean+后端配置·会话真值裁决）/展示令牌（最弱） |

## 本地已补（原反例复跑）
- **契约登记**：`UNKNOWN_FIELD_CONTRACTS`（field-semantics）逐字段登记候选/证据正反面/确认条件/样本协议（采什么、永不采什么、最少样本、判定规则）/展示策略，候选 `confirmed` 恒 false；`fieldSemantic().unknownContract`、`auditAllCards().semanticUnknownDetail.candidates/cards` 透出。
- **样本判定**：`adjudicateUnknownFieldSample` 登录样本到达只收窄候选（mask形态分类/与channel·boundPhone对照、tip按gatewayStatus对照分类、paperHidden取值集合），上限 candidate-narrowed，永不确认语义，mask不回显原值。
- **假脱敏修复**：此前 `13800123456*`（全号+尾星）含*即 ok，现 masked 类型与 feishu validMasked 同口径（4–64字、无7位以上连续数字/URL/空白）判 invalid。
- **口径对齐**：paperHidden 空串/超64字此前语义层 ok、contract18 missing-backend，现语义层同门判 invalid。
- **未判定展示**：`semanticFieldView` 未知语义行此前 success=true 且不带原因，现 `semanticState=undecided`+`meaningUnknownReason`+文本「语义未判定」+success=false（类型state保留，已知行不受影响）；`fieldSemanticSummary` 补 meaningUnknown 明细。
- **逐卡可见**：C11/C25 的 POST 未知（mask/tip）此前逐卡不可见，现 `auditCard.postSemanticUnknown(+Detail)`、证据展示文本列名、汇总 `postSemanticUnknownInstances=4`（C11+C25各2）单列，不并入 GET 计数（semanticUnknownInstances 仍1=C06 paperHidden）。

## 测试
新增 `muse-card-semantic-unknown3.test.mjs` 6项；专项合跑17/17（unknown3+semantic15+card-evidence+evidence-display），关联123/123（semantics+batch70/79/80/81/82+central6+contract18+c06-amount+candidate-overview+batch88+326-module10+card-gap）。

## 差最后一步/外部
mask指向、tip口径、paperHidden枚举全集须登录真实回包样本+主工程契约确认：mask/tip 须成功与失败各1次 test-push 对照（真实私密发送，须另行授权、永不自动触发）；paperHidden 须 edit/view 同股 analyze 对照。样本到达前三字段保持语义未判定，不计完成、不销账。候选0新增，API消耗0（未调用付费API）。
