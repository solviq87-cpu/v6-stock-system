# E1 全工程静态缺口扫描入口

父 db886386ca173359eb8ed7175c41e1adfc4acc6a。原 `V6_BO/scripts/audit-evidence-call-sites.js` 保留默认模式；新增 `--e1-gaps`，在现有 Git HEAD、blob 验证、UTF8、单文件/总量/数量边界基础上扩展源代码、前端、Python、JSON/YAML 等。按文件、blob、行号分类 pending/missing/unknown/stale/conflict，保存总计和省略行数；不输出源码片段或原始档案内容；扩展扫描跳过私人数据目录、生成目录和依赖（旧扫描选择规则保持）。匹配是词法候选，不等于实际缺陷或已执行路径，人工逐项复核和运行回执必需。最多 20000 匹配行，超限明确不完整。

在完整工程根目录运行 `node V6_BO/scripts/audit-evidence-call-sites.js --e1-gaps > /tmp/e1-gap-inventory.json`。本轮实际隔离 V8 词法用例2/2；新增真实 Git 仓库夹具用例已入库，当前未执行；完整仓库 DNS 检出受阻，未运行全仓扫描、未声称全覆盖。执行桥同时冻结需求快照；此前5项通过属于父版本，精确头重验。
