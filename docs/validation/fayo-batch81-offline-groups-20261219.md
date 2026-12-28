# batch81 离线项攒批 15 组（2026-12-19）

按攒批口径：15 组真实可独立离线缺陷本地逐组原反例复现+
修复+永久回归，统一测试、单次审查、单次推送草稿 PR #1149。
基线 batch80 提交 696f284，推送前核远端 head 一致无分歧。
控额度：本地实施，API gpt-5.6-sol 整批小审查（首调用
675 tokens 返回空、复核 441 tokens，合计 1116；指出 URL
控制字符绕过已补，振幅上限与代码库既有 metric 0–100 一致、
date 为数据所属日、pct 容忍 1 个百分点）。未合并、未部署、
不签收、零新增费用。12 组 research 指标冻结未扩充。

## 修复（任务编号/业务功能）
- G01 字段价类：open/close/high/low/prevClose/limitUp/
  limitDown 非正此前 ok（仅 price 判），现 invalid。
- G02 字段值域：amplitude=999、volumeRatio 负、weekday=8
  此前 ok，现 invalid。
- G03 字段日期：date/tradeDate=2099-01-01 此前 ok，现 invalid。
- G04 字段链接：url=javascript:/data:/控制字符绕过此前 ok，
  现 invalid（http/https/相对路径不误杀）。
- G05 敏感键：medical/diagnosis/healthRecord/bloodType/
  病历/指纹/助记词/血型此前漏检，现脱敏。
- G06 状态分类：rows/items 非数组此前 ok，现 error。
- G07 状态分类：asOf/tradeDate 在未来此前 ok，现 error。
- G08 状态分类：shown>count 此前 ok，现 partial。
- G09 股票池：回包 generatedAt 未来/垃圾或 tradeDate 未来
  此前 ready，现 error 不计 0。
- G10 形态证据：回包 generatedAt 未来此前 ok 计命中，现 error。
- G11 行提取：generatedAt/updatedAt 未来/垃圾此前透传行，现空。
- G12 个股视图：pct 与现价/前收差 >1 个百分点、现价越出
  [low,high] 此前 ok，现 invalid。
- G13 搜索会话：非模拟行垃圾代码此前建 code=null 上下文，
  现返回 null（模拟行既有契约保留）。
- G14 列表视图：页码越界此前空页且 page>pages，现钳末页。
- G15 推送日志：generatedAt 未来/垃圾此前 ready，现 error。

## 分开统计
- 专项测试 1215/1215（1200+15，fail/cancelled 0）。
- 1229 分布 full37/partial715/missing477 不变；真实签收
  453/1229 新增 0；干净轮次仍 0。
- API sol 1116 tokens（675 空返回+441 复核）。

## 剩余缺陷
正式入口集成、真实回包逐卡、契约词表、RT095、真机、盘中、
飞书实发、写实调、全量回归与正式签收归主工程/外部，未冒充。
零量日价格异动、日线周末日期口径仍待主工程确认，本批未动。
