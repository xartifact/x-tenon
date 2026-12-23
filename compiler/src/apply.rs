use crate::{Snapshot, Status, check_files, preview};
use serde::Serialize;
use serde_json::Value;
use std::{
    fs,
    path::{Component, Path},
};

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ApplyStatus {
    Ok,
    Invalid,
    Unsupported,
    Unknown,
    StaleSnapshot,
}

impl ApplyStatus {
    fn from_status(status: Status) -> Self {
        match status {
            Status::Ok => Self::Ok,
            Status::Invalid => Self::Invalid,
            Status::Unsupported => Self::Unsupported,
            Status::Unknown | Status::InputError | Status::BuildError => Self::Unknown,
        }
    }
}

#[derive(Debug, Serialize)]
pub struct ApplyReport {
    pub snapshot: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub candidate: Option<String>,
    pub status: ApplyStatus,
    pub change: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub impacts: Option<Vec<preview::Impact>>,
}

impl ApplyReport {
    pub fn exit_status(&self) -> Status {
        match self.status {
            ApplyStatus::Ok => Status::Ok,
            ApplyStatus::Invalid | ApplyStatus::StaleSnapshot => Status::Invalid,
            ApplyStatus::Unsupported | ApplyStatus::Unknown => Status::Unknown,
        }
    }

    fn from_preview(report: preview::PreviewReport) -> Self {
        Self {
            snapshot: report.snapshot,
            candidate: report.candidate,
            status: ApplyStatus::from_status(report.status),
            change: report.change,
            reason: report.reason,
            impacts: report.impacts,
        }
    }
}

#[derive(Debug)]
pub struct Failure {
    pub code: &'static str,
    pub message: String,
}

impl Failure {
    fn usage(message: impl Into<String>) -> Self {
        Self {
            code: "usage",
            message: message.into(),
        }
    }

    fn path(message: impl Into<String>) -> Self {
        Self {
            code: "path",
            message: message.into(),
        }
    }

    fn io(error: std::io::Error) -> Self {
        Self {
            code: "io",
            message: error.to_string(),
        }
    }
}

fn relative(path: &Path) -> bool {
    !path.as_os_str().is_empty()
        && !path.is_absolute()
        && path
            .components()
            .all(|component| matches!(component, Component::Normal(_) | Component::CurDir))
        && path
            .components()
            .any(|component| matches!(component, Component::Normal(_)))
}

fn write_and_check(
    out: &Path,
    files: &[Snapshot],
) -> Result<(Option<String>, ApplyStatus, Vec<preview::Impact>), Failure> {
    for source in files {
        let target = out.join(source.file());
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(Failure::io)?;
        }
        fs::write(&target, source.text()).map_err(Failure::io)?;
    }
    let mut copies = Vec::with_capacity(files.len());
    for source in files {
        let target = out.join(source.file());
        let bytes = fs::read(&target).map_err(Failure::io)?;
        let text = String::from_utf8(bytes).map_err(|error| Failure {
            code: "utf8",
            message: error.utf8_error().to_string(),
        })?;
        copies.push(Snapshot::new(source.file().to_string(), text));
    }
    let report = check_files(&copies);
    Ok((
        report.snapshot.clone(),
        ApplyStatus::from_status(report.status),
        preview::impact_list(&report),
    ))
}

pub fn apply_files(files: &[Snapshot], fix: &Value, out: &Path) -> Result<ApplyReport, Failure> {
    if fs::symlink_metadata(out).is_ok() {
        return Err(Failure::usage("output directory already exists"));
    }
    let snapshot = check_files(files).snapshot;
    let change = fix.get("change").cloned().unwrap_or(Value::Null);
    let expected = fix.get("snapshot").and_then(Value::as_str);
    if expected != snapshot.as_deref() {
        return Ok(ApplyReport {
            snapshot,
            candidate: None,
            status: ApplyStatus::StaleSnapshot,
            change,
            reason: None,
            impacts: None,
        });
    }
    let prepared = preview::prepare(files, &change);
    let Some(prepared_files) = prepared.files else {
        return Ok(ApplyReport::from_preview(prepared.report));
    };
    for source in &prepared_files {
        if !relative(Path::new(source.file())) {
            return Err(Failure::path("expected relative source path"));
        }
    }
    fs::create_dir_all(out).map_err(Failure::io)?;
    let checked = write_and_check(out, &prepared_files);
    if checked.is_err() {
        let _ = fs::remove_dir_all(out);
    }
    let (candidate, status, impacts) = checked?;
    Ok(ApplyReport {
        snapshot,
        candidate,
        status,
        change,
        reason: None,
        impacts: Some(impacts),
    })
}
