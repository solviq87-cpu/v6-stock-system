# 原DTL08：公开来源目录纳入实验版本身份

固定基线为#1035的 `53078e8e09630d05d912536a9d34613717030727`，唯一认领仍[#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7644856786)。只在原native-strategy-experiment的observe固定列表加入两份公开Git配置，不遍历整个config，也不读取私有运行配置或凭据。两份JSON正文、策略、权限、单文件1MiB/1024文件/总16MiB预算均未改。

- `config/data-source-registry-2026.json`：48039字节，SHA256 `641a87ec78a33353cd29b1b01cda7f9e686de89aaa5e53575c0a9a0f0652a9ab`。
- `config/data-source-catalog.json`：2109字节，SHA256 `9db5b9e7e489e5d7e88832b9685a52d4c7e042cd2ba2ae125d74ecdec9cdb5c9`。

原统一runner加载market-data-quality及data-source-lineage时会加载这两份目录；可选closingEvidence对账以其身份、市场、数据类别及上游关系决定质量状态。默认未提供对账输入时，不能据此声称全部报告受影响。strategies目录的三个pack JSON原本已覆盖，没有重复添加。

## 真实前后结果

|阶段|实际结果|边界|
|---|---|---|
|旧530＋新增4负控|0通过、4失败，exit1|每路径冻结后同ID复用、执行中变化各一项；全部为缺少预期异常，原失败完整保存|
|最小修后原native相关组|71/71通过，exit0；失败/跳过/取消0|5个原测试文件，包含4新负控与原analysis控制；不是完整CI或市场实验|

注入沿原changeObservedSourceRead，仅翻转原有界读函数返回buffer中的目标文件字节，不修改磁盘JSON或伪造真实来源。冻结后同ID拒绝复用且旧journal不变；执行中变化保留REGISTER＋FAILED，无RESULT。旧测试原字节完整保留为新文件前缀，原analysis控制没有替换/削减。

原before/after为完整Node TAP字节，stderr均原样保存，command/退出/时长/源码和测试SHA见独立run回执，汇总见receipt.json。前置与修后不是两份市场样本，不把71项相加到4项失败冒全量。修前约1.020秒，修后约10.775秒。

执行沿原kernel拒外联负控，Node512MiB、CPU60秒/core0、整体90秒、文件并发1；HOME/临时目录/治理状态均为新私有目录，未继承凭据。使用已有Node绝对路径与原依赖，无安装、外联、生产、通知、真实账户或新增费用。既有测试使用明示合成输入；本次没有市场/压力/新实际样本或全量回归。

## 继续与历史边界

新增目录身份会形成新的程序观察版本；旧登记及旧结果不回写，不给旧实验追认配置闭包。原cba故障组缺配置事前及运行期间独立证明的限制仍保留。新边界也不认证内存缓存/模块导出语义或全部延迟依赖，不能把这两个公开目录扩成读取整个私有config。

最终准确组合的远端CI/browser、原C唯一集成和正式发布另走原机制，不借530旧绿灯、不接触并行256有界读取修复。回退仅撤本固定列表及4新增负控，保留原analysis、旧登记、全部原件/失败和各线已有效成果。
