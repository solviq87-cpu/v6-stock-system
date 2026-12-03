# 原导出被正常自动读取吞掉的交叉反例与永久浏览器回归

原执行SHA `b78af47d432ee90b1b42f4a373d4ca5b86f737d2` 的65原命令实际63通过/2失败，其中30移动导出无download。后续5次偶然双宽通过没有被用于关闭问题。

确定性反例只通过Playwright `route.fetch` 保留原服务器已成功的真实export响应（HTTP200、原runId），不改状态/headers/body；触发原online监听器并blur，使原正常自动GET完成且runId完全相同，再释放真实export。旧程序在390和1440均原30s超时，无Blob请求失败/pageerror，页面仍同一原run且按钮可用：`export`递增的用户generation被`read`自动读取再次递增，`alive(id)`静默丢掉合法结果。原b78反例 `browser-failure-repro-export-controlled-{390,1440}.log` 与对应trace/截图保留。

程序唯一修复归crossasset `S4-UI-RESEARCH-001`（与I01/I05同一读取代次缺陷，不重复计数），准确保存 `484ccb824305593870647ddb723e988ad1a13032`。本线没有修改records/evidence源码。独立clean detached 484 上相同受控反例两宽通过；正式新导出脚本又以外部等价形式在旧b78确定性失败，在原run-check起止HEAD/clean均484的执行中1440/390全部原字段/隐私/view拒绝与下载通过，见 `integrated/484ccb82/export-controlled-product-browser.{log,result.json}`。

本批只加强原 `fayo-product-export-browser.cjs`，永久在两宽真实原HTTP导出等待中触发同源自动读取并必须正常下载；手动读取和自动读取均有本次requestId后的非零完成响应，原代码前导零、JSON公式样式文本、单位/源码版本、全原run逐字段比对、权限/秘密删减、无写入及原30s不变。未增加重试或放宽断言。必须组合484程序修复后执行此强断言；本测试分支单独的旧程序失败是预期，不能将其未组合CI判为已通过。

日志根 `/workspace/fayo-resume-evidence/`；旧全套保留 `integrated/b78af47d/browser-full/`63/2，不改写成新版本结果。28截图适配单独已保存6bfcc5a1。最终新组合准确SHA仍须完整浏览器/双Node/整机，真实设备/自然交易日/实际外发未验。回滚本批测试不会改动运行数据；修复不扩展任何交易或通知权限。
