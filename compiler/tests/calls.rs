use tenon::{Snapshot, check_files, mir, native};
const BUFFER: &str = include_str!("../calls/buffer.tenon");
const WORKER: &str = include_str!("../calls/worker.tenon");
const READER: &str = include_str!("../calls/reader.tenon");

fn check(src: &str) -> tenon::Report {
    Snapshot::new("test".into(), src.into()).check()
}

#[test]
fn parameter_and_call_contracts() {
    for (body, code) in [
        ("fn f(x:Bytes){}", "mode"),
        ("fn f(x:U64,x:Bool){}", "duplicate"),
        ("fn f(x:U64){val x=1}", "duplicate"),
        ("fn f(x:read Bytes){release(take x)}", "ownership"),
        ("fn f(x:edit Bytes){val y=moveBytes(take x)}", "ownership"),
        ("fn f(x:read Bytes){setByte(edit x,0,2)}", "immutable"),
        ("fn f(x:edit Bytes){val n=finish(take x)}", "ownership"),
        ("fn f(x:read Bytes){put(edit x,1)}", "immutable"),
        ("fn f(){val x=\"a\" put(edit x,1)}", "immutable"),
        ("fn f(){var x=\"a\" put(x,1)}", "mode"),
        ("fn f(){var x=\"a\" put(edit x,true)}", "type"),
        ("fn f(){var x=\"a\" put(edit x)}", "arity"),
        ("fn f(){val x=\"a\" val n=finish(x)}", "mode"),
        (
            "fn f(){val x=\"a\" val n=finish(take x) val y=head(x)}",
            "moved",
        ),
        (
            "fn f(){val x=\"a\" val y=slice(x,0,1) val n=finish(take y)}",
            "ownership",
        ),
        (
            "fn f(){var x=\"a\" val y=slice(x,0,1) put(edit x,2) val n=head(y)}",
            "conflict",
        ),
        ("fn f(){var x=\"a\" put(edit x,head(x))}", "conflict"),
        ("fn f(){var x=\"a\" setByte(edit x,0,head(x))}", "conflict"),
        ("fn f(){var x=\"a\" put(edit x,finish(take x))}", "conflict"),
    ] {
        let r = check(&format!("{BUFFER} {body}"));
        assert_eq!(r.error.unwrap().code, code, "{body}");
    }
}

#[test]
fn earlier_arguments_remain_borrowed_through_nested_calls() {
    let src = |args: &str| {
        format!(
            "{BUFFER}
        fn pair(a:read Bytes,b:edit Bytes){{}}
        fn both(a:read Bytes,b:read Bytes){{}}
        fn hold(a:read Bytes,n:U64){{}}
        fn outer(){{var x=\"abc\" val y=slice(x,0,1) {args}}}"
        )
    };
    for args in [
        "pair(x,edit x)",
        "pair(y,edit x)",
        "hold(x,finish(take x))",
        "hold(y,finish(take x))",
    ] {
        let r = check(&src(args));
        let d = r.error.unwrap();
        assert_eq!(d.code, "conflict", "{args}");
        assert!(d.related.is_some());
    }
    let r = check(&src("both(read x,y) hold(x,head(y)) put(edit x,1)"));
    assert!(r.hir.is_some(), "{r:?}");
}

#[test]
fn call_abi_and_storage() {
    let files = [BUFFER, WORKER, READER].map(|s| Snapshot::new("f".into(), s.into()));
    let m = check_files(&files).hir.unwrap();
    assert_eq!(
        mir::lower(&m, "buffer.head").unwrap_err(),
        "entry_parameters"
    );
    let ir = native::llvm(&mir::lower(&m, "reader.start").unwrap());
    assert!(ir.contains("ptr %arg0, i64 %size0, ptr %arg1, i64 %size1, i64 %arg2"));
    assert!(ir.contains("alloca [1 x i8]"));
    for pattern in [
        "@malloc",
        "@memcpy",
        "@memmove",
        "private global",
        "@write(",
    ] {
        assert!(!ir.contains(pattern), "{pattern}");
    }
    let oversized = WORKER.replace("\"A\"", &format!("\"{}\"", "A".repeat(4097)));
    let files = [BUFFER, &oversized, READER].map(|s| Snapshot::new("f".into(), s.into()));
    assert_eq!(
        mir::lower(&check_files(&files).hir.unwrap(), "reader.start").unwrap_err(),
        "helper_storage"
    );
}

#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
mod execution {
    use super::*;
    fn run(src: &str, code: i32, events: &str) {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("demo.tenon");
        let out = dir.path().join("run");
        std::fs::write(&file, src).unwrap();
        let r = check(src);
        assert!(r.hir.is_some(), "{r:?}");
        let p = mir::lower_with_trace(&r.hir.unwrap(), "buffer.start", true).unwrap();
        native::build(&p, &file, &out).unwrap();
        let o = std::process::Command::new(&out).output().unwrap();
        assert_eq!(o.status.code(), Some(code), "{src}");
        assert_eq!(String::from_utf8(o.stderr).unwrap(), events, "{src}");
    }
    #[test]
    fn merged_and_repeated() {
        let merged = format!(
            "{BUFFER}\n{}\n{}",
            &WORKER[WORKER.find("pub fn").unwrap()..],
            &READER[READER.find("pub fn").unwrap()..]
        )
        .replace("buffer.", "")
        .replace("worker.", "");
        let trace = "drop scratch\ndrop scratch\nmove output\ndrop payload\ndrop input\n";
        run(&merged, 195, trace);
        run(&merged.replace("output, false", "output, true"), 196, trace);
    }
    #[test]
    fn commit_transfer_only_when_entering_callee() {
        let src=format!("{BUFFER}
            pub enum Issue{{Bad}}
            fn next()->Result<U64,Issue>{{return err(Issue.Bad)}}
            fn sum(x:take Bytes,n:U64)->U64{{return head(x)+n}}
            pub fn start()->Result<U64,Issue>{{ val data=\"A\" return ok(sum(take data,next()?)) }}");
        run(&src, 74, "drop data\ntenon: err buffer.Issue.Bad\n");
        run(
            &src.replace("err(Issue.Bad)", "ok(2)"),
            67,
            "move data\ndrop x\n",
        );
    }
    #[test]
    fn lazy_take_and_byte_bounds() {
        let src = format!(
            "{BUFFER} fn query()->U64?{{return some(4)}} pub fn start()->U64{{val x=\"A\" return query() ?: finish(take x)}}"
        );
        run(&src, 4, "drop x\n");
        run(
            &src.replace("some(4)", "none"),
            65,
            "move x\ndrop payload\n",
        );
        run(
            &format!(
                "{BUFFER} pub fn start()->U64{{val x=\"abc\" val y=slice(x,1,2) return head(read y)}}"
            ),
            98,
            "drop x\n",
        );
        run(
            &format!(
                "{BUFFER} pub fn start()->U64{{val x=\"abc\" val y=slice(x,2,2) return head(y)}}"
            ),
            72,
            "tenon: byte out of range\n",
        );
        run(
            &format!("{BUFFER} pub fn start()->U64{{var x=\"abc\" put(edit x,256) return 0}}"),
            73,
            "tenon: byte value out of range\n",
        );
    }
    #[test]
    fn transfer_and_rebind_as_mutable() {
        run(
            &format!(
                "{BUFFER} fn patch(x:take Bytes)->U64{{var y=moveBytes(take x) put(edit y,9) return head(y)}} pub fn start()->U64{{val x=\"A\" return patch(take x)}}"
            ),
            9,
            "move x\nmove x\ndrop y\n",
        );
    }
}
