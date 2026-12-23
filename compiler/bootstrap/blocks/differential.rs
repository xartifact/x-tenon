use super::{
    Atom, Span, Statement,
    expression_nodes::{atom, expr, node},
    lex, parse,
};
use crate::{Snapshot, mir, native};
use std::{fs, iter::Peekable, path::Path, process::Command};

// The seed AST drops braces and empty else branches. Recover just these
// delimiters from its token stream, keeping statement structure from the AST.
fn block(
    out: &mut Vec<u8>,
    body: &[Statement],
    tokens: &mut Peekable<impl Iterator<Item = Span>>,
    text: &str,
) {
    let open = tokens.next().unwrap();
    assert_eq!(&text[open.clone()], "{");
    node(out, 20, 0, &open);
    for stmt in body {
        use Statement::*;
        match stmt {
            Local(name, e, m) => {
                node(out, 10 + u8::from(*m), 0, name);
                expr(out, e)
            }
            Update(name, e) => {
                node(out, 12, 0, name);
                expr(out, e)
            }
            Return(at, e) => {
                node(out, 13, 0, at);
                expr(out, e)
            }
            If(at, e, yes, no) => {
                node(out, 14, 0, at);
                expr(out, e);
                block(out, yes, tokens, text);
                if tokens.peek().is_some_and(|s| &text[s.clone()] == "else") {
                    node(out, 16, 0, &tokens.next().unwrap());
                    block(out, no, tokens, text)
                } else {
                    assert!(no.is_empty())
                }
            }
            While(at, e, b) => {
                node(out, 15, 0, at);
                expr(out, e);
                block(out, b, tokens, text)
            }
            Invoke(a @ Atom::Call(owner, name, _)) => {
                node(out, 17, 0, owner.as_ref().unwrap_or(name));
                atom(out, a)
            }
            SetByte(name, index, value) => {
                node(out, 18, 0, name);
                expr(out, index);
                atom(out, value)
            }
            Release(name) => node(out, 19, 0, name),
            _ => panic!("outside block corpus"),
        }
    }
    let close = tokens.next().unwrap();
    assert_eq!(&text[close.clone()], "}");
    node(out, 21, 0, &close);
}
fn record(status: u8, next: usize, name: usize, nodes: &[u8]) -> Vec<u8> {
    let mut out = vec![status];
    for n in [next, 13 + nodes.len(), name] {
        out.extend((n as u32).to_le_bytes())
    }
    out.extend(nodes);
    out
}
fn seed(s: &Snapshot) -> Vec<Vec<u8>> {
    let text = s.text();
    let tokens = lex(text);
    parse(s)
        .unwrap()
        .functions
        .iter()
        .map(|f| {
            let first = tokens.partition_point(|t| t.start < f.name.end);
            let mut delimiters = tokens[first..]
                .iter()
                .filter(|s| matches!(&text[(*s).clone()], "{" | "}" | "else"))
                .cloned()
                .peekable();
            let mut nodes = vec![];
            block(&mut nodes, &f.body, &mut delimiters, text);
            let end = u32::from_le_bytes(nodes[nodes.len() - 4..].try_into().unwrap()) as usize;
            let next = tokens
                .get(tokens.partition_point(|t| t.start < end))
                .map_or(text.len(), |t| t.start);
            record(0, next, f.name.start, &nodes)
        })
        .collect()
}
fn bad(text: &str) -> Vec<u8> {
    let s = Snapshot::new("bad".into(), text.into());
    let e = parse(&s).err().expect("seed accepted malformed block");
    record(
        if e.code == "profile" { 2 } else { 1 },
        e.span.start,
        text.find("bad").unwrap(),
        &[],
    )
}
#[test]
fn blocks_match_seed() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let paths = [
        "lexer",
        "header/header",
        "names/names",
        "tree/tree",
        "expr/expr",
        "exports/exports",
        "blocks/blocks",
    ]
    .map(|name| root.join(format!("bootstrap/{name}.ten")));
    let units = paths
        .each_ref()
        .map(|p| Snapshot::new(p.display().to_string(), fs::read_to_string(p).unwrap()));
    let r = crate::check_files(&units);
    assert!(r.error.is_none(), "{:?}", r.error);
    let prog = mir::lower(r.hir.as_ref().unwrap(), "blocks.start").unwrap();
    let dir = tempfile::tempdir().unwrap();
    let exe = dir.path().join("blocks");
    let input = dir.path().join("input");
    for profile in [native::Profile::Debug, native::Profile::Release] {
        native::build_files_with_profile(&prog, &paths, &exe, profile).unwrap();
        let compare = |text: &str, status: u8, expected: Vec<u8>| {
            fs::write(&input, text).unwrap();
            let out = Command::new(&exe).arg(&input).output().unwrap();
            let label = text.chars().take(95).collect::<String>();
            assert_eq!(
                out.status.code(),
                Some(status.into()),
                "{label} stderr {:?}",
                out.stderr
            );
            let n = out
                .stdout
                .iter()
                .zip(&expected)
                .take_while(|(a, b)| a == b)
                .count();
            assert!(
                out.stdout == expected,
                "{label} byte {n}: {:?} expected {:?}",
                &out.stdout[n..out.stdout.len().min(n + 23)],
                &expected[n..expected.len().min(n + 23)]
            );
        };
        let (mut functions, mut nodes) = (0, 0);
        for s in &units {
            let records = seed(s);
            functions += records.len();
            nodes += records.iter().map(|r| (r.len() - 13) / 10).sum::<usize>();
            compare(s.text(), 0, records.concat());
        }
        eprintln!("7 modules {functions} functions {nodes} nodes");
        let nested = |n| {
            format!(
                "module m fn bad(){{ {} {} }}",
                "if true {".repeat(n),
                "}".repeat(n)
            )
        };
        for text in [
            "module m",
            "module m fn empty(){} fn f(){if a {if b {} else {}} else {} while x {} }",
            "module m fn f(){val x=\"}\" // { 🌲\n m.g(edit y) setByte(edit a,n+1,byte(src,i+1)) release(take x)}",
            &nested(31),
        ] {
            compare(
                text,
                0,
                seed(&Snapshot::new("sample".into(), text.into())).concat(),
            )
        }
        for text in [
            "val a = f(1+)",
            "return 1 val a = 2",
            "return 2 return 3",
            "setByte(edit a, n+1, b+1)",
            "setByte(a,1,2)",
            "release(x)",
            "if x return y",
            "while a {} else {}",
            "val = 1",
            "var a 1",
            "x = ",
            "if x {} else return 1",
        ]
        .map(|b| format!("module m fn bad(){{{b}}}"))
        .into_iter()
        .chain([nested(32), "module m fn bad(){if true {".into()])
        {
            let expected = bad(&text);
            compare(&text, expected[0], expected)
        }
        for (bytes, status) in [(vec![0xff], 8), (vec![b' '; 1_048_577], 3)] {
            fs::write(&input, bytes).unwrap();
            let out = Command::new(&exe).arg(&input).output().unwrap();
            assert_eq!(out.status.code(), Some(status));
            assert!(out.stdout.is_empty());
        }
        // Repair with same-width edits so all following byte positions stay fixed.
        let a = "module m fn bad(){val n=f(edit a+b,c+)}";
        let b = " fn good(){return g(1+2)} fn badTwo(){if true {val x=h(1+)}} fn next(){return 3}";
        let text = format!("{a}{b}");
        let fixed = text.replace("c+)", "c )").replace("1+)", "1 )");
        let mut records = seed(&Snapshot::new("fixed".into(), fixed));
        records[0] = bad(a);
        let broken = text.replace("c+)", "c )");
        let e = parse(&Snapshot::new("error".into(), broken)).err().unwrap();
        records[2] = record(1, e.span.start, text.find("badTwo").unwrap(), &[]);
        compare(&text, records[0][0], records.concat());
    }
}
