# 绯曜 FAYO C 线 · 原任务书复核及隔离补丁

[主工程 #1151](https://github.com/solviq87-cpu/v6-stock-system/pull/1151) 本轮分支起点为 [2b9e069e71df9ab99d6e3fa38ac9049999db8186](https://github.com/solviq87-cpu/v6-stock-system/commit/2b9e069e71df9ab99d6e3fa38ac9049999db8186)。只在 `scripts/fayo-c/` 与 `docs/validation/fayo-c/` 交付。正式状态只看 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168)，未新增编号或改写签收。

## 原文核对

已比对总交接第 3632 至 7376 行和单独提供的麒麟任务书，按行拆分后 3,745 行完全一致。麒麟原表 1,229 个编号与[仓库原表](../fayo-168-20261217/items.csv)逐号、逐次相符。总交接旧附录 276 个未签项均在该集合中。旧状态仅用于追溯，按最新台账继续。[核对输出](original/alignment.json)只存摘要和计数，不上传附件内容。可在本地运行 `python3 scripts/fayo-c/original/check.py "$交接原件" "$任务书原件"`。

沿用用户本次研究分工，旧文中同名的单所有者开发、通知、现场采集、发布和主工程集成均不在本批。按总交接第 11、14、21、22 行保留自然 60 个交易日、原规则与 50 至 300 亿元仅作偏好、原时点日历及原冻结断言。任务书第 61 至 111 行和总交接第 7441、7446、7451、7456、7466 行作为本轮策略、因子、过拟合、成交及自主学习复核依据。菜单序位不进入任务分母。

## 上一轮继承

[356c975c 的原编号、逐批 SHA、结果和保留条件](inherited.md)完整继承。七补丁在新基线均可正向应用和反向检查。[未打补丁](original/baseline.log.gz) 588/591，[七补丁合用](original/inherited.log.gz) 628/631，均退出 1。原三处断言要求 456 个文件，实测 460。[独立比对](original/inherited-manifest.json)核对全部路径、四处预期代码差异和未变的 25 份信号来源。旧测试、历史指纹与原档均未修改。
