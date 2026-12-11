# 源码审计及改造范围

基于 dev 8fb71777，`module-inventory.json` 为真实模块与端点索引。本表是源代码范围核对，不是所有路由现场行为通过。

|范围|现有 nova 模块|本轮判断/处理|
|---|---|---|
|全局导航/首页|app.js、product-workspaces.mjs、home-layout.js、decision-brief.mjs|已有17工作区/角色过滤，不另建导航层；回归原模式与权限|
|市场总览/资金/板块|market.js、market-evidence.js、market-expansion-view.mjs、capital-policy-workspaces.mjs|保留现有口径，资金与行情修复属另线；全图验收待|
|盘中机会/全部池|opportunity-radar.js、opportunity-stock.mjs、system-picks.mjs、opportunity-map.mjs|已有多类入口；精选/趋势/机会不合并语义|
|六大形态|native-pattern-readout.mjs、opportunity-patterns.mjs|已有真实读出/研究算法，不随卡片改造调参|
|多策略共振|decision-view.mjs、decision-model.mjs|接入卡片语义及共享证据，保留原共用报价说明与评分|
|个股/K线|market.js、stock-daily-facts.mjs、kline-synced-history.js、decision-mini-kline.mjs|本批仅抽离原微图，补数据表；原reader不动|
|风险中心|risk-workbench-view.mjs、advanced-risk-view.js|保留风险/权限门禁，不把控制项标成被动阅读|
|研究中心/策略竞技场|research.js、research-extensions.js、strategy-comparison-view.mjs、intelligence-view.mjs|复用现有研究/对比入口，未认证策略效果|
|历史战绩/复盘|research-review.mjs、close-review.js、daily-pick-review.mjs、research-card-archive.mjs|需要样本/成本/时间范围独立验收；不改复盘计算|
|飞书通知|push-log-readout.mjs、operations.js|保持受理、拒绝、未知及原权限；不实发验UI|
|健康/配置|readiness-diagnostics.mjs、operations.js、client.js|原运行诊断与设置，不新增后台任务或部署入口|

## 已定位问题

|等级|页面/定位|证据|用户影响|本批修复/后续|验收标准|
|---|---|---|---|---|---|
|P1|decision-view.mjs 原 miniCandles（基线133行）|SVG只有总体aria-label，没有逐日可读表|不能用键盘/读屏核对图上价格；颜色之外信息不足|抽成 daily-candle-chart，增加逐柱title、表格、日期范围|真实输入OHLC与表格一致；键盘可展开；44px目标；刷新保持展开|
|P2|decision-view.mjs 原 cardNode/decisionFrontEvidence（基线186/34行）|证券卡语义与通用证据DOM内联|新增卡片容易复制来源/缺失规则|新增 card-system；只迁移一个真实消费者|0/空/不可信文本正确；不新增取数、策略或权限|
|P2|大量nova模块和多层CSS|真实模块索引和导入关系已生成；已有多处样式覆盖|全站重绘容易覆盖既有修复|沿用现有token，小范围增加组件样式；完整样式收敛待|不新增并行主题系统，深浅及受影响消费者回归|
|P2|自定义卡片组合|现有本批未核实完整增删/保存/恢复流程|未来自由重组缺少受控合同|设计文档规定只存布局ID、按钮重排、风险固定；尚未实现完整编辑器|需实际增删/恢复/跨路由与权限验证后才能关闭|

原83路由/117映射及历史专项验收状态继承，不在本批重新算“全部通过”。原 skill 要求的 group1 源码回归实际执行，交互覆盖以具体浏览器报告为准。首次检查没有实际证据表明策略重复/错误，不以设计审计擅自改业务。


2026-12-11全站接续：原83入口/117功能索引及竞品许可研究继承，不重复调查。新展示身份覆盖、五维/主线/复盘/阴影主题等真实问题与逐条件边界见LIVE_TERMINAL的“全站卡片与五维联动接续”及原evidence/station-cards。没有以data属性、332出现位遍历或截图代签业务正确性、全策略生产池及真实推送。
