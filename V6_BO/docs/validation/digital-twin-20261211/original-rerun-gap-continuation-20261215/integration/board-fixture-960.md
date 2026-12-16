# 板块卡片原单例修复

独立树 /workspace/c160-board-control，c1605e48879f6a439cfc894f71f10617426a3aa8 → 960ee9c6c0d2fe92ea1ab74adb66115cd1e11348，tree 3e0f707fcd9b8cd5fd65edee7355654c27632aed。仅 V6_BO/tests/recommendation-purpose-producers.test.js 第 131 行变更。

c160 完整日志第 76617 行原 12738 失败。boardCardFixture 定义在原测试文件第 123 行，隔离 VM 没有 require。server.js 第 20805 行调用日 K 评分行校验模块，ReferenceError 被逐股 catch 捕获，原第 147 行读取空结果的价格触发 TypeError。补入该文件已有的 createRequire(serverPath)，在原服务路径解析真实模块。行情批次和已知时钟、跨版本回包、缓存与旧卡片保护断言均保持原文。未更改生产代码、统一门禁或任何超时。

同目录 isolate.cjs 仅对原隔离 VM 摘取片段的空 catch 记录异常，未写业务代码。修前 before.json 记录 require 未定义和零候选。修后 after.json 记录无异常、候选一条、价格 11、volRatio 为 null，未把缺来源的金额作为已核金额。

原命令在 V6_BO 路径下按标题仅筛选对应一例。原文件无其他调用 boardCardFixture 的用例。

    node --test --test-reporter=tap --test-name-pattern='board-card consumers use one committed quote batch' tests/recommendation-purpose-producers.test.js

red.tap 失败 1/1，exit 1，SHA256 cb41a0549225fae03f0d95e830a57c7544e329c3e60af6cfe4b7b5a99e8187fa。green.tap 通过 1/1，exit 0，SHA256 f6473b91fe06e61e4ce4060827a83ba271b30a731896ff7b0bf5a8f82749c01b。full-failure.txt 为原完整日志片段，SHA256 7c3138caa7473820fdc22b9df0d0189520965e27af207689deeb8cac13f1a60b。
