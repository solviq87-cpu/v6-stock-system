#!/usr/bin/env python3
"""Validate/render the original DTL-80 acceptance projection; no market computation."""
from pathlib import Path
import argparse
import hashlib
import gzip
import json
import os
import subprocess
import sys
import tempfile
from urllib.parse import quote

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
DATA = HERE / 'acceptance-80.json'
DOC = HERE / 'ACCEPTANCE_80.md'
STATES = ['未开始', '执行中', '代码完成', '已合并', '已部署', '实际验收通过', '外部阻塞', '暂缓']

# Exact scope and independent review identities for this one reviewed whole.
WHOLE36_PROOF_LIMIT = '仅签原支持A股隔离/纸面模型中36.a–i九条规则模拟的共同能力：实际考虑T+1、限价、停牌、新股特殊边界、声明费用、声明滑点、容量，并按证券板型/日期/ST实际取规则或保守拒绝，存在非理想成交与受阻续持控制。继承各自准确既有执行证据，不新跑市场实验；不认证全证券撮合、真实历史状态/费用数据库、排队/实盘成交、真实收益或其他原研究条件。'
WHOLE36_REVIEW_BINDINGS = {'whole36Review': {'path': 'V6_BO/docs/validation/digital-twin-20261211/whole36-existing-proof-20261215/REVIEW.md', 'sha256': 'ff7fb5deb9dd5930cf0bb3891c2e1bf62db73ecb88f7715ba8ff3f38ebbf576f'}, 'independentReview': {'path': 'V6_BO/docs/validation/digital-twin-20261211/whole36-existing-proof-20261215/INDEPENDENT_SCOPE_REVIEW.md', 'sha256': 'f934e8f4715c3fc44528c665a58b52bb335125c7b344f1b2b57d0ae44394efc3'}}


def link(label, path):
    target = quote(os.path.relpath(REPO / path, HERE).replace(os.sep, '/'), safe='/._-')
    return '[' + label.replace('[', '\\[').replace(']', '\\]') + '](' + target + ')'


def cell(value):
    return str(value).replace('|', '\\|').replace('\n', '<br>')


def validate_current_continuation(data):
    current = data.get('currentContinuation20261212')
    if not current:
        return
    assert current['candidateCommit'] == '6e132233cdb176fc5436a4a0ab0f090166fad030'
    assert current['candidateMerged'] is False
    assert current['newMarketOrJsRunsByProjection'] == current['newOriginalConditionOrWholeAcceptances'] == 0
    assert len(data['evidenceCatalog']) == current['catalogAfter'] == current['catalogBefore'] + current['newCatalogReferences']
    for artifact in current['bindings']:
        target = (REPO / artifact['path']).resolve()
        assert target.is_relative_to(REPO.resolve())
        raw = target.read_bytes()
        assert len(raw) == artifact['bytes'] and hashlib.sha256(raw).hexdigest() == artifact['sha256'], artifact['path']
    public = json.loads((REPO / current['daily']['resultPath']).read_text(encoding='utf-8'))
    oracle = json.loads((REPO / current['daily']['independentPath']).read_text(encoding='utf-8'))
    public_raw = (REPO / current['daily']['resultPath']).read_bytes()
    assert oracle['resultBytes'] == len(public_raw) and oracle['resultSha256'] == hashlib.sha256(public_raw).hexdigest()
    assert oracle['resultFingerprint'] == public['resultFingerprint']
    assert oracle['numericComparisons'] == 3090 and oracle['mismatchCount'] == 0
    assert oracle['independentPredicateVerification'] is False
    assert oracle['inputRawSha256'] == public['source']['rawSha256'] == current['daily']['rawSha256']
    assert public['source']['status'] == 'observed-unverified' and public['source']['firstKnownAt'] == 1797048553144
    assert public['aggregate']['bars'] == 500 and public['aggregate']['december']['observedBars'] == 9
    assert public['aggregate']['availableLabels'] == 2461 and public['aggregate']['beyondProvidedLabels'] == 39
    assert [r['counts']['pass'] for r in public['summaries']] == [0, 20, 0, 123, 2]
    assert len(public['displayContract']['fields']) == 30
    assert all(public[key] is False for key in ['canTrade', 'canNotify', 'canTrain', 'rankingAuthorized', 'executionCertified', 'verifiedLive', 'productionWeightsChanged'])
    archive = current['archiveCapture']
    manifest_path = REPO / archive['manifestPath']
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    for artifact in manifest['files']:
        raw = (manifest_path.parent / artifact['path']).read_bytes()
        assert len(raw) == artifact['bytes'] and hashlib.sha256(raw).hexdigest() == artifact['sha256']
        if 'decodedSha256' in artifact:
            decoded = gzip.decompress(raw)
            assert len(decoded) == artifact['decodedBytes'] and hashlib.sha256(decoded).hexdigest() == artifact['decodedSha256']
    for stem, tests, passed, failed in [('before', 17, 0, 17), ('after-bundle-shared', 61, 61, 0), ('after-ops', 13, 13, 0)]:
        receipt = json.loads((manifest_path.parent / (stem + '-receipt.json')).read_text(encoding='utf-8'))
        for stream in ['stdout', 'stderr']:
            raw = gzip.decompress((manifest_path.parent / (stem + '.' + stream + '.log.gz')).read_bytes())
            assert hashlib.sha256(raw).hexdigest() == receipt[stream + 'Sha256']
            if stream == 'stdout':
                rows = raw.decode('utf-8').splitlines()
                assert all(('# ' + key + ' ' + str(n)) in rows for key, n in [('tests', tests), ('pass', passed), ('fail', failed), ('skipped', 0), ('cancelled', 0)])
    identity = json.loads((manifest_path.parent / 'final-identity.json').read_text(encoding='utf-8'))
    assert identity['files'] == archive['sourceIdentities'] and identity['after'] == archive['afterGroups']
    gates = json.loads((HERE / 'resume-20261212/stage-53078-gates.json').read_text(encoding='utf-8'))
    assert gates['head'] == '53078e8e09630d05d912536a9d34613717030727'
    assert gates['main']['tests'] == gates['main']['pass'] == 15558
    assert gates['browser']['conclusion'] == 'failure' and gates['merged'] is False
    assert gates['coverage']['smokeMissingBefore'] == 9 and gates['coverage']['smokeMissingAfter'] == 0
    assert gates['coverage']['secondAttempt'].startswith('success')
    # Private knowledge/calendar/watch counts are owner metadata only. No
    # private endpoint, historical Git reconstruction or old helper is invoked.


def validate_whole36_composition(audit, actual_conditions, approved, approved_whole, whole_item, descriptor):
    """One explicit reviewed whole-item delta; never auto-promote 9/9 checks.

    The original condition-acceptance chain stays unchanged. This finite mode
    permits only original36's separately reviewed composition of already signed
    executed evidence; it cannot add conditions or close any other whole item.
    """
    assert audit['mode'] == 'v6-whole36-existing-proof-composition'
    assert descriptor['path'] == 'V6_BO/docs/validation/digital-twin-20261211/whole36-existing-proof-20261215/audit.json'
    assert descriptor['newConditionCount'] == 0
    assert audit['newConditions'] == []
    assert audit['taskClosures'] == [36] and 36 not in approved_whole
    assert audit['wholeItemsAfter'] == sorted([*approved_whole, 36])
    assert audit['acceptedConditionsAfter'] == len(approved)
    assert audit['acceptanceBasis'] == 'existing-executed-evidence-composition'
    assert audit['newBusinessOrMarketExperiments'] == audit['newMarketComputations'] == 0
    assert audit['previousAuditsRewritten'] is False
    assert audit['proofLimit'] == WHOLE36_PROOF_LIMIT
    assert audit['proofLimit'] == audit['whole36Review']['proofLimit']
    assert whole_item['id'] == 36 and whole_item['title'] == '真实交易规则模拟'
    assert whole_item['wholeItemAccepted'] is True
    assert whole_item['wholeItemProofLimit'] == audit['proofLimit']
    assert whole_item['wholeItemAcceptance'] == descriptor
    ids = ['36.' + suffix for suffix in 'abcdefghi']
    assert all(key in approved and actual_conditions[key]['verification'] == '已验收' for key in ids)
    assert audit['sourceConditionProofs'] == [
        {key: actual_conditions[cid][key] for key in ['id', 'requirement', 'evidence', 'proofLimit']}
        for cid in ids]
    # Re-read the exact earliest preserved ledger bytes; the code-baseline
    # sourceSnapshot is not passed off as an original request archive.
    origin = audit['sourceRequirementOrigin']
    assert origin['commit'] == '3aa83231e91f747cfb5d57521b18e229425cad90'
    assert origin['rawSha256'] == 'ff84e1bb98d89d20d2b17e232188ace6a5224c7aa8a310337f55a97f4c1756ba'
    archive = 'V6_BO/docs/validation/digital-twin-20261211/whole36-existing-proof-20261215/original-ledger-3aa.json.gz'
    assert origin['path'] == archive
    binding = [row for row in audit['bindings'] if row['path'] == archive]
    assert len(binding) == 1
    compressed = (REPO / archive).read_bytes()
    assert len(compressed) == binding[0]['bytes'] and hashlib.sha256(compressed).hexdigest() == binding[0]['sha256']
    raw = gzip.decompress(compressed)
    assert len(raw) == origin['rawBytes'] and hashlib.sha256(raw).hexdigest() == origin['rawSha256']
    original = json.loads(raw)['items'][35]
    assert original['id'] == 36 and original['title'] == '真实交易规则模拟'
    assert [(c['id'], c['requirement']) for c in original['acceptanceConditions']] == [
        (cid, actual_conditions[cid]['requirement']) for cid in ids]
    for role in ['whole36Review', 'independentReview']:
        review = audit[role]
        assert {key: review[key] for key in ['path', 'sha256']} == WHOLE36_REVIEW_BINDINGS[role]
        assert sum(row['path'] == review['path'] and row['sha256'] == review['sha256']
                   for row in audit['bindings']) == 1
    assert audit['independentReview']['kind'] == 'independent-agent-source-scope-review'


# These four files changed after the pinned audit chain. Verify the
# candidate first, then feed the exact previous generation through every
# existing check, including older historical bindings. Never read Git at run time.
def owner_predecessor(path, raw, audit_sha, context):
    # The owner-only changes affect two queue sources from batch 34 and
    # two test fixtures already bound to the #1151 checkpoint. Only the
    # exact reviewed pairs can enter this additional link. The older
    # manifest, archive and per-audit checks below remain mandatory.
    if path in {
        'V6_BO/feishuq.js',
        'V6_BO/tests/similar-entity-and-risk-queue.test.js',
        'V6_BO/tests/full-server-isolated-smoke.js',
        'V6_BO/tests/helpers/worker-admission-fixture.js',
    }:
        directory = HERE / 'source-continuity-1151-owner'
        manifest = (directory / 'manifest.json').read_bytes()
        if hashlib.sha256(manifest).hexdigest() != 'e26a6f3d4200dccb95814aee6d2c9b9a35eac6416176ec3b1df0691e07a82728':
            raise ValueError('DTL owner continuity manifest changed')
        binding = json.loads(manifest)[path]
        identities = binding['audits'] if context == 'audit' else [binding['history']]
        if audit_sha not in identities or hashlib.sha256(raw).hexdigest() != binding['candidate']:
            raise ValueError('DTL owner candidate or audit changed: ' + path)
        packed = (directory / (Path(path).name + '.gz')).read_bytes()
        if hashlib.sha256(packed).hexdigest() != binding['archive']:
            raise ValueError('DTL owner source archive changed: ' + path)
        raw = gzip.decompress(packed)
        if hashlib.sha256(raw).hexdigest() != binding['base']:
            raise ValueError('DTL owner predecessor changed: ' + path)

    return raw


def integration_predecessor(path, raw, audit_sha):
    if path in ('V6_BO/src/core/learning-outcome-integrity.js', 'V6_BO/src/core/complete-workbench.js', 'V6_BO/src/core/factor-shadow-evolution.js'):
        raw = observation_predecessor(path, raw, audit_sha)
    # The owner, research, original #1151 and #1149 manifests are immutable.
    # Check the live input before handing the exact prior bytes to those checks.
    directory = HERE / 'source-continuity-1151-integration'
    manifest = (directory / 'manifest.json').read_bytes()
    if hashlib.sha256(manifest).hexdigest() != '6774fca7428ce711efb9687b19287e50c726b64eff12bfe75c47cdcb51d4b75f':
        raise ValueError('DTL integration continuity manifest changed')
    row = json.loads(manifest)[path]
    if audit_sha not in row['audits'] or hashlib.sha256(raw).hexdigest() != row['candidate']:
        raise ValueError('DTL integration candidate or audit changed: ' + path)
    packed = (directory / (Path(path).name + '.gz')).read_bytes()
    if hashlib.sha256(packed).hexdigest() != row['archive']:
        raise ValueError('DTL integration source archive changed: ' + path)
    prior = gzip.decompress(packed)
    if hashlib.sha256(prior).hexdigest() != row['base']:
        raise ValueError('DTL integration predecessor changed: ' + path)
    return prior


def research_predecessor(path, raw, audit_sha):
    # The current DTL74 injector, MD25 workbench, pairs and shadow review each
    # have a reviewed pre-change generation. Only the exact candidate
    # and the original audit identities can use these archived bytes.
    if path not in {
        'V6_BO/docs/validation/digital-twin-20261211/version-regression-probe.cjs',
        'V6_BO/src/core/research-interaction-workbench.js',
        'V6_BO/src/core/data-kind-paired-evidence.js',
        'V6_BO/src/core/factor-shadow-evolution.js',
    }:
        return raw
    if path in {'V6_BO/src/core/research-interaction-workbench.js',
                'V6_BO/src/core/data-kind-paired-evidence.js',
                'V6_BO/src/core/factor-shadow-evolution.js'}:
        raw = integration_predecessor(path, raw, audit_sha)
    directory = HERE / 'source-continuity-1151-research'
    manifest = (directory / 'manifest.json').read_bytes()
    if hashlib.sha256(manifest).hexdigest() != '0d6c3a90e37535455fc504daaabefa51080db0d2918e269ce9c2287287939809':
        raise ValueError('DTL research continuity manifest changed')
    binding = json.loads(manifest)[path]
    if audit_sha not in binding['audits'] or hashlib.sha256(raw).hexdigest() != binding['candidate']:
        raise ValueError('DTL research candidate or audit changed: ' + path)
    packed = (directory / (Path(path).name + '.gz')).read_bytes()
    if hashlib.sha256(packed).hexdigest() != binding['archive']:
        raise ValueError('DTL research source archive changed: ' + path)
    prior = gzip.decompress(packed)
    if hashlib.sha256(prior).hexdigest() != binding['base']:
        raise ValueError('DTL research predecessor changed: ' + path)
    return prior


def observation_predecessor(path, raw, audit_sha):
    # New closed-pool evidence must match its own reviewed implementation
    # before traversing the immutable integration and calendar checkpoints.
    directory = HERE / 'source-continuity-1151-observation'
    manifest = (directory / 'manifest.json').read_bytes()
    if hashlib.sha256(manifest).hexdigest() != '020ccde852ee92f7d975bfb10b63a038d7c4f64a3d4849999976f1e056699e9c':
        raise ValueError('DTL observed source manifest changed')
    for row in reversed(json.loads(manifest)[path]):
        if audit_sha not in row['audits'] or hashlib.sha256(raw).hexdigest() != row['candidate']:
            raise ValueError('DTL observed source or audit changed: ' + path)
        packed = (directory / (row['base'] + '.js.gz')).read_bytes()
        if hashlib.sha256(packed).hexdigest() != row['archive']:
            raise ValueError('DTL observed source archive changed: ' + path)
        raw = gzip.decompress(packed)
        if hashlib.sha256(raw).hexdigest() != row['base']:
            raise ValueError('DTL observed source predecessor changed: ' + path)
    return raw


def previous_generation(path, raw, audit_sha):
    if path == 'V6_BO/src/core/daily-pick-review.js':
        directory = HERE / 'source-continuity-1151-pick-day'
        manifest = (directory / 'manifest.json').read_bytes()
        if hashlib.sha256(manifest).hexdigest() != 'e42e1e16bf8f0a8b4fc08a529b2330566d5db7b5e0603ae1c4c6fc5ddc4c7d1d':
            raise ValueError('DTL pick date checkpoint changed')
        link = json.loads(manifest)[path]
        if audit_sha not in link['audits'] or hashlib.sha256(raw).hexdigest() != link['candidate']:
            raise ValueError('DTL pick date source or audit changed')
        previous = (directory / (link['base'] + '.js.gz')).read_bytes()
        if hashlib.sha256(previous).hexdigest() != link['archive']:
            raise ValueError('DTL pick date archive changed')
        raw = gzip.decompress(previous)
        if hashlib.sha256(raw).hexdigest() != link['base']:
            raise ValueError('DTL pick date predecessor changed')
        raw = observation_predecessor(path, raw, audit_sha)
    if path in ('V6_BO/src/core/complete-workbench.js', 'V6_BO/src/core/learning-outcome-integrity.js', 'V6_BO/src/core/observed-market-regime.js'):
        raw = integration_predecessor(path, raw, audit_sha)
    # Four independently reviewed source-time and original-receipt changes.
    # Verify each current file, its archived predecessor and the audit identity
    # before the unchanged #1151 and #1149 checks below.
    receipts = (HERE / 'source-continuity-1151-receipts' / 'manifest.json').read_bytes()
    if hashlib.sha256(receipts).hexdigest() != '9da0375f532f232eb2685cfe9405dfb8f11fb4a8d52ff68bde1e37190d0e82ed':
        raise ValueError('DTL source receipt manifest changed')
    record = json.loads(receipts).get(path)
    if record:
        if audit_sha not in record['audits'] or hashlib.sha256(raw).hexdigest() != record['candidate']:
            raise ValueError('DTL source receipt candidate or audit changed: ' + path)
        packed = (REPO / record['location']).read_bytes()
        if hashlib.sha256(packed).hexdigest() != record['archive']:
            raise ValueError('DTL source receipt archive changed: ' + path)
        raw = gzip.decompress(packed)
        if hashlib.sha256(raw).hexdigest() != record['base']:
            raise ValueError('DTL source receipt predecessor changed: ' + path)

    # Window identity fixes add a single predecessor. Require both this
    # exact candidate and the untouched #1151 checkpoint below, in order.
    if path == 'V6_BO/src/core/review-case-contract.js':
        directory = HERE / 'source-continuity-1151-review'
        manifest = (directory / 'manifest.json').read_bytes()
        if hashlib.sha256(manifest).hexdigest() != 'b68ed2278979da866f29123888969ca82edab1e1e21786fe15453b4e79045bb7':
            raise ValueError('DTL #1151 review continuity manifest changed')
        binding = json.loads(manifest)[path]
        if audit_sha not in binding['audits'] or hashlib.sha256(raw).hexdigest() != binding['candidate']:
            raise ValueError('DTL #1151 review candidate or audit changed: ' + path)
        packed = (directory / (Path(path).name + '.gz')).read_bytes()
        if hashlib.sha256(packed).hexdigest() != binding['archive']:
            raise ValueError('DTL #1151 review archive changed: ' + path)
        raw = gzip.decompress(packed)
        if hashlib.sha256(raw).hexdigest() != binding['base']:
            raise ValueError('DTL #1151 review predecessor changed: ' + path)
    raw = research_predecessor(path, raw, audit_sha)
    raw = owner_predecessor(path, raw, audit_sha, 'audit')
    # The cross-year calendar and delayed-label checks changed one #1151
    # source. Restore only its reviewed predecessor before verifying all
    # existing intermediate archives and the original signed audit below.
    if path == 'V6_BO/src/core/learning-outcome-integrity.js':
        directory = HERE / 'source-continuity-1151-calendar'
        manifest = (directory / 'manifest.json').read_bytes()
        if hashlib.sha256(manifest).hexdigest() != '58de4d5c82ef0efa918ce9b101cb4fc551c0e7e949a193eed09f383b83507d16':
            raise ValueError('DTL #1151 calendar continuity manifest changed')
        binding = json.loads(manifest)[path]
        if audit_sha not in binding['audits'] or hashlib.sha256(raw).hexdigest() != binding['candidate']:
            raise ValueError('DTL #1151 calendar candidate or audit changed: ' + path)
        packed = (directory / (Path(path).name + '.gz')).read_bytes()
        if hashlib.sha256(packed).hexdigest() != binding['archive']:
            raise ValueError('DTL #1151 calendar source archive changed: ' + path)
        raw = gzip.decompress(packed)
        if hashlib.sha256(raw).hexdigest() != binding['base']:
            raise ValueError('DTL #1151 calendar predecessor changed: ' + path)

    # The integrated candidate extends (never replaces) the #1149 binding.
    # Recover only the exact bytes expected at the previous checkpoint. This
    # verifies historical records, not acceptance of the new implementation.
    directory = HERE / 'source-continuity-1151'
    manifest = (directory / 'manifest.json').read_bytes()
    if hashlib.sha256(manifest).hexdigest() != '9092f2c422744c95122e6a164dd6ce8254bdcd68f0fc6135046dec271dce42a0':
        raise ValueError('DTL #1151 source continuity manifest changed')
    binding = json.loads(manifest).get(path)
    if binding:
        if audit_sha not in binding['audits'] or hashlib.sha256(raw).hexdigest() != binding['candidate']:
            raise ValueError('DTL #1151 candidate or audit changed: ' + path)
        packed = (directory / (Path(path).name + '.gz')).read_bytes()
        if hashlib.sha256(packed).hexdigest() != binding['archive']:
            raise ValueError('DTL #1151 source archive changed: ' + path)
        raw = gzip.decompress(packed)
        if hashlib.sha256(raw).hexdigest() != binding['base']:
            raise ValueError('DTL #1151 intermediate source changed: ' + path)

    if path not in {
        'V6_BO/public/nova/published-research-view.mjs',
        'V6_BO/src/core/complete-workbench.js',
        'V6_BO/src/core/factor-shadow-evolution.js',
        'V6_BO/src/core/learning-outcome-integrity.js',
    }:
        return raw
    directory = HERE / 'source-continuity-1149'
    manifest = (directory / 'manifest.json').read_bytes()
    if hashlib.sha256(manifest).hexdigest() != 'd46a4278b6442df4efe098d1d80e4f80b362ac5fe4013e88fb4ff03d6647fcb7':
        raise ValueError('DTL source continuity manifest changed')
    binding = json.loads(manifest)[path]
    if binding['audit'] != audit_sha or hashlib.sha256(raw).hexdigest() != binding['candidate']:
        raise ValueError('DTL candidate or audit changed: ' + path)
    packed = (directory / (Path(path).name + '.gz')).read_bytes()
    if hashlib.sha256(packed).hexdigest() != binding['archive']:
        raise ValueError('DTL source archive changed: ' + path)
    original = gzip.decompress(packed)
    if hashlib.sha256(original).hexdigest() != binding['base']:
        raise ValueError('DTL intermediate source changed: ' + path)
    return original


def validate(data, projection_only=False):
    validate_current_continuation(data)
    assert data['originalItemCount'] == 80
    assert sum(len(row['acceptanceConditions']) for row in data['items']) == 452
    assert data['canonicalLedger'] == 'https://github.com/solviq87-cpu/v6-stock-system/issues/168'
    assert data['newProjectCreated'] is False
    assert data['original182AndRadarDenominatorsChanged'] is False
    assert data['taskStates'] == STATES
    assert [row['id'] for row in data['items']] == list(range(1, 81))
    resumed = data.get('resume20261212')
    if resumed:
        # Only hash already saved receipts. Do not introduce historical Git
        # reads outside the offline object pack, or replay the preserved group.
        requirements = [(row['id'], c['id'], c['requirement'])
                        for row in data['items'] for c in row['acceptanceConditions']]
        fingerprint = hashlib.sha256(json.dumps(requirements, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()
        assert fingerprint == resumed['requirementsFingerprint']
        # The original 35/[01] are an immutable historical checkpoint, not a
        # permanent ceiling on later user-authorized, evidenced acceptance.
        accepted = [c['id'] for row in data['items'] for c in row['acceptanceConditions']
                    if c['verification'] == '已验收']
        whole = [row['id'] for row in data['items'] if row['wholeItemAccepted']]
        delta = data.get('capabilityAcceptance20261212')
        if delta:
            actual_conditions = {c['id']: c for row in data['items'] for c in row['acceptanceConditions']}
            approved = list(resumed['preservedAcceptedConditionIds'])
            approved_whole = list(resumed['preservedWholeItemIds'])
            parent_digest = None
            # Append explicit reviewed deltas; never rewrite the first 35 or
            # the already signed 44-condition audit to accommodate new work.
            for descriptor in [delta, *data.get('capabilityAcceptanceFollowups20261212', [])]:
                audit_raw = (REPO / descriptor['path']).read_bytes()
                assert hashlib.sha256(audit_raw).hexdigest() == descriptor['sha256']
                audit = json.loads(audit_raw)
                assert audit['originalItems'] == 80 and audit['originalConditions'] == 452
                assert audit['requirementsFingerprint'] == fingerprint
                assert audit['preservedAcceptedConditionIds'] == approved
                assert audit['preservedWholeItemIds'] == approved_whole
                if parent_digest is not None:
                    assert audit['parentAuditSha256'] == parent_digest
                additions = audit['newConditions']
                ids = {r['id'] for r in additions}
                if audit.get('mode') == 'v6-whole36-existing-proof-composition':
                    assert descriptor['newConditionCount'] == 0
                    validate_whole36_composition(audit, actual_conditions, approved, approved_whole, data['items'][35], descriptor)
                else:
                    assert additions and len(ids) == len(additions) and not ids.intersection(approved)
                for record in additions:
                    condition = actual_conditions[record['id']]
                    assert condition['verification'] == '已验收'
                    assert condition['requirement'] == record['requirement']
                    assert condition['evidence'] == record['evidence'] and condition['proofLimit'] == record['proofLimit']
                    assert record['evidence'] and record['proofLimit'] and record['artifactPaths']
                union = set(approved) | ids
                approved = [key for key in actual_conditions if key in union]
                assert len(approved) == audit['acceptedConditionsAfter']
                assert set(approved_whole).issubset(audit['wholeItemsAfter'])
                approved_whole = audit['wholeItemsAfter']
                for artifact in audit['bindings']:
                    target = (REPO / artifact['path']).resolve()
                    assert target.is_relative_to(REPO.resolve())
                    raw = previous_generation(artifact['path'], target.read_bytes(), descriptor['sha256'])
                    if len(raw) != artifact['bytes'] or hashlib.sha256(raw).hexdigest() != artifact['sha256']:
                        # A later additive consumer does not rewrite the old audit.
                        # Match its exact original bytes AND pin the current file;
                        # no generic skip, historical Git read, or relaxed digest.
                        # Additive-consumer source history manifests, one per
                        # signed file changed after its audit batches. Each
                        # pins the exact original bytes and the current file;
                        # the audit count is fixed per file, never generic.
                        history_specs = {
                            'V6_BO/src/core/research-interaction-workbench.js':
                                ('historicalInteractionWorkbenchBindings20261217', 1),
                            'V6_BO/src/core/learning-outcome-integrity.js':
                                ('historicalLearningOutcomeIntegrityBindings20261215', 1),
                            'V6_BO/src/core/research-workspace-store.js':
                                ('historicalWorkspaceStoreBindings20261215', 2),
                            'V6_BO/src/core/daily-pick-review.js':
                                ('historicalDailyPickReviewBindings20261213', 3),
                            'V6_BO/src/core/pick-review-diagnostics.js':
                                ('historicalDiagnosticsBindings20261213', 2),
                            'V6_BO/src/core/review-case-contract.js':
                                ('historicalReviewCaseBindings20261214', 1),
                            'V6_BO/tests/review-case-contract.test.js':
                                ('historicalReviewCaseTestBindings20261214', 1),
                            'V6_BO/src/core/complete-workbench.js':
                                ('historicalCompleteWorkbenchBindings20261214', 1),
                            'V6_BO/src/core/similar-entity-query.js':
                                ('historicalSimilarEntityQueryBindings20261214', 1),
                            'V6_BO/src/core/evolution-research-statistics.js':
                                ('historicalEvolutionResearchStatisticsBindings20261215', 1),
                            'V6_BO/src/core/factor-daily-research-cycle.js':
                                ('historicalOriginalScopeMarketCycleBindings20261215', 1),
                            'V6_BO/src/core/final-evaluation-evidence.js':
                                ('historicalFinalEvaluationEvidenceBindings20261214', 1),
                            'V6_BO/src/core/final-evaluation-artifacts.js':
                                ('historicalFinalEvaluationArtifactsBindings20261215', 1),
                            'V6_BO/tests/dtl-final-evaluation-consumer.test.js':
                                ('historicalFinalEvaluationConsumerTestBindings20261215', 1),
                        }
                        if artifact['path'] in history_specs:
                            spec_key, audit_count = history_specs[artifact['path']]
                            spec = data[spec_key]
                            manifest_path = (REPO / spec['path']).resolve()
                            assert manifest_path.is_relative_to(REPO.resolve())
                            manifest_raw = manifest_path.read_bytes()
                            assert hashlib.sha256(manifest_raw).hexdigest() == spec['sha256']
                            entry = json.loads(manifest_raw)
                            assert entry['path'] == artifact['path']
                            assert len(entry['audits']) == audit_count
                            assert entry['audits'].count({'path': descriptor['path'], 'sha256': hashlib.sha256(audit_raw).hexdigest()}) == 1
                        else:
                            spec = data['historicalSourceBindings20261213']
                            manifest_raw = (REPO / spec['path']).read_bytes()
                            assert hashlib.sha256(manifest_raw).hexdigest() == spec['sha256']
                            saved = json.loads(manifest_raw)
                            assert descriptor['path'] == saved['auditPath']
                            assert hashlib.sha256(audit_raw).hexdigest() == saved['auditSha256']
                            entries = [x for x in saved['rows'] if x['path'] == artifact['path']]
                            assert len(entries) == 1 and len(saved['rows']) == 3
                            entry = entries[0]
                        assert entry['current'] == {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
                        archive_path = (REPO / entry['archive']).resolve()
                        assert archive_path.is_relative_to(REPO.resolve())
                        compressed = archive_path.read_bytes()
                        assert entry['compressed'] == {'bytes': len(compressed), 'sha256': hashlib.sha256(compressed).hexdigest()}
                        # 'identity' archives store the original UTF-8 source
                        # verbatim; anything else must be the pinned gzip.
                        raw = compressed if entry.get('archiveEncoding') == 'identity' else gzip.decompress(compressed)
                        assert entry['original'] == {'bytes': artifact['bytes'], 'sha256': artifact['sha256']}
                    assert len(raw) == artifact['bytes'] and hashlib.sha256(raw).hexdigest() == artifact['sha256']
                for record in audit['retainedIncomplete']:
                    # This is the gap at that audit's own cutoff. A later
                    # evidenced delta may close it without rewriting history.
                    assert record['id'] in actual_conditions and record['id'] not in approved and record['remainingCondition']
                parent_digest = descriptor['sha256']
            assert accepted == approved and whole == approved_whole
        else:
            assert accepted == resumed['preservedAcceptedConditionIds']
            assert whole == resumed['preservedWholeItemIds'] == [1]
        assert len(resumed['preservedAcceptedConditionIds']) == 35 and resumed['newWholeOrConditionAcceptances'] == 0
        assert len(data['evidenceCatalog']) == resumed['catalogAfter'] == resumed['catalogBefore'] + resumed['newCatalogReferences']
        for artifact in resumed['bindings']:
            target = (REPO / artifact['path']).resolve()
            assert target.is_relative_to(REPO.resolve())
            raw = target.read_bytes()
            assert len(raw) == artifact['bytes'] and hashlib.sha256(raw).hexdigest() == artifact['sha256']
        assert resumed['consumer']['views'] == 4 and resumed['consumer']['additionalSealedStudies'] == 3
        assert resumed['consumer']['actualNewMarketRunsByThisProjection'] == 0
        cycle = resumed['sourceFaultCycle']
        assert cycle['originalPhases'] == 7 and cycle['childExitCode'] == 0
        assert cycle['originalCheckerPassed'] is False and cycle['wholeOriginal63Or24Accepted'] is False
        assert resumed['newDataOwnerReport']['old120ArtifactsRewritten'] is False
        assert resumed['sourceObservation']['acceptedDevStillOmitsAnalysis'] is True
    if data.get('integration1010'):
        record = data['integration1010']
        raw = (REPO / record['receiptPath']).read_bytes()
        assert hashlib.sha256(raw).hexdigest() == record['receiptSha256']
        proof = json.loads(raw)
        assert proof['headTree'] == proof['localMergePreviewTree'] == proof['actualMergedTree']
        assert len(proof['checks']) == 28
        assert all(c['headSha'] == proof['headSha'] and c['status'] == 'completed' and c['conclusion'] == 'success' for c in proof['checks'])
        assert proof['backend']['tests'] == proof['backend']['passed'] == 15331
        assert proof['backend']['failed'] == proof['backend']['cancelled'] == proof['backend']['skipped'] == 0
        assert record['productionDeployed'] is False and record['wholeOriginal80Accepted'] is False
    if data.get('notificationLayersInheritance'):
        layer = data['notificationLayersInheritance']
        assert hashlib.sha256((REPO / layer['path']).read_bytes()).hexdigest() == layer['sha256']
        assert hashlib.sha256((REPO / layer['verifierPath']).read_bytes()).hexdigest() == layer['verifierSha256']
        parsed = json.loads((REPO / layer['path']).read_text(encoding='utf-8'))
        assert parsed['frozenCommit'] == layer['frozenCommit']
        assert parsed['inheritedPassLineCount'] == layer['inheritedPassLines'] == 67
        assert layer['newJsOrQueueRuns'] == 0 and layer['realReceiverConfirmed'] is False
        if not projection_only:
            subprocess.run(['python3', str(REPO / layer['verifierPath']), '--check'], cwd=REPO, check=True, capture_output=True, text=True)
    evidence = {row['id']: row for row in data['evidenceCatalog']}
    assert len(evidence) == len(data['evidenceCatalog'])
    paths = set()
    for row in data['items']:
        assert row['originalNumber'] == f"{row['id']:02d}"
        assert row['taskState'] in STATES
        assert row['title'] and row['engineeringStatus'] and row['experimentStatus']
        assert row['dataStatus']['status'] and row['dataStatus']['scope']
        assert isinstance(row['dataStatus']['blocksAll80'], bool)
        assert row['sourceAssets'] and row['knownLimits'] and row['nextExecutable']
        conditions = row['acceptanceConditions']
        assert conditions
        assert [c['id'] for c in conditions] == [f"{row['id']:02d}.{chr(97+i)}" for i in range(len(conditions))]
        assert len({c['requirement'] for c in conditions}) == len(conditions)
        for condition in conditions:
            assert condition['requirement'] and condition['verification']
            if condition['verification'] == '已验收':
                assert condition['evidence'] and condition.get('proofLimit')
            assert all(ref in evidence for ref in condition['evidence'])
        if row['wholeItemAccepted']:
            assert all(c['verification'] == '已验收' and c['evidence'] for c in conditions)
        assert all(ref in evidence for ref in row['evidence'])
        for blocker in row['externalBlockers']:
            assert all(blocker[k] for k in ['reason', 'owner', 'releaseCondition', 'blocks'])
        paths.update(row['sourceAssets'])
    for item in data['knownData']:
        paths.update(item['paths'])
    for item in data['evidenceCatalog']:
        if 'path' in item:
            paths.add(item['path'])
    for path in paths:
        absolute = (REPO / path).resolve()
        assert absolute.is_relative_to(REPO.resolve()), path
        assert absolute.is_file(), 'Missing asset: ' + path
    # Original long enumerations must remain explicit rather than reduced to a tick.
    assert len(data['items'][5]['acceptanceConditions']) == 12  # 11 business stages + classification
    assert len(data['items'][51]['acceptanceConditions']) == 6  # five horizons + maturity
    assert len(data['items'][79]['acceptanceConditions']) == 16  # 15 outputs + real execution/evidence
    if projection_only:
        # Explicit non-authoritative maintenance mode. Default CI continues
        # through every unchanged historical binding/helper below.
        return len(paths)
    completed = data['pendingExperiment']['results']
    assert completed is None or isinstance(completed, dict)
    if completed is not None:
        # Validate immutable receipt bindings only; never rerun the market study here.
        actual = json.loads((HERE / 'capacity-result.json').read_text(encoding='utf-8'))
        assert completed['cells'] == actual['cells']
        assert completed['classification'] == actual['classification']
        assert completed['calculatedAt'] == actual['calculatedAt']
        recorded = json.loads((HERE / 'capacity-independent.json').read_text(encoding='utf-8'))
        run = json.loads((HERE / 'capacity-run-receipt.json').read_text(encoding='utf-8'))
        assert completed['independentVerification']['resultSha256'] == recorded['resultSha256']
        assert hashlib.sha256((HERE / 'capacity-result.json').read_bytes()).hexdigest() == recorded['resultSha256']
        assert run['files']['capacity-result.json'] == recorded['resultSha256']
        assert hashlib.sha256((HERE / 'capacity-independent.json').read_bytes()).hexdigest() == run['files']['capacity-independent.json']
    synthetic = data.get('completedSyntheticExperiments')
    if synthetic:
        scan = synthetic['scanPressure']
        manifest = json.loads((REPO / scan['summaryPath']).read_text(encoding='utf-8'))
        assert hashlib.sha256((REPO / scan['summaryPath']).read_bytes()).hexdigest() == scan['summarySha256']
        driver_hash = hashlib.sha256((HERE / 'scan-pressure.cjs').read_bytes()).hexdigest()
        if driver_hash != manifest['plan']['driverSha256']:
            # A later wording-only driver is not the program that produced the old measurements.
            revision = json.loads((HERE / 'scan-pressure-render-revision.json').read_text(encoding='utf-8'))
            preserved = revision['preservedDriver']
            archive = (HERE / preserved['archive']).read_bytes()
            assert hashlib.sha256(archive).hexdigest() == preserved['compressedSha256']
            assert hashlib.sha256(gzip.decompress(archive)).hexdigest() == preserved['uncompressedSha256'] == manifest['plan']['driverSha256']
            assert driver_hash == revision['currentDriver']['sha256']
            assert revision['currentDriver']['runtimeBenchmarkExecuted'] is False
            for name, expected in revision['preservedEvidenceHashes'].items():
                assert hashlib.sha256((HERE / name).read_bytes()).hexdigest() == expected
        assert scan['replication'] == manifest['replication']
        assert len(scan['records']) == len(manifest['records']) == 8
        for projected, recorded in zip(scan['records'], manifest['records']):
            actual = json.loads((REPO / projected['path']).read_text(encoding='utf-8'))
            assert hashlib.sha256((REPO / projected['path']).read_bytes()).hexdigest() == recorded['sha256'] == projected['sha256']
            assert projected['state'] == actual['state'] == recorded['state']
            assert projected['scanElapsedMs'] == actual['metrics']['scanElapsedMs']
            assert projected['sampledMaxRssKiB'] == actual['metrics']['maxRssKiB']
            assert projected['eligible'] == actual['counts']['eligible']
        contamination = synthetic['contamination']
        actual = json.loads((REPO / contamination['resultPath']).read_text(encoding='utf-8'))
        receipt = json.loads((REPO / contamination['runReceiptPath']).read_text(encoding='utf-8'))
        assert hashlib.sha256((REPO / contamination['resultPath']).read_bytes()).hexdigest() == contamination['resultFileSha256'] == receipt['resultFileSha256']
        assert hashlib.sha256((REPO / contamination['runReceiptPath']).read_bytes()).hexdigest() == contamination['runReceiptSha256']
        assert actual['resultSha256'] == contamination['resultBodyFingerprint'] == json.loads(receipt['stdout'])['resultSha256']
        assert len(actual['cases']) == contamination['protocolCases'] == 15
        assert len(actual['unexpectedExceptions']) == contamination['unexpectedExceptions'] == 0
        assert hashlib.sha256((HERE / 'DATA_CONTAMINATION-guarded.md').read_bytes()).hexdigest() == receipt['reportFileSha256']
        revision = json.loads((HERE / 'data-contamination-tool-revision.json').read_text(encoding='utf-8'))
        assert hashlib.sha256((HERE / 'data-contamination-study.cjs').read_bytes()).hexdigest() == revision['currentScriptSha256'] == actual['scriptSha256'] == receipt['scriptSha256']
        archived = (HERE / revision['originalScriptArchive']).read_bytes()
        assert hashlib.sha256(archived).hexdigest() == revision['originalScriptArchiveSha256']
        assert hashlib.sha256(gzip.decompress(archived)).hexdigest() == revision['originalScriptSha256']
        for key, digest in [('oldResultFile', 'oldResultSha256'), ('oldRunReceiptFile', 'oldReceiptSha256')]:
            assert hashlib.sha256((HERE / revision[key]).read_bytes()).hexdigest() == revision[digest]
    descriptive = data.get('completedDescriptiveExperiments')
    if descriptive:
        index = descriptive['indexDivergence']
        actual = json.loads((REPO / index['resultPath']).read_text(encoding='utf-8'))
        independent = json.loads((REPO / index['independentReceiptPath']).read_text(encoding='utf-8'))
        receipt = json.loads((HERE / 'index-divergence-run-receipt.json').read_text(encoding='utf-8'))
        for name, expected in receipt['files'].items():
            assert hashlib.sha256((HERE / name).read_bytes()).hexdigest() == expected
        assert hashlib.sha256((REPO / index['resultPath']).read_bytes()).hexdigest() == index['resultSha256'] == independent['resultSha256']
        assert actual['resultFingerprint'] == index['resultFingerprint'] == independent['resultFingerprint']
        assert index['directionSummary'] == actual['computed']['directionSummary']
        assert index['mismatchCount'] == independent['mismatchCount'] == 0
        assert index['indexDataLayer'] == actual['source']['indices']['dataLayer'] == 'derived-context-not-raw-revalidated'
        assert index['decemberObservations'] == actual['sample']['decemberObservations'] == 0
        assert hashlib.sha256((REPO / actual['method']['reusedHelper']).read_bytes()).hexdigest() == actual['method']['helperSha256']
    version = data.get('versionReconstruction')
    if version:
        receipt = json.loads((REPO / version['receiptPath']).read_text(encoding='utf-8'))
        check = json.loads((REPO / version['checkPath']).read_text(encoding='utf-8'))
        for path_key, hash_key in [('receiptPath', 'receiptSha256'), ('checkPath', 'checkSha256')]:
            assert hashlib.sha256((REPO / version[path_key]).read_bytes()).hexdigest() == version[hash_key]
        for name, expected in check['files'].items():
            historical_doc = version.get('historicalMutableDocuments', {}).get(name)
            if historical_doc:
                # RUNBOOK is an evolving continuation index, not an immutable
                # runtime result. Preserve the old receipt's exact Git bytes.
                assert name == 'RUNBOOK.md' and historical_doc['sha256'] == expected
                raw = subprocess.check_output(['git', 'show', historical_doc['commit'] + ':' + str((HERE / name).relative_to(REPO))], cwd=REPO)
            else:
                raw = (HERE / name).read_bytes()
            assert hashlib.sha256(raw).hexdigest() == expected
        for key in ['sourceBaseCommit', 'sourceFiles', 'sourceBytes', 'sourceFingerprint']:
            assert version[key] == receipt[key]
        assert check['sourceFingerprint'] == version['sourceFingerprint']
        assert check['exitCode'] == 0 and check['marketComputationsExecuted'] == 0
    golden = data.get('goldenScenarioRegression')
    if golden:
        receipt = json.loads((REPO / golden['receiptPath']).read_text(encoding='utf-8'))
        assert hashlib.sha256((REPO / golden['receiptPath']).read_bytes()).hexdigest() == golden['receiptSha256']
        for key, path in [('test', REPO / golden['testPath']), ('driver', HERE / 'scan-pressure.cjs'), ('testOutput', REPO / golden['outputPath'])]:
            assert hashlib.sha256(path.read_bytes()).hexdigest() == receipt['hashes'][key]
        assert receipt['exitCode'] == 0 and receipt['performanceAssertions'] is False
        assert golden['outputFormat'] == receipt['outputFormat']
        assert 'tests/*.test.js' in (REPO / golden['automaticDiscoveryPath']).read_text(encoding='utf-8')
    archived = data.get('archivedDecisionProjection')
    if archived:
        actual = json.loads((REPO / archived['resultPath']).read_text(encoding='utf-8'))
        receipt = json.loads((REPO / archived['receiptPath']).read_text(encoding='utf-8'))
        for path_key, hash_key in [('resultPath', 'resultSha256'), ('receiptPath', 'receiptSha256')]:
            assert hashlib.sha256((REPO / archived[path_key]).read_bytes()).hexdigest() == archived[hash_key]
        for artifact in receipt['artifacts']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        assert actual['method']['scriptSha256'] == hashlib.sha256((HERE / 'archived-decisions.py').read_bytes()).hexdigest()
        source = actual['source']
        compressed = (REPO / source['archivePath']).read_bytes()
        assert hashlib.sha256(compressed).hexdigest() == source['compressedSha256'] == receipt['source']['compressedSha256']
        raw = gzip.decompress(compressed)
        assert len(raw) == source['originalBytes']
        assert hashlib.sha256(raw).hexdigest() == source['uncompressedSha256'] == receipt['source']['uncompressedSha256']
        assert hashlib.sha256((REPO / 'docs/validation/fayo-intelligence-quality-20261130/live-intake/ARCHIVE_INDEX.json').read_bytes()).hexdigest() == source['archiveIndexSha256']
        original = json.loads(raw)['data']
        assert actual['originalConditionRows'] == original['conditions']
        assert source['codeVersion'] == original['codeVersion']
        assert actual['evaluationContinuation']['legacyProtocol'] == original['evaluationProtocol']
        assert archived['conditionCounts'] == actual['conditionCounts']
        assert archived['groups'] == actual['groups']
        assert archived['familyVerdicts'] == [row['verdict'] for row in actual['familyVerdicts']]
        assert archived['fourSampleClasses'] == actual['fourSampleClasses']
        assert archived['legacyHorizons'] == actual['evaluationContinuation']['legacyProtocol']['specification']['horizons']
        assert archived['requiredHorizons'] == actual['evaluationContinuation']['requiredHorizons']
        assert archived['strategyOrMarketRecomputed'] is actual['strategyOrMarketRecomputed'] is False
        assert receipt['exitCode'] == 0
    later = data.get('postIntegrationEvidence')
    if later:
        for artifact in later['bindings']:
            absolute = (REPO / artifact['path']).resolve()
            assert absolute.is_relative_to(REPO.resolve()) and absolute.is_file()
            raw = absolute.read_bytes()
            if hashlib.sha256(raw).hexdigest() != artifact['sha256']:
                # #1070 62.f changed feishuq.js after the #1016 binding.
                # Same rule as the audit source-history manifests: exact
                # original bytes archived and pinned, current bytes pinned,
                # the historical binding itself never rewritten.
                assert artifact['path'] == 'V6_BO/feishuq.js', artifact['path']
                spec = data['historicalFeishuqBindings20261213']
                manifest_raw = (REPO / spec['path']).read_bytes()
                assert hashlib.sha256(manifest_raw).hexdigest() == spec['sha256']
                entry = json.loads(manifest_raw)
                assert entry['path'] == artifact['path']
                raw = owner_predecessor(artifact['path'], raw, spec['sha256'], 'history')
                assert entry['current'] == {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
                archived = (REPO / entry['archive']).read_bytes()
                assert entry['archiveEncoding'] == 'identity'
                assert entry['original'] == {'bytes': len(archived), 'sha256': hashlib.sha256(archived).hexdigest()}
                assert entry['original']['sha256'] == artifact['sha256']
        ci = json.loads((HERE / 'integration-1016-merged.json').read_text(encoding='utf-8'))
        assert len(ci['checks']) == later['integration']['checks'] == 42
        assert all(check['status'] == 'completed' and check['conclusion'] == 'success' for check in ci['checks'])
        assert ci['headTree'] == ci['mergePreviewTree'] == ci['mergedTree']
        assert ci['backend']['passed'] == later['integration']['backendPassed'] == 15334
        assert ci['backend']['failed'] == ci['backend']['cancelled'] == ci['backend']['skipped'] == 0
        for ref in [ci['headSha'], ci['mergedCommit']]:
            tree = subprocess.check_output(['git', 'rev-parse', ref + '^{tree}'], cwd=REPO, text=True).strip()
            assert tree == ci['mergedTree']
        limit_receipt = json.loads((HERE / 'scan-limit-baseline-receipt.json').read_text(encoding='utf-8'))
        for artifact in limit_receipt['artifacts']:
            payload = (HERE / artifact['path']).read_bytes()
            assert len(payload) == artifact['bytes'] and hashlib.sha256(payload).hexdigest() == artifact['sha256']
        limit = json.loads((HERE / 'scan-limit-baseline-result.json').read_text(encoding='utf-8'))
        assert len(limit['cases']) == limit_receipt['measurementChildCount'] == 1
        assert limit_receipt['recoveryProbeRun'] is later['scan9000']['recoveryProbeRun'] is False
        complete = next(event for event in limit['cases'][0]['events'] if event['stage'] == 'completed')
        assert complete['scanElapsedMs'] == later['scan9000']['scanElapsedMs']
        assert complete['counts']['eligible'] == later['scan9000']['eligible'] == 0
        assert limit['cases'][0]['maxRssKiBWholeChildAtExit'] == later['scan9000']['postExitMaxRssKiB']
        assert limit_receipt['preservedVerificationFailure']['error'] == 'AssertionError'
        flood = json.loads((HERE / 'notification-flood-baseline.json').read_text(encoding='utf-8'))
        independent = json.loads((HERE / 'notification-flood-independent.json').read_text(encoding='utf-8'))
        receipt = json.loads((HERE / 'notification-flood-run-receipt.json').read_text(encoding='utf-8'))
        publication = json.loads((HERE / 'notification-flood-publication.json').read_text(encoding='utf-8'))
        for name, expected in publication['files'].items():
            assert hashlib.sha256((HERE / name).read_bytes()).hexdigest() == expected
        result_sha = hashlib.sha256((HERE / 'notification-flood-baseline.json').read_bytes()).hexdigest()
        assert result_sha == independent['resultSha256'] == receipt['resultFileSha256']
        assert flood['resultFingerprint'] == independent['resultFingerprint'] == later['notificationFlood']['resultFingerprint']
        assert receipt['scriptSha256'] == flood['driverSha256'] == hashlib.sha256((HERE / 'notification-flood.cjs').read_bytes()).hexdigest()
        assert independent['mismatchCount'] == later['notificationFlood']['independentMismatches'] == 0
        assert independent['caseChecks'] == later['notificationFlood']['dispositions']
        assert publication['queueSimulationsExecuted'] == 0 and receipt['exitCode'] == 0
        assert later['notificationFlood']['protocol'] == flood['protocol']
        assert len(later['notificationFlood']['records']) == len(flood['records']) == independent['checkedCases'] == 5
        for projected, actual in zip(later['notificationFlood']['records'], flood['records']):
            assert projected == {key: actual[key] for key in projected}
        # These two existing helpers only verify hashes and read local Git source.
        # No Node, pressure workloads, fault injection or network are invoked.
        for helper in ['inherited-controls.py', 'inherited-crash-context.py']:
            proc = subprocess.run([sys.executable, str(HERE / helper), '--check'], cwd=REPO, text=True, capture_output=True)
            assert proc.returncode == 0, helper + ': ' + proc.stderr
            assert json.loads(proc.stdout)['verified'] is True
    integrity_regression = data.get('evidenceIntegrityRegression')
    if integrity_regression:
        for artifact in integrity_regression['bindings']:
            # The original regression receipt describes its historical test
            # source. A later preparation fix must not rewrite that receipt.
            if artifact['path'] == 'V6_BO/tests/dtl-evidence-integrity.test.js':
                raw = subprocess.check_output(['git', 'show', integrity_regression['targetStageSourceCommit'] + ':' + artifact['path']], cwd=REPO)
            else:
                raw = (REPO / artifact['path']).read_bytes()
            assert hashlib.sha256(raw).hexdigest() == artifact['sha256']
        receipt = json.loads((HERE / 'evidence-integrity-regression-receipt.json').read_text())
        assert receipt['exitCode'] == 0 and receipt['marketOrPressureRuns'] == 0
        for name, expected in [('check_acceptance_80.py', receipt['validatorSha256']), ('acceptance-80.json', receipt['inputProjectionSha256'])]:
            raw = subprocess.check_output(['git', 'show', integrity_regression['targetStageSourceCommit'] + ':' + str((HERE / name).relative_to(REPO))], cwd=REPO)
            assert hashlib.sha256(raw).hexdigest() == expected
        for field in ['stdout', 'stderr']:
            assert hashlib.sha256((REPO / receipt[field]['path']).read_bytes()).hexdigest() == receipt[field]['sha256']
    native_positive = data.get('nativePositiveLoadEvidence')
    if native_positive:
        for artifact in native_positive['bindings']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        proc = subprocess.run([sys.executable, str(HERE / 'check-native-positive-pressure.py')], cwd=REPO, capture_output=True, text=True)
        assert proc.returncode == 0, proc.stderr
        proof = json.loads(proc.stdout)
        assert proof['originalExit'] == 1 and proof['fixedExit'] == 0 and proof['fixedSyntheticNativePass'] == 5000
        assert proof['newNativeScans'] == 0 and proof['productionAdmissionCertified'] is False
    compound = data.get('compoundWorkerEvidence')
    if compound:
        for artifact in compound['bindings']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        # These tools verify the exact worker fixtures they ran against.
        # Preserve both pinned tools, running their original --check in an
        # isolated tree with the receipt's original fixture bytes.
        receipt_raw = (HERE / 'compound-worker-fixed-run-receipt.json').read_bytes()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = root / HERE.relative_to(REPO)
            folder.mkdir(parents=True)
            for file in HERE.glob('compound-*'):
                if file.is_file():
                    (folder / file.name).write_bytes(file.read_bytes())
            for entry in json.loads(receipt_raw)['artifacts']:
                origin = (REPO / entry['path']).resolve()
                target = root / origin.relative_to(REPO)
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(previous_generation(entry['path'], origin.read_bytes(), hashlib.sha256(receipt_raw).hexdigest()))
            env = dict(os.environ, GIT_DIR=subprocess.check_output(['git', 'rev-parse', '--absolute-git-dir'], cwd=REPO, text=True).strip(), GIT_WORK_TREE=tmp)
            for helper, arguments in [('compound-worker-fixed.py', ['--check', 'fixed']), ('compound-worker-fixed-review.py', ['--check'])]:
                proc = subprocess.run([sys.executable, str(folder / helper), *arguments], cwd=root, env=env, capture_output=True, text=True)
                assert proc.returncode == 0, proc.stderr
        result = json.loads((HERE / 'compound-worker-fixed-result.json').read_text())
        review = json.loads((HERE / 'compound-worker-fixed-review.json').read_text())
        assert result['exitCode'] == 0 and result['timedOut'] is False and result['newBusinessGroupRetries'] == 0
        assert len(review['criteriaRecomputed']) == 9 and all(review['criteriaRecomputed'].values())
        assert len(review['intervalsRecomputed']) == 7 and all(review['intervalsRecomputed'].values())
        assert review['wholeOriginalItemsAccepted'] is False and review['diskBatchOkNotSaveSuccess'] is True
        assert review['originalActualRiskAdmissionsDelta'] == 1
    cache_inheritance = data.get('cacheLifecycleInheritance')
    if cache_inheritance:
        for artifact in cache_inheritance['bindings']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        proc = subprocess.run([sys.executable, str(HERE / 'cache-lifecycle-inherited.py'), '--check'], cwd=REPO, text=True, capture_output=True)
        assert proc.returncode == 0, proc.stderr
        proof = json.loads(proc.stdout)
        assert proof['status'] == 'fixed-Git-and-saved-CI-literal-integrity'
        assert proof['oldCiLiteralControls'] == proof['sourceFiles'] == 7 and proof['newBusinessOrTestRuns'] == 0
        original = json.loads((HERE / 'cache-lifecycle-inherited.json').read_text())
        assert len(original['controls']) == 7 and len(original['files']) == 7
        assert original['scriptStyleTest']['individualAssertionPassLinesCaptured'] is False
        assert original['newMarketStatistics'] == 0 and original['wholeClausesAccepted'] is False
    metadata_audit = data.get('versionMetadataIdentityAudit')
    if metadata_audit:
        for artifact in metadata_audit['bindings']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        audit = json.loads((HERE / 'execution-version-metadata-audit.json').read_text())
        assert len(audit['gitStages']) == 9 and audit['originalVerifierRunsByThisAudit'] == audit['newMarketStrategyPressureRuns'] == 0
        for stage in audit['gitStages']:
            for key in ['checkManifest', 'runbook', 'sourceReconstructionReceipt', 'verifierTool']:
                obj = stage[key]
                raw = subprocess.check_output(['git', 'show', obj['commit'] + ':' + obj['path']], cwd=REPO)
                assert len(raw) == obj['bytes'] and hashlib.sha256(raw).hexdigest() == obj['sha256']
            assert stage['newOriginalVerifierExecutionAtThisRevision'] is None
        assert len({stage['sourceReconstructionReceipt']['sha256'] for stage in audit['gitStages']}) == 1
        assert len({stage['verifierTool']['sha256'] for stage in audit['gitStages']}) == 1
        assert audit['findings']['sameCommandExitDoesNotProveNewStageExecution'] is True
        assert audit['findings']['verifierReadsOrHashesRunbook'] is audit['findings']['verifierWritesCheckManifest'] is False
    clean_environment = data.get('cleanEnvironmentEvidence')
    if clean_environment:
        for artifact in clean_environment['bindings']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        plan, result, receipt, review = [json.loads((HERE / name).read_text()) for name in [
            'clean-environment-isolated648-plan.json', 'clean-environment-isolated648-result.json',
            'clean-environment-isolated648-run-receipt.json', 'clean-environment-review.json']]
        historical_tools = {'V6_BO/docs/validation/digital-twin-20261211/check_acceptance_80.py', 'V6_BO/tests/helpers/deny-network-connect.py'}
        for artifact in receipt['artifacts']:
            raw = (subprocess.check_output(['git', 'show', plan['sourceCommit'] + ':' + artifact['path']], cwd=REPO)
                   if artifact['path'] in historical_tools else (REPO / artifact['path']).read_bytes())
            assert len(raw) == artifact['bytes'] and hashlib.sha256(raw).hexdigest() == artifact['sha256']
        assert result['exitCode'] == 0 and result['timedOut'] is False
        assert [json.loads(line) for line in (REPO / result['stdout']['path']).read_text().splitlines()] == result['parsedLines']
        observed = result['parsedLines'][-1]
        assert set(observed['environment']) == {'PATH', 'LANG', 'LC_ALL', 'TZ', 'GIT_NO_LAZY_FETCH', 'GIT_TERMINAL_PROMPT'}
        assert observed['python']['isolated'] == observed['python']['noSite'] == observed['python']['noUserSite'] == 1
        assert observed['networkControl']['connectExResult'] == 101
        assert len(observed['targetSubprocesses']) == 37
        assert 'No such file or directory' in observed['inventoryOnly'][1]['error']
        assert review['childAndGrandchildCompleteImportsCertified'] is review['sdkAbsentOrUninstalledCertified'] is False
        assert review['knowledgeRestoreOrQueryInThisVariant'] is review['newHostOrPostMembershipDaemonCertified'] is False
        assert result['knowledgeRestorationExecuted'] is result['newHostOrDaemonEstablished'] is result['freeForeverCertified'] is False
    remaining = data.get('remainingExecutabilityAudit')
    if remaining:
        for artifact in remaining['bindings']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        audit = json.loads((HERE / 'remaining-executability-audit.json').read_text())
        snapshot = audit['registrySnapshot']
        raw = subprocess.check_output(['git', 'show', snapshot['commit'] + ':' + snapshot['path']], cwd=REPO)
        assert hashlib.sha256(raw).hexdigest() == snapshot['sha256']
        original = json.loads(raw)
        assert audit['genericUnverifiedRowsAtSnapshot'] == remaining['updatedOriginalItems'] and len(remaining['updatedOriginalItems']) == 28
        assert audit['originalRegistryModified'] is False and audit['notAllIndependentWorkClosed'] is True
        for row, source, current in zip(audit['rows'], original['items'], data['items']):
            pairs = [(c['id'], c['requirement']) for c in source['acceptanceConditions']]
            assert row['sourceConditionIds'] == [x[0] for x in pairs]
            assert row['sourceConditionsSha256'] == hashlib.sha256(json.dumps(pairs, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()
            assert pairs == [(c['id'], c['requirement']) for c in current['acceptanceConditions']]
        objects = [obj for group in audit['evidenceGroups'] for obj in group['objects']] + audit['exactCacheCiInheritance']['sourceObjects']
        assert len(objects) == remaining['historicalObjects'] == 108
        for obj in objects:
            raw = subprocess.check_output(['git', 'show', obj['commit'] + ':' + obj['path']], cwd=REPO)
            assert len(raw) == obj['bytes'] and hashlib.sha256(raw).hexdigest() == obj['sha256']
            assert subprocess.check_output(['git', 'rev-parse', obj['commit'] + ':' + obj['path']], cwd=REPO, text=True).strip() == obj['gitBlob']
        assert all(value == 0 for value in audit['auditOperations'].values())
    repeated = data.get('repeatedPatternWindowStudy')
    if repeated:
        for artifact in repeated['bindings']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        proc = subprocess.run([sys.executable, str(HERE / 'check-repeated-pattern-window.py')], cwd=REPO, text=True, capture_output=True)
        assert proc.returncode == 0, proc.stderr
        proof = json.loads(proc.stdout)
        assert proof['status'] == 'saved-archive-integrity-only' and proof['groups'] == 50 and proof['newMarketOrStrategyRuns'] == 0
        result = json.loads((HERE / 'repeated-pattern-window-result.json').read_text())
        independent = json.loads((HERE / 'repeated-pattern-window-independent.json').read_text())
        assert result['sourceFirstKnownAt'] == 1796043917596 and result['labelsReused'] == 600
        assert result['groups'] == independent['groupsChecked'] == 50 and independent['mismatchCount'] == 0
        assert result['formalFourClasses'] is result['notificationDelayEffect'] is None
        assert result['formalRecommendationsEvaluated'] == 0 and result['sourceCertified'] is False
    inherited_rules = data.get('executionRulesInheritance')
    if inherited_rules:
        for artifact in inherited_rules['bindings']:
            raw = (REPO / artifact['path']).read_bytes()
            assert hashlib.sha256(raw).hexdigest() == artifact['sha256']
        proc = subprocess.run([sys.executable, str(HERE / 'execution-rules-inherited.py'), '--check'], cwd=REPO, text=True, capture_output=True)
        assert proc.returncode == 0, proc.stderr
        proof = json.loads(proc.stdout)
        assert proof['status'] == 'fixed-Git-and-saved-CI-bindings-matched'
        assert proof['newNodeRuns'] == proof['newAccountOrTradingRuns'] == proof['newExperiments'] == 0
        original = json.loads((HERE / 'execution-rules-inherited.json').read_text())
        assert original['testedCommit'] == inherited_rules['testedCommit']
        assert len(original['testBindings']) == inherited_rules['testFiles'] == 18
        assert len(original['sourceBindings']) == inherited_rules['sourceFiles'] == 18
        assert original['ci']['selectedLiteralTitles'] == inherited_rules['inheritedPassTitles'] == 122
        assert original['newNodeRuns'] == original['newMarketCalculations'] == original['newAccountOrTradingRuns'] == 0
        assert original['realFillCertified'] is original['fullSecuritiesCoverageCertified'] is original['thousandLimitScenarioCertified'] is False
    ablation = data.get('nativeSubconditionAblation')
    if ablation:
        for artifact in ablation['bindings']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        plan, result, receipt, independent, independent_run, verification = [
            json.loads((HERE / ('native-subcondition-ablation-baseline-' + name + '.json')).read_text())
            for name in ['plan', 'result', 'run-receipt', 'independent', 'independent-run', 'verification']]
        # The three implementation files belong to the actual historical run.
        # A later lawful core edit is not damage to that immutable experiment.
        historical_core = {'V6_BO/myrules.js', 'V6_BO/analysis.js', 'V6_BO/src/core/native-pattern-receipt.js'}
        assert plan['executionGitCommit'] == receipt['executionGitCommit'] == ablation['executionGitCommit']
        for artifact in plan['bindings'] + receipt['artifacts']:
            raw = (subprocess.check_output(['git', 'show', plan['executionGitCommit'] + ':' + artifact['path']], cwd=REPO)
                   if artifact['path'] in historical_core else (REPO / artifact['path']).read_bytes())
            assert len(raw) == artifact['bytes'] and hashlib.sha256(raw).hexdigest() == artifact['sha256'], artifact['path']
        assert {x['path'] for x in plan['bindings'] if x['path'] in historical_core} == historical_core
        assert json.loads((REPO / result['stdout']['path']).read_text()) == result['actual']
        assert json.loads((REPO / independent_run['stdout']['path']).read_text()) == independent_run['actual']
        assert result['exitCode'] == independent_run['exitCode'] == verification['exitCode'] == 0
        assert independent['state'] == ablation['independentState'] == 'matched' and independent['differences'] == []
        for name, hash_key in [('result', 'resultSha256'), ('plan', 'planSha256')]:
            assert hashlib.sha256((HERE / ('native-subcondition-ablation-baseline-' + name + '.json')).read_bytes()).hexdigest() == independent[hash_key]
        actual = result['actual']
        assert [x['counts']['pass'] for x in actual['summaries']] == ablation['variantPassCounts'] == [6, 2, 58, 34]
        assert [x['transitions']['new-match'] for x in actual['summaries']] == ablation['newMatchCounts'] == [6, 2, 26, 2]
        assert actual['inherited']['qualification'] == {'volumeKnown': 59, 'volumeUnknown': 61, 'glueKnown': 60, 'glueUnknown': 60, 'maskChanged': False}
        assert actual['inherited']['labels']['uniqueLabelCount'] == ablation['labelsReused'] == 600
        assert actual['inherited']['labels']['newLabelsComputed'] == actual['oldFiveTargetDefinitionCalls'] == actual['formalStrategyCalls'] == 0
        assert actual['source']['firstKnownAt'] == 1796043917596
        assert plan['counterfactualOnly'] is True and plan['formalFactorChanged'] is False
        assert receipt['oldBaselineCalls'] == receipt['newPriceLabelCalculations'] == receipt['formalTrainingRuns'] == receipt['independentMatureFormalEffectSamples'] == 0
        assert independent['variantStateComparisons'] == ablation['variantStateComparisons'] == 480
        assert independent['eligibleVariantComparisons'] == 238 and independent['unknownMaskComparisons'] == 242
        assert verification['independentState'] == 'matched' and verification['independentDifferences'] == 0
    fee_boundary = data.get('feeCashBoundary')
    if fee_boundary:
        for artifact in fee_boundary['bindings']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        plan, result, receipt, review, publication = [json.loads((HERE / name).read_text()) for name in [
            'fee-cash-boundary-baseline-plan.json', 'fee-cash-boundary-baseline-result.json',
            'fee-cash-boundary-baseline-run-receipt.json', 'fee-cash-boundary-review.json', 'fee-cash-boundary-publication.json']]
        for artifact in receipt['artifacts'] + publication['artifacts']:
            raw = (REPO / artifact['path']).read_bytes()
            assert len(raw) == artifact['bytes'] and hashlib.sha256(raw).hexdigest() == artifact['sha256']
        assert plan['sourceCommit'] == result['sourceCommit'] == fee_boundary['sourceCommit']
        for source in result['actual']['loadedSources']:
            raw = subprocess.check_output(['git', 'show', plan['sourceCommit'] + ':' + source['path']], cwd=REPO)
            assert len(raw) == source['bytes'] and hashlib.sha256(raw).hexdigest() == source['sha256']
        assert result['exitCode'] == fee_boundary['collectionExitCode'] == 0 and result['timedOut'] is False
        actual = result['actual']
        assert actual['calls'] == fee_boundary['actualApiCalls'] == {'native': 1, 'positionLedger': 1}
        assert actual['admission']['feeSchedules']['accepted'] is actual['admission']['nativeConfig']['accepted'] is True
        native, ledger = actual['cases']
        assert native['id'] == 'native' and native['returned'] is True
        assert native['finalCash'] == 0 and native['feesPaid'] == 2000 and native['cashConservationMatches'] is True
        assert native['positions'] == [{'symbol': '600001', 'quantity': 100, 'costBasis': 3000}]
        assert len([x for x in native['orders'] if x['side'] == 'sell' and x['status'] == 'blocked']) == fee_boundary['nativeBlockedExitSessions'] == 11
        assert ledger['id'] == 'position-ledger' and ledger['returned'] is False
        assert ledger['error']['message'] == fee_boundary['ledgerError'] == '前日净值风控输入无效'
        for field in ['positionLedgerFinalCash', 'positionLedgerFinalPositions', 'positionLedgerFinalFees', 'positionLedgerFinalReturns']:
            assert review[field] is fee_boundary[field] is None
        assert review['negativeCashReportObserved'] is review['defaultFeeOrProductionBugCertified'] is review['errorStackCaptured'] is False
        assert result['sourceFilesUnchanged'] is True and result['newRealAccountWrites'] == 0
        assert publication['businessDisposition'] == 'native-returned-position-ledger-threw'
        assert receipt['normalControlRuns'] == publication['newOriginalApiCallsAfterGroup'] == 0
    risk_patterns = data.get('riskPatternStudy')
    if risk_patterns:
        for artifact in risk_patterns['bindings']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        proc = subprocess.run([sys.executable, str(HERE / 'risk-pattern-window.py'), '--check', 'baseline'], cwd=REPO, text=True, capture_output=True)
        assert proc.returncode == 0, proc.stderr
        proof = json.loads(proc.stdout)
        # A successful archive check must preserve the FAILED independent study.
        assert proof['verified'] is True and proof['independentState'] == 'differences-preserved'
        boundary = json.loads((HERE / 'risk-pattern-window-boundary-review.json').read_text())
        independent_run = json.loads((HERE / 'risk-pattern-window-baseline-independent-run.json').read_text())
        assert boundary['uniquePredicateStateDifferences'] == 1
        assert boundary['downstreamDifferenceRecords'] == 38 and boundary['differenceRecords'] == 39
        assert independent_run['exitCode'] == 1
        assert risk_patterns['nodeExitCode'] == 0 and risk_patterns['independentExitCode'] == 1
        assert risk_patterns['thresholdsOrToleranceChanged'] is False
    identity_audit = data.get('sourceIdentityAudit')
    if identity_audit:
        for artifact in identity_audit['bindings']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        proc = subprocess.run([sys.executable, str(HERE / 'verify-source-identity-audit.py')], cwd=REPO, text=True, capture_output=True)
        assert proc.returncode == 0, proc.stderr
        proof = json.loads(proc.stdout)
        assert proof['analysisCommentIdentityGap'] is True and proof['coveredMyrulesCommentRejected'] is True
        assert proof['behaviorRegressionEstablished'] is False and proof['coreFixed'] is False
        assert proof['newNodeRuns'] == proof['newStrategyRuns'] == 0
    knowledge = data.get('knowledgeArchiveStudy')
    if knowledge:
        for artifact in knowledge['bindings']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        for helper, arguments in [('knowledge-archive.py', ['--check', 'baseline']), ('knowledge-archive-recover.py', ['--check'])]:
            proc = subprocess.run([sys.executable, str(HERE / helper), *arguments], cwd=REPO, text=True, capture_output=True)
            assert proc.returncode == 0, helper + ': ' + proc.stderr
            assert json.loads(proc.stdout)['verified'] is True
        original = json.loads((HERE / 'knowledge-archive-baseline-result.json').read_text())
        restored = json.loads((HERE / 'knowledge-archive-restore-baseline-result.json').read_text())
        actual = original['actual']
        assert original['exitCode'] == restored['exitCode'] == 0
        assert original['sourceFilesUnchanged'] is original['sourceArchiveUnchanged'] is True
        assert len(actual['steps']) == 8 and all(step['state'] == 'observed' for step in actual['steps'])
        assert actual['original'] == knowledge['originalSourceEvent']
        assert actual['sourceBytesAfter'] == knowledge['originalSourceBytes']
        assert actual['editorialDeadline']['ttlMs'] == 3000
        assert actual['secondProcess']['exitCode'] == 0 and actual['secondProcess']['stderr'] == ''
        assert actual['marketCalls'] == actual['modelCalls'] == actual['trainingRuns'] == actual['matureIndependentEffectSamples'] == 0
        history = restored['actual']['snapshots']
        assert [history[s]['current'] for s in ['sourceCutoff', 'registrationCutoff', 'expiryCutoff', 'current']] == [0, 1, 0, 0]
        assert history['expiryCutoff']['rows'][0]['status'] == 'expired'
        assert history['current']['rows'][0]['status'] == 'withdrawn'
        assert restored['actual']['eventCount'] == 3 and restored['newKnowledgeSaves'] == restored['newMarketComputations'] == 0
    co_observation = data.get('coObservationStudy')
    if co_observation:
        for artifact in co_observation['bindings']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        result_file = HERE / 'pattern-coobservation-baseline-result.json'
        result = json.loads(result_file.read_text())
        oracle = json.loads((HERE / 'pattern-coobservation-baseline-independent.json').read_text())
        publication = json.loads((HERE / 'pattern-coobservation-baseline-publication.json').read_text())
        plan = json.loads((HERE / 'pattern-coobservation-baseline-plan.json').read_text())
        for artifact in publication['artifacts']:
            assert hashlib.sha256((HERE / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        result_sha = hashlib.sha256(result_file.read_bytes()).hexdigest()
        assert result_sha == oracle['resultSha256'] == publication['resultFileSha256']
        body = {k: v for k, v in result.items() if k != 'resultBodySha256'}
        assert hashlib.sha256(json.dumps(body, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest() == result['resultBodySha256']
        assert oracle['state'] == 'matched' and oracle['mismatchCount'] == 0
        assert oracle['checkedCombinations'] == len(result['combinations']) == 20
        assert oracle['checkedClasses'] == sum(len(c['classes']) for c in result['combinations']) == 140
        assert oracle['existingLabelsChecked'] == 600 and oracle['newLabelSamples'] == 0
        assert result['sourceFamily'] == co_observation['sourceFamily']
        assert result['sourceFamily']['distinctFamilies'] == 1
        assert all(result['sourceFamily'][key] is None for key in ['independentEvidenceCount', 'combinedScore', 'probability'])
        assert len(oracle['displayContract']['fields']) == 30
        for source in plan['inputs']:
            raw = subprocess.check_output(['git', 'show', source['commit'] + ':' + source['path']], cwd=REPO)
            assert hashlib.sha256(raw).hexdigest() == source['sha256']
        assert all(c['state'] == 'not-evaluable' and c['sampleCount'] is None for c in result['formalFourSampleClasses'])
    mapping = data.get('capabilityMapping')
    if mapping:
        for artifact in mapping['bindings']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        proc = subprocess.run([sys.executable, str(HERE / 'capability-twin-map.py'), '--check'], cwd=REPO, text=True, capture_output=True)
        assert proc.returncode == 0, proc.stderr
        proof = json.loads(proc.stdout)
        assert proof['capabilities'] == 13 and proof['originalConditions'] == 16
        assert proof['gitSourceAndArtifactBindings'] == 84 and proof['existingCiReferences'] == 12
        assert proof['newBusinessRuns'] == proof['newMarketScans'] == 0
        assert mapping['acceptedOriginalConditions'] == [c['id'] for c in data['items'][0]['acceptanceConditions']]
        assert data['items'][0]['wholeItemAccepted'] is True
    resources = data.get('resourceInheritance')
    if resources:
        for artifact in resources['bindings']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        proc = subprocess.run([sys.executable, str(HERE / 'resource-inherited-evidence.py'), '--check'], cwd=REPO, text=True, capture_output=True)
        assert proc.returncode == 0, proc.stderr
        proof = json.loads(proc.stdout)
        assert proof['state'] == 'old-Git-and-artifact-bindings-matched'
        assert proof['testsExecuted'] == proof['javascriptExecuted'] == proof['faultsInjected'] == proof['networkRequests'] == 0
    native_patterns = data.get('nativePatternStudy')
    if native_patterns:
        for artifact in native_patterns['bindings']:
            target = (REPO / artifact['path']).resolve()
            assert target.is_relative_to(REPO.resolve()) and target.is_file()
            assert hashlib.sha256(target.read_bytes()).hexdigest() == artifact['sha256']
        plan = json.loads((HERE / 'native-pattern-window-baseline-plan.json').read_text())
        result = json.loads((HERE / 'native-pattern-window-baseline-result.json').read_text())
        oracle = json.loads((HERE / 'native-pattern-window-baseline-independent.json').read_text())
        publication = json.loads((HERE / 'native-pattern-window-baseline-publication.json').read_text())
        receipt = json.loads((HERE / 'native-pattern-window-baseline-run-receipt.json').read_text())
        for artifact in publication['artifacts']:
            assert hashlib.sha256((HERE / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        for artifact in plan['sources']:
            # The saved label projection was first committed after the core baseline.
            ref = plan['priorArtifactCommit'] if artifact['path'].endswith('/pattern-window-baseline-public.json') else plan['sourceCommit']
            raw = subprocess.check_output(['git', 'show', ref + ':' + artifact['path']], cwd=REPO)
            assert len(raw) == artifact['bytes'] and hashlib.sha256(raw).hexdigest() == artifact['sha256']
        result_sha = hashlib.sha256((HERE / 'native-pattern-window-baseline-result.json').read_bytes()).hexdigest()
        assert result_sha == oracle['resultSha256'] == publication['resultSha256'] == native_patterns['resultSha256']
        assert oracle['state'] == 'matched' and oracle['mismatchCount'] == 0
        assert oracle['patternRowsChecked'] == 240 and oracle['existingPriceLabelsRechecked'] == 600
        assert oracle['newPriceLabelSamples'] == 0 and oracle['oldThreeResearchFormulasExecuted'] is False
        assert len(oracle['displayContract']['fields']) == 30
        assert len(receipt['runs']) == 2 and all(run['exitCode'] == 0 for run in receipt['runs'])
        assert result['summaries'] == native_patterns['summaries']
        assert result['remainingPattern'] == native_patterns['remainingPattern'] == oracle['remainingStrongTrend']
        assert result['remainingPattern']['state'] == 'not-evaluable' and result['remainingPattern']['sampleCount'] is None
        prior = json.loads((HERE / 'pattern-window-baseline-public.json').read_text())
        assert len(result['rows']) == len(prior['rows']) == 120
        for row, old in zip(result['rows'], prior['rows']):
            assert row['date'] == old['date'] and row['labels'] == old['labels']
            assert len(row['patterns']) == 2
            assert all(not ({'close', 'priorHigh60'} & set(pattern['observed'])) for pattern in row['patterns'])
        assert all(row['state'] == 'not-evaluable' and row['sampleCount'] is None for row in result['formalFourSampleClasses'])
    fourth = data.get('fourthBatchEvidence')
    if fourth:
        for artifact in fourth['bindings']:
            target = (REPO / artifact['path']).resolve()
            assert target.is_relative_to(REPO.resolve()) and target.is_file()
            assert hashlib.sha256(target.read_bytes()).hexdigest() == artifact['sha256'], artifact['path']
        public = json.loads((HERE / 'pattern-window-baseline-public.json').read_text(encoding='utf-8'))
        oracle = json.loads((HERE / 'pattern-window-baseline-independent.json').read_text(encoding='utf-8'))
        publication = json.loads((HERE / 'pattern-window-baseline-publication.json').read_text(encoding='utf-8'))
        plan = json.loads((HERE / 'pattern-window-baseline-plan.json').read_text(encoding='utf-8'))
        receipt = json.loads((HERE / 'pattern-window-baseline-run-receipt.json').read_text(encoding='utf-8'))
        for artifact in publication['artifacts']:
            assert hashlib.sha256((HERE / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        # Preserve the actual study's historical implementation identity even
        # when a later dev legitimately changes production modules. This is not
        # evidence that the latest version has been replayed.
        for artifact in plan['sources']:
            source = subprocess.check_output(['git', 'show', plan['baselineCommit'] + ':' + artifact['path']], cwd=REPO)
            assert hashlib.sha256(source).hexdigest() == artifact['sha256']
        # The oracle binds PRIVATE original runtime bytes, never public projection bytes.
        pattern = fourth['pattern']
        assert oracle['resultSha256'] == public['runtimeResultSha256'] == publication['runtimeIntermediate']['uncompressedSha256'] == pattern['privateRuntimeUncompressedSha256']
        public_sha = hashlib.sha256((HERE / 'pattern-window-baseline-public.json').read_bytes()).hexdigest()
        assert public_sha == pattern['publicFileSha256'] == publication['finalPublicBodyCheck']['publicFileSha256']
        assert public_sha != oracle['resultSha256']
        assert public['publicProjectionFingerprint'] == publication['publicProjectionFingerprint'] == pattern['publicProjectionFingerprint']
        body = {key: value for key, value in public.items() if key != 'publicProjectionFingerprint'}
        assert hashlib.sha256(json.dumps(body, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest() == public['publicProjectionFingerprint']
        assert oracle['state'] == 'matched' and oracle['mismatchCount'] == pattern['oracleMismatches'] == 0
        assert oracle['patternRows'] == pattern['patternRows'] == 360
        assert oracle['priceLabels'] == pattern['priceLabels'] == 600
        assert public['summaries'] == pattern['summaries']
        assert public['formalFourSampleClasses'] == pattern['formalFourSampleClasses']
        assert all(row['state'] == 'not-evaluable' and row['sampleCount'] is None for row in public['formalFourSampleClasses'])
        assert public['independentMatureFormalEffectSamples'] == pattern['independentMatureFormalEffectSamples'] == 0
        assert pattern['privateRuntimeReadByThisProjectionCheck'] is False
        assert len(receipt['runs']) == 2 and all(row['exitCode'] == 0 for row in receipt['runs'])
        omitted = set(public['publication']['individualOriginalCloseOrExtremePriceFieldsOmitted'])
        for row in public['rows']:
            assert all(not (omitted & set(label)) for label in row['labels'])
            assert all(not (omitted & set(candidate.get('observed') or {})) for candidate in row['candidates'])
        ambient = json.loads((HERE / 'ambient-clock-baseline-result.json').read_text(encoding='utf-8'))
        assert len(ambient['cases']) == fourth['ambient']['cases'] == fourth['ambient']['matched'] == 4
        for projected, actual in zip(fourth['ambient']['results'], ambient['cases']):
            assert json.loads((REPO / actual['stdout']['path']).read_text(encoding='utf-8')) == actual['parsed']
            assert projected['case'] == actual['case'] and projected['state'] == actual['state'] == 'matched'
            assert projected['exitCode'] == actual['exitCode'] == 0
            assert projected['inputFingerprint'] == actual['parsed']['inputFingerprint']
            assert projected['projectionFingerprint'] == actual['parsed']['projectionFingerprint']
        native = json.loads((HERE / 'native-clock-audit-baseline-result.json').read_text(encoding='utf-8'))
        assert json.loads((REPO / native['stdout']['path']).read_text(encoding='utf-8')) == native['parsed']
        assert len(native['parsed']['records']) == fourth['nativeAudit']['cases'] == 9
        assert [row['id'] for row in native['parsed']['records'] if row['counterexample']] == fourth['nativeAudit']['counterexamples']
        assert fourth['nativeAudit']['coreFixed'] is False
        for helper in ['ambient-clock.py', 'native-clock-audit.py']:
            proc = subprocess.run([sys.executable, str(HERE / helper), '--check', 'baseline'], cwd=REPO, text=True, capture_output=True)
            assert proc.returncode == 0, helper + ': ' + proc.stderr
            assert json.loads(proc.stdout)['verified'] is True
    return len(paths)


def render(data):
    out = ['# DTL 原80项逐条件验收投影', '',
           '本文件与 [acceptance-80.json](acceptance-80.json) 是原完整任务书的可恢复验收投影，唯一认领、最新状态与合并协调仍在 [共享总表 #168](' + data['canonicalLedger'] + ')。不新增专项，不增减80项，不改原182/Radar分母。', '',
           '本次投影截至 ' + data['asOf'] + '。初始工程基线为 `' + data['sourceSnapshot'] + '`，各实验准确源码身份以其独立回执为准。后续分支/PR可能继续推进，本文不是实时GitHub状态。', '',
           '## 如何读状态', '']
    delta = data.get('capabilityAcceptance20261212')
    if delta:
        descriptors = [delta, *data.get('capabilityAcceptanceFollowups20261212', [])]
        audit = json.loads((REPO / descriptors[-1]['path']).read_text(encoding='utf-8'))
        newly_accepted = sum(len(json.loads((REPO / d['path']).read_text(encoding='utf-8'))['newConditions']) for d in descriptors)
        # The four initial audits precede numbered batch 1. Use the original
        # batch identifiers, never the position of the file in the chain.
        links = []
        for i, descriptor in enumerate(descriptors):
            folder = Path(descriptor['path']).parent.name
            number = folder.partition('numbered-batch')[2].split('-')[0]
            label = '第' + number + '批' if number.isdecimal() else '前期记录' + str(i + 1)
            if folder == 'whole36-existing-proof-20261215':
                label = '原36整项继承'
            links.append('[' + label + '](' + folder + '/README.md)')
        whole = audit['wholeItemsAfter']
        count = audit['acceptedConditionsAfter']
        out[6:6] = ['## 本次按原条件验收的能力', '',
                     f"整项结案 **{len(whole)}/80**，未结 **{80-len(whole)}** 项。逐条件已验收 **{count}/452**，未验 **{452-count}** 条。两种统计单位分别保留。", '',
                     '已签整项为 ' + '、'.join(f'{i:02d}' for i in whole) + '。整项另核原证明范围，子条件全部已签也不自动结案。', '',
                     '各批累计增加 ' + str(newly_accepted) + ' 个子条件。原 452 条文字保持，保存与复现能力不证明收益、策略有效或生产应用。', '',
                     '各批证据见 ' + '、'.join(links) + '。历史 35 条与仅 01 整项的快照完整保留，以下旧阶段数字只对应当时。', '']
    out.extend('- ' + text for text in data['readingRules'])
    current = data.get('currentContinuation20261212')
    if current:
        daily = current['daily']
        persistence = current['privateOwnerProgress']['persistence']
        out += ['', '## 2026-12-12本轮：真实日线与候选工程接续', '',
                '**历史6e固定投影：当时原80项、452条件原文、35已签条件与仅01整项保持；该批新增签认0。** 当时候选 `' + current['candidateCommit'] + '`，不冒当前合并或生产状态。', '',
                '证据引用从' + str(current['catalogBefore']) + '增至' + str(current['catalogAfter']) + '，定位文件从' + str(current['assetPathsBefore']) + '增至' + str(current['assetPathsAfter']) + '；原335是旧快照，新增路径含既有结果、原日志/回执与说明，不是新增实验或样本数。本投影新市场/策略/压力计算0。', '',
                '- **真实数据**：Tencent单股600000一次500根（2024-11-21—2026-12-11），12月9根6涨2跌1平；相对12月前最后已提供收盘变化+1.466276%。实际首次可知1797048553144，observed-unverified、供应商定稿未认证。全500根最大收盘路径回撤41.027397%只描述该股价格，不是账户回撤或全市分类。',
                '- **有限日线研究**：原五定义满足0/20/0/123/2；2461个后续已提供日线价格标签、39超窗、75组。Decimal独验3090次差异0，但未独立重写形态谓词；H是已提供根偏移，不冒正式T+H成熟。旧120/600不改，与新窗口重叠不能相加当独立样本；没有统计优势/OOS/因果验证。',
                '- **原统一入口**：run9e5405e8faa14f54a8fc779c，四体系各500条unknown/0订单，保原现金账本，缺乏证据的展示收益/回撤null；不签全策略/市场适配/公平排名、四类样本或合法零入选。',
                '- **用户中文展示**：沿原30字段消费者，390/1440明暗4视图已实测新增日线，同时保原60字段/QS5行/DTL9容量组/3封存、原字节下载及证券/旧截点/撤权边界；静态2395370B在两宽度本地通过。新准确远端browser尚待，不新建UI/工作台。',
                '- **工程候选**：固定sourceObservation补analysis（原两负控失败、修后52）和两公开JSON（旧4负控全失败、相关71通过），不改配置正文/正式策略/观察预算。ops缺数等待/补入/变更需重启/经原档重验去重局部已实测。旧c897/cba反例与配置独证不足均不被追认。',
                '- **有界归档候选**：默认共享64MiB，archive显式256MiB、原三JSON30MiB与脚本10MiB不变；一次捕获raw完成hash/parse/replay，ops用同次verified report，CLI默认无完整报告。原17失败、修后61与原ops13分组原日志全部保存，非新增市场实验；256MiB是逐payload限制非RSS，未做真实大档承载测试，operations-status旧hint无界读取不在本修复范围。',
                '- **准确旧门禁**：530主15558/15558成功，browser旧静态数量2→3断言失败原日志保留；coverage首缺9smoke失败，真实补齐后仅重试原coverage成功。静态修复本地通过不等远端新组合全部通过。', '',
                '### 仅继承元数据的私有知识、日历及自然监控', '',
                '原owner报告知识34条件：3通过/4失败/27未知；原链2事件、新进程有效1、opposition4，早decision0/排晚1，训练0。2026日历228对齐/33future/6unknown，非正式cohort成熟。自然监控3+次、额外计算0；因子watch300000ms/nice10/model disabled，needs-data→unchanged，source/picks/factors3输入缺失、捕获/训练0；全部原5证券/同日16点/成熟H5/OOS门禁保留。Cloud停止实例即停，不承诺会员后永久运行。', '',
                '此处只登记#168/owner提供的私有保存摘要，不访问私有正文或新复算。知识17成员42083B/SHA `' + persistence['knowledge']['sha256'] + '`；runtime10成员1272319B/SHA `' + persistence['runtime']['sha256'] + '`；首新数据67成员5212524B/SHA `' + persistence['firstNewData']['sha256'] + '`。原owner确认服务回执size/hash与本地成员一致；未服务端下载解包/跨主机恢复，不公开访问ID，不据此签全部知识/实验或长期现场能力。', '',
                '本次维护只运行显式 `--projection-only`：核原分母/签认不变、已存公开bytes/SHA/旧新失败与渲染，不调用旧helper或历史Git。**不是完整canonical通过**；默认完整校验与CI调用保留，将由准确新CI执行。', '']
    resumed = data.get('resume20261212')
    if resumed:
        repair = resumed['cNativeRepair']
        consumer = resumed['consumer']
        cycle = resumed['sourceFaultCycle']
        fresh = resumed['newDataOwnerReport']
        out += ['', '## 2026-12-12解除暂停时的原始继承快照（本轮增量见上）', '',
                resumed['scope'] + '。已接受dev：`' + resumed['acceptedDev'] + '`；原#1029库存消费者与#1031通知安全正常继承，合并不代表生产部署或80全部验收。', '',
                '**历史恢复快照：原80项、452条件原文保持；当时已签35条件、仅原01整项，该批新增签认0。** 证据目录由' + str(resumed['catalogBefore']) + '增至' + str(resumed['catalogAfter']) + '个引用（新增' + str(resumed['newCatalogReferences']) + '个，含后续已存原件/引用）；定位文件路径' + str(resumed['assetPathsBefore']) + '至' + str(resumed['assetPathsAfter']) + '，不是新增研究数量。该投影没有新增取数/市场计算/工作台。', '',
                '- 原C#1028/`' + repair['commit'] + '`已修native bar显式质量/未收到修订准入并进入dev；原43/43与末2/2是分开的既有回执，不相加冒新实验，不重跑DTL旧9组。原05/31/60相应具体工程阻塞已解除，原反例原字节保留；其余快照、全策略与全系统时点不签。',
                '- 原fb8曾漏analysis.js；该历史反例保留。本轮组合候选已补analysis和两公开JSON，具体局部通过与待准确组合门禁分开，见上；不冒已接受dev全版本闭包认证。',
                '- 原C/D消费者已实测390/1440明暗' + str(consumer['views']) + '视图，保原60字段、QS5行/DTL9容量组、原字节下载/证券/旧截点/撤权边界；另3份是原QS分布/量价/源比较，不新增独立DTL样本或重算研究。被动写档0，不冒真实设备或生产接线。',
                '- 原#1031只按原C通知原件/持久派发安全继承；DTL队列、故障和通知时效仍沿其固定旧版本及既有结果解释，未在新版本重测或真实送达。', '',
                '### 原cba源故障组：结果已完成，原校验失败仍在', '',
                '固定来源`' + cycle['sourceCommit'] + '`及暂停保存`' + cycle['pauseCommit'] + '`；15文件原不在fb8，本轮组合6e132已正常继承，不能据此冒远端/最终门禁。此表只登记共享回执及来源，不新增历史Git读取、调用旧checker或重跑该组。', '',
                '原7轮是一组：主正常、主503备正常、顺序双源默认12秒真实TimeoutError、双429、冷却内0注入调用、到期坏JSON/来源不符各隔离、相同主包恢复；整组24.244327秒、exit0、无重试，全部为dtl-synthetic/41自然日期条。真实超时期间未推进虚拟now；冷却恢复才按原now接口推进。', '',
                cycle['recoveryLimit'] + '。' + cycle['configurationProofLimit'] + '。**原checker没有全通过**，另名只读review的通过不追认旧checker或配置运行期间字节。原63/24整项不签，不能并入真实行情、策略样本或战绩。', '',
                '### 原收件身份与本轮绑定接续', '',
                '本轮owner报告Tencent一次取得' + str(fresh['providedBars']) + '根，' + fresh['from'] + '至' + fresh['through'] + '，12月' + str(fresh['decemberProvidedBars']) + '根；首次可知' + str(fresh['firstKnownAt']) + '，仍observed-unverified/未确认供应商定稿。本轮公开派生结果与独验已绑定，具体统计见上；原包保持私有，不重写旧120/600标签、不倒填历史已知。分钟缺口不阻日线，指数/广度/全策略仍各按真实缺项。', '',
                '连续运行原入口的缺数等待、补跑、源码变更需重启和经verify后的重启去重已补局部日志/消费者回执；本投影未独立复跑，新准确组合门禁待核，不等于会员到期/Cloud停止后长期常驻。', '']
    out += ['', '任务状态沿原八状态；工程、实验、数据与外部条件分别记录。来源“未核实”不能改写成“没有数据”。每个原条款的全部条件都须独立签认；仅原01能力映射已按全部原条件签认，其余完整实验仍逐条件待验；映射通过不代全链回放。', '',
            '## 已继承的实际证据', '']
    for e in data['evidenceCatalog']:
        target = link(e['id'], e['path']) if 'path' in e else '[' + e['id'] + '](' + e['url'] + ')'
        out.append('- ' + target + '（' + e['kind'] + '）：' + e['summary'])
    out += ['', '## 原80项当前进度', '', '|原项|名称|任务状态|已验收条件/原条件|工程|实验|数据|真实外部条件|', '|---|---|---|---|---|---|---|---|']
    for row in data['items']:
        blocks = '；'.join(b['owner'] + '：' + b['reason'] for b in row['externalBlockers']) or '未登记已证外阻；不得因尚未核实而虚构阻塞'
        out.append('|' + '|'.join(cell(x) for x in [row['originalNumber'], row['title'], row['taskState'], str(sum(c['verification'] == '已验收' for c in row['acceptanceConditions'])) + '/' + str(len(row['acceptanceConditions'])), row['engineeringStatus'], row['experimentStatus'], row['dataStatus']['status'], blocks]) + '|')
    out += ['', '## 逐条件、证据、边界与下一可执行动作', '']
    for row in data['items']:
        out += ['### ' + row['originalNumber'] + '　' + row['title'], '',
                '责任：' + row['owner'] + '。当前任务状态：' + row['taskState'] + ('；仅本原项明确范围已签收。' if row['wholeItemAccepted'] else '；整条未签收。'), '',
                '工程：' + row['engineeringStatus'] + '。', '', '实验：' + row['experimentStatus'] + '。', '',
                '数据：' + row['dataStatus']['status'] + '。' + row['dataStatus']['scope'] + '。', '']
        if row['dataStatus']['missing']:
            out.append('已证具体缺项：' + '；'.join(row['dataStatus']['missing']) + '。')
            out.append('')
        out.append('原定验收条件（每项状态是该条件完整验收，不是组件测试状态）：')
        out.append('')
        out.extend('- `' + c['id'] + '` ' + c['requirement'] + '。**' + c['verification'] + '**。' + (('证据：' + '、'.join(c['evidence']) + '；边界：' + c.get('proofLimit', '').rstrip('。') + '。') if c['evidence'] else '') for c in row['acceptanceConditions'])
        out += ['', '可复用资产：' + '；'.join(link(Path(p).name, p) for p in row['sourceAssets']) + '。', '',
                '本项证据索引：' + ('、'.join(row['evidence']) or '尚未绑定逐项实际结果；不把文件存在当验收通过') + '。', '']
        out.extend('- 边界：' + text for text in row['knownLimits'])
        for blocker in row['externalBlockers']:
            out.append('- 外部条件：' + blocker['reason'] + '；责任：' + blocker['owner'] + '；解除：' + blocker['releaseCondition'] + '；仅影响：' + blocker['blocks'] + '。')
        for resolved in row.get('resolvedExternalBlockers', []):
            out.append('- 已解除的具体工程条件（原失败保留）：' + resolved['original']['reason'] + '；本轮接续：' + resolved['resolution'] + '；证据：' + '、'.join(resolved['evidence']) + '。')
        out += ['', '下一可执行：' + row['nextExecutable'], '']
    out += ['## 已定位数据与正在执行的真实日线问题', '']
    for item in data['knownData']:
        counts = ('；原有 ' + str(item['providedBars']) + ' 根') if 'providedBars' in item else ''
        out.append('- **' + item['id'] + '**（' + item['kind'] + '）：' + item['from'] + ' 至 ' + item['through'] + counts + '。' + item['limits'])
        out.append('  来源：' + '；'.join(link(Path(p).name, p) for p in item['paths']) + '。')
    p = data['pendingExperiment']
    out += ['', '当前容量问题：' + p['description'] + '。状态：' + p['status'] + '。', '',
            '预声明参与率0.1%/1%/5%，假设委托1万/10万/100万股，100股整手。', '']
    result = p['results']
    if result is None:
        out.append('结果尚未写入本快照；须取得实际计算和独立复核回执后更新局部进度，不能据一个单股窗口签整条完成。')
    else:
        out += ['实际结果：' + result['interpretation'], '',
                '已有120根原档形成119个提供日期邻接对，9组共1071条模型条件。1071不是独立日期或独立策略效果样本；交易日完整性未认证。', '',
                '|参与率|假设委托股数|日期邻接对|模型全量允许|模型受限|中位允许股数|',
                '|---|---|---|---|---|---|']
        for item in result['cells']:
            out.append('|' + '|'.join(str(x) for x in [str(item['participationPct']) + '%', item['requestedShares'], item['pairs'], item['fullModelRequests'], item['limitedModelRequests'], item['allowedShareQuantiles']['median']]) + '|')
        verified = result['independentVerification']
        out += ['', '独立复核：' + verified['implementation'] + '；主条件' + str(verified['checkedModelRows']) + '行、源比较' + str(verified['checkedSourceComparisonRows']) + '行，差异' + str(verified['mismatchCount']) + '。结果SHA256：`' + verified['resultSha256'] + '`。', '',
                '119个前日样本均缺成交额，标记缺失而非真实零成交。两来源119个对应日期中118个原成交量不同，但本参数条件的数量上界输出差异为0；不能据此认证源独立性、精度或所有差异归因。成熟独立效果样本0，12月日线0。', '',
                '本批详细中文解释、机器结果、独立回执与运行证据见E-CAPACITY-REPORT / RESULT / INDEPENDENT / RUN；QS/D直接复用同一合同及证据，不重复计算或另建正式工作台。']
    synthetic = data.get('completedSyntheticExperiments')
    if synthetic:
        scan = synthetic['scanPressure']
        out += ['', '## 已实际运行的合成场景（与真实市场样本分开）', '',
                '扫描压力：' + str(scan['completed']) + '个指定case完成，' + str(scan['failed']) + '失败。' + scan['interpretation'], '',
                '|扫描case|证券数|原eligible|扫描毫秒|采样时点以前最大RSS MiB|', '|---|---|---|---|---|']
        for case in scan['records']:
            out.append('|' + '|'.join(str(x) for x in [case['case'], case['n'], case['eligible'], f"{case['scanElapsedMs']:.1f}", f"{case['sampledMaxRssKiB'] / 1024:.1f}"]) + '|')
        contamination = synthetic['contamination']
        out += ['', '污染实验：guarded轮' + str(contamination['protocolCases']) + 'case（1基线+14指定扰动），' + str(contamination['challengedPerturbations']) + '/14至少一层拒绝、当时不可用或零容量；意外异常' + str(contamination['unexpectedExceptions']) + '。唯一未识破的合成例为数值乘100仍称“股”，不宣称真实供应商发生污染。', '',
                contamination['interpretation'], '',
                'guarded结果体指纹：`' + contamination['resultBodyFingerprint'] + '`；旧结果体指纹：`' + contamination['oldRunRetained']['resultBodyFingerprint'] + '`。旧脚本压缩归档、旧结果/回执与新脚本修复说明均绑定hash；本检查只核对已保存证据，不重跑场景。', '',
                '当前已签认明确子条件共' + str(sum(c['verification'] == '已验收' for row in data['items'] for c in row['acceptanceConditions'])) + '个；具体条件、整项和精确边界见原80表。全部452条件保留。正式策略集中触发、任务积压、旧快照过期和全系统回归场景覆盖仍需补证。']
    descriptive = data.get('completedDescriptiveExperiments')
    if descriptive:
        index = descriptive['indexDivergence']
        direction = index['directionSummary']
        out += ['', '## 两指数与单股的限定日线描述', '',
                index['from'] + '至' + index['through'] + '的119个提供日期邻接对：', '',
                '|描述性条件|次数/119|', '|---|---|',
                '|两指数方向相反|' + str(direction['oppositeIndexDirections']) + '|',
                '|两指数上涨而600000下跌|' + str(direction['bothIndicesUpStockDown']) + '|',
                '|两指数下跌而600000上涨|' + str(direction['bothIndicesDownStockUp']) + '|', '',
                '独立Fraction/Decimal算术复核差异' + str(index['mismatchCount']) + '。' + index['interpretation'] + '12月观测为0，不能补签原09。结果体指纹：`' + index['resultFingerprint'] + '`。', '',
                '逐对变化、27方向格、close与reported一致性以及中文解释见E-INDEX-REPORT/RESULT/INDEPENDENT/RUN；同窗价格变化不是可成交收益。']
    version = data.get('versionReconstruction')
    if version:
        out += ['', '## 本地版本接续与长期边界', '',
                '实际验证本地Git版本`' + version['sourceBaseCommit'] + '`的' + str(version['sourceFiles']) + '个源码文件、' + str(version['sourceBytes']) + '字节，源码指纹：`' + version['sourceFingerprint'] + '`。', '',
                version['interpretation'], '',
                '原压力driver压缩副本与旧manifest匹配，旧8case/summary/报告10份证据保持不变；当前future driver只有说明与测量元数据修订，没有重跑压力，不产生新性能数字。复核入口见E-RUNBOOK和E-VERSION-CHECK。']
    golden = data.get('goldenScenarioRegression')
    if golden:
        out += ['', '## 已进入原自动回归的三个扫描金样本', '',
                '封存up-100/down-100/strict-up-100三个合成小场景已接入原tests/*.test.js发现规则，实际定向' + str(golden['passed']) + '/3通过，失败/取消/跳过均0。' + golden['interpretation'], '',
                '原生Node spec输出及测试/driver/output哈希见E-GOLDEN-RECEIPT；不冒TAP、不冒完整组合CI。每子进程原内核禁网、512MiB old-space和20秒预算；只比较旧输入与业务投影，耗时/RSS不作断言。原73.a只签“接入既有回归”，其他覆盖条件仍保留。']
    archived = data.get('archivedDecisionProjection')
    if archived:
        counts = archived['conditionCounts']
        out += ['', '## 原封存决策解释与不可评价项', '',
                '单次原封存档案保留' + str(counts['rows']) + '行相关条件：pass ' + str(counts['pass']) + '、fail ' + str(counts['fail']) + '、unknown ' + str(counts['unknown']) + '；不是成功选股、失败信号、独立样本或共振票数。四个正式family均unknown，bazi四行均coverageOnly，不能升级正式判定。', '',
                '四类样本全部not-evaluable，sampleCount=null，可用独立成熟效果样本0；当前档案缺完整候选/选择/排除分母及身份绑定的成熟标签与基准，不能补成0失败或0正确拒绝。', '',
                '旧封存期限[1,5,20,60]完整保留，原五期限要求[1,3,5,10,20]另沿既有入口接续；数字交集1/5/20不表示协议、进出场、分母及基准同身份。原codeVersion.commit=null，只保留原源码指纹，未虚构已知Git提交。', '',
                archived['interpretation'] + '实际脚本/结果/原源hash与中文解释见E-ARCHIVED-REPORT/RESULT/RUN；本检查只校验已保存身份和原文，不重新执行投影或市场计算。']
    later = data.get('postIntegrationEvidence')
    if later:
        integration = later['integration']
        out += ['', '## 已合并准确组合与后批独立证据', '',
                '#1010准确e10完整15331/15331及浏览器门禁已正常合并；#1016准确ff0完整' + str(integration['backendPassed']) + '/15334、42检查及全浏览器成功，正常merge `' + integration['mergedCommit'] + '`。' + integration['interpretation'], '',
                '后批9000扫描、洪峰、控制继承与诊断属于当前后续分支，不挤入已合并1016，不代生产发布或80整项验收。', '',
                '9000合成上行唯一child成功：扫描' + f"{later['scan9000']['scanElapsedMs']:.3f}" + 'ms，wholechild ' + f"{later['scan9000']['wholeChildSeconds']:.6f}" + '秒，退出后maxRSS ' + str(later['scan9000']['postExitMaxRssKiB']) + 'KiB，eligible=0；未运行100股恢复probe。' + later['scan9000']['interpretation'] + '两种排序聚合差异导致的附加AssertionError保留，测量没有重跑。', '',
                '### 通知洪峰：虚拟调度不是实际送达', '',
                '|固定情景|提交task|排队拒绝/移除未派发|sink尝试|风险sink尝试|首次风险等待虚拟ms|', '|---|---|---|---|---|---|']
        for record in later['notificationFlood']['records']:
            delay = record['firstRiskAttemptDelayVirtualMs']
            out.append('|' + '|'.join(str(value) for value in [record['case']['id'], record['submitted'], record['final']['dropped'], record['sinkAttempts'], record['riskSinkAttempts'], delay if delay is not None else '未派发/过期拦截']) + '|')
        out += ['', later['notificationFlood']['interpretation'] + '独立固定场景算术差异0，不重跑queue；maxQ200/minGap1200/retry2/guard25000保持。', '',
                'hung普通任务在25秒guard后记结果未知1；风险于26200虚拟ms被实验10秒TTL hook拦截1。这两个结局分开，不能填成已发送/真实送达。队列不合并重复载荷，未穿过正式准入或上游去重；62.a/f仍未签。', '',
                '### 原控制与源失败诊断继续保留边界', '',
                '41条既有CI控制、21份准确源码已复用；原40事实保留，/dev/full仅临时内核ENOSPC。16来源/23字段事故上下文已继承，67.e/f只签文档源码继承，不认证缺失原stderr或生产根因。本次验收程序只校验保存结果/Git，不重跑故障、JS或压力。', '',
                '09:14 v2原BaoStock诊断0.620秒：connect errno111后send errno32，SDK10002007，无包发布且未查询日历/股票。08:27 v1原因仍未知；方法数非包数，SDK对象不是已认证服务回复；仅阻该源目标采集，不阻全部80。']
    fourth = data.get('fourthBatchEvidence')
    if fourth:
        pattern = fourth['pattern']
        out += ['', '## 第四批：原形态数学重建、时间隔离与未修缺口', '',
                fourth['candidateStatus'], '',
                '### 三个固定研究形态的有限真实归档描述', '',
                '|原研究定义|匹配|不匹配|未知|', '|---|---|---|---|']
        for summary in pattern['summaries']:
            out.append('|' + '|'.join(str(value) for value in [summary['id'], summary['counts']['pass'], summary['counts']['fail'], summary['counts']['unknown']]) + '|')
        box = pattern['summaries'][1]
        out += ['', '600000单股120根、360形态行；WEB箱体7次匹配=4段起点+3次连续、最长3，不是7次正式推荐或独立效果。T+5匹配均值约-0.658%、T+20约+2.468%，不匹配同窗描述参照为+1.149%/+3.911%；均是未复权close价格变化，不是可成交收益或因果价值。', '',
                '五期限600标签中561在原11-30资料截点内、39在原窗口外，后者不是对12-11当前成熟性的判定，不能借当前日期补12月行情。103未知形态行单列。正式41四类仍not-evaluable/sampleCount=null，独立正式成熟效果0；不签全部32或正式52。', '',
                '证据层级：oracle resultSha=`' + pattern['oracleResultSha256'] + '`绑定私有原runtime；public正文SHA=`' + pattern['publicFileSha256'] + '`，public投影指纹=`' + pattern['publicProjectionFingerprint'] + '`。' + pattern['interpretation'], '',
                '### 四个ambient组合与旧golden一致', '',
                fourth['ambient']['interpretation'] + '2015/2035 × UTC/上海、显式NOW=2026-11-04 15点、原source=simulated；input/projection/counts/bar身份4/4同旧up100，OS/父时钟不变，不重跑5000/9000或市场。', '',
                '### 原native数据准入：5反例已交接，核心未修', '',
                '一次9控制确认：' + '、'.join(fourth['nativeAudit']['counterexamples']) + '。' + fourth['nativeAudit']['interpretation'], '',
                'C原研究owner/root接续最低修复审查：保留原23:59:59.999上海截点、合法22/23点收件、legacy/gap与独立GPT/Python通道；不把日线截点改15点，不一刀切抑制独立通道。692文件只认证已列源码范围，未列间接依赖不冒运行时全闭包认证。', '',
                '本投影只核文件/来源hash、public指纹与已保存stdout/Git；不访问私有runtime、不重跑形态公式、扫描或native入口，不改正式策略。']
    remaining = data.get('remainingExecutabilityAudit')
    if remaining:
        out += ['', '## 原80剩余实核与可执行范围', '',
                'd135固定648f逐项实核，108个历史Git对象和原452条件身份只读核对；原28个笼统行已按其证据改为已证工程/局部实验、具体缺项、原owner及下一可执行动作。', '',
                remaining['meaning'], '',
                '原24/65/66/70仍可做有意义的有限同场组合，不是都被分钟/真实行情阻塞；本投影没有执行这些新组合，也不把原分轮证据相乘成全链。']
    repeated = data.get('repeatedPatternWindowStudy')
    if repeated:
        out += ['', '## 原37/38：段首与连续匹配的五期描述', '',
                '只复用五形态旧状态及同600标签，原分组与独立Decimal各一次，50组差异0；箱体段首4/连续3，粘合段首7/连续25且1个前态未知边界单列，另外三形态无可比较匹配。', '',
                repeated['meaning'], '',
                '没有重算形态、标签或行情；原37完整生成/确认/通知/失效时效仍缺原回执，正式38重复推荐效果与正式41四类样本仍不可评价，不据此调策略或通知。']
    environment = data.get('cleanEnvironmentEvidence')
    if environment:
        out += ['', '## 原77/76：清空继承环境的有限证据', '',
                '固定648f的原80 checker在6个非凭据变量、主Python -I -S -B及kernel拒网下完成；37个直接子命令按原合同运行。此为旧648f范围的新环境核验，不冒当前本投影已在同变体重新跑过。', '',
                environment['meaning'], '',
                'Node标准PATH版本探针ENOENT完整保留，不补PATH/安装或重试；知识恢复/查询未在该环境运行。主flags不自动传到helper，未认证全树imports/SDK不存在，实际仍同一Cloud Linux，不证明会员到期常驻、跨主机或永久免费。']
    metadata = data.get('versionMetadataIdentityAudit')
    if metadata:
        out += ['', '## 原版本回执与维护清单身份分层', '',
                metadata['meaning'], '',
                '旧receipt、工具及各stage清单/RUNBOOK Git原字节完整保留；本后批原verify新运行0。维护清单的同command/exit0不能冒各stage独立原stdout，也不能反向认证该verifier核过RUNBOOK；原77/78完整真实性不能因此签收。']
    cache = data.get('cacheLifecycleInheritance')
    if cache:
        out += ['', '## 原64/69等：旧快照与旧观察不复活的局部继承', '',
                cache['meaning'], '',
                '治理cache3条及生命周期4条literal原通过行，与缓存适配器1条文件wrapper通过行分别保存；wrapper内断言没有逐pass捕获，不相加冒八次新实验。七个固定Git文件不是全依赖闭包，不签真实正式信号/通知去重、全缓存/旧信号或策略衰减。']
    rules = data.get('executionRulesInheritance')
    if rules:
        out += ['', '## 原36/39及12/13：继承已有成交规则', '',
                '固定e10的' + str(rules['testFiles']) + '份测试、' + str(rules['sourceFiles']) + '份源码与' + str(rules['inheritedPassTitles']) + '个原CI literal通过标题，只有只读继承、没有新增交易或行情实验。', '',
                rules['meaning'], '',
                '原现代权威服务、四策略独立账户与legacy paper-replay必须分开；日线夹限价/滑点参数、前日量参与率、no-limit保守拒绝都不代表真实撮合。原12/13全市场涨跌停及原36全证券类型仍未验收。']
    ablation = data.get('nativeSubconditionAblation')
    if ablation:
        out += ['', '## 原46/48/49：四个固定价量子条件反事实', '',
                '只沿旧倍量/粘合资格和同600标签，四变体通过数' + '/'.join(str(x) for x in ablation['variantPassCounts']) + '，新增匹配' + '/'.join(str(x) for x in ablation['newMatchCounts']) + '；独立480状态核验matched、差异0，未知门禁不放宽。', '',
                ablation['meaning'], '',
                '本canonical只读核验将myrules.js、analysis.js、native-pattern-receipt.js从原plan.executionGitCommit `' + ablation['executionGitCommit'] + '`读取；后续合法core更改不等于旧研究损坏。其余原工具/产物按当前位置不可变哈希核验，不修改旧工具或回执，也不重算形态/标签。']
    fee = data.get('feeCashBoundary')
    if fee:
        out += ['', '## 原36/39：非常规已准入费用边界', '',
                '采集child退出0；原native与position ledger各调用1次，业务结局不同。native现金0、持仓100/成本3000、费用2000，11次拒绝透支退出；position ledger抛“' + fee['ledgerError'] + '”，最终现金/仓位/费用/收益均unknown/null。', '',
                fee['meaning'], '',
                '没有观察到最终负现金，拒绝返回可能是保护，不认定默认费用或生产bug。原stack未采，原完整实际返回报告私有保留；公开仅现金/订单/费用投影，无重试、正常费重复对照或收益发布。风险形态原独立Fraction退出1仍完整保留，不被本次登记/只读校验洗成成功。']
    out += ['', '## 执行与安全约束', '']
    out.extend('- ' + x for x in data['executionRules'])
    out += ['', '全部继承的安全约束：', '']
    out.extend('- ' + x for x in data['inheritedControls'])
    out += ['', '责任共享：', '']
    out.extend('- ' + owner + '：' + text for owner, text in data['sharedOwners'].items())
    out += ['', '## 维护入口', '',
            '仅检查投影/链接/原分母和阅读表一致性，不执行市场实验或全量回归：', '',
            '```sh', 'python3 V6_BO/docs/validation/digital-twin-20261211/check_acceptance_80.py --check', '```', '',
            '实际实验回执更新JSON后，用同一脚本的 `--write` 重生成中文投影；不得更改原项编号、删除原条件或失败证据。', '']
    return '\n'.join(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument('--check', action='store_true')
    action.add_argument('--write', action='store_true')
    parser.add_argument('--projection-only', action='store_true', help='non-authoritative maintenance: validate public projection and current receipts only; skip historical helpers')
    args = parser.parse_args()
    data = json.loads(DATA.read_text(encoding='utf-8'))
    count = validate(data, projection_only=args.projection_only)
    expected = render(data)
    if args.write:
        DOC.write_text(expected, encoding='utf-8')
    else:
        assert DOC.read_text(encoding='utf-8') == expected, 'Markdown projection drift; update JSON then --write'
    print(json.dumps({'originalItems':80, 'explicitConditions':sum(len(x['acceptanceConditions']) for x in data['items']), 'assetPathsExist':count, 'wholeItemsClaimedAccepted':sum(x['wholeItemAccepted'] for x in data['items']), 'conditionsClaimedAccepted':sum(c['verification'] == '已验收' for x in data['items'] for c in x['acceptanceConditions']), 'marketComputationsExecutedByThisValidator':0, 'projectionConsistent':True, 'fullCanonicalCheckExecuted':not args.projection_only, 'oldHelpersExecuted':not args.projection_only, 'validationMode':'projection-only-non-authoritative' if args.projection_only else 'full-canonical'}, ensure_ascii=False))


if __name__ == '__main__':
    main()
