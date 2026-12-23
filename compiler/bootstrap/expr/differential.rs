use super::{Atom, Expression, Parser, Span, lex};
use crate::{Snapshot, mir, native};
use std::{fs, path::Path, process::Command};

pub(super) fn node(out: &mut Vec<u8>, kind: u8, arity: u8, span: &Span) {
    out.extend([kind, arity]);
    for n in [span.start, span.end] {
        out.extend((n as u32).to_le_bytes());
    }
}
pub(super) fn atom(out: &mut Vec<u8>, a: &Atom) {
    match a {
        Atom::Move(s) => node(out, 9, 0, s),
        Atom::Scalar(s) | Atom::Literal(s) => node(out, 1, 0, s),
        Atom::Call(owner, name, args) => {
            for arg in args {
                expr(out, &arg.expr);
                if let Some(mode) = &arg.mode {
                    node(out, 7, 1, mode);
                }
            }
            node(
                out,
                2,
                args.len().try_into().unwrap(),
                &(owner.as_ref().unwrap_or(name).start..name.end),
            );
        }
        Atom::Byte(base, None, index) => {
            expr(out, index);
            node(out, 3, 1, base)
        }
        Atom::Slice(base, None, lo, hi) => {
            expr(out, lo);
            expr(out, hi);
            node(out, 4, 2, base)
        }
        _ => panic!("outside expression corpus"),
    }
}
pub(super) fn expr(out: &mut Vec<u8>, e: &Expression) {
    assert!(e.fallback.is_none());
    atom(out, &e.first);
    for (op, rhs) in &e.rest {
        atom(out, rhs);
        node(out, 5, 2, op)
    }
    if let Some((op, rhs)) = &e.comparison {
        expr(out, rhs);
        node(out, 6, 2, op)
    }
}

#[test]
fn postfix_matches_seed() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let paths = [
        "lexer",
        "header/header",
        "names/names",
        "tree/tree",
        "expr/expr",
        "exports/exports",
    ]
    .map(|name| root.join(format!("bootstrap/{name}.ten")));
    let units = paths
        .each_ref()
        .map(|p| Snapshot::new(p.display().to_string(), fs::read_to_string(p).unwrap()));
    let r = crate::check_files(&units);
    assert!(r.error.is_none(), "{:?}", r.error);
    let prog = mir::lower(r.hir.as_ref().unwrap(), "expr.start").unwrap();
    let dir = tempfile::tempdir().unwrap();
    let exe = dir.path().join("expr");
    let input = dir.path().join("input");
    for profile in [native::Profile::Debug, native::Profile::Release] {
        native::build_files_with_profile(&prog, &paths, &exe, profile).unwrap();
        let mut good = 0;
        let mut bad = 0;
        let mut nodes = 0;
        let mut compare = |file: &Path, s: &Snapshot, tokens: Vec<Span>| {
            let at = tokens[0].start;
            let mut parser = Parser {
                s,
                nesting: 0,
                tokens: tokens.into_iter(),
            };
            let mut expected = vec![];
            match parser.expr() {
                Ok(e) => {
                    expected.push(0);
                    expected.extend((parser.span().start as u32).to_le_bytes());
                    expr(&mut expected, &e);
                    good += 1;
                    nodes += (expected.len() - 5) / 10;
                }
                Err(e) => {
                    expected.push(if e.code == "profile" { 2 } else { 1 });
                    expected.extend((e.span.start as u32).to_le_bytes());
                    bad += 1;
                }
            }
            let out = Command::new(&exe)
                .arg(file)
                .arg(at.to_string())
                .output()
                .unwrap();
            let text = s.text()[at..].chars().take(72).collect::<String>();
            assert_eq!(
                out.status.code(),
                Some(expected[0].into()),
                "{text} {out:?}"
            );
            assert_eq!(out.stdout, expected, "{text}");
            assert!(out.stderr.is_empty());
        };
        for (path, s) in paths.iter().zip(&units) {
            let t = lex(s.text());
            for (i, span) in t.iter().enumerate() {
                let offset = match &s.text()[span.clone()] {
                    "return" | "if" | "while" => 1,
                    "var" | "val" => 3,
                    _ => continue,
                };
                compare(path, s, t[i + offset..].to_vec());
            }
        }
        let mut samples = vec![
            "x+2-4 < y+1",
            "f(edit data,take other,read v)",
            "read(arg(0))",
            "byte(read a,byte(b,1)+2)",
            "slice(a,0,n-1)",
            "m //🌲\n . f(g(1),z==true)",
            "f()",
            "f(x==y,z!=2,edit a)",
            "\"f(), //\"",
            "moveBytes(take x)",
            "moveBytes(x)",
            "moveBytes(take x,y)",
            "x +",
            "foo(",
            "f(x,)",
            "f(,x)",
            "f(x y)",
            "slice(a,0)",
            "byte(a,1,2)",
            "byte(a,)",
            "byte(a 2)",
            "slice(,0,1)",
            "f(x+)",
            "abc.",
            "x <",
            "\"unterminated",
            "f(x",
        ]
        .into_iter()
        .map(String::from)
        .collect::<Vec<_>>();
        for depth in [15, 16, 17] {
            samples.push(format!("{}x{}", "f(".repeat(depth), ")".repeat(depth)));
        }
        samples.push(format!("f({})", vec!["x"; 255].join(",")));
        for text in samples {
            let text = format!("// 🌲\n{text}");
            fs::write(&input, &text).unwrap();
            let s = Snapshot::new("sample".into(), text);
            compare(&input, &s, lex(s.text()));
        }
        eprintln!("{good} expressions with {nodes} nodes, {bad} diagnostics");
        let too_many = format!("f({})", vec!["x"; 256].join(","));
        for (src, arg, code) in [
            (too_many.as_str(), "0", 2),
            ("a.b", "0", 2),
            ("abc", "1", 3),
            ("abc", "-1", 3),
            ("abc", "4", 3),
            ("x?", "0", 2),
        ] {
            fs::write(&input, src).unwrap();
            let out = Command::new(&exe).arg(&input).arg(arg).output().unwrap();
            assert_eq!(out.status.code(), Some(code));
            assert_eq!(out.stdout.len(), if code == 2 { 5 } else { 0 });
        }
    }
}
