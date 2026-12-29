## personal.4 重验

见[本次对照](validation.md)及[逐文件指纹](evidence/legacy-comparison.json)。下文为前轮记录，保留原始计数。

# 绯曜 #168 · 精简治理前后的原断言对照

Linux、Node v22.24.0。把 `9664a7410882b9b144330324c15062ec12ba8853` 用 `git archive` 解到独立空目录，与 `integration/fayo-1151-personal-governance-20261229` 上的 `ada0c7532a31377ee269e6aff0d3b3956ac1d458` 分别执行学习与飞书原测试文件。界面组沿用此前已完成的同版对照，复核该提交中的 app.js 和 market.js 指纹未变。仅执行本地测试，飞书使用原测试的临时归档和替身，没有真实请求。完整原版 `f70ee23781e88556096b0f6855b3511302681466` 仅供原代码定位，未宣称对该版重跑验收。

两个精简版本各有 **28 项通过、13 项失败**。这三组在两个版本中分别以退出码 1 结束，无跳过或取消。逐项对比测试名称、成败、错误摘要和计数，没有新增或消失的失败。原断言保留，以下失败仍然计为失败，不据此签收、冻结新基线或放行生产。

|原文件（相对 V6_BO/tests）|交接版通过|治理版通过|两次均失败的测试起始行|
|---|---:|---:|---|
|learning-outcome-integrity.test.js|10/19|10/19|22、30、39、54、61、88、159、181、227|
|feishu-archive-admission.test.js|11/12|11/12|86|
|fayo-ux-acceptance-group1.test.mjs|7/10|7/10|16、38、82|

## 对应的代码与失败原因

以下行号指原测试起始行，右栏指完整原版中同名实现或所需字面量的位置。路径相对 V6_BO。两版精简代码中的失败原因相同。

|原测试|两个精简版本的实际结果|完整原版旁证|
|---|---|---|
|学习 22|提取不到 `pushLearnStats`，未执行十条有效样本下限与倍率断言。|server.js 第 18043 行|
|学习 30|提取不到 `resolveNextDay`，不能用该测试确认旧标签保留和次日核对。|server.js 第 2280 行|
|学习 39|仍能找到 `let learningOperation =`，结束注释已消失。测试用 `slice(start,-1)` 把后续配置初始化带入 VM，触发 `openUserConfigStore is not defined`。两个实际 server.js 均有该导入。并发及失败保存断言未到达。|server.js 第 3233–3253 行|
|学习 54、88、227|三次均找不到 `resolveWithKline`，对应竞价历史修复、异常原始日线拒绝和次晨回验。|server.js 第 2243 行|
|学习 61|找不到 `resolveSignalsDeepImpl`，未验证成功获取数与请求数的区别。|server.js 第 3180 行|
|学习 159|找不到 `seedLearnFromHistoryImpl`，未验证写失败重试及按日防重。|server.js 第 3067 行|
|学习 181|断言预期抛出“保存失败”，实际为 `ctx.publishReviewedSignals is not a function`。未验证保存成功后单次发布。|server.js 第 2324 行|
|飞书 86|临时归档重读和跨日判断执行到第 94 行。接着从 server.js 提取旧日报函数失败，报 `pushedToday is not defined`，末尾的日报去重断言未执行。|server.js 第 12669 行|
|界面 16|旧映射逐项检查先在 `quant` 失败，原 `/api/quant-picks` 引用已从 market.js 移除。该循环后续映射没有因本次运行得到证明。|public/nova/market.js 第 46 行|
|界面 38|原测试在 app.js 查找 `main.dataset.fyCurrentRoute` 失败。精简版 app.js 已作为登录壳。|public/nova/app.js 第 675 行|
|界面 82|原测试在 app.js 查找“普通模式”失败，未覆盖后续旧模式提示断言。|public/nova/app.js 第 541、548 行|

以上原入口差异在交接版已存在。治理版将交易日历和补充涨停证据依赖从学习模块拆出，飞书归档模块本体未改。历史观察的相邻日线回看不能证明原学习任务完成，隔离回执不能证明本人收到消息。两版结果一致只能说明这些原用例中未观察到新失败。

## 指纹与复跑

下列原测试 SHA256 在完整原版、交接版和治理版逐一相同。右栏对两个精简版本的 TAP 摘要分别计算，逐组相同。摘要排除工作目录、时长、堆栈及失败时打印的整页源码，保留测试名称、成败、错误行、未匹配的正则和统计。它只用于比较原断言执行结果。

|组别|原测试文件 SHA256|两份结果的摘要 SHA256|
|---|---|---|
|学习|`5062a4699156ab5b02133f60459b3e7fde91fe1fa40d514eca45e682bb78794e`|`e5805ec5d7613c51b7af01e3ed7adb9afa7859fe95f02ea7d7cbc97ad9b5a8a2`|
|飞书|`34515768d28fe94baca1f0acae62d6a924635fe04f8e341d351014a4b18bb145`|`51eafc1542b3b2e942eea3cb772214a64a9af3155f4ff0dc12fd31cef1e45b90`|
|界面|`ea508a8cbd9790cc6dbf14efb952d7e359672d1a4f7a9f62e64f4eb542ee4397`|`b19eb228e30930b21f613297fa088821a5a7cdc6353c2d62e73a82f6094e9f96`|

本次实测的交接版 server.js SHA256 为 `3236dc32bd2a51d1f340a4d5e9b47ae86d4d73c808e6098fe19660b0a826dc53`，治理版为 `469ee07687e7671239816256addb1e402e8d36cf46b08b28b5173e2873a015ec`。本记录只覆盖上述版本，后续代码需按实际版本区分。

在每个待核对目录的 V6_BO 下独立运行，保留退出码并继续下一组。

```sh
logs=$(mktemp -d)
node --version
for test_file in tests/learning-outcome-integrity.test.js tests/feishu-archive-admission.test.js tests/fayo-ux-acceptance-group1.test.mjs
do
  log="$logs/$(basename "$test_file").tap"
  rc=0
  node "$test_file" >"$log" 2>&1 || rc=$?
  printf '%s exit=%s\n' "$log" "$rc"
  sha256sum "$test_file"
  LC_ALL=C grep -E '^(ok |not ok |  error|    The input did|# (fail|pass|skipped|cancelled|todo))' "$log" | sha256sum
done
```
