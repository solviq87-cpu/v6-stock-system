#!/usr/bin/env node
'use strict';
// Offline audit only, stdout; never starts suppliers, stores or writes account.
if(process.argv.length!==2){console.error('Usage: node scripts/e2-market-evidence-audit.js');process.exitCode=1;}
else{
 try{const {auditE2EvidenceCoverage}=require('../src/core/e2-market-evidence-coverage');process.stdout.write(JSON.stringify(auditE2EvidenceCoverage(),null,2)+'\n');}
 catch{console.error('E2 evidence audit unavailable; original readiness or E1 contract failed validation');process.exitCode=1;}
}
