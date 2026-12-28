'use strict';
// A test-only projection of the historical browser sources. Never load browser
// modules to start, serve, update or repair the private research runtime.
// Review changes on both sides explicitly. No runtime fallback or auto-copy.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../../public/nova');
const ends={
 'command-selection':'function declaredQuoteConflict(',
 'shortline/market':'const css=',
 'shortline/settings':'const titles=',
 'shortline/structure':'const views=',
 'shortline/backtest':'function csvCell(',
 'shortline/learning':'const escaped=',
 'shortline/factor-performance':'const esc=',
 'shortline/review':'const reviewStyles =',
 'shortline/import-wizard':'const examples='
};
const names=[...Object.keys(ends),'research-review',...['journal-data','structure-events','derived-factor-observations',
 'signal-window','model-context','stock-risk-evidence','backtest-analytics','pattern-evidence','index-evidence','recognize'].map(n=>'shortline/'+n)];
function modelSource(name){
 if(!names.includes(name))throw Error('Unknown model');
 let source=fs.readFileSync(path.join(root,name+'.mjs'),'utf8');
 const end=ends[name];
 if(end){
  const i=source.indexOf('\n'+end);
  if(i<0)throw Error('Review the presentation boundary of '+name);
  source=source.slice(0,i);
 }
 // Preserve the existing standalone model implementations.
 for(const [browser,model] of Object.entries({'structure-core.js':'shortline-structure.js',
  'numeric-factors.mjs':'numeric-factor-model.mjs','sample-quality.mjs':'sample-quality.mjs',
  'factor-dictionary.mjs':'shortline-factor-dictionary.mjs','pressure.mjs':'shortline-pressure.mjs'}))
  source=source.replaceAll("from './"+browser+"'","from '../"+model+"'");
 return source.replace("import {selectionContextRows} from './phoenix-business-readouts.mjs';\n",'').replace(/^import .* from '\.\/(?:ui.js|system-picks.mjs|icons.mjs|quote-links.mjs)';\n/gm,'')
  .replace('export {thsStockLink,thsBoardLink};\n','').replaceAll(',renderLearningSnapshot','')
  .replace(/^const option=\(v,label,current\).*\n/m,'').trimEnd()+'\n';
}
module.exports={names,modelSource};
