use std::{fs, process::Command};
use tenon::{Snapshot, mir, native, prove::prove_files};

fn source(body: &str) -> Snapshot {
    Snapshot::new(
        "test.ten".into(),
        format!(
            r#"module demo
fn pick(x:read Bytes,y:read Bytes)->view Bytes from x | y {{return x}}
fn change(a:edit Bytes)->U64 {{setByte(edit a,0,99) return 0}}
fn consume(a:take Bytes)->U64 {{return 0}}
fn trace(n:U64)->U64 {{if n == 0 {{stdout("L")}} else {{stdout("R")}} return n}}
pub fn start()->U64{{var x="abc" var y="xyz" val sizes=len(x)+len(y) {body}}}"#
        ),
    )
}

#[test]
fn reserve_roots_during_all_indices() {
    for body in [
        "return byte(x,change(edit x))",
        "return byte(x,consume(take x))",
        "val v=slice(x,change(edit x),2) return len(v)",
        "val v=slice(x,0,consume(take x)) return len(v)",
        "val v=pick(x,y) return byte(v,change(edit y))",
        "val v=pick(x,y) return byte(v,consume(take x))",
        "setByte(edit x,len(x)-1,2) return 0",
        "setByte(edit x,consume(take x),2) return 0",
        "setByte(edit x,0,byte(y,change(edit x))) return 0",
        "val v=slice(x,1,3) setByte(edit x,0,byte(v,consume(take x))) return 0",
        "val v=slice(x,1,3) setByte(edit x,0+1,byte(v,0)) return 0",
        "val v=slice(x,1,3) setByte(edit x,trace(0),byte(v,0)) return 0",
    ] {
        let report = source(body).check();
        let error = report.error.unwrap_or_else(|| panic!("accepted {body}"));
        assert_eq!(error.code, "conflict", "{body}: {error:?}");
        assert!(error.related.is_some(), "{body}");
    }
    for body in [
        "return byte(x,0<1)",
        "val v=slice(x,0,true) return 0",
        "setByte(edit x,false,2) return 0",
    ] {
        assert_eq!(source(body).check().error.unwrap().code, "type");
    }
}

#[test]
fn facts_are_checked_and_do_not_cross_mutation() {
    for (body, status) in [
        ("val a=1 val b=a+1 return byte(x,b-1)", "verified"),
        ("return byte(x,1+2)", "counterexample"),
        ("return byte(x,len(x)-1)", "verified"),
        ("return byte(x,len(x))", "counterexample"),
        ("return byte(x,len(slice(x,1,3)))", "verified"),
        ("return byte(x,len(arg(0)))", "unknown"),
        ("return byte(x,18446744073709551615+1)", "unknown"),
        ("return byte(x,0-1+1)", "unknown"),
        ("var n=0 n=2 return byte(x,n+1)", "unknown"),
        ("return byte(x,trace(0)+1)", "unknown"),
    ] {
        let report = serde_json::to_value(prove_files(&[source(body)])).unwrap();
        assert_eq!(report["status"], status, "{body}: {report}");
    }
}

#[test]
fn checked_native_indices_in_source_order() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("test.ten");
    let exe = dir.path().join("program");
    for (body, code, stdout, stderr) in [
        (
            "val v=slice(x,trace(0),trace(1)+1) return byte(v,trace(0)+1)",
            98,
            "LRL",
            "",
        ),
        (
            "setByte(edit x,trace(0)+1,trace(1)) return byte(x,1)",
            1,
            "LR",
            "",
        ),
        ("return byte(x,byte(x,0)-97+1)", 98, "", ""),
        (
            "val v=slice(x,1+1,len(x)) setByte(edit x,1-1,byte(v,1-1)) return byte(x,0)",
            99,
            "",
            "",
        ),
        ("return byte(x,change(edit y))", 97, "", ""),
        (
            "return byte(x,18446744073709551615+1)",
            70,
            "",
            "tenon: U64 overflow\n",
        ),
        (
            "val v=slice(x,0-1,trace(1)) return len(v)",
            70,
            "",
            "tenon: U64 underflow\n",
        ),
        (
            "return byte(x,trace(1)+2)",
            72,
            "R",
            "tenon: byte out of range\n",
        ),
        (
            "setByte(edit x,1+2,trace(0)) return 0",
            72,
            "L",
            "tenon: byte out of range\n",
        ),
    ] {
        let s = source(body);
        fs::write(&path, s.text()).unwrap();
        let report = s.check();
        assert!(report.error.is_none(), "{body} {:?}", report.error);
        let program = mir::lower(report.hir.as_ref().unwrap(), "demo.start").unwrap();
        for profile in [native::Profile::Debug, native::Profile::Release] {
            native::build_files_with_profile(&program, &[&path], &exe, profile).unwrap();
            let output = Command::new(&exe).env_clear().output().unwrap();
            assert_eq!(output.status.code(), Some(code), "{body} {output:?}");
            assert_eq!(output.stdout, stdout.as_bytes(), "{body}");
            assert_eq!(output.stderr, stderr.as_bytes(), "{body}");
        }
    }
}

#[test]
fn propagation_in_index_cleans_the_owner_and_skips_later_arguments() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("main.ten");
    let exe = dir.path().join("program");
    for body in [
        "return ok(byte(x,fail()?))",
        "val v=slice(x,fail()?,late()) return ok(len(v))",
        "setByte(edit x,fail()?,late()) return ok(0)",
    ] {
        let text = format!(
            r#"module m
pub enum Issue {{ Bad }}
fn fail()->Result<U64,Issue>{{return err(Issue.Bad)}}
fn late()->U64{{stdout("late") return 1}}
pub fn start()->Result<U64,Issue>{{var x="abc" {body}}}"#
        );
        fs::write(&path, &text).unwrap();
        let report = Snapshot::new("main.ten".into(), text).check();
        assert!(report.error.is_none(), "{body} {:?}", report.error);
        let program = mir::lower_with_trace(report.hir.as_ref().unwrap(), "m.start", true).unwrap();
        for profile in [native::Profile::Debug, native::Profile::Release] {
            native::build_files_with_profile(&program, &[&path], &exe, profile).unwrap();
            let out = Command::new(&exe).env_clear().output().unwrap();
            assert_eq!(out.status.code(), Some(74), "{body} {out:?}");
            assert!(out.stdout.is_empty());
            assert_eq!(out.stderr, b"drop x\ntenon: err m.Issue.Bad\n");
        }
    }
}
