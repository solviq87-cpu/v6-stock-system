# 唯一所有者范围与逐号证据索引

[actions.csv](actions.csv) 直接附到原有 [scope.csv](../scope.csv) 同号。用 3e29ad44 和 522f98ce 两个固定候选分别从 1,229 原号与 FAYO.xlsx 工作簿的原权限、字段及业务路径重算，两个范围逐字节一致。此表用于新候选差异复核，既不增加未签号，也不把改造前的未改路径重新算作通过。

| 原号分组 | 数量 | 现行处理 |
| --- | ---: | --- |
| 已签 | 388 | 旧证据保留，不重开 |
| 170 技术待裁定中关联本次范围 | 47 | 附件 B 原证 24、继承 14、补证 8、处置 1 |
| 106 原条件项中关联本次范围 | 49 | 外部 23、依赖 17、自然盘中 5、真实缺口 4 |

B 后编号和行号指 fayo-wb129-technical-174-batch-submission-20261226.md 对应原号。A 行号指 fayo-wb129-remaining-106-corrected-20261226.json 内该号的 appendixALine 原定位。批次字段沿用 open.csv，撤销条款不等于在台账撤销编号。

- FN060、FD050、FD084 均为原签历史。撤销旧观看专用设置的正向要求。FN062、RT094、C07、C25、UI12 撤销公共通知路由与旧双通道切换，只保留本人私密单路和 feishuPrivateOwnerBinding。SITE03、R21 取消公共收件条件。SITE02 与 SYS25 的现场或受限条件改核本人有效及失效会话。
- 25 张卡和 22 个池原第二身份的正向要求移除。保留本人双端读取、时效、批次关联、拒绝和恢复。145 项字段可见性、25 项查看或分角色接口与 14 项原查看功能仍按原业务边界核对。SYS37 的只读查询不得触发扫描或通知。取消的是对外身份。
- [原候选临时所有者](../raw/3e29ad44/owner.json)的双端独立会话、原找回界面、退出与迟到状态清理可复用。旧设置仍可见。未触发找回、验证码或任何通知。[远端元数据](remote.json)是 12/27 04:23 至 04:27 UTC 的快照。随后 522f98ce 更新持仓、异动、雷达及命中率显示，proof/risk-radar/README.md 仍明确身份和通知由专项独占。未见单人改造已交付的凭据。

## 旧豁免适用范围

[waivers.csv](waivers.csv)列原号明示记录与两项边界对照。development、external-review 分别指 fayo-1149-development.json、fayo-1149-external-review.json。106 指上文修正单。三份同号文件记录一致，源于继承的同一决定，不能视作三次独立用户授权。

[prior-batches.csv](prior-batches.csv)只索引 fayo-1149-signoff-*.json 的 authorization 明记用户实机豁免或仅欠实机可过的原批。共 48 个文件、139 个去重原号，全部早已签收。这里列出 45–71、87 和 90–109 批，不把缺档的 88、89 当成证据。签收范围不得从这些文件扩展。fayo-1149-handoff-latest.md 第 924、984 行把现场私有 HTTPS、原身份、真实验证码和飞书与手机硬件豁免分开。

FN093 的 development 与附件 B 第 049 项仍列真机；未检出可套用的本号豁免。open.csv 已有原 HTTP、worker、批次和 DOM 联核记录，附件 B 的 755 行说明公开 5 因子的另一项证据只部分对应。原接口技术结果与物理设备结果分开。C26 原说明的免实机与导入预览有关，不由此放宽其余联动。ACT14 有本号豁免，另见 [同号原件](act14.json)。REPORT08、SITE01、SYS47 均有本号豁免及其他适用条件。

本目录运行 `python -B scope-check.py <固定候选根目录>` 可重建索引并逐字节核对，需 openpyxl。本地复验不调用外部服务。GitHub 回执来源由 [receipts.json](receipts.json) 的原评论号独立定位。
