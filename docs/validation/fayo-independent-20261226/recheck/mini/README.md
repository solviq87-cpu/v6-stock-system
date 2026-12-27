# C38 单股时钟复现

固定 `522f98cebfd7adff52c422fb73255dfe01823e55`，对照 `market/head522f/C38-clock.diff`。独立执行扫描时钟、日线收件投影与卡片读取函数，缓存和回源替身只留必要的 000795 区间端点、时点和显示字段。两个中间日期只表示原扫描器需要的四行跨度。完整历史、前复权认证、外部网络和通知不在此例内。原受控样本范围、来源摘要与限制见 `market/head522f/move.json`。

```sh
unshare -Urn node C38-case.mjs "$HEAD522F"
unshare -Urn node C38-case.mjs "$HEAD522F" "$TEMP_COPY/V6_BO/server.js"
```

第一条预期退出 1。扫描器报 1/1，完整条目被按时钟矛盾隐藏。第二条把临时副本中应用补丁后的 server.js 作为第二参数，预期退出 0，条目可见。两次均拒绝收件在复核后 1 毫秒的对照。两份 JSON 保留实际结果。无需原始行情文件。
