"""One cached read of the source URL selected by the original research module."""
import subprocess,json,sys
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit
from szse import get
repo=Path(sys.argv[1]);web=Path(sys.argv[2]);source=repo/'V6_BO/src/research/shortline-market-backfill.js'
query=subprocess.check_output(['node','-e',"process.stdout.write(require('./src/research/shortline-market-backfill').emUrl('2026-12-25','down'))"],cwd=repo/'V6_BO').decode()
assert urlsplit(query).hostname=='push2ex.eastmoney.com' and urlsplit(query).path=='/getTopicDTPool'
h=get(web,'emlimit.json',query)
receipt={k:v for k,v in h.items() if k not in {'url','error'}}
from decimal import Decimal as D,ROUND_HALF_UP
import re
receipt.update(module='V6_BO/src/research/shortline-market-backfill.js',moduleSHA256=sha256(source.read_bytes()).hexdigest(),builder="emUrl('2026-12-25','down')",urlHash=sha256(query.encode()).hexdigest(),endpoint='https://push2ex.eastmoney.com/getTopicDTPool')
data=json.loads((web/'emlimit.json').read_bytes())
assert h.get('status')==200 and data['rc']==0
pool=data['data'];assert pool['tc']==len(pool['pool'])==66 and str(pool['qdate'])=='20261225'
path=repo/'docs/validation/fayo-1151-browser/review-79330c88/relay/down.json';prior=json.loads(path.read_bytes())
rows=prior['paths'][0]['rows']
assert prior['paths'][1]['rows']==rows and set(rows)=={r['c'] for r in pool['pool']}
diff=[];keys=set();checked=[];confirmed=0
for row in pool['pool']:
 code=row['c'];page=rows[code]
 keys.update(row)
 match=re.fullmatch(r'(\d{6}) (.+?)\s+(.+?) · 连续跌停 (\d+) 天 · 开板 (\d+) 次 · 末封 (\d\d:\d\d:\d\d)\s+腾讯收盘 ([.\d]+) 元 · ([-.\d]+)% · 2026/12/25 \d\d:\d\d:\d\d',page)
 assert match,code
 lbt=str(row['lbt']).zfill(6);stamp=lbt[:2]+':'+lbt[2:4]+':'+lbt[4:]
 expected=dict(code=code,name=row['n'],industry=row['hybk'],days=str(row['days']),opened=str(row['oc']),sealed=stamp,p=f"{D(row['p'])/1000:.2f}",pct=f"{D(str(row['zdp'])).quantize(D('.01'),rounding=ROUND_HALF_UP):.2f}")
 failures=[k for k,v in zip(expected,match.groups()) if v!=expected[k]]
 if failures:diff.append(dict(code=code,fields=failures))
 if not set(failures).intersection({'opened','days','sealed'}):confirmed+=1
 checked.append(expected)
result=dict(scope='Later read of the original source, compared to both retained UIs. Opening counts and last seal times are source fields, not independent reconstruction from intraday trades or a cause statement.',receipt=receipt,pageHash=sha256(path.read_bytes()).hexdigest(),day=pool['qdate'],total=len(rows),daysOpeningsAndSeal=confirmed,completeMatches=len(rows)-len(diff),differences=diff,sourceKeys=sorted(keys),openPositive=sum(d['oc']>0 for d in pool['pool']),openZero=sum(d['oc']==0 for d in pool['pool']),openTotal=sum(d['oc'] for d in pool['pool']),reviewSHA256=sha256(json.dumps(checked,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest(),explicitCauseUnknown=all(r['explicitCauseUnknown'] for r in prior['paths']))
print(json.dumps(result,ensure_ascii=False,indent=2))
