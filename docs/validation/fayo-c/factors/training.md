# STR08、48.c、48.e · 因子训练与净化的时间边界

基线 `c798e631498099f33a2faf57b07aea29a4b24df7`。共享文件 `V6_BO/src/core/wb129-research-evidence.cjs` 未改，独立补丁 [training.patch](../../../../scripts/fayo-c/factors/training.patch) 限离线研究。主工程可用 `git apply --check scripts/fayo-c/factors/training.patch` 核对，已应用的副本用同路径 `git apply -R --check` 核对。撤销仅需反向应用该补丁，正式权重及生产状态无变化。

在 WB122 原档上改变训练切分点复现两处越界。训练 1 日、目标跨度 5 日时，负索引使 4 个价格量因子各取到 364 天数据。训练 35 日、T+5 时，剔除 20 日预热和 5 个跨界标签后，仅余 10 天。旧净化计算把 15 天都计入可靠性判定，改变跨界标签可使判定反转。现仅计训练实际采用的成熟日，恰达 15 天仍保留。错折、错期限进入净化时拒绝，拟合与滚动均复核标签目标、当日收件及数值。

在仓库根运行 `bash scripts/fayo-c/factors/verify.sh`，脚本仅对隔离副本应用补丁。原始 5 个反例见 [before.tap.gz](before.tap.gz)，命令为 `node --test --test-reporter=tap scripts/fayo-c/factors/boundaries.cjs`。首次修复 [49/50](intermediate.tap.gz)，迟到标签在后续滚动折重新进入，已按 WB122 原收件截止修正。[补丁回归](after.tap) 含原净化、代理分母、资金账本与 WB129 专项，验收仅及离线软件边界。原样本使用的收件时钟由历史回放设定，不能作为实时首知、因子有效或无效、准入或批准的证据。
