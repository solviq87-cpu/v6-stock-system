const root=process.cwd(),req=require('module').createRequire(root+'/V6_BO/server.js'),s=req('./src/core/wb129-strategy-pools.cjs'),ctx=s.loadContext(root),res={};
for(const key of ['verifyTwentyTwoPools','verifyFourteenConditions','verifySixForms','verifyThirtySixRules','verifyAttackDefenseInputs'])res[key]=s[key](root,ctx);
console.log(JSON.stringify(res,null,2));
