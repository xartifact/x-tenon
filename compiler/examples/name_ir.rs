// Only this experiment exports wrappers. The compiler's native ABI is unchanged.
use std::fmt::Write;
use tenon::{Snapshot, check_files, mir, native};

fn main() {
    let candidate = std::env::args().nth(1);
    let files = ["lexer.ten", "header/header.ten", "names/names.ten"].map(|path| {
        Snapshot::new(
            path.to_owned(),
            std::fs::read_to_string(if path == "names/names.ten" {
                candidate
                    .clone()
                    .unwrap_or_else(|| format!("bootstrap/{path}"))
            } else {
                format!("bootstrap/{path}")
            })
            .unwrap(),
        )
    });
    let report = check_files(&files);
    assert!(report.error.is_none(), "{:?}", report.error);
    let module = report.hir.unwrap();
    let program = mir::lower(&module, "names.start").unwrap();
    let mut ir =
        native::llvm(&program).replace("define i32 @main(", "define internal i32 @unused_main(");
    for (owner, name, views, scalar) in [
        ("lexer", "skip", 1, true),
        ("lexer", "tokenEnd", 1, true),
        ("names", "resolve", 4, true),
        ("names", "find", 3, false),
    ] {
        let i = module
            .functions
            .iter()
            .position(|f| f.module == owner && f.name == name)
            .unwrap();
        let mut args = String::new();
        for j in 0..views {
            write!(args, "ptr %p{j}, i64 %n{j}, ").unwrap();
        }
        if scalar {
            args.push_str("i64 %v");
        } else {
            args.truncate(args.len() - 2);
        }
        assert!(ir.contains(&format!("define internal {{ i64, i64 }} @fn{i}(")));
        writeln!(
            ir,
            "define i64 @bench_{name}({args}) {{
  %r = call {{i64,i64}} @fn{i}({args})
  %value = extractvalue {{i64,i64}} %r, 1
  ret i64 %value
}}"
        )
        .unwrap();
    }
    print!("{ir}");
}
