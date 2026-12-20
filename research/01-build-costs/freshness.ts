import {readFileSync,writeFileSync,utimesSync,statSync,mkdirSync} from "node:fs";
import {basename} from "node:path";
import {strict as assert} from "node:assert";
import {createHash} from "node:crypto";
const D=process.env.D!;
const root=D+"/freshness";
mkdirSync(root);
const tree=(i:number)=>process.env.HOME+"/.codex/worktrees/"+basename(D)+"-"+i+"/tenon-lab/fixture";
const file=(i:number)=>tree(i)+"/src/main.rs";
const src=readFileSync(D+"/base/fixture/src/main.rs","utf8");
const rows=[];
for(const i of [1,2])assert.equal(readFileSync(file(i),"utf8"),src);
function run(i:number,phase:string){
 const env={...process.env,CARGO_HOME:D+"/home",CARGO_BUILD_BUILD_DIR:root+"/build",CARGO_TARGET_DIR:root+"/out"+i};
 const p=Bun.spawnSync(["cargo","build","--frozen","-j2","--message-format=json"],{cwd:tree(i),env});
 assert.equal(p.exitCode,0,p.stderr.toString());
 const art=p.stdout.toString().trim().split("\n").map(s=>JSON.parse(s)).find(a=>a.executable);
 const r=Bun.spawnSync([art.executable]);assert.equal(r.exitCode,0);
 const actual=r.stdout.toString().trim();
 const expected=createHash("sha256").update(Buffer.alloc(65536,30+i)).digest("hex");
 rows.push({phase,i,mtimeMs:statSync(file(i)).mtimeMs,fresh:art.fresh,actual,expected,ok:actual===expected});
}
try{
 for(const i of [1,2])writeFileSync(file(i),src.replace("{ 10 }","{ "+(30+i)+" }"));
 run(1,"A");
 run(2,"B");
 await Bun.sleep(100);
 utimesSync(file(2),new Date(),new Date());
 run(2,"B-touch");
 run(1,"A-return");
 console.log(JSON.stringify(rows,null,2));
}finally{for(const i of [1,2])writeFileSync(file(i),src)}
