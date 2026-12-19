# batch82 离线项攒批 15 组（2026-12-19）

按攒批口径：15 组真实可独立离线缺陷本地逐组原反例复现+
修复+永久回归，统一测试、单次审查、单次推送草稿 PR #1149。
基线 batch81 提交 ec5e3dd，推送前核远端 head 一致无分歧。
控额度：本地实施，API gpt-5.6-sol 整批单次小审查 732 tokens
（空返回照计，未重试）。未合并、未部署、不签收、零新增费用。
12 组 research 指标冻结未扩充。

## 修复（任务编号/业务功能）
- G01 字段率类：winRate/hitRate/rsi=150/-1 此前 ok，现 invalid
  （winRate 0.8 与 62.5 两种既有写法均在 0–100 内不误杀）。
- G02 字段分页/年季：page=0/-1/小数、pageSize=0、total=-1、
  year=2999、quarter=5 此前 ok，现 invalid。
- G03 字段链接：协议相对 //host、无主机 http://、含空格主机
  此前 ok，现 invalid（相对路径不误杀）。
- G04 敏感键：alipay/advertisingId/idfa/gaid/udid/motherName/
  religion/ethnicity/dna/医保/门牌此前漏检，现脱敏。
- G05 状态分类：shown 负/小数、tradeDate 垃圾、date 在未来
  此前 ok，现 error。
- G06 股票池：行 pct/volume/amount 为字符串此前 ready 透传，
  现中央过滤，全坏 error 不计 0。
- G07 形态证据：回包 tradeDate 在未来此前 ok 计命中，现 error。
- G08 行提取：tradeDate/date 在未来、asOf 未来/垃圾此前透传
  行，现空。
- G09 个股视图：开/收越出 [low,high]、涨停价低于现价、跌停
  价高于现价此前 ok，现 invalid。
- G10 个股视图：零量有额、额/量均价在股/手双单位下均出高低
  外此前 ok，现 invalid（2% 容忍，手单位不误杀）。
- G11 个股/搜索：name 为对象此前显 [object Object] 且 ok，
  现 invalid/搜索名 null。
- G12 推送日志：count/shown/sentToday 负/小数、行 ts 在未来、
  行代码非六位此前 ready，现 error。
- G13 验收报告：同 id 重复此前双计 total/done，现首行去重。
- G14 行搜索：嵌套敏感值此前可被搜索命中（存在性泄漏），
  现搜索文本先脱敏再匹配。
- G15 字段格式化：-0/-0.001 此前显 -0.00，现归一 0.00。

## 分开统计
- 本批专项 15/15；基线口径专项 1230/1230（1215+15）。
- 本地全量（含并行线未推文件）1286 项 pass 1285、fail 1、
  cancelled 0；唯一失败为并行线 6 个未推新模块未接判定真源
  （架构扫描），不在本批推送路径内，归各线/统一集成处理，
  本批未降门禁、未改其文件冒充通过（仅本地给
  muse-batch82-market-timeliness 补模拟判定真源，未推送）。
- 1229 分布 full37/partial715/missing477 不变；真实签收
  453/1229 新增 0；干净轮次仍 0。
- API sol 732 tokens（单次，空返回照计）。

## 剩余缺陷
正式入口集成、真实回包逐卡、契约词表、RT095、真机、盘中、
飞书实发、写实调、全量回归与正式签收归主工程/外部，未冒充。
零量日价格异动、日线周末日期口径仍待主工程确认，本批未动。
