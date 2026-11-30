# 当前六类原生产者偏好消费核对（只读）

## 范围与判断口径

当前 HEAD 为 `3eb96d9a3e055deaf7b224cd3afa825f64fb1aab`，共享工作树中总管正在接入本轮身份和报告偏好增量。此次直接读取当前源文件；历史 P18/P19/P22/P24/P27/P28 编号仅用作对照标签，**不使用 cdcb 的 99 调用点 / 28 组表作为当前完成数**。本核对没有修改生产源码、没有运行新的测试、没有发消息；源文件哈希见同目录 `current-producer-preferences-audit.json`。

“已消费偏好”和“全规则审核接通”是两个独立状态。现有普通生产者 guard 只收窄旧发送权限，明确没有授予规则许可、一级机会、P0 或交易权；某类已消费偏好，不代表已有最终消息的真实 source / strategy / risk 审批。

## 当前六组实际结果

| 组 | 当前原入口 | 助理偏好现状 | 本轮适合的最小行动 |
| --- | --- | --- | --- |
| P18 普通系统通知 | server `_healthAlert`、`_pushHealthTick`、09:15–09:20 开盘自检 timer、原手动复盘/竞价生成失败 catch | 这四类直接 `pushAll/pushWecom` 未带 operations 偏好 guard；原股票 guard 仅针对三种结构化股票 delivery，不覆盖它们 | 可用明确原调用点的 operations guard 只收窄普通诊断；先纠正“明确停用的报告被健康巡检认作漏发” |
| P19 源码包通知 | `/api/srcpkg` POST → `srcPkgShip` → `feishuProbe` | 原权限/主实例/一天一次存在；没有 operations 偏好；不用 `pushAll` | 原 `feishuProbe` 第5参已支持同步 beforeSend；可加偏好/原包当前性复核，无需更换 sender 或添加通道 |
| P22 自定义通知 | `/api/push-note` POST → `requireEditor` → `pushAll` | 只有原标题/正文限长、原鉴权、manual/force；没有结构化用途、原正文来源或偏好 guard | 可只收窄主开关和原请求有效性；不能把任意正文统一认定 operations、投资机会或已审信息 |
| P24 设备安全通知 | `_viewGate` 新申请落盘后；`/api/lock/pending-approve` 原允许落盘后 | 原安全通知不消费投资偏好；与验证码和放行动作独立 | 不套普通投资模式。若单列工程，应只增加原记录当前性/撤销复核，不改变 OTP、放行、原独立安全授权 |
| P27 CLI 风险观察 | `scripts/private-risk-notify.run` → `sendPrivateRiskSummary` | 无助理配置读取；是显式 `--send` + `V6_RISK_NOTIFY_CONSENT=YES` 的隔离工具 | 保留明确隔离性质。无法仅靠本机读配置就证明唯一主后台、用户/通道 owner、共用限流；没有小范围完整统一发送方案 |
| P28 WebPush 每日研究提醒 | server `researchNoticeConfiguration` → `createShortlineNoticeScheduler` → `runBookNotices` → `tickWebNotices` | **已消费普通 research review 偏好**，包含持久配置 revision、在途 off/on 撤销、后台 worker、HTTP 投影及前台 polling | 复用现有实现；不重复接线。原 factor-risk 刻意保留独立通知权限，本轮不把它改成普通研究开关 |

## P18：可做且有具体问题的范围

`_healthAlert` 使用原 day+key 内存及 `pushedToday` 去重；`_pushHealthTick` 按原 `PUSH_HEALTH_RULE`、原 `sentToday`、`reviewSentDate/nextPlanSentDate` 检查和补推。现有 `pushReviewMessage` 已有 `createReviewProducerNotice`，可因助理总开关、close.enabled 或正文类别/模式不匹配返回 false；新闻、竞价、计划等也已有各自 guard。

**具体组合缺口：**健康巡检仍会将这种明确停用视为“应发未发”，尝试补推，最后 `_healthAlert` 再独立外发失败告警。不能仅统计 guard 文件存在就称偏好闭环。修复应在原健康期望判定中保留“用户未订阅/原计划明确关闭”状态，不为这种状态启动补推或报告故障；真正已订阅但失败仍保留原诊断。不能因配置不可读或事实不足直接判定健康恢复。

推荐新增纯 guard（例如 `src/server/assistant-operations-producer.js`）只接受固定 purpose 白名单，不按标题/用户文本识别业务。输入原生成时点、精确最终全文摘要、原事件或只读源投影、同步当前配置与 revision、主实例/私密通道检查。配置不存在时保留从未设置助理的旧行为；已配置或在途保存过配置后不能退回 legacy。配置切换/源替换/时钟倒退/异步读取或失败后保持该在途消息拒绝。返回 `beforeSend`，只加限制，不造统一 catalog `allow`、不抬 priority、不清未知预留。

建议先接开盘普通诊断与普通生成失败，再把健康事件期望判定/有效期与原事实精确绑定。开盘源已有 day、实际窗口与池计数，但原池没有完整 sourceAt，不能把“候选数量”变成当前机会结论；应使用其诊断性质。健康源已有 rule key/due、原复盘/计划去重记录、bootAt、原自愈结果和 stale module 原日期，但不足以证明“整个系统离线”、严重等级或完整 source-review。

该组原 `_healthAlerted[k]` 在调用前置位、开盘 `bootCheckDate` 在调用后无条件置位，新增 guard 不得借修偏好无意制造重发或虚假已发。原模式/完整数量/静默行为需分别确认；不要因 `force:true` 把普通系统通知认作紧急风险。

## P19：原通道足以做偏好收窄，回执另有真实残留

`srcPkgShip` 在原编辑权限之后保存 ZIP、生成随机下载 token、设置 `_srcPkg` 并制作 card；没有私密通道不外发，`pushedToday(/源码包/)` 一天一次，副本不外发。它调用原 `feishuProbe(id, secret, card)`，该函数现在已通过原 `feishuTransportScheduler`、配置 revision、原 authority epoch 和最终主实例复核；第5个参数 `beforeSend` 必须同步严格返回 true。

因此可以直接把 operations guard 转成第5参 `()=>guard.beforeSend().ok===true`。消息正文必须保持同一 card/摘要，源应绑定这个实际已写入包及当时 `_srcPkg` 的身份/版本/文件/size/原时点，并在网络前核实没有被后续上传替换。不要把当前 `_srcPkg` 的时间或新 token 偷换给旧卡片；不要记录完整下载 token 到新公共证据或审计报告；原创建/私密面板下载功能与外发开关分开。新偏好关掉消息不能删原包、覆盖原源码或触发第二发送链。

**当前真实残留：**该函数仍 `if(r && r.ok)` 写 `✅ 已送达(私密)`，否则全部写 `❌ 源码包发送失败`；因此 unknown 被表述为确定失败，accepted 被写成设备送达。此处与已修 `/api/test-push` 不同，不能使用旧自检专项结果证明它已修好。若本轮授权一并处理，应复用真实 `status + ok` 分类、保留 unknown 去重，成功只写“网关已接受·接收未确认”，并保留旧去重历史判据。当前只读未改。

原 source package card 不是经过独立 source-review 的发布证明，原 ZIP magic check 不能证明包内无敏感数据；此核对不扩展为包内容审计，也不新增批准或真实外发。

## P22：可用事实与不能自动填补的类别

当前原 `requireEditor` 已验证调用者；title 限40、text限4000；nPriv 和 nForce 来自原接口。`pushAll` 当前仍默认私密，用户传 `private:false` 并不自动成为公共授权。接口调用 `pushAll` 后无条件返回 `ok:true`，这只是接口受理口径，没有回执证据。

可捕获的真实事实是“这次原已授权请求提交了精确这段文字”和原服务器收到时点/会话有效性。文本内容的真实性、股票代码、优先级、策略审批不因此成立。不能新接受客户端 ruleIds/approved/sourcePolicy/TTL/owner，也不能标题带“风险”就走安全链。适合本轮的最小工程仅是配置总开关收窄和原请求撤权/全文一致性检查；完整类别/规则合同需真实用途定义与审核，不能用 operations 名称掩盖任意投资正文。

## P24：原安全事实与在途撤销语义

申请通知在原 `saveAccessOrRestore(previousAccess)` 成功且 `_isNew` 后才发；原 `rid` 为随机24hex，记录含 name/ip/fp/at/ts/state。重复待确认请求更新 ts/at/IP，不能把 ts 当不变的创建ID。新的同IP请求会 supersede，拒绝后原30分钟限制继续生效。

放行通知在原设备台账 + pending state/token/doneAt 全部保存后才发；保存失败原三处回滚。批准后的 pending 可能立即被客户端领取并删除，所以仅要求 pending 仍存在会误拒绝合法结果；应核验原新登记的设备摘要/role/批准状态及原权限 gen、撤销名单。消息不得包含 token，且不能因为申请者是当前请求方就断言其为 owner。

该组虽可单独做原事件/撤权最终重验，但它是独立安全流程。投资模式、普通报告关闭不应改变原设备申请/批准行为；身份建立也不自动授予历史 device owner。建议暂不与 operations guard 混改。

## P27：为何当前不能机械统一

原脚本只有两个绝对路径参数和可选 `--send`，没有后台会话或共享配置的可信入口。原 `sendPrivateRiskSummary` 要求只读手工报告、原15秒/同日、明确未独立认证标签；原 receipt 文件锁、schema3摘要、pending-unknown、64条历史、每日12条、120秒普通冷却及新critical identity控制实际发送。原 HTTP 独立 fetch；结果不会宣称用户设备收到。

这些真实现有安全链应保留。增加读取一个 config 路径不能证明原主实例仍活跃、跨进程共享机器人限流、当前用户和通道 owner，反而会把显式隔离工具包装成正式中心。若未来统一应使用唯一原后台的已授权提交/原队列合同，保持原报告和receipt的身份，不新建后台；当前没有该可信提交入口，本轮不发明它。

## P28：已完成的实际接线，避免重复建设

- server `researchNoticeConfiguration()` 通过 `userConfigStore.verify()` 返回配置 revision/configured/preferences；原 scheduler 与 `/api/research/shortline` 都消费同一个读取入口。
- `commitUserConfig` 只有原保存成功后调用 `revokeReviewNoticeAuthority()`；失败 CAS 不撤销有效工作。
- `shortline-review-notice-policy.readReviewNoticeConfiguration` 调原 `assistantSubscription(center:'research',kind:'summary')`；只收窄普通 review。`reviewNoticeMatches` 区分未配置 legacy 与精确 configured revision。
- scheduler 用独立 review shared latch；before-await 注册，250ms检查和每book/网络前重验；快速 off/on 不能复活原在途 review；原 primary latch/authority epoch 与 factor-risk 不被研究偏好改动。
- `runBookNotices` 继续原真实 book/档案 inode+dev+mtime 检查，将 reviewFlag 传给 `tickWebNotices`。
- 原 notice archive 保留正文、设备订阅、pending token/类型和回执；review取消只剔该类型，risk保留。2xx仍只投影 gateway accepted，`receiverConfirmed:false/readConfirmed:false`。
- 原 HTTP 和前台 polling 使用同一 review projection，旧已取消 review 在再次开启后不复活。

已有 `tests/assistant-web-notices.test.js` 直接覆盖未配置、自定义、AI模式、各关闭和投资模式、两设备在途撤权、原CAS、持久旧retry、unknown响应、worker真实empty body、HTTP鉴权及前台提醒。此次只读检查这些断言存在，不把它们记为本轮新运行。P28尚未接 `.2` 完整审批这一事实保留，但“普通偏好未接”应从剩余施工表移除。

## 建议分工与验证

优先施工：P18普通 operations helper + 明确未订阅不当漏发、P19现有probe回调偏好收窄；P19真实回执残留如纳入同一任务需单独修前/后证据。总管保有 server 区域所有权，可把新 helper/专项分配给子代理，server每个小hunk明确分区后实施。

只在相关分区修改后跑对应原断言和有意义新增边界，不重跑已知全量来替代问题复现。P24/P27保持现有独立链，P22不冒认正文类别，P28复用。以上均不授予缺失的规则审批、不清 unknown 占位、不证明手机实际收到。
