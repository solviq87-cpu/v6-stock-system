# P22 原手动便笺接线

工作区：`/workspace/scratch/fe6b8063ab0c/fayo-push`。没有提交、真实外发或部署。

## 已完成合同

- `/api/push-note` 沿原编辑者主动提交正文、4000/40 字限额及原两次 UI 确认。任意文本不猜成股票或普通运维类别；不生成自动规则、策略或风险批准。
- 从未保存助理设置的原用户保持原手动入口。已保存通知总暂停时拒绝；显式手动原文不继承“自动分类匹配”资格。保存的普通类别和证券范围只用于各自自动通知，不能被本便笺重新解释。
- 绑定原配置修订、权限代次和私密通道路由，排队与每次实际尝试重查原编辑者身份；自然会话到期、注销、设备撤权、角色代次变化、配置/通道变化、配置消失、时钟倒退均不能发送陈旧便笺。观察到撤销后恢复旧值不会使该请求重新获准。
- 原私密队列、1200ms 平台调度、明确限流重试、未知不自动重发和禁止公共回退均保留。默认未传 `private` 的实际路径原本就是私密，现在响应如实返回 `private:true`。
- 正常原 Promise 队列的初始 HTTP 报告 `queued` 或 `blocked`，排队的 `gatewayAccepted:null`、`receiverConfirmed:false`。若未来同步回调已先给出终态，则响应保留实际 `accepted/rejected/unknown/blocked`，不再次写入 queued 或把 accepted/unknown 降成 blocked。同一 `requestId` 的回执只通过原 pushLog 尝试记录，不开新存储、不保证该条已可靠落盘；记录不含令牌、路由密钥或用户正文，不重复增加“今日外发”统计。
- UI 断网或模糊响应显示“待核对、勿重复发送”，关闭本次确认而不自动重试；明确阻断继续显示原原因。已知 accepted 显示“网关已受理，手机实际接收待确认”，不称手机已收到。

## 文件范围

修改 `V6_BO/server.js` 的 P22 route；修改 `V6_BO/public/nova/operations.js` 的 `messageComposer`；适配并保留 `V6_BO/_test_push_note.js` 原 13 项语义与去除 private 的反证。

新增 `V6_BO/src/server/manual-note-request.js`、`V6_BO/tests/helpers/manual-note.js`、`V6_BO/tests/manual-note-{route,request,ui,http}.test.js`。

## 验证

- 原 route→原 pushAll→原私密队列修前：9 项 1 过、8 败；`route-before.tap` 为原始输出。
- 新增实际 HTTP、原路由/队列、授权边界、UI 确认共 20 项；与原通道/限流/权限/回执/运维/源码包关联组合 **94/94**，0 失败/跳过/取消，见 `related-final.tap`。
- 同步回执先到的组件反例修前失败，修后 accepted/unknown/rejected/blocked 与 true/false 本地返回八种组合均不回退终态；原实现实际是 Promise 回执，未声称该反例已在正常 HTTP 路径造成误发送。
- 原手动便笺守门 **13/13**；原私密不外泄 **22/22**。旧静态脚本新增 options 前精确字面量 3 处失配的原输出保留，适配后没有删除任何原断言或静默跳过。
- 额外旧 `_test_push_window.js` 为 15 过、3 败；原 `fayo-integrated` 基线临时副本输出逐字相同，见 `legacy-window-comparison.json`。未改该别组脚本，也不宣称全部遗留脚本绿色。
- 所有所属 JS 语法检查及所属已跟踪文件 `git diff --check` 通过；字段、片段 SHA、命令和限制见 `summary.json`。

这些是隔离工程验证，HTTP 只替换原最底层飞书 provider 写临时邮箱，禁止真实外网；不证明正式手机或现场部署。

## 保留的边界与回退

统一分类自动规则不适用显式自填便笺。此便笺不是五类自动摘要的正式规则适配；没有 H01 或独立审核批准。原 pushLog 有界展示和落盘合同保持，不能据此宣称全生产者完整历史、全部旧消息归属或跨重启最新档案认证。用户再次主动提交仍是新请求，未新增跨请求幂等键或自动补发。

回退仅恢复上述 P22 route 和 composer 片段、删除本次独立 helper/测试并恢复原守门脚本；不得覆盖共享 `server.js` 和 `operations.js` 的其他并行改动。私有配置、原 pushlog、pushgov/index/archive 不回退、不清理。旧程序可保留通用 extra 字段，但对新手动通知显示和权限复核能力会回到原状态。
