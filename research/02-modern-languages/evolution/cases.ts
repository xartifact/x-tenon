export function cases(stage:string){
 const base=stage==="base", fix=["bad","fixed"].includes(stage),bad=stage==="bad";
 const cpp={
 "api.hpp":`#pragma once
#include <optional>
#include <string>
namespace api {
struct User { std::string name; };
inline ${base?"User":"std::optional<User>"} findUser(int id) {
  ${base?"":"if(id==0)return std::nullopt;"}
  return User{id==1?"Ada":""};
}
}`,
 "client.hpp":`#pragma once
#include "api.hpp"
namespace other { inline api::User findUser(int){return {"other"};} }
namespace client {
using Name = std::optional<std::string>;
inline Name direct(int id){auto u=api::findUser(id); ${fix?'if(!u)return '+(bad?'std::string{}':'std::nullopt')+'; return u->name;':'return u.name;'}}
inline Name guarded(int id){std::optional<api::User> u=api::findUser(id); if(!u)return std::nullopt; return u->name;}
inline auto forward(int id){return api::findUser(id);}
inline auto unrelated(int id){return other::findUser(id);}
}`,
 "main.cpp":`#include "client.hpp"
#include <cstdio>
int main(){
 for(int id:{1,2${base?"":",0"}}){
  client::Name expected=id==0?client::Name{}:client::Name{id==1?"Ada":""};
  if(client::direct(id)!=expected){puts("direct mismatch");return 2;}
  if(client::guarded(id)!=expected)return 3;
  std::optional<api::User> u=client::forward(id);
  if(bool(u)!=bool(expected)||(u&&u->name!=expected))return 4;
  if(client::unrelated(id).name!="other")return 5;
 } puts("pass");
}`,
 "down.cpp":`#include "client.hpp"
std::string downstream(int id){return client::forward(id).name;}`
 };
 const swift={
 "Api.swift":`public struct User { public let name: String }
public func findUser(_ id:Int) -> User${base?"":"?"} {
 ${base?"":"if id == 0 { return nil }"}
 return User(name:id == 1 ? "Ada" : "")
}`,
 "Client.swift":`import Api
enum Other { static func findUser(_ id:Int) -> String { "other" } }
func direct(_ id:Int) -> String? { Api.findUser(id)${fix?"?":""}.name${bad?' ?? ""':''} }
func guarded(_ id:Int) -> String? { let u:User? = Api.findUser(id); return u?.name }
func forward(_ id:Int) -> User${fix?"?":""} { Api.findUser(id) }
func unrelated(_ id:Int) -> String { Other.findUser(id) }`,
 "main.swift":`import Api
import Darwin
for id in [1,2${base?"":",0"}] {
 let expected:String? = id == 0 ? nil : (id == 1 ? "Ada" : "")
 if direct(id) != expected { print("direct mismatch");exit(2) }
 if guarded(id) != expected {exit(3)}
 let u:User? = forward(id)
 if u?.name != expected || unrelated(id) != "other" {exit(4)}
}
print("pass")`,
 "Down.swift":`func downstream(_ id:Int) -> String { forward(id).name }`
 };
 const ts={
 "api.ts":`export type User={name:string};
export function findUser(id:number):User${base?"":"|undefined"} {
 ${base?"":"if(id===0)return undefined;"}
 return {name:id===1?"Ada":""};
}`,
 "client.ts":`import * as api from "./api";
const other={findUser(_id:number){return {name:"other"}}};
export function direct(id:number):string|undefined{return api.findUser(id)${fix?"?":""}.name${bad?' ?? ""':''}}
export function guarded(id:number):string|undefined{const u:api.User|undefined=api.findUser(id);return u?.name}
export function forward(id:number){return api.findUser(id)}
export function unrelated(id:number){return other.findUser(id)}`,
 "main.ts":`import * as c from "./client";
for(const id of [1,2${base?"":",0"}]){
 const expected=id===0?undefined:id===1?"Ada":"";
 if(c.direct(id)!==expected)throw Error("direct mismatch");
 if(c.guarded(id)!==expected||c.forward(id)?.name!==expected||c.unrelated(id).name!=="other")throw Error("other mismatch");
}
console.log("pass");`,
 "down.ts":`import {forward} from "./client";
export function downstream(id:number){return forward(id).name}`
 };
 const go={
 "go.mod":"module example.org/demo\n\ngo 1.26\n",
 "api/api.go":`package api
type User struct{Name string}
func FindUser(id int) ${base?"":"*"}User {
 ${base?"":"if id==0{return nil}"}
 name:="";if id==1{name="Ada"};return ${base?"":"&"}User{name}
}`,
 "client/client.go":`package client
import "example.org/demo/api"
func FindUser(id int) api.User{return api.User{Name:"other"}}
func Direct(id int)(string,bool){u:=api.FindUser(id); ${fix?'if u==nil{return "",'+bad+'};':''} return u.Name,true}
func Guarded(id int)(string,bool){var u any=api.FindUser(id);switch v:=u.(type){case api.User:return v.Name,true;case *api.User:if v!=nil{return v.Name,true}};return "",false}
func Forward(id int) ${fix?"*":""}api.User{return api.FindUser(id)}
func Unrelated(id int)api.User{return FindUser(id)}`,
 "main.go":`package main
import ("fmt";c "example.org/demo/client")
func main(){
 for _,id:=range []int{1,2${base?"":",0"}}{
  name:="";if id==1{name="Ada"}
  if n,ok:=c.Direct(id);n!=name||ok!=(id!=0){panic("direct mismatch")}
  if n,ok:=c.Guarded(id);n!=name||ok!=(id!=0){panic("guard mismatch")}
  u:=c.Forward(id);if ${base?'u.Name!=name':'(u!=nil)!=(id!=0)||(u!=nil&&u.Name!=name)'}||c.Unrelated(id).Name!="other"{panic("forward mismatch")}
 };fmt.Println("pass")
}`,
 "down/down.go":`package down
import c "example.org/demo/client"
func Downstream(id int)string{return c.Forward(id).Name}`
 };
 return {cpp,swift,ts,go};
}
