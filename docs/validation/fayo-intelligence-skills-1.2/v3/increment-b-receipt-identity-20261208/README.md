# 原B02—B05：旧回执准确身份与现有消费者读回

基线为已合并原837：`67939da5313f03c91a70044294d6a92fc459a33a`。本次只复核现存13条真实请求元数据和原消费者；不重新请求、不添加供应商、不把HTTP200作为授权。原41正式计数增量0。

## 实际补齐

- 全部13条回执的响应SHA256、HTTP状态及取得时间与原68接口登记逐一相同。12条HTTP200和1条503完整保留。
- 发现并明确daily的路由身份差异：旧静态SHORTCUTS声明是`v3/open/kline/d/{code}`；原注册器跳过daily，实际单证券方法及旧请求为`v3/market/kline/day/{use_ts_code}`。旧回执不能借给未调用的全证券分支或旧快捷声明。
- stock_basic旧请求仅SS/L范围；原实现将上市/退市日期留空，P分支不请求而直接返回空表，不能用于认证PIT历史状态。
- 原data-source-lineage实际读回仍拒绝zzshare的严格证据身份（UNRESOLVED_UPSTREAM）。原两个腾讯包装路由仍属于同一tencent组，且verifiedIndependent/canTrade均为false。
- 路由122条、实际认证上游0及授权实时源0均只属于目录审查口径，不宣称线上全部源不可用。

## 回读命令

```sh
node - <<'JS'
const l=require('./V6_BO/src/core/data-source-lineage');
console.log(JSON.stringify({summary:l.sourceSummary(),candidate:l.sourceLineage('zzshare'),strict:l.resolveEvidenceUpstream('zzshare'),wrappers:['akshare-tencent-daily','easyquotation-tencent'].map(id=>l.resolveEvidenceUpstream(id))},null,2));
JS
```

这条命令只执行现有纯目录消费者，没有HTTP调用或生产写入。固定上游源码作为静态资料读取，未安装或执行SDK。每个原回执的具体请求范围、历史处置及尚缺比较条件在JSON中。没有新增真实原始响应体；原摘要中37证券的数字仍明确归属旧checkpoint，未声称本轮重新计算。

## 原项剩余

B02仍需免费合规且有独有价值的候选及其最小真实同口径比较；B03仍缺真实字段/单位/证券/日期对照；B04仍缺真正的历史PIT档案；B05仍依赖获准适配器与正式消费者真实回执。无法从静态代码、HTTP200或本地合成输入解除这些条件。
