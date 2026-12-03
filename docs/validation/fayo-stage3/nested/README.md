# 正式组合条件与双端共享

在首页展开「一句话选股 → 图形化组合条件」。原指标、单位和比较器继续提供证据。选择「添加条件分组」可在同一组合中设置全部、任一、至少指定项或取反。每个组共用当日候选和已有行情/财务上下文；取反接受一个条件或一个组。对于未知结果，取反仍返回未知。候选的已知风险否决、报价冲突以及用户选择的全局排除条件在组合逻辑之外生效。发现已声明冲突的财务依据也单列为证据冲突。

保存沿用原权限、模板修订和持久日志。服务器使用与页面相同的解析器；新分组在模板读回中同时返回原始文本和版本 1 的结构化判断树及条件表。旧模板继续使用原表示，可在不同设备编辑和复制。原雷达的「已保存自选分组」提供股票成员范围，原监控条件沿用独立的授权及提醒通路。这里保存的筛选条件只产生研究结果。

定向测试覆盖原始平面写法、未知值取反、对分组取反、嵌套数量门槛、重复或互斥阈值、超深分组、非法单位、普通风险和数据冲突。两个浏览器通过同一隔离完整服务，桌面新增模板，手机读回、编辑并运行。输入为四只隔离候选，两端的正式结果均只保留 600000；缺数据的候选单独计数。HTTP 对只读角色和将全局排除嵌进取反的无效模板均拒绝。截图与读回内容见本目录。静态容量与定向回归仅对应本次候选变动，生产行情、自然日与实际设备仍待独立验证。

在仓库根目录运行。

```sh
node --test V6_BO/tests/selection-command.test.mjs V6_BO/tests/fayo-evidence-workbench.test.js V6_BO/tests/research-workspace-http.test.js ashare-strategy-lab/tests/engine.test.mjs
node docs/validation/fayo-stage3/nested/browser.cjs /tmp/fayo-nested-browser
node V6_BO/scripts/fayo-selection-template-browser.cjs
node V6_BO/scripts/build-fayo-static.js --output /tmp/fayo-nested.html
```

浏览器使用既有 QA 环境的 Playwright 和 Chromium，静态构建使用原项目固定版本的 esbuild。操作独立 Web 浏览器测试设备，未申请真实外发、交易或部署。
