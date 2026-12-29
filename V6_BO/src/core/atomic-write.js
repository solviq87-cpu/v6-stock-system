'use strict';
const fs=require('node:fs');
const path=require('node:path');
function atomicWrite(file,content,{beforeRename}={}){
 const dest=path.resolve(file),dir=path.dirname(dest);fs.mkdirSync(dir,{recursive:true});
 // The same verified atomic writer serves the original account and data paths.
 // A failed directory sync/readback must preserve the previous valid snapshot.
 return require('../server/settings-paths').writePrivateSettings(dest,content,{beforeRename});
}
module.exports={atomicWrite};
