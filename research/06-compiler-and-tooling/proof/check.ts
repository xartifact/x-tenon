// Closed fixture experiment. The split below is NOT a general Dafny parser.
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {strict as assert} from "node:assert";
const tmp=mkdtempSync(tmpdir()+"/tenon-proof-");
const exe=process.env.DAFNY||"dafny";
const version=Bun.spawnSync([exe,"--version"]).stdout.toString().trim();
assert(version.startsWith("4.11.0"));
const source=(name:string)=>readFileSync(import.meta.dir+"/../../04-effects-and-verification/dafny/"+name+".dfy","utf8");
const original=source("Window");
const cache=new Map<string,boolean>();
const rows:any[]=[];
function verify(filter:string,limited:boolean){
  const start=performance.now();
  const r=Bun.spawnSync([exe,"verify","--cores","1","--log-format","text",...(filter?["--filter-symbol",filter]:[]),...(limited?["--resource-limit","1"]:[]),"Fixture.dfy"],{cwd:tmp});
  const log=r.stdout.toString()+r.stderr.toString();
  const summary=log.match(/Dafny program verifier finished[^\n]*/)?.[0];
  assert(summary,log);
  if(filter)assert(log.includes("Results for Caller (correctness)"));
  const n=Number(summary.match(/(\d+) verified/)?.[1]);
  const status=summary.includes("out of resource")?"unknown":r.exitCode===0?"proved":"rejected";
  if(status==="proved")assert(n===(filter?2:6));
  return {status,summary,ms:+(performance.now()-start).toFixed(2),
    outcomes:[...log.matchAll(/Results for (.*)\n +Overall outcome: (.*)/g)].map(m=>[m[1],m[2]])};
}
try {
 for(const [name,text,policy] of [
    ["initial",original,"v1"],
    ["trivia",original+"\n// appended comment\n","v1"],
    ["equivalent",original.replace("pos := pos + 32","pos := 32 + pos"),"v1"],
    ["rollback",source("Rollback"),"v1"],
    ["weak",source("Weak"),"v1"],
    ["restore",original,"v1"],
    ["policy",original,"v2"],
    ["low-budget",original,"limited"],
    ["retry-low",original,"limited"]
 ] as const){
   writeFileSync(tmp+"/Fixture.dfy",text);
   const begin=text.indexOf("\n  {\n    ok :=");
   const end=text.indexOf("\n  }\n}",begin);
   assert(begin>0 && end>begin);
   const caller=text.slice(end).replace(/\n\/\/ appended comment\n$/,"");
   const key=new Bun.CryptoHasher("sha256").update(JSON.stringify([version,policy,text.slice(0,begin),caller])).digest("hex");
   const hit=cache.has(key);
   const limited=policy==="limited";
   const partial=hit?null:verify("Caller",limited);
   if(partial?.status==="proved")cache.set(key,true);
   const local=partial?.status??"proved";
   const full=verify("",limited);
   const cleanCaller=full.outcomes.find(o=>o[0]==="Caller (correctness)")?.[1];
   if(!limited)assert.equal(local==="proved",cleanCaller==="Correct");
   assert.equal(hit,["trivia","equivalent","rollback","restore"].includes(name));
   assert.equal(full.status,limited?"unknown":["weak","rollback"].includes(name)?"rejected":"proved");
   assert.equal(local,limited?"unknown":name==="weak"?"rejected":"proved");
   rows.push({name,hit,key,local,partial,full});
 }
 console.log(JSON.stringify({version,rows},null,2));
}finally{rmSync(tmp,{recursive:true,force:true})}
