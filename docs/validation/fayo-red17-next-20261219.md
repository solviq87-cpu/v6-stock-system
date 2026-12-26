# 17号红队下一波增量审查（2026-12-19 晚）

> 范围：01–16 上一波新增/改动模块，只审新增，独立内存探针
> （/tmp，不入仓）+ grep 消费方 + 架构门禁复跑。不改共享代码、
> 未推送/合并/部署。裁决：**不通过**。转完整 0/326，剩余 326，
> 签收 453/1229 新增 0，干净轮次 0。

## 高

### N1. 旧 R1/R2 未关：hub-shape 仍可刷绿且架构门禁现红
复跑原反例：`{id,state:'ok',wired:true,countsAsReal:true}` 与
`simulated:true` 均 `ok/green:true`；`summarizeHubShapes` 伪造行、
`expectedIds` 传字符串均 `allGreen:true`。架构门禁复跑 1 fail：
`muse-hub-shape.mjs 死 import 真源函数 isTruthyFlag（零引用）`
——疑似整改中途落盘，未接真源判定。攒批前必须真修 R1/R2 并
门禁全绿，不得删测试/加豁免。

### N2. 新增模块生产零消费（独立模块冒充业务完成风险）
grep 证实 `muse-distill13/14/15`、`muse-storage-snapshot`(16)、
`muse-distill-core`、`ScanExecutor`(03)、`createPersistentLedger26`(08)
除自身与测试外无 hub/正式入口/核心链调用方。专项通过只证明
隔离逻辑，不得计业务完成；中央接线后须走正式链复跑反例。

### N3. 03 ScanExecutor：重复行覆盖价、陈旧报价计完整
同批重复 `600000`（价 10 与 99）后行覆盖，`price:99,
staleRepeat:true` 仍 `scanned:2/complete:true`；`quoteAt` 早
约 2.7 小时仍 `scanned:1/complete:true`。全市场轮次完整性
不查重复冲突与报价年龄，下一交易日两轮验收会被假完整污染。
整改：重复冲突行隔离/降级、完整须含时效口径并逐码登记年龄。
守住：额外代码 999999 被丢弃、负价不计实收。

## 中

### N4. 15 回测风控三反例
卖出 `qty:0.5` 碎股 `allowed`（整手只查买入）；`nextBarFill`
bars 未排序时取首个满足者而非最早次根（填 300/30 而非
200/20）；`slippageBps:20000` 卖出成交价为 **-20**。
整改：qty 须正整数、按 startAt 取最早合格根、滑点封顶
且成交价须为正。买入现金恰等货款不含费用即放行，登记。

### N5. 13 applyRedFlagCap 畸形配置抛错
`redFlagCap` 传数字时读 `.severities.includes` 抛 TypeError，
非 fail-closed 返回。漏斗 null 入参已如实 `ok:false/signal:false`
（守住），curveScore(NaN)=null（守住）。

### N6. distill-core cascadeScreen 缺字段即淘汰
行缺字段、stage test 返回 false 时直接 eliminated，与凭据
「缺失=未判定保留」口径不一致（除非 stage 契约另有三态约定，
须在接线前写明并加回归）。

## 守住（原/新反例复跑确认）
- 01 decisionGate：无价/字符串价/未来时点/simulated/无代码
  全部 undetermined、canSignal=false。
- 04 十四垃圾时点不判 hit；10 假比率 99/5 标口径异常未判定；
  14 未知指标 readiness=undetermined；16 伪造快照 invalid；
  11 无 targetDay 不产单。

## 未验
真实后端回包、自然盘中、真机、飞书实发、真实写闭环；
07 品牌化/09 UI/12 复盘溯源本波未构造新反例，不等于通过。
