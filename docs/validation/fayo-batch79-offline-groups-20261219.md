# batch79 离线项攒批 15 组（2026-12-19）

按攒批口径：15 组真实可独立离线缺陷本地逐组原反例复现+
修复+永久回归，统一测试、单次审查、单次推送草稿 PR #1149。
基线 batch78 提交 496f649，推送前核远端 head 一致无分歧。
控额度：本地实施，API gpt-5.6-sol 整批单次小审查 564 tokens
（空返回照计，未重试）。未合并、未部署、不签收、零新增费用。
12 组 research 指标冻结未扩充。

## 修复（任务编号/业务功能）
- G01 字段值域：无注册表类型的 price 负/零、volume 负、
  pct=999、date=2026-02-30 此前 ok，现 invalid。
- G02 终态：null/标量/数组载荷、generatedAt 未来/垃圾此前
  state=ok success=true，现 missing/invalid 不报成功；
  validateFieldSet 的 null 载荷/规格同口径。
- G03 信封：generatedAt/updatedAt 等生成时点在未来此前 ok，
  现 invalid（业务日期不查，不误杀交易日）。
- G04 个股视图：pct=999 此前 ok，现 invalid（±35% 合理域）。
- G05 大盘总览：指数明确为空仅剩 mood 此前整板 ok，现 partial。
- G06 K线聚合：未来日期行、零量有额此前原样聚合，现跳过
  并计 skipped（日期兼容 YYYYMMDD）。
- G07 日线成交额：amount 负、零量有额、均价在股/手双单位下
  均出当日高低外此前在收益/技术/波动/量能/成本/位置/跳空/
  实体/形态/Radar 日线十处计算器报 ok，现整组 invalid。
- G08 敏感键：salary/income/accountBalance/netWorth/
  creditLimit/macAddr/工资/账户余额/净资产/信用卡/公积金等
  此前漏检，现脱敏（rzBalance 两融业务字段不误杀）。
- G09 十四复算：结构 invalid（i/name 重复）此前 judged/hit
  仍计 14 与状态自相矛盾，现清零、unknown=14。
- G10 形态证据板：未来日期/非六位代码行此前 ok 计命中，现过滤。
- G11 股票池板：坏代码/未来日期/同股重复行此前 ready 且
  count 虚增，现中央过滤。
- G12 复盘/板块板：坏代码/未来日期行此前整板 ok 透传，
  现过滤并降 partial/error（BK 板块代码保留）。
- G13 注册表：重复 card/field id 此前 stats/search 双计，
  现首行去重；null 入参不抛错。
- G14 null 入参：poolBoard/listView/planWrite/coreChainSummary/
  字段语义等此前抛错，现如实拒绝/缺失。
- G15 分页：size 负数此前钳成 1 页数虚增，现回落默认 20。

## 分开统计
- 专项测试 1185/1185（1170+15，fail/cancelled 0）。
- 1229 分布 full37/partial715/missing477 不变；真实签收
  453/1229 新增 0；干净轮次仍 0。
- API sol 564 tokens（单次，空返回照计）。

## 剩余缺陷
正式入口集成、真实回包逐卡、契约词表、RT095、真机、盘中、
飞书实发、写实调、全量回归与正式签收归主工程/外部，未冒充。
零量日价格异动、日线周末日期口径仍待主工程确认，本批未动。
