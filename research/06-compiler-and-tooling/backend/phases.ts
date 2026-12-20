import {source} from "./workload";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {strict as assert} from "node:assert";
const cwd=mkdtempSync(tmpdir()+"/tenon-phases-");
const rows:any[]=[];
try{
 writeFileSync(cwd+"/main.rs",source(0));
 const names=["check","llvm","llvm-no-lto","clif"];
 for(let i=0;i<8;i++)for(let j=0;j<4;j++){
   const name=names[(i+j)%4];
   const args=[process.env.RUSTC||"rustc","main.rs","--edition=2024","-Copt-level=3","-Ccodegen-units=8","-Cdebuginfo=0","-Cpanic=abort","-Cstrip=symbols","-Ztime-passes",
     ...(name==="check"?["--emit=metadata"]:["-o","app"]),
     ...(name==="clif"?["-Zcodegen-backend=cranelift"]:[]),
     ...(name==="llvm-no-lto"?["-Clto=off"]:[])];
   const t=performance.now();
   const r=Bun.spawnSync(args,{cwd});
   const wall=+(performance.now()-t).toFixed(2);
   assert.equal(r.exitCode,0,r.stderr.toString());
   const parts=Object.fromEntries([...r.stderr.toString().matchAll(/^time:\s+([\d.]+);.*?\t(\w+)$/gm)].map(m=>[m[2],+m[1]*1000]));
   assert("total" in parts);
   let runtime={};
   if(name!=="check"){
     const app=Bun.spawnSync(["./app"],{cwd});assert.equal(app.exitCode,0);
     const [value,scan,batch]=app.stdout.toString().trim().split(" ");
     runtime={value,scan:+scan/1e6,batch:+batch/1e6};
   }
   rows.push({name,i,wall,...runtime,parts});
 }
 assert.equal(new Set(rows.filter(r=>r.value).map(r=>r.value)).size,1);
 const med=(a:number[])=>a.length?(a.sort((x,y)=>x-y),+((a[3]+a[4])/2).toFixed(3)):null;
 const summary=names.map(name=>({name,...Object.fromEntries(["wall","type_check_crate","codegen_crate","finish_ongoing_codegen","LLVM_thinlto","run_linker","total","scan","batch"].map(k=>[k,med(rows.filter(r=>r.name===name).map(r=>r[k]??r.parts[k]).filter(x=>x!=null))]))}));
 console.log(JSON.stringify({summary,rows},null,2));
}finally{rmSync(cwd,{recursive:true,force:true})}
