#!/usr/bin/env python3
"""Read pinned Markdown as data; never import or execute candidate source."""
import argparse
import ast
import hashlib
import json
import re
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('skill', type=Path)
args = parser.parse_args()
raw = args.skill.read_bytes()
text = raw.decode('utf-8')
records, failures = [], []
for match in re.finditer(r'^```python[^\n]*\n(.*?)^```', text, re.M | re.S):
    start = text.count('\n', 0, match.start(1)) + 1
    try:
        tree = ast.parse(match.group(1))
    except SyntaxError as error:
        failures.append({'line': start, 'syntaxErrorLine': error.lineno})
        continue
    for node in tree.body:
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        records.append({
            'name': node.name,
            'signature': ast.unparse(node.args),
            'line': start + node.lineno - 1,
            'endLine': start + node.end_lineno - 1,
            'description': ast.get_docstring(node),
            'calls': sorted({ast.unparse(n.func) for n in ast.walk(node) if isinstance(n, ast.Call)}),
            'literalUrls': sorted({n.value for n in ast.walk(node) if isinstance(n, ast.Constant)
                                   and isinstance(n.value, str) and n.value.startswith(('https://', 'http://'))}),
            'admission': 'not-admitted',
            'permission': 'unknown',
            'fees': 'unknown',
            'storageRedistribution': 'unknown',
            'liveTest': None,
        })
print(json.dumps({'sourceSha256': hashlib.sha256(raw).hexdigest(),
                  'method': 'AST only; literal URLs are not a transitive upstream audit',
                  'functions': records, 'unparsedBlocks': failures}, ensure_ascii=False, indent=2))
