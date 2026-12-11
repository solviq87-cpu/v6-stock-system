# 原32章库存成果统一收尾

唯一任务仍为[#168 / ACC-FINAL-04](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7622345814)。不重开182、不重算其完成率、不新增231开发任务，不重启DTL80/452或QS44全研究。

## 本组合实际接续

- 正常合并原#1015/341、#1018/242、#1017/b69、#1021/1344的完整提交历史。基线dev7ce；冲突只有HANDOFF、DEPLOYMENT和QS44研究索引，均保留双方原文。C/A/D最新安全修复没有被旧包覆盖。
- #1015原研究发布合同、原完整结果回执和渲染真实性修复进入同一源码组合；#1018三处真值类型准入修复保持原数学公式和生产参数；#1021包含原浅克隆历史对象校验修复及已有实验/失败，不重跑已完成研究或压力组。
- #1017三份已有研究由原Git对象逐字节生成静态目录，接入原`lab/evolution`。原报告、数值、全部原独立回执和限制不改；描述格式与原QS/DTL的30字段标准发布分开，不能伪造缺失合同。手机/电脑跟随证券/历史截点，下载保持原字节；无新API、采集、策略计算、通知或训练任务。
- 新增展示仅是现成结果的只读消费者。供应商、因果、样本独立、可成交及策略效果均未认证；不会把119邻接或20对相关冒充独立策略样本。SW与新模块成组，原APP_VER与发布权限不改。

## 已有成果继承及旧候选处理

`selected-pr-provenance.json`按实际原head核对用户指定#998/#1000/#996/#999/#1004/#1006/#1007/#1019/#1020/#1023/#1009/#1024/#1026/#1028及#704/#705/#713均为dev祖先。全球产品40方向、免费数据30方向等属于已有研究/复用清单，不能据文档数量宣布40个生产功能已交付。原#706/#707/#710/#712不是已合head，不能仅凭标题猜继承；其原组合和当前消费者差异继续按同一库存核查。

`old-open-pr-source-inventory.json`保留旧16候选的准确head、基线差异文件和patch对照。未匹配旧patch并不自动代表当前功能缺失，也不允许把整个旧树灌回dev。

#731/#733/#736已按用户明确授权正常关闭、未合并。`comment-only-candidates.json`显示其7个源码文件相对准确原基线的可执行token流全部相同，增量只有注释和自动开发检查点；原分支/提交/运行及测试证据保留，不为关闭PR重开自动开发或覆盖新安全源码。

## 验证与边界

- 新展示与现有发布合同/研究真实性入口联合16项通过，fail/skip0；是新组合必要检查，不是新市场实验。
- 原本地HTTP真实浏览器390/1440×明暗4视图通过，原60字段、五波动/九容量、原下载/替换/撤权不减；新增3研究的实际数值、完整下载哈希、错股/旧截点隔离和被动读取无POST均通过。
- `npm run check`通过；静态单文件构建2,316,572字节，SHA在`static-build.json`。第一次构建调用缺`--output`仅输出用法并退出1，原日志保留；修正调用后真实构建通过，不把旧用法错误藏掉。产物仍frontend-only-backend-required，不是上线。
- 生成器`node V6_BO/scripts/build-sealed-research-catalog.cjs`只核对原Git字节；`--write`仅重建静态阅读目录，不执行任何研究。原530/505、完整备份/恢复、已完成研究原算术/压力均继承适用证据，不重跑。
- 准确候选的原完整CI/browser/逐提交/覆盖/审查仍须真实通过后才正常合并；本地16项不代全量组合门禁。C仍唯一核心集成协调与生产发布者。18域/严格前置/保新无损回滚、正式送达/盘中时效/自然成熟及真机仍依原32章条件，不因收尾签通过。

回退只撤本次原研究修复/静态展示及对应SW，保留所有原件、失败、旧新合法数据与各线历史，不删除分支，不动账户、配置、凭据或生产档案。零新增费用。

Shallow-checkout correction: the new source-identity test reads the six original tracked result/receipt files directly and compares exact bytes to the sealed public catalogue. It no longer requires a historical Git object in a depth-one Actions checkout. The developer packaging verifier still validates the fixed original commit; no result, receipt, trust decision or source hash changed. Both changed tests passed locally.
