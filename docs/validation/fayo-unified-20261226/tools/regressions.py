"""Reconcile exact test titles against immutable prior failure receipts and the integrated run."""
import csv,json,re,sys
from pathlib import Path
if not __debug__:raise RuntimeError('Assertions must be enabled')
d=Path(__file__).resolve().parents[1]
r=json.loads((d.parent/'fayo-logic-20261226/proof/test-receipts.json').read_bytes())
a=r['targeted']['clock/annual']['failedCases']
g=r['targeted']['clock/gap-neutral']['failedCases']
wb={n:f for f,tests in r['fullSelections']['wb']['failedCases'].items() for n in tests}
assert len(set(a))==16 and len(wb)==13 and set(wb)<=set(a)
assert len(set(g))==9 and not set(a).intersection(g)
tap=(d/'proof/second/stitched.tap').read_text()
assert all(f'# {name} 0\n' in tap for name in ['fail','cancelled','skipped','todo'])
passed=re.findall('^ok ([0-9]+) - (.+)$',tap,re.M)
out=csv.writer(sys.stdout,lineterminator='\n')
out.writerow(['原选集','归属','原测试文件','原失败名','当前通过名','TAP序号'])
for old in a+g:
 title=old
 if old.startswith('冻结指纹真实复算'):title=old.replace('456/d583…、25/3c7f…','456 诊断、25 信号')
 if old.startswith('九、用户主筛'):title=old.replace('50–150 亿元','50–300 亿元偏好')
 matches=[i for i,n in passed if n==title]
 assert len(matches)==1,(old,title,matches)
 file=wb.get(old,'V6_BO/tests/'+(('overnight-gap-final-acceptance.test.js' if old.startswith('A') else 'overnight-gap-risk-evaluation.test.js') if old in g else 'wb129-strategy-pools.test.mjs'))
 assert title in Path(file).read_text()
 out.writerow(['clock/gap-neutral' if old in g else 'clock/annual','WB129原失败' if old in wb else '低开证据' if old in g else '总市值旧口径',file,old,title,matches[0]])
