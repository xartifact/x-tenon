import {source} from "./workload";
import {mkdtempSync,writeFileSync,rmSync,statSync,readdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {strict as assert} from "node:assert";
const root=mkdtempSync(join(tmpdir(),"tenon-backend-"));
const compiler=process.env.RUSTC || "rustc";
function run(args:string[]) {
  let t=performance.now();
  const r=Bun.spawnSync(args,{cwd:root,stdout:"pipe",stderr:"pipe"});
  if(r.exitCode!==0)throw new Error(r.stderr.toString());
  return [+(performance.now()-t).toFixed(2),r.stdout.toString().trim()] as const;
}
function size(dir:string) {
  let n=0;
  for(const entry of readdirSync(dir,{recursive:true})) {
    const s=statSync(join(dir,String(entry)));
    if(s.isFile())n+=s.size;
  }
  return n;
}
const rows:any[]=[], answers=new Map<number,string>();
const variants=["llvm0","clif0","llvm3","clif3"];
function write(edit:number){writeFileSync(join(root,"main.rs"),source(edit))}
function check(exe:string,edit:number) {
  let [v,scan,batch]=run(["./"+exe])[1].split(" ");
  if(!answers.has(edit))answers.set(edit,v);
  assert.equal(v,answers.get(edit));
  return {v,scan:+scan,batch:+batch}
}
function test(name:string,round:number){
  const flags=[compiler,"main.rs","--edition=2024","-Copt-level="+name.at(-1),"-Ccodegen-units=8","-Cdebuginfo=0","-Cpanic=abort","-Cstrip=symbols",...(name.startsWith("clif")?["-Zcodegen-backend=cranelift"]:[])];
  const inc=[...flags,"-Cincremental=cache","-o","app"];
  write(0);
  const obj=run([...flags,"--emit=obj","-Ccodegen-units=1","-o","unit.o"])[0];
  const build=run([...flags,"-o","app"])[0];
  const baseline=check("app",0);
  const bytes=statSync(join(root,"app")).size;
  const cold=run(inc)[0];
  check("app",0);
  const initial=size(join(root,"cache"));
  const same=run(inc)[0];
  write(round+1);
  const edited=run(inc)[0];
  const observed=check("app",round+1);
  const after=size(join(root,"cache"));
  run([...flags,"-o","fresh"]);
  const fresh=check("fresh",round+1);
  assert.equal(observed.v,fresh.v); assert.notEqual(observed.v,baseline.v);
  rmSync(join(root,"cache"),{recursive:true});
  rows.push({name,round,obj,build,cold,same,edited,initial,after,bytes,...baseline,afterEdit:observed.v});
}
try{
  const version=run([compiler,"-Vv"])[1];
  for(let i=0;i<8;i++)for(let j=0;j<4;j++)test(variants[(j+i)%4],i);
  const summary=variants.map(name=>{
    const subset=rows.filter(r=>r.name==name);
    return Object.fromEntries([["name",name],...["obj","build","cold","same","edited","initial","after","bytes","scan","batch"].map(k=>{
      const sorted=subset.map(r=>r[k]).sort((a,b)=>a-b);
      return [k,+((sorted[3]+sorted[4])/2).toFixed(2)]
    })]);
  });
  console.log(JSON.stringify({version,summary,rows},null,2));
} finally {rmSync(root,{recursive:true,force:true})}
