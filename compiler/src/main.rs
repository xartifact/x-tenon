use serde_json::{Value, json};
use std::{
    env, fs,
    io::{self, Write},
    process::ExitCode,
};
use tenon::{Snapshot, Status};

fn input(file: Option<&str>, code: &str, message: &str) -> (Status, Value) {
    (
        Status::InputError,
        json!({"file":file,"snapshot":null,"status":Status::InputError,"error":{"code":code,"message":message}}),
    )
}
fn drive() -> (Status, Value) {
    let mut args: Vec<_> = env::args_os().skip(1).collect();
    let trace = args.len() >= 7
        && args.first().is_some_and(|s| s == "build")
        && args.last().is_some_and(|s| s == "--trace-cleanup");
    if trace {
        args.pop();
    }
    let (files, build) = match args.as_slice() {
        [cmd, files @ .., flag, fmt] if cmd == "check" && flag == "--format" && fmt == "json" => {
            (files, None)
        }
        [cmd, files @ ..] if cmd == "check" => (files, None),
        [cmd, files @ .., entry_flag, entry, out_flag, out]
            if cmd == "build" && entry_flag == "--entry" && out_flag == "-o" =>
        {
            (files, Some((entry, out)))
        }
        _ => {
            return input(
                None,
                "usage",
                "tenon check FILE... [--format json] | tenon build FILE... --entry MODULE.FUNCTION -o OUTPUT [--trace-cleanup]",
            );
        }
    };
    if files.is_empty()
        || files
            .iter()
            .any(|f| f.as_encoded_bytes().starts_with(b"--"))
    {
        return input(None, "usage", "expected input files before options");
    }
    let mut inputs = Vec::new();
    for file in files {
        let Some(file) = file.to_str() else {
            return input(None, "path", "expected UTF-8 path");
        };
        let bytes = match fs::read(file) {
            Ok(bytes) => bytes,
            Err(e) => return input(Some(file), "io", &e.to_string()),
        };
        let text = match String::from_utf8(bytes) {
            Ok(text) => text,
            Err(e) => return input(Some(file), "utf8", &e.utf8_error().to_string()),
        };
        inputs.push(Snapshot::new(file.into(), text));
    }
    let report = tenon::check_files(&inputs);
    let file = report.file.as_deref();
    if let (Some((entry, out)), Some(module)) = (build, report.hir.as_ref()) {
        let (Some(entry), Some(output)) = (entry.to_str(), out.to_str()) else {
            return input(file, "path", "expected UTF-8 arguments");
        };
        let result = tenon::mir::lower_with_trace(module, entry, trace)
            .map_err(|code| {
                let message = match code {
                    "helper_storage" => "writable helper exceeds the 4096-byte literal budget",
                    c if c.starts_with("entry_") => {
                        "expected a public zero-argument entry returning U64 or Result<U64, E>"
                    }
                    _ => "cannot lower checked function to native code",
                };
                tenon::native::Failure(code, message.into())
            })
            .and_then(|p| tenon::native::build_files(&p, files, output.as_ref()));
        return match result {
            Ok(t) => (
                Status::Ok,
                json!({"status":"ok","file":file,"snapshot":report.snapshot,"entry":entry,"output":output,"trace_cleanup":trace,"target":t.target,"sdk":t.sdk,"clang":t.version}),
            ),
            Err(tenon::native::Failure(code, message)) => (
                Status::BuildError,
                json!({"status":"build_error","file":file,"snapshot":report.snapshot,"entry":entry,"error":{"code":code,"message":message}}),
            ),
        };
    }
    let value = serde_json::to_value(&report).expect("serializable report");
    (report.status, value)
}
fn main() -> ExitCode {
    let (status, report) = drive();
    if writeln!(io::stdout().lock(), "{report}").is_err() {
        return ExitCode::from(3);
    }
    ExitCode::from(status.exit_code())
}
