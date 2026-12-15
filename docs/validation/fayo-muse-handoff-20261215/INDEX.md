# FAYO当前开发交付入口：MUSE立即接续

用户最新指令：先完成前后台代码集成与工程验收，生产维护及现场验收后置。原“未签交/不得启动MUSE”仅为历史阶段记录，不再阻塞代码集成。当前不部署、不安装网关、不停写/重启、不现场签名、不申请生产授权，不安排WorkBuddy重复核查。

- [MUSE正式接管指令及工程验收要求](MUSE_TAKEOVER.md)
- [当前API规格及本轮合同补充](API_CURRENT.md)、[原机器接口索引](API.json)
- [268条字段记录](integration/fields.csv)、[40卡原验收表](integration/cards.csv)
- [三处UI误报、字体门禁和角色/参数回执](integration/README.md)
- [最终发布前生产待解决清单](PRODUCTION_PENDING.md)
- [交付版本、源码与原件摘要](CURRENT_DELIVERY.md)

网关兼容修复、行情归档压力/9字段及BACKUP_SOURCE_CHANGED由GPT保留责任，均未现场验收；不阻塞MUSE代码接线。#1125设计保留，当前不合UI、不切入口。51条原未验条件及其范围更正保持。以下原资料和原SHA256SUMS均保留，不能把历史版本、历史失败或旧顺序冒作当前放行。

---

# FAYO历史交付资料入口（保留原文）

本目录原样归档 2026-12-15 已交付的资料。数据截点为 dev 3dea8e24a226b399869d637d1e4354f1d66476e8。没有重新执行全仓审计或研究。首发仍未通过，后台责任继续保留。MUSE 接管指令尚未签发，#1125 保持原样。

- [后台验收结果及资料说明](README.md)
- [23 页验收工作簿](FAYO.xlsx)
- [准确 SHA 和合并门禁](git/merges.md)
- [两阶段清单](acceptance/stages.md)
- [首发必要条件](acceptance/phase1.md)
- [完整 API 规格](API.md)
- [机器接口清单](API.json)
- [268 条字段记录](integration/fields.csv)
- [40 张功能卡验收表](integration/cards.csv)
- [三处 UI 误报、外部字体失败和集成要求](integration/README.md)
- [生产核验和恢复限制](ops/prod.md)

SHA256SUMS 仅覆盖原交付快照，可在本目录执行 sha256sum -c SHA256SUMS。INDEX.md 是本次新增入口。原回执、失败、原编号和文件正文保留。

[全部原资料 ZIP](downloads/FAYO.zip)。Word 版本见 downloads 目录，正文与上述同名 Markdown 对应。

[首发接口范围更正](SCOPE_CLARIFICATION.md)核对原验收依据。通用实验强停、全通道总开关、量比或证据分独立订阅不属于首发必做后台任务。页面误报仍须修复，详见更正页。原快照正文和摘要保留。

现行分期为 18 条跨期、33 条纯二期，原51句均未签。09.r、15.b 的 DTL 研究整句保持未验，首发核现行功能控制。原分期快照与工作簿的旧分类由范围更正页接续。

本轮后台修复已由 [PR #1129](https://github.com/solviq87-cpu/v6-stock-system/pull/1129) 合入 dev 15ac401934d994393c989dbd736792fd710d8165，18项门禁及16494条主测试通过。原交付快照的3dea8e24保留用于溯源。本轮持仓开关与归档诊断的行为补充见范围更正页。首发现场验收仍未签。
