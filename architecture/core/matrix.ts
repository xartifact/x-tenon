import {check} from "./check"
import {strict as assert} from "node:assert"
// Independent finite oracle: expand the place into its possible concrete leaves.
const leaves:Record<string,string[]>={
 p:["l0","l1","r0","r1"],"p.left":["l0","l1"],"p.right":["r0","r1"],
 "p.left.x":["l0"],"p.left.y":["l1"],"p.right.x":["r0"],"p.right.y":["r1"],
 "p.*":["l0","l1","r0","r1"],"p.*.x":["l0","r0"],"p.left.*":["l0","l1"]
}
let accepted=0,rejected=0
for(const [a,A] of Object.entries(leaves))for(const [b,B] of Object.entries(leaves))
for(const mode of ["read","edit"])for(const next of ["read","write"])for(const active of [true,false]){
 const conflict=active&&(mode==="edit"||next==="write")&&A.some(k=>B.includes(k))
 const ops=["var p record","loan v "+mode+" "+a,...(active?[next+" "+b,"use v"]:["use v",next+" "+b])]
 assert.equal(check(ops).accepted,!conflict,ops.join("; "))
 if(conflict)rejected++;else accepted++
}
console.log(JSON.stringify({accepted,rejected}))
