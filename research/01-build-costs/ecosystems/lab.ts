import {readFileSync as read,writeFileSync as write,existsSync as exists,lstatSync,readdirSync,statSync,realpathSync,cpSync,rmSync} from "node:fs";
import {basename} from "node:path";
import {strict as assert} from "node:assert";
const d=process.env.D!;
const trees=[1,2,3,4].map(i=>process.env.HOME+"/.codex/worktrees/"+basename(d)+"-"+i+"/packages");
assert(trees.every(t=>exists(t+"/.git")));
export function stats(paths:string[],seen=new Set<string>()){
 let bytes=0,blocks=0,files=0,symlinks=0,duplicates=0;
 function visit(p:string){
  const s=lstatSync(p,{bigint:true}),key=s.dev+":"+s.ino;
  if(seen.has(key)){duplicates++;return}seen.add(key);
  blocks+=Number(s.blocks)*512;
  if(s.isDirectory())for(const f of readdirSync(p))visit(p+"/"+f);
  else if(s.isSymbolicLink())symlinks++;
  else{bytes+=Number(s.size);files++}
 }
 for(const p of paths)if(exists(p))visit(p);
 return {bytes,blocks,files,symlinks,duplicates};
}
const mvn=["mvn","-B","-o","-Dmaven.repo.local="+d+"/m2"];
export async function cmd(args:string[],cwd:string,env:any={}){
 const start=performance.now();
 const p=Bun.spawn(args,{cwd,env:{...process.env,...env},stdout:"pipe",stderr:"pipe"});
 const [code,out,err]=await Promise.all([p.exited,new Response(p.stdout).text(),new Response(p.stderr).text()]);
 if(code)throw Error(args.join(" ")+"\n"+out.slice(-1100)+err.slice(-700));
 return {ms:+(performance.now()-start).toFixed(2),out,err};
}
const save=(r:any)=>console.log(JSON.stringify(r));
const all=[0,1,2,3];
if(import.meta.main)for(const mode of process.argv.slice(2)){
 const go=mode.startsWith("go"),node=mode.startsWith("node"),dir=go?"go":node?"node":"lib";
 const source=go?"main.go":node?"main.ts":"src/main/java/lab/Tag.java";
 const base=read(d+"/base/"+dir+"/"+source,"utf8");
 const cwd=(i:number)=>trees[i]+"/"+dir;
 const change=(i:number,v:number)=>{const p=cwd(i)+"/"+source,s=base.replace("10",String(v));if(read(p,"utf8")!==s)write(p,s)};
 const env={GOCACHE:d+"/"+mode+"cache",GOMODCACHE:d+"/mod",GOPROXY:"off",GOWORK:"off",GOTOOLCHAIN:"local"};
 const global=go?[d+"/mod",env.GOCACHE]:node?[d+"/store"]:[d+"/m2"];
 const local=(t:string)=>go?[t+"/go/app"]:node?[t+"/node/node_modules",t+"/node/dist"]:[t+"/lib/target"];
 const build=go?["go","build","-x","-p","2",...(mode==="go-trim"?["-trimpath"]:[]),"-o","app","."]:node?["node","node_modules/typescript/bin/tsc","--pretty","false"]:[...mvn,"package"];
 const install=["pnpm","install","--offline","--frozen-lockfile","--store-dir="+d+"/store",...(mode==="node"?[]:mode==="node-global"?["--config.enable-global-virtual-store=true"]:["--package-import-method="+mode.slice(5),"--config.enable-global-virtual-store=false"])];
 const check=go?["./app"]:node?["node","dist/main.js"]:["java","-cp","target/classes:"+d+"/m2/org/apache/commons/commons-lang3/3.14.0/commons-lang3-3.14.0.jar","lab.Tag"];
 async function stage(name:string,ids:number[],v:number[],dep=false){
   ids.forEach((i,j)=>change(i,v[j]));
   const start=performance.now();
   const res=await Promise.all(ids.map(i=>cmd(dep?install:build,cwd(i),env)));
   const ms=+(performance.now()-start).toFixed(2);
   const actual=[];
   for(const i of ids){
     if(dep){const f=cwd(i)+"/node_modules/typescript/lib/typescript.js";actual.push({inode:statSync(f).ino,sharedPath:realpathSync(f).includes("/store/"),links:statSync(f).nlink});}
     else actual.push(Number((await cmd(check,cwd(i))).out.trim()));
   }
   if(!dep)assert.deepEqual(actual,v);
   const seen=new Set<string>(),common=global.map(g=>stats([g],seen)),privateDirs=trees.map(t=>stats(local(t),seen));
   save({mode,name,ms,actual,common,privateDirs,commands:res.map(r=>({ms:r.ms,...(go?{compile:r.err.split("\n").filter(l=>l.includes("/compile -")).length,link:r.err.split("\n").filter(l=>l.includes("/link -")).length}:node?{}:{compiled:r.out.includes("Compiling 1 source")})}))});
 }
 try{
  if(node){for(const t of trees)for(const p of local(t))rmSync(p,{recursive:true,force:true});
   await stage("install1",[0],[10],true);await stage("install234",[1,2,3],[10,10,10],true)}
  await stage("first",[0],[10]);await stage("siblings",[1,2,3],[10,10,10]);
  await stage("same",all,all.map(()=>10));
  await stage("edit",all,[20,21,22,23]);await stage("repeat",all,[20,21,22,23]);
  if(mode==="maven"){
   for(const i of [0,1]){
    await cmd([...mvn,"install"],cwd(i));
    const consumer=trees[0]+"/consumer";
    rmSync(consumer+"/target",{recursive:true,force:true});
    await cmd([...mvn,"compile"],consumer);
    const observed=Number((await cmd(["java","-cp","target/classes","lab.Read"],consumer)).out.trim());
    const own=Number((await cmd(check,cwd(0))).out.trim());
    assert.equal(own,20);assert.equal(observed,i+20);
    save({mode,name:"installed",tree:i,observed,own});
   }
  }
 }finally{for(const i of all)change(i,10)}
}
