# 649386b7 对照

#1151 新头为 649386b78cd12f41f0698da6368d01a2973d6f23。其直接父提交是 522f98cebfd7adff52c422fb73255dfe01823e55。改动包括把旧模拟读数凭据更名为 simulated-views.json，内容原封不动。tianshu.html 仅三段雷达时钟改动，位于 2445、3295、3312 行。另 17 个此前登录和业务测试所涉源文件的摘要复核相同。未将此前的浏览器实操再记为本轮新操作。

[仓库原版](fresh-before.json)及[隔离最小差异后](fresh-after.json)分别在新头读回 15 次。运行的是上一目录的 [fresh.cjs](../head-522f/fresh.cjs)，对照两份 522f98ce 报告仅固定版本和页面整体摘要有变化。三类第二股异常时钟依然导致第一股明示的止损消失。隔离套用 [declared-clock.patch](../head-522f/declared-clock.patch) 后三类均恢复，总仓位及异常股仍未知。原服务工作线程缓存 f98d4ca09728，经原生成器在临时副本重算为 bebeea47c7b0，重查一致。未改真实候选。

使用 `python -B compare.py <649386b7 根目录>` 逐项核对原文件沿革和回执。还可在本次固定副本运行 `python -B ../scope-next/scope-check.py <649386b7 根目录>` 重算单人范围。
