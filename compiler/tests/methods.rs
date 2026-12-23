use tenon::{Snapshot, check_files, mir, native};
const MODEL: &str = include_str!("../methods/model.ten");
const CLIENT: &str = include_str!("../methods/client.ten");
const INC: &str = include_str!("../methods/inc.ten");
const PEEK: &str = include_str!("../methods/peek.ten");
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
const SCALE: &str = include_str!("../methods/scale.ten");

fn check(files: &[&str]) -> tenon::Report {
    let inputs: Vec<_> = files
        .iter()
        .enumerate()
        .map(|(i, src)| Snapshot::new(format!("file{i}"), src.to_string()))
        .collect();
    check_files(&inputs)
}
fn reject(files: &[&str], code: &str) -> tenon::Diagnostic {
    let r = check(files);
    assert!(r.hir.is_none(), "{files:?}");
    let d = r.error.unwrap();
    assert_eq!(d.code, code, "{files:?}");
    d
}
#[test]
fn method_selection_precedes_mode_and_arity() {
    let ambiguous = CLIENT.replace("inc.advance(edit s, 5)", "edit s.advance(5)");
    for text in [
        ambiguous.clone(),
        ambiguous.replace("edit s.", "s."),
        ambiguous.replace("edit s.advance(5)", "take s.advance()"),
    ] {
        let d = reject(&[&text, MODEL, INC, PEEK], "ambiguous_method");
        assert_eq!(&text[d.span], "advance");
        assert!(d.message.contains("inc.advance") && d.message.contains("peek.advance"));
    }
    let single = ambiguous.replace("use peek.advance", "");
    assert!(check(&[&single, MODEL, INC, PEEK]).hir.is_some());
    reject(
        &[&single.replace("edit s.", "s."), MODEL, INC, PEEK],
        "receiver_mode",
    );
    reject(
        &[&single.replace("use inc.advance", ""), MODEL, INC, PEEK],
        "unknown_method",
    );
    reject(
        &[CLIENT, MODEL, &INC.replace("pub fn", "fn"), PEEK],
        "extension_import",
    );
    reject(
        &[CLIENT, MODEL, &INC.replace("self", "other"), PEEK],
        "extension_import",
    );
    reject(
        &[&single.replace("var s", "val s"), MODEL, INC, PEEK],
        "immutable",
    );
    reject(
        &[
            &single.replace("use inc.advance", "use inc.advance use inc.advance"),
            MODEL,
            INC,
            PEEK,
        ],
        "extension_import",
    );
}
#[test]
fn generic_body_only_observes_its_bound() {
    reject(
        &[&MODEL.replace("item.rank()", "item.points")],
        "constraint",
    );
    reject(
        &[&MODEL.replace("item.rank()", "item.secret()")],
        "unknown_method",
    );
    reject(
        &[&MODEL.replace("item.rank()", "edit item.rank()")],
        "receiver_mode",
    );
    reject(&[&MODEL.replace("item.rank()", "item.rank(1)")], "arity");
    reject(
        &[&MODEL.replace("rank = points", "rank = missing")],
        "field",
    );
    reject(
        &[&MODEL.replace("rank: U64", "rank: U64, weight: U64")],
        "missing_member",
    );
    reject(
        &[&format!("{MODEL} impl Ranked for Score{{rank=id}}")],
        "duplicate_impl",
    );
    reject(
        &[
            MODEL,
            "module rogue import model impl Ranked for Score{rank=id}",
        ],
        "impl_owner",
    );
    reject(
        &[
            &MODEL.replace("impl Ranked for Score { rank = points }", ""),
            CLIENT,
            INC,
            PEEK,
        ],
        "missing_impl",
    );
    let conflict = format!(
        "{MODEL} fn rank(self:read Score)->U64{{return 0}} fn f(x:read Score)->U64{{return x.rank()}}"
    );
    reject(&[&conflict], "ambiguous_method");
}
#[test]
fn loans_last_through_all_arguments() {
    let src = |body: &str| {
        format!(
            "module m pub struct S{{n:U64}}
    fn add(self:edit S,x:U64){{self.n=self.n+x}}
    fn consume(self:take S)->U64{{return self.n}}
    fn readBoth(a:read S,b:read S)->U64{{return a.n+b.n}}
    fn start()->U64{{var s=S(5) {body}}}"
        )
    };
    for (body, code) in [
        ("edit s.add(s.n) return 1", "conflict"),
        ("edit s.add(take s.consume()) return 1", "conflict"),
        ("val n=take s.consume() return s.n", "moved"),
        (
            "if true{val n=take s.consume()}return readBoth(s,s)",
            "moved",
        ),
        ("return s.consume()", "receiver_mode"),
    ] {
        reject(&[&src(body)], code);
    }
    reject(
        &[&format!(
            "{} fn steal(x:read S)->U64{{return take x.consume()}}",
            src("return 0")
        )],
        "ownership",
    );
    reject(
        &[&format!("{} fn change(x:read S){{x.n=9}}", src("return 0"))],
        "immutable",
    );
    assert!(check(&[&src("return readBoth(s,s)")]).hir.is_some());
}
#[test]
fn direct_calls_and_static_mapping() {
    let m = check(&[MODEL, CLIENT, INC, PEEK]).hir.unwrap();
    assert_eq!(m.implementations[0].fields, [1]);
    let p = mir::lower(&m, "client.start").unwrap();
    assert_eq!(p.helpers().len(), 2);
    let ir = native::llvm(&p);
    assert_eq!(ir.matches("call {i64,i64} @fn").count(), 2);
    assert!(!ir.contains("call {i64,i64} %"));
    assert!(!ir.contains("@malloc"));
}
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
mod execution {
    use super::*;
    fn run(src: &[&str], entry: &str, expected: i32) {
        let r = check(src);
        assert!(r.hir.is_some(), "{r:?} {src:?}");
        let p = mir::lower(&r.hir.unwrap(), entry).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let out = dir.path().join("run");
        native::build(&p, "methods/scale.ten".as_ref(), &out).unwrap();
        let o = std::process::Command::new(out).output().unwrap();
        assert_eq!(o.status.code(), Some(expected), "{o:?}");
        assert!(o.stderr.is_empty());
    }
    #[test]
    fn spec_a_and_scale() {
        let a = include_str!("../../SPEC.md")
            .split("### 示例 A")
            .nth(1)
            .unwrap()
            .split("```tenon\n")
            .nth(1)
            .unwrap()
            .split("```")
            .next()
            .unwrap()
            .replace("fn main", "pub fn main");
        run(&[&a], "meter.main", 15);
        reject(&[&a.replace("var c", "val c")], "immutable");
        run(
            &[&format!("{SCALE} pub fn start()->U64{{return encode(97)}}")],
            "scale.start",
            102,
        );
    }
    #[test]
    fn chains_and_return_storage() {
        let head = "module m pub struct Row { n: U64 } fn next(self: read Row) -> Row {return Row(self.n + 1)} fn get(self: read Row) -> U64 {return self.n} ";
        let src = format!(
            "{head} pub trait Valued {{ value: U64 }} impl Valued for Row {{ value = n }} fn query<T: Valued>(x: read T) -> U64 {{return x.value()}} pub fn main() -> U64 {{return Row(3).next().value() + query(Row(6).next())}}"
        );
        run(&[&src], "m.main", 11);
        let joined = format!(
            "{head} fn change(w:edit Row)->U64{{w.n=42 return w.n}} fn plus(self:read Row,x:U64)->U64{{return self.n+x}} pub fn main()->U64{{var w=Row(1) return w.next().plus(change(edit w))}}"
        );
        run(&[&joined], "m.main", 44);
        reject(&[&joined.replace("w.next().plus", "w.plus")], "conflict");
        run(
            &[&format!(
                "{head} fn end(self:take Row)->U64{{return self.n}} pub fn main()->U64{{val r=Row(5) return take r.end()}}"
            )],
            "m.main",
            5,
        );
    }
    #[test]
    fn one_generic_two_distinct_layouts() {
        let src="module app import model pub struct Other{value:U64} impl Ranked for Other{rank=value}
    pub fn start()->U64{val a=Score(2,17) val b=Other(23) return model.readRank(a)+model.readRank(b)+b.rank()}";
        run(&[MODEL, src], "app.start", 63);
        let src = "module m pub trait Both{left:U64,right:U64} pub struct Pair{a:U64,b:U64}
    impl Both for Pair{right=a,left=b} fn diff<T:Both>(v:read T)->U64{return v.left()-v.right()}
    pub fn start()->U64{return diff(Pair(2,9))}";
        run(&[src], "m.start", 7);
    }
}

#[test]
fn extension_details_are_file_scoped_and_deterministic() {
    let dep = "module lib // 🌲\npub fn step(self: read Bytes) {} fn hidden(self: read Bytes) {} pub fn plain(self: U64) {}";
    let first = "module client import lib use lib.step";
    for (client, reason, kind, token) in [
        (
            "module client use lib.hidden",
            "not_imported",
            "function",
            "hidden",
        ),
        (
            "module client import lib use lib.step // 🌲\nuse lib.step",
            "duplicate",
            "first_use",
            "step",
        ),
        (
            "module client import lib use lib.hidden",
            "private",
            "function",
            "hidden",
        ),
        (
            "module client import lib use lib.plain",
            "not_method",
            "function",
            "plain",
        ),
        (
            "module client import lib use lib.absent",
            "missing",
            "module",
            "lib",
        ),
    ] {
        let mut units = [
            Snapshot::new("client.ten".into(), client.into()),
            Snapshot::new("lib.ten".into(), dep.into()),
        ];
        let err = check_files(&units).error.unwrap();
        units.reverse();
        assert_eq!(
            serde_json::to_value(&err).unwrap(),
            serde_json::to_value(check_files(&units).error.unwrap()).unwrap()
        );
        assert_eq!(err.code, "extension_import");
        assert_eq!(err.message, "expected a unique imported public method");
        let issue = err.extension.unwrap();
        assert_eq!(issue.reason, reason);
        assert_eq!(issue.target, format!("lib.{}", &client[err.span.clone()]));
        assert!(!issue.constraint.is_empty());
        let site = issue.evidence.unwrap();
        assert_eq!(site.kind, kind);
        if kind == "first_use" {
            assert_eq!(site.file, "client.ten");
            assert_eq!(site.span.end, first.len());
            assert!(site.span.end < err.span.start);
            assert_eq!(&client[site.span], token);
        } else {
            assert_eq!(site.file, "lib.ten");
            assert_eq!(&dep[site.span], token);
        }
    }
    let missing = reject(&["module client use ghost.step"], "extension_import")
        .extension
        .unwrap();
    assert_eq!(missing.reason, "not_imported");
    assert!(missing.evidence.is_none());
    let unrelated = reject(&["module client import ghost use ghost.step"], "import");
    assert!(unrelated.extension.is_none());
    assert!(
        serde_json::to_value(unrelated)
            .unwrap()
            .get("extension")
            .is_none()
    );
}
