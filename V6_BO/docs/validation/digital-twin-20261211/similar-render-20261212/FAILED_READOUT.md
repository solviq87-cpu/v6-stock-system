# 原47.g/h唯一组：浏览器启动失败，展示条件未验收

原冻结d8af工具/plan/fixture经root和独立静态审后，仅执行固定`reviewed-once-47gh`一次，退出码1、未超时、自动重试0。Chromium尚未建立page/context，原renderer未调用；预注册4项显示控制完成0，截图0。**本次失败不签47.g或47.h，也不把空outcome当作零案例展示成功。**

原Playwright完整启动日志指出`process_singleton_posix.cc:315 Socket path too long`，其临时SingletonSocket路径超过Unix-domain socket限制；浏览器被报告为SIGABRT，外层Node/launcher为exit1。这是本隔离验证的启动路径工程缺陷，不是产品渲染错误、生产崩溃根因，也尚不能据此判定原seccomp与Chromium IPC兼容或不兼容。原网络拒绝边界没有放宽。

原receipt字段`wholeChildSeconds=0.9179891440144274`，计时包含执行及退出后身份/成员取证，不是纯renderer耗时。Linux退出后wait4为maxRSS125588KiB、user0.478686秒/system0.367338秒；不是并发RSS总和、主机峰值或性能承诺。3个指定原源前后相等、fixture摘要未变；page请求和页面错误列表为空，因为页面未创建，不能据空列表声称全部显示/接口保护测试通过。

原完整stdout/stderr、result、原receipt及批准回执保持私有原字节。原receipt SHA为`82625d7afe046ac41aef4f85347ffc5f93ad429fa13ba090fdb5a6f6547d2b00`；公开summary/去command回执是另有字节身份的派生，原私有批准内容、批准路径、完整浏览器命令和临时路径不公开。私有归档每成员字节/SHA与全部tar读回一致，见publication记录；尚未上传或证明跨机恢复。

原14件准备资产、两个public模块、策略/权限/CSS及fixture均未改。没有更换run-id、输入、expected或浏览器参数寻绿；无市场/策略/收益计算，无正式账户/通知/训练/采集/新费用。原#1057受检树和原表不动。后续只可按root新授权准备“缩短新私有TMPDIR”独立工程变体，仍需静态审，不覆盖本失败，不自动执行。
