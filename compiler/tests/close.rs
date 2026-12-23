use std::{fs, process::Command};
use tenon::{Snapshot, mir, native};

#[test]
fn read_closes_once_preserving_primary_failure() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let source = "module demo pub fn start() -> U64 { val a=read(arg(0)) stdout(a) val b=read(arg(0)) stdout(b) return 0 }";
    let report = Snapshot::new("demo.ten".into(), source.into()).check();
    let p = mir::lower(report.hir.as_ref().unwrap(), "demo.start").unwrap();
    // Redirect only the program's syscalls, never the compiler's or libc's own I/O.
    let text = native::llvm(&p)
        .replace("@close(", "@test_close(")
        .replace("@read(", "@test_read(");
    fs::write(root.join("main.ll"), text).unwrap();
    fs::write(root.join("data"), "x").unwrap();
    fs::write(
        root.join("shim.c"),
        r#"
#include <unistd.h>
#include <stdlib.h>
ssize_t test_read(int fd,void *buf,size_t n) {
    switch (*getenv("MODE")) {
      case 'e': return -1;
      case 't': return 0;
      default: return read(fd,buf,n);
    }
}
int test_close(int fd) {
    static int count;
    if (close(fd)) _exit(99);
    write(1,"-",1);
    return ++count == atoi(getenv("FAIL")) ? -1 : 0;
}
"#,
    )
    .unwrap();
    for opt in ["-O0", "-O2"] {
        assert!(
            Command::new("clang")
                .current_dir(root)
                .args([opt, "main.ll", "shim.c", "-o", "test"])
                .status()
                .unwrap()
                .success()
        );
        for (path, mode, fail, exit, out, err) in [
            ("data", "ok", "0", 0, "-x-x", ""),
            ("data", "ok", "1", 6, "-", "close failed"),
            ("data", "ok", "2", 6, "-x-", "close failed"),
            ("data", "error", "0", 4, "-", "unreadable file"),
            (
                "data",
                "error",
                "1",
                4,
                "-",
                "unreadable file\nclose failed",
            ),
            ("data", "truncate", "0", 5, "-", "truncated file"),
            (
                "data",
                "truncate",
                "1",
                5,
                "-",
                "truncated file\nclose failed",
            ),
            (".", "ok", "1", 4, "-", "unreadable file\nclose failed"),
            ("missing", "ok", "1", 3, "", "missing file"),
        ] {
            let r = Command::new(root.join("test"))
                .current_dir(root)
                .arg(path)
                .env("MODE", mode)
                .env("FAIL", fail)
                .output()
                .unwrap();
            assert_eq!(r.status.code(), Some(exit), "{r:?}");
            assert_eq!(r.stdout, out.as_bytes());
            assert_eq!(r.stderr, err.as_bytes());
        }
    }
}

#[test]
fn repeated_successful_reads_do_not_accumulate() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let s = r#"module demo
    fn first(x: take Bytes)->U64{return byte(x,0)}
    fn scan(path:read Bytes)->U64{
        val data=read(path)
        if len(data)==0 {return 0}
        var buf=zeros(1)
        val moved=moveBytes(take data)
        val n=first(take moved)
        setByte(edit buf,0,n)
        return byte(buf,0)
    }
    pub fn start()->U64{
        var i=0
        var result=0
        while i<128 {result=scan(arg(0)) i=i+1}
        return result
    }"#;
    let r = Snapshot::new("demo".into(), s.into()).check();
    assert!(r.hir.is_some(), "{r:?}");
    let p = mir::lower(r.hir.as_ref().unwrap(), "demo.start").unwrap();
    let mut ir = native::llvm(&p);
    for name in ["malloc", "calloc", "realloc", "free", "close", "read"] {
        ir = ir.replace(&format!("@{name}("), &format!("@test_{name}("));
    }
    fs::write(root.join("main.ll"), ir).unwrap();
    fs::write(root.join("data"), "A").unwrap();
    fs::write(root.join("empty"), "").unwrap();
    fs::write(
        root.join("audit.c"),
        r#"
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
static int live, peak, released;
static void audit(void) {printf("%d %d %d",live,peak,released);}
void *test_malloc(size_t n) {
    if(live) _exit(98);
    if(!released) atexit(audit);
    void *p=malloc(n);
    if(p && ++live>peak) peak=live;
    return p;
}
void *test_calloc(size_t n,size_t size) {
    void *p=calloc(n,size);
    if(p && ++live>peak) peak=live;
    return p;
}
void *test_realloc(void *p,size_t n) {return realloc(p,n);}
void test_free(void *p) {
    if(p){--live; ++released;}
    free(p);
}
int test_close(int fd) {
    int r=close(fd);
    return getenv("FAULT")[0]=='c' ? -1 : r;
}
ssize_t test_read(int fd,void *p,size_t n) {
    return getenv("FAULT")[0]=='r' ? -1 : read(fd,p,n);
}
"#,
    )
    .unwrap();
    for opt in ["-O0", "-O2"] {
        assert!(
            Command::new("clang")
                .current_dir(root)
                .args([opt, "main.ll", "audit.c", "-o", "test"])
                .status()
                .unwrap()
                .success()
        );
        for (file, fault, status, counts) in [
            ("data", "ok", 65, "0 2 256"),
            ("empty", "ok", 0, "0 1 128"),
            ("data", "close", 6, "0 1 1"),
            ("data", "read", 4, "0 1 1"),
        ] {
            let out = Command::new(root.join("test"))
                .current_dir(root)
                .arg(file)
                .env("FAULT", fault)
                .output()
                .unwrap();
            assert_eq!(out.status.code(), Some(status), "{out:?}");
            assert_eq!(out.stdout, counts.as_bytes());
        }
    }
}

#[test]
fn file_backed_local_view_cannot_escape() {
    let s =
        "module demo fn bad(path:read Bytes)->view Bytes {val a=read(path) return slice(a,0,1)}";
    assert_eq!(
        Snapshot::new("demo".into(), s.into())
            .check()
            .error
            .unwrap()
            .code,
        "local_escape"
    );
}
