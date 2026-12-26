"""One public source receipt per WB122 symbol. Raw bytes stay in the local cache only."""
from pathlib import Path
from sys import argv
from szse import get
import json,time,re
repo,web=map(Path,argv[1:3])
items=json.loads((repo/'docs/validation/fayo-wb122-real-market-input-20261225.json').read_bytes())['stocks']
assert len(items)==24
for item in items:
 s=item['symbol'];assert re.fullmatch('[036][0-9]{5}',s)
 ticker=('sh' if s[0]=='6' else 'sz')+s
 file='review-'+s+'.raw'
 url='https://quotes.sina.cn/cn/api/openapi.php/CN_MarketDataService.getKLineData?symbol='+ticker+'&scale=240&ma=no&datalen=180'
 cached=(web/file).exists()
 r=get(web,file,url)
 print(s,r.get('status'),r.get('size'),flush=True)
 if r.get('status')!=200 or not (web/file).read_bytes().lstrip().startswith(b'{'):break
 if not cached:time.sleep(3)
