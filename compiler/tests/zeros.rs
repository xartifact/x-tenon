use std::{fs, process::Command};
use tenon::{Snapshot, mir, native};

fn check(body: &str) -> tenon::Report {
    Snapshot::new("m.ten".into(), format!("module m {body}")).check()
}

#[test]
fn zeros_obeys_existing_ownership_rules() {
    for (body, code) in [
        ("fn x(){val a=zeros()}", "arity"),
        ("fn x(){val a=zeros(false)}", "type"),
        ("fn x(){val a=zeros(edit 1)}", "mode"),
        ("fn x(){val a=zeros(1) setByte(edit a,0,7)}", "immutable"),
        (
            "fn x()->view Bytes{val a=zeros(1) return slice(a,0,1)}",
            "local_escape",
        ),
        (
            "fn x()->U64{var a=zeros(1) val b=slice(a,0,1) setByte(edit a,0,1) return byte(b,0)}",
            "conflict",
        ),
        (
            "fn x()->U64{val a=zeros(1) release(take a) return byte(a,0)}",
            "moved",
        ),
        ("fn x(){while true {val a=zeros(1)}}", "profile"),
        ("fn x(){while len(zeros(0))==0 {}}", "profile"),
    ] {
        let r = check(body);
        assert_eq!(r.error.as_ref().map(|e| e.code), Some(code), "{body} {r:?}");
    }
    let shadow = check("fn zeros(n:U64)->U64{return n} pub fn start()->U64{return zeros(1)}");
    let ir = native::llvm(&mir::lower(shadow.hir.as_ref().unwrap(), "m.start").unwrap());
    assert!(!ir.contains("@calloc"));
}

#[test]
fn allocation_failures_and_frame_cleanup() {
    let r = check(
        r#"
 fn consume(buf:take Bytes)->U64{return byte(buf,0)}
 pub fn start()->U64{
   val n=len(arg(0))
   var a=zeros(n)
   if n==0 {return len(a)}
   if n==1 {val large=zeros(4294967296) return len(large)}
   val b=zeros(1)
   if n==2 {return byte(a,n)}
   setByte(edit a,0,42)
   val c=moveBytes(take b)
   return byte(a,0)+byte(a,1)+consume(take c)
 }"#,
    );
    assert!(r.hir.is_some(), "{r:?}");
    let p = mir::lower(r.hir.as_ref().unwrap(), "m.start").unwrap();
    let d = tempfile::tempdir().unwrap();
    let dir = d.path();
    fs::write(
        dir.join("main.ll"),
        native::llvm(&p)
            .replace("@calloc(", "@test_calloc(")
            .replace("@free(", "@test_free("),
    )
    .unwrap();
    fs::write(
        dir.join("shim.c"),
        r#"
#include <stdlib.h>
#include <unistd.h>
static void *first;
static int count;
void *test_calloc(size_t n,size_t width){
  if(!n || n>32 || width!=1) _exit(97);
  if(++count==atoi(getenv("FAIL"))) return NULL;
  void *p=calloc(n,width);
  if(count==1) first=p;
  return p;
}
void test_free(void *p){
  if(!p) return;
  write(1,p==first?"A":"B",1);
  free(p);
}
"#,
    )
    .unwrap();
    for opt in ["-O0", "-O2"] {
        assert!(
            Command::new("clang")
                .current_dir(dir)
                .args([opt, "main.ll", "shim.c", "-o", "test"])
                .status()
                .unwrap()
                .success()
        );
        for (arg, fail, status, trace) in [
            ("", "0", 0, "A"),
            ("a", "0", 76, "A"),
            ("ab", "0", 72, "BA"),
            ("abc", "1", 76, ""),
            ("abc", "2", 76, "A"),
            ("abc", "0", 42, "BA"),
        ] {
            let out = Command::new(dir.join("test"))
                .env("FAIL", fail)
                .arg(arg)
                .output()
                .unwrap();
            assert_eq!(out.status.code(), Some(status), "{out:?}");
            assert_eq!(out.stdout, trace.as_bytes());
            if status == 76 {
                assert_eq!(out.stderr, b"tenon: buffer allocation failed\n");
            }
        }
    }
}
