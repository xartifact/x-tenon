import {readdirSync,statSync,existsSync,readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const D=process.env.D!;
for(const mode of process.argv.slice(2)){
 const dir=D+"/"+mode,seen=new Set(),hashes=new Set();
 const groups:Record<string,{blocks:number,bytes:number,unique:number,count:number}>={};
 function walk(p:string){
   const s=statSync(p,{bigint:true}),key=s.dev+":"+s.ino;
   if(seen.has(key))return;
   seen.add(key);
   if(s.isDirectory()){for(const e of readdirSync(p))walk(p+"/"+e);return}
   const kind=p.includes("/incremental/")?"incremental":p.endsWith(".rlib")?"rlib":p.endsWith(".rmeta")?"rmeta":p.endsWith("/rg")?"rg":p.endsWith("_zcu.o")?"zig-object":p.endsWith("/digest-lab")?"digest":"other";
   const g=groups[kind]??={blocks:0,bytes:0,unique:0,count:0};
   g.blocks+=Number(s.blocks)*512;g.bytes+=Number(s.size);g.count++;
   const h=createHash("sha256").update(readFileSync(p)).digest("hex");
   if(!hashes.has(h))g.unique+=Number(s.size);
   hashes.add(h);
 }
 if(existsSync(dir)){walk(dir);console.log(JSON.stringify({mode,groups}))}
}
