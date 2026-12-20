import {readFileSync,readdirSync} from "node:fs";
import {strict as assert} from "node:assert";
const dir=process.argv[2]||"evidence";
const mib=(n:number)=>+(n/1048576).toFixed(2);
const med=(a:number[])=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
for(const f of readdirSync(dir).sort().filter(n=>/^(rust|zig|rg)-.*\.jsonl$/.test(n))){
 const rows=readFileSync(dir+"/"+f,"utf8").trim().split("\n").map(s=>JSON.parse(s));
 const seq=f.endsWith("-0.jsonl");
 assert.equal(rows.length,seq?11:8,f);
 const batch=(name:string)=>rows.filter(r=>r.name.startsWith(name));
 const ms=(name:string)=>med(batch(name).map(r=>r.ms));
 let errors=0,count=0,locks=0;
 for(const r of rows){
   assert.equal(r.common.blocks+r.local.reduce((n:number,t:any)=>n+t.blocks,0),r.total);
   assert.equal(r.values.length,r.results.length);
   for(const c of r.checks||[]){assert.equal(c.ok,c.actual===c.expected);if(!c.ok)errors++}
   count+=r.values.length;
   locks+=r.results.filter((a:any)=>a.lock.some((l:string)=>l.includes("build directory"))).length;
 }
 const out={mode:rows[0].mode,seed:rows[0].seedMs,first:rows[0].ms,next:seq?med(rows.slice(1,4).map(r=>r.ms)):undefined,edit:ms(seq?"edit":"parallel"),warm:ms(seq?"warm":"repeat"),MiB:(seq?[0,1,3,10]:[0,6,7]).map(i=>mib(rows[i].total)),errors,count,locks};
 console.log(JSON.stringify(out));
}
