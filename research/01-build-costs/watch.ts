import {readFileSync,writeFileSync,existsSync,statSync,mkdirSync,cpSync} from "node:fs";
import {createHash} from "node:crypto";
import {strict as assert} from "node:assert";
const D=process.env.D!;
const flag=process.argv[2];
assert(["-fincremental","-fno-incremental"].includes(flag));
const cwd=D+"/watch"+flag;
mkdirSync(cwd);
cpSync("fixture",cwd,{recursive:true});
const src=cwd+"/src/main.zig", original=readFileSync(src,"utf8");
const exe=cwd+"/zig-out/bin/digest-lab";
const started=performance.now();
const p=Bun.spawn(["zig","build","-j2","--watch","--debounce","25",flag,"--summary","all"],{cwd,env:{...process.env,ZIG_GLOBAL_CACHE_DIR:D+"/zcold"},stdout:"inherit",stderr:"inherit"});
const rows=[];
try{
 for(const v of [10,11,12,13,10]){
   const before=existsSync(exe)?statSync(exe,{bigint:true}).mtimeNs:0n;
   const expected=createHash("sha256").update(Buffer.alloc(65536,v)).digest("hex");
   const start=rows.length?performance.now():started;
   if(rows.length)writeFileSync(src,original.replace("return 10;","return "+v+";"));
   while(true){
     if(p.exitCode!==null||performance.now()-start>20000)throw Error("watch did not publish "+v);
     if(existsSync(exe)&&statSync(exe,{bigint:true}).mtimeNs!==before){
       const r=Bun.spawnSync([exe],{cwd});
       if(r.exitCode===0&&r.stderr.toString().trim()===expected)break;
     }
     await Bun.sleep(10);
   }
   rows.push({v,ms:+(performance.now()-start).toFixed(2)});
   await Bun.sleep(300);
 }
 console.log(JSON.stringify({flag,rows}));
}finally{p.kill("SIGINT");await Promise.race([p.exited,Bun.sleep(1000)]);if(p.exitCode===null&&p.signalCode===null)p.kill("SIGKILL")}
