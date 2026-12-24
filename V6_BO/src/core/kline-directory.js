'use strict';
const fs = require('node:fs');
const path = require('node:path');

function cacheDirectory(app, configured) {
  if (configured == null) {
    const root=path.join(app,'.kline_cache');
    fs.mkdirSync(root,{recursive:true,mode:0o700});
    return root;
  }
  if (!path.isAbsolute(configured) || !fs.lstatSync(configured).isDirectory())
    throw Error('V6_KLINE_CACHE_DIR must be an existing absolute directory');
  const root=fs.realpathSync(configured);
  const rel=path.relative(fs.realpathSync(app),root);
  if (root===path.parse(root).root || !(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel)) ||
      rel.split(path.sep).every(part=>part==='..'))
    throw Error('Use a separate K-line directory outside the application');
  fs.accessSync(root,fs.constants.R_OK|fs.constants.W_OK);
  return root;
}
module.exports={cacheDirectory};
