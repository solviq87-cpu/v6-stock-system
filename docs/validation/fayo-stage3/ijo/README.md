# 双端和通知的隔离运行证据

双端和首轮联合测试的代码版本为 `93b9ed2268476b37c61c719206485b34a9db901d`。本目录中的行情、账户和通知引用均为隔离测试数据。各浏览脚本使用原正式首页或雷达入口。浏览器截图截取卡片，文件名的 1440 与 390 指视口宽度。此次变更复用仓库内部实现，无新增第三方源码、运行依赖、后台服务或新调度。

|文件|运行入口（从 V6_BO）|取证范围|
|---|---|---|
|discovery.json、radar-*.png|scripts/fayo-intraday-discovery-browser-check.js|监控产生原始信号、SSE、原始归档与深链，含错误身份及异步历史选择|
|review.json、review-*.png|scripts/fayo-pick-review-browser.cjs|冻结名单和 T+1 下跌样本；桌面和手机尺寸的原生点击、单卡失败和乱序响应|
|watch.json|scripts/fayo-opportunity-radar-browser-check.js|同股接近、确认、撤回，原冻结身份和本地消息队列|
|visual.json|scripts/fayo-opportunity-visual-browser.cjs|隔离图表数据、角色边界、归因和 K 线标记点击|
|offline.json|scripts/fayo-radar-card-browser-check.js|实际浏览器断网与读回、行情失效、已读关注和失效档案|
|ijo-final.tap.gz|node --test，daily-pick-review、notification-delivery-view、feishu-dual-channel-integration、private-risk-feishu-delivery、opportunity-radar、opportunity-radar-receiver、shortline-web-notices、stream-recovery、opportunity-visual-research、opportunity-radar-ui-notifier|79 项通过，0 项跳过、取消、失败；详见原始报告|
|final-directed.tap.gz|node --test，飞书、归档、后台投影、读版本及 SSE 组合|43 项通过，含原始策略身份、证券交易限制、未知确认、权限隔离和重连；与 79 项报告有重复|

两个视口的发现时延见 discovery.json；属单次隔离场景，无生产性能推断。图表、复盘、关注、断网采用各自独立的隔离档案。自然交易日、现场设备、真实推送与跨版本发版需要独立验证。最终组合 SHA 的联测以整机证据为准。

J03 后续修复在本目录增加 j03.tap.gz。用原 shortline-web-notices、assistant-web-notices、consolidated-closeout-native、shortline-notice-scheduler、shortline-notice-faults 组合测试，71 项通过。旧授权、风险优先级及撤权测试同时通过。原设备队列持久化同一尝试的提交边界、身份及网关应答，网关状态未知的普通复盘在原站内继续可读。Bark、Web Push 及飞书均使用隔离发送器。
