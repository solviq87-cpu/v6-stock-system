const {deflateRawSync}=require('node:zlib');
// Only static, human-readable Chinese prose used as expression values is packed.
// Never pack program code, property keys, directives, module paths, URLs or tokens.
function packPublicText(bundle,ts){
  const binding='__fyT';
  if(new RegExp('\\b'+binding+'\\b').test(bundle))throw Error('Reserved standalone text binding in native bundle');
  const ast=ts.createSourceFile('standalone.js',bundle,ts.ScriptTarget.ES2020,true,ts.ScriptKind.JS);
  if(ast.parseDiagnostics.length)throw Error('FAYO standalone bundle cannot be parsed for text packing');
  const values=[],indexes=new Map(),edits=[],candidates=[];
  function expressionValue(node){
    const p=node.parent;
    return !!p&&((ts.isCallExpression(p)||ts.isNewExpression(p))&&p.arguments?.includes(node)||
      ts.isArrayLiteralExpression(p)&&p.elements.includes(node)||
      (ts.isVariableDeclaration(p)||ts.isPropertyAssignment(p))&&p.initializer===node||
      // Assignment values and lazy fallback values remain the same immutable
      // string; neither the assignment target nor the left operand is moved.
      ts.isBinaryExpression(p)&&[ts.SyntaxKind.EqualsToken,ts.SyntaxKind.BarBarToken,ts.SyntaxKind.QuestionQuestionToken].includes(p.operatorToken.kind)&&p.right===node||
      ts.isReturnStatement(p)&&p.expression===node||
      ts.isConditionalExpression(p)&&(p.whenTrue===node||p.whenFalse===node)||
      ts.isBinaryExpression(p)&&p.operatorToken.kind===ts.SyntaxKind.PlusToken&&(p.left===node||p.right===node));
  }
  function visit(node){
    if(ts.isStringLiteral(node)&&expressionValue(node)){
      const value=node.text,start=node.getStart(ast),end=node.end,raw=bundle.slice(start,end);
      // The restricted alphabet excludes ASCII letters, escapes, HTML, URLs and
      // credentials; source and uncompressed bundle are scanned separately.
      if(Buffer.byteLength(value)>=18&&/^[\p{Script=Han}，。；：！？、（）【】《》“”‘’「」『』…·—0-9%+.,!?():; \u3000-]+$/u.test(value)&&
         /\p{Script=Han}/u.test(value)&&!raw.includes('\\')){
        candidates.push({value,start,end});
      }
    }
    ts.forEachChild(node,visit);
  }
  visit(ast);
  // The same short public labels occur in many native consumers. Reuse one
  // dictionary entry instead of embedding each copy. Unique very short text
  // stays inline because its dictionary reference would erase the saving.
  const occurrences=new Map();
  for(const {value}of candidates)occurrences.set(value,(occurrences.get(value)||0)+1);
  for(const {value,start,end}of candidates){
    if(Buffer.byteLength(value)<24&&occurrences.get(value)<2)continue;
    let index=indexes.get(value);if(index===undefined){index=values.length;indexes.set(value,index);values.push(value);}
    // Element access binds at least as tightly as the replaced literal in
    // these expression positions. Preserve a separator after tokens such as
    // `return`, but omit redundant grouping everywhere else in the artifact.
    const reference=binding+'['+index+']';
    edits.push({start,end,replacement:/[\w$]/.test(bundle[start-1]||'')?'('+reference+')':reference});
  }
  if(!edits.length)return {bundle,packed:null,count:0};
  let offset=0;const parts=[];for(const edit of edits){if(edit.start<offset)throw Error('Overlapping standalone text edits');parts.push(bundle.slice(offset,edit.start),edit.replacement);offset=edit.end;}parts.push(bundle.slice(offset));const transformed=parts.join('');
  const packed=deflateRawSync(Buffer.from(JSON.stringify(values)),{level:9}).toString('base64');
  // Do not grow an artifact; leave room for the shared decoder declaration.
  if(Buffer.byteLength(bundle)-Buffer.byteLength(transformed)-packed.length<4096)return {bundle,packed:null,count:0};
  if(ts.createSourceFile('standalone.js',transformed,ts.ScriptTarget.ES2020,true,ts.ScriptKind.JS).parseDiagnostics.length)throw Error('FAYO packed text changed script syntax');
  return {bundle:transformed,packed,count:values.length};
}
module.exports={packPublicText};
