# 深层市场机制48项累计补丁整合证据


### 2026-12-01｜深层市场运行机制48项补充研究（原两批各24项）累计补丁入库

延续原 #652，不另建专项。父提交 218ff2e787204ae4648a8d0276623a086bfbedad。此前未入库的28个文件已逐个核对blob并纳入；14个源码、12个测试、2个历史说明。保留并行市场开盘情景、时钟及原测试，状态研究同时保留严格ISO时间和独立样本窗口隔离，拒绝复制训练期作为测试期，并显式返回零可比测试覆盖。原60项专项范围不变，48项是本次用户提出的补充验收清单，不重复累加。未合并dev、未部署、未修改实盘账户或审批。局部原生测试125/125（不含入口隔离用例），另入口隔离4/4；局部目录缺完整仓库依赖，直接全选曾因入口缺依赖失败1项，使用明确隔离适配后入口3/3，非完整原生。全仓CI需以本候选独立结果为准，真实市场、前向样本与生产联动仍须补证。详见 V6_BO/docs/validation/fayo-deep-audit-20261201/DEEP_MARKET_48_INTEGRATION.md。

## 目标文件与本地验证blob

- `V6_BO/docs/validation/fayo-deep-audit-20261201/DEEP_MARKET_BATCH1_CUMULATIVE.md` `b41ebb68ed7d2b1f16f41a0adc7c0443771155e3`
- `V6_BO/docs/validation/fayo-deep-audit-20261201/DEEP_MARKET_RESEARCH_DECISION_CLOCK.md` `581a33fd50acead77178b17ae0d4494315bfbae1`
- `V6_BO/src/core/adjacent-market-path-review.js` `ac92b9fe803e8058d434dce6d23d94e61c6c3cd6`
- `V6_BO/src/core/cross-market-lead-review.js` `3f1b6ed2136ca252c27aaab9404ca8d6f96d33c7`
- `V6_BO/src/core/daily-market-path-review.js` `549e4c1827f0a3278204ad5f3f7a2e84f3819650`
- `V6_BO/src/core/decision-research-pipeline.js` `ad81eae27de61ea74e49b8927727d2a944503920`
- `V6_BO/src/core/event-prewindow-research.js` `3206b652589debd52aa553bcc855b46aef00df9e`
- `V6_BO/src/core/live-market-research.js` `cafc9d2681d9479632e80ebfd9091988758258fe`
- `V6_BO/src/core/market-phenomenon-review.js` `5463090718b3f6d629a957b0d81df701714f7a6b`
- `V6_BO/src/core/microstructure-evidence-review.js` `b0f8f3af817fd33290151a57363e32f9849b43da`
- `V6_BO/src/core/recent-market-expansion.js` `fea019f6a7c1ef043992e56aaf45f7f0cb0174fb`
- `V6_BO/src/core/research-opportunity-review.js` `50cea2d29eeb882b67420f6fed0984c1e36c5ed0`
- `V6_BO/src/core/sector-breadth-market-bridge.js` `c2040303503e50c0146872b9f8ce9a120a4e0781`
- `V6_BO/src/core/turnover-crowding.js` `7521538f485ca4e326b75c79a52fcf4da19fc000`
- `V6_BO/src/strategy/daily-sector-strength.js` `22824e4112c2284c902907338019f25d5a572fa3`
- `V6_BO/tests/fayo-adjacent-path-and-sector-transition.test.js` `dba1731be969865b554035aad567d3fb9dc81b63`
- `V6_BO/tests/fayo-cross-market-integrity.test.js` `75249c379d0f709c14de245a507cb63efcaf90dc`
- `V6_BO/tests/fayo-daily-market-mechanisms.test.js` `735c7729850c508e55306d9676e90d2f29a4f7df`
- `V6_BO/tests/fayo-market-expansion-decision-clock.test.js` `26d0f83693352093fc58f0c25db7e439cb6e59fd`
- `V6_BO/tests/fayo-market-expansion-entry-clock.test.js` `a524c3a394d1edc12cb33f4339155c3bf2856b9e`
- `V6_BO/tests/fayo-market-phenomena-review.test.js` `4a3dfe3fe7da8a92a322c65b140655d03eaa7bbb`
- `V6_BO/tests/fayo-microstructure-integrity.test.js` `b7f6df10377c4a1e5bf492bb5563174da13a42e1`
- `V6_BO/tests/fayo-opportunity-density-and-path.test.js` `62e42fae19a895bec93120348b0a303b3fb2f34a`
- `V6_BO/tests/fayo-prewindow-evidence-integrity.test.js` `713bc1aad6a900ed3099032e907d2c7710d6b4b2`
- `V6_BO/tests/fayo-sector-provenance-conflict.test.js` `0341e2df17e4d74edfaca98bac0c930ccbc1b2d9`
- `V6_BO/tests/fayo-turnover-decision-clock.test.js` `63a8fbb2183daa531145402dab6e10da9e3e7f77`
- `V6_BO/src/core/research-state-review.js` `bc386832cf969c76a39dab0c9e364dc8cce83a76`
- `V6_BO/tests/fayo-state-phase-integrity.test.js` `bf97e78e94a3c595bb712c3f96c54b74aaf1d27a`

## 验收边界
- 不将测试通过等同金融价值、独立研究或完整48项验收。
- 本地原生测试为精确源文件子集；隔离入口只测试实际函数及必要外围替身。完整全仓、真实行情、原档兼容、实际策略消费、真实推送、长时运行和前向独立效果尚待证据。原 FINAL_HANDOFF 其他阻塞保留，仅更新累计补丁待件已入库的状态。
