# 本批真实验证记录

基线：2c9fdbb07a84915b387294cca44d5bb848c5f73e；Node v24.22.3；仅Cloud隔离工作区，2026-12-11。

| 命令/检查 | 实际结果 | 范围限制 |
|---|---|---|
| npm run context:resume | 通过，起始dev干净 | 不代表远端或生产 |
| inventory.cjs summary/assets/consumers/candidates | 成功，9474路径、684模块、28候选 | 复用原静态审计，不代动态消费者 |
| 生成清单结构核对 | 数量、路径唯一性、候选文件存在、unknown状态一致 | 不代语义能力验收 |
| 12注册表索引 | 332显式身份，保留JSON指针 | 不代源内匿名算法完整盘点 |
| 38个仅测试引用模块文本复核 | 38个均有非测试提及 | 含文档与历史，不证明调用 |
| 字节重复 | 18组完全相同Git blob | 不证明业务重复，不删除 |
| 既有linked-market-intelligence/e1-evidence-contract/data-source-lineage/intelligence-research | 61/61通过，无失败跳过取消 | 合成隔离输入；不代市场效果或正式业务 |
| npm run check | 通过，failures为空 | 不含新盘点器，另做node --check |
| node --check inventory.cjs | 通过 | 语法检查 |
| node V6_BO/tests/full-server-isolated-smoke.js | 通过；真实鉴权拒绝/登录、入口版本路由、恢复资产及404；临时副本清理 | 不代生产实际状态 |
| npm ci --prefix V6_BO --omit=optional --ignore-scripts --no-audit --no-fund | 按锁文件安装1项依赖，锁文件未变 | 补齐初轮缺失typescript环境 |
| ci-smart-impact定向复验 | 24/24通过 | 保留初轮失败，不借用定向结果称全量绿 |
| ci-smart-runtime定向复验 | 7/7通过 | 同上 |

全量初轮在未安装锁依赖、默认模型Python不含模型依赖的环境启动，失败完整保留在工作区日志；后续只复验受影响失败文件，不重复已经有效的专项。初轮完整命令退出1：15174 tests，15131通过、38失败、5跳过、0取消。失败归属11个文件（ci-smart-impact、ci-smart-runtime及9个模型文件）；前两组环境修复后分别24/24、7/7通过，9个模型文件指定已有 /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3 后66项中62通过、4跳过、0失败/取消。未重新跑全量，不宣称全量绿灯；初轮失败/跳过保留。模型复验仅恢复解释器选择，无模型/测试源码修改。

生产只有一次既有FAYO业务只读抽样，2026-12-11T02:58:52Z。不同模块日期/范围不一致，不能得出“全部运行”“全市场实时”“实际价值已认证”。私有生产回执与完整测试日志均未上传公共Git。无浏览器/UI更改，无新浏览器套件，无部署/重启/通知/交易。
