#!/usr/bin/env python3
"""Package an exact Git source revision; never copy a developer's runtime state."""
import argparse
import base64
from datetime import datetime, timezone
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tarfile
from urllib.parse import urlsplit
import zipfile

SOURCE_DIRS = {'src', 'scripts', 'strategies', 'public', 'config', 'tools', 'third_party'}
SOURCE_FILES = {'package.json', 'package-lock.json', 'themeMap.json',
                'requirements-research-sources.txt', 'requirements-six-photo-sources.txt'}
PRIVATE_PARTS = {'.fayo-owner-recovery', 'data', 'durable', '.git', 'node_modules', '__pycache__', '.kline_cache', '.workbuddy', '.holdings_bak'}
PRIVATE_FILES = {'config.json', 'access.json', 'holdings.json', 'paper.json', 'pushlog.json',
                 'stats.json', 'changes_state.json', '.holdings_ops.json', '.holdings_pull_history.json', '.holdings_push.json',
                 'news.json', 'news-journal-tip.json', 'owner-setup-token', 'stocks_snapshot.json',
                 'learnall.json', 'learn_history.json', 'ztpre.json'}
# Cover the original fixed stage and the .<basename>.<uuid> rollback pair.
PRIVATE_PREFIXES = tuple(form for name in PRIVATE_FILES
                         for form in (name + '.', '.' + name + '.', '.' + name + '-'))
SUFFIXES = {'.sh', '.js', '.ps1', '.cmd', '.md', '.json'}
CONTROL_DIR = 'deploy/windows-host'
ENV_FILE = re.compile(r'\.env(?:\.|$)', re.I)
SHA = re.compile(r'[a-f0-9]{40}')
CI = re.compile(r'https://github\.com/solviq87-cpu/v6-stock-system/actions/runs/[0-9]+')


def safe_path(value):
    p = PurePosixPath(value)
    if (not value or p.is_absolute() or str(p) != value or
            any(x in {'', '.', '..'} for x in p.parts) or
            any(c in value for c in '\\\r\n\x00:')):
        raise ValueError('unsafe-archive-path')
    return p


def private_name(value):
    name = value.casefold()
    return (name in PRIVATE_FILES or name.startswith(PRIVATE_PREFIXES)
            or name.startswith('.env') or ENV_FILE.search(name) is not None)


def selected(value):
    p = safe_path(value)
    if any(part.casefold() in PRIVATE_PARTS for part in p.parts) or private_name(p.name):
        return False
    if p.suffix.lower() in {'.pem', '.key', '.pfx', '.p12', '.zip'}:
        return False
    if len(p.parts) == 1:
        # Several required modules (including durable push log code) begin with _.
        return p.suffix == '.js' or value in SOURCE_FILES
    return p.parts[0] in SOURCE_DIRS


def git(repo, *args):
    result = subprocess.run(['git', '-C', str(repo), *args], stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, check=False, timeout=60)
    if result.returncode:
        raise ValueError('git-source-unavailable')
    return result.stdout


def python_requirement_hashes(payload):
    """Bind all shipped requirement/constraint declarations, including model directories."""
    pattern = re.compile(r'(?:requirements|constraints)(?:[-_.][\w.-]+)?\.txt', re.I)
    return {p: hashlib.sha256(data).hexdigest() for p, data in sorted(payload.items())
            if pattern.fullmatch(PurePosixPath(p).name)}


def dependency_inventory(payload):
    """Inventory lockfile declarations, never installed files or legal approval."""
    def unique_object(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError('invalid-lockfile-duplicate-key')
            result[key] = value
        return result

    def invalid_constant(_):
        raise ValueError('invalid-lockfile-number')

    def read_manifest(raw, failure):
        try:
            obj = json.loads(raw, object_pairs_hook=unique_object, parse_constant=invalid_constant)
        except (ValueError, TypeError, UnicodeError) as exc:
            raise ValueError(failure) from exc
        if not isinstance(obj, dict):
            raise ValueError(failure)
        return obj

    sections = ('dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies')
    dep_name = re.compile(r'(?:@[a-zA-Z0-9._-]+/)?[a-zA-Z0-9._-]+')
    exact_version = re.compile(r'[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?(?:\+[a-zA-Z0-9.-]+)?')

    def declarations(obj):
        result = {}
        for section in sections:
            values = obj.get(section, {})
            if not isinstance(values, dict) or any(
                    not dep_name.fullmatch(name) or any(p in {'.', '..'} for p in name.split('/'))
                    or not isinstance(spec, str) or not spec.strip() for name, spec in values.items()):
                raise ValueError('invalid-lockfile-declarations')
            result[section] = values
        return result

    manifest = read_manifest(payload['package.json'], 'invalid-package-manifest') if 'package.json' in payload else None
    declared = declarations(manifest) if manifest is not None else None
    lock_bytes = payload.get('package-lock.json')
    if lock_bytes is None:
        packages = {}
        lock_status = 'missing'
    else:
        lock = read_manifest(lock_bytes, 'invalid-lockfile-json')
        if type(lock.get('lockfileVersion')) is not int or lock['lockfileVersion'] not in (2, 3):
            raise ValueError('invalid-lockfile-version')
        if not isinstance(lock.get('packages'), dict):
            raise ValueError('invalid-lockfile-packages')
        packages = lock['packages']
        lock_status = 'declared'
    root_status = 'manifest-missing' if declared is None else 'lock-missing' if lock_bytes is None else 'root-record-missing'
    unresolved = 0
    nonexact = 0
    if declared is not None and lock_bytes is not None and '' in packages:
        if not isinstance(packages[''], dict):
            raise ValueError('invalid-lockfile-component')
        locked = declarations(packages[''])
        root_status = 'declared-root-match' if locked == declared else 'review-required'
        # Optional and peer dependencies may be absent on some platforms. Report
        # that as an unresolved review item rather than claiming installation.
        for section in sections:
            for name, spec in declared[section].items():
                entry = packages.get('node_modules/' + name)
                if not isinstance(entry, dict):
                    unresolved += 1
                elif exact_version.fullmatch(spec):
                    if entry.get('version') != spec:
                        unresolved += 1
                else:
                    nonexact += 1
        if unresolved:
            root_status = 'review-required'
    # Only these exact SPDX identifiers are projected; arbitrary license text and
    # source URLs may contain private data. Unknown declarations require review.
    license_ids = {'0BSD', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'CC0-1.0',
                   'ISC', 'MIT', 'MPL-2.0', 'Unlicense', 'Python-2.0'}
    location_pattern = r'(?:node_modules/(?:@[a-zA-Z0-9._-]+/)?[a-zA-Z0-9._-]+/)*node_modules/(?:@[a-zA-Z0-9._-]+/)?[a-zA-Z0-9._-]+'
    components = []
    for location, value in sorted(packages.items()):
        if not isinstance(value, dict):
            raise ValueError('invalid-lockfile-component')
        if not location:
            continue
        if not re.fullmatch(location_pattern, location) or any(part in {'.', '..'} for part in location.split('/')):
            raise ValueError('invalid-lockfile-component-path')
        name = location.split('node_modules/')[-1]
        for flag in ('dev', 'optional', 'devOptional', 'link', 'hasInstallScript'):
            if flag in value and type(value[flag]) is not bool:
                raise ValueError('invalid-lockfile-component-flag')
        version = value.get('version')
        if not isinstance(version, str) or not re.fullmatch(r'[a-zA-Z0-9.+_-]{1,120}', version):
            raise ValueError('invalid-lockfile-component')
        ref = 'npm:' + location + '@' + version
        component = {'type': 'library', 'name': name, 'version': version,
                     'bom-ref': ref, 'scope': 'optional' if any(value.get(flag) is True for flag in ('dev', 'optional', 'devOptional')) else 'required'}
        integrity = value.get('integrity')
        hashes = {}
        if 'integrity' in value:
            if not isinstance(integrity, str) or not integrity.split():
                raise ValueError('invalid-lockfile-integrity')
            for token in integrity.split():
                match = re.fullmatch(r'(sha1|sha256|sha384|sha512)-([A-Za-z0-9+/]+={0,2})', token)
                if not match:
                    raise ValueError('invalid-lockfile-integrity')
                try:
                    raw = base64.b64decode(match[2], validate=True)
                except ValueError as exc:
                    raise ValueError('invalid-lockfile-integrity') from exc
                bits = 160 if match[1] == 'sha1' else int(match[1][3:])
                if len(raw) != bits // 8 or base64.b64encode(raw).decode('ascii') != match[2]:
                    raise ValueError('invalid-lockfile-integrity')
                alg = 'SHA-1' if bits == 160 else 'SHA-' + str(bits)
                if alg in hashes and hashes[alg] != raw.hex():
                    raise ValueError('invalid-lockfile-integrity-conflict')
                hashes[alg] = raw.hex()
            component['hashes'] = [{'alg': alg, 'content': content} for alg, content in sorted(hashes.items())]
        integrity_status = ('missing' if not hashes else 'weak-sha1-only' if set(hashes) == {'SHA-1'}
                            else 'strong-digest-declared')
        declared_license = value.get('license')
        license_status = 'missing' if declared_license is None else 'review-required'
        if isinstance(declared_license, str) and declared_license in license_ids:
            component['licenses'] = [{'license': {'id': declared_license}}]
            license_status = 'recognized-id-declared'
        source_status = 'missing' if 'resolved' not in value else 'review-required'
        try:
            resolved = urlsplit(value['resolved']) if isinstance(value.get('resolved'), str) else None
            if (resolved and resolved.scheme == 'https' and resolved.hostname == 'registry.npmjs.org'
                    and resolved.port in (None, 443) and not resolved.username and not resolved.password
                    and not resolved.query and not resolved.fragment and not value.get('link')
                    and resolved.path == '/' + name + '/-/' + name.rsplit('/', 1)[-1] + '-' + version + '.tgz'):
                source_status = 'registry-tarball-declared'
        except ValueError:
            pass
        component['properties'] = [{'name': 'fayo:integrity-metadata', 'value': integrity_status},
                                   {'name': 'fayo:license-metadata', 'value': license_status},
                                   {'name': 'fayo:source-metadata', 'value': source_status},
                                   {'name': 'fayo:install-script-declared', 'value': 'yes' if value.get('hasInstallScript') else 'not-declared'}]
        components.append(component)
    return {'bomFormat': 'CycloneDX', 'specVersion': '1.5', 'version': 1,
            'metadata': {'lifecycles': [{'phase': 'pre-build'}],
                         'properties': [{'name': 'fayo:inventory-scope', 'value': 'npm-lockfile;not-installed-runtime'},
                                        {'name': 'fayo:lockfile-status', 'value': lock_status},
                                        {'name': 'fayo:manifest-lock-alignment', 'value': root_status},
                                        {'name': 'fayo:unresolved-direct-declarations', 'value': str(unresolved) if root_status in ('declared-root-match', 'review-required') else 'unknown'},
                                        {'name': 'fayo:nonexact-direct-declarations-not-resolved', 'value': str(nonexact) if root_status in ('declared-root-match', 'review-required') else 'unknown'},
                                        {'name': 'fayo:python-requirement-files', 'value': str(len(python_requirement_hashes(payload)))},
                                        {'name': 'fayo:artifact-verification', 'value': 'not-performed'},
                                        {'name': 'fayo:license-verification', 'value': 'not-performed'},
                                        {'name': 'fayo:vulnerability-scan', 'value': 'not-performed'},
                                        {'name': 'fayo:optional-python-environment', 'value': 'not-inspected'}]},
            'components': components}

def build_bundle(repo, sha, controls, output, ci_url=None, *, personal=False):
    build_started_at = datetime.now(timezone.utc).isoformat()
    if not isinstance(sha, str) or not SHA.fullmatch(sha):
        raise ValueError('full-source-sha-required')
    if ci_url is not None and not CI.fullmatch(ci_url):
        raise ValueError('invalid-ci-url')
    if git(repo, 'rev-parse', '--verify', sha + '^{commit}').decode().strip() != sha:
        raise ValueError('source-is-not-exact-commit')
    output, controls = Path(output), Path(controls)
    if controls.absolute() != (Path(repo) / 'V6_BO' / CONTROL_DIR).absolute():
        raise ValueError('controls-must-use-source-commit')
    if output.exists() or output.is_symlink():
        raise ValueError('output-already-exists')
    # Apply the existing allowlist before materializing the tar. Evidence,
    # documentation and tests share the Git tree but are not host payload.
    # Keep path validation for the entire source and all existing byte caps.
    tree = sha + ':V6_BO'
    names = git(repo, 'ls-tree', '-rz', '--name-only', tree).split(b'\0')
    paths = set()
    for raw in names:
        if not raw:
            continue
        name = str(safe_path(raw.decode('utf-8')))
        if name.startswith(CONTROL_DIR + '/'):
            paths.add(CONTROL_DIR)
        elif selected(name):
            paths.add(PurePosixPath(name).parts[0])
    if CONTROL_DIR not in paths or 'server.js' not in paths:
        raise ValueError('required-runtime-source-missing')
    inventory = None
    if personal:
        # Resolve literal dependencies only in the exact, clean source checkout.
        # The package still reads all bytes from Git and applies original exclusions.
        if (git(repo, 'rev-parse', 'HEAD').decode().strip() != sha or
                git(repo, 'status', '--porcelain', '--untracked-files=all', '--', 'V6_BO')):
            raise ValueError('personal-build-requires-clean-head')
        root = Path(repo) / 'V6_BO'
        subprocess.run(['node', 'scripts/sw-cache-version.js', '--check'], cwd=root,
                       check=True, stdout=subprocess.PIPE, timeout=30)
        inventory = set(json.loads(subprocess.check_output(
            ['node', 'scripts/personal-architecture.cjs', '--payload'], cwd=root, timeout=60)))
        if not inventory or not all(selected(name) for name in inventory):
            raise ValueError('personal-unsafe-payload')
        paths = inventory | {CONTROL_DIR}
    archive = git(repo, '--literal-pathspecs', 'archive', '--format=tar', tree, '--', *sorted(paths))
    if len(archive) > 128 * 1024 * 1024:
        raise ValueError('source-archive-too-large')
    payload, launchers = {}, {}
    with tarfile.open(fileobj=io.BytesIO(archive)) as source:
        for entry in source:
            name = str(safe_path(entry.name.rstrip('/')))
            if name == CONTROL_DIR and entry.isdir():
                continue
            if name.startswith(CONTROL_DIR + '/'):
                control = name[len(CONTROL_DIR) + 1:]
                if ('/' in control or private_name(control) or not entry.isfile() or
                        PurePosixPath(control).suffix not in SUFFIXES or entry.size > 256 * 1024):
                    raise ValueError('invalid-control-file')
                data = source.extractfile(entry).read()
                if len(data) != entry.size:
                    raise ValueError('source-size-mismatch')
                # Windows line endings are the only transformation of Git bytes.
                if PurePosixPath(control).suffix in {'.ps1', '.cmd'}:
                    data = data.replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
                launchers[control] = data
                continue
            if not selected(name):
                continue
            if entry.isdir():
                continue
            if not entry.isfile() or entry.size > 16 * 1024 * 1024:
                raise ValueError('non-regular-or-oversized-source')
            data = source.extractfile(entry).read()
            if len(data) != entry.size:
                raise ValueError('source-size-mismatch')
            payload[name] = data
    if personal and set(payload) != inventory:
        raise ValueError('personal-inventory-mismatch')
    if not {'server.js', 'package.json'}.issubset(payload):
        raise ValueError('required-runtime-source-missing')
    if sum(map(len, payload.values())) > 64 * 1024 * 1024:
        raise ValueError('runtime-payload-too-large')
    files = {'payload/' + p: data for p, data in payload.items()}
    required = {'init.sh', 'start.sh', 'check.sh', 'stop.sh', 'host-runtime.js', 'install-node.sh',
                'windows-host.ps1', 'START.cmd', 'README.zh-CN.md'}
    # Older revisions remain buildable with their own launchers. A launcher that
    # advertises new actions must ship the exact same revision's dependencies.
    launcher = launchers.get('windows-host.ps1', b'')
    if b'ApplyUpdate' in launcher:
        required.update({'safe-updater.js', 'update.sh', 'host-audit.js', 'host-audit.sh',
                         'host-network-check.js', 'network-check.sh'})
    if b'WatchUpdates' in launcher:
        required.update({'watch-updates.js', 'watch-updates.sh', 'safe-updater.js'})
    if 'TianShu-Install.cmd' in launchers:
        required.add('TianShu-FirstRun.ps1')
    if personal:
        # Use the same guarded Linux/WSL host; omit Windows auto-update and
        # publishing entry points until their separate release validation.
        required = {'init.sh', 'start.sh', 'check.sh', 'stop.sh', 'host-runtime.js', 'PERSONAL.md'}
        launchers = {name: data for name, data in launchers.items() if name in required}
    files.update(launchers)
    if not required.issubset(files):
        raise ValueError('required-controls-missing')
    provenance = {'schemaVersion': 1, 'sourceSha': sha,
                  'sourceTree': git(repo, 'rev-parse', sha + '^{tree}').decode().strip(),
                  'sourceCommittedAt': git(repo, 'show', '-s', '--format=%cI', sha).decode().strip(),
                  'builder': 'V6_BO/scripts/build-windows-host-bundle.py',
                  'builderSha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
                  'dependencyLockSha256': hashlib.sha256(payload['package-lock.json']).hexdigest() if 'package-lock.json' in payload else None,
                  'pythonRequirementHashes': python_requirement_hashes(payload),
                  'buildTimeBasis': 'external-build-receipt',
                  'ciReference': ci_url, 'ciVerified': False, 'signatureVerified': False,
                  'installedDependenciesVerified': False,
                  'rollbackPolicy': 'preserve-current-business-records-and-revert-program-only'}
    sbom = dependency_inventory(payload)
    manifest = {'schemaVersion': 1, 'sourceSha': sha, 'provenance': provenance, 'sbom': sbom,
                'files': [{'path': p, 'sha256': hashlib.sha256(data).hexdigest()} for p, data in sorted(payload.items())]}
    files['manifest.json'] = (json.dumps(manifest, ensure_ascii=True, indent=2) + '\n').encode()
    files['source.json'] = (json.dumps({'sourceSha': sha, 'controlsSourceSha': sha, 'ciUrl': ci_url,
                                      'scope': 'windows-wsl-local-backend', 'productionDeployed': False,
                                      'accountMigrationPerformed': False, 'provenance': provenance,
                                      'sbomManifestField': 'manifest.json#/sbom'}, indent=2) + '\n').encode()
    if len({p.casefold() for p in files}) != len(files):
        raise ValueError('windows-case-collision')
    files['SHA256SUMS.txt'] = ''.join(hashlib.sha256(data).hexdigest() + '  ' + p + '\n'
                                     for p, data in sorted(files.items())).encode()
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open('xb') as stream, zipfile.ZipFile(stream, 'w', zipfile.ZIP_DEFLATED) as bundle:
        for name, data in sorted(files.items()):
            info = zipfile.ZipInfo('tian-shu-windows-host/' + name, (2026, 11, 13, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (0o100700 if name.endswith('.sh') else 0o100600) << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            bundle.writestr(info, data)
    return {'code': 'bundle-created', 'sourceSha': sha, 'payloadFiles': len(payload),
            'payloadBytes': sum(map(len, payload.values())), 'bundleBytes': output.stat().st_size,
            'bundleHash': hashlib.sha256(output.read_bytes()).hexdigest(),
            'productionDeployed': False, 'ciUrl': ci_url,
            'buildStartedAt': build_started_at, 'buildFinishedAt': datetime.now(timezone.utc).isoformat(),
            'builderPython': '.'.join(map(str, sys.version_info[:3])),
            'manifestSha256': hashlib.sha256(files['manifest.json']).hexdigest(),
            'sbomComponentCount': len(sbom['components']), 'ciVerified': False, 'signatureVerified': False}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--sha', required=True)
    parser.add_argument('--output', required=True)
    parser.add_argument('--repo', type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument('--controls', type=Path)
    parser.add_argument('--ci-url')
    parser.add_argument('--personal', action='store_true')
    args = parser.parse_args()
    controls = args.controls or args.repo / 'V6_BO/deploy/windows-host'
    print(json.dumps(build_bundle(args.repo, args.sha, controls, args.output, args.ci_url, personal=args.personal)))


if __name__ == '__main__':
    main()
