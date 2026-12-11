"""Offline extension of existing module inventory: static research dependencies only.
No runtime imports, vendor requests, private datasets or production writes.
"""
import hashlib,json,pathlib,re,subprocess
root=pathlib.Path(__file__).resolve().parents[4]
files=sorted(p for p in (root/'V6_BO').rglob('*') if p.is_file() and p.suffix in ('.js','.mjs','.cjs','.py') and any(p.is_relative_to(root/'V6_BO'/d) for d in ('src','tests','scripts')) and 'node_modules' not in p.parts)
texts={p:p.read_text(errors='replace') for p in files}
imports={p:[] for p in files}
unresolved=[]
for p,txt in texts.items():
 for spec in re.findall(r'''(?:require\s*\(\s*|from\s+|import\s*\(\s*)['"](\.[^'"\n]+)['"]''',txt):
  target=(p.parent/spec).resolve()
  found=next((q for q in [target,*[pathlib.Path(str(target)+s) for s in ('.js','.mjs','.cjs','.py')],target/'index.js'] if q in imports),None)
  if found: imports[found].append(str(p.relative_to(root)))
  else: unresolved.append({'caller':str(p.relative_to(root)),'specifier':spec})
rows=[]
for p,txt in texts.items():
 if not p.is_relative_to(root/'V6_BO/src') or not re.search(r'research|factor|learning|strategy|pattern|regime|sector|backtest|signal|score|risk',p.name): continue
 consumers=sorted(set(imports[p])); rows.append({'path':str(p.relative_to(root)),'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'declaredFunctions':re.findall(r'^(?:async\s+)?function\s+(\w+)\s*\(',txt,re.M),'literalImporters':consumers,'testImporters':sum('/tests/' in s for s in consumers),'nonTestImporters':sum('/tests/' not in s for s in consumers),'runtimeUse':'unknown','historicalEffect':'not-certified','classification':'static-imports-found' if consumers else 'requires-dynamic-consumer-review'})
report={'schemaVersion':1,'baseline':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),'scope':'existing V6_BO src research/strategy/data-quality module filenames; static literal relative imports in src/tests/scripts','limitations':['Not a complete semantic capability registry','Dynamic imports, exports/reexports, string/HTTP/CLI consumers are not resolved','No importer does not prove unused; an importer does not prove execution','No production or private data examined'],'modules':rows,'unresolvedLiteralImports':unresolved}
out=pathlib.Path(__file__).with_name('inventory.json');out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'modules':len(rows),'requiresDynamicReview':sum(not r['literalImporters'] for r in rows),'unresolvedImports':len(unresolved),'runtimeCoverage':None}))
