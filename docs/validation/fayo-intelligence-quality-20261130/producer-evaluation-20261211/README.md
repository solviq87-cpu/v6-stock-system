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
