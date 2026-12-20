// Reference evaluator for closed fixtures. The policy is supplied separately from observations.
export type Kind = "type" | "example" | "proof" | "identity"
export type Check = { id: string; kind: Kind; expected: string }
export type Scope = { tree: string; snapshot: string; policy: string }
export type Observation = { id: string; scope: Scope; value?: string; unknown?: string }
export function assess(current: Scope, required: Check[], evidence: Observation[]) {
  const issues: { id:string; reason:string; expected?:string; actual?:string }[] = []
  const passed:string[] = []
  const stale:string[] = []
  const missing:string[] = []
  if(!required.length || new Set(required.map(x=>x.id)).size !== required.length)
    throw new Error("empty or ambiguous requirement set")
  for(const check of required) {
    const rows=evidence.filter(e=>e.id===check.id)
    const applicable=rows.filter(e=>e.scope.tree===current.tree &&
      e.scope.snapshot===current.snapshot && e.scope.policy===current.policy)
    if(applicable.length!==rows.length)stale.push(check.id)
    if(!applicable.length){missing.push(check.id);continue}
    for(const row of applicable){
      if(row.value!==undefined && row.unknown!==undefined)throw new Error("ambiguous observation")
      if(row.value===undefined) {
        issues.push({id:check.id,reason:row.unknown??"no_result"})
      } else if(row.value!==check.expected) {
        issues.push({id:check.id,reason:check.kind==="example"?"counterexample":"failed_"+check.kind,
          expected:check.expected,actual:row.value})
      }
    }
    if(!issues.some(x=>x.id===check.id))passed.push(check.id)
  }
  const state=issues.some(x=>x.actual!==undefined)?"rejected":
    missing.some(id=>stale.includes(id))?"stale":
    issues.length||missing.length?"unknown":"passed_in_scope"
  return {state,current,required:required.map(c=>c.id),passed,issues,missing,stale}
}
