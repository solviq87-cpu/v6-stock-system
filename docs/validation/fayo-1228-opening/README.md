# 12 月 28 日开盘采集

12 月 27 日 18:11 北京时间实跑预检。600000 腾讯原时点为 25 日 16:14:55，新浪为 25 日 15:34:58，均为旧价 10.90。东财 HTTP 502。交易所名册在深交所 A 股列表日期检查返回 stale SZSE report，拒绝沿用旧名册。原隔离登录缺设备绑定，在 4c09f5e6 副本复现，改用既有一次性所有者与临时授权设备后，实跑 verify-1149-intraday.py 的 Chromium 登录与持仓页面通过。未进入交易时段，无现场签收。回退仅撤回本批代码，不删除盘中原档。

12 月 28 日 08:40 在干净 integration/fayo-wb129-phoenix-20261226、Linux、Node 22/24、Playwright 和 Chromium 就绪时，确认没有同类在途采集后执行一次。需允许本机回环与现有免费来源网络访问，目录须本人独占。仓库外私有目录保留限流状态、原包和失败。

    python3 V6_BO/scripts/capture-opening-1228.py /workspace/live-1228 --live

检查 2026-12-28/checks.jsonl 和标准错误。09:15 至 09:25 轮值沪深各一只样本，原分时适配器按需补缺，opening.jsonl 中 raw.body 为 Base64 原包。09:25 至 09:30 检查开盘字段，09:30 后用成交明细与分钟账配对，knownAt 保留后知时间。连续盘调用原 paired 双宽验收至 09:45，核查 am/partial.json、report.json、journal-index.json。原包不写生产，不伪造前日观察池，不将样本推及全市场。空结果、拒绝、过期与缺字段均不能用作通过证据。仅在授权范围内使用公开源，不实发、交易或对外转发。
