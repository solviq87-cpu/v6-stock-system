# MD02 普通 A 股与存托凭证识别

基线 `19739e0ab5c7fef6c40ec41002877c2fe1c30e89`。本例补充 [MD02](../post1973/changes.csv) 的品种证据，判定继续保留，不增加原号或正式签收。全程断网，只在内存运行读取函数和假设数量，不建账户、写原账、发送消息或下单。

**原件与问题**。12 月 2 日 `docs/validation/fayo-product-closure-20261202/roster-comparison.json` 的 excluded 中有 689009 科创板存托凭证。`V6_BO/scripts/exchange-roster.py:108–109` 也单列该品种。12 月 12 日存档的上交所名称原件含 689009，候选 `V6_BO/src/core/official-security-observations.js:39–44` 按代码归为 DR，`public/nova/muse-tencent-roster.mjs` 标为 cdr-689。名称搜索表单独不作挂牌或交收证明。

原 `V6_BO/src/core/confirmed-position-projection.js:25–41` 把 689 归为普通 A 股并沿用 T+1。原名称样本的 2317 个普通 A 股、41 个 B 股和 14 个优先股没有这种跨类情况，唯一 DR 被标为 A 股。`manual-decision-loop.js:152`、`confirmed-position-projection.js:150,169` 使用这一分类。按原研究日历模拟 12 月 17 日买入 200 份，次日 10:30 读数在缺少申报类型、带原 A 股类型两种情况下都显示 200 可卖，显式声明存托凭证则为未知。价款、数量和申报类型仅是受控输入。

**修订建议**。该例只证明身份分类不一致，不推断存托凭证真实交收规则。[最小补丁](689009.diff) 将科创 689 家族的持仓品种标为存托凭证，原未覆盖的可卖规则保留未知。接入经核对的专用交收规则后，应按真实品种及日期计算。行情仍保留股数，普通科创 688001 的原规则不变。所有对照均禁止交易和账户写入。原刻录回执没有被重写。

[复核结果](result.json)记录两项新增对照，原版一项失败。仅应用本建议后 10/10，先应用两份 302132 修订建议再加本建议仍为同组 10/10，不累计。具体顺序见 [检查脚本](check.py)。以下命令在 Linux 关闭外部网络的临时副本执行，使用 Python 3、Node 22.23.4 及 GNU patch。

```sh
unshare -Urn python3 -B check.py "$HEAD1973" ../market
```
