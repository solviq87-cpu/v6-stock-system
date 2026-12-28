# C23、FN099、STR08、SYS46 与 S6-K2 的档案核算

[修复前](before.json)第二项把历史回放的 109 份日报写入影子试验日数。第一项用关键词命中充当预注册证据。闭环接口还固定传空数组给预算函数。实际 WB122 归档止于 2026-12-25。109 份报告里只有 5 天重算了检查，独立持久档案、关联决定和可证实审批均缺失。

[补丁](../../../../scripts/fayo-c/trials/evidence.patch)接回原 WB129 的有界扫描、原档校验和跨版本预算。原生档案按日期及谱系收费，拒绝与市场冲击后被检查的候选仍扣次。另核历史是否曾在 90 天内超过 6 次，过期不抹掉超额事实。档案缺失、旧摘要、孤立登记、候选指纹或提议不符、审阅晚到均不能证明独立试验。登记与审阅关联只限可验证的固定种子元信息。只有日期而缺信号时钟时，同日登记不能据此证明先后。无法重验原输入的登记不作确认。链接到拒绝决定也不授予正式审批。

[修复后](after.json)保留 WB128 历史报告字段及原版本链，注明回放口径，历史检查数取实际审核记录。WB129 实质条件由 1/2 降为 0/2。历史回放的 5 次与持久扫描的 0 条不相加。空目录下原预算函数报告余 6 次，仅反映历史日历与扫描范围，不能用来授权新试验。原预算函数没有独立性认证，缺少完整事前记录、独立信号日及审批时本项保持未通过。恢复可用仅指历史隔离恢复，不代表真实影子回滚回执。

| 复验 | 结果 |
| --- | --- |
| 本批原版对照与修后测试 | [0/5](trials-base.tap.gz)，[5/5](trials-alone.tap.gz) |
| 原专项与合用补丁后加本批测试 | [56/60](trials-original.tap.gz)，[61/65](trials.tap.gz) |

两个版本相同的 4 项原失败均在 wb129-closure-substance.test.mjs，逐项测试名及断言实测值一致。两项冻结 server.js 哈希不一致，SO-01 实测部分完成而原断言要求继承，S3-K3 恢复与服务绑定检查未过。本线没有修改 server.js、恢复档案或原断言。五个本批测试中一个读取原档，四个只在临时目录创建合成协议反例，无实际登记或预算消费。

基线为 2b9e069e。分别在原版本和独立合用副本中运行。第一行生成相应 JSON，第二行为本批单测，第三行为原测试。联合回归在第三行加入第二行的测试文件。运行环境为 Node v24.22.3，联合回归隔离外网。

```bash
node scripts/fayo-c/trials/review.cjs
node --test --test-reporter=tap scripts/fayo-c/trials/records.test.cjs
node --test --test-reporter=tap --test-concurrency=3 V6_BO/tests/{wb127-total-taskbook-closure,wb128-real-verification,wb129-closure-substance,wb129-learning-ledger,wb129-factor-learning-verification}.test.mjs V6_BO/tests/{wb129-shadow-receipt-scope,fayo-learning-approval-clock,factor-global-trial-budget}.test.js
```
