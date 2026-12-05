#!/usr/bin/env python3
"""Read-only inventory of exact Git bytes, duplicate blobs and delivery scopes."""
import argparse
from collections import Counter, defaultdict
import hashlib
import importlib.util
import json
from pathlib import Path, PurePosixPath
import re


def load_builder():
    source = Path(__file__).with_name('build-complete-engineering-bundle.py')
    spec = importlib.util.spec_from_file_location('engineering_bundle', source)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def category(name):
    parts = PurePosixPath(name).parts
    if parts[0] == 'archive':
        return 'historical-source'
    if name.startswith(('docs/validation/', 'V6_BO/docs/validation/')):
        return 'validation-evidence'
    if 'tests' in parts or parts[-1].startswith('_test') or '.test.' in parts[-1]:
        return 'tests'
    if parts[-1].endswith(('.onnx', '.pt', '.pth', '.pkl', '.safetensors')):
        return 'model-weights'
    if 'scripts' in parts or 'tools' in parts or parts[0] == '.github':
        return 'development-and-operations-tools'
    if parts[0] == 'docs' or name.endswith('.md'):
        return 'documentation'
    return 'source-config-resources'


def audit(repo, sha):
    if not isinstance(sha, str) or not re.fullmatch(r'[0-9a-f]{40}', sha):
        raise ValueError('Require an exact 40-character source commit SHA')
    builder = load_builder()
    if builder.git(repo, 'rev-parse', '--verify', sha+'^{commit}').decode().strip() != sha:
        raise ValueError('Source SHA must resolve to the exact commit')
    entries = builder.tree_files(repo, sha)
    paths = {entry[0] for entry in entries}
    groups, sizes, categories, profiles = defaultdict(list), {}, Counter(), Counter()
    references, unresolved = [], []
    imports = re.compile(r'''(?:require\s*\(\s*|\bfrom\s+|\bimport\s*\(\s*|\bimport\s*)['"](\.[^'"\n]+)['"]''')
    for name, mode, oid, data in builder.fetch_blobs(repo, entries):
        size = len(data)
        sizes[name] = size
        categories[category(name)] += size
        groups[(hashlib.sha256(data).hexdigest(), size)].append(name)
        for profile in ('full', 'development', 'runtime'):
            if builder.included(name, profile):
                profiles[profile] += size
        if not name.endswith(('.js', '.mjs', '.cjs')) or not builder.included(name, 'runtime'):
            continue
        for match in imports.finditer(data.decode('utf-8', 'replace')):
            import posixpath
            target = posixpath.normpath(posixpath.join(str(PurePosixPath(name).parent), match[1]))
            resolved = next((p for p in (target, target+'.js', target+'.mjs', target+'.json', target+'/index.js') if p in paths), None)
            row = {'consumer': name, 'request': match[1], 'target': resolved}
            if resolved:
                row['runtimeIncluded'] = builder.included(resolved, 'runtime')
                references.append(row)
            else:
                unresolved.append(row)
    duplicates = [{'sha256': digest, 'bytesEach': size, 'paths': names,
                   'action': 'retained; verify consumers and compatibility before any removal'}
                  for (digest, size), names in groups.items() if len(names) > 1]
    duplicates.sort(key=lambda row: row['bytesEach'] * (len(row['paths'])-1), reverse=True)
    return {'schemaVersion': 1, 'sourceSha': sha, 'gitTree': builder.git(repo, 'rev-parse', sha+'^{tree}').decode().strip(),
            'trackedFiles': len(entries), 'sourceBytes': sum(sizes.values()), 'categoriesBytes': dict(categories),
            'deliveryPayloadBytes': dict(profiles), 'duplicateGroups': duplicates,
            'staticRelativeImports': references, 'unresolvedStaticRelativeImports': unresolved,
            'runtimeImportsIntoExcludedFiles': [r for r in references if not r['runtimeIncluded']],
            'limits': 'Static JavaScript literals only. Dynamic, Python, filesystem and network dependencies require runtime checks. Duplicates are observations, not deletion approval.'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument('--sha', required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    report = audit(args.repo.resolve(), args.sha)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    # Create a new report only; never overwrite existing evidence.
    with args.output.open('x', encoding='utf-8') as output:
        output.write(json.dumps(report, ensure_ascii=False, indent=2)+'\n')
    print(json.dumps({key: report[key] for key in ('sourceSha', 'trackedFiles', 'sourceBytes', 'deliveryPayloadBytes')}))
