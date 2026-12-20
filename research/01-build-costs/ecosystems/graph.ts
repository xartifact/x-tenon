import {stats,cmd} from "./lab";
import {basename} from "node:path";
import {cpSync,rmSync,existsSync} from "node:fs";
import {strict as assert} from "node:assert";
const d=process.env.D!;
const dirs=[1,2,3,4].map(i=>process.env.HOME+"/.codex/worktrees/"+basename(d)+"-"+i+"/packages/graph");
const store=d+"/graphstore";
for(const t of dirs){assert(!existsSync(t));cpSync("graph",t,{recursive:true})}
for(const mode of ["default","copy","hardlink","global"]){
 const args=["pnpm","install","--offline","--ignore-scripts","--frozen-lockfile","--store-dir="+store,...(mode==="default"?[]:mode==="global"?["--config.enable-global-virtual-store=true"]:["--config.enable-global-virtual-store=false","--package-import-method="+mode])];
 const modules=dirs.map(t=>t+"/node_modules");
 for(const p of modules)rmSync(p,{recursive:true,force:true});
 for(const n of [1,2,4]){
  const start=performance.now();
  await Promise.all(dirs.slice(Math.floor(n/2),n).map(t=>cmd(args,t)));
  const ms=+(performance.now()-start).toFixed(2);
  const probes=[];
  for(const t of dirs.slice(0,n)){
   const r=await cmd(["node","-e",'console.log(require("eslint").ESLint.version, require("typescript").version)'],t);
   assert.equal(r.out.trim(),"9.39.1 5.9.3");
   probes.push((await cmd(["node","-e",'console.log(require.resolve("typescript").includes("/graphstore/"))'],t)).out.trim());
  }
  const seen=new Set<string>(),common=stats([store],seen);
  const extra=stats(modules,seen);
  console.log(JSON.stringify({mode,n,ms,probes,common,extra}));
 }
}
