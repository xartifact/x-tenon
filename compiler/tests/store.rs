#[cfg(not(all(target_os = "macos", target_arch = "aarch64")))]
#[test]
fn native_build_requires_darwin_arm64() {
    eprintln!("tenon store build tests require macOS arm64; skipped on this platform");
}

#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
mod native {
    use serde_json::Value;
    use sha2::{Digest, Sha256};
    use std::{
        fs,
        os::unix::fs::MetadataExt,
        path::{Path, PathBuf},
        process::Command,
    };

    const DEMO: &str = include_str!("../baseline/demo.ten");

    fn invoke(dir: &Path, args: &[&str]) -> (i32, Value) {
        let output = Command::new(env!("CARGO_BIN_EXE_tenon"))
            .current_dir(dir)
            .args(args)
            .output()
            .unwrap();
        assert!(output.stderr.is_empty(), "{output:?}");
        (
            output.status.code().unwrap(),
            serde_json::from_slice(&output.stdout).unwrap(),
        )
    }

    fn store_build(dir: &Path, store: &Path, file: &str, out: &Path) -> (i32, Value) {
        invoke(
            dir,
            &[
                "store",
                "build",
                "--store",
                store.to_str().unwrap(),
                file,
                "--entry",
                "demo.start",
                "--out",
                out.to_str().unwrap(),
            ],
        )
    }

    fn store_lock(dir: &Path, store: &Path, lock: &Path, file: &str, out: &Path) -> (i32, Value) {
        invoke(
            dir,
            &[
                "store",
                "lock",
                "--store",
                store.to_str().unwrap(),
                "--lock",
                lock.to_str().unwrap(),
                file,
                "--entry",
                "demo.start",
                "--out",
                out.to_str().unwrap(),
            ],
        )
    }

    fn store_rebuild(dir: &Path, store: &Path, lock: &Path, out: &Path) -> (i32, Value) {
        invoke(
            dir,
            &[
                "store",
                "rebuild",
                "--store",
                store.to_str().unwrap(),
                "--lock",
                lock.to_str().unwrap(),
                "--out",
                out.to_str().unwrap(),
            ],
        )
    }

    fn store_fanout(dir: &Path, store: &Path, lock: &Path, outs: &[&Path; 4]) -> (i32, Value) {
        invoke(
            dir,
            &[
                "store",
                "fanout",
                "--store",
                store.to_str().unwrap(),
                "--lock",
                lock.to_str().unwrap(),
                "--out",
                outs[0].to_str().unwrap(),
                "--out",
                outs[1].to_str().unwrap(),
                "--out",
                outs[2].to_str().unwrap(),
                "--out",
                outs[3].to_str().unwrap(),
            ],
        )
    }

    fn check(dir: &Path, file: &str) -> Value {
        invoke(dir, &["check", file, "--format", "json"]).1
    }

    fn store_update(dir: &Path, store: &Path, lock: &Path, out: &Path) -> (i32, Value) {
        invoke(
            dir,
            &[
                "store",
                "update",
                "--store",
                store.to_str().unwrap(),
                "--lock",
                lock.to_str().unwrap(),
                "--out",
                out.to_str().unwrap(),
            ],
        )
    }

    fn store_gc(dir: &Path, store: &Path, lock: &Path) -> (i32, Value) {
        invoke(
            dir,
            &[
                "store",
                "gc",
                "--store",
                store.to_str().unwrap(),
                "--lock",
                lock.to_str().unwrap(),
            ],
        )
    }

    fn rebuild_offline(dir: &Path, store: &Path, lock: &Path, out: &Path) -> (i32, Value) {
        let output = Command::new(env!("CARGO_BIN_EXE_tenon"))
            .current_dir(dir)
            .env("PATH", "")
            .args([
                "store",
                "rebuild",
                "--store",
                store.to_str().unwrap(),
                "--lock",
                lock.to_str().unwrap(),
                "--out",
                out.to_str().unwrap(),
            ])
            .output()
            .unwrap();
        assert!(output.stderr.is_empty(), "{output:?}");
        (
            output.status.code().unwrap(),
            serde_json::from_slice(&output.stdout).unwrap(),
        )
    }

    fn object_dir(store: &Path) -> PathBuf {
        store.join("objects/sha256")
    }

    fn object_count(store: &Path) -> usize {
        fs::read_dir(object_dir(store)).unwrap().count()
    }

    fn object_names(store: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(object_dir(store))
            .unwrap()
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect();
        names.sort();
        names
    }

    fn inode(path: &Path) -> (u64, u64) {
        let metadata = fs::metadata(path).unwrap();
        (metadata.dev(), metadata.ino())
    }

    fn exit_code(path: &Path) -> i32 {
        Command::new(path).output().unwrap().status.code().unwrap()
    }

    #[test]
    fn same_content_reuses_one_object_and_hard_links_outputs() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::write(root.join("demo.ten"), DEMO).unwrap();
        let store = root.join("store");
        let first = root.join("first");
        let second = root.join("second");

        let (code, report) = store_build(root, &store, "demo.ten", &first);
        assert_eq!(code, 0, "{report}");
        assert_eq!(report["status"], "ok");
        assert_eq!(report["out"], first.to_str().unwrap());
        let object = report["object"].as_str().unwrap();
        assert_eq!(object.len(), 64);
        let object_path = object_dir(&store).join(object);
        let bytes = fs::read(&object_path).unwrap();
        assert_eq!(format!("{:x}", Sha256::digest(&bytes)), object);
        assert_eq!(report["snapshot"], check(root, "demo.ten")["snapshot"]);
        assert_eq!(object_count(&store), 1);

        let (code, other) = store_build(root, &store, "demo.ten", &second);
        assert_eq!(code, 0, "{other}");
        assert_eq!(other["status"], "ok");
        assert_eq!(other["object"], report["object"]);
        assert_eq!(other["snapshot"], report["snapshot"]);
        assert_eq!(object_count(&store), 1);
        assert_eq!(inode(&first), inode(&second));
        assert_eq!(inode(&first), inode(&object_path));
        assert_eq!(exit_code(&first), 42);
        assert_eq!(exit_code(&second), 42);
    }

    #[test]
    fn changing_a_constant_creates_a_second_object() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let source = root.join("demo.ten");
        fs::write(&source, DEMO).unwrap();
        let store = root.join("store");
        let first = root.join("first");
        let second = root.join("second");

        let (code, report) = store_build(root, &store, "demo.ten", &first);
        assert_eq!(code, 0, "{report}");
        let old_object = report["object"].as_str().unwrap().to_string();
        let old_path = object_dir(&store).join(&old_object);

        fs::write(&source, DEMO.replace("val base = 40", "val base = 39")).unwrap();
        let (code, changed) = store_build(root, &store, "demo.ten", &second);
        assert_eq!(code, 0, "{changed}");
        let new_object = changed["object"].as_str().unwrap();
        assert_ne!(new_object, old_object);
        assert_ne!(changed["snapshot"], report["snapshot"]);
        let new_path = object_dir(&store).join(new_object);
        assert!(old_path.is_file(), "old object was removed");
        assert!(new_path.is_file(), "new object was not stored");
        assert_eq!(object_count(&store), 2);
        assert_eq!(exit_code(&second), 41);
    }

    #[test]
    fn existing_output_is_rejected_without_new_object() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::write(root.join("demo.ten"), DEMO).unwrap();
        let store = root.join("store");
        let first = root.join("first");
        let (code, report) = store_build(root, &store, "demo.ten", &first);
        assert_eq!(code, 0, "{report}");
        assert_eq!(object_count(&store), 1);

        let existing = root.join("existing");
        fs::write(&existing, b"keep me").unwrap();
        let before = inode(&existing);
        let (code, rejected) = store_build(root, &store, "demo.ten", &existing);
        assert_eq!(code, 3, "{rejected}");
        assert_eq!(rejected["status"], "input_error");
        assert_eq!(fs::read(&existing).unwrap(), b"keep me");
        assert_eq!(inode(&existing), before);
        assert_eq!(object_count(&store), 1);
    }

    #[test]
    fn lock_written_and_rebuilt_offline_without_path() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::write(root.join("demo.ten"), DEMO).unwrap();
        let store = root.join("store");
        let lock = root.join("tenon.lock");
        let first = root.join("first");
        let second = root.join("second");

        let (code, report) = store_lock(root, &store, &lock, "demo.ten", &first);
        assert_eq!(code, 0, "{report}");
        assert_eq!(report["status"], "ok");
        assert_eq!(report["snapshot"], check(root, "demo.ten")["snapshot"]);
        assert_eq!(object_count(&store), 1);
        let lock_bytes = fs::read(&lock).unwrap();
        let lock_json: Value = serde_json::from_slice(&lock_bytes).unwrap();
        assert_eq!(lock_json["snapshot"], report["snapshot"]);
        assert_eq!(lock_json["entry"], "demo.start");
        assert_eq!(lock_json["object"], report["object"]);
        let files = lock_json["files"].as_array().unwrap();
        assert_eq!(files.len(), 1);
        assert_eq!(files[0]["path"], "demo.ten");
        assert_eq!(files[0]["snapshot"], check(root, "demo.ten")["snapshot"]);

        let output = Command::new(env!("CARGO_BIN_EXE_tenon"))
            .current_dir(root)
            .env("PATH", "")
            .args([
                "store",
                "rebuild",
                "--store",
                store.to_str().unwrap(),
                "--lock",
                lock.to_str().unwrap(),
                "--out",
                second.to_str().unwrap(),
            ])
            .output()
            .unwrap();
        assert!(output.stderr.is_empty(), "{output:?}");
        assert_eq!(output.status.code().unwrap(), 0, "{output:?}");
        let rebuilt: Value = serde_json::from_slice(&output.stdout).unwrap();
        assert_eq!(rebuilt["status"], "ok");
        assert_eq!(rebuilt["snapshot"], report["snapshot"]);
        assert_eq!(rebuilt["object"], report["object"]);
        assert_eq!(rebuilt["out"], second.to_str().unwrap());
        assert_eq!(object_count(&store), 1);
        assert_eq!(inode(&first), inode(&second));
        assert_eq!(
            inode(&first),
            inode(&object_dir(&store).join(report["object"].as_str().unwrap()))
        );
        assert_eq!(exit_code(&second), 42);
    }

    #[test]
    fn rebuild_reports_stale_lock_without_output_or_new_object() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let source = root.join("demo.ten");
        fs::write(&source, DEMO).unwrap();
        let store = root.join("store");
        let lock = root.join("tenon.lock");
        let first = root.join("first");

        let (code, report) = store_lock(root, &store, &lock, "demo.ten", &first);
        assert_eq!(code, 0, "{report}");
        assert_eq!(object_count(&store), 1);

        fs::write(&source, DEMO.replace("val base = 40", "val base = 39")).unwrap();
        let second = root.join("second");
        let (code, stale) = store_rebuild(root, &store, &lock, &second);
        assert_eq!(code, 1, "{stale}");
        assert_eq!(stale["status"], "stale_lock");
        assert!(!second.exists());
        assert_eq!(object_count(&store), 1);
    }

    #[test]
    fn rebuild_reports_missing_object() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::write(root.join("demo.ten"), DEMO).unwrap();
        let store = root.join("store");
        let lock = root.join("tenon.lock");
        let first = root.join("first");

        let (code, report) = store_lock(root, &store, &lock, "demo.ten", &first);
        assert_eq!(code, 0, "{report}");
        let object = object_dir(&store).join(report["object"].as_str().unwrap());
        fs::remove_file(&object).unwrap();

        let second = root.join("second");
        let (code, missing) = store_rebuild(root, &store, &lock, &second);
        assert_eq!(code, 1, "{missing}");
        assert_eq!(missing["status"], "missing_object");
        assert!(!second.exists());
    }

    #[test]
    fn existing_output_and_lock_are_rejected_without_overwrite() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::write(root.join("demo.ten"), DEMO).unwrap();
        let store = root.join("store");
        let lock = root.join("tenon.lock");
        let first = root.join("first");

        let (code, report) = store_lock(root, &store, &lock, "demo.ten", &first);
        assert_eq!(code, 0, "{report}");
        let lock_bytes = fs::read(&lock).unwrap();
        let object = object_dir(&store).join(report["object"].as_str().unwrap());
        let object_inode = inode(&object);

        let existing = root.join("existing");
        fs::write(&existing, b"keep me").unwrap();
        let before = inode(&existing);
        let (code, rejected) = store_rebuild(root, &store, &lock, &existing);
        assert_eq!(code, 3, "{rejected}");
        assert_eq!(rejected["status"], "input_error");
        assert_eq!(fs::read(&existing).unwrap(), b"keep me");
        assert_eq!(inode(&existing), before);
        assert_eq!(fs::read(&lock).unwrap(), lock_bytes);

        let another = root.join("another");
        let (code, kept) = store_lock(root, &store, &lock, "demo.ten", &another);
        assert_eq!(code, 3, "{kept}");
        assert_eq!(kept["status"], "input_error");
        assert!(!another.exists());
        assert_eq!(fs::read(&lock).unwrap(), lock_bytes);
        assert_eq!(object_count(&store), 1);
        assert_eq!(inode(&object), object_inode);
    }

    #[test]
    fn fanout_links_four_outputs_to_one_object() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::write(root.join("demo.ten"), DEMO).unwrap();
        let store = root.join("store");
        let lock = root.join("tenon.lock");
        let seed = root.join("seed");
        let (code, report) = store_lock(root, &store, &lock, "demo.ten", &seed);
        assert_eq!(code, 0, "{report}");
        let object = object_dir(&store).join(report["object"].as_str().unwrap());

        let a = root.join("a");
        let b = root.join("b");
        let c = root.join("c");
        let d = root.join("d");
        let (code, fanout) = store_fanout(root, &store, &lock, &[&a, &b, &c, &d]);
        assert_eq!(code, 0, "{fanout}");
        assert_eq!(fanout["status"], "ok");
        assert_eq!(fanout["snapshot"], report["snapshot"]);
        assert_eq!(fanout["object"], report["object"]);
        let outs = fanout["outs"].as_array().unwrap();
        assert_eq!(outs.len(), 4);
        for (value, path) in outs.iter().zip([&a, &b, &c, &d]) {
            assert_eq!(value, path.to_str().unwrap());
            assert_eq!(inode(path), inode(&object));
            assert_eq!(exit_code(path), 42);
        }
        assert_eq!(object_count(&store), 1);
    }

    #[test]
    fn fanout_with_existing_output_leaves_all_four_untouched() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::write(root.join("demo.ten"), DEMO).unwrap();
        let store = root.join("store");
        let lock = root.join("tenon.lock");
        let seed = root.join("seed");
        let (code, report) = store_lock(root, &store, &lock, "demo.ten", &seed);
        assert_eq!(code, 0, "{report}");
        let object = object_dir(&store).join(report["object"].as_str().unwrap());
        let object_inode = inode(&object);

        let a = root.join("a");
        let b = root.join("b");
        let c = root.join("c");
        let d = root.join("d");
        fs::write(&c, b"keep me").unwrap();
        let existing = inode(&c);
        let (code, rejected) = store_fanout(root, &store, &lock, &[&a, &b, &c, &d]);
        assert_eq!(code, 3, "{rejected}");
        assert_eq!(rejected["status"], "input_error");
        assert!(!a.exists());
        assert!(!b.exists());
        assert!(!d.exists());
        assert_eq!(fs::read(&c).unwrap(), b"keep me");
        assert_eq!(inode(&c), existing);
        assert_eq!(object_count(&store), 1);
        assert_eq!(inode(&object), object_inode);
    }

    #[test]
    fn fanout_rolls_back_created_links_when_link_fails() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::write(root.join("demo.ten"), DEMO).unwrap();
        let store = root.join("store");
        let lock = root.join("tenon.lock");
        let seed = root.join("seed");
        let (code, report) = store_lock(root, &store, &lock, "demo.ten", &seed);
        assert_eq!(code, 0, "{report}");
        let object = object_dir(&store).join(report["object"].as_str().unwrap());
        let object_inode = inode(&object);

        let a = root.join("a");
        let b = root.join("b");
        let c = root.join("c");
        let d = root.join("missing").join("d");
        let (code, failed) = store_fanout(root, &store, &lock, &[&a, &b, &c, &d]);
        assert_ne!(code, 0, "{failed}");
        assert_eq!(failed["status"], "build_error");
        assert!(!a.exists());
        assert!(!b.exists());
        assert!(!c.exists());
        assert!(!d.exists());
        assert!(object.is_file());
        assert_eq!(inode(&object), object_inode);
        assert_eq!(object_count(&store), 1);
    }

    #[test]
    fn fanout_with_stale_lock_or_missing_object_creates_no_outputs() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let source = root.join("demo.ten");
        fs::write(&source, DEMO).unwrap();
        let store = root.join("store");
        let lock = root.join("tenon.lock");
        let seed = root.join("seed");
        let (code, report) = store_lock(root, &store, &lock, "demo.ten", &seed);
        assert_eq!(code, 0, "{report}");
        let object = object_dir(&store).join(report["object"].as_str().unwrap());

        let a = root.join("a");
        let b = root.join("b");
        let c = root.join("c");
        let d = root.join("d");
        fs::write(&source, DEMO.replace("val base = 40", "val base = 39")).unwrap();
        let (code, stale) = store_fanout(root, &store, &lock, &[&a, &b, &c, &d]);
        assert_eq!(code, 1, "{stale}");
        assert_eq!(stale["status"], "stale_lock");
        for out in [&a, &b, &c, &d] {
            assert!(!out.exists());
        }
        assert_eq!(object_count(&store), 1);

        fs::write(&source, DEMO).unwrap();
        fs::remove_file(&object).unwrap();
        let (code, missing) = store_fanout(root, &store, &lock, &[&a, &b, &c, &d]);
        assert_eq!(code, 1, "{missing}");
        assert_eq!(missing["status"], "missing_object");
        for out in [&a, &b, &c, &d] {
            assert!(!out.exists());
        }
        assert_eq!(object_count(&store), 0);
    }

    #[test]
    fn concurrent_builds_publish_one_object_and_four_outputs() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::write(root.join("demo.ten"), DEMO).unwrap();
        let store = root.join("store");
        let outs: Vec<PathBuf> = ["a", "b", "c", "d"]
            .iter()
            .map(|name| root.join(name))
            .collect();
        let results = std::thread::scope(|scope| {
            let handles: Vec<_> = outs
                .iter()
                .map(|out| scope.spawn(|| store_build(root, &store, "demo.ten", out)))
                .collect();
            handles
                .into_iter()
                .map(|handle| handle.join().unwrap())
                .collect::<Vec<_>>()
        });
        for (code, report) in &results {
            assert_eq!(*code, 0, "{report}");
            assert_eq!(report["status"], "ok");
        }
        let object = object_dir(&store).join(results[0].1["object"].as_str().unwrap());
        for out in &outs {
            assert_eq!(inode(out), inode(&object));
            assert_eq!(exit_code(out), 42);
        }
        assert_eq!(object_count(&store), 1);
    }

    #[test]
    fn concurrent_build_with_existing_output_fails_only_that_process() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::write(root.join("demo.ten"), DEMO).unwrap();
        let store = root.join("store");
        let outs: Vec<PathBuf> = ["a", "b", "c", "d"]
            .iter()
            .map(|name| root.join(name))
            .collect();
        fs::write(&outs[2], b"keep me").unwrap();
        let existing = inode(&outs[2]);
        let results = std::thread::scope(|scope| {
            let handles: Vec<_> = outs
                .iter()
                .map(|out| scope.spawn(|| store_build(root, &store, "demo.ten", out)))
                .collect();
            handles
                .into_iter()
                .map(|handle| handle.join().unwrap())
                .collect::<Vec<_>>()
        });
        for (index, (code, report)) in results.iter().enumerate() {
            if index == 2 {
                assert_eq!(*code, 3, "{report}");
                assert_eq!(report["status"], "input_error");
            } else {
                assert_eq!(*code, 0, "{report}");
                assert_eq!(report["status"], "ok");
            }
        }
        let object = object_dir(&store).join(results[0].1["object"].as_str().unwrap());
        for (index, out) in outs.iter().enumerate() {
            if index == 2 {
                assert_eq!(fs::read(out).unwrap(), b"keep me");
                assert_eq!(inode(out), existing);
            } else {
                assert_eq!(inode(out), inode(&object));
                assert_eq!(exit_code(out), 42);
            }
        }
        assert_eq!(object_count(&store), 1);
    }

    const LIB: &str = "module lib\npub fn value() -> U64 { return 40 }\n";
    const APP: &str = "module app\nimport lib\npub fn start() -> U64 { return lib.value() + 2 }\n";

    #[test]
    fn update_matches_full_build_and_reuses_objects() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let lib = root.join("lib.ten");
        let app = root.join("app.ten");
        fs::write(&lib, LIB).unwrap();
        fs::write(&app, APP).unwrap();
        let store = root.join("store");
        let lock = root.join("tenon.lock");
        let first = root.join("first");

        let (code, report) = invoke(
            root,
            &[
                "store",
                "lock",
                "--store",
                store.to_str().unwrap(),
                "--lock",
                lock.to_str().unwrap(),
                "lib.ten",
                "app.ten",
                "--entry",
                "app.start",
                "--out",
                first.to_str().unwrap(),
            ],
        );
        assert_eq!(code, 0, "{report}");
        assert_eq!(report["status"], "ok");
        assert_eq!(exit_code(&first), 42);
        assert_eq!(object_count(&store), 1);
        let old_object = report["object"].as_str().unwrap().to_string();
        let old_path = object_dir(&store).join(&old_object);
        let old_lock_bytes = fs::read(&lock).unwrap();

        fs::write(&lib, LIB.replace("return 40", "return 39")).unwrap();
        let second = root.join("second");
        let (code, updated) = store_update(root, &store, &lock, &second);
        assert_eq!(code, 0, "{updated}");
        assert_eq!(updated["status"], "ok");
        assert_eq!(updated["updated"], true);
        assert_eq!(exit_code(&second), 41);
        assert_ne!(updated["object"], old_object);
        assert_ne!(updated["snapshot"], report["snapshot"]);
        assert!(old_path.is_file(), "old object was removed");
        let new_object = updated["object"].as_str().unwrap().to_string();
        assert!(object_dir(&store).join(&new_object).is_file());
        assert_eq!(object_count(&store), 2);
        assert_ne!(fs::read(&lock).unwrap(), old_lock_bytes);

        let full_store = root.join("full-store");
        let full_out = root.join("full-out");
        let (code, full) = invoke(
            root,
            &[
                "store",
                "build",
                "--store",
                full_store.to_str().unwrap(),
                "lib.ten",
                "app.ten",
                "--entry",
                "app.start",
                "--out",
                full_out.to_str().unwrap(),
            ],
        );
        assert_eq!(code, 0, "{full}");
        assert_eq!(full["object"], updated["object"]);
        assert_eq!(full["snapshot"], updated["snapshot"]);
        assert_eq!(exit_code(&full_out), exit_code(&second));
        assert_eq!(object_count(&full_store), 1);

        let lock_json: Value = serde_json::from_slice(&fs::read(&lock).unwrap()).unwrap();
        let full_check = invoke(root, &["check", "lib.ten", "app.ten", "--format", "json"]).1;
        assert_eq!(lock_json["snapshot"], updated["snapshot"]);
        assert_eq!(lock_json["object"], updated["object"]);
        assert_eq!(lock_json["snapshot"], full_check["snapshot"]);
        assert_eq!(updated["snapshot"], full_check["snapshot"]);
        assert_eq!(full["snapshot"], full_check["snapshot"]);
        let lock_files = lock_json["files"].as_array().unwrap();
        assert_eq!(lock_files.len(), 2);
        assert_eq!(lock_files[0]["path"], "lib.ten");
        assert_eq!(lock_files[1]["path"], "app.ten");
        let lock_after_update = fs::read(&lock).unwrap();

        let third = root.join("third");
        let output = Command::new(env!("CARGO_BIN_EXE_tenon"))
            .current_dir(root)
            .env("PATH", "")
            .args([
                "store",
                "update",
                "--store",
                store.to_str().unwrap(),
                "--lock",
                lock.to_str().unwrap(),
                "--out",
                third.to_str().unwrap(),
            ])
            .output()
            .unwrap();
        assert!(output.stderr.is_empty(), "{output:?}");
        assert_eq!(output.status.code().unwrap(), 0, "{output:?}");
        let repeat: Value = serde_json::from_slice(&output.stdout).unwrap();
        assert_eq!(repeat["status"], "ok");
        assert_eq!(repeat["updated"], false);
        assert_eq!(repeat["object"], updated["object"]);
        assert_eq!(repeat["snapshot"], updated["snapshot"]);
        assert_eq!(exit_code(&third), 41);
        assert_eq!(object_count(&store), 2);
        assert_eq!(inode(&second), inode(&third));
        assert_eq!(
            inode(&third),
            inode(&object_dir(&store).join(new_object.as_str()))
        );
        assert_eq!(fs::read(&lock).unwrap(), lock_after_update);

        let existing = root.join("existing");
        fs::write(&existing, b"keep me").unwrap();
        let before = inode(&existing);
        let (code, rejected) = store_update(root, &store, &lock, &existing);
        assert_eq!(code, 3, "{rejected}");
        assert_eq!(rejected["status"], "input_error");
        assert_eq!(fs::read(&existing).unwrap(), b"keep me");
        assert_eq!(inode(&existing), before);
        assert_eq!(fs::read(&lock).unwrap(), lock_after_update);
        assert_eq!(object_count(&store), 2);
    }

    #[test]
    fn gc_removes_unreferenced_object_and_keeps_rebuild_result() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let lib = root.join("lib.ten");
        let app = root.join("app.ten");
        fs::write(&lib, LIB).unwrap();
        fs::write(&app, APP).unwrap();
        let store = root.join("store");
        let lock = root.join("tenon.lock");
        let first = root.join("first");
        let (code, report) = invoke(
            root,
            &[
                "store",
                "lock",
                "--store",
                store.to_str().unwrap(),
                "--lock",
                lock.to_str().unwrap(),
                "lib.ten",
                "app.ten",
                "--entry",
                "app.start",
                "--out",
                first.to_str().unwrap(),
            ],
        );
        assert_eq!(code, 0, "{report}");
        let old_object = report["object"].as_str().unwrap().to_string();

        fs::write(&lib, LIB.replace("return 40", "return 39")).unwrap();
        let second = root.join("second");
        let (code, updated) = store_update(root, &store, &lock, &second);
        assert_eq!(code, 0, "{updated}");
        let new_object = updated["object"].as_str().unwrap().to_string();
        assert_ne!(new_object, old_object);
        assert_eq!(object_count(&store), 2);

        let before_out = root.join("before-gc");
        let (before_code, before_rebuilt) = rebuild_offline(root, &store, &lock, &before_out);
        assert_eq!(before_code, 0, "{before_rebuilt}");
        assert_eq!(before_rebuilt["object"], new_object);
        assert_eq!(exit_code(&before_out), 41);

        let (code, collected) = store_gc(root, &store, &lock);
        assert_eq!(code, 0, "{collected}");
        assert_eq!(collected["status"], "ok");
        assert_eq!(collected["object"], new_object);
        assert_eq!(collected["removed"], serde_json::json!([old_object]));
        assert_eq!(object_names(&store), vec![new_object.clone()]);

        let after_out = root.join("after-gc");
        let (after_code, after_rebuilt) = rebuild_offline(root, &store, &lock, &after_out);
        assert_eq!(after_rebuilt["object"], new_object);
        assert_eq!(after_code, before_code);
        assert_eq!(exit_code(&after_out), 41);
        assert_eq!(object_names(&store), vec![new_object]);
    }

    #[test]
    fn gc_keeps_temporary_directories() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::write(root.join("demo.ten"), DEMO).unwrap();
        let store = root.join("store");
        let lock = root.join("tenon.lock");
        let first = root.join("first");
        let (code, report) = store_lock(root, &store, &lock, "demo.ten", &first);
        assert_eq!(code, 0, "{report}");
        let temp = object_dir(&store).join(".tenon-store-live");
        fs::create_dir(&temp).unwrap();
        fs::write(temp.join("program"), b"in flight").unwrap();

        let (code, collected) = store_gc(root, &store, &lock);
        assert_eq!(code, 0, "{collected}");
        assert_eq!(collected["object"], report["object"]);
        assert_eq!(collected["removed"], serde_json::json!([]));
        assert!(temp.is_dir());
        assert_eq!(fs::read(temp.join("program")).unwrap(), b"in flight");
        assert_eq!(object_count(&store), 2);
    }

    #[test]
    fn gc_with_missing_locked_object_keeps_every_object() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let lib = root.join("lib.ten");
        let app = root.join("app.ten");
        fs::write(&lib, LIB).unwrap();
        fs::write(&app, APP).unwrap();
        let store = root.join("store");
        let lock = root.join("tenon.lock");
        let first = root.join("first");
        let (code, report) = invoke(
            root,
            &[
                "store",
                "lock",
                "--store",
                store.to_str().unwrap(),
                "--lock",
                lock.to_str().unwrap(),
                "lib.ten",
                "app.ten",
                "--entry",
                "app.start",
                "--out",
                first.to_str().unwrap(),
            ],
        );
        assert_eq!(code, 0, "{report}");
        let old_object = report["object"].as_str().unwrap().to_string();
        fs::write(&lib, LIB.replace("return 40", "return 39")).unwrap();
        let second = root.join("second");
        let (code, updated) = store_update(root, &store, &lock, &second);
        assert_eq!(code, 0, "{updated}");
        let new_object = updated["object"].as_str().unwrap().to_string();
        fs::remove_file(object_dir(&store).join(&new_object)).unwrap();

        let (code, missing) = store_gc(root, &store, &lock);
        assert_eq!(code, 1, "{missing}");
        assert_eq!(missing["status"], "missing_object");
        assert!(object_dir(&store).join(&old_object).is_file());
        assert_eq!(object_names(&store), vec![old_object]);
    }

    #[test]
    fn gc_concurrent_with_rebuild_keeps_locked_object() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let lib = root.join("lib.ten");
        let app = root.join("app.ten");
        fs::write(&lib, LIB).unwrap();
        fs::write(&app, APP).unwrap();
        let store = root.join("store");
        let lock = root.join("tenon.lock");
        let first = root.join("first");
        let (code, report) = invoke(
            root,
            &[
                "store",
                "lock",
                "--store",
                store.to_str().unwrap(),
                "--lock",
                lock.to_str().unwrap(),
                "lib.ten",
                "app.ten",
                "--entry",
                "app.start",
                "--out",
                first.to_str().unwrap(),
            ],
        );
        assert_eq!(code, 0, "{report}");
        let old_object = report["object"].as_str().unwrap().to_string();
        fs::write(&lib, LIB.replace("return 40", "return 39")).unwrap();
        let second = root.join("second");
        let (code, updated) = store_update(root, &store, &lock, &second);
        assert_eq!(code, 0, "{updated}");
        let new_object = updated["object"].as_str().unwrap().to_string();
        assert_eq!(object_count(&store), 2);

        let baseline = root.join("baseline");
        let (baseline_code, baseline_report) = rebuild_offline(root, &store, &lock, &baseline);
        assert_eq!(baseline_code, 0, "{baseline_report}");
        assert_eq!(baseline_report["object"], new_object);

        let rounds = 16usize;
        let (rebuild_code, rebuild_object, removed) = std::thread::scope(|scope| {
            let rebuilds = scope.spawn(|| {
                let mut last = None;
                for round in 0..rounds {
                    let out = root.join(format!("rebuilt-{round}"));
                    let (code, report) = rebuild_offline(root, &store, &lock, &out);
                    assert_eq!(exit_code(&out), 41, "{report}");
                    last = Some((code, report["object"].as_str().unwrap().to_string()));
                }
                last.unwrap()
            });
            let collections = scope.spawn(|| {
                let mut removed = Vec::new();
                for _ in 0..rounds {
                    let (code, collected) = store_gc(root, &store, &lock);
                    assert_eq!(code, 0, "{collected}");
                    if let Some(names) = collected["removed"].as_array() {
                        removed.extend(names.iter().map(|name| name.as_str().unwrap().to_string()));
                    }
                }
                removed
            });
            let (rebuild_code, rebuild_object) = rebuilds.join().unwrap();
            (rebuild_code, rebuild_object, collections.join().unwrap())
        });

        assert_eq!(rebuild_code, baseline_code);
        assert_eq!(rebuild_object, new_object);
        assert!(removed.contains(&old_object), "{removed:?}");
        assert!(object_dir(&store).join(&new_object).is_file());
        assert_eq!(object_names(&store), vec![new_object]);
        assert_eq!(exit_code(&root.join(format!("rebuilt-{}", rounds - 1))), 41);
    }

    #[test]
    fn plain_build_does_not_create_store_objects() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::write(root.join("demo.ten"), DEMO).unwrap();
        let output = root.join("app");
        let (code, report) = invoke(
            root,
            &[
                "build",
                "demo.ten",
                "--entry",
                "demo.start",
                "-o",
                output.to_str().unwrap(),
            ],
        );
        assert_eq!(code, 0, "{report}");
        assert_eq!(report["status"], "ok");
        assert_eq!(report["output"], output.to_str().unwrap());
        assert_eq!(exit_code(&output), 42);
        assert!(!root.join("store").exists());
        assert!(!root.join("objects").exists());
    }
}
