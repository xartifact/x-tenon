import {cases} from "./cases";
import {mkdirSync,writeFileSync,readFileSync,mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname} from "node:path";
import ts from "typescript";
import {strict as assert} from "node:assert";
const root=mkdtempSync(tmpdir()+"/api1811-");
const probe=import.meta.dir+"/probe.go";
function run(cwd:string,args:string[],pattern?:RegExp){
 const start=performance.now();
 const p=Bun.spawnSync(args,{cwd,env:{...process.env,GOWORK:"off",GOPROXY:"off",GOTOOLCHAIN:"local"},maxBuffer:64*1024*1024});
 const ms=+(performance.now()-start).toFixed(1);
 const ids=new Map<string,number>();
 const output=(p.stdout.toString()+"\n"+p.stderr.toString()).replaceAll(root,"<tmp>").replaceAll(import.meta.dir,"<lab>").replace(/0x[0-9a-f]{6,}/gi,x=>{if(!ids.has(x))ids.set(x,ids.size);return "#"+ids.get(x)});
 return {cmd:args.join(" ").replaceAll(import.meta.dir,"<lab>"),code:p.exitCode,ms,lines:output.split("\n").filter(l=>l.trim()&&(!pattern||pattern.test(l))).map(x=>x.trim()).slice(0,22)};
}
try{
 for(const stage of ["base","apiOnly","bad","fixed","pointer","loose"]){
  for(const [lang,files] of Object.entries(cases(stage))){
   if((stage==="pointer"&&lang!=="go")||(stage==="loose"&&lang!=="ts"))continue;
   const cwd=root+"/"+stage+"/"+lang;
   for(const [name,text] of Object.entries(files)){
    const p=cwd+"/"+name;mkdirSync(dirname(p),{recursive:true});
    writeFileSync(p,stage==="pointer"?text.replace("Forward(id int) api.User","Forward(id int) *api.User"):text);
   }
   const exec=(args:string[],pattern?:RegExp)=>run(cwd,args,pattern);
   const row:any={stage,lang};
   if(lang==="cpp"){
    const cc=["clang++","-std=c++20","-Wall","-Wextra"];
    row.refs=exec([...cc,"-Xclang","-ast-dump","-Xclang","-ast-dump-filter=client","-fsyntax-only","main.cpp"],/DeclRefExpr.*findUser|FunctionDecl.*forward/);
    row.compile=exec([...cc,"main.cpp","-o","app"]);
    if(stage==="fixed"||stage==="base")row.down=exec([...cc,"-fsyntax-only","down.cpp"]);
   }
   if(lang==="swift"){
    row.provider=exec(["swiftc","-emit-module","-emit-object","-parse-as-library","-module-name","Api","Api.swift","-o","Api.o"]);
    assert.equal(row.provider.code,0,JSON.stringify(row.provider));
    row.refs=exec(["swiftc","-I",".","-dump-ast","Client.swift"],/declref_expr.*findUser|func_decl.*forward/);
    row.compile=exec(["swiftc","-I",".","Client.swift","main.swift","Api.o","-o","app"]);
    if(stage==="fixed"||stage==="base")row.down=exec(["swiftc","-I",".","-typecheck","Client.swift","Down.swift"]);
   }
   if(lang==="go"){
    row.refs=exec(["go","run",probe]);assert.equal(row.refs.code,0,JSON.stringify(row.refs));
    row.compile=exec(["go","build","-o","app","."]);
    if(stage==="fixed"||stage==="base")row.down=exec(["go","build","./down"]);
   }
   if(lang==="ts"){
    const opts=["--strict","--target","es2022","--module","commonjs","--skipLibCheck","--pretty","false",...(stage==="loose"?["--strictNullChecks","false"]:[])];
    const tsc=["node",import.meta.dir+"/node_modules/typescript/bin/tsc",...opts];
    const program=ts.createProgram([cwd+"/client.ts"],{strict:true,strictNullChecks:stage!=="loose",target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS});
    const c=program.getTypeChecker(),sf=program.getSourceFile(cwd+"/client.ts")!;
    const refs:string[]=[];
    function visit(n:ts.Node){
     if(ts.isCallExpression(n)&&n.expression.getText(sf).endsWith(".findUser")){
      const sig=c.getResolvedSignature(n)!;
      refs.push(n.expression.getText(sf)+" "+sig.declaration?.getSourceFile().fileName.split("/").pop()+" "+c.typeToString(c.getReturnTypeOfSignature(sig)));
     }
     ts.forEachChild(n,visit)
    }
    visit(sf);row.refs={lines:refs};
    row.compile=exec([...tsc,"--noEmitOnError","--declaration","main.ts"]);
    if(!row.compile.code)row.dts=readFileSync(cwd+"/client.d.ts","utf8");
    if(stage==="fixed"||stage==="base")row.down=exec([...tsc,"--noEmit","down.ts"]);
   }
   if(row.compile.code===0)row.test=exec(lang==="ts"?["node","main.js"]:["./app"]);
   assert.equal(row.compile.code===0,stage!=="apiOnly");
   if(row.test)assert.equal(row.test.code===0,stage==="base"||stage==="fixed");
   if(row.down)assert.equal(row.down.code===0,stage==="base"||lang==="go");
   console.log(JSON.stringify(row));
  }
 }
}finally{rmSync(root,{recursive:true,force:true})}
