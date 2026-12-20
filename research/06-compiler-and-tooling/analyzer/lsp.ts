import {spawn} from "node:child_process";
import {mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {pathToFileURL} from "node:url";
import {strict as assert} from "node:assert";
const dir=mkdtempSync(tmpdir()+"/tenon-ra-");
const rootUri=pathToFileURL(dir).href, uri=rootUri+"/lib.rs";
function source(ty:string,n:number,prefix=""){
  const unrelated=Array.from({length:512},(_,i)=>"pub fn extra"+i+"()->u32{"+i+"}").join("\n");
  return prefix+"pub fn window() -> "+ty+" { "+n+" }\npub fn client() -> u32 { window() }\n"+unrelated+"\n";
}
const file=source("u32",32);
writeFileSync(dir+"/lib.rs",file);
writeFileSync(dir+"/rust-project.json",JSON.stringify({crates:[{root_module:"lib.rs",edition:"2021",deps:[],cfg:[],is_workspace_member:true}]}));
const proc=spawn(process.env.RA||"rust-analyzer",[],{cwd:dir,stdio:["pipe","pipe","inherit"]});
let data=Buffer.alloc(0), serial=0;
const promises=new Map<number,Function>();
const notify=(msg:any)=>{
  const text=JSON.stringify({jsonrpc:"2.0",...msg});
  proc.stdin.write("Content-Length: "+Buffer.byteLength(text)+"\r\n\r\n"+text);
};
proc.stdout.on("data",chunk=>{
  data=Buffer.concat([data,chunk]);
  while(true){
    const index=data.indexOf("\r\n\r\n"); if(index<0)return;
    const n=Number(/Content-Length: (\d+)/i.exec(data.subarray(0,index).toString())![1]);
    if(data.length<index+4+n)return;
    const m=JSON.parse(data.subarray(index+4,index+4+n).toString());
    data=data.subarray(index+4+n);
    if(m.method && m.id!=null) notify({id:m.id,result:m.method==="workspace/configuration"?m.params.items.map(()=>({})):null});
    else if(m.id!=null){promises.get(m.id)?.(m); promises.delete(m.id)}
  }
});
function request(method:string,params:any){
  return new Promise<any>((resolve,reject)=>{
    const id=++serial, timer=setTimeout(()=>reject(Error(method+" timed out")),12000);
    promises.set(id,(r:any)=>{clearTimeout(timer);resolve(r)});
    notify({id,method,params});
  });
}
let version=1;
async function hover(line:number){
  const r=await request("textDocument/hover",{textDocument:{uri},position:{line,character:27}});
  return r.result?.contents?.value || JSON.stringify(r.result?.contents||r.error||"");
}
try{
 const init=await request("initialize",{processId:process.pid,rootUri,capabilities:{},workspaceFolders:[{uri:rootUri,name:"probe"}],initializationOptions:{checkOnSave:false,procMacro:{enable:false},cargo:{buildScripts:{enable:false},sysroot:null},diagnostics:{enable:false}}});
 assert(init.result);
 notify({method:"initialized",params:{}});
 notify({method:"textDocument/didOpen",params:{textDocument:{uri,version,languageId:"rust",text:file}}});
 let ready=false;
 for(let i=0;i<60;i++){await Bun.sleep(100); if((await hover(1)).includes("window() -> u32")){ready=true;break;}}
 assert(ready,"workspace not ready");
 await Bun.sleep(250);
 const rows=[];
 for(let i=0;i<12;i++){
   for(const [kind,ty,n,pre] of [["warm","u32",32,""],["comment","u32",32,"// comment\n"],["body","u32",33,"// comment\n"],["signature","u64",33,"// comment\n"],["restore","u32",32,""]] as const){
     const text=source(ty,n,pre);
     const start=performance.now();
     if(kind!=="warm")notify({method:"textDocument/didChange",params:{textDocument:{uri,version:++version},contentChanges:[{text}]}});
     const res=await hover(pre?2:1);
     const ms=performance.now()-start;
     assert(res.includes("window() -> "+ty),JSON.stringify(res));
     rows.push({i,kind,ty,ms:+ms.toFixed(3)});
   }
 }
 console.log(JSON.stringify(rows,null,2));
 await request("shutdown",null); notify({method:"exit"});proc.stdin.end();
} finally {proc.kill(); rmSync(dir,{force:true,recursive:true})}
