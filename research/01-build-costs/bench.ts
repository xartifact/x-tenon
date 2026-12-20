import {readFileSync as read,writeFileSync as write,readdirSync,statSync,existsSync,mkdirSync,appendFileSync} from "node:fs";
import {basename} from "node:path";
import {createHash} from "node:crypto";
import {strict as assert} from "node:assert";
const D=process.env.D!;
assert(D && existsSync(D+"/base/.git"));
const trees=[1,2,3,4].map(i=>process.env.HOME+"/.codex/worktrees/"+basename(D)+"-"+i+"/tenon-lab");
function usage(paths:string[],seen=new Set<string>()){
 let bytes=0,blocks=0,links=0,inc=0,files=0;
 function walk(p:string){
  const s=statSync(p,{bigint:true});
  const key=s.dev+"-"+s.ino;
  if(seen.has(key)){links++;return}
  seen.add(key);blocks+=Number(s.blocks)*512;
  if(s.isDirectory()){for(const e of readdirSync(p))walk(p+"/"+e)}
  else {files++;bytes+=Number(s.size);if(p.includes("/incremental/"))inc+=Number(s.size)}
 }
 for(const p of paths)if(existsSync(p))walk(p);
 return {bytes,blocks,links,inc,files}
}
for(const mode of process.argv.slice(2)){
 const [kind,layout,trial]=mode.split("-");
 assert(["zig","rust","rg"].includes(kind)&&["local","share","lean","noinc","clone"].includes(layout)&&/^\d+$/.test(trial));
 const z=kind==="zig",rg=kind==="rg",shared=layout==="share";
 const root=D+"/"+mode;
 mkdirSync(root);
 const cwd=(i:number)=>trees[i]+(rg?"/rg":"/fixture");
 const path=(i:number)=>cwd(i)+(rg?"/crates/core/main.rs":z?"/src/main.zig":"/src/main.rs");
 const original=read(D+"/base"+path(0).slice(trees[0].length),"utf8");
 const target=(i:number)=>root+"/out"+i;
 const build=(i:number)=>root+"/build"+(shared?"":i);
 const exe=(i:number)=>target(i)+(z?"/bin/":"/debug/")+(rg?"rg":"digest-lab");
 let seedMs:number|undefined;
 if(layout==="clone"){
   assert(rg && trial!=="0");
   const seed=D+"/rg-local-0/out0",start=performance.now();
   assert(existsSync(seed+"/debug/rg"));
   for(let i=0;i<4;i++){
     const r=Bun.spawnSync(["/bin/cp","-cpR",seed,target(i)]);
     assert.equal(r.exitCode,0,r.stderr.toString());
   }
   seedMs=+(performance.now()-start).toFixed(2);
 }
 function change(i:number,v:number){
   const s=rg?(v===10?original:original.replace("fn main() -> ExitCode {",'fn main() -> ExitCode {\n    eprintln!("lab-'+v+'");')):original.replace(z?"return 10;":"{ 10 }",z?"return "+v+";":"{ "+v+" }");
   if(read(path(i),"utf8")!==s)write(path(i),s);
 }
 function verify(i:number,v:number){
   const r=Bun.spawnSync([exe(i),...(rg?["--version"]:[])],{cwd:cwd(i)});
   assert.equal(r.exitCode,0);
   if(rg)assert(r.stdout.toString().includes("ripgrep 15.1.0"));
   const actual=(z||rg?r.stderr:r.stdout).toString().trim();
   const expected=rg?(v===10?"":"lab-"+v):createHash("sha256").update(Buffer.alloc(65536,v)).digest("hex");
   return {i,v,expected,actual,ok:actual===expected};

 }
 async function run(i:number){
   const env={...process.env,CARGO_HOME:D+"/home",CARGO_TARGET_DIR:target(i),CARGO_BUILD_BUILD_DIR:shared?build(i):target(i),ZIG_GLOBAL_CACHE_DIR:D+"/zcold",
    ...(layout==="lean"?{CARGO_PROFILE_DEV_DEBUG:"0"}:{}),...(layout==="noinc"?{CARGO_INCREMENTAL:"0"}:{})};
   const args=z?["zig","build","-j2","--summary","all","--cache-dir",build(i),"--prefix",target(i)]:["cargo","build","--frozen","-j2","--message-format=json",...(rg?["--bin","rg"]:[])];
   const start=performance.now();
   const p=Bun.spawn(args,{env,cwd:cwd(i),stdout:"pipe",stderr:"pipe"});
   const [exit,out,err]=await Promise.all([p.exited,new Response(p.stdout).text(),new Response(p.stderr).text()]);
   const ms=+(performance.now()-start).toFixed(2);
   if(exit)throw Error(err.slice(-1500)+out.slice(-1200));
   const arts=z?[]:out.trim().split("\n").map(x=>JSON.parse(x)).filter(x=>x.reason==="compiler-artifact");
   return {i,ms,lock:err.split("\n").filter(x=>x.includes("Blocking")),fresh:arts.filter(a=>a.fresh).length,built:arts.filter(a=>!a.fresh).map(a=>a.target.name),summary:z?err.trim():undefined};
 }
 async function stage(name:string,ids:number[],values:number[]){
   ids.forEach((i,j)=>change(i,values[j]));
   const start=performance.now();
   const results=await Promise.all(ids.map(run));
   const ms=+(performance.now()-start).toFixed(2);
   const checks=ids.map((i,j)=>verify(i,values[j]));
   if(!checks.every(x=>x.ok)&&!shared)throw Error(JSON.stringify(checks));
   const seen=new Set<string>();
   const common=usage(shared?[build(0)]:[],seen);
   const local=trees.map((_,i)=>usage([target(i),...(!shared&&z?[build(i)]:[])],seen));
   const global=usage([z?D+"/zcold":D+"/home"]);
   const total=[common,...local].reduce((a,v)=>a+v.blocks,0);
   const row={mode,name,seedMs,values,ms,checks,results,common,local,global,total};
   appendFileSync(D+"/"+mode+".jsonl",JSON.stringify(row)+"\n");
   console.log(mode,name,ms,total,results.map(x=>x.built.length+"/"+x.fresh).join(","));
 }
 try{
   const all=[0,1,2,3];
   if(trial==="0"){
     for(const i of all)await stage("tree"+(i+1),[i],[10]);
     for(let j=0;j<3;j++){await stage("warm"+j,[0],[j?10+j:10]);await stage("edit"+j,[0],[11+j]);}
     await stage("restore",[0],[10]);
   }else{
     await stage("fanout",all,[10,10,10,10]);
     for(let j=0;j<3;j++){await stage("parallel"+j,all,all.map(i=>20+i+4*j));await stage("repeat"+j,all,all.map(i=>20+i+4*j))}
     await stage("return",all,[10,10,10,10]);
   }
 }finally{for(let i=0;i<4;i++)change(i,10)}
}
