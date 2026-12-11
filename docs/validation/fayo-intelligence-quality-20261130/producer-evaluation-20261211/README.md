# RES-QUANT-02：消费独立策略的成熟复盘

基线dev d7006985，原#168认领7610355556。本批修复实际数据消费者，不新增研究平台、行情采集、后台任务或正式模型。

原七类producer结果已经按原信号、源日期、规则版本冻结，原后台会登记T+1/3/5/10/20、补采原价、自然成熟、追加保存。`readPickReviewResearch`原先只把中央池selected行送进策略评价，独立producer即使已有成熟负结果也不进入这个消费者。原producer投影还没有带出冻结ruleFingerprint。

现在原`daily-pick-read` worker及既有研究reader返回`producerStrategyEvaluation`，复用原`frozenPickStrategyEvaluation`。中央`strategyEvaluation`和它的分母保持原样。新分组绑定producer、原规则指纹、原版本、来源、价格口径与期限，输出原指纹、原版本及派生cohort指纹。五个期限的失败、待成熟、未知、缺档、版本冲突与重复保留；历史撤回不删除原选择。

同一signal的ruleFingerprint被后续声明更换时，投影标记冲突，保留原signal/task IDs及原指纹，该case不能认证为可比版本。这里只读派生，不改原档案格式或重写历史。迟到、未来、非事前注册、无原task id/receipt/hash的窗口不能进入已观察统计。均值只是完整选择日的毛价格变动，不是可成交净收益、概率、独立效果或正式排名。不会调权或发通知。

消费者链为原发布→原producer journal→原自动成熟与追加outcomes→`readPickReviewResearch`→原`research-workspace-job`的daily-pick-read响应。新增字段已用真实隔离worker验证；D可展示同一字段，本线不改UI。原策略条件、C的行情/通知/正式业务接线、G17相似接线及A恢复不在本批修改范围。

验证：原源码针对新增消费断点的四项反例失败，见producer-before.tap.gz；候选23/23（含原生产者容量870行/4350任务、真实worker、七类分组与未知/未来/重复/版本冲突）；相邻原复盘/策略健康/期限51/51。原agent/日周期/learning预检36/36，证明已有确定性执行、不可变记忆、重启幂等、未成熟等待及失败停止合同，本轮未重新执行原125日历对照/历史回测。npm check、语法及diff检查通过。新增worker测试首次误把fixture的authorize函数放进可序列化payload，导致启动拒绝；改为显式数据字段，授权仍只在原独立选项传递，未修改worker门禁。修复后真实worker读取五条负结果通过。

持续运行边界：`server.js`原15秒daily-pick-review任务和10分钟learn周期是后台任务，原`research:agent watch /绝对私有配置 --apply`有单飞、持久记忆、自然成熟等待和30秒至1小时周期，不需要打开网页或维持本聊天。默认确定性路径无需OpenAI API或会员，模型路径仍须原可选本地配置。会员期限不会授权绕过数据/主实例/文件权限；现有主机须常驻、私有配置与原合法数据源持续可用，托管平台/ChatGPT会员到期后的资源保留合同尚未取得。未在本Cloud冒造生产配置、安装第二个守护进程或承诺平台永远免费，沿OPS/#996既有负责方核验主机条件。

持久化：原冻结、原outcomes及原失败记录留在原合法存储；评价可按原asOf从不可变档案重建，无第二历史库。回退仅撤本三个研究模块/测试的增量，保留全部原/新增历史。准确CI/合并/生产验收须各自核对；本轮没有真实数据效果认证、生产操作、费用或真实交易。

组合补记：正常继承#997准确c8cd5c89（只保留双方交接、原F01与证据），为#997合并后的组合提前取准确门禁；未修改其他线业务。独立source-unavailable状态与sourceStatus同步，5个原适配测试必要复核通过，属于原23项的重叠验证，不重复计数。


## 永久接续与本执行线结束条件

本线最后窄修复为 RES-QUANT-CLOSE-01：producer评价复用原 `pick-review-diagnostics.originalWindowObserved`，拒绝未来目标日配旧dueAt、错误收益、异源/无hash回执及不完整长窗口；pending也须原注册身份及真实目标收盘时刻；复用原producer模块核对完整注册任务体hash和原行身份，目标日与dueAt同时篡改仍不能沿用旧ID。原完整task及factored registration兼容，身份一致性不冒来源真实性。原窗口算法、任务ID、档案、正式策略及权重不变。原反例失败与修复后证据随本次原PR保存；本次合并后本智能研究执行线正式结束，停止扩展新候选/报告/测试循环，原合法后台任务不因此停用。

永久恢复顺序：`npm run context:resume` → 最新dev与AGENTS → #168（RES-QUANT-01/02、CLOSE-01，#997吸收#1005）→ 本节及原quant-20261211的30章缺口。不要重开260模块盘点、重复原53文件开源对标或按已过测试数重算旧182/Radar分母。

已核实际路径：中央selected与near/blocked/contrast对照经decision-model→freezeBoard→原15秒daily-pick-runtime→五期追加outcomes；四类描述性样本来自同冻结分母，未知/平盘/不可成交另列，全市场漏选分母尚未认证。四体系公平成本对照在evolution-research-statistics.strategyCompetition/fusionStudy→intelligence-evolution；七producer独立评价沿原pick-review GET，绝不混成全策略净收益排名。因子IC/冗余/边际贡献/衰减沿factor-shadow-evolution；环境分期沿intelligence-research.compareStateAdaptation。无需合格新样本时启动重复回测。

已有自动链：factor-daily-research-cycle的capture→maturity-pinned-history→预注册影子候选；factor-research-agent的不可变记忆/重启幂等/未成熟等待；workspace.saveScreen记录candidate-lifecycle，knowledge-index保存版本及撤回；workspaceView/dailyConclusion→research-daily-notice→server learning-daily的原授权producer。它们是原能力/消费者核查，不代表实际生产已运行或效果获认证；原有效验证直接继承。

剩余验收均移交已有负责人：
- **C（业务/正式接入）**：成熟实样本、全市场未选/正常拒绝的完整分母；按同范围/版本/时点/成本/基准/成交规则做全部正式策略排名、四类失败归因、独立因子/共振增量/持续衰减与环境适配。必须时间外/样本外，保留失败和未知，不凭一日改权。原1/5/20/60研究与正式1/3/5/10/20口径不能直接拼排名。
- **C、D**：五维similarCases已被intelligence-evolution消费；工作台similarSamples仍pending-integration，G17由C统一映射原runId/首次可知/特征/成熟标签，D展示（原台账7610119368、7611418973）。producerStrategyEvaluation展示D已认领；简报/个股/机会池/飞书正式接线继续C，无第二相似引擎、评分器或推送器。
- **C/OPS/A**：`research:agent watch`、原10分钟learn与15秒review是Node后台路径，确定性路径不需要本聊天或ChatGPT会员；私有配置/主实例/合法数据/本地可选模型摘要仍须原授权。主机常驻、持久盘、平台到期资源保留及免费额度须实证；沿#996，不能将代码/单测当永久运行保证。原#1000维护消费者及保存机制继承，不新建守护进程。
- **C/A/最终独立验收**：生产部署、完整恢复/保新回滚、真实交易日闭环和实际飞书送达，继续原门禁。历史样本不足是验收条件，不是本线继续消耗额度或编造数据的理由；原自动任务积累、成熟后按原协议重评即可。

本线结束不表示原30章的真实效果/自然周期/生产条件全部通过。后续仅在上述负责人收到合格新证据或发现新明确缺陷时按原授权接续；源码、原失败实验和全部合法档案继续保留。
