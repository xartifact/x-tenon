use tenon::{Snapshot, check_files};
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
use tenon::{mir, native};
const STREAM: &str = include_str!("../patterns/stream.ten");
const READER: &str = include_str!("../patterns/reader.ten");
const SCALE: &str = include_str!("../patterns/scale.ten");
const PACKET: &str = "module app
pub enum Packet { Count(n: U64), End }
pub fn run(packet: Packet) -> U64 {
    val size = match packet { Count(k) => k End => 0 }
    return size
}";
fn check(src: &str) -> tenon::Report {
    Snapshot::new("app".into(), src.into()).check()
}
fn inspect(stream: &str, reader: &str) -> tenon::Report {
    let files = [("stream", stream), ("reader", reader), ("scale", SCALE)]
        .map(|(file, src)| Snapshot::new(file.into(), src.into()));
    check_files(&files)
}

#[test]
fn exhaustive_patterns_and_scopes() {
    for (from, to, code) in [
        ("End => 0", "", "exhaustive"),
        ("End => 0", "End => 0 End => 1", "duplicate"),
        ("End => 0", "Other => 1", "pattern"),
        ("Count(k)", "Count", "payload"),
        ("End => 0", "End(n) => n", "payload"),
        ("End => 0", "End => true", "type"),
        ("End => 0", "End => k", "unknown"),
        ("return size", "return k", "unknown"),
        ("End => 0", "_ => 1", "grammar"),
    ] {
        let src = PACKET.replace(from, to);
        let r = check(&src);
        assert_eq!(r.error.unwrap().code, code, "{src}");
    }
    assert!(check(PACKET).hir.is_some());
    for (from, to, code) in [
        ("err(e)", "err", "payload"),
        ("ok(item)", "some(item)", "pattern"),
        ("err(e) => { return 91 }", "", "exhaustive"),
    ] {
        assert_eq!(
            inspect(STREAM, &READER.replace(from, to))
                .error
                .unwrap()
                .code,
            code
        );
    }
}

#[test]
fn enum_growth_and_origin_expansion_locate_different_uses() {
    let reader = READER.replace(
        "return 91",
        "match e { Malformed => { return 91 } Offline => { return 92 } }",
    );
    assert!(inspect(STREAM, &reader).hir.is_some());
    let evolved = STREAM.replace("Offline", "Offline, Timeout");
    let r = inspect(&evolved, &reader);
    assert_eq!(r.file.as_deref(), Some("reader"));
    let e = r.error.unwrap();
    assert_eq!(e.code, "exhaustive");
    assert_eq!(&reader[e.span], "match");
    assert!(e.message.contains("Timeout"));
    assert!(inspect(&evolved, READER).hir.is_some());
    let r = inspect(&STREAM.replace("body: y", "body: x | y"), &reader);
    assert_eq!(r.file.as_deref(), Some("reader"));
    let e = r.error.unwrap();
    assert_eq!(e.code, "conflict");
    assert_eq!(&reader[e.span], "prefix");
    assert_eq!(&reader[e.related.unwrap()], "body");
}

#[test]
fn presence_requires_stable_binding_and_live_storage() {
    for (from, to, code) in [
        ("if item == none { return 37 }", "", "optional"),
        ("return 37", "val n=37", "optional"),
        ("item == none", "item != none", "optional"),
        ("release(take prefix)", "release(take data)", "conflict"),
    ] {
        let reader = READER.replace(from, to);
        assert_eq!(
            inspect(STREAM, &reader).error.unwrap().code,
            code,
            "{reader}"
        );
    }
    let t = "module m pub view struct P{v:Bytes}
    fn get(x:read Bytes)->Option<P>{return some(P(x))}
    pub fn start()->U64{val x=\"A\" val p=get(x) if p!=none{return byte(p.v,0)} return 0}";
    assert!(check(t).hir.is_some());
    assert_eq!(
        check(&t.replace("if p!=", "if get(x)!="))
            .error
            .unwrap()
            .code,
        "optional"
    );
    assert_eq!(
        check(&t.replace("return byte", "release(take x) return byte"))
            .error
            .unwrap()
            .code,
        "conflict"
    );
}

#[test]
fn lazy_fallback_protects_both_origins() {
    let src="module m pub view struct P{v:Bytes}
    fn get(x:read Bytes)->P?{return some(P(x))}
    pub fn start()->U64{val x=\"A\" val y=\"B\" val p=get(x) val v=p?.v ?: y ACTION return byte(v,0)}";
    for action in ["release(take x)", "release(take y)"] {
        assert_eq!(
            check(&src.replace("ACTION", action)).error.unwrap().code,
            "conflict"
        );
    }
    let wrapped = STREAM
        .replace(
            "return ok(some(Frame(slice(x, 0, 2), slice(y, 1, 4))))",
            "return ok(some(make(x,y)))",
        )
        .replace(
            "pub enum",
            "fn make(a:read Bytes,b:read Bytes)->Frame{return Frame(b,a)} pub enum",
        );
    assert_eq!(check(&wrapped).error.unwrap().code, "source");
}

#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
mod execution {
    use super::*;
    fn run(src: &str, entry: &str, code: i32, trace: &str) {
        let r = check(src);
        assert!(r.hir.is_some(), "{r:?} {src}");
        let p = mir::lower_with_trace(&r.hir.unwrap(), entry, true).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let input = dir.path().join("test.ten");
        std::fs::write(&input, src).unwrap();
        let output = dir.path().join("demo");
        native::build(&p, &input, &output).unwrap();
        let o = std::process::Command::new(output).output().unwrap();
        assert_eq!(o.status.code(), Some(code), "{o:?} {src}");
        assert_eq!(String::from_utf8(o.stderr).unwrap(), trace, "{src}");
    }
    #[test]
    fn repeat_read_or_recompute_after_edit() {
        for (tail, exit) in [
            ("return first+byte(p.v,0)", 130),
            (
                "setByte(edit x,0,66) val q=get(x) if q==none{return 1} return first+byte(q.v,0)",
                131,
            ),
            ("release(take x) return first", 65),
        ] {
            run(
                &observe(tail),
                "m.start",
                exit,
                if exit == 65 { "take x\n" } else { "drop x\n" },
            );
        }
    }
    #[test]
    fn scalar_payloads_and_lazy_match_expression() {
        for (variant, exit) in [("Packet.Count(87)", 87), ("Packet.End", 0)] {
            run(
                &format!("{PACKET} pub fn start()->U64{{return run({variant})}}"),
                "app.start",
                exit,
                "",
            );
        }
        run(
            &format!(
                "{} pub fn start()->U64{{return run(Packet.Count(21))}}",
                PACKET.replace("End => 0", "End => 0-1")
            ),
            "app.start",
            21,
            "",
        );
        run(
            "module m fn get()->U64?{return some(33)} pub fn start()->U64{val n=match get(){none=>0 some(x)=>x}return n}",
            "m.start",
            33,
            "",
        );
    }
    #[test]
    fn spec_b_propagates_and_selects_without_copying() {
        let spec = include_str!("../../SPEC.md");
        let example = spec.split("### 示例 B").nth(1).unwrap();
        let files: Vec<_> = example
            .split("```tenon\n")
            .skip(1)
            .take(2)
            .map(|s| s.split("```").next().unwrap())
            .collect();
        let src = format!(
            "{} {} pub fn start()->Result<U64,Issue>{{return run(false,false)}}",
            files[0],
            files[1]
                .replace("module app", "")
                .replace("import packet", "")
                .replace("packet.", "")
        );
        run(&src, "packet.start", 98, "take x\ndrop backup\ndrop y\n");
        run(
            &src.replace("false,false", "true,false"),
            "packet.start",
            90,
            "take x\ndrop backup\ndrop y\n",
        );
        run(
            &src.replace("false,false", "false,true"),
            "packet.start",
            74,
            "drop backup\ndrop y\ndrop x\ntenon: err packet.Issue.Bad\n",
        );
        run(
            &src.replace("?: backup", "?: slice(backup,0,99)"),
            "packet.start",
            98,
            "take x\ndrop backup\ndrop y\n",
        );
    }
    #[test]
    fn nested_match_conditional_cleanup() {
        let src="module test pub enum E{Bad} fn get()->Result<U64?,E>{return ok(some(2))}
    pub fn start()->U64{val x=\"abc\" match get(){ok(v)=>{match v{some(n)=>{release(take x)} none=>{}}}err(e)=>{return 7}}return 9}";
        run(src, "test.start", 9, "take x\n");
        run(&src.replace("some(2)", "none"), "test.start", 9, "drop x\n");
        run(
            &src.replace("ok(some(2))", "err(E.Bad)"),
            "test.start",
            7,
            "drop x\n",
        );
    }
    #[test]
    fn record_success_and_failure_rewrap() {
        let src="module m pub view struct P{v:Bytes} pub enum E{Bad}
    fn get(x:read Bytes)->Result<P,E>{return ok(P(x))}
    fn wrap(x:read Bytes)->Result<P?,E>{val p=get(x)? return ok(some(p))}
    pub fn start()->U64{val x=\"R\" match wrap(x){ok(p)=>{match p{none=>{return 0} some(q)=>{return byte(q.v,0)}}}err(e)=>{return 7}}}";
        run(src, "m.start", 82, "drop x\n");
        run(
            &src.replace("ok(P(x))", "err(E.Bad)"),
            "m.start",
            7,
            "drop x\n",
        );
    }
}

#[test]
fn matching_tag_preserves_partial_invalidation_and_prior_writes() {
    let src = "module m pub view struct P{a:Bytes,b:Bytes}
 fn make(x:read Bytes,y:read Bytes)->P?{return some(P(x,y))}
 pub fn start()->U64{val x=\"A\" var y=\"B\" val p=make(x,y) release(take x)
 match p{none=>{return 0} some(z)=>{return byte(z.b,0)}}}";
    assert!(check(src).hir.is_some());
    for changed in [
        src.replace("z.b", "z.a"),
        src.replace("match p", "setByte(edit y,0,1) match p"),
    ] {
        assert_eq!(check(&changed).error.unwrap().code, "conflict");
    }
}

fn observe(tail: &str) -> String {
    format!(
        r#"module m
pub view struct P {{ v:Bytes }}
fn get(x:read Bytes)->P? {{return some(P(x))}}
pub fn start()->U64 {{
 var x="A"
 val p=get(x)
 if p==none {{return 0}}
 val first=byte(p.v,0)
 {tail}
}}"#
    )
}

#[test]
fn presence_is_local_to_one_evaluation_and_does_not_refresh_storage() {
    for action in ["setByte(edit x,0,66)", "release(take x)"] {
        for later in [
            "return byte(p.v,0)",
            "val {v}=p return byte(v,0)",
            "match p {none=>{return 0} some(q)=>{return byte(q.v,0)}}",
        ] {
            let src = observe(&format!("{action}\n {later}"));
            let report = check(&src);
            assert!(report.hir.is_none());
            let err = report.error.unwrap();
            assert_eq!((err.code, err.line), ("conflict", 9), "{src}");
            assert_eq!(&src[err.span], "x");
            assert!(err.related.unwrap().start >= src.find(later).unwrap());
        }
        let src = observe(&format!("{action} return first"));
        assert!(check(&src).hir.is_some());
    }
    for change in ["", "setByte(edit x,0,66)"] {
        let src = observe(&format!("{change} val q=get(x) return byte(q.v,0)"));
        let err = check(&src).error.unwrap();
        assert_eq!(err.code, "optional");
        assert_eq!(err.span.start, src.rfind("q.v").unwrap() + 2);
    }
    let err = check(&observe("release(take x) val q=get(x) return first"))
        .error
        .unwrap();
    assert_eq!(err.code, "moved");
}
