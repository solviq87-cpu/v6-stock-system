# 来源、兼容性与开源义务

本轮读取了 126 个 GitHub 候选的精确提交及一个实际文件，对文件字节验证 Git blob，并记录 SHA-256、路径、分支、归档状态和最近推送时点。112 个条目另有本轮读取的根目录许可文件。按同一提交从采样源码目录向上查找构建清单，实际读取并校验了 116 项，99 项可结构化提取声明的依赖条数。10 项没有在该路径找到清单。声明的依赖数与生产安装体积、运行时成本需分别核验。[逐项目构建清单和运行环境要求](upstream-build-manifests.jsonl)样本可能是 CLI、入口、辅助工具或部署脚本；单文件核对不能证明策略收益、国内可用性、许可证兼容或整个项目适合生产。GitHub 的许可证字段是识别线索，未查到根许可文件的项目不能据此取得复制权。[逐来源记录](upstream.jsonl)

| 采用项 | 版本与源码 | 接线、数据、依赖与测试 | 使用条件、性能与回退 |
|---|---|---|---|
| fflate | 0.8.3，dcb3714a6c25db3a2748641019c5277413d09714，MIT；npm 包 esm/browser.js，inflateSync、strFromU8 | V6_WEB 锁定开发依赖；build-fayo-static 在 esbuild 中一次提取解码函数。Node 内置 zlib 压缩。输入仅为已验证公开 CSS 和模型 JSON。运行时无网络依赖 | 源码先做凭据/资源校验，只还原数据，不执行压缩代码。作者声明嵌入单文件。源站保留原 CSS 与模块。回退构建器及对应 UI 源到已验证版本，再运行原容量门禁 |
| D3 binary treemap | d3-hierarchy 41f11f82647566c90150272210c50188dec4071b，src/treemap/binary.js，ISC | 继承 #695 的 treemap-binary.mjs。原 marketRectangles 同时支持字段名与权重函数，过滤缺失与零权重。随机布局测试核对面积 | 无新增运行服务；保留原署名，按原组件回滚 |
| TradingView Lightweight Charts | 5.0.9 独立 ESM；精确来源及第三方 fancy-canvas 声明见原图表来源表 | 正式个股图层按需载入，使用不复权、同一日期、同一证券的历史日线与归档事件。热图和条件列表仍用既有 DOM/SVG | 完整包与单文件均携带 Apache-2.0、NOTICE 和内嵌依赖声明。单文件受 2 MiB 限制。回退专业图层需同步恢复入口和缓存版本 |
| ruptures、tslearn | 原 PR 登记的离线变化点与有界形态距离算法 | 复用 opportunity-patterns，输入已知时点的完整日线；保留原 BSD 文本。本轮未加入 Python 常驻模型 | 未校准形态相似度不能作为概率或正式选股依据。隔离比较、回放和成本见图表专项 |
| Bark Server | a365aa9ddc9362495efffb3db4358b7c12beb963，route_push.go，MIT；参考 POST /push 协议 | 原生 Node fetch；仅固定目的地、通用提示和设备密钥，不复制服务端源码。原私有队列收敛重复尝试。模拟接收端覆盖业务码、响应上限、撤销与并发 | 单次超时 4 秒；网络故障可能带来不确定结果。无终端回执时保留未知。可从原设置撤销设备，回退前停写并保留最新私有档案 |

更早的来源文件、数据范围、因子公式和对照结果保留在原审计中。[图表与研究算法来源](../fayo-visual-research/sources.json) · [既有量化来源](../fayo-opensource-20261202/upstream.json) · [研究因子与字段](../fayo-opensource-20261202/factor-families.tsv)

额外检查了 APScheduler 的重试封装、Opossum 的缓存、prom-client 的指标基类、json-rules-engine 及 backtesting.py 等候选。APScheduler 的重试实现使用 tenacity；原服务已有工作器与重试，不增加 Python 调度器。prom-client 的指标接口可用于未来导出，现有维护页继续读取同一业务证据。backtesting.py 标为 AGPL-3.0，当前调查不授权直接复制。其余候选的全量依赖、最坏运行成本、数据许可与协议义务须在确定采用的文件上单独审查。

早期候选锁定的 fflate 0.8.2 被 npm 审计标记为中等风险，涉及 ZIP64 的 unzipSync。静态构建器只打包 inflateSync 和 strFromU8。本轮仍升级到包含修复的 0.8.3，并复测原离线发布路径。后端及静态工程两个锁文件复扫均为零条。审计范围和分支历史 Gitleaks 扫描记录见[安全及回归结果](regression.json)。[公告 GHSA-px8p-9vwx-vf98](https://github.com/advisories/GHSA-px8p-9vwx-vf98)

另核对 15 个明确版本，包括仓库可选 Python 包和本次三种研究模型的 CPU 依赖。旧 Streamlit Linux 托管条件 `streamlit==1.32.0` 有 6 条公告标识，包含重复来源和平台条件。原 Windows 约束已单独限制版本，旧 Linux/Python 3.9 的实际适用性和迁移仍须在该托管组合复核。GPU 通信依赖未安装。详见[逐版本来源与公告](python-packages.json)。
