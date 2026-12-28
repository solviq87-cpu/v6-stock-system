# 12 月 27 日隔离回放

基于 14f8c342 的修订工作树，Linux、Node 24.22.3。原独审 c1a8e6f3 下 docs/validation/fayo-independent-20261226/recheck 中 business/head-14f8/projection.cjs 仅将固定 SHA 断言替换为 candidate-worktree 标签，root/provenance/exercise.cjs 原样执行。进入 V6_BO，前者参数为 ..，后者参数为新的结果路径。

- STR06、REVIEW10/11 的 49 个原处理视图一致，15 组受控副本均撤回首选。614 原价仍缺公司行动证据。未认证收益。
- SYS46、STR08 原代理和独立 runOnce 写入入口分别拒绝 32 组，保留 7 组。冻结的纯函数 factor-evidence-capture.js 未改，禁止将此结果外推至任意直接函数调用或前向 60 日。
- FN093 沿用 amount.patch 的声明检查，补齐完整 20 个收益的逐日元金额公式，正控在 tests/fayo-recheck-selection.test.js，仅为受控金额。
- MD08、REPORT02 在仓库根目录隔离 Linux 仅有 lo 时执行 bash docs/validation/fayo-recheck-1227/replay.sh。11 月 6 日原报告生成时腾讯年龄 15297 毫秒。报告有效时可用源为 0，超窗后计数为 null。两份原始探测完成时间相差 3070 毫秒，报价时间相差 199000 毫秒。缺同钟独立上游和授权。EV15 仍缺同股原文、更正及资金同窗凭据。

## 22ae1079 后的增量复验

对照 14f8c342 与 22ae1079，运行 `node docs/validation/fayo-recheck-1227/compare-freeze.cjs 旧根目录 候选根目录`，逐项结果见 compare-freeze.txt。本次增量未再改变两份清单。脚本使用项目原有的依赖扫描器及固定源文件清单。

- 诊断 456 → 457，新增两个依赖，移除一个依赖，六个内容变化。信号保持 25，改动位于 server.js 与 src/server/opportunity-radar.js。旧版 wb129-architecture-audit.test.mjs 第 294–327 行锁定旧文件数量、指纹和 server.js 原字节。旧版 total-taskbook-closure-runtime.cjs 第 601–619、692–693 行同时核对旧程序身份、恢复后的 edit 与 view 两个角色。回退会恢复旧公用通知和访客雷达接收写入。保留原门禁与拦截结果，没有更新冻结值。
- 复用独审 r5404/risk-clock.patch、r5404-followup/follow-clock.patch、raa52/proxy.patch。竞价、隔夜风险及后验观察核实源钟、日期、证券、公告撤销和已知时间。固定等权池内任一成员当期缺失时暂停该期代理收益，保留全部证券行及明确的未知状态。
- STR06、REVIEW10/11 逐笔复算金额、费用、已实现损益，保留逐日价格及公司行动已知时点，分别核对复盘窗口。受控修改已实现收益、费用合计、平仓净额、买入金额、目标收盘价并同时重算原价变化率、把行动未知改为无行动且同步改计数，修订前六组均误得首选，修订后六组首选均为空。
- FN093 在原 factorPanel、公开公式复算及金额声明读取中共用金额校验。受控金额 100000 + 行号仅供公式测试。WB122 首股前 21 行逐日有元金额声明，直接调用从空值变为 1.066808905622617e-7。仅改第 4 行单位为万元时撤回。原档没有足够成交额或公司行动依据，未声明新收益或策略准入。

在 V6_BO 下用 Node 22.23.4 运行以下文件。原始报价与危害反例在测试中分别构造，未请求外部行情、凭据或交易。

```bash
node --test tests/{fayo-wb129-label-clock.test.js,overnight-gap-risk-evaluation.test.js,nova-auction-review-summary.test.mjs,fayo-auction-metadata.test.js,overnight-gap-final-acceptance.test.js,fayo-c09-quote-integrity.test.js,auction-tencent-fallback.test.js}
node --test tests/{fayo-recheck-selection.test.js,wb129-research-evidence.test.mjs,wb129-factor-learning-verification.test.mjs}
```
