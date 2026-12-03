# 原生盘面浏览器外部候选独立复核

从完整组合 `cc68471c91f39dbdf5b8582cfc855ce755d6eadd` 隔离接管外部智能体保存的 #704 单提交 `3b7c7864864f3260836336f2835f92b754e48ace`，仅 cherry-pick 该提交为 `6ff5b452d5a086666ee417021a5a473233e9986f`。没有合入 #704 整条历史，也没有覆盖其他已保存成果。

原 `fayo-capability-market-browser-check.js` 是过去交易时段的合成行情测试。此次将两条资金供应商输入同时明确为无观察值，将请求治理器的持久冷却文件限制在原隔离夹具目录，并将诊断回执限定为同源、本次 GET、目标证券。额外验证 HTTP 200、资金 `null` 与未知原因，以及实际请求次数恰好一次。原40个场景及顺序、MA/价格/页面/权限/账户等断言保留；服务端、选路、正式来源、门禁、64提交上限和生产配置均未改动。

先在旧源码运行原完整脚本，再应用单提交运行新脚本。两版均实际通过40个场景，覆盖1366/390 CSS宽度，`pageErrors=[]`、`externalRequests=[]`；没有把原脚本本次通过虚构为失败。新版两次诊断均从原HTTP读回 `600000`、价格10.4、MA5为10.08，页面展开可见，资金值为未知且请求计数各1。每版由 `run-check.py` 绑定准确起止SHA与干净工作区，均退出0；CPU亲和为2、3。Node22.16与已锁定Playwright1.57/系统Chromium运行，原交互时限未放宽。

命令（会话中的证据路径与原始日志摘要见同名JSON）：

```sh
taskset -c 2,3 env NODE_PATH=/tmp/fayo-stage2/browser-driver/node_modules   FAYO_CAPABILITY_MARKET_OUTPUT=<session-evidence-report.json>   python3 <session-evidence>/tools/run-check.py <before-or-after> <isolated-worktree>/V6_BO   <Node22.16>/node scripts/fayo-capability-market-browser-check.js
```

此批只是采集输入和测试回执隔离的兼容增强，不证明供应商真实接通、策略收益、自然交易日或苹果真机验收。真实外发0、交易0、部署0。最终组合SHA仍须完整回归及统一浏览器重跑；回退只还原本测试提交，不回滚合法业务数据。根总管维护统一HANDOFF/DEPLOYMENT与120项矩阵，本记录不改其任务分母。
