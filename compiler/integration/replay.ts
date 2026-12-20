import assert from "node:assert/strict";
import {mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {revision} from "../../architecture/program/frontend/tasks";
import {checkFiles} from "../../architecture/program/frontend/check";
import {reader,source,prompt,widened} from "./trial";
const cli=resolve(Bun.argv[2]??"target/debug/tenon");
const trials=(await Bun.file(Bun.argv[3]??"integration/raw.jsonl").text()).trim().split("\n").map(line=>JSON.parse(line)).sort((a,b)=>a.trial-b.trial);
assert.deepEqual(trials.map(r=>r.trial),[1,2,3]);
const tokens=(s:string)=>s.match(/"[^"]*"|\w+|=>|->|==|\S/g);
const scale=source("scale"),stream=source("stream");
const original={reader,stream,scale};
const reference=checkFiles(original);
assert(reference.invokeBranch);
const boundary=scale.indexOf("fn readRank");
const moved={
 reader:reader.replace("import scale","import scale\nuse scale.advance").replace("scale.encode","encode")+"\n"+scale.slice(boundary),
 stream,
 scale:scale.slice(0,boundary).replace("fn advance","pub fn advance")
};
const merged={reader:reader.replace("import stream\nimport scale","").replace("scale.encode","encode").replace("stream.decode","decode")+"\n"+stream.slice(stream.indexOf("pub view"))+"\n"+scale.slice(scale.indexOf("pub trait"))};
const cwd=mkdtempSync(join(tmpdir(),"tenon-m46-"));
type Files=Record<string,string>;
function invoke(files:Files,cmd:string,extra:string[],code:number){
  for(const [name,s] of Object.entries(files))writeFileSync(join(cwd,name),s);
  const p=Bun.spawnSync([cli,cmd,...Object.keys(files),...extra],{cwd,env:cmd==="check"?{PATH:""}:process.env});
  assert.equal(p.exitCode,code,p.stdout.toString()+p.stderr.toString());
  return JSON.parse(p.stdout.toString());
}
function reject(files:Files,code:string,token:string){
  const r=invoke(files,"check",[],1);
  assert.equal(r.file,"reader");
  assert.equal(r.error.code,code);
  assert.equal(files.reader.slice(r.error.span.start,r.error.span.end),token);
  return r.error;
}
function run(files:Files,empty:boolean,failed:boolean,migration=false,override?:number){
  const ref=reference.invokeBranch!("reader.inspect",empty,failed);
  const events=migration && empty && !failed?["drop prefix","drop data"]:ref.events;
  const exit=override??Number(ref.value);
  const main=files.reader+"\npub fn start()->U64{return inspect("+empty+","+failed+")}";
  invoke({...files,reader:main},"build",["--entry","reader.start","-o","demo","--trace-cleanup"],0);
  const p=Bun.spawnSync([join(cwd,"demo")],{cwd,env:{PATH:""},timeout:3000});
  assert.equal(p.exitCode,exit);
  assert.equal(p.stdout.length,0);
  assert.equal(p.stderr.toString(),events.join("\n")+"\n");
  return {empty,failed,exit,events};
}
function cases(files:Files,migration=false){
  return [run(files,false,false,migration),run(files,true,false,migration),run(files,false,true,migration),run(files,true,true,migration)];
}
try{
  const standard=invoke(original,"check",[],0);
  for(const order of ["rsx","rxs","xrs","xsr","srx","sxr"]){
    const map={r:"reader",s:"stream",x:"scale"} as const;
    const set=Object.fromEntries([...order].map(k=>{const name=map[k as keyof typeof map];return [name,original[name]]}));
    assert.deepEqual(invoke(set,"check",[],0),standard);
  }
  const baseline=cases(original);
  assert.deepEqual(cases(moved),baseline);
  assert.deepEqual(cases(merged),baseline);
  const conflict=reject({...moved,stream:widened},"conflict","prefix");
  assert.equal(moved.reader.slice(conflict.related.start,conflict.related.end),"body");
  console.log(JSON.stringify({orders:6,original:baseline,moved:true,merged:true,conflict}));
  const expected=moved.reader.replace("return 91","match e { Malformed => { return 91 } Offline => { return 92 } }").replace("release(take prefix)","").replace("release(take data)","release(take prefix) release(take data)");
  for(const row of trials){
    assert.deepEqual(row.revision,revision);
    assert.equal(row.prompt,prompt);
    assert(row.loaded && row.provider==="x-herald" && row.model==="Small" && row.thinking==="high");
    const answer=JSON.parse(row.answer);
    assert.deepEqual(Object.keys(answer).sort(),["reader","scale"]);
    assert.deepEqual(tokens(answer.reader),tokens(expected));
    assert.deepEqual(tokens(answer.scale),tokens(moved.scale));
    const files={reader:answer.reader,stream:widened,scale:answer.scale};
    const results=cases(files,true);
    results.push(run({...files,stream:widened.replace("Fault.Malformed","Fault.Offline")},false,true,true,92));
    results.push(run({...files,stream:widened.replace("slice(y, 1, 4)","slice(x, 0, 2)")},false,false,true,126));
    const growth=reject({...files,stream:widened.replace("Offline","Offline, Timeout")},"exhaustive","match");
    assert(growth.message.includes("Timeout"));
    const ambiguity=reject({...files,reader:files.reader.replace("use scale.advance","import rival\nuse rival.advance\nuse scale.advance"),rival:"module rival import scale pub fn advance(self: read Score, delta: U64)->U64{return self.points}"},"ambiguous_method","advance");
    assert(ambiguity.message.includes("rival.advance")&&ambiguity.message.includes("scale.advance"));
    console.log(JSON.stringify({trial:row.trial,usage:row.usage,results,growth,ambiguity}));
  }
}finally{rmSync(cwd,{recursive:true,force:true});}
