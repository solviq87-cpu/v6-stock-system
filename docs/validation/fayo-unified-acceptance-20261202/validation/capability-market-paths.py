"""Attach executed native market/account receipts to the ORIGINAL 117 rows."""
import csv,gzip,hashlib,json,re,subprocess,sys
from pathlib import Path
root=Path(sys.argv[1]).resolve(); raw=Path(sys.argv[2]).resolve()
base=root/'docs/validation/fayo-unified-acceptance-20261202/validation'
report=json.loads((raw/'market-browser.json').read_text())
expected=set('quant matches indices strategyStats search analyze kline marks auctionLog auctionReview strategyDashboard backtestStart backtestRead paper.read paper.toggle paper.reset paper.setInitial paper.setInitialKeep paper.repairPositions paper.archivePhantomTrades'.split())
assert report['completed'] is True and not report['pageErrors'] and not report['externalRequests']
assert len(report['cases'])==40 and {x['id'] for x in report['cases']}==expected
assert all({x['width'] for x in report['cases'] if x['id']==key}=={390,1366} for key in expected)
assert all(x.get('exitCode')==0 for x in [json.loads((raw/n).read_text()) for n in ['browser-run.json','guards-run.json']])
manifest=json.loads((raw/'manifest.json').read_text())
for n in ['browser-run.json','guards-run.json']:
 record=json.loads((raw/n).read_text());assert record['sha']==manifest['sourceSHA'] and record['V6_BO']==manifest['V6_BO_tree']
for n,digest in manifest['files'].items():assert hashlib.sha256((raw/n).read_bytes()).hexdigest()==digest,n
tap=gzip.decompress((raw/'guards.tap.gz').read_bytes()).decode()
for key in ['fail','skipped','cancelled']:assert re.search(r'^# '+key+r' 0$',tap,re.M)
ledger=base/'api-capabilities.tsv';rows=list(csv.DictReader(ledger.open(),delimiter='\t'))
assert len(rows)==117 and len({r['original_id'] for r in rows})==117
for row in rows:
 key=row['original_id']
 if key not in expected:continue
 row['closure_result_scope']='current-native-http-path'
 row['closure_result_evidence']='capability-market-paths/market-browser.json#'+key
 row['closure_native_browser']='capability-market-paths/market-browser.json#'+key+' (390/1366; original HTTP)'
 row['closure_status']='有限案例通过；不等于完整业务/生产验收'
 row['closure_sync']='当前页面原始响应消费/操作读回已验；跨设备自动同步及全部后台事件另验'
 row['closure_remaining']='过去交易时点合成观察；未认证真实上游、生产、实机或前向结果。其余条件见CAPABILITY_CLOSURE.md。'
 if key.startswith('paper.'):
  row['closure_persistence']='原HTTP与权威pool账本文件/接口读回；本批空账本维护，不等于损坏修复或重启完整恢复'
 elif key in ['backtestStart','backtestRead']:
  row['closure_persistence']='原异步工作器完成与同一recordedAt内存结果读回；不认证跨重启持久化或可成交收益'
 else:row['closure_persistence']='原读取/计算路径，不据此推定新增持久化'
with ledger.open('w') as f:
 w=csv.DictWriter(f,list(rows[0]),delimiter='\t',lineterminator='\n');w.writeheader();w.writerows(rows)
summary={'originalCapabilities':117,'newScopedNativeIds':20,'newNativeCases':40,
 'nativePresentationReceipts':sum(not r['closure_native_browser'].startswith('尚缺') for r in rows),
 'withoutScopedNativePresentationReceipt':sum(r['closure_native_browser'].startswith('尚缺') for r in rows),
 'fullBusinessAcceptanceClaimed':False,'productionAcceptanceClaimed':False,'sourceSHA':manifest['sourceSHA']}
(raw/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(summary,ensure_ascii=False))
