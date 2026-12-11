# 原36/39：非常规已准入费用下，两个原API怎样处理退出？

一次组只调用两个原纯函数，各1次，没有追加正常费用、缩短终点或重试。固定源码fdf0ee3bd6cd9575ab8a0b7f371a976729226d1d；55个实际加载源文件逐个对固定Git核SHA，697份所选源码前后指纹相同。未修改core、正式策略、费用实现、账户、registry、rootdocs或生产。

|模型及本次最终结果|现金|仓位|实际计入费用|退出处置|
|---|---:|---|---:|---|
|原replayStrategyPortfolios返回fourteen账户|0|100股、成本3000|2000|一次买入；随后11个给定session均拒绝卖出：“成交费用超过所得及可用现金，拒绝透支”|
|原position-ledger-backtest.ledgerBacktest抛Error|未知，未返回|未知，未返回|最终费用未知|原错误“前日净值风控输入无效”；没有返回账本报告|

原生账户的已返回现金守恒为3000−100股×10−2000=0，保留持仓、没有新增卖出成交。旧ledger**没有返回负现金报告**，不能将代码推导值冒作运行观测，也不能把未知现金/仓位记0。子进程退出0仅表示采集完整，两次业务API不是都成功返回；旧ledger拒绝返回可能是保护，不能据此自动认定bug或默认费率/实盘错误。

## 固定合成条件及适配

600001仅为simulated标识。44个日期标签取原research-calendar-2026的前44个open日期（2026-01-05至03-13）；该calendar原firstObservedAt、sourceAuthenticated=false和文件SHA保留，不冒该股真实历史、正式日历认证或当时可知证据。OHLC为10/10.1/9.9/10，volume100万股、上下界11/9、未复权声明、isST=false/suspended=false/tradable=true均人工构造。

共同初资3000、整手100、价格10、零滑点/卖出税/佣金率，同一feeSchedules.minFee=2000；仅index31收盘一个合成入场意图，index32（02-26）开盘、index33（02-27）起可试卖。费用是**非常规但原费用表准入的假设**，不是券商或历史法定费率；本次不发布模拟收益、PnL、胜率或市场建议。

原validateFeeSchedules接受该费用表；native.checkConfig接受allocationPct=1（原值域为0至1的资金比例）、maxPositions=1、initialCash=3000、lotSize=100。原minCommission仍默认5，实际使用费用表的minFee2000，没有将2000塞入上限100的旧minCommission以绕门禁。position API也消费同费用表，实际错误为下游风险输入错误，而非假称原配置显式返回成功。

适配分别为：native提供一个fourteen合成pass（其余体系无信号，不是正式策略命中），allocationPct=1分配全部原前收资金；ledger提供仅index31返回该标识的原selector、topN=1/holdDays=1，唯一名额使用同3000预算。没有执行正式选股公式。native保留原maxDrawdownPct20/stopLossPct0.08，ledger保留原风险参数null；无第二个入场意图，不把这些模型差异称为公平策略绩效比较。

## 运行事实和代码线索分开

运行事实只有：费用表准入、native完整返回及11次拒绝、ledger原Error、两个调用计数、源未改与保存字节。原stdout私有保存了完整实际返回报告和原错误name/message；stderr原0字节。**未采error.stack**，本次不重跑补造，因此具体抛错日及其内部现金/仓位没有运行记录。

源码线索：native卖出先检查fee>cash+gross并拒绝；其比较器拒绝现金负值。旧position ledger卖出先cash+=gross−fee；下游evaluatePreviousCloseRisk会拒绝priorEquity<0、previousEquity<=0等输入。这个顺序与所见错误相容，但本包没有记录中间值，不能认证具体触发分支。原逐日账本文档写“现金约束”，原测试检查正常路径现金非负，定向核查未见允许借款/费用负债的声明；这也不代替原C owner对异常参数语义的判断。

C原版本/账本owner可据此审查应在何处保守拒绝或明确参数边界；DTL不自行修core、不修改正式策略，不认定已复现最终负现金。原36/39仅增加一个有限工程边界样本，不能签真实A股交易规则、默认费用、真实风险退出效果或全证券类型。

## 保存与复核

一个Node child在原kernel禁网及负控制后运行，heap old-space256MiB、CPU5秒、外层15秒、core0，清理继承环境并unset可选研究文件；无采集、账户文件写入或费用。whole child0.104585秒，退出后wait4 maxRSS38452KiB，未超时。512/256之类old-space预算不是RSS上限，本次耗时也不是生产承载结论。

plan、result、run-receipt保原工具SHA、实际55份源SHA和原完整输出/压缩包SHA；原始报告仅在受限私有目录，公开投影只保现金/数量/订单/费用与指纹。fullReportSha256是对解析报告按Python紧凑JSON重序列化的指纹；原stdout字节指纹另列，不混同。结果正文、解释、只读复核和私有原字节绑定在publication/review；旧result不改写。

`python3 V6_BO/docs/validation/digital-twin-20261211/fee-cash-boundary.py --check baseline`只读核已存字节、固定Git与私有原文投影，不再调用原API。私有原文不可得时仅明确该项不可复核，不补造历史。没有再运行原函数组或正常费对照。
