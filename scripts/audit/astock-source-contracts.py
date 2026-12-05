#!/usr/bin/env python3
"""Static facts from candidate Markdown; never import or execute upstream code."""
import argparse
import ast
import copy
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

SENSITIVE = re.compile(r'token|secret|password|credential|cookie|api_?key|access_?(?:key|code)|share_?code|webhook|authorization', re.I)
CODE_HOSTS = {'github.com', 'raw.githubusercontent.com', 'gitlab.com', 'gitee.com', 'pypi.org'}

def safe_url(value):
    try:
        p = urlsplit(value)
        if p.scheme not in ('http', 'https') or not p.hostname:
            return '<unparseable-url>'
        host = p.hostname + (':' + str(p.port) if p.port else '')
        query = urlencode([(k, '<redacted>') for k, _ in parse_qsl(p.query, keep_blank_values=True)])
        url_path = re.sub(r'(?i)((?:token|secret|api_?key|access_?(?:key|code)|share_?code)[=/])[^/]+', r'\1<redacted>', p.path)
        return urlunsplit((p.scheme, host, url_path, query, '<redacted>' if p.fragment else ''))
    except ValueError:
        return '<unparseable-url>'

def safe_signature(args):
    args = copy.deepcopy(args)
    class RedactLiteralUrls(ast.NodeTransformer):
        def visit_Constant(self, node):
            if isinstance(node.value, str) and node.value.startswith(('https://', 'http://')):
                return ast.copy_location(ast.Constant(value=safe_url(node.value)), node)
            return node
        def visit_Dict(self, node):
            self.generic_visit(node)
            for i, key in enumerate(node.keys):
                if isinstance(key, ast.Constant) and isinstance(key.value, str) and SENSITIVE.search(key.value):
                    node.values[i] = ast.Constant(value='<redacted>')
            return node
    args = RedactLiteralUrls().visit(args)
    redacted = []
    positional = args.posonlyargs + args.args
    for i, default in enumerate(args.defaults):
        name = positional[len(positional) - len(args.defaults) + i].arg
        if SENSITIVE.search(name):
            args.defaults[i] = ast.Constant(value='<redacted>')
            redacted.append(name)
    for i, default in enumerate(args.kw_defaults):
        if default is not None and SENSITIVE.search(args.kwonlyargs[i].arg):
            args.kw_defaults[i] = ast.Constant(value='<redacted>')
            redacted.append(args.kwonlyargs[i].arg)
    return ast.unparse(args), redacted

def call_name(node):
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        return call_name(node.value) + '.' + node.attr
    return '<dynamic>'

def urls_in(node):
    return {safe_url(n.value) for n in ast.walk(node) if isinstance(n, ast.Constant)
            and isinstance(n.value, str) and n.value.startswith(('https://', 'http://'))}

def audit_source(text, registry):
    if len(text.encode('utf-8')) > 8 * 1024 * 1024:
        raise ValueError('source exceeds static audit budget')
    if not isinstance(registry, dict) or registry.get('schemaVersion') != 1 or not isinstance(registry.get('sources'), list):
        raise ValueError('invalid source registry')
    domains = {}
    for row in registry['sources']:
        if not isinstance(row, dict):
            continue
        group, route = row.get('upstreamGroup'), row.get('id')
        if not isinstance(group, str) or not re.fullmatch(r'[a-z][a-z0-9-]{0,63}', group) or not isinstance(route, str):
            continue
        try:
            host = urlsplit(row.get('evidenceUrl', '')).hostname
        except ValueError:
            host = None
        if not host or host in CODE_HOSTS:
            continue
        host = host.removeprefix('www.')
        domains.setdefault(host, set()).add((group, route))
    records, failures, globals_by_name, names = [], [], {}, {}
    for match in re.finditer(r'^```python[^\n]*\n(.*?)^```', text, re.M | re.S):
        start = text.count('\n', 0, match.start(1)) + 1
        try:
            tree = ast.parse(match.group(1))
        except SyntaxError as error:
            failures.append({'line': start, 'syntaxErrorLine': error.lineno})
            continue
        for node in tree.body:
            if isinstance(node, (ast.Assign, ast.AnnAssign)):
                value = node.value
                for target in node.targets if isinstance(node, ast.Assign) else [node.target]:
                    if isinstance(target, ast.Name):
                        globals_by_name.setdefault(target.id, set()).update(urls_in(value))
            if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            if len(records) >= 4096:
                raise ValueError('function count exceeds static audit budget')
            signature, redacted = safe_signature(node.args)
            bound = {a.arg for a in node.args.posonlyargs + node.args.args + node.args.kwonlyargs}
            bound.update(n.id for n in ast.walk(node) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store))
            bound.update(n.name for n in ast.walk(node) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and n is not node)
            bound.update(alias.asname or alias.name.split('.')[0] for n in ast.walk(node) if isinstance(n, (ast.Import, ast.ImportFrom)) for alias in n.names)
            if node.args.vararg:
                bound.add(node.args.vararg.arg)
            if node.args.kwarg:
                bound.add(node.args.kwarg.arg)
            referenced = {n.id for n in ast.walk(node) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load)} - bound
            description = (ast.get_docstring(node) or '').split('\n')[0][:1000]
            description = re.sub(r'https?://[^\s<>"\']+', lambda m: safe_url(m[0]), description)
            description = re.sub(r'(?i)((?:token|secret|password|credential|cookie|api_?key|authorization)\s*[:=]\s*)[^\s,;]+', r'\1<redacted>', description)
            record = {'name': node.name, 'signature': signature, 'redactedDefaults': redacted,
                      'line': start + node.lineno - 1, 'endLine': start + node.end_lineno - 1,
                      'description': description or None,
                      'calls': sorted({call_name(n.func) for n in ast.walk(node) if isinstance(n, ast.Call)}),
                      'literalUrls': sorted(urls_in(node)), 'referencedGlobals': sorted(referenced),
                      'callableReferences': sorted({n.func.id for n in ast.walk(node) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id not in bound}),
                      'admission': 'not-admitted', 'permission': 'unknown', 'fees': 'unknown',
                      'storageRedistribution': 'unknown', 'liveTest': None, 'upstreamIndependenceVerified': False}
            names.setdefault(node.name, []).append(len(records))
            records.append(record)
    for index, record in enumerate(records):
        seen, pending, urls, ambiguity = set(), [index], set(), set()
        while pending:
            current = pending.pop()
            if current in seen:
                continue
            seen.add(current)
            row = records[current]
            urls.update(row['literalUrls'])
            for name in row['referencedGlobals']:
                urls.update(globals_by_name.get(name, ()))
                if len(globals_by_name.get(name, ())) > 1:
                    ambiguity.add('global:' + name)
            for name in row['callableReferences']:
                targets = names.get(name, [])
                if len(targets) > 1:
                    ambiguity.add('function:' + name)
                pending.extend(targets)
        groups, routes = set(), set()
        for url in urls:
            host = urlsplit(url).hostname if url != '<unparseable-url>' else None
            if not host:
                continue
            for domain, matches in domains.items():
                if host == domain or host.endswith('.' + domain):
                    for group, route in matches:
                        groups.add(group)
                        routes.add(route)
        record.update({'reachableFunctionNames': sorted({records[i]['name'] for i in seen}),
                       'reachableUrlTemplates': sorted(urls), 'ambiguousBindings': sorted(ambiguity),
                       'candidatePublisherGroups': sorted(groups), 'samePublisherRegistryRoutes': sorted(routes),
                       'routeSelectionAmbiguous': bool(ambiguity) or len(groups) > 1,
                       'mappingScope': 'static-host-overlap-only-not-interface-equivalence-or-permission'})
    return {'sourceSha256': hashlib.sha256(text.encode('utf-8')).hexdigest(),
            'method': 'bounded AST and possible call/global references; no code execution or network',
            'staticExtractionComplete': not failures, 'uniqueFunctionNames': len(names),
            'functions': records, 'unparsedBlocks': failures}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('skill', type=Path)
    parser.add_argument('--registry', type=Path, default=Path(__file__).resolve().parents[2] / 'V6_BO/config/data-source-registry-2026.json')
    args = parser.parse_args()
    raw_registry = args.registry.read_bytes()
    result = audit_source(args.skill.read_text(encoding='utf-8'), json.loads(raw_registry))
    result['registrySha256'] = hashlib.sha256(raw_registry).hexdigest()
    print(json.dumps(result, ensure_ascii=False, indent=2))

if __name__ == '__main__':
    main()
