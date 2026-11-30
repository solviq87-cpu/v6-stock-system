# 原生产者调用点逐项表

源码固定于 cdcb7513d160a9df61a60ddfe729aa79be728d53；规则固定 .2，仅设计，不构成正式producer分类或发送许可。

共99个具名调用点（含上游缓冲入口与传输边界），28类生产者、2类传输边界；0个解析失败。另列6个回调/成员调用/别名接线。所有行均映射到 producer-groups.json 的原门禁、缺口和迁移语义。

| 组 | 原源码位置 | 可调用入口/所在函数 | 调用 |
|---|---|---|---|
| P16 | V6_BO/_post_publish_check.js:110 | runPostPublishCheck@98 / <callback>@99 | pushFn |
| P16 | V6_BO/_post_publish_check.js:118 | runPostPublishCheck@98 / <callback>@99 | pushFn |
| P16 | V6_BO/_post_publish_check.js:126 | runPostPublishCheck@98 / <callback>@99 | pushFn |
| P16 | V6_BO/_release_publish.js:183 | publish@162 | pushFn |
| P16 | V6_BO/_release_publish.js:234 | publish@162 | pushFn |
| P26 | V6_BO/holdings.js:500 | <callback>@23 / clearAll@465 | pushAll |
| P26 | V6_BO/holdings.js:1104 | <callback>@23 / watch@1053 | pushAll |
| P26 | V6_BO/holdings.js:1119 | <callback>@23 / checkNow@1110 | pushAll |
| P27 | V6_BO/scripts/private-risk-notify.js:23 | run@11 | sendPrivateRiskSummary |
| P01 | V6_BO/server.js:784 | refreshExtLink@726 | pushAll |
| P01 | V6_BO/server.js:920 | sectorSurgeScan@843 / <callback>@863 | pushAll |
| P02 | V6_BO/server.js:2801 | pushZtPre@2796 | pushAll |
| P02 | V6_BO/server.js:3268 | pushSteadyUp@3262 | pushAll |
| P02 | V6_BO/server.js:3294 | pushTrendScan@3277 | pushAll |
| P03 | V6_BO/server.js:5607 | rebuildPool@4868 / <callback>@4870 | enqueueIntradayMsg |
| P03 | V6_BO/server.js:6756 | tick@6468 / <callback>@6470 | enqueueIntraday |
| P04 | V6_BO/server.js:6831 | tick@6468 / <callback>@6470 | pushAll |
| P02 | V6_BO/server.js:7631 | scanWashDistributeAlerts@7607 | pushAll |
| P02 | V6_BO/server.js:7634 | scanWashDistributeAlerts@7607 | pushAll |
| P04 | V6_BO/server.js:8277 | scanBigMoneyPush@8039 | pushAll |
| P04 | V6_BO/server.js:8468 | scanSimilarPush@8449 | pushAll |
| T01 | V6_BO/server.js:10428 | pushAll@10271 | feishuSendPrivate |
| T01 | V6_BO/server.js:10519 | pushAll@10271 | feishuSend |
| T01 | V6_BO/server.js:10527 | pushAll@10271 | sendQQMail |
| P07 | V6_BO/server.js:10563 | pushPaperDigest@10549 / <callback>@10553 | pushAll |
| T02 | V6_BO/server.js:10688 | feishuProbe@10669 / <callback>@10673 / run@10675 | feishuProbeSend |
| T02 | V6_BO/server.js:10771 | <callback>@10758 | feishuProbeSend |
| P03 | V6_BO/server.js:10975 | enqueueIntradayMsg@10971 | pushAll |
| P03 | V6_BO/server.js:11034 | flushIntraday@10984 / <callback>@11033 / <callback>@11033 / <callback>@11033 | pushAll |
| P08 | V6_BO/server.js:11797 | pushLearnReport@11793 | pushAll |
| P08 | V6_BO/server.js:11855 | pushOutcomesReport@11850 | pushAll |
| P09 | V6_BO/server.js:12081 | investmentAssistantRuntime@12056 / send@12073 | pushAll |
| P10 | V6_BO/server.js:12355 | riskWorkbenchRuntime@12322 / sendPrivate@12355 | pushAll |
| P04 | V6_BO/server.js:13095 | notifyAbnormalMoves@13087 | pushAll |
| P08 | V6_BO/server.js:13905 | learnMissedSeals@13829 | pushAll |
| P05 | V6_BO/server.js:14044 | ztSealPush@14026 | pushAll |
| P04 | V6_BO/server.js:14080 | ztRushScan@14050 | pushAll |
| P04 | V6_BO/server.js:14133 | sectorSurgeSentinel@14092 | pushAll |
| P04 | V6_BO/server.js:14178 | surgeScan@14157 | pushAll |
| P04 | V6_BO/server.js:14396 | washTrendScan@14199 | pushAll |
| P04 | V6_BO/server.js:14440 | pushAuctionResonanceTop3@14415 | pushAll |
| P11 | V6_BO/server.js:15023 | pushDigest@15014 | pushAll |
| P07 | V6_BO/server.js:15777 | paperBuy@15670 | pushPaperDigest |
| P07 | V6_BO/server.js:15861 | paperSell@15824 | pushPaperDigest |
| P12 | V6_BO/server.js:16620 | refreshNews@16579 | pushAll |
| P06 | V6_BO/server.js:17784 | _computeReviewInner@17620 | pushAll |
| P06 | V6_BO/server.js:17992 | pushYiEr@17969 | pushAll |
| P06 | V6_BO/server.js:18206 | pushLianbanRelay@18184 | pushAll |
| P06 | V6_BO/server.js:18322 | pushYiErAuction@18302 | pushAll |
| P04 | V6_BO/server.js:18591 | scanPrePush@18533 | pushAll |
| P04 | V6_BO/server.js:18745 | computeBuZhang@18606 | pushAll |
| P13 | V6_BO/server.js:19177 | init@18879 / <callback>@19100 | pushAll |
| P13 | V6_BO/server.js:19219 | init@18879 / _reviewStartupCheck@19189 / <callback>@19211 | pushAll |
| P14 | V6_BO/server.js:19311 | init@18879 / _nextPlanStartupCheck@19299 | pushAll |
| P14 | V6_BO/server.js:19347 | init@18879 / <callback>@19318 | pushAll |
| P15 | V6_BO/server.js:19664 | init@18879 / <callback>@19613 / <callback>@19629 | pushAll |
| P15 | V6_BO/server.js:19753 | init@18879 / <callback>@19680 / <callback>@19707 | pushAll |
| P15 | V6_BO/server.js:19763 | init@18879 / <callback>@19680 / <callback>@19707 / <callback>@19760 | pushAll |
| P16 | V6_BO/server.js:19819 | init@18879 / <callback>@19795 | pushAll |
| P16 | V6_BO/server.js:19823 | init@18879 / <callback>@19795 | pushAll |
| P16 | V6_BO/server.js:19862 | init@18879 / <callback>@19837 | pushAll |
| P16 | V6_BO/server.js:19897 | init@18879 / <callback>@19837 / <callback>@19897 | pushAll |
| P16 | V6_BO/server.js:19916 | init@18879 / <callback>@19837 | pushAll |
| P16 | V6_BO/server.js:19945 | init@18879 / <callback>@19837 / <callback>@19919 | pushAll |
| P16 | V6_BO/server.js:19961 | init@18879 / <callback>@19837 | pushAll |
| P16 | V6_BO/server.js:19994 | init@18879 / <callback>@19984 | pushAll |
| P17 | V6_BO/server.js:20048 | init@18879 / <callback>@20035 | pushWecom |
| P17 | V6_BO/server.js:20076 | init@18879 / <callback>@20059 | pushWecom |
| P18 | V6_BO/server.js:20105 | init@18879 / _healthAlert@20099 | pushAll |
| P13 | V6_BO/server.js:20120 | init@18879 / _healthHealReview@20111 | pushAll |
| P14 | V6_BO/server.js:20135 | init@18879 / _healthHealNextPlan@20126 | pushAll |
| P17 | V6_BO/server.js:20245 | init@18879 / <callback>@20219 | pushWecom |
| P18 | V6_BO/server.js:20274 | init@18879 / <callback>@20259 | pushAll |
| P08 | V6_BO/server.js:20322 | init@18879 / <callback>@20314 | pushAll |
| P19 | V6_BO/server.js:20702 | srcPkgShip@20656 | feishuProbe |
| T02 | V6_BO/server.js:21332 | feishuSecurityQueue@21324 / send@21332 | feishuProbeSend |
| P20 | V6_BO/server.js:21364 | sendPwdCard@21359 | feishuProbe |
| P21 | V6_BO/server.js:21538 | handleFeishuSettings@21513 / probe@21538 | feishuProbe |
| P21 | V6_BO/server.js:21713 | handle@21563 | feishuProbe |
| P21 | V6_BO/server.js:21742 | handle@21563 | feishuProbe |
| P22 | V6_BO/server.js:21773 | handle@21563 | pushAll |
| P16 | V6_BO/server.js:21842 | handle@21563 | pushAll |
| P16 | V6_BO/server.js:21847 | handle@21563 / <callback>@21847 | pushAll |
| P16 | V6_BO/server.js:21916 | handle@21563 / <callback>@21916 | pushAll |
| P17 | V6_BO/server.js:21998 | handle@21563 | pushWecom |
| P17 | V6_BO/server.js:22037 | handle@21563 | pushWecom |
| P23 | V6_BO/server.js:22101 | handle@21563 | pushWecom |
| P23 | V6_BO/server.js:22141 | handle@21563 | pushWecom |
| P13 | V6_BO/server.js:22766 | handle@21563 / <callback>@22710 | pushWecom |
| P18 | V6_BO/server.js:22781 | handle@21563 / <callback>@22710 | pushWecom |
| P15 | V6_BO/server.js:22820 | handle@21563 / <callback>@22814 | pushAll |
| P18 | V6_BO/server.js:22826 | handle@21563 / <callback>@22814 | pushWecom |
| P15 | V6_BO/server.js:22858 | handle@21563 / <callback>@22837 | pushAll |
| P24 | V6_BO/server.js:23235 | handle@21563 / _viewGate@23180 | pushAll |
| P24 | V6_BO/server.js:23317 | handle@21563 | pushAll |
| P25 | V6_BO/server.js:23628 | handle@21563 | pushAll |
| P28 | V6_BO/src/research/shortline/web-notices.mjs:181 | tickWebNotices@146 / <callback>@176 | sendPush |
| P10 | V6_BO/src/server/decision-evidence-runtime.js:85 | createDecisionEvidenceRuntime@22 / tick@30 / <callback>@37 / <callback>@84 | sendPrivate |
| P10 | V6_BO/src/server/risk-workbench-runtime.js:318 | createRiskWorkbenchRuntime@19 / dispatch@164 | sendPrivate |

## 补充接线

- V6_BO/server.js:23354 — privateOtp.issue(scope, pushVerifyCode)；原安全OTP callback；没有直接pushVerifyCode(...) call，所以单独登记。privateOtp已绑定本人请求purpose/account/client/IP/device及原expiresAt；根不变，queue终检isCurrent和authority。非OTP系统消息不能借用其豁免。
- V6_BO/server.js:21349 — feishuSecurityQueue().send(...)；成员调用；仅原OTP challenge进入，root正在纳入AUTH_CODES分支。即将发送时检查原challenge/expiry/current lease；本报告不证明root改动已完成。
- V6_BO/server.js:20432 — createHoldings({...,pushAll,...})；注入给holdings.js的原同一个sender。不是独立未发现通道；其3处producer已列P26。
- V6_BO/server.js:12428 — sendPrivate: alert => riskWorkbenchRuntime().sendPlanAlert(alert)；decision观察→risk lifecycle桥。保持原已持久观察与风控回执；P10列最终调用。
- V6_BO/src/core/private-risk-feishu-delivery.js:142 — sendPrivateRiskSummary；内部fetch发送/原私有ledger；P27列CLI入口。单独进程且直接HTTP；不经server全局scheduler。
- V6_BO/server.js:10542 — const pushWecom = pushAll；历史命名别名。10个调用全部计入；不是新的企业微信通道。
