use crate::{Snapshot, mir, native};
use std::{
    cell::RefCell,
    collections::{BTreeSet, HashMap},
    fs,
    path::Path,
    process::Command,
};

type Links = BTreeSet<(usize, usize)>;
type Trace = HashMap<String, Links>;
thread_local! {
    static ACTIVE: RefCell<Option<Trace>>=const {RefCell::new(None)};
}

// The seed may look up one use multiple times during ownership checks.
pub(super) fn record(file: &str, at: usize, origin: usize) {
    ACTIVE.with_borrow_mut(|state| {
        if let Some(trace) = state {
            trace
                .entry(file.to_owned())
                .or_default()
                .insert((at, origin));
        }
    })
}
fn run(exe: &Path, input: &Path, text: &str, status: u8) -> Vec<(u8, usize, usize)> {
    fs::write(input, text).unwrap();
    let out = Command::new(exe).arg(input).output().unwrap();
    assert_eq!(
        out.status.code(),
        Some(status.into()),
        "{} {:?}",
        text.chars().take(80).collect::<String>(),
        out.stderr
    );
    assert!(out.stderr.is_empty());
    assert_eq!(out.stdout.len() % 9, 0);
    let word = |b: &[u8]| u32::from_le_bytes(b.try_into().unwrap()) as usize;
    out.stdout
        .as_chunks::<9>()
        .0
        .iter()
        .map(|b| (b[0], word(&b[1..5]), word(&b[5..9])))
        .collect()
}
fn compare(rows: Vec<(u8, usize, usize)>, expected: &Links, file: &str) {
    let mut actual = Links::new();
    for (code, at, origin) in rows {
        assert_eq!(code, 0);
        assert!(actual.insert((at, origin)));
    }
    let diff = expected
        .symmetric_difference(&actual)
        .take(5)
        .collect::<Vec<_>>();
    assert!(diff.is_empty(), "{file} differences {diff:?}")
}
#[test]
fn bindings_match_seed() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let paths = [
        "lexer",
        "header/header",
        "names/names",
        "tree/tree",
        "expr/expr",
        "exports/exports",
        "blocks/blocks",
        "bindings/bindings",
    ]
    .map(|n| root.join(format!("bootstrap/{n}.ten")));
    let units = paths
        .each_ref()
        .map(|p| Snapshot::new(p.display().to_string(), fs::read_to_string(p).unwrap()));
    ACTIVE.set(Some(Trace::new()));
    let r = crate::check_files(&units);
    let trace = ACTIVE.take().unwrap();
    assert!(r.error.is_none(), "{:?}", r.error);
    let prog = mir::lower(r.hir.as_ref().unwrap(), "bindings.start").unwrap();
    let dir = tempfile::tempdir().unwrap();
    let exe = dir.path().join("bindings");
    let input = dir.path().join("input");
    for profile in [native::Profile::Debug, native::Profile::Release] {
        native::build_files_with_profile(&prog, &paths, &exe, profile).unwrap();
        for s in &units {
            compare(run(&exe, &input, s.text(), 0), &trace[s.file()], s.file());
        }
        eprintln!(
            "8 files {} use-declaration pairs",
            trace.values().map(Links::len).sum::<usize>()
        );
        for body in [
            "fn f(x: U64) -> U64 {val x=x return x}",
            "fn f(x: U64,x: U64) -> U64 {return x}",
            "fn f() -> U64 {val x=x return x}",
            "fn f() -> U64 {val x=y val y=1 return x}",
            "fn f() -> U64 {val x=2 var x=y return x}",
            "fn f(x: Bool) {if x {val x=1}}",
            "fn f(x: Bool) {if x {val n=1} else {val n=2}}",
            "fn f(x: Bool) {if x {val n=1} else {val m=n}}",
            "fn f(x: Bool) -> U64 {if x {val n=1} return n}",
            "fn f(x: Bool) {while x {val n=1} val m=n}",
            "fn f(x: Bool) {while x {val n=1} val n=2 val m=n}",
            "fn f() {var n=0 while n<3 {n=n+1} val m=n}",
            "fn f() {val n=1} fn g(){val m=n}",
            "fn f(){val x=1 // 🌲\n val xx=x val y=xx+x}",
            "fn f(){val x=byte(data,i)}",
            "fn f(){setByte(edit data,i,v)}",
            "fn f(){missing=2}",
            "fn f(){release(take missing)}",
        ] {
            let s = Snapshot::new("case".into(), format!("module m {body}"));
            ACTIVE.set(Some(Trace::new()));
            let r = s.check();
            let mut trace = ACTIVE.take().unwrap();
            if let Some(e) = r.error {
                let status = match e.code {
                    "unknown" => 4,
                    "duplicate" => 5,
                    _ => panic!("{body} {e:?}"),
                };
                let rows = run(&exe, &input, s.text(), status);
                assert_eq!(
                    rows.last(),
                    Some(&(status, e.span.start, e.related.map_or(0, |s| s.start))),
                    "{body}"
                );
            } else {
                compare(
                    run(&exe, &input, s.text(), 0),
                    &trace.remove("case").unwrap_or_default(),
                    body,
                );
            }
        }
    }
}
