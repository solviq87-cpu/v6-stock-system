# 根接线有界独立审查

基线 `61995b396008cf5303f0b2a45845fe1fca08281d`；审查时间 2026-11-29T06:12:02.890349+00:00。只读检查本次指定差异、相邻原鉴权/调用路径和新增测试断言，没有改文件、重跑CLI、全量回归或扩大仓库审计。F37.4在写核心没有提前签收。

结论：本次指定接线未发现新增权限绕过、资金写入、隐私外发或放宽断言的阻塞问题。该结论仅为有界代码审查，不替代最终冻结测试和完整业务签收。

## 持仓去重状态的ENOENT分类

- `holdings.js:87`附近只将ENOENT区别为首次/缺历史提示；仍返回原空去重结构，不创建文件、制造过去已发状态或调用推送。已有持仓时明确warn“无法确认既往提醒/可能重推”；JSON损坏与EACCES等仍走error，原文件保留。
- 新`holdings-push-state-startup`测试逐一检查：无持仓缺文件、有持仓缺历史、损坏JSON、权限错、合法状态；同时断言启动不推送、持仓字节不变、不制造状态，断言与真实工厂调用匹配。
- 低成本措辞建议：无items分支“当前无持仓”改成“当前未加载到持仓”。原持仓文件读取/解析失败也可能留下空内存，日志不应把内存状态误称已证明真实账本为空。这不影响去重/风控处理，可随当前候选一次修改。

## 停牌模板隐私扫描

- 原脚本只保留前40字会把新的停牌原文后部截断；改为保存整个已抽出的源模板，然后用真实“触发条件：原报价的停牌字段；来源”锚点，仍执行原stripAmt行为检查。
- 原金额/成本/股数、私密通道、watch/checkNow及模板数量等断言没有删除或放松。完整模板是代码常量，不是采集的用户金额，错误样本仍仅显示stub后的有界前缀。
- 总管提供旧基线61/62、当前62/62和删除实际停牌模板后61/62负对照；本线审查确认锚点确在真实金额模板中，未另跑并重计这些结果。它证明此检查器不会因删去该模板假绿，不证明全系统全部隐私路径已验。

## workspace与worker研究问题接线

- 新POST动作在原编辑者校验、非replica、64KiB和JSON对象校验后分流；请求字段只新增明确白名单；root由后台原路径产生，不能提交账户/路径/权重字段。全站bootstrap在路由前执行sameOriginOk并对API设置no-store。
- `forecast`/`research-problem`同时进入edit、guarded和commitOptions三处：不能依靠可选guardWorkspaceWrite漏传绕过授权；缺回调、非true、抛错均拒绝，原noticeAuthorityVersion绑定使排队及主副主切换不复活旧请求。复用原SharedArrayBuffer握手，每次原写入检查重新请求主线程授权。
- 保留原队列/租期/超时/关闭行为，没有第二权限源、后台worker预算或账本。POST传guard=true仍保留兼容；新增action自身guard使内部调用也受保护。
- 原workspace鉴权仍沿用既有本机开发免密与历史req.__tok回退；这次没有改成全接口header-only，不能在交付中这样宣称。新action没有扩大原权限范围。
- 错误返回仅允许PROBLEM_族消息；最终核心必须固定错误文本、禁止拼入私有路径/原始证据/用户隐私。正在写的核心输入成熟性/身份去重/落盘授权/排序和错误文本要由其执行线完成测试后另验；本线不凭worker包装或3个HTTP测试签收这些语义。
- 新HTTP/worker测试确实覆盖无授权、队列ABA、viewer与匿名、额外账户/价格/权重字段、空证据拒绝及错误不含私有路径；有效POST成功、提交时撤权/失效和核心真实消费仍须与最终核心一起验。

## 只读源指纹

|路径|SHA256|
|---|---|
|V6_BO/holdings.js|8a64066bb33fc2cba6fec283b511726a88c3429fbe847536836d3e268e8a88db|
|V6_BO/_test_holdings_push_privacy.js|b45c0f289b34bf536a79a79a64b8ccfb0ebb98da8cf6eba99f8db045b619aa5c|
|V6_BO/tests/holdings-push-state-startup.test.js|90726d0e4e879c99bfe117416bc20fec9f6175e3a7548122c8ade0d54dc2d9dc|
|V6_BO/server.js|2ec9ba5f803a289fe36bd8308b038fd5d61a50e2c6aa6bafd6b648386c06ed1c|
|V6_BO/src/server/research-workspace-job.js|0d5b4396f0e3b1b543556377b888a145633b596254e72d5061f0f19099aca158|
|V6_BO/tests/research-problem-http-authority.test.js|fd7489477922a3f6e3897caac1c80ffc6f2a105bd2e8718d4fed30bb885cc972|
|V6_BO/src/server/bootstrap.js|ca26ba0929a5e86d93a41d9d3c08fa6d40774c4f7c71b22c4a63c7ff83673bd2|
