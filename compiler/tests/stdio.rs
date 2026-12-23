use std::{
    fs,
    os::unix::fs::PermissionsExt,
    path::{Path, PathBuf},
    process::Command,
};

unsafe extern "C" {
    fn geteuid() -> u32;
}

fn run_env(src: &str, args: &[&str], env: &[(&str, &str)]) -> std::process::Output {
    let dir = tempfile::tempdir().unwrap();
    let source = dir.path().join("demo.ten");
    let out = dir.path().join("run");
    fs::write(&source, src).unwrap();
    let build = Command::new(env!("CARGO_BIN_EXE_tenon"))
        .current_dir(dir.path())
        .args(["build", "demo.ten", "--entry", "demo.start", "-o", "run"])
        .output()
        .unwrap();
    assert!(build.status.success(), "{build:?}");
    let mut child = Command::new(&out);
    child.env_clear().args(args);
    for (key, value) in env {
        child.env(key, value);
    }
    child.output().unwrap()
}
fn run_args(src: &str, args: &[&str]) -> std::process::Output {
    run_env(src, args, &[])
}
fn zero_read_library(dir: &Path) -> PathBuf {
    let source = dir.join("zero_read.c");
    #[cfg(target_os = "macos")]
    let library = dir.join("zero_read.dylib");
    #[cfg(not(target_os = "macos"))]
    let library = dir.join("zero_read.so");
    #[cfg(target_os = "macos")]
    fs::write(
        &source,
        r#"#include <unistd.h>
static ssize_t zero_read(int fd, void *buf, size_t count) {
    (void)fd;
    (void)buf;
    (void)count;
    return 0;
}
__attribute__((used, section("__DATA,__interpose")))
static struct {
    void *replacement;
    void *replacee;
} tenon_interpose = {(void *)zero_read, (void *)read};
"#,
    )
    .unwrap();
    #[cfg(not(target_os = "macos"))]
    fs::write(
        &source,
        r#"#include <unistd.h>
ssize_t read(int fd, void *buf, size_t count) {
    (void)fd;
    (void)buf;
    (void)count;
    return 0;
}
"#,
    )
    .unwrap();
    let mut command = Command::new("clang");
    #[cfg(target_os = "macos")]
    command.arg("-dynamiclib");
    #[cfg(not(target_os = "macos"))]
    command.args(["-shared", "-fPIC"]);
    let build = command
        .arg("-o")
        .arg(&library)
        .arg(&source)
        .output()
        .unwrap();
    assert!(build.status.success(), "{build:?}");
    library
}
fn run(src: &str) -> std::process::Output {
    run_args(src, &[])
}

#[test]
fn stdout_writes_bytes_without_newline_and_keeps_exit_code() {
    let out = run("module demo pub fn start() -> U64 { stdout(\"ok\") return 42 }");
    assert_eq!(String::from_utf8(out.stdout).unwrap(), "ok");
    assert!(out.stderr.is_empty());
    assert_eq!(out.status.code(), Some(42));
}

#[test]
fn stderr_writes_bytes_without_newline_and_keeps_exit_code() {
    let out = run("module demo pub fn start() -> U64 { stderr(\"missing\") return 1 }");
    assert!(out.stdout.is_empty());
    assert_eq!(String::from_utf8(out.stderr).unwrap(), "missing");
    assert_eq!(out.status.code(), Some(1));
}

#[test]
fn stdout_and_stderr_stay_separate() {
    let out = run("module demo pub fn start() -> U64 { stdout(\"out\") stderr(\"err\") return 7 }");
    assert_eq!(String::from_utf8(out.stdout).unwrap(), "out");
    assert_eq!(String::from_utf8(out.stderr).unwrap(), "err");
    assert_eq!(out.status.code(), Some(7));
}

#[test]
fn user_defined_stdout_shadows_builtin() {
    let out = run(
        "module demo fn stdout(data: read Bytes) {} pub fn start() -> U64 { val data = \"user\" stdout(data) return 5 }",
    );
    assert!(out.stdout.is_empty());
    assert!(out.stderr.is_empty());
    assert_eq!(out.status.code(), Some(5));
}

#[test]
fn arg_zero_reads_first_argument() {
    let out = run_args(
        "module demo pub fn start() -> U64 { stdout(arg(0)) return 0 }",
        &["hello"],
    );
    assert_eq!(String::from_utf8(out.stdout).unwrap(), "hello");
    assert!(out.stderr.is_empty());
    assert_eq!(out.status.code(), Some(0));
}

#[test]
fn absent_argument_reports_missing_argument() {
    let out = run("module demo pub fn start() -> U64 { stdout(arg(0)) return 0 }");
    assert!(out.stdout.is_empty());
    assert_eq!(String::from_utf8(out.stderr).unwrap(), "missing argument");
    assert_eq!(out.status.code(), Some(2));
}

#[test]
fn out_of_range_argument_reports_missing_argument() {
    let out = run_args(
        "module demo pub fn start() -> U64 { stdout(arg(1)) return 0 }",
        &["hello"],
    );
    assert!(out.stdout.is_empty());
    assert_eq!(String::from_utf8(out.stderr).unwrap(), "missing argument");
    assert_eq!(out.status.code(), Some(2));
}

const READ_PROGRAM: &str = "module demo pub fn start() -> U64 { stdout(read(arg(0))) return 0 }";

#[test]
fn read_file_writes_all_bytes() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("data.txt");
    fs::write(&file, "abc").unwrap();
    let out = run_args(READ_PROGRAM, &[file.to_str().unwrap()]);
    assert_eq!(String::from_utf8(out.stdout).unwrap(), "abc");
    assert!(out.stderr.is_empty());
    assert_eq!(out.status.code(), Some(0));
}

#[test]
fn read_empty_file_succeeds_with_no_output() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("empty.txt");
    fs::write(&file, "").unwrap();
    let out = run_args(READ_PROGRAM, &[file.to_str().unwrap()]);
    assert!(out.stdout.is_empty());
    assert!(out.stderr.is_empty());
    assert_eq!(out.status.code(), Some(0));
}

#[test]
fn read_missing_file_reports_missing_file() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("absent.txt");
    let out = run_args(READ_PROGRAM, &[file.to_str().unwrap()]);
    assert!(out.stdout.is_empty());
    assert_eq!(String::from_utf8(out.stderr).unwrap(), "missing file");
    assert_eq!(out.status.code(), Some(3));
}

#[test]
fn read_directory_reports_unreadable_file() {
    let dir = tempfile::tempdir().unwrap();
    let out = run_args(READ_PROGRAM, &[dir.path().to_str().unwrap()]);
    assert!(out.stdout.is_empty());
    assert_eq!(String::from_utf8(out.stderr).unwrap(), "unreadable file");
    assert_eq!(out.status.code(), Some(4));
}

#[test]
fn read_permission_denied_reports_unreadable_file() {
    if unsafe { geteuid() } == 0 {
        eprintln!("skipping permission test as root");
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("denied.txt");
    fs::write(&file, "abc").unwrap();
    let mode = fs::metadata(&file).unwrap().permissions().mode() & !0o400;
    fs::set_permissions(&file, fs::Permissions::from_mode(mode)).unwrap();
    let out = run_args(READ_PROGRAM, &[file.to_str().unwrap()]);
    assert!(out.stdout.is_empty());
    assert_eq!(String::from_utf8(out.stderr).unwrap(), "unreadable file");
    assert_eq!(out.status.code(), Some(4));
}

#[test]
fn read_truncated_file_reports_truncated_file() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("short.txt");
    fs::write(&file, "abc").unwrap();
    let library = zero_read_library(dir.path());
    #[cfg(target_os = "macos")]
    let preload = "DYLD_INSERT_LIBRARIES";
    #[cfg(not(target_os = "macos"))]
    let preload = "LD_PRELOAD";
    let out = run_env(
        READ_PROGRAM,
        &[file.to_str().unwrap()],
        &[(preload, library.to_str().unwrap())],
    );
    assert!(out.stdout.is_empty());
    assert_eq!(String::from_utf8(out.stderr).unwrap(), "truncated file");
    assert_eq!(out.status.code(), Some(5));
}

#[test]
fn read_same_file_twice_succeeds() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("twice.txt");
    fs::write(&file, "abc").unwrap();
    let out = run_args(
        "module demo pub fn start() -> U64 { val first = read(arg(0)) stdout(first) val second = read(arg(0)) stdout(second) return 0 }",
        &[file.to_str().unwrap()],
    );
    assert_eq!(String::from_utf8(out.stdout).unwrap(), "abcabc");
    assert!(out.stderr.is_empty());
    assert_eq!(out.status.code(), Some(0));
}

#[test]
fn read_early_return_leaves_no_output() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("early.txt");
    fs::write(&file, "abc").unwrap();
    let out = run_args(
        "module demo pub fn start() -> U64 { val data = read(arg(0)) return 9 }",
        &[file.to_str().unwrap()],
    );
    assert!(out.stdout.is_empty());
    assert!(out.stderr.is_empty());
    assert_eq!(out.status.code(), Some(9));
}

#[test]
fn empty_argument_is_present() {
    let out = run_args(
        "module demo pub fn start() -> U64 { stdout(arg(0)) return 0 }",
        &[""],
    );
    assert!(out.stdout.is_empty());
    assert!(out.stderr.is_empty());
    assert_eq!(out.status.code(), Some(0));
}

#[test]
fn length_reads_current_view_in_bytes() {
    for (body, expect) in [
        ("val src=arg(0) return len(read src)", 7),
        ("val src=arg(0) return len(slice(src,3,7))", 4),
        ("val src=arg(0) val tail=slice(src,7,7) return len(tail)", 0),
        ("return len(\"abc\")", 3),
    ] {
        let out = run_args(
            &format!("module demo pub fn start()->U64{{{body}}}"),
            &["榫🌲"],
        );
        assert_eq!(out.status.code(), Some(expect), "{body}: {out:?}");
    }
    let custom =
        run("module demo fn len(n:U64)->U64{return n+1} pub fn start()->U64{return len(4)}");
    assert_eq!(custom.status.code(), Some(5));
}
#[test]
fn length_checks_ownership_and_mode() {
    for (body, code) in [
        ("return len()", "arity"),
        ("return len(3)", "type"),
        ("val a=\"a\" return len(take a)", "mode"),
        ("val a=\"a\" release(take a) return len(a)", "moved"),
        (
            "val a=\"a\" val v=slice(a,0,1) release(take a) return len(v)",
            "conflict",
        ),
    ] {
        let report = tenon::Snapshot::new(
            "m".into(),
            format!("module m pub fn start()->U64{{{body}}}"),
        )
        .check();
        assert_eq!(
            report.error.as_ref().map(|e| e.code),
            Some(code),
            "{body}: {report:?}"
        );
    }
}

#[test]
fn editing_file_contents_is_local_to_the_read_buffer() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("data");
    fs::write(&path, b"abc").unwrap();
    let out = run_args(
        r#"module demo
        fn fill(x:edit Bytes) {var i=0 while i<len(x) {setByte(edit x,i,65) i=i+1}}
        pub fn start()->U64 {
            var x=read(arg(0))
            val y=read(arg(0))
            fill(edit x)
            setByte(edit x,1,66)
            stdout(x)
            stdout(y)
            return 0
        }"#,
        &[path.to_str().unwrap()],
    );
    assert!(out.status.success(), "{out:?}");
    assert_eq!(out.stdout, b"ABAabc");
    assert_eq!(fs::read(&path).unwrap(), b"abc");
}
