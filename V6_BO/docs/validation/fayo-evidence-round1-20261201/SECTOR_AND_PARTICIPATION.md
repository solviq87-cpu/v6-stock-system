# 第一批末两项：板块与参与时机证据修复

基线 e221e8992ff8b9c747879361f3002647d57873b0；与 dev 19cf8d9e、开放 PR #650 d990fd9f 核对，本次四个原文件 blob 一致。继续原 PR #651，不直接合并、不部署。

- 05.05 原板块H5研究：要求信号观察时点确属原交易日、不得晚于评价时点，标签不得早于信号；不同分类版本不得混入同一折。新增绑定实际证据、日历、往返成本和分类版本的比较合同指纹。
- 05.06 原参与方法回放：全输入K线预检（含模型退出后仍被纳入输入指纹的记录），显式错误证券、撤回、冲突、复权口径拒绝；两种方法共享一次固定日历结果，公平对照强制T+1。保留原独立0日反事实入口，但明确不是A股T+1。已收盘量只能支持历史流动性假设，不能声称在开盘时已知或实盘可成交。
- 追加4个原测试用例；四份 JS 源在当前 V8 工具编译通过。真实 sector 函数在合成协议输入、仅替代 node:crypto 指纹实现的隔离检查结果：{"baselineGood":"descriptive-walk-forward-unverified","patchedGood":"descriptive-walk-forward-unverified","baselineMixed":"descriptive-walk-forward-unverified","patchedMixed":"cross-day-classification-version-change","baselineLate":"descriptive-walk-forward-unverified","patchedLate":"blocked"}。这不是原完整 Node 依赖、CI、真实市场或效果验证。最新整库验证须以当前提交 CI 为准。
- 30项第一批都已登记，末两项现有实际修复候选，但全系统真实调用、完整候选证据、S/A/B独立实证评级及全部策略效果仍未通过最终验收。不能将覆盖或代码开发等同于完整任务完成。保留原历史失败、策略权重、交易权限和原档案；回滚仅revert本次代码。
