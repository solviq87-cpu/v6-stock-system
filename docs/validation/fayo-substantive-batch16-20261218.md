# 架构收敛第五轮凭据（2026-12-18）

基线 batch15 447/447，同一分支 feat/muse-frontend-wiring-20261218 /
PR #1149，不合并、不部署、不申请交付、不签收。
红方独立新构造反例清中风险（不复用蓝方测试）；本轮未发现新致命/高风险，
但中风险为已知项整改，干净轮次仍 0（连续两轮独立无新致命/高未达成，
须下一轮独立复攻确认）。

## 中风险整改（逐条）

1. planWrite 嵌套 prefs 白名单/跨账户归属：
   - prefs 白名单单一真源 PREFS_SPEC（feishu/enabled 布尔、
     minimumPriority 0..100 整数、focus 字符串），任意键/身份键
     （targetUser/account/owner/uid/tenantId/isAdmin/notifyTarget）/
     原型键（__proto__/constructor/prototype，任意深度）拒绝；
     嵌套身份键表扩充。新增偏好字段须登记类型（集成义务）。
   - per-action 字段白名单：receiver read 夹带 prefs/enabled/revision、
     alerts ack 夹带 level/code、create 夹带自铸 id、holdings remove
     夹带 qty/price 一律拒绝；别名矛盾（qty≠quantity、price≠cost、
     prefs≠preferences、enabled≠prefs.enabled）拒绝；
     空/首尾空白 accountId/id/name/level 拒绝。
   - 跨账户归属接线：服务端会话 accountIds 清单（createSession 登记、
     快照冻结、篡改 401）或 executor accountAuthority（覆盖 accountId
     与 id 类资源，抛错 503）；requireAccountOwnership 强制模式无核定
     来源 403；核对在重放判定之前，归属撤销后同键重放不回 verified。
     无清单/无权威且未强制时日志留痕 ownership-unverified，不冒充已核。
2. apply 超时迟到落库：超时/占键丢失错误携带 latePromise，迟到 settle
   后更新幂等记录 lateSettlement=completed-unverified/failed + lateAt，
   重放可见、不重执行、禁止换键重写口径同步；占键续租保持到迟到
   settle（上限 claimWaitMs）。前端 executeWrite/writeReadback 新增
   timeoutMs（默认 30s）+ AbortSignal，POST 超时 error-unknown 保留
   幂等键。apply ctx 新增 deadlineAt/fencingToken。
3. 前端信任自铸：gate trusted 恒 false、registered 只证明登记未篡改
   （浏览器内 authority 可自建，代码层不可区分集成方权威，如实标注）；
   executeWrite allowUntrusted 无会话路径回读一致也只报
   done-unverified 不释放幂等键；writeReadback 非 /local/ 同口径，
   /local/ 本地偏好标 localOnly+trusted false。服务端 token 验签+
   会话记录仍是授权真源。
4. 幂等存储故障面：记录形状校验（digest 格式/createdAt/expiresAt
   合理域 ≤7 天/outcome 状态白名单/ok-state-status 一致），毒化
   verified、损坏记录 503 store-corrupt 不回放不执行不抛错；
   entries 抛错 fail-closed 503（旧口径 alive=0 放行已改）；
   prune delete 抛错不穿透；set 静默无-op 写后验读落影子；
   异步 store（thenable）fail-closed；无 entries/size 时容量计数
   （storedCount+影子）生效不再无界；canonicalJson 区分
   NaN/Infinity/-0/undefined/Date/Map/Set 与 null/普通对象。
5. 跨进程原子占键接线 executor：claimStore 注入后 apply 前原子占键，
   被占轮询共享记录等终态回放/冲突、超时 409 in-progress 不执行、
   占键故障 503；占键成功后双重检查终态（等待期对方已落终态释放
   占键时回放不重执行，本轮测试抓到的真 bug）；续租按 expiresAt/3
   调度，续租失败中止 apply 信号按结果未知处理；fencingToken 传
   apply ctx；释放有界等待。未注入 claimStore 仍单进程口径（README
   标跨进程必填）。

## 跨模块复攻
- handler 头/体幂等键不一致 400；跨账户经 handler 403；x-role 自报
  不影响判定（既有口径复验）。
- 旧夹具调整（语义收紧，改真实内容）：wiring-write 与 closure-batch14
  两处 allowUntrusted 期望 done 改为登记会话执行。

## 跑通（分开统计）
- 专项测试：454/454（447 + 7 永久回归 muse-closure-batch16.test.mjs）。
- 实际功能：仍 partial 口径；真实回包逐卡、正式入口集成、真机、
  盘中、飞书、写闭环实调未验。
- 真实业务签收：453/1229，本批新增 0。

## 剩余 / 无法独立
- 前端自铸 authority 代码层无法区分集成方权威：已降级标注与未验证
  不报成功，服务端验签为真源（集成须确保服务端不信任前端标记）。
- prefs 白名单外真实偏好字段、accountAuthority/claimStore/持久化
  store 的生产注入、apply 对 signal/fencingToken 的配合，归主工程集成。
- partial 真实回包逐卡、6 卡字段契约、RT095、正式入口集成、真机、
  盘中/飞书/写闭环实调；D24、453 逐条清单、真实凭据核查、
  自然盘中、真机、正式签收与集成归主工程。
