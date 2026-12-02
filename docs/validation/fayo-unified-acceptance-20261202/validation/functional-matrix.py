"""Join exact action receipts to original IDs; fail if a cited TAP case did not pass."""
import csv
import gzip
import json
import re
import sys
from collections import Counter
from pathlib import Path

here = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parent
rows = list(csv.DictReader((here/'api-capabilities.tsv').open(), delimiter='\t'))
actions = json.loads((here/'functional-actions.json').read_text())
tap = gzip.decompress((here/'functional-original.tap.gz').read_bytes()).decode()
assert len(rows) == len({r['original_id'] for r in rows}) == 117
assert re.search(r'^# fail 0$', tap, re.M)
assert all(c['passed'] for c in actions['cases'].values())
# ID | scope | original test file and line containing substantive checks | passed TAP name prefix | specific result
links = """
quant|http|v6-studio-new-ui:73|isolated real HTTP serves prototypes|50 rows from the complete 250-candidate scan
matches|http|v6-studio-new-ui:77|isolated real HTTP serves prototypes|frozen full match pages follow scan; pinned retrieval stays read-only
auction|service|auction-resonance-read-isolation:66|viewer GET recomputes market research|two candidates with same-day unverified auction evidence, zero push or writes; HTTP close-boundary independently tested
intraday|service|intraday-strong-funds-integrity:56|intraday strong preserves real zero|native scanner differentiates missing funds, zero and signed positive/negative values; HTTP close-boundary separately exercised
wash|boundary|close-freeze-http:80|real desktop/mobile state and card APIs|closed session without captured wash data returns frozen/unavailable/canTrade=false; no positive in-session candidate proved
shortline|boundary|close-freeze-http:80|real desktop/mobile state and card APIs|closed session without captured shortline card cannot scan/allow trading; no positive shortline output checked here
preseal|http|close-freeze-http:95|real desktop/mobile state and card APIs|after-close read returns captured preclose items for same day without recomputation
indices|http|server-index-request-budget:37|real reference-index HTTP endpoint|four parsed prices from injected Tencent bytes, 100 vs 99, +1.01%, source time distinct from retrieval
authority.settle|http|research-live-http-isolated:63|V6_BO/tests/research-live-http-isolated.test.js|10 cash dividend added, cash 99005 and one posted corporate event on disposable account
pushLog|http|manual-note-http:32|native manual-note HTTP preserves|original request ID appears in projected private gateway receipt; receiver unconfirmed
revoke|http|auth-code-http-boundary:35|real isolated authorization HTTP refuses|revoking issuer removes one device and prevents a previously issued grant
authCode|http|auth-code-http-boundary:12|real isolated authorization HTTP expires|created short grant, redeemed at four minutes, refused at five and on reuse
redeem|http|auth-code-http-boundary:22|real isolated authorization HTTP expires|redeemed token has viewer role on original status route, repeated redemption denied
config|http|manual-note-http:20|native manual-note HTTP preserves|typed assistant config changes actual manual-notice admission
testPush|route|feishu-self-test-history:104|actual private self-test HTTP acceptance|original extracted handler and fake gateway accept once; log reports unconfirmed receiver
resetPassword|http|assistant-principal-http:82|native private confirmation saves owner|fixture proof resets original password, preserves established principal and channel binding
capture|http|factor-agent-http:91|research agent status and public factor|temporary curl supplied three daily rows, unit converted to 10000 shares
captureRead|http|factor-agent-http:94|research agent status and public factor|read original observation revision 1 with 3 rows and ending close 10.3
captureStatus|http|factor-agent-http:97|research agent status and public factor|read back one watch after capture, zero queued followups, canTrade false
sectorSaved|service|public-sector-research:48|explicit selections persist and automatically reuse|saved selected boards reused; repeated day remains one frozen day; separate native HTTP empty selection in factor-agent-http
sectorCapture|service|public-sector-research:45|explicit selections persist and automatically reuse|original capture archives selected mock upstream board data; no successful POST-specific business check here
sectorRelations|service|sector-relations-capture-bridge:180|IO and CLI reuse selected complete captures|original IO/CLI consumes two explicitly selected frozen sector histories; no successful POST-specific check here
newsEvidence|http|news-evidence-http:50|real server editor-only reads|CLI original and corrected news ledger retrieved through HTTP, old as-of result reproduces prior event
stockMemory|http|factor-agent-http:84|research agent status and public factor|read one persisted revision containing three bars, evaluated forward samples remain zero
publicContext|service|public-market-context:18|actual source field order/units|native provider parser derives flows and seal/break ratio from synthetic raw bytes; immutable archive tested separately, no positive HTTP assertion
linkedIntelligence|http|factor-agent-http:81|research agent status and public factor|worker saves memory; incomplete history keeps probability null, retrieved by symbol
strategy36Observe|service|research36-observation:12|existing observation derives timestamped|source-bound technical/fund fields in original observation compiler; extracted observe handler forwards includeFinancials; no complete POST through worker with mock sources
riskCenter|http|research-risk-center-http:58|risk center real HTTP is editor-only|synthetic holding loss triggers loss-critical support, riskScore null and trading prohibited
agentStatus|boundary|factor-agent-http:63|research agent status and public factor|unconfigured original agent, returns four catalog entries and cannot trade; inference unverified
publicFactors|boundary|factor-agent-http:69|research agent status and public factor|original worker handles incomplete symbol with all factor values null; positive four-factor computation not demonstrated here
adaptiveLatest|http|research-live-http-isolated:83|V6_BO/tests/research-live-http-isolated.test.js|read verified revision one clearly flagged simulated and stale
adaptiveRun|http|research-live-http-isolated:82|V6_BO/tests/research-live-http-isolated.test.js|65-session fixture produced historical simulated orders; A50 classified as index, cannot trade
learnRead|http|learning-status-http:34|real learning HTTP preserves raw outcomes|native counts partition invalid, backtest, posthoc and matured observations
learnRun|http|learning-status-http:40|real learning HTTP preserves raw outcomes|two synthetic outcomes matured through original operation; concurrent run prevented, source failure stays failed
runtimeRead|boundary|learning-runtime-http:50|runtime API protects native identity|no-probe read reports unconfigured and zero registry calls; model inference unverified
runtimeProbe|http|learning-runtime-http:62|runtime API protects native identity|one local tags request verifies registry only and inferenceVerified stays false
historyRefresh|service|historical-refresh:13|V6_BO/tests/historical-refresh.test.js|deduped two symbols produce 35 historical bars for one, explicit failure for other; no positive POST-specific assertion
breadth|service|eastmoney-market-snapshot:6|parses two complete pages|original parser computes up 2/down 1/flat 1 across two mocked market pages
liveMarket|service|live-market-research:13|one fetch classifies regime only|native one-fetch computation derives regime only with dated separate scores; no live provider sampled
decisionPipeline|service|decision-research-pipeline:5|end-to-end research preserves legacy|original pipeline retains candidate order/scores and blocks high-risk entry, release gate closed
""".strip().splitlines()
named = {}
for line in links:
    key, kind, loc, title, note = line.split('|')
    receipt = next((s for s in tap.splitlines() if re.match(r'^ok \d+ - ',s) and s.split(' - ',1)[1].startswith(title)), None)
    assert receipt, title
    name, num = loc.split(':')
    file = 'V6_BO/tests/'+name+'.test.js'
    named[key] = (kind, file+':'+num, receipt, note)
out=[]
for row in rows:
    key=row['original_id']
    old = ','.join(s for s in (row['this_run_original_test_receipt'],row['this_run_native_or_service_behavior']) if s)
    current=actions['cases'].get(key)
    if current:
        kind = 'boundary' if key in ('observedRegime','strategy36Evaluate') else 'http'
        loc='functional-actions.cjs'; receipt='functional-actions.json#'+key; note=current['scope']+' / '+json.dumps(current['details'],ensure_ascii=False,separators=(',',':'))
    elif key in named:
        kind,loc,receipt,note = named[key]; receipt='functional-original.tap.gz / '+receipt
    elif old:
        kind,loc,receipt,note='prior','api-capabilities.tsv',old,row['scope_or_open_gap']
    else:
        kind,loc,receipt,note='open','api-capabilities.tsv',row['this_run_transport_result'],'No selected successful business assertion, preserve gap'
    out.append((key,row['method'],row['contract'],kind,loc,receipt,note,old))
with (here/'functional-matrix.tsv').open('w') as fp:
    w=csv.writer(fp,delimiter='\t',lineterminator='\n');w.writerow(('id','method','route','scope','check','receipt','what_was_verified','previous_audit_receipt'));w.writerows(out)
print(dict(Counter(r[3] for r in out)), 'without new/prior receipt:', [r[0] for r in out if r[3]=='open'])
