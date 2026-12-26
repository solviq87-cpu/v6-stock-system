# P2-A 内部 7 + P2-A45 日期/tradeDay/coverage 收口（2026-12-19）

#1149 本地源，只改相关代码与测试，未推送、未合并、未部署、
不签收（正式签收仍 453/1229，新增 0）。离线合成回包口径，
`success/responseVerified` 恒 false。

## 内部 7：从孤立生产者接到消费端

此前 FD004/FD005/FD017/FD091/FD118/FD119/FD261 的隔离内键契约
生产者与双读（`muse-backend-producers.mjs`）零消费端引用，
`consumeComplex52` 对 7 条恒 `needs-backend/ok-null/missing`，
契约成立也消费不了。本次接线：

- `muse-p2a-complex52.mjs` 对象类对 7 条走
  `readP2aField(id, payload, ctx)`：`contract→consumed`
  （证据标 `contract:'muse-isolated-v1', countsAsReal:false`，
  issues 明示生产真值待确认/真回包样本、不计真实/签收）、
  `ok-null/needs-backend/stale/undetermined/invalid/missing`
  分列不升级。证据只给键名与安全标量，不回显通知 id/通道/敏感值。
  hub 派发同路可达（`dispatchIntegrated` 7/7 consumed 离线口径），
  hub `p2aCtx` 补透传 `totalStocks` 供 coverage 对账。
- `readP2aField` 新增 ctx 裁决（无 ctx 只判形状/一致性、
  `dated=false` 不自证）：可信 tradeDay 锚点与 `p2aTradeDay`
  同口径（合法日历日、不晚于上海今日、不早于 11 天）；
  FD005/118/119 自带交易日旧于锚点 `stale`、晚于 `invalid`，
  无可信锚点在消费端 fail-closed 记 `undetermined`（同
  FD173/161/126 口径）；时点未来 `invalid`、旧于交易日
  `stale`（FD017 单条详情可查历史，sentAt 只判未来）；
  roster 未覆盖 `undetermined`；FD119 coverage 全对账
  （比率复算、涨停≤上涨、跌停≤样本−上涨、sampleSize≤
  totalStocks，证据给 coveragePct）。
- 跨字段一致性补齐（手写样本不得绕生产者派生）：FD004
  delay≤cap、coolingDown 与 nextRetryAt/now 一致；FD005
  guardState 派生、intercept/reason 一致、checkedAt 上海日
  与 calendarDay 一致；FD017 attempts/sentAt 与 receiptState
  一致、受理≠实收；FD091 模板 id 唯一、gaps 行 code 绑定
  result.code（串股 invalid）、嵌套敏感键 invalid；
  FD118 nextPhaseAt>observedAt、observedAt 日绑定。
- 生产者同口径硬化：`day()` 改真实日历日校验
  （`20261340` 此前可生产）；FD017/FD091/FD119 生产侧一致性
  与双读同标准。
- 契约字段名避开判定真源/串项守卫碰撞（不弱化真源）：
  FD005 `blocked→intercept`、FD091 `complete→gapsComplete`
  （`blocked=true/complete=false` 是信封拒绝标志，合法休市
  拦截/gaps 非空此前整包 blocked 永不消费）；FD017
  `result.id→noticeId`（hub 串项守卫把 result.id 当派发编号
  声明拒绝）。`result:{}` 仍整包 blocked（信封拒绝形，
  严于 needs-backend），不放宽。

## P2-A45 日期/tradeDay/coverage

既有专项 `muse-p2a45-date-coverage.test.mjs`（可信 tradeDay、
FD173/161/126 日期契约与 coverage/count、候选 meta gate）
复跑通过；本次新专项另锁红队原反例：零候选 gate 不开、
`999999` 裸行 + count 谎报 invalid、snapshotRetained 旧日
stale、雷达旧 at stale。45 条基线口径不变：合成全路由下
空对象 7 条仍 needs-backend/ok-null/missing/blocked，
不因内部 7 接线把 52 条整块升级。

## 验证

- 新增 `V6_BO/test/muse-p2a-internal7-date-coverage.test.mjs`
  5 组：7 条生产者→complex52/hub 闭环、空/缺/null 不升级、
  日期/tradeDay 分级、coverage/串股/敏感键原反例、45 收口复跑。
- 关联专项 8 文件（internal7、p2a45-date-coverage、
  backend-producers、complex52、central-integration、
  card-candidate、p2a52-card-candidate、64-adjudication）
  复跑 54/54 通过（fail/cancelled 0）；全量回归归中央
  攒批统一跑，本次未跑全量。
- 口径：仅缺契约键记 needs-backend（旧形状待样本），
  值矛盾/类型错才 invalid；yyyymmdd 契约接受
  YYYY-MM-DD 形（日历合法性仍严判），45 基线
  byState（consumed45/ok-null1/needs-backend5/missing1）
  不变。

## 未验与剩余

- 7 条仍是隔离契约：生产后端真值若与契约冲突整组移 E3
  重算；登录真实回包逐条、盘中、正式入口、真机、全量
  回归+CI 未验，不转 full、不计签收。
- FD091 `result:{}` blocked 与 FD092 templates 消费并存
  为信封真源口径，真实回包若以空 result 表无模板，
  须主工程契约确认后再议，不在本批放宽。
