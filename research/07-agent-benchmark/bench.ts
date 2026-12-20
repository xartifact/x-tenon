import ts from "typescript"
import {tasks,code,contract} from "./fixtures"
import {mkdtempSync,writeFileSync,rmSync,appendFileSync,mkdirSync} from "node:fs"
import {tmpdir} from "node:os"
import {strict as assert} from "node:assert"
const out=process.argv[2]||"replay"
mkdirSync(out)
const root=mkdtempSync(tmpdir()+"/tenon-1815-")
const path=(id:string,c:number)=>root+"/"+id+(c+1)+".ts"
function analyze(){
 const files=[]
 for(const t of tasks)for(let k=-1;k<4;k++){
   const file=path(t.id,k)
   files.push(file)
   writeFileSync(file,code(t,k)+"\nexport {};")
 }
 const p=ts.createProgram(files,{strict:true,noEmit:true,skipLibCheck:true,target:ts.ScriptTarget.ES2022,types:[]})
 const checker=p.getTypeChecker()
 assert.equal(p.getGlobalDiagnostics().length,0)
 return tasks.map(t=>{
   const variants=[]
   for(let k=-1;k<4;k++){
     const f=p.getSourceFile(path(t.id,k))!
     assert.equal(p.getSyntacticDiagnostics(f).length,0)
     const errors=p.getSemanticDiagnostics(f).map(d=>"TS"+d.code+" "+ts.flattenDiagnosticMessageText(d.messageText," "))
     const calls:string[]=[]
     function walk(n:ts.Node){
       if(ts.isCallExpression(n)||ts.isPropertyAccessExpression(n)&&n.name.text==="user"){
         const symbol=checker.getSymbolAtLocation(ts.isCallExpression(n)?n.expression:n)
         const decl=symbol?.valueDeclaration
         calls.push(n.getText(f)+" -> "+checker.typeToString(checker.getTypeAtLocation(n))+" ("+(decl?ts.SyntaxKind[decl.kind]:"?")+")")
       }
       ts.forEachChild(n,walk)
     }
     walk(f.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==="client")!)
     // Only fixed, repository-authored alternatives reach the JS evaluator.
     const observations:Record<string,string>={},fail:string[]=[]
     if(!errors.length){
       const js=ts.transpileModule(code(t,k),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText
       const fn=new Function(js+"\nreturn client")()
       for(const [id,want] of t.tests){
         try{const actual=fn(id);observations[id]=JSON.stringify(actual)??"undefined"
           if(observations[id]!== (JSON.stringify(want)??"undefined"))fail.push("id="+id+" mismatch")
         }catch{observations[id]="throws";fail.push("id="+id+" throws")}
       }
     }
     variants.push({k,errors,calls,observations,fail,pass:!errors.length&&!fail.length})
   }
   assert.equal(variants.slice(1).filter(x=>x.pass).length,1)
   return {id:t.id,variants}
 })
}
const facts=(()=>{try{return analyze()}finally{rmSync(root,{recursive:true,force:true})}})()
writeFileSync(out+"/facts.json",JSON.stringify(facts,null,2))
if(process.argv.includes("--facts"))process.exit(0)
const letters="ABCD"
const arms=["docs","types","preview"]
for(let rotation=0;rotation<4;rotation++)for(const [idx,t] of tasks.entries()){
 const order=[0,1,2,3].map(i=>(i+rotation)%4)
 const [before,...after]=facts[idx].variants
 const list=(f:(i:number)=>string)=>order.map((k,i)=>letters[i]+": "+f(k)).join("\n")
 for(let j=0;j<3;j++){
   const arm=arms[(rotation+idx+j)%3]
   const context=arm==="docs"?"":"\nTypeScript checker on original: "+before.calls.join("; ")+". "+(before.errors.join("; ")||"no errors")+"\nCandidate diagnostics:\n"+list(k=>after[k].errors.join("; ")||"no errors")
   const preview=arm!=="preview"?"":"\nObserved candidate results on two inputs (not graded here):\n"+list(k=>after[k].errors.length?"not run":"id 0 -> "+after[k].observations[0]+", id 2 -> "+after[k].observations[2])
   const prompt=contract+"\n"+t.goal+"\nTypeScript strict mode. Current source:\n"+code(t)+"\nChoose one replacement "+(t.id==="forward"?"return annotation and body":"body")+" for client:\n"+list(k=>t.choices[k])+context+preview
   const tries=[]
   let feedback=""
   for(let round=1;round<=2;round++){
     const q=prompt+feedback+"\nAnswer only with the single best letter."
     const start=performance.now()
     const res=await fetch("http://127.0.0.1:18715/v1/chat/completions",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({model:"local",messages:[{role:"user",content:q}],temperature:0,seed:42,max_tokens:2,grammar:"root ::= [ABCD]",cache_prompt:false})})
     if(!res.ok)throw Error(await res.text())
     const r=await res.json()
     const letter=r.choices[0].message.content.trim()
     assert.match(letter,/^[ABCD]$/)
     assert(r.usage.total_tokens<=768)
     const k=order[letters.indexOf(letter)],v=after[k]
     tries.push({letter,k,pass:v.pass,compiled:!v.errors.length,usage:r.usage,ms:+(performance.now()-start).toFixed(1)})
     if(v.pass)break
     feedback="\nPrevious choice "+letter+" failed: "+(v.errors[0]||v.fail[0])+". Choose again."
   }
   appendFileSync(out+"/runs.jsonl",JSON.stringify({id:t.id,rotation,arm,order,prompt,tries})+"\n")
 }
}
