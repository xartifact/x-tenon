import assert from "node:assert/strict";
import {ids} from "../result/wide/tools";
const rows=(await Bun.file(Bun.argv[2]??import.meta.dir+"/bench.jsonl").text()).trim().split("\n").map(l=>JSON.parse(l));
const cold=rows.filter(r=>r.kind==="cold"),build=rows.filter(r=>r.kind==="build"),launch=rows.filter(r=>r.kind==="launch");
assert.equal(cold.length,ids.length);
assert.equal(build.length,ids.length*20);
assert.equal(launch.length,ids.length*3*100);
const stages=["fresh","unchanged","edit","api"] as const;
const exits=[102,37,91] as const;
function stats(xs:number[]){
 assert(xs.length>0&&xs.every(n=>Number.isFinite(n)&&n>=0));
 const s=xs.toSorted((a,b)=>a-b),n=s.length;
 const mid=n%2?[s[(n-1)/2]]:[s[n/2-1],s[n/2]];
 return {median:+(mid.reduce((a,b)=>a+b)/mid.length).toFixed(3),p95:+s[Math.ceil(n*0.95)-1].toFixed(3)};
}
const results=ids.map(id=>{
 const b=build.filter(r=>r.id===id).sort((x,y)=>x.index-y.index);
 assert.deepEqual(b.map(r=>r.index),Array.from({length:20},(_,i)=>i));
 const c=cold.find(r=>r.id===id)!;
 assert.equal(c.exit,102);
 const phases=Object.fromEntries(stages.map(stage=>{
  const ps=b.map((r,i)=>{
   const p=r.phases[stage];
   const expected=stage==="edit"||stage==="api"?97+i+6:102;
   assert.equal(p.exit,expected,`${id} ${stage} ${i}`);
   assert.equal(r.phases.fresh.exit,102);
   return p;
  });
  return [stage,{
   ms:stats(ps.map(p=>p.ms)),
   rssMiB:stats(ps.map(p=>p.rss/1048576)),
   cpuMs:stats(ps.map(p=>p.cpuMs)),
   runMs:stats(ps.map(p=>p.run.ms)),
   runRssMiB:stats(ps.map(p=>p.run.rss/1048576)),
   local:stats(ps.map(p=>p.local)),
   shared:stats(ps.map(p=>p.shared)),
   bytes:stats(ps.map(p=>p.bytes)),
   cached:ps.filter(p=>p.cached).length,
  }];
 }));
 const editAndRun=b.map(r=>r.phases.edit.ms+r.phases.edit.run.ms);
 const launches=Object.fromEntries(exits.map(exit=>{
  const ls=launch.filter(r=>r.id===id&&r.exit===exit).sort((x,y)=>x.index-y.index);
  assert.deepEqual(ls.map(r=>r.index),Array.from({length:100},(_,i)=>i));
  return [exit,{
   ms:stats(ls.map(r=>r.ms)),
   rssMiB:stats(ls.map(r=>r.rss/1048576)),
   cpuMs:stats(ls.map(r=>r.cpuMs)),
  }];
 }));
 return {
  id,
  cold:{ms:c.ms,rssMiB:+(c.rss/1048576).toFixed(3),cpuMs:c.cpuMs,runMs:c.run.ms,exit:c.exit,bytes:c.bytes,blocks:c.blocks,local:c.local,shared:c.shared},
  stable:b.filter(r=>r.stable).length,
  phases,
  editAndRun:stats(editAndRun),
  launches,
 };
});
console.log(JSON.stringify({results},null,2));
