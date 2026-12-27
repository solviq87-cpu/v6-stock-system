"""Extract the fixed sample from WB122 and the 12/12 securities receipt before requesting any prices."""
from pathlib import Path
import sys, hashlib, json
root=Path(sys.argv[1]).resolve()
V=root/'docs/validation'
r=json.loads((V/'fayo-data-capability-20261211/real-intake-20261212/securities.json').read_bytes())
wb={i['symbol'] for i in json.loads((V/'fayo-wb122-real-market-input-20261225.json').read_bytes())['stocks']}
choices=[i for i in r['rows'] if i['exchange']=='SZSE' and i.get('boardAtObservation')=='主板' and i.get('shareClass')=='A' and i['reportedStatus']=='listed' and i['symbol'] not in wb and i.get('declaredListingDate') and i['declaredListingDate']<'2023-01-01' and not any(s in i['nameAtObservation'].upper() for s in ['ST','退'])]
choices.sort(key=lambda i:hashlib.sha256(('independent-168|'+i['symbol']).encode()).hexdigest())
assert len(set(i['symbol'] for i in choices))==len(choices)>=24
print(json.dumps({'eligible':len(choices),'selection':[i['symbol'] for i in choices[:24]]},indent=2))
