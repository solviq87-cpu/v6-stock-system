# 复算说明

## 文件和权限

只在离线、本人授权的私有隔离副本里运行。参考环境为 Linux、Node.js 24.22.3、Python 3.12、numpy、scipy 与 openpyxl。保留 Python 断言。D 是个人资料镜像，原响应、逐证券价格、过程日志、学习缓存和试验夹具都不进 Git。本包不含可登录信息。所有脚本以本次副本的文件名为入口，Git 历史、行情和公告时钟各自独立。

可先运行下段。CANDIDATE 为包含固定提交的本地仓库，EVIDENCE 为本包目录，ORIGINAL 为已经获准保留的原始资料副本。工作目录路径不含原系统保留的 strategy、public 等组件。临时目录会包含原始资料，应按原私有留存约定管理。复制后不在原件目录写入。未持有 ORIGINAL 时，可省略资料复制，仅运行不依赖外部档案的部分。

```bash
set -euo pipefail
umask 077
T="$(mktemp -d)"
D="$T/observations"
S="$T/checks"
L="$T/local"
mkdir -p "$D" "$S" "$L" "$T/home"
cp -a "$EVIDENCE/." "$S/"
if [[ -n "${ORIGINAL:-}" ]]; then cp -a "$ORIGINAL/." "$D/"; fi
export FAYO_PRIVATE="$D" OPENBLAS_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1 TZ=Asia/Shanghai
pin=3e29ad446a3b3f053d8090ed46a85015617723fe
legacy=bd15844e0b3cf898bd8afb5a34a80c71789fc936
first=40186199c07e7bcc1f327a894e38e01da410d8e5
extractFayo() {
  mkdir -p "$2"
  git -C "$CANDIDATE" archive "$1" V6_BO V6_WEB docs/validation | tar -x -C "$2"
}
inFayo() (
  cd "$1/V6_BO"
  shift
  env -i HOME="$T/home" TMPDIR=/tmp PATH="$PATH" TZ=Asia/Shanghai LANG=C.UTF-8 FAYO_PRIVATE="$D" node "$@"
)
patchFayo() {
  local tree="$1"
  shift
  local file
  for file in "$@"; do patch -s -p1 -d "$tree" < "$S/$file.patch"; done
}
R="$T/base"
extractFayo "$pin" "$R"
```

## SYS46 与消融反例

不需要新增行情。工程夹具仅验证机制，模拟日和合成价格不计作自然前向。原学习预算脚本使用固定历史输入和单独的临时试验存储。对原件和派生摘要的反例只修改独立夹具。各补丁的适用次序见 [进度](progress.md) 和 [原始冻结](capture.md)。

```bash
G="$T/gates"
cp -a "$R" "$G"
inFayo "$R" "$S/progress-check.cjs" "$L/progress-before.json"
inFayo "$R" "$S/capture-check.cjs" "$L/capture-before.json"
inFayo "$R" "$S/budget.cjs" "$L/budget.json"
inFayo "$R" "$S/replay456.cjs" "$L"
patchFayo "$G" progress-input progress-counts
inFayo "$G" "$S/capture-check.cjs" "$L/capture-progress.json"
patchFayo "$G" capture-source capture-receipt
inFayo "$G" "$S/capture-check.cjs" "$L/capture-after.json"
inFayo "$G" "$S/progress-check.cjs" "$L/progress-after.json"
K="$T/ranks"
cp -a "$R" "$K"
patchFayo "$K" topk-freeze
node "$S/topk-check.cjs" "$R" "$K"
inFayo "$K" --test --test-concurrency=1 tests/wb129-research-evidence.test.mjs
```

## 旧模拟、复盘及原料

原 WB122 历史复算先在 40186199 复原。本次 3e29ad44 的研究核心变化仅进度与预检，使用原先的业务输入。逐股结果和中间文件全部写在临时目录。用于复盘的公司行动交叉验证需要原腾讯、搜狐和公告资料。[actions.md](actions.md) 的披露证据区分交易所公告与其他来源。600519 的预测原档检查也要单独提供原腾讯归档和 .meta。

```bash
A="$T/initial"
B="$T/holding"
extractFayo "$first" "$A"
cp -a "$A" "$B"
patchFayo "$B" hold-time unique-targets factor-time support-atr
inFayo "$A" "$S/replay.cjs" "$L/before.json"
inFayo "$B" "$S/replay.cjs" "$L/after.json"
python3 "$S/verify.py" "$A" "$L" "$D"
inFayo "$A" "$S/forward.cjs" "$L/forward.json"
python3 "$S/action-source.py" "$R" "$S"
python3 "$S/disclosures.py" "$S"
inFayo "$R" "$S/actions.cjs" "$S" "$L"
F="$T/review"
cp -a "$R" "$F"
patchFayo "$F" action-evidence
node "$S/review-action.cjs" "$R" "$L" "$S" "$F"
```

## 深交所历史与研究

[原始索引](receipts.json)、[预热索引](warm-receipts.json) 和各方案列出文件、原日期、单位、收到时间和 SHA-256。市场档案目录 MARKET 下含 raw 和 out，商务档案目录 BUSINESS 下有 web 等个人留档。跨组路径仅为原留档结构。若直接持有 D 内的 exchange.json.gz、extended.json.gz 和 warm.json.gz，可跳过各提取脚本。MEMO_MANIFEST 为原交易所提示 84 日的索引，events 摘要必须对应 D/memo84.json。它与根目录 memo.py、原 venue.json 及 cross-venue.json 同源，命令为 `python3 memo.py "$MEMO_RAW" "$D" "$L" 84`。没有原首次采收时点时，不能补造为原档。任何索引不符应作为新资料分列。

```bash
python3 "$S/exchange-extract.py" "$R" "$MARKET/raw" "$D"
python3 "$S/extend-extract.py" "$R" "$MARKET/raw"
python3 "$S/extension.py" "$R" "$S"
python3 "$S/warm-extract.py" "$R" "$MARKET/raw" "$BUSINESS/web"
inFayo "$R" "$S/panel.cjs" "$D/memo84.json"
inFayo "$R" "$S/panel-extra.cjs" "$S"
python3 "$S/panel-math.py" "$S"
P="$T/trend"
cp -a "$R" "$P"
patchFayo "$P" trend-exact
node "$S/trend-check.cjs" "$R" "$P" "$S"
python3 "$S/panel-math.py" "$S" --after
node "$S/warm.cjs" "$R" "$P"
python3 "$S/panel-math.py" "$S" --warm
python3 "$S/panel-math.py" "$S" --warm --after
python3 "$S/a01-history.py"
inFayo "$R" "$S/common.cjs"
for option in '' --warm --drift --common; do
  python3 "$S/panel-matrix.py" "$S" "$MARKET/out/style-daily.csv" $option
done
inFayo "$R" "$S/project-matrix.cjs"
inFayo "$R" "$S/public-factors.cjs" "$D/memo84.json" "$MEMO_MANIFEST"
inFayo "$R" "$S/marginal.cjs" "$S" "$D/memo84.json"
python3 "$S/factor-ablation.py" "$S" "$D/memo84.json"
node "$S/trend-pool.cjs" "$R" original
node "$S/trend-pool.cjs" "$P" exact
patchFayo "$P" trend-admission trend-value-label
node "$S/trend-pool.cjs" "$P" corrected
extractFayo "$legacy" "$T/prior"
node "$S/r13.cjs" "$T/prior" "$R" "$P" "$SCOPE25"
node "$S/radar-recovery.cjs" "$CANDIDATE" "$BUSINESS"
```

SCOPE25 指原独审 scope-25 目录，雷达原始确认脚本需能查询 Git 早期提交和工作流时间凭据。[趋势池文档](trend-pool.md) 的三版只加载本案相关函数，原测试中的中间副本还含进度、复盘和扫描器补丁，所测趋势函数的文件摘要相同。

## 研究扫描与学习

旧两股 ATR 反例只在独立的早期副本使用 support-atr.patch。通用修复 pattern-exact.patch 已覆盖同处，不叠加。HTTP 核验脚本仅启动一次隔离本机进程，自己生成临时凭据，阻止对外请求，退出后清理。不得使用真实配置、账号凭据或消息通道。

```bash
node "$S/support.cjs" "$A" "$B" "$L/support.json"
inFayo "$A" "$S/research.cjs" "$L/independent.json"
python3 "$S/effects.py" "$A" "$L" "$D"
inFayo "$A" "$S/learning.cjs" "$D/learning.json.gz"
python3 "$S/summary.py" "$A" "$S"
python3 "$S/scan-check.py" "$S"
Q="$T/scanner"
cp -a "$R" "$Q"
patchFayo "$Q" pattern-exact
python3 "$S/scan-panel.py" "$S"
node "$S/scan-fixed.cjs" "$R" "$Q" "$S"
python3 "$S/scan-panel.py" "$S" "$D/panel.json.gz" "$D/panel-fixed.json.gz"
inFayo "$R" "$S/scan-http.cjs" "$L/scan-http-before.json"
inFayo "$Q" "$S/scan-http.cjs" "$L/scan-http-after.json"
python3 "$S/patterns-summary.py" "$S" "$L"
```

## 新的个人取证

仅在本人已有使用许可且免费、原接口正常提供时，向空私有目录低频取一次新副本。原时间和哈希保持不变，不能将新收执代替当时发生的事实。以下只展示取单独副本的方法，本次验收已完成的请求无需重复。官网周表依原索引 URL 和时间范围单独取得，停牌与除权口径须与当时的档案核对。

```bash
N="$T/fresh"
mkdir -p "$N/support" "$N/source"
python3 "$S/collect.py" "$N/sina"
python3 "$S/collect-support.py" "$N/support"
FAYO_PRIVATE="$N/source" python3 "$S/bundle.py" "$N/sina" "$N/support"
FAYO_PRIVATE="$N/source" python3 "$S/collect-anchors.py" "$R"
```

原软件输出含环境时钟和临时路径，原件摘要、输入分母、按编号列出的逐项结果以及保留原因是主要核对点。重放脚本会写入资料副本和脚本所在的临时目录。不能将重放临时目录作为验收提交。

## 冷却、回滚与信号次序

去重与来源时钟分别使用单补副本。以下只在 Linux 上使用临时测试路径和系统 flock。回退脚本中的价格与注册器仅为合成工程夹具。最后两个研究脚本要使用当时保留的私有衍生文件、行情组原索引和当前目录里与固定方案一致的 marginal.json。若重算时刻改变导致派生摘要变化，重新固定一份独立对照，不得把新摘要改写成旧摘要。

```bash
Z="$T/unique"
Y="$T/review"
cp -a "$R" "$Z"
cp -a "$R" "$Y"
patchFayo "$Z" unique-targets
inFayo "$R" "$S/dedup-health.cjs" "$Z/V6_BO"
inFayo "$R" "$S/rollback-drill.cjs" "$L/rollback-before.json"
patchFayo "$Y" rollback-clock
inFayo "$Y" "$S/rollback-drill.cjs" "$L/rollback-after.json" corrected
inFayo "$Y" --test tests/factor-shadow-evolution.test.js tests/shadow-rollback-executor.test.js tests/fayo-learning-approval-clock.test.js
inFayo "$R" "$S/signal.cjs" "$MARKET/out"
inFayo "$R" "$S/shadow.cjs" "$S" "$MEMO_MANIFEST"
```
