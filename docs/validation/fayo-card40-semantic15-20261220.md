# 40卡下一：语义未知15字段核（2026-12-20）

本地源 `~/workspace/fayo-frontend-wiring-src`，只 #1149，未推送/未合并/未部署，零新增费用。剩余309不变，转完整0，正式签收453/1229新增0，responseVerified 0/40。承接 accept14 登记：语义字典唯一绑定253/268已知、15未知（test-push 4、kline 7、analyze ma×3+paperHidden），逐卡口径未知仅C06 11项（test-push 4项 POST 不在逐卡分母）。

## 裁决：12收录 / 3保持未知（不贴标签冒充）
收录走**路由限定语义**（`muse-wiring-field-semantics.mjs` 新增 `ROUTE_MEANING`，method+route+path 精确匹配，优先于尾名字典）：尾名 n/channel/open 太通用，进尾名字典会污染其它路由同尾名字段，测试已锁换路由/错方法不借语义。

| 字段 | 证据 | 收录口径 |
|---|---|---|
| test-push gatewayStatus | registry 类型枚举 + C11注记（ok且accepted才报网关受理） | 枚举；受理≠接收端实收，unknown不报成功 |
| test-push channel | C25注记（公共/私密通道、test-push真实私密发送） | 通道标识原值；取值枚举未核不猜映射，失败不自动换通道 |
| kline rows[].open/close/high/low | real-cards-b供数映射（腾讯日K OHLC native）+ 类型price | 元；high/low包络复核（新跨字段规则） |
| kline n | real-cards-b（实际返回行数 computed） | 行；应=rows行数（新跨字段规则） |
| kline dataQuality.priceBasis | real-cards-b（unadjusted未复权标注）；新浪口径未核（c-group-supply明示不猜） | 复权口径标注；其它取值未核不改标 |
| kline dataQuality.quoteAt | 类型null + contract18 C06裁决（后端声明无源报价时点） | 恒null，null为契约满足；非空即契约异常 |
| analyze ma.ma5/ma10/ma20 | real-cards-b（未复权日K收盘5/10/20日均值 computed，样本不足null） | 元；后端复权口径未核明示 |

保持未知3个（只有字段名+类型、无本地生产者/消费者，指向/枚举未核；`UNKNOWN_MEANING_REASON` 逐项登记原因与解锁条件，`auditAllCards().semanticUnknownDetail` 透出）：
- `POST /api/test-push mask`：脱敏对象（收件人/通道/地址）无证据；未脱敏值已被 masked 类型校验拦截（无`*`即invalid），待真实回包样本核指向。
- `POST /api/test-push tip`：提示内容口径无消费者，按原值展示不作判定，待真实回包样本核。
- `GET /api/analyze paperHidden`：后端配置/会话真值（contract18裁决），枚举无证据、公开源不供，待登录真实回包核枚举。

## 实质修复（原反例复跑）
此前 `validateFieldSet` 三类矛盾均报 ok 假正常，现以 spec 声明为门新增跨字段规则：
- `n=rows.length`：n=5/rows1行 → ok=false。
- `ohlc-envelope`：high<close 或 low>open → ok=false（逐行定位）。
- `ok=>gateway-accepted` / `gateway-accepted=>ok`：ok=true+gatewayStatus=unknown、ok=false+accepted → ok=false（C11注记口径落地）。

## 结果
- 语义字典 253/268 → **265/268 已知，未知15→3**；逐卡未知实例 C06 11→1（paperHidden），cardsWithSemanticUnknown 仍 [C06]；test-push 未知2项仍在 POST 层、逐卡分母不可见（口径不变，如实）。
- 语义已知=标注率，非回包验证：responseVerified 0/40、签收新增0、剩余309不变。
- 测试：新增 `muse-card-semantic15.test.mjs` 4项（12/3裁决、路由限定防污染、跨字段反例、类型门禁）；更新 card-evidence/central6 计数断言。专项合跑38/38（semantic15+card-evidence+central6+card-gap+evidence-display+semantics），关联25/25（tier-verify+wiring-cards+contract18+real-cards-b/d）。

## 差最后一步/外部
mask/tip 指向与 paperHidden 枚举须登录真实回包样本（test-push 为真实私密发送，explicit-write 永不自动触发）；channel 取值枚举、ma/priceBasis 后端复权口径须后端样本复核；登录逐卡回包、盘中、真机未验。候选0新增。

> 历史标注（2026-12-20 307口径防重门滚动复核）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307，307=ready100+blocked207），不得以本文 308/309 作现行分母/重复销账。
