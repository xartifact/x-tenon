import {strict as assert} from "node:assert"
import {assess, type Check, type Scope, type Observation} from "./assess"
import facts from "../../research/07-agent-benchmark/evidence/facts.json"
import extra from "../../research/07-agent-benchmark/evidence/holdout.json"
import proof from "../../research/06-compiler-and-tooling/evidence/proof.json"
import trees from "../../research/01-build-costs/evidence/freshness.json"

const expected:Record<string,string>={
  "direct/0":"rejected","direct/1":"passed_in_scope","direct/2":"rejected",
  "direct/3":"rejected","unstable/0":"rejected","unstable/3":"passed_in_scope",
  "uppercase/public":"passed_in_scope","uppercase/incomplete":"unknown","uppercase/full":"rejected",
  "proof/initial":"passed_in_scope","proof/rollback":"rejected","proof/low-budget":"unknown",
  "tree/A":"passed_in_scope","tree/B":"rejected","tree/B-touch":"passed_in_scope","tree/A-return":"rejected",
  "late-response":"stale","policy-change":"stale","other-tree":"stale","new-response":"passed_in_scope",
  "mixed-evidence":"rejected"
}
const cases=[]
function record(name:string,scope:Scope,checks:Check[],evidence:Observation[]){
  const result=assess(scope,checks,evidence)
  assert.equal(result.state,expected[name],name)
  cases.push({name,...result})
  return result
}
const scope=(snapshot:string):Scope=>({tree:"A",snapshot,policy:"v1"})
const spec:Check[]=[
  {id:"strict",kind:"type",expected:"ok"},
  {id:"id0",kind:"example",expected:"undefined"},
  {id:"id2",kind:"example",expected:'""'},
  {id:"id1",kind:"example",expected:'"Ada"'}
]
for(const [id,indices] of [["direct",[0,1,2,3]],["unstable",[0,3]]] as const){
  for(const k of indices){
    const name=id+"/"+k,s=scope(name)
    const v=facts.find(f=>f.id===id)!.variants.find(x=>x.k===k)!
    const rows:Observation[]=[{id:"strict",scope:s,value:v.errors[0]??"ok"}]
    for(const [key,value] of Object.entries(v.observations))rows.push({id:"id"+key,scope:s,value})
    const result=record(name,s,spec,rows)
    if(name==="direct/0")assert.deepEqual(result.issues,[{id:"id0",reason:"counterexample",expected:"undefined",actual:'""'}])
    if(name==="unstable/0")assert(result.passed.includes("strict")&&result.issues.some(x=>x.actual==="throws"))
  }
}
const v=extra.evaluated.find(x=>x.i===4)!
const s=scope("uppercase")
const publicChecks:Check[]=[{id:"compiled",kind:"type",expected:"true"},{id:"id0-and-id2",kind:"example",expected:"true"}]
const all:Check[]=[...publicChecks,spec[3]]
const observations=[{id:"compiled",scope:s,value:String(v.compiled)},{id:"id0-and-id2",scope:s,value:String(v.exposed)}]
record("uppercase/public",s,publicChecks,observations)
assert.deepEqual(record("uppercase/incomplete",s,all,observations).missing,["id1"])
record("uppercase/full",s,all,[...observations,{id:"id1",scope:s,value:JSON.stringify(v.heldOut)}])
for(const name of ["initial","rollback","low-budget"]){
  const row=proof.rows.find(x=>x.name===name)!,current=scope(name)
  const checks:Check[]=["caller","implementation-and-dependencies"].map(id=>({id,kind:"proof",expected:"proved"}))
  const evidence=checks.map((c,i)=>{
    const value=i===0?row.local:row.full.status
    return value==="unknown"?{id:c.id,scope:current,unknown:"budget_exhausted"}:{id:c.id,scope:current,value}
  })
  const result=record("proof/"+name,current,checks,evidence)
  if(name==="rollback")assert(row.hit&&result.passed.includes("caller")&&result.issues[0].id===checks[1].id)
}
for(const t of trees){
  const current={...scope(t.phase),tree:String(t.i)}
  record("tree/"+t.phase,current,[{id:"digest",kind:"identity",expected:t.expected}],
    [{id:"digest",scope:current,value:t.actual}])
}
// Synthetic interleavings test the decision rule, not the original compiler.
const active=scope("current"),one=[spec[0]]
const old={id:"strict",scope:scope("previous"),value:"ok"}
const fresh={...old,scope:active}
record("late-response",active,one,[old])
record("policy-change",{...active,policy:"v2"},one,[fresh])
record("other-tree",{...active,tree:"B"},one,[fresh])
record("new-response",active,one,[old,fresh])
record("mixed-evidence",active,one,[fresh,{...fresh,value:"type error"}])
assert.throws(()=>assess(active,[],[]))
assert.throws(()=>assess(active,[...one,...one],[]))
assert.deepEqual(cases.map(c=>c.name),Object.keys(expected))
console.log(JSON.stringify(cases,null,2))
