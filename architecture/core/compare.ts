import ts from "typescript"
import {strict as assert} from "node:assert"
import {mkdtempSync,writeFileSync,rmSync} from "node:fs"
import {tmpdir} from "node:os"
import {check,type Step} from "./check"
import {cases} from "../../research/02-modern-languages/evolution/cases"
const dir=mkdtempSync(tmpdir()+"/tenon-core-")
const some=(present:string,yes:Step[],no:Step[]=[])=>({present,yes,no})
const local:Step[]=["let u option",some("u",["unwrap u"])]
const reread:Step[]=["let u option",some("u",["let next option","unwrap next"])]
const varying="let n=0; const s={get user():U|undefined{return n++===0?u:undefined}};"
const alias="const s:{user?:U}={user:u}; const alias=s;"
const rows:{name:string,body:string,ir:Step[],safe:boolean}[]=[
 {name:"stable",body:"if(u)return u.name; return undefined",ir:local,safe:true},
 {name:"changing-getter",body:varying+"if(s.user)return s.user.name;return undefined",ir:reread,safe:false},
 {name:"saved-getter",body:varying+"const a=s.user;if(a)return a.name;return undefined",ir:local,safe:true},
 {name:"pure-getter",body:"const s={get user():U|undefined{return u}};if(s.user)return s.user.name;return undefined",ir:reread,safe:true},
 {name:"optional-chain",body:varying+"return s.user?.name",ir:local,safe:true},
 {name:"partial-guard",body:"if(u){void u.name}return u.name",ir:["let u option",some("u",["unwrap u"]),"unwrap u"],safe:false},
 {name:"early-exit",body:"if(!u)return undefined;return u.name",ir:["let u option",some("u",[],["exit"]),"unwrap u"],safe:true},
 {name:"alias-write",body:alias+"if(s.user){alias.user=undefined;return s.user.name}return undefined",
  ir:["var u option",some("u",["loan v edit u","mutate v","unwrap u"])],safe:false},
 {name:"alias-local",body:alias+"const a=s.user;if(a){alias.user=undefined;return a.name}return undefined",
  ir:["var u option","let a option",some("a",["write u","unwrap a"])],safe:true},
 {name:"unguarded",body:"return u.name",ir:["let u option","unwrap u"],safe:false}
]
const config:ts.CompilerOptions={strict:true,target:ts.ScriptTarget.ES2022,skipLibCheck:true,types:[],noEmit:true}
function changeSnapshot(stage:"base"|"fixed"){
 const files=cases(stage).ts
 const names=["api.ts","client.ts","down.ts"] as const
 const paths=names.map(n=>dir+"/"+n)
 for(const n of names)writeFileSync(dir+"/"+n,files[n])
 const p=ts.createProgram(paths,config),c=p.getTypeChecker()
 const fn=p.getSourceFile(paths[1])!.statements.filter(ts.isFunctionDeclaration).find(f=>f.name?.text==="forward")!
 const sig=c.getSignatureFromDeclaration(fn)!
 return {source:fn.getText(),result:c.typeToString(c.getReturnTypeOfSignature(sig)),
         downstream:p.getSemanticDiagnostics(p.getSourceFile(paths[2])).map(d=>d.code)}
}
try{
 const files=rows.map(r=>{
   const f=dir+"/"+r.name+".ts"
   writeFileSync(f,"type U={name:string};function read(u:U|undefined){"+r.body+"}\nexport {};")
   return f
 })
 const p=ts.createProgram(files,config),c=p.getTypeChecker()
 assert.equal(p.getGlobalDiagnostics().length,0)
 const results=rows.map((r,i)=>{
   const f=p.getSourceFile(files[i])!
   assert.equal(p.getSyntacticDiagnostics(f).length,0)
   const diagnostics=p.getSemanticDiagnostics(f).map(d=>d.code)
   // Extra rule only handles repeated, flow-narrowed getters accessed via .user.
   const warnings:string[]=[]
   function visit(n:ts.Node){
     if(ts.isPropertyAccessExpression(n)&&n.name.text==="user"){
       const decl=c.getSymbolAtLocation(n.name)?.valueDeclaration
       if(decl&&ts.isGetAccessorDeclaration(decl)){
         const sig=c.getSignatureFromDeclaration(decl)!
         const full=c.getReturnTypeOfSignature(sig),here=c.getTypeAtLocation(n)
         if(c.getNonNullableType(full)!==full&&c.getNonNullableType(here)===here)warnings.push(n.getText(f))
       }
     }
     ts.forEachChild(n,visit)
   }
   visit(f)
   // Small syntax-limited equivalence class: const alias = root. No interprocedural reasoning.
   const aliases=new Map<ts.Symbol,ts.Symbol>()
   const writes=new Set<ts.Symbol>(),aliasWarnings:string[]=[]
   function owner(n:ts.Node){
     const id=c.getSymbolAtLocation(n)
     return id&&(aliases.get(id)??id)
   }
   function track(n:ts.Node){
     if(ts.isVariableDeclaration(n)&&ts.isIdentifier(n.name)&&n.initializer&&ts.isIdentifier(n.initializer)
        &&ts.isVariableDeclarationList(n.parent)&&(n.parent.flags&ts.NodeFlags.Const)){
       const a=c.getSymbolAtLocation(n.name),b=owner(n.initializer)
       if(a&&b)aliases.set(a,b)
     }
     if(ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken&&ts.isPropertyAccessExpression(n.left)
        &&n.left.name.text==="user"&&ts.isIdentifier(n.left.expression)){
       const root=owner(n.left.expression)
       if(root)writes.add(root)
     }
     if(ts.isPropertyAccessExpression(n)&&n.name.text==="name"&&ts.isPropertyAccessExpression(n.expression)
        &&n.expression.name.text==="user"&&ts.isIdentifier(n.expression.expression)&&!n.questionDotToken){
       const root=owner(n.expression.expression)
       if(root&&writes.has(root))aliasWarnings.push(n.getText(f))
     }
     ts.forEachChild(n,track)
   }
   track(f)
   // Execute only these fixed lab fixtures, including deliberately invalid reads.
   const js=ts.transpileModule(f.text.split("\nexport")[0],{compilerOptions:config}).outputText
   const read=new Function(js+";return read")()
   const outcomes=[undefined,{name:""},{name:"Ada"}].map(u=>{
     try{return read(u)===u?.name?"pass":"wrong"}catch{return "throws"}
   })
   assert.equal(outcomes.every(o=>o==="pass"),r.safe,r.name)
   return {...r,outcomes,diagnostics,warnings,aliasWarnings,augmented:!diagnostics.length&&!warnings.length&&!aliasWarnings.length,ts:!diagnostics.length,extra:!diagnostics.length&&!warnings.length,core:check(r.ir).accepted}
 })
 const scores=["ts","extra","augmented","core"].map(k=>({k,
   missed:results.filter(r=>!r.safe&&r[k as "ts"|"extra"|"augmented"|"core"]).map(r=>r.name),
   rejectedSafe:results.filter(r=>r.safe&&!r[k as "ts"|"extra"|"augmented"|"core"]).map(r=>r.name)}))
 const before=changeSnapshot("base"),after=changeSnapshot("fixed")
 assert.equal(before.source,after.source)
 assert.notEqual(before.result,after.result)
 assert.deepEqual(before.downstream,[])
 assert.deepEqual(after.downstream,[2532])
 console.log(JSON.stringify({ts:ts.version,scores,before,after,results},null,2))
}finally{rmSync(dir,{recursive:true,force:true})}
