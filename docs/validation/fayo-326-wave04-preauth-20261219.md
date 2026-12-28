# 326 波次 04 路：权限预认证承接 B2 后半 + C4（2026-12-19）

范围：`server/muse-server-preauth`、`server/muse-server-p2b-entry`
及本路专项测试；未改中央文件（entry/hub/dispatch-truth/live.html）、
未推送、未合并、未部署。B2 白名单真值归 03 路，本路只承接
server 入口 + session 真源复跑。转完整 0/326、正式签收
453/1229 新增 0，不自报转完整。

## 复跑结论（既有承接面成立）

58 = 51 契约 + 7 预认证逐条 dispatch 承接；预认证登录类
（FN068/069/070/071）经 gate 校验 + accountResolver 核定后
签服务端会话，51 经 session 真源 authenticate -> 白名单/
step-up authorize -> handler -> 中途吊销/降级/换账户复核；
碰撞路由 handleHttp 501 不猜 id、不烧票；身份不信前端自报
（x-role/body.id/role 不参与派发与授权，view 会话 + x-role
edit 仍 403）；RT095 在 dispatch / issueStepUp / preauth
attempt 三面恒 403，不调 handler。

## 本路新发现并修复的原反例（红方复跑实测）

1. **单 client 洪泛烧全局限速**（preauth）：旧口径全局桶先
   递增，单 clientKey 超 per-client 上限后每次拒绝仍烧全局
   配额，35 次洪泛后无辜 victim 被 429 锁死（handler 仅进
   5 次）。改为两阶段：先只读核两桶、任一满拒绝且两桶都不
   计数，再逐桶 CAS 递增并复核上限。修复后 victim 正常
   401 credential-rejected；全局满时也不为新 clientKey 建
   per-client 桶撑账本。并发竞态后到者可能已计 per-client
   才被全局拒（同窗同过期），绝不超限放行。
2. **gate 回包状态/用途不一致仍签会话**（p2b-entry）：
   假 gate 回 `ok:true,status:403` 或 purpose 与请求不符
   （unlock 请求回 trust）、FN074 非 forgot 夹带 nextTicket，
   旧口径一律签会话/透传。现单次快照 + 严格键白名单
   （夹带 token/session 整包无效）、allow 须等于 ok、ok 时
   status 须为 200（FN073 为 202）、purpose 须属 spec 且与
   请求一致、非 FN073 不得带 ticket、仅 FN074-forgot 可带
   nextTicket、FN074/075 subject 畸形整包 503。
3. **getter 翻转主体**（p2b-entry）：gate 回包 subject 访问器
   在校验与签发/回包之间翻转（回包主体 attacker、会话
   iso），旧口径多读不一致。现 gate/verdict/stepUp/签票/
   session 全部单次快照，访问器条目整包拒绝，只用快照字段。
4. **签发会话未回读对账**（p2b-entry）：createSession 回包
   自报主体/角色/账户与 gate 不一致时旧口径仍交 token。
   现快照校验 + 用新 token 回读 session 真源对账
   （sid/sub/role/accountIds 全一致），不符吊销后 503，
   回包 session 取回读真源。

旧测试「token 夹带被忽略仍签会话」预期已按收紧口径更新为
503 不签会话（本路测试文件内）。

## 测试证据

- 本路专项：`muse-server-preauth` + `muse-server-p2b-entry`
  + `muse-p2b-entry-backend` 共 **34/34 pass**，fail/
  cancelled 0（新增 wave04 原反例 2 项：限速洪泛、gate
  不一致/getter 翻转/RT095 三面）。
- 关联回归：batch93 / server-permission / server-auth /
  p2b-permission-guard / p2b-route / integration-hub-p2b /
  p2b69 共 71 pass；batch92 与 integration-hub-p2b 首跑
  各 1 失败，定位为他路并发编辑中的
  `muse-p2a-complex52.mjs` 语法错误（非本路文件、未越界
  修改），integration-hub-p2b 单跑复验 7/7 pass。中央
  攒批全量门禁前须复跑 batch92 确认他路已收口。
- 未跑全量（中央串行攒批统一跑），未推送。

## 剩余 / 阻断（如实，不冒充）

- 真实 handler（口令/授权码/验证码真源、setup/trust 状态
  核）、真实短信通道、step-up proof 真源（OTP）未注入，
  未注入恒 501；51 定版白名单真实 roles 归 03 路/主工程。
- 限速/票据/step-up 账本缺省内存隔离，生产须注入共享
  持久化 store + 固定 recordSecret；forgot 时序侧信道不在
  本层消除。
- 正式入口集成（宿主路由注册表按业务语义注册碰撞路由 id、
  clientKey 可信供给）归中央/主工程；登录真实回包逐卡、
  真机双端、生产权限生效未验。
- RT095 恒拒待外部裁决，不放开。
