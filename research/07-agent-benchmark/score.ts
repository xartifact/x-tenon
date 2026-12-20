import {strict as assert} from "node:assert"
import {tasks} from "./fixtures"
const dir=process.argv[2]||"evidence"
const rows=(await Bun.file(dir+"/runs.jsonl").text()).trim().split("\n").map(x=>JSON.parse(x))
const facts=await Bun.file(dir+"/facts.json").json()
const arms=["docs","types","preview"]
assert.equal(rows.length,72)
const seen=new Set<string>()
for(const r of rows){
 const key=[r.id,r.rotation,r.arm].join(":")
 assert(!seen.has(key)&&arms.includes(r.arm)&&Number.isInteger(r.rotation)&&r.rotation>=0&&r.rotation<4)
 seen.add(key)
 const t=facts.find((x:any)=>x.id===r.id)
 assert(t)
 assert.equal(r.tries.length,r.tries[0].pass?1:2)
 for(const a of r.tries){
  const i="ABCD".indexOf(a.letter)
  assert(i>=0&&a.k===(i+r.rotation)%4&&a.k===r.order[i])
  const v=t.variants[a.k+1]
  assert.equal(a.compiled,v.errors.length===0)
  assert.equal(a.pass,a.compiled&&!v.fail.length)
  assert.equal(a.usage.total_tokens,a.usage.completion_tokens+a.usage.prompt_tokens)
  assert(a.usage.total_tokens<=768)
 }
}
function summary(rr:any[]){
 const good=(r:any)=>r.tries.at(-1).pass
 const tries=rr.flatMap(r=>r.tries)
 const sum=(key:string)=>tries.reduce((s,a)=>s+a.usage[key],0)
 const stable=rr.filter(r=>facts.find((t:any)=>t.id===r.id).variants[0].pass)
 return {n:rr.length,first:rr.filter(r=>r.tries[0].pass).length,final:rr.filter(good).length,retries:tries.length-rr.length,firstBuildFailure:rr.filter(r=>!r.tries[0].compiled).length,firstBehaviorFailure:rr.filter(r=>r.tries[0].compiled&&!r.tries[0].pass).length,regressions:stable.filter(r=>!good(r)).length,stable:stable.length,promptTokens:sum("prompt_tokens"),completionTokens:sum("completion_tokens"),meanTotalTokens:+(sum("total_tokens")/rr.length).toFixed(1),byTask:Object.fromEntries(tasks.map(t=>[t.id,rr.filter(r=>r.id===t.id&&good(r)).length])),firstLetters:[..."ABCD"].map(l=>rr.filter(r=>r.tries[0].letter===l).length)}
}
const result=Object.fromEntries(arms.map(a=>[a,summary(rows.filter(r=>r.arm===a))]))
for(const a of arms)assert.equal(result[a].n,24)
const filter=facts.map((t:any)=>({id:t.id,compilable:t.variants.slice(1).filter((v:any)=>!v.errors.length).length,matching:0}))
// Use task-specific public examples for the deterministic comparator.
for(const t of tasks){
 const f=facts.find((x:any)=>x.id===t.id)
 const matches=f.variants.slice(1).filter((v:any)=>!v.errors.length&&t.tests.every(([id,want])=>id===1||v.observations[id]===(JSON.stringify(want)??"undefined")))
 filter.find((x:any)=>x.id===t.id).matching=matches.length
}
console.log(JSON.stringify({result,filter},null,2))
