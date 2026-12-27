# #1151 在 19739e0a 的持仓、会话及触发复核

核对 19739e0ab5c7fef6c40ec41002877c2fe1c30e89 与父提交 649386b78cd12f41f0698da6368d01a2973d6f23。所有原始裁定留档。此处只更新受影响路径，未增加签收。

- C08、C09 受影响的持仓读数。fresh.json 的 11 个时钟和估值情形、4 个对照与 head-6493/fresh-after.json 吻合。row-stop.json 取 1440、390 两宽，逐阶段复现 head-522f/stop-after.json。异股时钟异常不再覆盖首只有效风险读数。只核这一部分。
- SYS41 继续保留。weight.json 取原 603228 公告与正持仓，离线统一派发 17 例与 continuity/weight-before.json 一致。异股、清仓、非列表、字符串等 7 例仍误收，建议差异见 continuity/weight.patch。实际权重仍无批准凭据，未将该离线助手视为正式披露。
- STATE07 维持建议通过。owner-bound.json 与 owner-v6.json 为原头两次隔离运行。已绑定桌面在真实菜单确认撤销临时第二端，待该端刷新退登后才放行先前的持仓 HTTP 200，私有节点和本地会话在退登及重开均为空，桌面保留双盘。未主张撤销瞬时推送。第一次 390 宽有 2 个异步异常，最后一处为 tianshu.html 第 10161 行风险框节点已被卸载。增加仅记录错误位置的监听器后原头未再出现，隔离采用 continuity/late-risk.patch 后也未出现，不能据此声称主候选已修。两轮及差异均不涉及实机、外部身份或实际通知。正式单人专项另核。
- EV05、FLOW09 和 FLOW10 对应的触发或复盘链仍有缺口。impact.json 重放两笔原价时点、量额、完整识别号、开盘读数和同号追踪。新 auction-display.js 读数保持一致。8723 份原档搜索未得配对原身。35 版共 175 窗，54 到期、43 未到、78 仅事后可定日期，冻结时可确认的自动回读仍为 0。三项缺口与 trigger/replay.json 相同。没有再次访问行情源。

在独立证据的 business 目录运行 `python -B head-1973/check.py <候选根>`，只校验文件哈希、父子改动和原始收据。另可按既有 head-522f、continuity 说明，以固定 SHA、Node 22.23.4 及离线临时副本运行 fresh.cjs、row-stop.cjs、weight.cjs、owner-bound.cjs。detail.py 调用原有 owner-bound.cjs，只追加异步行号记录。impact.py 接受候选根、trigger 既有私有二次复核目录和深交所原工作簿路径，沿用原脚本及相同本地只读数据。供应商逐行原件、私人通道或会话内容未归档。
