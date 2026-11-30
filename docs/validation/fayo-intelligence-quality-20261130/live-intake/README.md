# 一次真实公开来源采集与原消费者回放

本目录保存本轮原 worker 实际取得的公开数值历史响应、两条隔离研究事件及回执。没有用户账户、私有仓位、密码或通知配置。响应的原字节及事件 hash 链保持不变，压缩前后 SHA256 见 `ARCHIVE_INDEX.json`。

`receipt.json` 是原采集回执；`consumer-receipt.json` 是当时原 workspaceView 的结果摘要；`archive/` 保存确切原 analysis/diagnostic 事件；`history-response.json` 的内容 hash 就是 receipt 中的原腾讯历史响应 hash。没有在回放中重新获取当前资料或补充未来价格。

从仓库根目录执行：

```bash
node docs/validation/fayo-intelligence-quality-20261130/live-intake/replay.cjs
```

脚本支持 `FAYO_REPO_ROOT`，仅把这两条公开研究事件解压到临时目录，以原 `asOf` 调用实际 workspaceView，验证原 run、120 根 bars、16 attempts、有效原协议、0 modeled outcomes、report-only 和禁止交易/通知；最后删除自己的临时目录。它不会调用采集器或联网。

真实源已接入与来源已认证分开：sourceTimestamp 缺失，supplierFinalityConfirmed=false，原状态 observed-unverified。120 根历史日线不是 120 个前向策略样本；16 attempts 是同一股票四体系乘四期限。独立成熟且可参与的效果样本仍为 0。
