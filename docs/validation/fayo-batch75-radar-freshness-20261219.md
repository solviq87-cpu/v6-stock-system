# batch75 雷达离线时点诚实化（2026-12-19）

控额度：本地实施 + API sol 单次小审查 303 tokens（空返回照计），
单次攒批推送草稿 PR #1149。未合并、未部署、不签收。

## 修复（编号/业务：雷达21后续离线时点，batch69 登记未修项）
- `muse-radar-offline.mjs`：`now` 存在时未来日线（末根日期晚于
  上海当日）整组 invalid，不再依赖 expectedDate 才拦截。
- 当日日线 15:00 前未收盘为未完成 bar：不产时点在未来的日级
  事件；仅日线输入整体 stale，有分钟输入保留分钟事件；
  `timeliness.dailyComplete` 如实标注。核心链 batch51 夹具
  （当日 10:00 日线）断言按新契约更新：radarOffline stale、
  pipeline native 隔离，未降标准。
- 分钟末点年龄 `timeliness.minuteAgeMs` 如实；超 10 分钟
  （全市场基础扫描周期）整体 stale，研究事件保留不冒充当前证据。

## 分开统计
- 专项测试 1139/1139（1136+3，fail/cancelled 0）。
- 1229 分布 full37/partial715/missing477 不变；真实签收
  453/1229 新增 0；干净轮次仍 0。
- API sol 303 tokens。

## 剩余
hub 接正式入口、真实回包逐卡、契约词表、RT095、真机、盘中、
飞书实发、写实调、全量回归与正式签收归主工程/外部。
