# batch51 十线并行收口集成（2026-12-19 周六离线）

远端核对：PR #1149 head `2ab256f`（95 提交，草稿未合并未部署），
十线成果均已在同一分支（A量价/跳空、B1229分桶、C盘中源准备、
D卡证据、E22池、F六形态、G十四复算、H36口径、I雷达离线、
J双账峰值）。本批集成此前零调用者的四个模块到核心链。

## 集成内容
- patterns6：runCoreChain ok/stale 双路径从日线计算六形态结构指标；
  无主工程 spec 一律 value=null 判 unknown 不自创命中；与
  /api/v6/matches 命中原因按 id 合并补齐六形态不重复。
- radar-offline：分钟分时+日线离线自算研究事件进 pipeline
  radarOfflineNative 证据与时效分层（minute/daily），不进 15 秒
  雷达阶段冒充实时；无事件不冒充雷达正常。
- paper-equity：deriveCoreInputs 双账净值历史逐日对账派生
  peakEquity，透传候选页→runCoreChain→pipeline drawdown 判定；
  冲突/缺失不造峰值。ledgerSide 新增 equityHistory 透传。
- fourteen-recheck：deriveCoreInputs 复算门禁，结构身份缺陷
  （i重复/缺号/条数/代码/交易日/status/name）整组不接，
  viewOverclaims 留痕；完整十四复算 ok 接通。旧测试
  name 全缺期望已收紧为整组不接。
- pipeline 四类 native 证据校验（calculated/recheck+本股+目标日+
  形状自洽，异股/伪造隔离），模拟扫描覆盖四模块；data-tiers
  强制 patterns6/fourteenRecheck/paperEquity 日级。

## 验证
- 全量专项统一复跑：807/807（fail/cancelled 0）。
- 新增集成回归 4 条（门禁拦截、峰值冲突、形态补齐 unknown+
  雷达研究证据+分层、peakEquity 回撤 stop+stale 暴露）。
- 红方探针：异股 patterns6、peak<current、realtime 层级雷达
  native 均隔离为 null。API sol 骨架 501 + 红方 478 = 979 tokens。
- 红方意见处置：name 缺失收紧阻断；patterns unknown 经
  requirePatternHit 策略判 unknown 非 fail-open；峰值须双账
  对账+当前净值一致，pipeline 再核 peak>=current 且与
  peakEquity 入参一致。

## 分开统计
- 专项测试 807/807；实际功能仍 partial 联调预览口径；
  真实业务签收 453/1229 新增 0；1229 分布 full37/partial715/
  missing477 未变；干净轮次仍 0。
- 未验：正式入口真实回包逐卡、真机、自然盘中、飞书实发、
  写闭环实调、形态 spec 阈值（主工程策略层）、全量回归与签收。
- 可复用：四模块直接复用；core-chain/pipeline 集成段修改后复用。
