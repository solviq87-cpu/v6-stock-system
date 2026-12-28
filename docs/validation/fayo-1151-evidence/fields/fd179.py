"""Exercise registered isolated quant cases with both owner widths and a denied old device. Synthetic quotes only."""
from pathlib import Path
import json,secrets,subprocess,tempfile,socket,os
if not __debug__:raise RuntimeError('assertions required')
assert [n for i,n in socket.if_nameindex()]==['lo']
src=Path.cwd()/'../docs/validation/fayo-unified-20261226/proof/forward-60/quant'
out=Path(__file__).resolve().parent/'evidence';out.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory() as temp:
 d=Path(temp)
 scan=(src/'scan.cjs').read_text().replace("assert.deepEqual(await read(f.viewerToken),api);","const prior=await f.request('/api/quant-picks?board=all&max=50','GET',null,f.viewerToken); assert.equal(prior.status,403); assert.equal(prior.body?.items,undefined);").replace("view:f.viewerToken","mobile:f.token").replace('edit:f.token','desktop:f.token')
 (d/'scan.cjs').write_text(scan)
 read=(src/'read.py').read_text().replace("mobile=role=='view'","mobile=role=='mobile'").replace("['edit','view']","['desktop','mobile']").replace("'只读' if mobile else '编辑'","'所有者'").replace("localStorage.setItem('qd_role','"+'"+role+"'+"')","localStorage.setItem('qd_role','edit')")
 (d/'read.py').write_text(read)
 verify=(src/'verify.py').read_text().replace("['edit','view']","['desktop','mobile']").replace("who=='view'","who=='mobile'").replace("['edit']['card']","['desktop']['card']").replace("['view']['card']","['mobile']['card']")
 (d/'verify.py').write_text(verify)
 subprocess.run(['node',str(d/'scan.cjs'),'owner'],check=True)
 subprocess.run(['python3',str(d/'verify.py'),'owner'],check=True)
 output=[]
 for f in sorted(d.glob('owner-*.json')):
  j=json.loads(f.read_text())
  row={k:j[k] for k in ['sha','pageSHA','scenario','fixture','browser','started','ended']}
  row['retiredRoleHTTP']=403
  row['api']={k:j['api'][k] for k in ('asOf','totalScanned','count','completeForScope')}
  row['api']['scanCoverage']={k:j['api']['scanCoverage'][k] for k in ('evaluated','zeroHitsVerified','receivedRows','missingHistory','expectedListed','canTrade','canNotify')}
  row['native']=[dict(width=v['width'],stamp=v['ui']['stamp'],count=v['card'].get('count'),text=v['ui'].get('receipt'),rows=len(v['ui']['rows']),expired=v['expiry']['stamp']) for v in j['roles'].values()]
  output.append(row)
 (out/'fd179-isolated.json').write_text(json.dumps(output,ensure_ascii=False,indent=2)+'\n')
