# FN103、48.c、48.e 的真实边界反例

原始候选 `362a0802b64468a437e8b1f29bafefee45adb5f1`，复核 `b530f8bff3eb035a2b66cfce49c9f37b3671746a` 的相应源码未变。位置为 `V6_BO/src/strategy/a-share-patterns.js` 和 `V6_WEB/src/vendor/a-share-patterns.js`，原两份 SHA-256 均为 `8e41ffd8970355ca97eb2b117bf69c79e8901119f68f5fd078db525f43dab76c`。独立分支的 `pattern-exact.patch` 已合入此前仅针对 ATR 的建议，采用此版即可。未改仓库中的工程源码、阈值或策略权重。

## 方法和结果

从原 12 月 12 日名册中沿用独立哈希顺序，排除已用的 192 股和 WB122，全取剩余 1,167 股。样本由事后名册决定，存在存续偏差。加入深交所从 8 月 24 日至 12 月 25 日共 84 个交易日的真实交易日报与除权除息提示，末 60 日为检查区间。发现当日异常、停牌、风险警示、除息提示或前收断点时中断前缀，不补价、不跳过。保留当日原名、金额、全方式量和实际晚到时钟，无市值限制。逐文件获取时间及 SHA-256 见 `panel-summary.json`。原料为本地合法个人研究资料，不在 Git 中分发。

17 项原扫描器与雷达六形态、十四条件和研究 36 规则分开。原 `detectPatterns` 在 69,397 个至少三根的连续窗口与独立整数分实现逐格对照。其余 623 个证券日按不足三根单列。总计 1,190,340 格，原生漏报 135、误报 21、未知 159,814，未知包括没有显式 10% 板制声明的专用判断。对全部具备至少 27 根输入的差异，单独以本人身份在禁止外联的临时服务复现。139 对 `POST /api/research/scan` 前后请求摘要一致，均 HTTP 200。原版 139 个结论全错，隔离补丁后 139 个均正确，未触发外联。27 根仅是本次 HTTP 子集边界。补丁前后两个源码模块彼此同步，检查所用服务端和浏览器副本输出完全相符，17 个原定向测试通过。未声称真机、已构建页面、部署或原日实时信号。

| 原行 | 对照与原因 | 漏报 | 误报 |
|---|---|---:|---:|
| 39、41 | 002892 于 12 月 16 日末根实体 18 分、振幅 40 分，002992 于 11 月 26 日为 54/120，两者均恰为 45% | 23 | 0 |
| 45、47 | 002307 于 12 月 21 日、001227 于 11 月 24 日，实体与振幅均为 3/6，应接受边界 | 39 | 0 |
| 66、68 | 002294 于 12 月 8 日、001696 于 12 月 23 日的第二根实体恰为首根一半。000581 于 11 月 16 日与 003816 于 10 月 20 日末收恰等于首根实体中点，应拒绝严格越过 | 63 | 18 |
| 73、97–98 | 000558 于 10 月 20 日和 21 日，20 倍的 MA5 与 MA20 差从正 108 分到 0，再到负 76 分。死叉被提前一天 | 4 | 3 |
| 123–124 | 002470 于 12 月 21 日 RSI 应为 30，原得 29.999999999999986。另外 5 个窗口的距离等于 2ATR | 6 | 0 |

修补仅对能往返为整数分且满足安全范围的原始价格使用整数判断，高精度输入走原路径。核 `scan-panel.json`、`scan-delta.json`、`scan-fixed.json` 与 `scan-http.json`。原始与候选逐项只改变了独立预计的 156 格，候选 28,606 命中、1,001,920 未中，未知格未增减。初次运行定向测试时独立副本少一份 000001 原压缩夹具，按原路径补回后 17/17 一次通过。FN103 应先修复这些业务误判，再按同一原料复核。48.c/e 的效果消融仍须分别看待。

## 私有复核

D 为本目录绝对路径，C 和 P 为两个干净独立候选副本，P 仅用于隔离修补。M 为深交所原始 XLSX 和同名 .meta 的私有目录。X 为本次 84 个交易日 `memo.py` 生成的私有 memo.json，摘要 `eab41df172229c05aca46b1760884a8dc7af3aefd1161e6c99505e8333db414c`。O 与 L 为私有结果目录及日志目录。FAYO_PRIVATE 设为现有私有路径。为避免路径串用，所有参数请用绝对路径。原 HTTP 夹具全程为单次本机独立进程，写临时资料后自动删除。

```bash
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
python3 "$D/extend-extract.py" "$C" "$M"
cd "$C/V6_BO"
node "$D/panel.cjs" "$X"
python3 "$D/scan-panel.py" "$O"
node "$D/scan-http.cjs" "$L/scan-http-before.json"
cd "$P"
git apply "$D/pattern-exact.patch"
node "$D/scan-fixed.cjs" "$C" "$P" "$O"
python3 "$D/scan-panel.py" "$O" "$FAYO_PRIVATE/panel.json.gz" "$FAYO_PRIVATE/panel-fixed.json.gz"
cd "$P/V6_BO"
node "$D/scan-http.cjs" "$L/scan-http-after.json"
node --test tests/a-share-patterns.test.js tests/browser-contract-parity.test.js > "$L/pattern-check.tap"
python3 "$D/patterns-summary.py" "$O" "$L"
```

现有 37 个原始工作簿的哈希和时钟由脚本复核。后续重取的新响应不具备原先的首次获取时间，须单列新版本。
