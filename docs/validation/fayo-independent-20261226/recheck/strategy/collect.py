"""Optional re-capture. The frozen audit always reads the original raw bytes, never this command's latest response."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib,sys, json,subprocess,time,os
base=Path(__file__).resolve().parent
codes=json.loads((base/'selection-codes.json').read_bytes())['selection']
target=Path(sys.argv[1]); target.mkdir(exist_ok=True)
for code in codes:
    url='https://quotes.sina.cn/cn/api/openapi.php/CN_MarketDataService.getKLineData?symbol=sz'+code+'&scale=240&ma=no&datalen=180'
    file=target/(code+'.json')
    meta=file.with_suffix('.meta')
    if meta.exists(): continue
    if file.exists() and code==codes[0]:
        assert json.loads(file.read_bytes())['result']['status']['code']==0
        http='200'
    else:
        assert not file.exists()
        run=subprocess.run(['curl','--silent','--show-error','--max-time','15','-o',str(file),'-w','%{http_code}',url],capture_output=True,text=True)
        http=run.stdout
    raw=file.read_bytes() if file.exists() else b''
    record={'symbol':code,'requestUrl':url,'http':http,'retrievedAt':int(file.stat().st_mtime_ns/1_000_000) if raw else None,'rawHash':hashlib.sha256(raw).hexdigest() if raw else None,'bytes':len(raw)}
    meta.write_text(json.dumps(record))
    print(code,http,len(raw),flush=True)
    if http in ('429','403'): break
    time.sleep(1.1)
