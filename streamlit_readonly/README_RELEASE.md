# 天枢智策 V6 | A股只读网页预览（非完整 V6）

**这是从同一 GitHub 仓库 `solviq87-cpu/v6-stock-system` 的 `streamlit_readonly/` 导出的纯网页启动分支。**
它不包含、也不连接 FAYO 正式后台、交易、券商、账户、订单或 V6 主策略，不代表完整 V6 已上线。

- 本分支：`streamlit-release`，根目录 `app.py` + `requirements.txt`；Streamlit Cloud 默认 8501，OpenXLab 启动时指定 7860
- 网页：AKShare 公开行情、条件筛选、个股日线和教学型均线回测
- 安全：必须在部署平台的**私有环境变量**设置 `DASHBOARD_PASSWORD` 才会允许查看面板；不要把密码提交到 Git
- 限制：数据可能延迟或暂不可用；不伪造旧价、未知报价或上涨概率；没有交易能力
- 资源：主线原B40安全候选要求 Streamlit 1.54.0 与 Python >=3.10。若平台只有 Python 3.9，保持可选预览待启用，不采购资源或回退旧漏洞版本。此文档位于主线导出源码，不能证明独立发布分支已更新或部署。
- OpenXLab 建议：组件 Streamlit、仓库 `solviq87-cpu/v6-stock-system`、分支 `streamlit-release`、入口 `app.py`、启动命令追加 `--server.port 7860`；上海节点仅在平台实际提供时选择
- Zeabur 备用：可直接绑定 `streamlit-release` 分支；自动 GitHub push 部署以平台账户资源和当前状态为准
- **OpenXLab GitHub push 后自动重建尚未获得官方保证**。若平台要求「同步代码」，需要使用该操作，不得当作已开启自动更新
- 这不是个人账户安全数据库，不能放入私有持仓、密钥和令牌；仅公开行情预览
- 免费资源的可用性、实际公网连通和 AKShare 现场返回，均需部署后核实

预览源码位于 `dev` 的 `streamlit_readonly/`。独立启动分支的版本请以 `streamlit-release` 的提交为准。

## 可复现的本地启动

```bash
python -m pip install -r requirements.txt
export DASHBOARD_PASSWORD='请在本机设置你自己的长随机密码'
python -m streamlit run app.py --server.address 127.0.0.1 --server.headless true
```

## 兼容 Streamlit Community Cloud

为避免免费云健康检查连接错误，`.streamlit/config.toml` 不锁死端口（默认 8501）；OpenXLab 使用启动命令 `python -m streamlit run app.py --server.address 0.0.0.0 --server.port 7860 --server.headless true` 显式覆盖。云端出现 “Oh no” 时请先看 Manage app → Logs，确认真实错误；这项端口兼容修复不保证解决所有启动故障。
