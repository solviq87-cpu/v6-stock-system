"""One standard 180-day Tencent unadjusted control per retained public root symbol."""
from pathlib import Path
from sys import argv
from szse import get
import json,time,re
repo,web=map(Path,argv[1:3]);d=repo/'docs/validation'
symbols=json.loads((d/'fayo-1149-radar-daily-roots.json').read_bytes())['anchors']
assert len(symbols)==7
for code in [*symbols,'000837','002235']:
 assert re.fullmatch('[036][0-9]{5}',code)
 ticker=('sh' if code[0]=='6' else 'sz')+code
 file='daily-'+code+'.raw'
 url='https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param='+ticker+',day,,,180,'
 cached=(web/file).exists()
 r=get(web,file,url)
 print(code,r.get('status'),r.get('size'),flush=True)
 if r.get('status')!=200 or not (web/file).read_bytes().lstrip().startswith(b'{'):break
 if not cached:time.sleep(5)
