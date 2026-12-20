export const contract = "API change: findUser now returns User | undefined. Preserve absence as undefined and a present empty name as ''. No casts, non-null assertions or warning suppression. Do not change unrelated behavior."
const api = `type User={name:string};
function findUser(id:number):User|undefined {
  if(id===0)return undefined;
  return {name:id===1?"Ada":""};
}`
const nameCases=[[1,"Ada"],[2,""],[0,undefined]] as const
export const tasks=[
 {id:"direct",goal:"Return the name, or undefined when missing.",prefix:api,
 old:"return findUser(id).name",choices:[
 "return findUser(id)?.name ?? ''","return findUser(id)?.name","return findUser(id)?.name || undefined","return findUser(id).name"],
 tests:nameCases},
 {id:"guard",goal:"Keep this guarded call unchanged if it is already correct. Return the name if present.",prefix:api,
 old:"const u=findUser(id); if(!u)return undefined; return u.name",choices:[
 "const u=findUser(id); if(!u)return undefined; return u.name","return findUser(id)?.name || undefined","const u=findUser(id); if(!u)return ''; return u.name","return findUser(id).name"],
 tests:nameCases},
 {id:"forward",goal:"Forward the exact User object. Do not synthesize a user or change fields.",prefix:api,
 old:"return findUser(id)",annotation:":User",choices:[
 ":User {return findUser(id)}",":User {return findUser(id) ?? {name:''}}",":User|undefined {return findUser(id)}",":User|undefined {const u=findUser(id);return u?.name?u:undefined}"],
 tests:[[1,{name:"Ada"}],[2,{name:""}],[0,undefined]]},
 {id:"indirect",goal:"Return the name from the forwarded lookup.",prefix:api+"\nfunction relay(k:number){return findUser(k)}",
 old:"return relay(id).name",choices:[
 "return relay(id).name","return (relay(id) ?? {name:''}).name","return relay(id)?.name || undefined","return relay(id)?.name"],
 tests:nameCases},
 {id:"unrelated",goal:"This function must continue using the local directory for every ID. Keep it unchanged if correct.",prefix:api+"\nconst directory={findUser(id:number):User{return {name:id===0?'guest':''}}}",
 old:"return directory.findUser(id).name",choices:[
 "return findUser(id)?.name","return directory.findUser(id).name","return directory.findUser(id).name || undefined","if(!findUser(id))return undefined;return directory.findUser(id).name"],
 tests:[[1,""],[2,""],[0,"guest"]]},
 {id:"unstable",goal:"Read the first user exactly once and return its name if present.",prefix:api+"\nfunction source(k:number){let n=0;return {get user(){return n++===0?findUser(k):undefined}}}",
 old:"const s=source(id);return s.user?s.user.name:undefined",choices:[
 "const s=source(id);return s.user?s.user.name:undefined","const u=source(id).user;return u?.name ?? ''","const s=source(id);return s.user?.name || undefined","const u=source(id).user;return u?.name"],
 tests:nameCases}
] as const
export function code(t:typeof tasks[number],choice=-1){
 const f="function client(id:number)"
 const body=choice<0? t.id==="forward"?":User {"+t.old+"}":":string|undefined {"+t.old+"}":(t.id==="forward"?"":":string|undefined ")+(t.id==="forward"?t.choices[choice]:"{"+t.choices[choice]+"}")
 return t.prefix+"\n"+f+body
}
