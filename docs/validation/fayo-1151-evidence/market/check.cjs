// Run at the repository root. The two genuine sample sets overlap neither in
// meaning nor in their denominators. No external data requests.
const G=require(process.cwd()+'/V6_BO/src/core/wb129-realtime-gates.cjs');
const a=G.loadArchives(process.cwd());
const ten=G.evaluateTenMinuteGate(a),focus=G.evaluateFifteenSecondGate(a);
console.log(JSON.stringify({source:G.ARCHIVES,base:{id:'MD13',verdict:ten.verdict,
 reasons:ten.reasons,perRound:ten.perRound,gaps:ten.gaps,checks:ten.checks},
 focus:{id:'MD36',scope:'Timing only, not certification of 15s source age or instant signal admission',
 timing:focus.checks[1],windows:focus.windows}},null,2));
