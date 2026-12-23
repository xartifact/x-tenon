pub mod apply;
pub mod hir;
pub mod mir;
pub mod native;
pub(crate) mod parse;
pub mod preview;
pub mod prove;
pub mod store;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::ops::Range;

#[derive(Debug)]
pub struct Snapshot {
    file: String,
    text: String,
    id: String,
    lines: Vec<usize>,
}

impl Snapshot {
    pub fn new(file: String, text: String) -> Self {
        let id = format!("sha256:{:x}", Sha256::digest(text.as_bytes()));
        let lines = std::iter::once(0)
            .chain(text.match_indices('\n').map(|(i, _)| i + 1))
            .collect();
        Self {
            file,
            text,
            id,
            lines,
        }
    }
    pub fn text(&self) -> &str {
        &self.text
    }
    pub fn file(&self) -> &str {
        &self.file
    }
    pub fn id(&self) -> &str {
        &self.id
    }
    fn diagnostic(&self, span: Range<usize>, code: &'static str, message: &str) -> Diagnostic {
        let line = self.lines.partition_point(|start| *start <= span.start);
        let column = self.text[self.lines[line - 1]..span.start].chars().count() + 1;
        Diagnostic {
            code,
            message: message.into(),
            line,
            column,
            span,
            related: None,
            extension: None,
        }
    }
    pub fn check(&self) -> Report {
        check_files(std::slice::from_ref(self))
    }
}

pub fn check_files(files: &[Snapshot]) -> Report {
    if files.is_empty() {
        return Report {
            warnings: vec![],
            file: None,
            snapshot: None,
            status: Status::InputError,
            error: Some(Diagnostic {
                code: "input",
                message: "expected source files".into(),
                line: 1,
                column: 1,
                span: 0..0,
                related: None,
                extension: None,
            }),
            hir: None,
        };
    }
    let mut ordered: Vec<_> = files.iter().collect();
    ordered.sort_by_key(|s| (&s.id, &s.file));
    let snapshot = if files.len() == 1 {
        files[0].id.clone()
    } else {
        let mut hash = Sha256::new();
        hash.update(b"tenon-files-v1\0");
        for s in &ordered {
            hash.update(s.id.as_bytes());
        }
        format!("sha256:{:x}", hash.finalize())
    };
    let mut warnings = vec![];
    match hir::check(ordered, &mut warnings) {
        Ok(module) => Report {
            warnings,
            file: (files.len() == 1).then(|| files[0].file.clone()),
            snapshot: Some(snapshot),
            status: Status::Ok,
            hir: Some(module),
            error: None,
        },
        Err((s, e)) => Report {
            warnings,
            file: Some(s.file.clone()),
            snapshot: Some(snapshot),
            status: if e.code == "profile" {
                Status::Unsupported
            } else {
                Status::Invalid
            },
            hir: None,
            error: Some(e),
        },
    }
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Ok,
    Invalid,
    Unsupported,
    Unknown,
    InputError,
    BuildError,
}
impl Status {
    pub fn exit_code(&self) -> u8 {
        match self {
            Self::Ok => 0,
            Self::Invalid => 1,
            Self::Unsupported | Self::Unknown => 2,
            Self::InputError => 3,
            Self::BuildError => 4,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Diagnostic {
    pub code: &'static str,
    pub message: String,
    pub line: usize,
    pub column: usize,
    pub span: Range<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub related: Option<Range<usize>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub extension: Option<Box<ExtensionIssue>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ExtensionIssue {
    pub reason: &'static str,
    pub target: String,
    pub constraint: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub evidence: Option<DeclarationSite>,
}

#[derive(Debug, Clone, Serialize)]
pub struct DeclarationSite {
    pub kind: &'static str,
    pub file: String,
    pub span: Range<usize>,
}
impl Diagnostic {
    fn related(mut self, span: Range<usize>) -> Self {
        self.related = Some(span);
        self
    }
}

#[derive(Debug, Serialize)]
pub struct Migration {
    pub file: String,
    #[serde(rename = "fn")]
    pub function: String,
    pub code: &'static str,
    pub span: Range<usize>,
    pub replacement: String,
}

#[derive(Debug, Serialize)]
pub struct Report {
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub warnings: Vec<Migration>,
    pub file: Option<String>,
    pub snapshot: Option<String>,
    pub status: Status,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<Diagnostic>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hir: Option<hir::Module>,
}

#[derive(Debug, Serialize)]
pub struct Binding {
    pub module: String,
    pub function: String,
    pub name: String,
    pub mutable: bool,
    #[serde(rename = "type")]
    pub ty: hir::Type,
    pub span: Range<usize>,
    pub file: String,
}

#[derive(Debug, Serialize)]
pub struct QueryReport {
    pub snapshot: Option<String>,
    pub status: Status,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<Diagnostic>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bindings: Option<Vec<Binding>>,
}

pub fn query_files(files: &[Snapshot]) -> QueryReport {
    let report = check_files(files);
    let bindings = report.hir.as_ref().map(|module| {
        let mut bindings = Vec::new();
        for function in &module.functions {
            let file = module
                .modules
                .iter()
                .find(|m| m.name == function.module)
                .expect("function module is declared")
                .file
                .clone();
            for value in &function.values {
                if let hir::Op::Bind { mutable, name, .. } = &value.op {
                    bindings.push(Binding {
                        module: function.module.clone(),
                        function: function.name.clone(),
                        name: name.clone(),
                        mutable: *mutable,
                        ty: value.ty,
                        span: value.span.clone(),
                        file: file.clone(),
                    });
                }
            }
        }
        bindings
    });
    QueryReport {
        snapshot: report.snapshot,
        status: report.status,
        error: report.error,
        bindings,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn positions_are_scalar_based_with_byte_ranges() {
        let s = Snapshot::new("a".into(), "// 榫\r\n甲x\n".into());
        let i = s.text().find('x').unwrap();
        let d = s.diagnostic(i..i + 1, "unknown", "unknown name");
        assert_eq!((d.line, d.column), (2, 2));
        assert_eq!(&s.text()[d.span], "x");
        let end = s.text().len();
        let d = s.diagnostic(end..end, "grammar", "EOF");
        assert_eq!((d.line, d.column), (3, 1));
    }
    #[test]
    fn content_identity_ignores_path_and_preserves_original() {
        let a = Snapshot::new("a".into(), "abc".into());
        assert_eq!(
            a.id(),
            "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(a.id(), Snapshot::new("b".into(), "abc".into()).id());
        assert_ne!(a.id(), Snapshot::new("a".into(), "abc\n".into()).id());
        assert_eq!(a.text(), "abc");
    }
}
