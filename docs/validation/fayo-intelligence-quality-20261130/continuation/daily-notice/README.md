# 日常研究内容接口最后补齐

本次对照原任务书08确认：内容适配属于本专项，不能把所有未完成项都写成“待现场”。因此在原页面/报告之外，补齐实际 workspace GET/export 内容附件和原复盘消费者组合。正式共享调用、权威准入、队列回执及最终合并继续分别验收。

## 实际调用与行为

`research-workspace.workspaceView` → `buildDailyResearchAttachment` → `dailyResearchNotice` → 原 `exportResearch`。只使用已经读取的原screen/analysis事件，不增加I/O、采集、后台任务或权限。

附件绑定原来源身份、时钟、候选条件/反证及准确类别，正文digest与完整语义fingerprint分别保存。同日无源变化的重复读取保持同一身份。原事件完整body hash、inputHash及原候选投影均需一致；旧日、历史回放、未来、过期、缺失和篡改保持拒绝。观察项不能通过改摘要进入优先名单。

`composeDailyResearchReview` 供原结构化复盘使用，保留原正文、`source.review`和其他原source字段，再绑定组合正文。返回 `ok=false` 时原report仅供诊断；不能当发送fallback。所有结果保持 `canNotify=false`、`canTrade=false`、`authorizesDelivery=false`，不创建批准、消息身份或送达回执。

## 已运行证据

- 新增9项，加原daily/边界/workspace/HTTP/store，共 **45/45** 通过，见 `targeted-after.tap`。
- 非作者首轮 **9/11** 发现两个源绑定缺口，修后原断言 **11/11**，见 [独立反例及修后](../daily-notice-cross-review/README.md)。
- 原复盘builder/producer及目录桥真实代码组合 **9/9**，17个依赖文件匹配规则8a54454b和助理3eb96d9a；见 [组合验证](../daily-notice-interop/README.md)。
- 原候选31例、评估11例同输入比较再次通过；120根真实档案离线回放保持16 attempts、0独立成熟效果样本，分别见本目录三个JSON。
- 当前冻结 **2852文件**，指纹 `7937b9bb4d6d596b6f610b50c7184b70621e9cb28a0d8e1541c1182e2884afa4`，见 `source-before-test.json`。新完整原生 **9783项：9782通过、0失败/取消、1项本机PowerShell跳过**，399.3秒；静态通过、源码前后不变，见 [最终本地回执](FINAL_VALIDATION.json) 与 [原日志索引](LOG_INDEX.json)。精确远端门禁以PR #643当前头为准。

前一提交2fd的六套成功CI、两套9774/9774及双端截图在 [历史CI](../ci-2fd/README.md)。它们证明浏览器补修已经通过，不能代替本次新源文件的全量和精确门禁。

## 尚未完成的共同生产接线

需要在总管最终组合版本，把原复盘capture/缓存的附件来源接到原构建与发送前复核，并补齐原目录权威证据适配、真实消息回执和后续更正关联。当前基线没有该共同入口；本次没有把孤立helper、隔离正例或网关接收当生产完成。08仍为部分完成；09仍待最终共同提交的消费/恢复验证。
