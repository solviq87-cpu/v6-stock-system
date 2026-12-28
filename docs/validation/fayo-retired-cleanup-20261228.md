# #168 独立死代码清理候选（2026-12-28）

基线 `5a2b9085f9251a12849250e1ccd033fc307e3c2a`；独立分支 `candidate/fayo-retired-cleanup-20261228`。所有者已同意停止额外研究，并只清理确认无实际调用的独立代码。本批不触碰正准备部署的 `74d0eb91`，不删除原任务编号、历史证据、既有业务或安全门禁。

## 已清理的未引用实现

- `V6_BO/public/nova/terminal-workbench.js`：未调用局部 `quotePreview`、`asDay`，及仅由此死代码/原弃用路径引用的5个具名导入（`observedBadge`、`stockReasons`、`replaceKeepingStockFocus`、`closingWatch`、`closingWatchPanel`）。保留所有仍使用的导入和导出入口。
- `muse-wiring-module04.mjs`：未引用 `isScalar` 替代定义。
- `muse-wiring-registry.mjs`：未引用 `matchesRoute` 替代定义；另一个模块的真实同名调用保持。
- `muse-integration-hub.mjs`：未引用 `b10Code6`、`b10Day`、`b10Fin`。
- `muse-kline-business.mjs`：未引用 `SIGNAL_AT`。
- `muse-p1b-research38a-pipeline.mjs`：未引用 `FAIR_IDS` 常量；不改变现有排序、比较和风控条件。
- `muse-p3bc36-evidence.mjs`：未引用局部 `uniq`。
- `takeover-06.mjs`：未引用局部 `SENSITIVE` 包装器；所有实际 `isSensitiveKey` 调用、递归脱敏和权限规则保留。
- `shortline/learning.mjs`：未引用局部 `avg`。
- `shortline/overview.mjs`：未引用局部 `phase` 数组。
- 原 `sw-cache-version.js` 更新缓存摘要至 `dbe00e122bb8`，不改缓存规则。

这些是模块内未导出、无调用和无副作用的旧定义；通过逐文件标识符引用检查、仓库内相关引用检索和真实模块相关测试验证。不以名字相似、静态扫描无入边、停止专项研究为整文件删除依据。后端 `factorIC`、`ordered`、`factorReport` 虽发现未调用候选，仍保留在研究源码冻结闭包中；`wb129-intraday-consumers.cjs` 仍涉及原回执，旧普通脚本的全局函数可能由HTML调用。它们不属于本批可删范围。

## 前后对照（Linux，Node v24.24.0）

- 8份终端工作台、布局、首页字段、缓存等测试：基线 60/61，修改后 60/61，同一既有候选诊断摘要不匹配；期望 `790171a25da12027e0400ab939b97f2ef002c7744447085d9b4f3b09691cb60a`，实际 `d69723431b77751f72a3eafb6169e3c0fefa4a38f9d1fa3d3cfd542fe41759ce`。没有调整冻结值。
- 另一8份所有者退役边界、Radar、复盘、学习、行情恢复和跨工作台测试：基线 83/83，修改后 83/83。两组均零跳过，无新增失败。实际执行 `npm run check` 成功，failures=[]；`git diff --check` 通过；缓存摘要核验成功。
- 实际诊断实现摘要、信号摘要均与基线完全一致；后者 `f8cabf1b3ef0c3270aa2db0bf9531597d43d668439a05e6ccf5a201893b14270`。业务接口、正式参数和风险判断没有修改。
- 源码与缓存共11个文件，4行增加、36行删除。不是全项目所有死代码已清除的声明。未跑完整远端CI或真实设备，不签收、不部署。与主工程合并前按最新候选复核，避免覆盖正在发布的版本。

回退：不采纳此独立提交或逆向撤销本差量、同步原缓存摘要。原账户、私密配置、持仓和历史数据不应回写或清空。#168 最新所有者范围裁定优先：35项停止，21+18项暂缓，2项按新机制，未签收不意味着可删代码。
