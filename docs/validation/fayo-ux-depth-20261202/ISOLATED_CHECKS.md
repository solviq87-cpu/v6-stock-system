# 隔离验收回执
直接读取本分支浏览器源码，在独立 JS 环境中剥离静态 import/export 后解析。导航测试与合成证据回放使用原前端函数、模拟DOM、AbortController、URLSearchParams及只读合成响应。首次及第二次回放夹具因宿主缺失浏览器全局对象而失败，补夹具重试；以下为实际第三次结果。不是 Node 原生模块图测试、真实Chromium、实际服务器或全量回归。
```json
[
  {
    "check": "syntax ui.js",
    "pass": true
  },
  {
    "check": "syntax product-workspaces.mjs",
    "pass": true
  },
  {
    "check": "syntax evidence-workbench.mjs",
    "pass": true
  },
  {
    "check": "syntax decision-view.mjs",
    "pass": true
  },
  {
    "check": "syntax research.js",
    "pass": true
  },
  {
    "check": "syntax evolution-view.js",
    "pass": true
  },
  {
    "check": "syntax advanced-risk-view.js",
    "pass": true
  },
  {
    "check": "17 original routes, role, strategy alias, null subroute",
    "pass": true
  },
  {
    "check": "isolated DOM replay 1 markers",
    "pass": true
  },
  {
    "check": "isolated DOM replay 201 markers",
    "pass": true
  }
]
```
