'use strict';
const path=require('node:path');

function npmInvocation(args){
 const cli=process.env.npm_execpath||(process.platform==='win32'
  ?path.join(path.dirname(process.execPath),'node_modules','npm','bin','npm-cli.js')
  :null);
 return cli?{command:process.execPath,args:[cli,...args]}:{command:'npm',args};
}

module.exports={npmInvocation};
