import {source} from "./workload";
import {mkdtempSync,writeFileSync,readFileSync,mkdirSync,readdirSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {strict as assert} from "node:assert";
const root=mkdtempSync(join(tmpdir(),"tenon-disk-"));
const rc=process.env.RUSTC||"rustc";
const groups:any[]=[];
try{
  for(const remap of [false,true])for(const backend of ["llvm","cranelift"]){
    const base=[rc,"main.rs","--edition=2024","-Copt-level=3","-Cpanic=abort","-Cdebuginfo=0","-Cstrip=symbols",...(backend=="llvm"?[]:["-Zcodegen-backend=cranelift"])];
    const files:any[]=[];
    let baseline="";
    for(let copy=0;copy<4;copy++){
      const cwd=join(root,backend+copy+remap); mkdirSync(cwd);
      writeFileSync(join(cwd,"main.rs"),source(copy===3?1:0));
      function run(cmd:string[]){
        const r=Bun.spawnSync(cmd,{cwd});
        assert.equal(r.exitCode,0,r.stderr.toString());
        return r.stdout.toString();
      }
      run([...base,...(remap?["--remap-path-prefix="+cwd+"=/tenon"]:[]),"-Ccodegen-units=8","-Cincremental=cache","-o","app"]);
      const value=run(["./app"]).split(" ")[0];
      if(!copy)baseline=value;
      assert.equal(value===baseline,copy!==3);
      const record=(path:string)=>{
        const data=readFileSync(join(cwd,path));
        const hash=new Bun.CryptoHasher("sha256").update(data).digest("hex");
        files.push({copy,kind:path==="app"?"exe":path.endsWith(".o")?"object":"state",name:path.split("/").pop(),hash,bytes:data.length});
      };
      record("app");
      for(const entry of readdirSync(join(cwd,"cache"),{recursive:true,withFileTypes:true})){
        if(entry.isFile()&&!entry.name.endsWith(".lock"))record(join(entry.parentPath,entry.name).slice(cwd.length+1));
      }
      if(!copy&&!remap){
        run([...base,"-Ccodegen-units=1","--emit=obj","-o","unit.o"]);
        const obj=run(["/usr/bin/otool","-tv","unit.o"]);
        const fn=obj.split(/\n(?=__[^\n]+:\n)/).filter(s=>s.split("\n")[0].includes("4scan")).join("\n");
        if(fn)writeFileSync(join(import.meta.dir,"../evidence/"+backend+"-scan.txt"),fn+"\n");
      }
    }
    const totals=["object","state","exe","all"].map(kind=>{
      const matching=files.filter(x=>kind==="all"||x.kind===kind);
      const bytes=matching.reduce((n,x)=>n+x.bytes,0);
      const unique=[...new Map(matching.map(x=>[x.hash,x.bytes])).values()].reduce((n,b)=>n+b,0);
      return {kind,count:matching.length,bytes,unique,savedPct:+((bytes-unique)*100/bytes).toFixed(2)};
    });
    groups.push({backend,remap,totals,files});
  }
  console.log(JSON.stringify(groups,null,2));
}finally{rmSync(root,{recursive:true,force:true})}
