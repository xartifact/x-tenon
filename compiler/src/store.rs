use crate::mir;
use crate::native::{self, Failure};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
};

fn output(error: std::io::Error) -> Failure {
    Failure("output", error.to_string())
}

fn hash(path: &Path) -> Result<String, Failure> {
    let mut file = fs::File::open(path).map_err(output)?;
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer).map_err(output)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

pub fn object_path(store: &Path, object: &str) -> PathBuf {
    store.join("objects").join("sha256").join(object)
}

pub fn is_object_name(name: &str) -> bool {
    name.len() == 64 && name.bytes().all(|byte| byte.is_ascii_hexdigit())
}

pub fn link(store: &Path, object: &str, out: &Path) -> Result<(), Failure> {
    fs::hard_link(object_path(store, object), out).map_err(output)
}

pub fn gc(store: &Path, locked: &str) -> Result<Vec<String>, Failure> {
    let objects = store.join("objects").join("sha256");
    let mut removed = Vec::new();
    for entry in fs::read_dir(&objects).map_err(output)? {
        let entry = entry.map_err(output)?;
        let Ok(name) = entry.file_name().into_string() else {
            continue;
        };
        if name == locked || !is_object_name(&name) {
            continue;
        }
        if !entry.file_type().map_err(output)?.is_file() {
            continue;
        }
        match fs::remove_file(entry.path()) {
            Ok(()) => removed.push(name),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(output(error)),
        }
    }
    removed.sort();
    Ok(removed)
}

pub fn publish<P: AsRef<Path>>(
    program: &mir::Program,
    sources: &[P],
    store: &Path,
    out: &Path,
) -> Result<String, Failure> {
    publish_with_profile(program, sources, store, out, native::Profile::Debug)
}
pub fn publish_with_profile<P: AsRef<Path>>(
    program: &mir::Program,
    sources: &[P],
    store: &Path,
    out: &Path,
    profile: native::Profile,
) -> Result<String, Failure> {
    let objects = store.join("objects").join("sha256");
    fs::create_dir_all(&objects).map_err(output)?;
    let temp = tempfile::Builder::new()
        .prefix(".tenon-store-")
        .tempdir_in(&objects)
        .map_err(output)?;
    let binary = temp.path().join("program");
    native::build_files_with_profile(program, sources, &binary, profile)?;
    let object = hash(&binary)?;
    let destination = object_path(store, &object);
    match fs::hard_link(&binary, &destination) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
        Err(error) => return Err(output(error)),
    }
    link(store, &object, out)?;
    drop(temp);
    Ok(object)
}
