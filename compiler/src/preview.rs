use crate::{Diagnostic, Report, Snapshot, Status, check_files, parse};
use serde::Serialize;
use serde_json::Value;

const UNSUPPORTED_CHANGE: &str = "unsupported_change";
const MISSING_DECLARATION: &str = "missing_declaration";
const AMBIGUOUS_EDIT: &str = "ambiguous_edit";
const MODE_MISMATCH: &str = "mode_mismatch";

#[derive(Debug, Serialize)]
pub struct Impact {
    pub file: String,
    #[serde(flatten)]
    pub diagnostic: Diagnostic,
}

#[derive(Debug, Serialize)]
pub struct PreviewReport {
    pub snapshot: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub candidate: Option<String>,
    pub status: Status,
    pub change: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub impacts: Option<Vec<Impact>>,
}

pub fn unknown(snapshot: Option<String>, change: &Value, reason: &'static str) -> PreviewReport {
    PreviewReport {
        snapshot,
        candidate: None,
        status: Status::Unknown,
        change: change.clone(),
        reason: Some(reason),
        impacts: None,
    }
}

pub(crate) struct Prepared {
    pub report: PreviewReport,
    pub files: Option<Vec<Snapshot>>,
}

fn unattempted(snapshot: Option<String>, change: &Value, reason: &'static str) -> Prepared {
    Prepared {
        report: unknown(snapshot, change, reason),
        files: None,
    }
}

pub(crate) fn impact_list(report: &Report) -> Vec<Impact> {
    report
        .error
        .clone()
        .map(|diagnostic| {
            vec![Impact {
                file: report.file.clone().unwrap_or_default(),
                diagnostic,
            }]
        })
        .unwrap_or_default()
}

fn module<'a>(
    files: &'a [Snapshot],
    name: &str,
) -> Result<(usize, &'a Snapshot, parse::Module), &'static str> {
    let mut hits = Vec::new();
    for (index, file) in files.iter().enumerate() {
        let Ok(parsed) = parse::parse(file) else {
            continue;
        };
        if &file.text()[parsed.name.clone()] == name {
            hits.push((index, file, parsed));
        }
    }
    match hits.len() {
        0 => Err(MISSING_DECLARATION),
        1 => Ok(hits.pop().unwrap()),
        _ => Err(AMBIGUOUS_EDIT),
    }
}

fn widen_origin(
    file: &Snapshot,
    parsed: &parse::Module,
    function: &str,
    field: &str,
    sources: &str,
) -> Result<String, &'static str> {
    let text = file.text();
    let mut functions = parsed
        .functions
        .iter()
        .filter(|f| &text[f.name.clone()] == function);
    let Some(f) = functions.next() else {
        return Err(MISSING_DECLARATION);
    };
    if functions.next().is_some() {
        return Err(AMBIGUOUS_EDIT);
    }
    let mut mappings = f.sources.iter().filter(|m| {
        m.field
            .as_ref()
            .is_some_and(|at| &text[at.clone()] == field)
    });
    let Some(mapping) = mappings.next() else {
        return Err(MISSING_DECLARATION);
    };
    if mappings.next().is_some() {
        return Err(AMBIGUOUS_EDIT);
    }
    let Some((first, _)) = mapping.paths.first() else {
        return Err(MISSING_DECLARATION);
    };
    let Some((last, last_member)) = mapping.paths.last() else {
        return Err(MISSING_DECLARATION);
    };
    let start = first.start;
    let end = last_member.as_ref().map_or(last.end, |span| span.end);
    if &text[start..end] == sources {
        return Err(UNSUPPORTED_CHANGE);
    }
    Ok(format!("{}{}{}", &text[..start], sources, &text[end..]))
}

fn add_variant(
    file: &Snapshot,
    parsed: &parse::Module,
    enumeration: &str,
    variant: &str,
) -> Result<String, &'static str> {
    let text = file.text();
    let mut enums = parsed
        .enums
        .iter()
        .filter(|(name, _)| &text[name.clone()] == enumeration);
    let Some((_, members)) = enums.next() else {
        return Err(MISSING_DECLARATION);
    };
    if enums.next().is_some() {
        return Err(AMBIGUOUS_EDIT);
    }
    let Some(last) = members.last() else {
        return Err(MISSING_DECLARATION);
    };
    let at = last.end;
    Ok(format!("{}, {variant}{}", &text[..at], &text[at..]))
}

fn param_mode(
    file: &Snapshot,
    parsed: &parse::Module,
    function: &str,
    name: &str,
    from: &str,
    to: &str,
) -> Result<String, &'static str> {
    let text = file.text();
    let mut functions = parsed
        .functions
        .iter()
        .filter(|f| &text[f.name.clone()] == function);
    let Some(f) = functions.next() else {
        return Err(MISSING_DECLARATION);
    };
    if functions.next().is_some() {
        return Err(AMBIGUOUS_EDIT);
    }
    let mut params = f.params.iter().filter(|p| &text[p.name.clone()] == name);
    let Some(p) = params.next() else {
        return Err(MISSING_DECLARATION);
    };
    if params.next().is_some() {
        return Err(AMBIGUOUS_EDIT);
    }
    if from != "read" || to != "take" {
        return Err(MODE_MISMATCH);
    }
    let Some(mode) = &p.mode else {
        return Err(MODE_MISMATCH);
    };
    if &text[mode.clone()] != from {
        return Err(MODE_MISMATCH);
    }
    Ok(format!("{}{to}{}", &text[..mode.start], &text[mode.end..]))
}

fn field<'a>(change: &'a Value, key: &str) -> Option<&'a str> {
    change.get(key).and_then(Value::as_str)
}

pub fn preview_files(files: &[Snapshot], change: &Value) -> PreviewReport {
    prepare(files, change).report
}

pub(crate) fn prepare(files: &[Snapshot], change: &Value) -> Prepared {
    let snapshot = check_files(files).snapshot;
    let Some(kind) = field(change, "kind") else {
        return unattempted(snapshot, change, UNSUPPORTED_CHANGE);
    };
    let Some(module_name) = field(change, "module") else {
        return unattempted(snapshot, change, UNSUPPORTED_CHANGE);
    };
    let (index, file, parsed) = match module(files, module_name) {
        Ok(found) => found,
        Err(reason) => return unattempted(snapshot, change, reason),
    };
    let edit = match kind {
        "widen_origin" => {
            let (Some(function), Some(field_name), Some(sources)) = (
                field(change, "function"),
                field(change, "field"),
                field(change, "sources"),
            ) else {
                return unattempted(snapshot, change, UNSUPPORTED_CHANGE);
            };
            widen_origin(file, &parsed, function, field_name, sources)
        }
        "add_variant" => {
            let (Some(enumeration), Some(variant)) =
                (field(change, "enum"), field(change, "variant"))
            else {
                return unattempted(snapshot, change, UNSUPPORTED_CHANGE);
            };
            add_variant(file, &parsed, enumeration, variant)
        }
        "param_mode" => {
            let (Some(function), Some(name), Some(from), Some(to)) = (
                field(change, "function"),
                field(change, "name"),
                field(change, "from"),
                field(change, "to"),
            ) else {
                return unattempted(snapshot, change, UNSUPPORTED_CHANGE);
            };
            param_mode(file, &parsed, function, name, from, to)
        }
        _ => return unattempted(snapshot, change, UNSUPPORTED_CHANGE),
    };
    let edited = match edit {
        Ok(edited) => edited,
        Err(reason) => return unattempted(snapshot, change, reason),
    };
    let mut candidates = Vec::with_capacity(files.len());
    for (i, source) in files.iter().enumerate() {
        let text = if i == index {
            edited.clone()
        } else {
            source.text().to_string()
        };
        candidates.push(Snapshot::new(source.file.clone(), text));
    }
    let report = check_files(&candidates);
    if report.snapshot == snapshot {
        return unattempted(snapshot, change, UNSUPPORTED_CHANGE);
    }
    Prepared {
        report: PreviewReport {
            snapshot,
            candidate: report.snapshot.clone(),
            status: report.status,
            change: change.clone(),
            reason: None,
            impacts: Some(impact_list(&report)),
        },
        files: Some(candidates),
    }
}
