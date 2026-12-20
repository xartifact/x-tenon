import assert from "node:assert/strict";
import {cpSync,mkdirSync,mkdtempSync,statSync,rmSync,readFileSync,writeFileSync,copyFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {ids} from "../result/wide/tools";
const cli=resolve(Bun.argv[2]);
const zig=process.env.ZIG!;
const root=mkdtempSync(join(tmpdir(),"m46-"));
const read=(file:string)=>readFileSync(file,"utf8");
function output(...cmd:string[]){
 const p=Bun.spawnSync(cmd);
 assert.equal(p.exitCode,0,p.stderr.toString());return p.stdout.toString().trim();
}
const disk=(path:string)=>parseInt(output("du","-sk",path))*1024;
const rustc=output("rustup","which","rustc"),cargo=output("rustup","which","cargo"),go=join(output("go","env","GOROOT"),"bin/go");
const commands={
 tenon:[cli,"build","reader.tenon","stream.tenon","scale.tenon","--entry","reader.start","-o","demo"],
 go:[go,"build","-o","demo","."],
 rustc:[rustc,"--edition=2024","demo.rs","-o","demo"],
 cargo:[cargo,"build","--offline","--quiet"],
 zig:[zig,"build","--summary","all"],
 c:["clang","-std=c17","demo.c","stream.c","scale.c","-o","demo"],
 cpp:["clang++","-std=c++23","demo.cpp","stream.cpp","scale.cpp","-o","demo"],
};
type Id=typeof ids[number];
function sample(cmd:string[],cwd:string,env:NodeJS.ProcessEnv,exit=0){
 const t=performance.now(),p=Bun.spawnSync(cmd,{cwd,env,timeout:240000});
 const ms=+(performance.now()-t).toFixed(3);
 assert.equal(p.exitCode,exit,cmd.join(" ")+" "+p.stdout.toString()+" "+p.stderr.toString());
 if(exit)assert.equal(p.stdout.length+p.stderr.length,0);
 const u=p.resourceUsage!;
 return {ms,rss:u.maxRSS,cpuMs:Number(u.cpuTime.total)/1000,cached:p.stderr.toString().includes("cached")};
}
function launch(bin:string,exit:number){return sample([bin],root,{PATH:""},exit);}
const paths:{bin:string,id:Id,exit:number}[]=[];
function trial(id:Id,index:number){
 const cwd=join(root,id+index),shared=join(root,id+"-cache");
 mkdirSync(shared,{recursive:true});
 const dir=id==="rustc"||id==="cargo"?"rust":id;
 cpSync(join(import.meta.dir,dir),cwd,{recursive:true});
 const env={...process.env,GOCACHE:join(shared,"go"),GOWORK:"off",GOENV:"off",GOTOOLCHAIN:"local",GOFLAGS:"",GOPROXY:"off",CARGO_HOME:join(shared,"cargo"),CARGO_TARGET_DIR:join(cwd,"target"),CARGO_BUILD_BUILD_DIR:join(cwd,"target"),RUSTC:rustc,RUSTFLAGS:"",RUSTC_WRAPPER:"",ZIG_GLOBAL_CACHE_DIR:join(shared,"zig"),ZIG_LOCAL_CACHE_DIR:join(cwd,".zig-cache"),CLANG_MODULE_CACHE_PATH:join(shared,"clang")};
 const bin=join(cwd,id==="cargo"?"target/debug/demo":id==="zig"?"zig-out/bin/demo":"demo");
 const ext=dir==="rust"?"rs":dir;
 const reader=join(cwd,id==="tenon"?"reader.tenon":"demo."+ext);
 const scale=join(cwd,(id==="go"?"scale/":"")+"scale."+ext);
 const header=id==="c"?join(cwd,"scale.h"):id==="cpp"?join(cwd,"scale.hpp"):null;
 const original=read(reader);
 const localBefore=disk(cwd),sharedBefore=disk(shared);
 const phases:Record<string,any>={};
 function build(stage:string,exit:number){
   const metrics=sample(commands[id],cwd,env);
   const run=launch(bin,exit);
   const info=statSync(bin);
   phases[stage]={...metrics,run,exit,bytes:info.size,blocks:info.blocks*512,local:disk(cwd)-localBefore,shared:disk(shared)-sharedBefore};
 }
 build("fresh",102);
 if(index===-1){
   const keep=(exit:number)=>{
     const path=join(root,id+"-"+exit);
     copyFileSync(bin,path);
     launch(path,exit);
     paths.push({bin:path,id,exit});
   };
   console.log(JSON.stringify({kind:"cold",id,...phases.fresh}));
   keep(102);
   for(const [flags,exit] of [["true, false",37],["false, true",91],["true, true",91]] as const){
     writeFileSync(reader,original.replace("false, false",flags));
     sample(commands[id],cwd,env);
     launch(bin,exit);
     if(flags!=="true, true")keep(exit);
   }
 }else{
   const before=statSync(bin,{bigint:true});
   build("unchanged",102);
   const after=statSync(bin,{bigint:true});
   const stable=before.ino===after.ino && before.mtimeNs===after.mtimeNs;
   const delta=index+6;
   const edited=read(scale).replace(/5\)/,delta+")");
   assert.notEqual(edited,read(scale));
   writeFileSync(scale,edited);
   build("edit",97+delta);
   for(const file of [reader,scale,header]){
     if(!file)continue;
     const old=read(file),updated=old.replace(/\b[Ee]ncode\b/g,n=>n+"Next");
     assert.notEqual(old,updated);
     writeFileSync(file,updated);
   }
   build("api",97+delta);
   console.log(JSON.stringify({kind:"build",id,index,stable,phases}));
 }
 rmSync(cwd,{recursive:true,force:true});
}
try{
 for(const id of ids)trial(id,-1);
 for(let i=0;i<20;i++)for(let j=0;j<ids.length;j++)trial(ids[(i+j)%ids.length],i);
 for(const {bin,exit} of paths)launch(bin,exit);
 for(let i=0;i<100;i++)for(let j=0;j<paths.length;j++){
   const {bin,id,exit}=paths[(i+j)%paths.length];
   console.log(JSON.stringify({kind:"launch",id,exit,index:i,...launch(bin,exit)}));
 }
}finally{rmSync(root,{recursive:true,force:true});}
