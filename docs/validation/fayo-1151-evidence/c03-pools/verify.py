"""Check projection, UI, account and index boundaries. Frames are controlled, not exchange receipts."""
from pathlib import Path
import json
root=Path(__file__).resolve().parent/'logs'
def read(name):return [json.loads(line)for line in (root/(name+'.ndjson')).read_text().splitlines()]
def one(data,phase,which=None):
 rows=[r for r in data if r.get('phase')==phase and r.get('id')==which]
 assert len(rows)==1
 return rows[0]
red,green=read('before'),read('after')
for r in (red,green):
 assert one(r,'pending')['counts']['candidates'] is None and one(r,'pending')['candidateDisplay']['pending']
 assert one(r,'pending')['row']['currentQuoteAt']==one(r,'pending')['now']-1000
 assert one(r,'closed-archive')['focused']==['600000'] and one(r,'closed-archive')['ranked']==['600000']
 assert one(r,'independent-close')['selected']==[] and one(r,'independent-close')['observed']==['600002','600004','600001']
assert one(red,'pending')['home']['count']==1 and one(green,'pending')['home']['count'] is None
assert one(green,'pending-with-pool')['ranked']==[]
for key in ['focused','ranked']:
 assert one(red,'pending')['presentation'][key]['count']==1
 row=one(green,'pending')['presentation'][key]
 assert row['wouldRedraw'] and row['rows']==[] and row['count'] is None
 assert one(green,'retained')[key]==[]
 previous=one(red,'pending-index-missing',key)
 assert previous['count']==1 and previous['redraws']==0 and previous['latePaintAllowed']
 for idx,phase in enumerate(['pending-index-missing','same-batch-restored'],start=1):
  row=one(green,phase,key)
  assert row['changed'] and not row['latePaintAllowed'] and row['storedOriginal'] and not row['indexAdvanced']
  assert row['reads']==row['redraws']==idx
  assert (row['rows'],row['count'])==(([],None) if idx==1 else (['600000'],1))
 assert one(green,'unchanged',key)['redrawDelta']==0
 assert one(green,'older-publication',key)['failure']=='返回了更早的行情批次'
 for phase in ['view-role','session-revoked']:assert one(green,phase,key)['reason']=='READ_ONLY'
for name in ('ui-before','ui-after','ui-after-mobile'):
 items=read(name)
 assert items[1]['ok'] and items[1]['status']==200
 assert [r['event'] for r in items[2:]]==['prior','pending','restored']
 assert [r['showingPriorCode'] for r in items[2:]]==[True,name=='ui-before',True]
 assert items[3]['poolStamp']==('已读取' if name=='ui-before' else '未判定')
 assert items[4]['reads']==[0,1,2]
print('PASS owner UI withdrawal and recovery, distinct quote time, stale completion veto, independent close and scoped controls. Offline synthetic diagnostics only.')
