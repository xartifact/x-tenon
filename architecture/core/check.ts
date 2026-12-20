// Bounded reference semantics. The input is a test IR, not Tenon source.
export type Step = string | { present: string; yes: Step[]; no: Step[] }
type Path = { branch: string[]; ops: string[] }
type Slot = { kind:string; mutable:boolean; live:boolean; resource?:string; ended?:number; present?:boolean }
type Loan = { mode:string; origins:string[]; start:number; last:number }
class Reject {
  constructor(readonly code:string, readonly facts:Record<string,unknown>={}){}
}
function paths(steps:Step[], seed:Path[]=[{branch:[],ops:[]}]):Path[]{
  let current=seed
  for(const step of steps){
    if(typeof step==="string"){
      for(const p of current) p.ops.push(step)
    }else{
      current=current.flatMap(p=>["yes","no"].flatMap(side=>{
        const branch=p.branch.concat(step.present+"="+side)
        const ops=p.ops.concat("test "+step.present+" "+side)
        return paths(side==="yes"?step.yes:step.no,[{branch,ops}])
      }))
      if(current.length>64)throw Error("path budget exceeded")
    }
  }
  return current
}
const root=(p:string)=>p.split(".")[0]
function overlaps(a:string,b:string){
 const left=a.split("."),right=b.split(".")
 for(let i=0;i<Math.min(left.length,right.length);i++)
   if(left[i]!==right[i]&&left[i]!=="*"&&right[i]!=="*")return false
 return true
}
function run({branch,ops}:Path){
 const terminal=ops.findIndex(s=>s==="exit"||s.startsWith("return "))
 if(terminal>=0)ops=ops.slice(0,terminal+1)
 const slots=new Map<string,Slot>(), loans=new Map<string,Loan>()
 const drops:string[]=[], copies:string[]=[], moves:string[]=[]
 const last=new Map<string,number>()
 ops.forEach((s,i)=>{const [cmd,name]=s.split(" ");if(["use","mutate","escape","return"].includes(cmd))last.set(name,i+1)})
 let pc=0
 function fresh(name:string,field=false){
   if(!(field?/^[a-z]\w*(\.[a-z]\w*)?$/:/^[a-z]\w*$/).test(name)||slots.has(name)||loans.has(name))throw new Reject("binding",{name})
 }
 function live(p:string){
   const x=slots.get(root(p))
   if(!x)throw new Reject("unknown_place",{place:p})
   if(!x.live)throw new Reject("ended",{place:p,endedAt:x.ended})
   if(p.includes(".")&&x.kind!=="record")throw new Reject("projection",{place:p})
   return x
 }
 function access(p:string,kind:string){
   const x=live(p)
   if(kind==="edit"&&!x.mutable)throw new Reject("immutable",{place:p})
   for(const [view,l] of loans){
     if(l.last<pc||kind==="read"&&l.mode==="read")continue
     if(l.origins.some(o=>overlaps(o,p)))throw new Reject("conflict",{
       place:p,access:kind,view,mode:l.mode,origins:l.origins,borrowAt:l.start,lastUse:l.last,later:ops[l.last-1]})
   }
   return x
 }
 function finish(){
   for(const [,x] of [...slots].reverse())if(x.live&&x.resource)drops.push(x.resource)
   const resources=[...slots.values()].filter(x=>x.resource).map(x=>x.resource)
   if(new Set(drops).size!==drops.length||new Set(resources).size!==drops.length)throw Error("cleanup invariant")
   return {branch,ok:true,drops,copies,moves}
 }
 try{
   for(const op of ops){
     pc++
     const [cmd,a,b,c,...extra]=op.split(" ")
     if(extra.length)throw Error("invalid IR "+op)
     const arity:Record<string,number>={let:2,var:2,copy:2,take:2,drop:1,read:1,write:1,
       loan:3,use:1,mutate:1,escape:1,return:2,test:2,unwrap:1,suspend:0,exit:0}
     if(!Object.hasOwn(arity,cmd)||arity[cmd]!==op.split(" ").length-1)throw Error("invalid IR "+op)
     switch(cmd){
       case "let":case "var":{
         fresh(a)
         if(!["scalar","record","resource","option","input"].includes(b))throw Error("unknown kind")
         if(b==="input"&&cmd==="var")throw new Reject("immutable",{place:a})
         slots.set(a,{kind:b,mutable:cmd==="var",live:true,resource:b==="resource"?a:undefined})
         break
       }
       case "copy":{
         const x=access(a,"read");fresh(b)
         if(x.kind!=="scalar")throw new Reject("not_copyable",{place:a})
         slots.set(b,{kind:x.kind,live:true,mutable:false}); copies.push(a+"->"+b);break
       }
       case "take":case "drop":{
         const x=access(a,"consume")
         if(a.includes(".")||x.kind==="input")throw new Reject("not_owned",{place:a})
         if(cmd==="take"){
           fresh(b)
           slots.set(b,{...x,mutable:false}); moves.push(a+"->"+b)
         }else if(x.resource)drops.push(x.resource)
         x.live=false;x.ended=pc;break
       }
       case "read":access(a,"read");break
       case "write":access(a,"edit").present=undefined;break
       case "loan":{
         fresh(a,true)
         const origins=c.split("|")
         if(!["read","edit"].includes(b)||b==="edit"&&origins.length!==1)throw new Reject("loan_mode")
         for(const o of origins)access(o,b)
         loans.set(a,{mode:b,origins,start:pc,last:last.get(a)??pc})
         break
       }
       case "use":case "mutate":case "escape":case "return":{
         const v=loans.get(a)
         if(!v)throw new Reject("unknown_view",{view:a})
         if(cmd==="escape")throw new Reject("local_escape",{view:a,origins:v.origins})
         if(cmd==="mutate"){
           if(v.mode!=="edit")throw new Reject("read_only",{view:a})
           live(v.origins[0]).present=undefined
         }
         if(cmd==="return"){
           const allowed=b.split("|")
           if(v.mode!=="read"||v.origins.some(o=>live(o).kind!=="input"||!allowed.includes(o)))
             throw new Reject("origin",{origins:v.origins,allowed})
           return finish()
         }
         break
       }
       case "test":case "unwrap":{
         const x=access(a,"read")
         if(x.kind!=="option")throw new Reject("not_optional",{place:a})
         if(cmd==="test"){
           if(x.present!==undefined&&x.present!==(b==="yes"))return {branch,ok:true,unreachable:true}
           x.present=b==="yes"
         }else if(x.present!==true)throw new Reject("missing_fact",{place:a,branch})
         break
       }
       case "suspend":{
         for(const [view,l] of loans)if(l.last>pc)throw new Reject("cross_suspend",{view,lastUse:l.last})
         break
       }
       case "exit":return finish()
     }
   }
   return finish()
 }catch(e){
   if(!(e instanceof Reject))throw e
   return {branch,ok:false,code:e.code,at:pc,operation:ops[pc-1],...e.facts}
 }
}
export function check(steps:Step[]){
 // Only the branch expander may introduce refinements.
 function validate(xs:Step[]){
   for(const x of xs)if(typeof x==="string"){
     if(x.split(" ")[0]==="test")throw Error("explicit refinement forbidden")
   }else{validate(x.yes);validate(x.no)}
 }
 validate(steps)
 const traces=paths(steps).map(run)
 return {accepted:traces.every(t=>t.ok),traces}
}
