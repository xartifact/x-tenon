use serde_json::Value;
use tenon::Snapshot;
const DEMO: &str = include_str!("../views/demo.tenon");
fn check(src: &str) -> Value {
    serde_json::to_value(Snapshot::new("a".into(), src.into()).check()).unwrap()
}
fn src(body: &str) -> String {
    format!("module demo pub fn start()->U64{{val x=\"abc\" {body}}}")
}
#[test]
fn root_survives_projection_and_alias() {
    let r = check(DEMO);
    assert_eq!(r["status"], "ok", "{r}");
    let values = r["hir"]["functions"][0]["values"].as_array().unwrap();
    let roots: Vec<_> = values
        .iter()
        .filter_map(|v| v["op"]["root"].as_u64())
        .collect();
    assert_eq!(roots, [1, 1, 1, 1]);
    let text = src("val y=slice(x,0,3) val z=y release(take x) return byte(z,0)");
    let d = check(&text);
    assert_eq!(d["error"]["code"], "conflict");
    assert_eq!(d["error"]["span"]["start"], text.find("x)").unwrap());
    assert_eq!(d["error"]["related"]["start"], text.find("z,").unwrap());
}
#[test]
fn rejects_resource_misuse() {
    for (body, code) in [
        ("release(take x) return byte(x,0)", "moved"),
        ("release(take x) release(take x) return 0", "moved"),
        ("val y=slice(x,0,3) release(take y) return 0", "ownership"),
        (
            "val y=slice(x,0,3) release(take x) val z=slice(y,1,2) return 0",
            "conflict",
        ),
        ("val i=true return byte(x,i)", "type"),
        ("release(x) return 0", "grammar"),
        ("val y=x return 0", "profile"),
        ("val i=1 return byte(i,0)", "type"),
    ] {
        assert_eq!(check(&src(body))["error"]["code"], code, "{body}")
    }
    let text = src("val y=slice(x,0,1) return y").replace("->U64", "->view Bytes");
    assert_eq!(check(&text)["error"]["code"], "local_escape");
}
#[test]
fn cleanup_only_remaining_owners_after_output() {
    let text =
        src("val y=\"b\" val z=\"c\" val n=byte(x,0) release(take x) return byte(y,0)+byte(z,0)");
    let r = check(&text);
    let f = &r["hir"]["functions"][0];
    let ops = f["values"].as_array().unwrap();
    let events: Vec<_> = ops
        .iter()
        .enumerate()
        .filter(|(_, v)| v["op"]["kind"] == "release")
        .map(|(i, v)| {
            (
                v["op"]["root"].as_u64().unwrap(),
                v["op"]["implicit"].as_bool().unwrap(),
                i > f["output"].as_u64().unwrap() as usize,
            )
        })
        .collect();
    assert_eq!(
        events,
        [(1, false, false), (5, true, true), (3, true, true)]
    );
}
#[test]
fn one_literal_and_no_heap_or_payload_copy() {
    let m = Snapshot::new("packet".into(), DEMO.into())
        .check()
        .hir
        .unwrap();
    let p = tenon::mir::lower(&m, "packet.start").unwrap();
    assert_eq!(p.data(), ["榫ABC"]);
    let ir = tenon::native::llvm(&p);
    assert_eq!(ir.matches(" = private constant [6 x i8]").count(), 1);
    assert_eq!(ir.matches(" = load i8").count(), 1);
    assert_eq!(ir.matches(" = icmp ule").count(), 4);
    for op in ["malloc", "alloca", "memcpy", "memmove", "store "] {
        assert!(!ir.contains(op))
    }
}
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
#[test]
fn native_boundaries_and_data_dependent_indices() {
    use std::{fs, process::Command};
    let tmp = tempfile::tempdir().unwrap();
    let file = tmp.path().join("in.tenon");
    let out = tmp.path().join("prog");
    for (body, code, bounds) in [
        ("val v=slice(x,3,3) return 9", 9, false),
        ("val v=slice(x,3,3) return byte(v,0)", 72, true),
        ("val v=slice(x,1,2) val w=slice(v,0,2) return 0", 72, true),
        ("val v=slice(x,2,1) return 0", 72, true),
        ("return byte(x,18446744073709551615)", 72, true),
        (
            "val z=\"\" val empty=slice(z,0,0) return byte(x,0)",
            97,
            false,
        ),
        (
            "val k=byte(x,2)-98 val t=slice(read x,k,3) val u=t return byte(read u,k)",
            99,
            false,
        ),
        (
            "val s=\"榫\" val n=byte(s,0) release(take x) return n",
            230,
            false,
        ),
        ("val n=byte(x,0) return 72", 72, false),
    ] {
        let text = src(body);
        fs::write(&file, &text).unwrap();
        let m = Snapshot::new("in".into(), text).check().hir.unwrap();
        let p = tenon::mir::lower(&m, "demo.start").unwrap();
        tenon::native::build(&p, &file, &out).unwrap();
        let run = Command::new(&out).env_clear().output().unwrap();
        assert_eq!(run.status.code(), Some(code), "{body}");
        assert_eq!(
            String::from_utf8(run.stderr).unwrap(),
            if bounds {
                "tenon: byte out of range\n"
            } else {
                ""
            },
            "{body}"
        );
    }
}

#[test]
fn independent_roots_and_literal_boundaries() {
    let source = src(
        "val y=\"//雪\" val t=slice(x,0,1) val u=slice(y,0,2) val n=byte(t,0) release(take x) return byte(u,1)+n",
    );
    assert_eq!(check(&source)["status"], "ok");
    let wrong = source.replace("release(take x)", "release(take y)");
    assert_eq!(check(&wrong)["error"]["code"], "conflict");
    assert_eq!(check(&src("return 1"))["status"], "unsupported");
    let broken = src("val y=\"missing\n return byte(x,0)");
    assert_eq!(check(&broken)["error"]["code"], "grammar");
    assert_eq!(
        check(&src("return byte(x,18446744073709551616)"))["error"]["code"],
        "range"
    );
}
