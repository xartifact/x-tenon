// Deliberately make two candidates observationally equivalent on the exposed examples.
import ts from "typescript"
import {strict as assert} from "node:assert"
import {tasks,code} from "./fixtures"
import {mkdtempSync,writeFileSync,rmSync} from "node:fs"
import {tmpdir} from "node:os"
const root=mkdtempSync(tmpdir()+"/tenon-holdout-")
try{
 const t=tasks[0]
 const choices=[...t.choices,"const n=findUser(id)?.name; return n === undefined ? undefined : n.toUpperCase()"]
 const files=choices.map((c,i)=>{
   const p=root+"/v"+i+".ts"
   writeFileSync(p,code(t).replace(t.old,c)+"\nexport {};")
   return p
 })
 const p=ts.createProgram(files,{strict:true,skipLibCheck:true,types:[],target:ts.ScriptTarget.ES2022})
 const evaluated=files.map((file,i)=>{
   const f=p.getSourceFile(file)!
   if(p.getSemanticDiagnostics(f).length||p.getSyntacticDiagnostics(f).length)return {i,compiled:false}
   const js=ts.transpileModule(f.text.split("\nexport")[0],{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText
   const fn=new Function(js+"\nreturn client")()
   const exposed=fn(0)===undefined&&fn(2)===""
   return {i,compiled:true,exposed,heldOut:fn(1),all:exposed&&fn(1)==="Ada"}
 })
 assert.deepEqual(evaluated.filter(x=>x.exposed).map(x=>x.i),[1,4])
 assert.deepEqual(evaluated.filter(x=>x.all).map(x=>x.i),[1])
 console.log(JSON.stringify({choices,evaluated},null,2))
}finally{rmSync(root,{recursive:true,force:true})}
