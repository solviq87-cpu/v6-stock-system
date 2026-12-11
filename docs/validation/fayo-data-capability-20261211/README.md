# FAYO 全域数据基础设施深化研究交付

2026-12-11，基线 `dev@2c9fdbb07a84915b387294cca44d5bb848c5f73e`。共享总表 #168，认领[7608198934](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7608198934)，沿原 DAT-01/02、DAT-FRESH-15-01、ACC/RES 范围。独立数据研究线仅隔离研究；正式接入C，恢复A/C，界面D，量化研究线原范围保持。

- [30方向能力矩阵](CAPABILITY_MATRIX.md)：数据类别主备、更新、质量、缓存、消费者、故障及治理。
- [来源核验清单](SOURCES.md)：具体接口、独立性、免费额度/授权及实际可达证据。
- [长期保障方案](LONG_TERM.md)：422资金分层分母、全市场真实报价时间、K线缺口/过期、存储/修订与验收路径。
- [可复用隔离候选 probe.py](probe.py)：固定13个公开文档/历史目标，单次顺序GET；不跟跳转、不重试、不注入认证、不安装SDK。无自动任务/产品导入/配置变化；只写新本地文件。8秒为socket超时，非已证明端到端总时限。不是可直接上线的采集器。

## 真实结果

现有lineage审计126条注册路由、81个上游标签；readiness剔除8个模糊multi后是73个具名供应商族。两种统计分母不同，均不是已证独立、在线、授权的数据源数量。注册审计认证授权实时源0，**不表示世界上不存在授权源**。

现有单股600000三源报价探针：腾讯/东财/新浪各超时一次，5秒预算，无重试。额外固定13目标：8个200页面/元数据响应、2个重定向拒绝、1个404、历史腾讯501及东财503。所有HTTP错误仅是本Cloud出口观察，不能认定由供应商业务端产生，也不能冒生产结果。没有成功取得本轮历史bar。

Tushare官方正文证实120积分零费档仅不复权日线、50次/分、8000次/日；付费独立分钟/竞价/实时/公告新闻排除。未提供或申请token、未验证账户权限，不启用此源。BaoStock官方PyPI仅核免费历史研究声明/SDK元数据，原白名单保持，不称已验证数据服务器可达。

生产只读网关02:58:09Z切片：恢复仍partial/archive-failed；指数有4条腾讯原时点，不能认证全市场；旧竞价/量化快照仍归12-07，不能当今日运行。生产正文/指纹/证券明细不进此公开研究附件。没有主动向生产供应商发请求；不是生产故障修复/实时验收。

## 验证与复用入口

实际已执行：

```sh
node V6_BO/scripts/audit-data-source-lineage.js
node V6_BO/scripts/audit-data-source-readiness.js
node V6_BO/scripts/public-quote-endpoint-health.js 600000
python docs/validation/fayo-data-capability-20261211/probe.py /path/NEW-public-probes.json
python -m py_compile docs/validation/fayo-data-capability-20261211/probe.py
node --test V6_BO/tests/data-source-lineage.test.js V6_BO/tests/data-source-readiness-audit.test.js V6_BO/tests/kline-source-continuity.test.js V6_BO/tests/fund-history-cache.test.js
```

readiness-summary.json为有界摘要，两个完整审计JSON以可无损解压的gzip保存（未改内容），不再重复展开126路由静态详情。现有底座4文件55项通过，0失败/跳过；这些是复用基线的隔离验证，非新生产数据认证。quote-health.json、public-probes.json、document-extracts.json、tushare-frequency.json为实际网络回执/有限声明摘录；readiness.json.gz没有输入私有运行目录，其runtime与许可未知不能伪填。observed-readiness.json.gz.gz通过原私有有界读器读入本轮实际quote-health，确认3次尝试/0条成功/长期可用率null；100%尝试率仅指这3个单股探针，不是126路由或全市场覆盖。reuse-checks.tap保留原结果。无运行代码改动，未重跑完整npm test、启动/浏览器和长时间压力；这些未完成，不用55项代全量。候选脚本真实执行退出0并经语法检查，但异常网络的所有组合未穷尽。

实际运行下列已有命令可复用**新取得的合法私有**证据；无该输入不运行，不用仓库旧样例冒当前：

```sh
node V6_BO/scripts/audit-data-source-readiness.js /PRIVATE/NEW-health.json
node V6_BO/scripts/audit-data-source-readiness.js --commercial-evidence /PRIVATE/licensing.json /PRIVATE/NEW-health.json
node V6_BO/scripts/audit-data-source-readiness.js --runtime-root /PRIVATE/runtime
node V6_BO/scripts/research-cross-source-history.js /PRIVATE/em-unadjusted.json /PRIVATE/baostock-raw.json /PRIVATE/NEW-parity.json
```

K线缺口直接调用已有 `auditKlineSourceContinuity`（core/kline-source-continuity），必须提供真实交易所expectedDates、同身份/单位/复权源行；不能把工作日猜测当日历。补采继续原history-backfill-budget/原单槽。上述私有证据命令本轮未取得相应输入，未称执行。

## 边界与续接

候选仅本目录；研究文档不导入产品，不改em.js、server.js、原资金/K线缓存、用户配置、通知/交易、权限、依赖或生产进程。无需部署本研究文件；回退仅撤本目录/交接增量，保留既有历史。没有费用、采购、生产写入、重启、交易或实发。共享账状态执行中：本轮矩阵/核查/候选可 review，所有30方向的持续生产、全市场覆盖、许可和自然周期尚未全部通过。
