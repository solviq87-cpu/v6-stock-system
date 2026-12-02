"""Attach executed native market/account receipts to the ORIGINAL 117 rows."""
import csv,gzip,hashlib,json,re,subprocess,sys
from pathlib import Path
root=Path(sys.argv[1]).resolve(); raw=Path(sys.argv[2]).resolve()
kind=sys.argv[3] if len(sys.argv)>3 else 'market'
assert kind in ('market','account','research','final')
prefix='capability-'+kind+'-paths'
base=root/'docs/validation/fayo-unified-acceptance-20261202/validation'
browser_name=kind+'-browser.json'
report=json.loads((raw/browser_name).read_text())
expected=set('quant matches indices strategyStats search analyze kline marks auctionLog auctionReview strategyDashboard backtestStart backtestRead paper.read paper.toggle paper.reset paper.setInitial paper.setInitialKeep paper.repairPositions paper.archivePhantomTrades'.split())
if kind=='account':expected=set('holdings.read holdings.remove holdings.clear holdings.capital holdings.cfg holdings.check authority.read authority.audit authority.configure authority.settle authority.preview-risk-evidence-import authority.import-risk-evidence-batch authority.risk-evidence-status online pendingList revoke phone authCode bindPhone pushLog'.split())
if kind=='research':expected=set('capture captureRead captureStatus sectorSaved sectorCapture sectorRelations workspaceRead workspaceWrite newsEvidence stockMemory publicContext linkedIntelligence strategy36Evaluate strategy36Observe agentStatus publicFactors adaptiveRun adaptiveLatest riskCenter learnRun'.split())
if kind=='final':expected=set('auction intraday wash preseal shortline releaseRequests releaseUpdate releasePublish testPush capabilities historyRefresh observedRegime breadth liveMarket decisionPipeline runtimeProbe viewPassword redeem password resetPassword'.split())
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
 row['closure_result_evidence']=prefix+'/'+browser_name+'#'+key
 row['closure_native_browser']=prefix+'/'+browser_name+'#'+key+' (390/1366; original HTTP)'
 row['closure_status']='有限案例通过；不等于完整业务/生产验收'
 row['closure_sync']='当前页面原始响应消费/操作读回已验；跨设备自动同步及全部后台事件另验'
 row['closure_remaining']='过去交易时点合成观察；未认证真实上游、生产、实机或前向结果。其余条件见CAPABILITY_CLOSURE.md。'
 if key=='holdings.capital':row['closure_remaining']+=' 正式前端沿用原cfg合并保存capital，非单独capital请求；不新增重复表单。'
 if key=='authCode':row['closure_persistence']='一次性授权码临时显示与隐藏已验，回执不保存码值；跨设备兑换另验'
 if kind=='research':
  row['closure_remaining']='原解析/工作器/存档/页面在明确合成供应商字节下验证；未认证真实供应商、生产、实机或前向表现。冻结板块及后台监控档案未配置状态保留，见CAPABILITY_CLOSURE.md。'
  row['closure_persistence']='原采集档案、研究记忆或偏好读回；部分读取/模拟研究不等于已发布后台正式归档。'
 elif kind=='final':
  row['closure_remaining']='原业务HTTP与页面消费的隔离案例；发布只入无人消费的隔离队列、推送在未配置门禁阻止；合成行情不认证真实接通/扫描或收益。生产、实机、长期运行另验。'
  row['closure_persistence']='读取/计算只验本次结果；发布阶段原Markdown与队列文件、口令/授权经原账户机制读回。非生产恢复证明。'
  if key in ('viewPassword','password','resetPassword','redeem'):row['closure_persistence']='原授权/口令机制成功、旧授权失效及一次性凭证重放拒绝；完整凭证未写入回执。'
  if key=='historyRefresh':row['closure_persistence']='上游故障原路径明确拒绝，原历史行保持一致，不以读取时间刷新来源时点。'
 elif key.startswith('authority.') or key.startswith('holdings.') or key in ('revoke','bindPhone'):
  row['closure_persistence']='原文件/接口读回与原生确认；风险预检不写盘、错误数量结算拒绝及匹配权益结算已验。仅限所引合成场景'
 elif key.startswith('paper.'):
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
