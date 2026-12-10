# 既有开源数据架构资料接续核查

2026-12-10，只读固定公开源码。沿用仓库11月26日及12月5日已保存的提交引用；交接中的私有资料目录本环境缺失，未冒称取回。未安装上游依赖、运行采集器、启用新供应商或复制实现到产品。固定版本的框架许可证不赋予任何行情使用或分发权。

## 五个平台的具体核查

| 平台及固定版本 | 实际查看的位置 | 观察及对FAYO的意义 | 限制 |
|---|---|---|---|
| Qlib `54355232463878d2eebb91fe0ee5fa7fa1f5976c` | [数据提供器](https://github.com/microsoft/qlib/blob/54355232463878d2eebb91fe0ee5fa7fa1f5976c/qlib/data/data.py#L42-L130)，[缓存](https://github.com/microsoft/qlib/blob/54355232463878d2eebb91fe0ee5fa7fa1f5976c/qlib/data/cache.py) | Provider与存储后端解耦；缓存按数量/体积有界，返回值与过期状态分开。FAYO应继承现有版本化缓存和原始日期校验，不能把缓存存在当当前可用。 | MIT；缓存源码第223行自身有并发读写风险FIXME，不能盲目整份搬入；Redis相关机制不构成新增服务理由。 |
| LEAN `0ab297a8e6fe1f5468a13e4d4a4d4c7a47cd01f9` | [IDataProvider](https://github.com/QuantConnect/Lean/blob/0ab297a8e6fe1f5468a13e4d4a4d4c7a47cd01f9/Common/Interfaces/IDataProvider.cs)，[ZipDataCacheProvider](https://github.com/QuantConnect/Lean/blob/0ab297a8e6fe1f5468a13e4d4a4d4c7a47cd01f9/Engine/DataFeeds/ZipDataCacheProvider.cs) | 取文件的provider与线程安全缓存分开；缓存锁、到期清理、损坏及Dispose处理在数据层。FAYO后台应持有任务与数据生命周期，页面只消费。 | Apache-2.0；本次文件不证明全部行情适配器能自动故障切换，更不提供免费A股实时资金。 |
| vn.py `c6e231caf32b7fc97e6459817fff66458cf7e7c4` | [Datafeed](https://github.com/vnpy/vnpy/blob/c6e231caf32b7fc97e6459817fff66458cf7e7c4/vnpy/trader/datafeed.py)，[Database](https://github.com/vnpy/vnpy/blob/c6e231caf32b7fc97e6459817fff66458cf7e7c4/vnpy/trader/database.py#L1-L150) | 历史采集与持久存储接口分开；证券、交易所、周期和时区显式。未配置服务时输出失败说明并返回空列表，FAYO仍须保留本轮失败原因，不能仅判断列表为空。 | MIT；数据库抽象不保证真实数据源已安装、获授权或有行情。 |
| RQAlpha `0bf04946e8250b457e30c3c81d338a6b925da0bb` | [DataProxy](https://github.com/ricequant/rqalpha/blob/0bf04946e8250b457e30c3c81d338a6b925da0bb/rqalpha/data/data_proxy.py#L1-L130)，[LICENSE](https://github.com/ricequant/rqalpha/blob/0bf04946e8250b457e30c3c81d338a6b925da0bb/LICENSE) | source与price board由代理组合，交易日、证券与复权基准显式。只记录已观察到的接口，不把有限源码片段当完整无未来函数证明。 | **不是无条件Apache复用**：该版本许可证对商业用途及组织使用另设授权限制，且涉及功能/源码引用借鉴。当前不复制、接入或依其实现开发；使用边界未核清。 |
| OpenBB（现 `openbq-org/OpenBB`）`97d575ea360144bafb71e986040f27f9df5d6cef` | [Fetcher](https://github.com/openbq-org/OpenBB/blob/97d575ea360144bafb71e986040f27f9df5d6cef/openbb_platform/core/openbb_core/provider/abstract/fetcher.py)，[LICENSE](https://github.com/openbq-org/OpenBB/blob/97d575ea360144bafb71e986040f27f9df5d6cef/LICENSE) | 查询转换→供应商提取→结构化结果转换，凭据单独传递；支持流式路径。统一模型可用于FAYO现有适配器边界，不能按供应商包装数量计算独立来源。 | Apache-2.0；旧仓库名API返回迁移，与已有记录同仓库ID323048702。模型层统一不等于上游独立、免费或有15秒实时资格。 |

完整取回的文件已按Git blob SHA-1复核：Qlib cache `54ed7296dc9990bab554f55544594ea351e14d93`；LEAN zip cache `52e9b9d927e6d70f98fe0a5106cea762eee5f957`；vn.py datafeed `d15340f8abd4977baf73ceab398d1afbf13b2fc5`；OpenBB fetcher `c876c2dbfc690387bd16ef31f9a451be782cc262`。Qlib/vn.py/LEAN/OpenBB/RQAlpha完整许可证分别与`9e841e7a`/`2325eb27`/`6faed93d`/`8e8cca33`/`22a99058`对应的固定blob一致。只取片段的文件按片段证据使用，不拿片段内容哈希冒充全文件blob。正文留本地私有证据，不混入业务包。

## 现有上游与能力边界

继承 [已有多上游底座说明](../../../V6_BO/docs/MULTI_UPSTREAM_DATA_FOUNDATION_20261114.md)、原data-source-registry及lineage校验，不另造供应商清单。当前关键链路核查如下，均不代表权利或生产全覆盖已认证：

| 现有路径 | 真实上游与故障域 | 本轮发现/处理 | 未通过的范围 |
|---|---|---|---|
| 东财push2/push2his/push2ex、Node/curl及EM包装 | 同一eastmoney供应商族，不能相互冒充独立备用 | 原403/429与governor保留；隔离错误的跨供应商提前终止 | 实时行情及422只资金覆盖、正式使用权、持续限流预算 |
| 腾讯与新浪报价/历史 | 各自供应商族，原时点、缺字段和交易资格独立校验 | 主源受限后仍允许原独立源接续，不把接收时刻写成原报价时间 | 全市场同批完整性及长期稳定性 |
| 同花顺K线/涨停观察/主动买卖 | 同一ths族；主动买卖与东财订单大小净额不同语义 | 涨停池可接续独立观察，未知日期仍不可当正式当日入选；资金不改名冒充 | 正式交易日期、当日覆盖、授权及持续可用性 |
| AKShare/efinance等开源包装 | 取决于具体适配器真实上游；EM包装仍算eastmoney | 沿用已有lineage规则，不新增接口凑数量 | 每项具体接口权利及运行覆盖不能由软件许可证推断 |
| BaoStock既有日线规范化 | 仅已有历史研究范围，不是即时行情替代 | 保留不复权、股、人民币元及停牌/身份核验 | 当前生产连接及即时通知资格未证明 |

本次没有进行供应商压力测试、跨域改名、绕过403/429或使用收费试用。最小单股资金请求0行和生产0/422仍是故障证据，框架研究不能使其自动恢复。尚未找到有明确使用条件、相同语义且已验证可用的免费资金替代，SYS-007保持未解决。

## 已落地与下一验收条件

#971已有后台规则与UI目录解耦、独立供应商故障隔离、真实日线展示、可选新闻依赖修复；这些是最小工程变化，不宣称新数据底座全面建成。当前后续只接通已有精选池执行失败与正式证据拒绝的告警，不修改策略阈值、评分或证券范围。

仍需生产发布门禁解除后的真实覆盖率、来源时间、统一证券及单位、同批页面/信号/通知/复盘核对，以及断页持续运行、自然成熟和长时间故障恢复证据。全策略漏斗、全部卡片运行覆盖及30类风险审查未全部完成，不能凭本表结案。
