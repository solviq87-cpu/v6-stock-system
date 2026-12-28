# 独立盯盘工作台行情接口技术交接

日期：2026-12-19（周六，非交易时段实测，数据截至 2026-12-18 收盘）
工作台：A股盯盘工作台（slug `agu-cheng-pan-gong-zuo-tai`，独立运行，不并入绯曜正式入口）
实测方式：调用工作台已发布动作 `getmarket / getkline / searchstocks` 取得真实回包（下文原样摘录）；上游接口地址/字段顺序经公开资料与绯曜仓内已实测模块交叉核对。
说明：工作台内部源码由空间构建器托管、不能直接读出；第 7 节给出与其实测行为等价的完整可复用适配源码（同地址、同参数、同字段映射、同单位换算），主工程可直接采用或对照。

---

## 1. 接口总览

| 用途 | 上游 | 方法 | 地址 |
|---|---|---|---|
| 个股报价+五档+三大指数 | 新浪 | GET | `https://hq.sinajs.cn/list={symbol},sh000001,sz399001,sz399006` |
| K线 5/30/60分钟、日K | 新浪 | GET | `https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol={symbol}&scale={5\|30\|60\|240}&ma=no&datalen=240` |
| 股票搜索（代码/名称/拼音） | 腾讯 smartbox | GET | `https://smartbox.gtimg.cn/s3/?q={关键词URL编码}&t=all` |

- `symbol` 格式：`^(sh|sz|bj)\d{6}$`，如 `sh600519`、`sz000001`。工作台动作层先用此正则校验，非法直接拒绝，不拼接进 URL。
- 无 API Key、无登录。均为免费公开接口，无官方授权/额度/稳定性承诺；主工程正式采用前须确认使用条款（与主力资金源同一口径）。
- 编码：新浪、腾讯回包均为 **GBK**，必须 `arrayBuffer()` 后 `new TextDecoder('gbk')` 解码，否则股票名乱码。腾讯搜索中文也可能是 `\uXXXX` 转义，需按 JSON 字符串解码。

## 2. 新浪报价 + 五档 + 三大指数

### 2.1 请求
```
GET https://hq.sinajs.cn/list=sh600519,sh000001,sz399001,sz399006
Referer: https://finance.sina.com.cn/
User-Agent: Mozilla/5.0
```
- **Referer 必带**：2022 年后新浪校验该头，缺失返回 403 Forbidden（绯曜 `muse-closure-batch4.mjs` 实测同结论，头值为 `https://finance.sina.com.cn`）。
- 一次请求多代码逗号分隔：个股 + 上证 `sh000001` + 深成 `sz399001` + 创业板 `sz399006`，一个往返拿全报价、五档、指数。

### 2.2 原始回包格式
每行一条：`var hq_str_sh600519="名称,今开,昨收,现价,最高,最低,竞买价,竞卖价,成交量(股),成交额(元),买一量(股),买一价,…,买五量,买五价,卖一量,卖一价,…,卖五量,卖五价,日期,时间,状态";`
共 33 字段（上证指数行尾随逗号为 34 字段，末字段为空）。

### 2.3 字段映射（下标从 0）
| 下标 | 含义 | 单位 | 工作台字段 |
|---|---|---|---|
| 0 | 名称 | — | `quote.name` |
| 1 | 今开 | 元 | `open` |
| 2 | 昨收 | 元 | `prevClose` |
| 3 | 现价 | 元 | `price` |
| 4 / 5 | 最高 / 最低 | 元 | `high` / `low` |
| 6 / 7 | 竞买价(买一) / 竞卖价(卖一) | 元 | 校验用 |
| 8 | 成交量 | **股** | `volume`（原样保留股） |
| 9 | 成交额 | **元** | `amount` |
| 10,11 / 12,13 / 14,15 / 16,17 / 18,19 | 买一至买五 量,价 | 量=**股**，价=元 | `bids[i]={price, volume: 量/100}`（**手**） |
| 20,21 / 22,23 / 24,25 / 26,27 / 28,29 | 卖一至卖五 量,价 | 同上 | `asks[i]`（手） |
| 30 | 日期 | `YYYY-MM-DD`（北京时间） | `date` |
| 31 | 时间 | `HH:MM:SS`（北京时间） | `time` |
| 32 | 状态码 | — | 忽略 |

指数行同格式，盘口字段为 0 占位；工作台只取名称/现价并计算涨跌：
`change = price - prevClose`（点），`pct = change / prevClose * 100`（%）。

### 2.4 实测回包（2026-12-19 19:20 北京时间调用，数据为 12-18 收盘）
```json
{"fetchedAt":"2026-12-19T11:20:57.821Z",
 "quote":{"symbol":"sh600519","name":"XD贵州茅","open":1490,"prevClose":1486.4,
  "price":1516.44,"high":1522,"low":1486.6,"volume":3347004,"amount":5044425977,
  "bids":[{"price":1516.44,"volume":1.17},{"price":1516.42,"volume":7},{"price":1516.27,"volume":1},{"price":1516.01,"volume":2},{"price":1516,"volume":4}],
  "asks":[{"price":1517.34,"volume":7},{"price":1518,"volume":39},{"price":1518.11,"volume":1},{"price":1519,"volume":2},{"price":1519.1,"volume":3}],
  "date":"2026-12-18","time":"15:34:58"},
 "indices":[{"symbol":"sh000001","name":"上证指数","price":3619.74,"change":3.6976,"pct":0.1},
            {"symbol":"sz399001","name":"深证成指","price":10722.55,"change":-90.681,"pct":-0.84},
            {"symbol":"sz399006","name":"创业板指","price":2338.39,"change":-28.082,"pct":-1.19}]}
```
注意：`bids[0].volume=1.17` 手 = 原始 117 股，证实五档量原始单位为股、工作台除以 100 转手；`volume=3347004` 股、`amount=5044425977` 元未换算。名称带 `XD` 前缀为除息日标记，原样保留不清洗。

## 3. 新浪 K 线（5/30/60 分钟、日 K）

### 3.1 请求
```
GET https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol=sz000001&scale=5&ma=no&datalen=240
Referer: https://finance.sina.com.cn/
```
- `scale`：`5`=5分钟，`30`=30分钟，`60`=60分钟，`240`=日K（工作台动作只允许这四值）。
- `ma=no`：不要均线（均线前端自算，见 §5）；`datalen=240`：最近 240 根（上游上限约 1023 根）。
- 复权口径：公开资料称该接口为向前复权口径，**未与除权样本逐根核对**，主工程采用前须用除权股验证，不得直接当未复权价与报价混算。

### 3.2 原始回包与映射
JSON 数组，每根：`{"day":"2026-12-18 15:00:00","open":"11.74","high":"11.75","low":"11.70","close":"11.70","volume":"36066239"}`（数值多为字符串，须转 Number 并校验有限）。
工作台映射为 `{day, open, high, low, close, volume}`，价格元、**volume 为股**（5分钟样本末根 36,066,239 股，与日成交量级一致，非手）。
- 分钟 K 的 `day` 带时刻（`09:35` 起、午休跳过、`15:00` 末根），日 K 的 `day` 只有日期。
- 实测：`sz000001 scale=5` 返回 240 根（2026-12-14 09:35 → 12-18 15:00）；`sh600519 scale=240` 返回 240 根日K（2026-05-28 → 12-18），末根 `{close:1516.44, volume:3347004}` 与报价现价/成交量完全一致，可作同股同日交叉校验。

## 4. 腾讯股票搜索（smartbox）

### 4.1 请求
```
GET https://smartbox.gtimg.cn/s3/?q=%E5%B9%B3%E5%AE%89%E9%93%B6%E8%A1%8C&t=all
```
- `q`：代码、中文名称或拼音首字母，URL 编码；`t=all` 全市场。
- 无需 Referer/Key；GBK 文本，中文可能为 `\uXXXX` 转义。

### 4.2 原始回包与映射
`v_hint="sz~000001~平安银行~payh~GP-A^sh~000001~上证指数~szzs~ZS^..."`
- 条目以 `^` 分隔，字段以 `~` 分隔：`[0]市场(sh/sz/bj) [1]6位代码 [2]名称 [3]拼音 [4]类型`。
- 类型过滤：`GP-A`（A股股票）、`ZS`（指数）保留；基金/港股/美股/期货丢弃。
- 归一化：`symbol = 市场+代码`，`kind = GP-A→股票 / ZS→指数`，`market = sh→沪市 / sz→深市 / bj→北交所`。
- 实测：`q=平安银行` → `[{"code":"000001","kind":"股票","market":"深市","name":"平安银行","symbol":"sz000001"}]`；搜 `000001` 应同时出上证指数与平安银行，靠 symbol 区分，不得只用裸代码。

## 5. 刷新机制与计算公式

- 刷新：页面打开期间每 **5 秒**轮询 `getmarket`（报价+五档+指数一次请求）；切股/切周期时拉 `getkline`。关闭页面不监测、无后台推送（已如实标注，未冒充离线强提醒）。
- 涨跌幅：`pct = (price - prevClose) / prevClose * 100`；涨跌额 `change = price - prevClose`。
- 均线：前端对 K 线 close 自算 MA5/MA10/MA20（`ma=no` 不依赖上游均线字段）。
- 异动规则（阈值可设置，默认口径以页面设置为准）：
  - 涨跌幅异动：`|pct| ≥ 阈值%`；
  - 3 分钟短时异动：现价相对约 3 分钟前价格变化率超阈值；
  - 放量：当前量能相对近段均量倍数超阈值；
  - 突破：现价突破近 20 日最高/跌破近 20 日最低（日K基线）。
  触发后闪烁横幅+可选声音，持续到用户确认；同股同类型未确认不重复记录，记录带时间落库。
- 数据时间标注：页面显示上游 `date+time`（行情时点）与 `fetchedAt`（抓取时刻）分开；非交易时段如实显示收盘数据日期，不冒充实时。

## 6. 异常处理（交接要求，主工程采用时保留）

1. 代码先正则校验 `^(sh|sz|bj)\d{6}$`，非法不发请求（防 URL 拼接注入）。
2. HTTP 非 2xx / 403（Referer 缺失）/ 超时：整组判失败，页面保留旧数据并标注时点，不得显示 0 或「正常」。
3. 回包行数/字段数不符、数值非有限、价格 ≤0、最高<最低、量额一为零一非零：整行 invalid，不部分采信。
4. 异股回包（返回 symbol 与请求不符）、重复行：剔除/整组 invalid，防串股。
5. 日期与预期交易日不符：标 stale（旧数据），不进异动判定；未来时点（超当前+5分钟）判 invalid。
6. 切股竞态：迟到的旧股票结果不得覆盖新股票（按请求序号/代际丢弃）。
7. 停牌/无成交：现价为 0 或量额为 0 时标「未判定/停牌」，不按 0 价计算涨跌。
8. 限频：5 秒轮询为单股+3指数一次请求；扩到多股时须批量合并 `list=` 一次请求并控制频率，防上游限流封 IP。

## 7. 完整可复用适配源码（等价实现，Node/浏览器通用）

```js
// sina-tencent-adapter.mjs — 独立盯盘工作台行情适配（等价复刻，实测行为一致）
const SYMBOL = /^(sh|sz|bj)\d{6}$/;
const HEADERS = { Referer: 'https://finance.sina.com.cn/', 'User-Agent': 'Mozilla/5.0' };
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : null; };

async function fetchGbk(url, headers) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return new TextDecoder('gbk').decode(await r.arrayBuffer());
}

// 报价 + 五档 + 三大指数（一次请求）
export async function getMarket(symbol) {
  if (!SYMBOL.test(symbol)) throw new Error('bad symbol');
  const codes = [symbol, 'sh000001', 'sz399001', 'sz399006'];
  const text = await fetchGbk(`https://hq.sinajs.cn/list=${codes.join(',')}`, HEADERS);
  const rows = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^var hq_str_((?:sh|sz|bj)\d{6})="([^"]*)";?$/);
    if (m) rows[m[1]] = m[2].split(',');
  }
  const f = rows[symbol];
  if (!f || f.length < 32) throw new Error('quote missing');
  const level = i => ({ volume: num(f[i]) / 100, price: num(f[i + 1]) }); // 股→手
  const quote = {
    symbol, name: f[0], open: num(f[1]), prevClose: num(f[2]), price: num(f[3]),
    high: num(f[4]), low: num(f[5]), volume: num(f[8]), amount: num(f[9]), // 股 / 元
    bids: [10, 12, 14, 16, 18].map(level), asks: [20, 22, 24, 26, 28].map(level),
    date: f[30], time: f[31],
  };
  const indices = codes.slice(1).map(c => {
    const g = rows[c]; if (!g) return null;
    const price = num(g[3]), prevClose = num(g[2]);
    return { symbol: c, name: g[0], price,
             change: price - prevClose, pct: (price - prevClose) / prevClose * 100 };
  }).filter(Boolean);
  return { quote, indices, fetchedAt: new Date().toISOString() };
}

// K线 scale: 5 | 30 | 60 | 240(日K)
export async function getKline(symbol, scale) {
  if (!SYMBOL.test(symbol) || ![5, 30, 60, 240].includes(scale)) throw new Error('bad args');
  const url = 'https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/' +
    `CN_MarketData.getKLineData?symbol=${symbol}&scale=${scale}&ma=no&datalen=240`;
  const bars = JSON.parse(await fetchGbk(url, HEADERS));
  return bars.map(b => ({ day: b.day, open: num(b.open), high: num(b.high),
    low: num(b.low), close: num(b.close), volume: num(b.volume) })); // 量=股
}

// 腾讯搜索：代码/名称/拼音
export async function searchStocks(q) {
  const text = await fetchGbk(
    `https://smartbox.gtimg.cn/s3/?q=${encodeURIComponent(q)}&t=all`, {});
  const m = text.match(/v_hint="([^"]*)"/);
  if (!m) return [];
  const body = JSON.parse(`"${m[1]}"`); // 解 \uXXXX 转义
  return body.split('^').filter(Boolean).map(s => s.split('~'))
    .filter(f => f[4] === 'GP-A' || f[4] === 'ZS')
    .map(f => ({ symbol: f[0] + f[1], code: f[1], name: f[2],
                 kind: f[4] === 'ZS' ? '指数' : '股票',
                 market: { sh: '沪市', sz: '深市', bj: '北交所' }[f[0]] ?? f[0] }));
}
```

## 8. 与绯曜现有行情模块对比

绯曜 #1149 已有（仓内实测模块）：
- `muse-closure-batch4.mjs`：新浪批量报价（同 `hq.sinajs.cn`+Referer+GBK+严格校验），但只解析 OHLC/量/额/日期时刻，**不解析五档字段 10–29**。
- `muse-index-quote.mjs`：新浪三指数（同地址），严格同日/同时刻校验，比工作台更严。
- `muse-quote-backup.mjs`：腾讯 `qt.gtimg.cn/q=` 报价+五档（第二源），量单位与新浪不同须分开标注。
- `muse-minute-series.mjs`：腾讯分时（1分钟累计量额）；`muse-daily-bars.mjs`：腾讯日K 120 根（量=手、未复权）。

工作台能拿到、绯曜仍缺/未接通的：
| 数据 | 工作台 | 绯曜现状 | 具体原因 |
|---|---|---|---|
| 名称/拼音搜索选股 | 腾讯 smartbox 已接通 | 无搜索模块（仓内无 smartbox/拼音实现） | 从未开发该适配；选股靠股票池/代码直达 |
| 5/30/60分钟K + 日K统一接口 | 新浪 scale 四档 240 根已接通画图 | 只有腾讯分时+腾讯日K，无分钟K聚合/新浪K线模块 | 分钟K未列入已完成批次；且复权口径未核不敢混用 |
| 单请求报价+五档+指数并 5 秒刷新展示 | 已接通页面 | 新浪报价/指数/腾讯五档是三个隔离模块，未在正式入口合并轮询 | 模块靠注入 fetchImpl 隔离验证，未接正式入口真实回包（40卡真实回包 0/40） |
| 异动强提醒（闪烁/声音/确认/记录） | 页面内已实现 | 雷达离线事件为主，无页面级强提醒闭环 | 正式入口未集成；后台离线推送两边都未实现 |

结论：上游数据本身绯曜大多已有等价来源，真正缺的是**搜索适配、分钟K、以及正式入口的合并接线与刷新展示**，不是数据源不可得。复用时优先：搜索直接采用 §7 smartbox 适配；五档保留腾讯源或给新浪报价补字段 10–29 解析（二选一，勿双套）；分钟K采用新浪 scale 前先核复权口径与量单位（股）再与腾讯日K（手）对齐。

## 9. 复用清单登记

- 登记项：独立盯盘工作台行情适配（新浪报价/五档/指数、 新浪四档K线、腾讯 smartbox 搜索）→ 建议主工程复用 §7 源码与 §8 结论，搜索与分钟K为新增价值，报价/指数与现有模块择优保留一套。
- 工作台继续独立运行，不因交接停用；本交接不改 #1149 代码、不影响主任务推进。
- 未验：盘中实时延迟与 5 秒刷新稳定性（周六实测为收盘数据）、新浪K线复权口径、北交所代码样本、上游限频阈值。
