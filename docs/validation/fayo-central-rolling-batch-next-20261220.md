# 中央滚动批量裁决：下一候选批六件（2026-12-20加速批）

只 #1149 本地源，未推送/未合并/未部署、不介入 #1148、零新增费用。
**批量结论：销账 0、转完整 0、剩余 307 不变、签收 453/1229 新增 0**，
116 真正完整 16 不变，countsAsReal=false。
中央独立复跑六专项合跑 33/33 pass（ev14-page-probe / market-43 /
threshold-finalization4 / threshold4-dispatch-gate /
distill19-unlock78-batch / fn038-043-046-hub-wiring）。

## 逐件裁决

| 件 | 裁决 | 依据与解除条件 |
|---|---|---|
| EV14 页面探针 | 维持真正完整（16 不变），不重复计数 | 探针修 buildEv14PageContext 误判拒绝信封致审计区恒 null 的真实缺陷，89 条派生页面上下文 extractor ready；探针 syntheticOffline=true、productionFormalEntry=false 如实标注，不冒充生产正式入口实呈现。真机 DOM 呈现另计未验，不回落已裁完整（语义为缺项清单派生+呈现链，页面链已通） |
| 行情43格验收包 | 0 销账，机制确认 | 43 格=真取数25+只收行12+自算6，契约 covered43/divergences[]；全离线假回包只证机制不证实盘。5 处信封/串股缺陷已修反例全拒。解除：自然盘中/盘后真实实跑+正式入口消费，东财另待 push2 恢复，只收行待真实回包校准。43 格非 307 编号，不扣剩余 |
| 阈值4号门（R15/REVIEW11/R20/REVIEW12） | 0 销账，门全仓落实确认 | 复核文档登记的绕门面（direct11 直供、生产者直调、页面无消费、自填决定）已由 threshold4-dispatch-gate 落地封死：派发过门不 ready、手动载荷结论键深删、自报定版不解锁、页面只消费 gatedConclusion，专项全绿。仍差所有者/主工程定版决定（数值/unit/direction/minSamples/注入通道）+真实账本回包，定版前结论恒未判定，不销账 |
| distill19 证据链锚 | 选 central-ledger-head-root | 四选项裁决：采用中央台账登记 head+root+leafCount（零密钥、零费用，可检截断/重写/换根）；不引入签名密钥（保管面扩大且不证内容真实）。当前 candidate0/undetermined78、root null 如实，外部证据到账封存出根后在台账登记锚值，逐号仍须按 ref 取原件核 slotHash 复裁，锚不替代逐号核实 |
| FN038/043/046 hub 接线 | 0 销账，接线确认 | hub 委托 wire03 单一判定、拒绝/模拟整包拒、空载荷 missing 明示，level partial/countsAsReal=false。差真实账本/权威回包逐号核对 |
| accept307 同供汇总 | 0 销账，候选面确认清零 | 307 全量同供 ok0/partial0、consumed 恰冻结9、candidate-now=0，与 accept2 双路径一致。307 内无新候选可送裁；下批只能来自外部条件到账（登录76/契约13项决定/真实写回读/页面复跑10号/盘中）或归档6号解除条件补齐 |

## 下一批滚动队列（条件到账即裁，不等齐）

1. 页面复跑批 10 号（ACT01/02/06/07/08/09/10/12/13+REPORT07）。
2. REPORT02 原始行随包、REPORT12 分母绑定、OUT01 制品+回退实测。
3. 阈值4号定版决定到达即同链复裁；契约13项决定到达逐子组登记。
4. 周一盘中：行情43格真实实跑、ACT03、扫描/异动链。
