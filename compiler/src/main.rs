use serde_json::{Value, json};
use std::{
    env,
    ffi::{OsStr, OsString},
    fs,
    io::{self, Write},
    path::Path,
    process::ExitCode,
};
use tenon::{Snapshot, Status, native::Profile};

fn input(file: Option<&str>, code: &str, message: &str) -> (Status, Value) {
    (
        Status::InputError,
        json!({"file":file,"snapshot":null,"status":Status::InputError,"error":{"code":code,"message":message}}),
    )
}
fn read_inputs<S: AsRef<OsStr>>(files: &[S]) -> Result<Vec<Snapshot>, (Status, Value)> {
    let mut inputs = Vec::with_capacity(files.len());
    for file in files {
        let file = file.as_ref();
        let Some(name) = file.to_str() else {
            return Err(input(None, "path", "expected UTF-8 path"));
        };
        let bytes = match fs::read(name) {
            Ok(bytes) => bytes,
            Err(e) => return Err(input(Some(name), "io", &e.to_string())),
        };
        let text = match String::from_utf8(bytes) {
            Ok(text) => text,
            Err(e) => return Err(input(Some(name), "utf8", &e.utf8_error().to_string())),
        };
        inputs.push(Snapshot::new(name.into(), text));
    }
    Ok(inputs)
}
fn lower_failure(code: &'static str) -> tenon::native::Failure {
    let message = match code {
        "helper_storage" => "writable helper exceeds the 4096-byte literal budget",
        c if c.starts_with("entry_") => {
            "expected a public zero-argument entry returning U64 or Result<U64, E>"
        }
        _ => "cannot lower checked function to native code",
    };
    tenon::native::Failure(code, message.into())
}
const STORE_USAGE: &str = "tenon store build --store DIR FILE... --entry MODULE.FUNCTION --out OUT [--profile debug|release] | tenon store lock --store DIR --lock LOCK FILE... --entry MODULE.FUNCTION --out OUT [--profile debug|release] | tenon store update --store DIR --lock LOCK --out OUT [--profile debug|release] | tenon store rebuild --store DIR --lock LOCK --out OUT [--profile debug|release] | tenon store fanout --store DIR --lock LOCK --out A --out B --out C --out D [--profile debug|release] | tenon store gc --store DIR --lock LOCK";

fn exists(path: &str) -> Result<bool, (Status, Value)> {
    match fs::symlink_metadata(path) {
        Ok(_) => Ok(true),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(input(Some(path), "io", &error.to_string())),
    }
}

fn store_build(
    files: &[&OsString],
    store: &str,
    entry: &str,
    out: &str,
    profile: Profile,
) -> (Status, Value) {
    match exists(out) {
        Ok(true) => return input(None, "usage", "output already exists"),
        Ok(false) => {}
        Err(error) => return error,
    }
    let inputs = match read_inputs(files) {
        Ok(inputs) => inputs,
        Err(error) => return error,
    };
    let report = tenon::check_files(&inputs);
    let Some(module) = report.hir.as_ref() else {
        let value = serde_json::to_value(&report).expect("serializable report");
        return (report.status, value);
    };
    let result = tenon::mir::lower(module, entry)
        .map_err(lower_failure)
        .and_then(|program| {
            tenon::store::publish_with_profile(
                &program,
                files,
                Path::new(store),
                Path::new(out),
                profile,
            )
        });
    match result {
        Ok(object) => (
            Status::Ok,
            json!({
                "status":"ok",
                "snapshot":report.snapshot,
                "profile":profile,"object":object,
                "out":out,
            }),
        ),
        Err(tenon::native::Failure(code, message)) => (
            Status::BuildError,
            json!({
                "status":"build_error",
                "file":report.file,
                "snapshot":report.snapshot,
                "entry":entry,
                "error":{"code":code,"message":message},
            }),
        ),
    }
}

fn store_lock(args: &[OsString], profile: Profile) -> (Status, Value) {
    let mut store = None;
    let mut lock = None;
    let mut entry = None;
    let mut out = None;
    let mut files: Vec<&OsString> = Vec::new();
    let mut remaining = args.iter();
    while let Some(arg) = remaining.next() {
        match arg.to_str() {
            Some("--store") => {
                if store.is_some() {
                    return input(None, "usage", STORE_USAGE);
                }
                let Some(value) = remaining.next() else {
                    return input(None, "usage", STORE_USAGE);
                };
                store = Some(value);
            }
            Some("--lock") => {
                if lock.is_some() {
                    return input(None, "usage", STORE_USAGE);
                }
                let Some(value) = remaining.next() else {
                    return input(None, "usage", STORE_USAGE);
                };
                lock = Some(value);
            }
            Some("--entry") => {
                if entry.is_some() {
                    return input(None, "usage", STORE_USAGE);
                }
                let Some(value) = remaining.next() else {
                    return input(None, "usage", STORE_USAGE);
                };
                entry = Some(value);
            }
            Some("--out") => {
                if out.is_some() {
                    return input(None, "usage", STORE_USAGE);
                }
                let Some(value) = remaining.next() else {
                    return input(None, "usage", STORE_USAGE);
                };
                out = Some(value);
            }
            Some(flag) if flag.starts_with("--") => return input(None, "usage", STORE_USAGE),
            _ => files.push(arg),
        }
    }
    let (Some(store), Some(lock), Some(entry), Some(out)) = (store, lock, entry, out) else {
        return input(None, "usage", STORE_USAGE);
    };
    if files.is_empty() {
        return input(None, "usage", STORE_USAGE);
    }
    let (Some(store), Some(lock), Some(entry), Some(out)) =
        (store.to_str(), lock.to_str(), entry.to_str(), out.to_str())
    else {
        return input(None, "path", "expected UTF-8 arguments");
    };
    match exists(lock) {
        Ok(false) => {}
        Ok(true) => return input(None, "usage", "lock already exists"),
        Err(error) => return error,
    }
    let (status, report) = store_build(&files, store, entry, out, profile);
    if !matches!(status, Status::Ok) {
        return (status, report);
    }
    let content = match lock_content(&files, entry, &report) {
        Ok(content) => content,
        Err(error) => return error,
    };
    if let Err(error) = write_lock(Path::new(lock), &content, false) {
        return error;
    }
    (
        Status::Ok,
        json!({
            "status":"ok",
            "snapshot":report["snapshot"].clone(),
            "entry":entry,
            "profile":report["profile"],"object":report["object"].clone(),
            "out":out,
            "lock":lock,
        }),
    )
}

fn lock_content(
    files: &[&OsString],
    entry: &str,
    report: &Value,
) -> Result<Value, (Status, Value)> {
    let mut file_entries = Vec::with_capacity(files.len());
    for file in files {
        let Some(path) = file.to_str() else {
            return Err(input(None, "path", "expected UTF-8 arguments"));
        };
        let bytes = match fs::read(path) {
            Ok(bytes) => bytes,
            Err(error) => return Err(input(Some(path), "io", &error.to_string())),
        };
        let text = match String::from_utf8(bytes) {
            Ok(text) => text,
            Err(error) => return Err(input(Some(path), "utf8", &error.utf8_error().to_string())),
        };
        let snapshot = Snapshot::new(path.into(), text);
        file_entries.push(json!({"path":path,"snapshot":snapshot.id()}));
    }
    Ok(json!({
        "snapshot":report["snapshot"].clone(),
        "entry":entry,
        "profile":report["profile"],"object":report["object"].clone(),
        "files":file_entries,
    }))
}

fn write_lock(lock: &Path, content: &Value, replace: bool) -> Result<(), (Status, Value)> {
    let Some(lock_path) = lock.to_str() else {
        return Err(input(None, "path", "expected UTF-8 arguments"));
    };
    let mut serialized = serde_json::to_vec(content).expect("serializable lock");
    serialized.push(b'\n');
    let parent = lock
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let mut temp = match tempfile::Builder::new()
        .prefix(".tenon-lock-")
        .tempfile_in(parent)
    {
        Ok(file) => file,
        Err(error) => return Err(input(Some(lock_path), "io", &error.to_string())),
    };
    if let Err(error) = io::Write::write_all(&mut temp, &serialized) {
        return Err(input(Some(lock_path), "io", &error.to_string()));
    }
    let persisted = if replace {
        temp.persist(lock).map_err(|error| error.error)
    } else {
        temp.persist_noclobber(lock).map_err(|error| error.error)
    };
    match persisted {
        Ok(_) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {
            Err(input(None, "usage", "lock already exists"))
        }
        Err(error) => Err(input(Some(lock_path), "io", &error.to_string())),
    }
}

fn store_rebuild(args: &[OsString], requested: Option<Profile>) -> (Status, Value) {
    let mut store = None;
    let mut lock = None;
    let mut out = None;
    let mut remaining = args.iter();
    while let Some(arg) = remaining.next() {
        match arg.to_str() {
            Some("--store") => {
                if store.is_some() {
                    return input(None, "usage", STORE_USAGE);
                }
                let Some(value) = remaining.next() else {
                    return input(None, "usage", STORE_USAGE);
                };
                store = Some(value);
            }
            Some("--lock") => {
                if lock.is_some() {
                    return input(None, "usage", STORE_USAGE);
                }
                let Some(value) = remaining.next() else {
                    return input(None, "usage", STORE_USAGE);
                };
                lock = Some(value);
            }
            Some("--out") => {
                if out.is_some() {
                    return input(None, "usage", STORE_USAGE);
                }
                let Some(value) = remaining.next() else {
                    return input(None, "usage", STORE_USAGE);
                };
                out = Some(value);
            }
            Some(flag) if flag.starts_with("--") => return input(None, "usage", STORE_USAGE),
            _ => return input(None, "usage", STORE_USAGE),
        }
    }
    let (Some(store), Some(lock), Some(out)) = (store, lock, out) else {
        return input(None, "usage", STORE_USAGE);
    };
    let (Some(store), Some(lock), Some(out)) = (store.to_str(), lock.to_str(), out.to_str()) else {
        return input(None, "path", "expected UTF-8 arguments");
    };
    if let Err(error) = exists(out).and_then(|present| {
        if present {
            Err(input(None, "usage", "output already exists"))
        } else {
            Ok(())
        }
    }) {
        return error;
    }
    let verified = match verified_lock(store, lock, requested) {
        Ok(verified) => verified,
        Err(error) => return error,
    };
    if let Err(tenon::native::Failure(code, message)) =
        tenon::store::link(Path::new(store), &verified.object, Path::new(out))
    {
        return (
            Status::BuildError,
            json!({
                "status":"build_error",
                "snapshot":verified.snapshot,
                "entry":verified.content["entry"],
                "error":{"code":code,"message":message},
            }),
        );
    }
    (
        Status::Ok,
        json!({"status":"ok","snapshot":verified.snapshot,"profile":verified.profile,"object":verified.object,"out":out}),
    )
}

fn lock_profile(content: &Value, requested: Option<Profile>) -> Result<Profile, (Status, Value)> {
    let profile = match content.get("profile") {
        None => Profile::Debug,
        Some(value) => serde_json::from_value(value.clone())
            .map_err(|_| input(None, "profile", "invalid lock profile"))?,
    };
    if requested.is_some_and(|p| p != profile) {
        return Err(input(
            None,
            "profile",
            "requested profile differs from lock",
        ));
    }
    Ok(profile)
}
struct VerifiedLock {
    profile: Profile,
    content: Value,
    snapshot: String,
    object: String,
}

fn verified_lock(
    store: &str,
    lock: &str,
    requested: Option<Profile>,
) -> Result<VerifiedLock, (Status, Value)> {
    let bytes = match fs::read(lock) {
        Ok(bytes) => bytes,
        Err(error) => return Err(input(Some(lock), "io", &error.to_string())),
    };
    let content: Value = match serde_json::from_slice(&bytes) {
        Ok(value) => value,
        Err(error) => return Err(input(Some(lock), "json", &error.to_string())),
    };
    let profile = lock_profile(&content, requested)?;
    let (Some(snapshot), Some(object)) = (content["snapshot"].as_str(), content["object"].as_str())
    else {
        return Err(input(Some(lock), "json", "expected snapshot and object"));
    };
    let Some(entries) = content["files"].as_array() else {
        return Err(input(Some(lock), "json", "expected files"));
    };
    for entry in entries {
        let (Some(path), Some(stored)) = (entry["path"].as_str(), entry["snapshot"].as_str())
        else {
            return Err(input(Some(lock), "json", "expected file path and snapshot"));
        };
        let current = match fs::read(path) {
            Ok(bytes) => match String::from_utf8(bytes) {
                Ok(text) => Snapshot::new(path.into(), text).id().to_string(),
                Err(_) => {
                    return Err((
                        Status::Invalid,
                        json!({"status":"stale_lock","snapshot":snapshot,"object":object,"file":path}),
                    ));
                }
            },
            Err(_) => {
                return Err((
                    Status::Invalid,
                    json!({"status":"stale_lock","snapshot":snapshot,"object":object,"file":path}),
                ));
            }
        };
        if current != stored {
            return Err((
                Status::Invalid,
                json!({"status":"stale_lock","snapshot":snapshot,"object":object,"file":path}),
            ));
        }
    }
    let object_file = tenon::store::object_path(Path::new(store), object);
    if !object_file.is_file() {
        return Err((
            Status::Invalid,
            json!({"status":"missing_object","snapshot":snapshot,"object":object}),
        ));
    }
    let snapshot = snapshot.to_owned();
    let object = object.to_owned();
    Ok(VerifiedLock {
        profile,
        content,
        snapshot,
        object,
    })
}

fn store_fanout(args: &[OsString], requested: Option<Profile>) -> (Status, Value) {
    let mut store = None;
    let mut lock = None;
    let mut outs: Vec<&OsString> = Vec::new();
    let mut remaining = args.iter();
    while let Some(arg) = remaining.next() {
        match arg.to_str() {
            Some("--store") => {
                if store.is_some() {
                    return input(None, "usage", STORE_USAGE);
                }
                let Some(value) = remaining.next() else {
                    return input(None, "usage", STORE_USAGE);
                };
                store = Some(value);
            }
            Some("--lock") => {
                if lock.is_some() {
                    return input(None, "usage", STORE_USAGE);
                }
                let Some(value) = remaining.next() else {
                    return input(None, "usage", STORE_USAGE);
                };
                lock = Some(value);
            }
            Some("--out") => {
                if outs.len() == 4 {
                    return input(None, "usage", STORE_USAGE);
                }
                let Some(value) = remaining.next() else {
                    return input(None, "usage", STORE_USAGE);
                };
                outs.push(value);
            }
            _ => return input(None, "usage", STORE_USAGE),
        }
    }
    let (Some(store), Some(lock)) = (store, lock) else {
        return input(None, "usage", STORE_USAGE);
    };
    if outs.len() != 4 {
        return input(None, "usage", STORE_USAGE);
    }
    let (Some(store), Some(lock)) = (store.to_str(), lock.to_str()) else {
        return input(None, "path", "expected UTF-8 arguments");
    };
    let mut names = Vec::with_capacity(4);
    for out in &outs {
        let Some(name) = out.to_str() else {
            return input(None, "path", "expected UTF-8 arguments");
        };
        names.push(name);
    }
    if names
        .iter()
        .enumerate()
        .any(|(index, name)| names[index + 1..].contains(name))
    {
        return input(None, "usage", "outputs must be distinct");
    }
    let verified = match verified_lock(store, lock, requested) {
        Ok(verified) => verified,
        Err(error) => return error,
    };
    for name in &names {
        match exists(name) {
            Ok(true) => return input(None, "usage", "output already exists"),
            Ok(false) => {}
            Err(error) => return error,
        }
    }
    for (index, name) in names.iter().enumerate() {
        if let Err(tenon::native::Failure(code, message)) =
            tenon::store::link(Path::new(store), &verified.object, Path::new(name))
        {
            for created in &names[..index] {
                let _ = fs::remove_file(created);
            }
            return (
                Status::BuildError,
                json!({
                    "status":"build_error",
                    "snapshot":verified.snapshot,
                    "profile":verified.profile,"object":verified.object,
                    "error":{"code":code,"message":message},
                }),
            );
        }
    }
    (
        Status::Ok,
        json!({
            "status":"ok",
            "snapshot":verified.snapshot,
            "profile":verified.profile,"object":verified.object,
            "outs":names,
        }),
    )
}

fn store_command(args: &[OsString], requested: Option<Profile>) -> (Status, Value) {
    match args.get(1).and_then(|arg| arg.to_str()) {
        Some("build") => {
            let mut store = None;
            let mut entry = None;
            let mut out = None;
            let mut files = Vec::new();
            let mut remaining = args[2..].iter();
            while let Some(arg) = remaining.next() {
                match arg.to_str() {
                    Some("--store") => {
                        if store.is_some() {
                            return input(None, "usage", STORE_USAGE);
                        }
                        let Some(value) = remaining.next() else {
                            return input(None, "usage", STORE_USAGE);
                        };
                        store = Some(value);
                    }
                    Some("--entry") => {
                        if entry.is_some() {
                            return input(None, "usage", STORE_USAGE);
                        }
                        let Some(value) = remaining.next() else {
                            return input(None, "usage", STORE_USAGE);
                        };
                        entry = Some(value);
                    }
                    Some("--out") => {
                        if out.is_some() {
                            return input(None, "usage", STORE_USAGE);
                        }
                        let Some(value) = remaining.next() else {
                            return input(None, "usage", STORE_USAGE);
                        };
                        out = Some(value);
                    }
                    Some(flag) if flag.starts_with("--") => {
                        return input(None, "usage", STORE_USAGE);
                    }
                    _ => files.push(arg),
                }
            }
            let (Some(store), Some(entry), Some(out)) = (store, entry, out) else {
                return input(None, "usage", STORE_USAGE);
            };
            if files.is_empty() {
                return input(None, "usage", STORE_USAGE);
            }
            let (Some(store), Some(entry), Some(out)) =
                (store.to_str(), entry.to_str(), out.to_str())
            else {
                return input(None, "path", "expected UTF-8 arguments");
            };
            store_build(&files, store, entry, out, requested.unwrap_or_default())
        }
        Some("lock") => store_lock(&args[2..], requested.unwrap_or_default()),
        Some("update") => store_update(&args[2..], requested),
        Some("rebuild") => store_rebuild(&args[2..], requested),
        Some("fanout") => store_fanout(&args[2..], requested),
        Some("gc") => store_gc(&args[2..]),
        _ => input(None, "usage", STORE_USAGE),
    }
}

fn store_gc(args: &[OsString]) -> (Status, Value) {
    let mut store = None;
    let mut lock = None;
    let mut remaining = args.iter();
    while let Some(arg) = remaining.next() {
        match arg.to_str() {
            Some("--store") => {
                if store.is_some() {
                    return input(None, "usage", STORE_USAGE);
                }
                let Some(value) = remaining.next() else {
                    return input(None, "usage", STORE_USAGE);
                };
                store = Some(value);
            }
            Some("--lock") => {
                if lock.is_some() {
                    return input(None, "usage", STORE_USAGE);
                }
                let Some(value) = remaining.next() else {
                    return input(None, "usage", STORE_USAGE);
                };
                lock = Some(value);
            }
            _ => return input(None, "usage", STORE_USAGE),
        }
    }
    let (Some(store), Some(lock)) = (store, lock) else {
        return input(None, "usage", STORE_USAGE);
    };
    let (Some(store), Some(lock)) = (store.to_str(), lock.to_str()) else {
        return input(None, "path", "expected UTF-8 arguments");
    };
    let missing = |object: Option<&str>| {
        (
            Status::Invalid,
            json!({"status":"missing_object","object":object}),
        )
    };
    let content: Value = match fs::read(lock)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
    {
        Some(value) => value,
        None => return missing(None),
    };
    let Some(object) = content["object"]
        .as_str()
        .filter(|name| tenon::store::is_object_name(name))
    else {
        return missing(None);
    };
    if !tenon::store::object_path(Path::new(store), object).is_file() {
        return missing(Some(object));
    }
    match tenon::store::gc(Path::new(store), object) {
        Ok(removed) => (
            Status::Ok,
            json!({"status":"ok","object":object,"removed":removed}),
        ),
        Err(tenon::native::Failure(_, message)) => input(Some(store), "io", &message),
    }
}
fn store_update(args: &[OsString], requested: Option<Profile>) -> (Status, Value) {
    let mut store = None;
    let mut lock = None;
    let mut out = None;
    let mut remaining = args.iter();
    while let Some(arg) = remaining.next() {
        match arg.to_str() {
            Some("--store") => {
                if store.is_some() {
                    return input(None, "usage", STORE_USAGE);
                }
                let Some(value) = remaining.next() else {
                    return input(None, "usage", STORE_USAGE);
                };
                store = Some(value);
            }
            Some("--lock") => {
                if lock.is_some() {
                    return input(None, "usage", STORE_USAGE);
                }
                let Some(value) = remaining.next() else {
                    return input(None, "usage", STORE_USAGE);
                };
                lock = Some(value);
            }
            Some("--out") => {
                if out.is_some() {
                    return input(None, "usage", STORE_USAGE);
                }
                let Some(value) = remaining.next() else {
                    return input(None, "usage", STORE_USAGE);
                };
                out = Some(value);
            }
            _ => return input(None, "usage", STORE_USAGE),
        }
    }
    let (Some(store), Some(lock), Some(out)) = (store, lock, out) else {
        return input(None, "usage", STORE_USAGE);
    };
    let (Some(store), Some(lock), Some(out)) = (store.to_str(), lock.to_str(), out.to_str()) else {
        return input(None, "path", "expected UTF-8 arguments");
    };
    match exists(out) {
        Ok(true) => return input(None, "usage", "output already exists"),
        Ok(false) => {}
        Err(error) => return error,
    }
    let bytes = match fs::read(lock) {
        Ok(bytes) => bytes,
        Err(error) => return input(Some(lock), "io", &error.to_string()),
    };
    let content: Value = match serde_json::from_slice(&bytes) {
        Ok(value) => value,
        Err(error) => return input(Some(lock), "json", &error.to_string()),
    };
    let Some(entries) = content["files"].as_array() else {
        return input(Some(lock), "json", "expected files");
    };
    let mut files: Vec<OsString> = Vec::with_capacity(entries.len());
    for entry in entries {
        let Some(path) = entry["path"].as_str() else {
            return input(Some(lock), "json", "expected file path and snapshot");
        };
        files.push(OsString::from(path));
    }
    match verified_lock(store, lock, requested) {
        Ok(verified) => {
            if let Err(tenon::native::Failure(code, message)) =
                tenon::store::link(Path::new(store), &verified.object, Path::new(out))
            {
                return (
                    Status::BuildError,
                    json!({
                        "status":"build_error",
                        "snapshot":verified.snapshot,
                        "entry":verified.content["entry"],
                        "error":{"code":code,"message":message},
                    }),
                );
            }
            (
                Status::Ok,
                json!({
                    "status":"ok",
                    "snapshot":verified.snapshot,
                    "profile":verified.profile,"object":verified.object,
                    "out":out,
                    "updated":false,
                }),
            )
        }
        Err((Status::Invalid, report)) if report["status"] == "stale_lock" => {
            let Some(entry) = content["entry"].as_str() else {
                return input(Some(lock), "json", "expected entry");
            };
            let profile = match lock_profile(&content, requested) {
                Ok(p) => p,
                Err(e) => return e,
            };
            let refs: Vec<&OsString> = files.iter().collect();
            let (status, report) = store_build(&refs, store, entry, out, profile);
            if !matches!(status, Status::Ok) {
                return (status, report);
            }
            let new_content = match lock_content(&refs, entry, &report) {
                Ok(new_content) => new_content,
                Err(error) => return error,
            };
            if let Err(error) = write_lock(Path::new(lock), &new_content, true) {
                return error;
            }
            (
                Status::Ok,
                json!({
                    "status":"ok",
                    "snapshot":report["snapshot"].clone(),
                    "profile":report["profile"],"object":report["object"].clone(),
                    "out":out,
                    "updated":true,
                }),
            )
        }
        Err(error) => error,
    }
}

fn drive() -> (Status, Value) {
    let mut args: Vec<_> = env::args_os().skip(1).collect();
    let cmd = args.first().and_then(|arg| arg.to_str());
    let store = cmd == Some("store");
    let mut requested = None;
    if let Some(i) = args.iter().position(|arg| arg == "--profile") {
        if !(cmd == Some("build") || (store && i >= 2 && args[1] != "gc"))
            || args[i + 1..].iter().any(|a| a == "--profile")
        {
            return input(None, "usage", "unexpected --profile");
        }
        requested = Some(match args.get(i + 1).and_then(|a| a.to_str()) {
            Some("debug") => Profile::Debug,
            Some("release") => Profile::Release,
            _ => return input(None, "usage", "expected --profile debug|release"),
        });
        args.drain(i..i + 2);
    }
    if store {
        return store_command(&args, requested);
    }
    let profile = requested.unwrap_or_default();
    let trace = args.len() >= 7
        && args.first().is_some_and(|s| s == "build")
        && args.last().is_some_and(|s| s == "--trace-cleanup");
    if trace {
        args.pop();
    }
    let (files, build, query, prove, preview, apply) = match args.as_slice() {
        [cmd, files @ .., flag, fmt]
            if (cmd == "check" || cmd == "query" || cmd == "prove")
                && flag == "--format"
                && fmt == "json" =>
        {
            (files, None, cmd == "query", cmd == "prove", None, None)
        }
        [cmd, files @ ..] if cmd == "check" || cmd == "query" || cmd == "prove" => {
            (files, None, cmd == "query", cmd == "prove", None, None)
        }
        [cmd, files @ .., change_flag, change, format_flag, fmt]
            if cmd == "preview"
                && change_flag == "--change"
                && format_flag == "--format"
                && fmt == "json" =>
        {
            (files, None, false, false, Some(change), None)
        }
        [cmd, files @ .., flag, change] if cmd == "preview" && flag == "--change" => {
            (files, None, false, false, Some(change), None)
        }
        [cmd, fix, files @ .., out_flag, out, format_flag, fmt]
            if cmd == "apply"
                && out_flag == "--out"
                && format_flag == "--format"
                && fmt == "json" =>
        {
            (files, None, false, false, None, Some((fix, out)))
        }
        [cmd, fix, files @ .., out_flag, out] if cmd == "apply" && out_flag == "--out" => {
            (files, None, false, false, None, Some((fix, out)))
        }
        [cmd, files @ .., entry_flag, entry, out_flag, out]
            if cmd == "build" && entry_flag == "--entry" && out_flag == "-o" =>
        {
            (files, Some((entry, out)), false, false, None, None)
        }
        _ => {
            let message = if args.first().and_then(|arg| arg.to_str()) == Some("preview") {
                "tenon check FILE... [--format json] | tenon query FILE... [--format json] | tenon prove FILE... [--format json] | tenon preview FILE... --change CHANGE.json [--format json] | tenon apply FIX.json FILE... --out DIR [--format json] | tenon build FILE... --entry MODULE.FUNCTION -o OUTPUT [--profile debug|release] [--trace-cleanup] | tenon store build --store DIR FILE... --entry MODULE.FUNCTION --out OUT [--profile debug|release] | tenon store lock --store DIR --lock LOCK FILE... --entry MODULE.FUNCTION --out OUT [--profile debug|release] | tenon store update --store DIR --lock LOCK --out OUT [--profile debug|release] | tenon store rebuild --store DIR --lock LOCK --out OUT [--profile debug|release] | tenon store fanout --store DIR --lock LOCK --out A --out B --out C --out D [--profile debug|release]"
            } else if args.first().and_then(|arg| arg.to_str()) == Some("apply") {
                "tenon apply FIX.json FILE... --out DIR [--format json]"
            } else {
                "tenon check FILE... [--format json] | tenon query FILE... [--format json] | tenon prove FILE... [--format json] | tenon build FILE... --entry MODULE.FUNCTION -o OUTPUT [--profile debug|release] [--trace-cleanup] | tenon store build --store DIR FILE... --entry MODULE.FUNCTION --out OUT [--profile debug|release] | tenon store lock --store DIR --lock LOCK FILE... --entry MODULE.FUNCTION --out OUT [--profile debug|release] | tenon store update --store DIR --lock LOCK --out OUT [--profile debug|release] | tenon store rebuild --store DIR --lock LOCK --out OUT [--profile debug|release] | tenon store fanout --store DIR --lock LOCK --out A --out B --out C --out D [--profile debug|release]"
            };
            return input(None, "usage", message);
        }
    };
    if files.is_empty()
        || files
            .iter()
            .any(|f| f.as_encoded_bytes().starts_with(b"--"))
    {
        return input(None, "usage", "expected input files before options");
    }
    let inputs = match read_inputs(files) {
        Ok(inputs) => inputs,
        Err(error) => return error,
    };
    if query {
        let report = tenon::query_files(&inputs);
        let value = serde_json::to_value(&report).expect("serializable report");
        return (report.status, value);
    }
    if prove {
        let report = tenon::prove::prove_files(&inputs);
        let status = report.status();
        let value = serde_json::to_value(&report).expect("serializable report");
        return (status, value);
    }
    if let Some(change) = preview {
        let Some(change) = change.to_str() else {
            return input(None, "path", "expected UTF-8 arguments");
        };
        let bytes = match fs::read(change) {
            Ok(bytes) => bytes,
            Err(e) => return input(Some(change), "io", &e.to_string()),
        };
        let text = match String::from_utf8(bytes) {
            Ok(text) => text,
            Err(e) => return input(Some(change), "utf8", &e.utf8_error().to_string()),
        };
        let change: Value = match serde_json::from_str(&text) {
            Ok(value) => value,
            Err(e) => return input(Some(change), "json", &e.to_string()),
        };
        let report = tenon::preview::preview_files(&inputs, &change);
        let value = serde_json::to_value(&report).expect("serializable report");
        return (report.status, value);
    }
    if let Some((fix, out)) = apply {
        let (Some(fix), Some(out)) = (fix.to_str(), out.to_str()) else {
            return input(None, "path", "expected UTF-8 arguments");
        };
        let bytes = match fs::read(fix) {
            Ok(bytes) => bytes,
            Err(e) => return input(Some(fix), "io", &e.to_string()),
        };
        let text = match String::from_utf8(bytes) {
            Ok(text) => text,
            Err(e) => return input(Some(fix), "utf8", &e.utf8_error().to_string()),
        };
        let fix: Value = match serde_json::from_str(&text) {
            Ok(value) => value,
            Err(e) => return input(Some(fix), "json", &e.to_string()),
        };
        return match tenon::apply::apply_files(&inputs, &fix, out.as_ref()) {
            Ok(report) => {
                let status = report.exit_status();
                let value = serde_json::to_value(&report).expect("serializable report");
                (status, value)
            }
            Err(tenon::apply::Failure { code, message }) => input(None, code, &message),
        };
    }
    let report = tenon::check_files(&inputs);
    let file = report.file.as_deref();
    if let (Some((entry, out)), Some(module)) = (build, report.hir.as_ref()) {
        let (Some(entry), Some(output)) = (entry.to_str(), out.to_str()) else {
            return input(file, "path", "expected UTF-8 arguments");
        };
        let result = tenon::mir::lower_with_trace(module, entry, trace)
            .map_err(lower_failure)
            .and_then(|p| {
                tenon::native::build_files_with_profile(&p, files, output.as_ref(), profile)
            });
        return match result {
            Ok(t) => (
                Status::Ok,
                json!({"status":"ok","file":file,"snapshot":report.snapshot,"entry":entry,"output":output,"profile":profile,"trace_cleanup":trace,"target":t.target,"sdk":t.sdk,"clang":t.version}),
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
    let mut args = env::args_os().skip(1);
    if args.next().is_some_and(|a| a == "--version" || a == "-V") && args.next().is_none() {
        println!("tenon {}", env!("CARGO_PKG_VERSION"));
        return ExitCode::SUCCESS;
    }
    let (status, report) = drive();
    if writeln!(io::stdout().lock(), "{report}").is_err() {
        return ExitCode::from(3);
    }
    ExitCode::from(status.exit_code())
}
