use serde_json::Value;
use std::process::Command;

const FILES: [&str; 3] = [
    "integration/tenon/reader.ten",
    "integration/tenon/stream.ten",
    "integration/tenon/scale.ten",
];

fn invoke(cmd: &str, args: &[&str]) -> (i32, Value) {
    let output = Command::new(env!("CARGO_BIN_EXE_tenon"))
        .env_clear()
        .env("PATH", "")
        .arg(cmd)
        .args(args)
        .output()
        .unwrap();
    assert!(output.stderr.is_empty(), "{output:?}");
    (
        output.status.code().unwrap(),
        serde_json::from_slice(&output.stdout).unwrap(),
    )
}

fn bindings(r: &Value) -> &Vec<Value> {
    r["bindings"].as_array().unwrap()
}

fn find<'a>(r: &'a Value, module: &str, function: &str, name: &str) -> &'a Value {
    bindings(r)
        .iter()
        .find(|b| b["module"] == module && b["function"] == function && b["name"] == name)
        .unwrap_or_else(|| panic!("missing binding {module}.{function}.{name}"))
}

#[test]
fn lists_bindings_across_modules() {
    let (code, r) = invoke("query", &FILES);
    assert_eq!(code, 0);
    assert_eq!(r["status"], "ok");
    for name in ["data", "prefix", "r", "body", "raw"] {
        let b = find(&r, "reader", "inspect", name);
        assert_eq!(b["file"], FILES[0]);
        assert_eq!(b["mutable"], false, "{name}");
    }
    let s = find(&r, "scale", "encode", "s");
    assert_eq!(s["mutable"], true);
    assert_eq!(s["file"], FILES[2]);
    assert_eq!(s["type"], serde_json::json!({"Struct": 0}));
    assert!(bindings(&r).iter().all(|b| b["span"]["start"].is_u64()));
}

#[test]
fn order_and_snapshot_match_check() {
    let orders = [
        [0, 1, 2],
        [0, 2, 1],
        [1, 0, 2],
        [1, 2, 0],
        [2, 0, 1],
        [2, 1, 0],
    ];
    let mut baseline = None;
    for order in orders {
        let args = order.map(|i| FILES[i]);
        let (code, q) = invoke("query", &args);
        assert_eq!(code, 0);
        let (check_code, c) = invoke("check", &args);
        assert_eq!(check_code, 0);
        assert_eq!(q["snapshot"], c["snapshot"]);
        match &baseline {
            None => baseline = Some(q),
            Some(b) => assert_eq!(&q, b, "order {order:?}"),
        }
    }
}

#[test]
fn rejects_invalid_program() {
    for (srcs, code) in [
        (vec!["module a fn f()->U64{return missing}"], 1),
        (vec!["module a fn f()->U64{return "], 1),
        (vec!["module a fn f()->U64{var x=some(1) return 1}"], 2),
    ] {
        let dir = tempfile::tempdir().unwrap();
        let mut paths = Vec::new();
        for (i, src) in srcs.iter().enumerate() {
            let path = dir.path().join(format!("f{i}.ten"));
            std::fs::write(&path, src).unwrap();
            paths.push(path.to_string_lossy().into_owned());
        }
        let args: Vec<&str> = paths.iter().map(String::as_str).collect();
        let (c_code, c) = invoke("check", &args);
        let (q_code, q) = invoke("query", &args);
        assert_eq!(q_code, c_code, "{srcs:?}");
        assert_eq!(q_code, code, "{srcs:?}");
        assert_ne!(q["status"], "ok");
        assert_eq!(q["snapshot"], c["snapshot"]);
        assert_eq!(q["error"], c["error"]);
        assert!(q.get("bindings").is_none(), "{srcs:?}");
    }
}

#[test]
fn usage_and_input_errors() {
    let (code, r) = invoke("query", &["--format", "xml"]);
    assert_eq!(code, 3);
    assert_eq!(r["status"], "input_error");
    assert_eq!(r["error"]["code"], "usage");
    assert!(r["snapshot"].is_null());
    let (code, r) = invoke("query", &["integration/tenon/missing.ten"]);
    assert_eq!(code, 3);
    assert_eq!(r["error"]["code"], "io");
}
