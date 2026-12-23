use crate::hir::{Op, Value};
use crate::{Diagnostic, Snapshot, Status, check_files};
use serde::Serialize;
use std::ops::Range;

pub const RULE: &str = "byte_index";

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Verdict {
    Verified,
    Counterexample,
    Unknown,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ProveStatus {
    Verified,
    Counterexample,
    Unknown,
    Invalid,
    Unsupported,
    InputError,
}

impl ProveStatus {
    pub fn status(self) -> Status {
        match self {
            Self::Verified => Status::Ok,
            Self::Counterexample | Self::Invalid => Status::Invalid,
            Self::Unknown | Self::Unsupported => Status::Unknown,
            Self::InputError => Status::InputError,
        }
    }
}

#[derive(Debug, Serialize)]
pub struct Site {
    pub file: String,
    pub function: String,
    pub span: Range<usize>,
    pub verdict: Verdict,
    pub reason: &'static str,
}

#[derive(Debug, Serialize)]
pub struct ProveReport {
    pub snapshot: Option<String>,
    pub status: ProveStatus,
    pub rule: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<Diagnostic>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sites: Option<Vec<Site>>,
}

impl ProveReport {
    pub fn status(&self) -> Status {
        self.status.status()
    }
}

pub fn prove_files(files: &[Snapshot]) -> ProveReport {
    let report = check_files(files);
    let Some(module) = report.hir.as_ref() else {
        let status = match report.status {
            Status::Invalid => ProveStatus::Invalid,
            Status::Unsupported => ProveStatus::Unsupported,
            Status::InputError => ProveStatus::InputError,
            _ => ProveStatus::Unknown,
        };
        return ProveReport {
            snapshot: report.snapshot,
            status,
            rule: RULE,
            reason: None,
            error: report.error,
            sites: None,
        };
    };
    let mut sites = Vec::new();
    for function in &module.functions {
        let file = module
            .modules
            .iter()
            .find(|m| m.name == function.module)
            .expect("function module is declared")
            .file
            .clone();
        for value in &function.values {
            let Op::Byte { base, index, .. } = &value.op else {
                continue;
            };
            let (verdict, reason) = judge(&function.values, *base, *index);
            sites.push(Site {
                file: file.clone(),
                function: function.name.clone(),
                span: value.span.clone(),
                verdict,
                reason,
            });
        }
    }
    let (status, reason) = summarize(&sites);
    ProveReport {
        snapshot: report.snapshot,
        status,
        rule: RULE,
        reason,
        error: None,
        sites: Some(sites),
    }
}

fn summarize(sites: &[Site]) -> (ProveStatus, Option<&'static str>) {
    if sites.is_empty() {
        return (ProveStatus::Unknown, Some("no_sites"));
    }
    if sites
        .iter()
        .any(|site| matches!(site.verdict, Verdict::Counterexample))
    {
        return (ProveStatus::Counterexample, None);
    }
    if let Some(site) = sites
        .iter()
        .find(|site| matches!(site.verdict, Verdict::Unknown))
    {
        return (ProveStatus::Unknown, Some(site.reason));
    }
    (ProveStatus::Verified, None)
}

fn judge(values: &[Value], base: usize, index: usize) -> (Verdict, &'static str) {
    let Some(text) = literal(values, base) else {
        return (Verdict::Unknown, "unknown_length");
    };
    let Some(index) = values[index].constant else {
        return (Verdict::Unknown, "not_constant");
    };
    if index < text.len() as u64 {
        (Verdict::Verified, "constant_in_range")
    } else {
        (Verdict::Counterexample, "constant_out_of_range")
    }
}

fn literal(values: &[Value], mut id: usize) -> Option<&str> {
    loop {
        match &values.get(id)?.op {
            Op::Bytes { text } => return Some(text),
            Op::Bind { value, .. } => id = *value,
            Op::Read { binding } => id = *binding,
            Op::Move { source } => id = *source,
            _ => return None,
        }
    }
}
