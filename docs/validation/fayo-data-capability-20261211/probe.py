#!/usr/bin/env python3
"""Fixed public-document/history research probes; never a runtime collector.

One request per target, sequential, no redirect/retry/cookies/authentication.
No data entitlement is inferred. Output only to a new local evidence file.
"""
import datetime, hashlib, json, re, sys, time, urllib.error, urllib.request

TARGETS = [
    ('akshare-docs', 'https://akshare.akfamily.xyz/data/stock/stock.html'),
    ('tushare-permission', 'https://tushare.pro/document/1?doc_id=108'),
    ('eastmoney-terms', 'https://about.eastmoney.com/home/terms'),
    ('tencent-terms', 'https://www.qq.com/contract.shtml'),
    ('sina-terms', 'https://finance.sina.com.cn/other/src/sinafinance.shtml'),
    ('ths-public', 'https://data.10jqka.com.cn/'),
    ('sse-master', 'https://www.sse.com.cn/assortment/stock/list/share/'),
    ('szse-master', 'https://www.szse.cn/market/product/stock/list/index.html'),
    ('bse-master', 'https://www.bse.cn/nq/listedcompany.html'),
    ('cninfo-public', 'https://www.cninfo.com.cn/'),
    ('baostock-package', 'https://pypi.org/pypi/baostock/json'),
    ('tencent-history', 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh600000,day,,,5,qfq'),
    ('eastmoney-history', 'https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=1.600000&klt=101&fqt=0&beg=20261201&end=20261210&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57'),
]

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def run():
    opener = urllib.request.build_opener(NoRedirect)
    results = []
    for ident, url in TARGETS:
        started = time.monotonic()
        row = dict(id=ident, url=url, observedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),
                   authorizationVerified=False, productionVerified=False)
        try:
            with opener.open(urllib.request.Request(url, headers={'User-Agent': 'FAYO-data-research/1.0'}), timeout=8) as response:
                raw = response.read(262145)
                complete = len(raw) <= 262144
                raw = raw[:262144]
                row.update(httpStatus=response.status, bytesRead=len(raw), complete=complete,
                           prefixSha256=hashlib.sha256(raw).hexdigest(), contentType=response.headers.get('Content-Type'))
                body = raw.decode('utf-8', errors='replace')
                row['title'] = re.findall(r'<title[^>]*>(.*?)</title>', body, re.S)[:1]
                # No copied document body, securities or prices in the report.
                row['keywordCounts'] = {k: body.count(k) for k in ['积分', '频次', '免费', '授权', '禁止', '许可', '版权', 'redistribut', 'qfq', 'klines']}
                if ident.endswith('history'):
                    try:
                        data = json.loads(body)
                        rows = (data.get('data') or {}).get('klines') if ident.startswith('eastmoney') else (data.get('data', {}).get('sh600000', {}).get('qfqday'))
                        row['returnedBars'] = len(rows) if isinstance(rows, list) else None
                        row['dates'] = [r.split(',')[0] if isinstance(r,str) else r[0] for r in rows] if isinstance(rows,list) else []
                    except (ValueError, TypeError, KeyError):
                        row['payloadStatus'] = 'invalid-or-incomplete-json'
                row['status'] = 'bounded-response' if complete else 'prefix-only'
        except urllib.error.HTTPError as error:
            row.update(httpStatus=error.code, status='access-denied' if error.code in (401,403) else 'rate-limited' if error.code == 429 else 'redirect-refused' if 300 <= error.code < 400 else 'http-error')
        except Exception as error:
            row.update(status='transport-failed', errorType=type(error).__name__)
        row['elapsedMs'] = round((time.monotonic()-started)*1000)
        results.append(row)
    return dict(mode='isolated-fixed-one-shot-research', results=results, retries=0, redirectsFollowed=0,
                credentialsUsed=False, canTrade=False, canNotify=False)

if __name__ == '__main__':
    # Exclusive creation refuses overwriting a prior observation.
    with open(sys.argv[1], 'x', encoding='utf-8') as output:
        json.dump(run(), output, ensure_ascii=False, indent=2)
        output.write('\n')
