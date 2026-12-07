# 原141：行情/资金/盯盘/竞价边界十个小任务

基线 dev 137853ffe4271b8d26057bd736c8474c5c355b94。仅补原 A15/A27/B05/B09/L01/L11/L12/L13/L19 的局部源码缺口，不新增专项编号、不修改79项有效计数或原验收条件。

- B05-1 demo and paper modes are observation-only even with fresh clocks: 隔离V8实际执行通过；基线对应断言失败（Error: expected "unknown" got "recent-unverified"）。
- B05-2 explicit pseudo quote providers cannot grant current use: 隔离V8实际执行通过；基线对应断言失败（Error: expected false got true）。
- L01-3 candidate projection retains a non-market provider veto after alias removal: 隔离V8实际执行通过；基线对应断言失败（Error: expected false got undefined）。
- L11/L13-4 explicit noncurrent funds status cannot be refreshed by a local clock: 隔离V8实际执行通过；基线对应断言失败（Error: expected false got true）。
- L12/L13-5 synthetic paper funds cannot become real sector or stock evidence: 隔离V8实际执行通过；基线对应断言失败（Error: expected false got true）。
- A15/A27-6 invalid batch clocks never nominate stocks or throw: 隔离V8实际执行通过；基线对应断言失败（Error: expected [] got ["600001"]）。
- B09/A27-7 mutable source corrections and consumer edits cannot reuse poisoned nominations: 隔离V8实际执行通过；基线对应断言失败（Error: expected ["600001"] got ["600001","600002"]）。
- L19-9 withdrawn or superseded auction evidence cannot attach to later research: 隔离V8实际执行通过；基线对应断言失败（Error: expected false got true）。
- B05/L19-10 conflicting adjusted metadata cannot enter auction or historical execution: 隔离V8实际执行通过；基线对应断言失败（Error: expected false got true）。
- A27-8: 复用原 bounded-evidence-json；隔离执行实际 watch reader + 模拟文件边界通过初始缺失、正常读取、读取期间消失拒绝及8192字节上限参数；真实磁盘/符号链接/权限场景加入原生测试，尚待CI。

九组纯函数行为测试用准确原/新源码、原a-share-calendar、原isJunkName，测试断言由隔离JS执行；不是完整Node/HTTP/Chromium验收。原有供应商、请求预算、原数据、策略、交易权限均不扩大。可变全市场数组不再复用候选计算缓存；仅冻结的标量行允许缓存，待实际CPU/物理请求回执核验，不承诺性能提升。未部署生产，新增费用0。全部自然盘中/授权/独立真实资金数据/全卡同代次/完整竞价跟踪条件继续保留。最终CI与浏览器及组合树通过才可进行合并审查。
